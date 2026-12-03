import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

const args = new Map();

for (let index = 2; index < process.argv.length; index += 1) {
  const key = process.argv[index];
  const value = process.argv[index + 1];

  if (!key?.startsWith('--') || value === undefined || value.startsWith('--')) {
    throw new Error(`Некоректний аргумент біля ${key ?? 'кінця команди'}`);
  }

  if (args.has(key)) throw new Error(`Аргумент ${key} передано двічі`);

  args.set(key, value);
  index += 1;
}

function required(name) {
  const value = args.get(`--${name}`);
  if (!value) throw new Error(`Не передано обов'язковий аргумент --${name}`);
  return value;
}

function gate(name) {
  const result = required(name);
  const output = args.get(`--${name}-verdict`) ?? '';

  let verdict = 'fail';
  if (result === 'skipped' || result === 'cancelled') verdict = 'skipped';
  if (result === 'success' && output === 'pass') verdict = 'pass';

  return { result, output: output || null, verdict };
}

async function findRunRecords(directory) {
  let entries;

  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  const records = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      records.push(...await findRunRecords(path));
    } else if (entry.isFile() && entry.name === 'run.json') {
      const record = JSON.parse(await readFile(path, 'utf8'));
      const fileStats = await stat(path);
      const started = Date.parse(record.started_at ?? '');

      records.push({
        path,
        record,
        timestamp: Number.isFinite(started) ? started : fileStats.mtimeMs,
      });
    }
  }

  return records;
}

const gates = {
  types: gate('types'),
  lint: gate('lint'),
  tests: gate('tests'),
  build: gate('build'),
};

const runUrl = required('run-url');
const artifactsDir = resolve(args.get('--artifacts') ?? 'incoming');
const records = await findRunRecords(artifactsDir);
records.sort((a, b) => b.timestamp - a.timestamp);

let updatedRunRecord = null;

if (records.length > 0) {
  const latest = records[0];

  latest.record.gates = Object.fromEntries(
    Object.entries(gates).map(([name, value]) => [name, value.verdict]),
  );
  latest.record.gate_run_url = runUrl;

  await writeFile(latest.path, `${JSON.stringify(latest.record, null, 2)}\n`, 'utf8');
  updatedRunRecord = relative(process.cwd(), latest.path);
  console.log(`Оновлено журнал: ${updatedRunRecord}`);
} else {
  console.warn(`У ${artifactsDir} немає run.json; журнал прогону не оновлено.`);
}

const report = {
  recorded_at: new Date().toISOString(),
  run_url: runUrl,
  gates,
  updated_run_record: updatedRunRecord,
};

await writeFile('gate-record.json', `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log('Створено gate-record.json');