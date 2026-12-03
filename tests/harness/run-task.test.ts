import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { runTask, type AgentResult, type Task } from '../../scripts/harness/run-task';

const temporaryDirs: string[] = [];

const task: Task = {
  id: 't-test',
  input: 'Тестова задача',
  acceptance: ['npm run typecheck'],
  budget: {
    max_turns: 10,
    max_usd: 0,
    timeout_s: 30,
  },
};

function createFixture() {
  const root = mkdtempSync(join(tmpdir(), 'harness-run-task-'));
  temporaryDirs.push(root);

  const worktree = join(root, 'worktree');
  const outDir = join(root, 'runs');

  execFileSync('git', ['init', '-q', worktree]);
  execFileSync('git', ['config', 'user.email', 'harness-test@example.invalid'], {
    cwd: worktree,
  });
  execFileSync('git', ['config', 'user.name', 'Harness Test'], {
    cwd: worktree,
  });

  writeFileSync(join(worktree, 'base.txt'), 'initial\n');
  execFileSync('git', ['add', 'base.txt'], { cwd: worktree });
  execFileSync('git', ['commit', '-m', 'test fixture'], { cwd: worktree });

  return { worktree, outDir };
}

function checkAcceptance() {
  return [{ cmd: 'npm run typecheck', exit: 0 }];
}

function runWithAgent(agentResult: AgentResult) {
  const fixture = createFixture();

  const record = runTask(task, {
    ...fixture,
    agentPath: 'test-double',
    runner: () => agentResult,
    check: checkAcceptance,
  });

  return { ...fixture, record };
}

function expectAllArtifacts(artifactDir: string) {
  const expectedFiles = [
    'patch.diff',
    'output.txt',
    'agent.log',
    'run.json',
  ];

  for (const file of expectedFiles) {
    expect(() => readFileSync(join(artifactDir, file))).not.toThrow();
  }

  return JSON.parse(
    readFileSync(join(artifactDir, 'run.json'), 'utf8'),
  ) as {
    exit_status: string;
    duration_s: number;
    artifact_dir: string;
  };
}

afterEach(() => {
  for (const directory of temporaryDirs.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('runTask', () => {
  it('пише артефакти й журнал, якщо агент завершується з помилкою', () => {
    const { record } = runWithAgent({
      exitCode: 1,
      stdout: '',
      stderr: 'Агент завершився з помилкою',
      timedOut: false,
    });

    const journal = expectAllArtifacts(record.artifact_dir);

    expect(record.exit_status).toBe('agent_failed');
    expect(journal.exit_status).toBe('agent_failed');
    expect(journal.artifact_dir).toBe(record.artifact_dir);
  });

  it('пише успішний журнал, якщо агент не вніс змін', () => {
    const { record } = runWithAgent({
      exitCode: 0,
      stdout: 'Завершено без змін',
      stderr: '',
      timedOut: false,
    });

    const journal = expectAllArtifacts(record.artifact_dir);

    expect(record.exit_status).toBe('ok');
    expect(record.acceptance_passed).toBe(true);
    expect(journal.exit_status).toBe('ok');
  });

  it('пише журнал і статус timeout, якщо вичерпано бюджет часу', () => {
    const { record } = runWithAgent({
      exitCode: 1,
      stdout: '',
      stderr: 'Час виконання вичерпано',
      timedOut: true,
    });

    const journal = expectAllArtifacts(record.artifact_dir);

    expect(record.exit_status).toBe('timeout');
    expect(journal.exit_status).toBe('timeout');
  });
});