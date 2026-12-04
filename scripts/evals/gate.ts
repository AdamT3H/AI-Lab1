import { existsSync, readFileSync, writeFileSync } from 'node:fs';

interface EvalLine {
  task_id: string;
  bucket: string;
  frozen_at: string;
  attempt: number;
  pass: boolean;
}

interface BaselineEntry {
  pow_k: 0 | 1;
  k: number;
  frozen_at: string;
}

type Baseline = Record<string, BaselineEntry>;

const EVALS_FILE = 'docs/lab3/evals.jsonl';
const BASELINE_FILE = 'docs/lab3/evals-baseline.json';

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value ?? fallback);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new RangeError(`Очікував додатне ціле число, отримав: ${value}`);
  }
  return parsed;
}

function readEvals(): EvalLine[] {
  return readFileSync(EVALS_FILE, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .map((line, index) => {
      try {
        return JSON.parse(line) as EvalLine;
      } catch {
        throw new Error(`Некоректний JSON в ${EVALS_FILE}, рядок ${index + 1}`);
      }
    });
}

function regressionGroups(lines: readonly EvalLine[]): Map<string, EvalLine[]> {
  const groups = new Map<string, EvalLine[]>();

  for (const line of lines) {
    if (line.bucket !== 'regression') continue;

    const group = groups.get(line.task_id) ?? [];
    group.push(line);
    groups.set(line.task_id, group);
  }

  if (groups.size === 0) {
    throw new Error('У evals.jsonl немає задач bucket=regression');
  }

  return groups;
}

function assertOneFrozenDate(groups: Map<string, EvalLine[]>): string {
  const dates = new Set(
    [...groups.values()].flatMap((runs) => runs.map((run) => run.frozen_at)),
  );
  const [frozenAt] = dates;

  if (dates.size !== 1 || frozenAt === undefined || frozenAt === '') {
    throw new Error(`Очікував одну дату frozen_at, отримав: ${[...dates].join(', ')}`);
  }

  return frozenAt;
}

const lines = readEvals();
const groups = regressionGroups(lines);
const frozenAt = assertOneFrozenDate(groups);
const writeBaseline = process.argv.includes('--write-baseline');

if (writeBaseline) {
  if (existsSync(BASELINE_FILE)) {
    throw new Error(
      `${BASELINE_FILE} вже існує. Не перезаписуй його без навмисної зміни набору та окремого коміту.`,
    );
  }

  const k = positiveInteger(process.env.EVAL_K, 3);
  const baseline: Baseline = {};

  for (const [taskId, runs] of groups) {
    if (runs.length !== k) {
      throw new Error(`${taskId}: очікував ${k} спроб, отримав ${runs.length}`);
    }

    const attempts = new Set(runs.map((run) => run.attempt));
    if (attempts.size !== k) {
      throw new Error(`${taskId}: номери спроб повторюються`);
    }

    baseline[taskId] = {
      pow_k: runs.every((run) => run.pass) ? 1 : 0,
      k,
      frozen_at: frozenAt,
    };
  }

  if (!Object.values(baseline).some((entry) => entry.pow_k === 1)) {
    throw new Error('Baseline не записано: немає жодної задачі з pass^k = 1');
  }

  writeFileSync(BASELINE_FILE, `${JSON.stringify(baseline, null, 2)}\n`, 'utf8');
  console.log(
    `Baseline записано: ${groups.size} regression-задач, k=${k}, frozen_at=${frozenAt}`,
  );
  process.exit(0);
}

if (!existsSync(BASELINE_FILE)) {
  throw new Error(`Не знайдено ${BASELINE_FILE}; спочатку створи валідний baseline`);
}

const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Baseline;
const currentTaskIds = new Set(groups.keys());
const baselineTaskIds = new Set(Object.keys(baseline));

for (const taskId of baselineTaskIds) {
  if (!currentTaskIds.has(taskId)) {
    throw new Error(`У поточному прогоні відсутня baseline-задача ${taskId}`);
  }
}

for (const taskId of currentTaskIds) {
  if (!baselineTaskIds.has(taskId)) {
    throw new Error(`Нова regression-задача ${taskId}; потрібен навмисно оновлений baseline`);
  }
}

const currentK = positiveInteger(process.env.EVAL_K, 3);
const regressions: string[] = [];

for (const [taskId, runs] of groups) {
  const expected = baseline[taskId];
  if (expected === undefined) {
    throw new Error(`У baseline відсутній запис для задачі ${taskId}`);
  }

  if (expected.frozen_at !== frozenAt) {
    throw new Error(
      `${taskId}: frozen_at ${frozenAt} не збігається з baseline ${expected.frozen_at}`,
    );
  }

  if (runs.length !== currentK) {
    throw new Error(`${taskId}: очікував ${currentK} поточних спроб, отримав ${runs.length}`);
  }

  if (expected.pow_k === 1 && !runs.every((run) => run.pass)) {
    const passed = runs.filter((run) => run.pass).length;
    regressions.push(
      `${taskId}: baseline pass^${expected.k}=1, поточні ${passed}/${runs.length}`,
    );
  }
}

if (regressions.length > 0) {
  console.error(`РЕГРЕСІЯ:\n${regressions.join('\n')}`);
  process.exit(1);
}

console.log(
  `Регресій не виявлено: ${groups.size} задач, current k=${currentK}, frozen_at=${frozenAt}`,
);