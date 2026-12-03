import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { geminiRunner, runTask, type Task } from './run-task';

function git(args: string[], cwd: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

const repoRoot = process.cwd();
const file = resolve(repoRoot, process.argv[2] ?? 'docs/lab3/tasks.jsonl');
const idIndex = process.argv.indexOf('--id');
const onlyId = idIndex === -1 ? null : process.argv[idIndex + 1];

if (idIndex !== -1 && !onlyId) {
  throw new Error('--id потребує ідентифікатора задачі');
}

const tasks: Task[] = readFileSync(file, 'utf8')
  .replace(/^\uFEFF/, '')
  .split(/\r?\n/)
  .filter((line) => line.trim() !== '')
  .map((line, index) => {
    try {
      return JSON.parse(line) as Task;
    } catch {
      throw new Error(`Некоректний JSON у ${file}, рядок ${index + 1}`);
    }
  })
  .filter((task) => onlyId === null || task.id === onlyId);

if (tasks.length === 0) {
  throw new Error(`У ${file} немає задач${onlyId ? ` з id ${onlyId}` : ''}`);
}

for (const task of tasks) {
  const runId = `${task.id}-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`;
  const branch = `harness/${runId}`;
  const tree = resolve(repoRoot, '..', 'harness-runs', runId);

  mkdirSync(dirname(tree), { recursive: true });
  git(['worktree', 'add', '-b', branch, tree, 'HEAD'], repoRoot);

  if (!existsSync(join(tree, 'node_modules'))) {
    execFileSync('npm', ['ci'], { cwd: tree, stdio: 'inherit' });
  }

  let completed = false;

  try {
    const record = runTask(task, {
      runner: geminiRunner,
      agentPath: 'gemini-cli',
      worktree: tree,
      outDir: resolve(repoRoot, 'runs'),
    });

    const keepRelative = join('docs', 'lab3', 'runs', runId);
    const keep = resolve(repoRoot, keepRelative);
    mkdirSync(dirname(keep), { recursive: true });
    cpSync(record.artifact_dir, keep, { recursive: true });

    writeFileSync(
      join(keep, 'run.json'),
      `${JSON.stringify({ ...record, artifact_dir: keepRelative }, null, 2)}\n`,
      'utf8',
    );

    git(['add', '-A'], tree);

    if (git(['status', '--porcelain'], tree).trim()) {
      git(['commit', '-m', `feat: run harness task ${task.id}`], tree);
      console.log(`Створено коміт у гілці ${branch}`);
    } else {
      console.log(`${task.id}: змін для коміту немає`);
    }

    console.log(`${task.id}: ${record.exit_status}`);
    console.log(`Acceptance: ${record.acceptance_passed ? 'pass' : 'fail'}`);
    console.log(`Артефакти: ${relative(repoRoot, keep)}`);

    completed = true;
  } finally {
    // Якщо коміт не вдався, залишаємо worktree для перевірки й не втрачаємо зміни.
    if (completed) {
      git(['worktree', 'remove', tree], repoRoot);
    }
  }
}