import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { ToolLoopAgent, isStepCount, tool } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { z } from 'zod';

import { resolveInside } from '../../src/agent/tools';
import { MODELS } from '../../src/models';
import type { Task } from './run-task';

function normalizePath(path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/^\.\/+/, '');

  if (
    !normalized ||
    normalized.startsWith('/') ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.split('/').includes('..')
  ) {
    throw new Error(`Недозволений шлях: ${path}`);
  }

  return normalized;
}

async function main(): Promise<void> {
  const rawTask = process.argv[2];
  if (!rawTask) throw new Error('Не передано JSON задачі');

  const task = JSON.parse(rawTask) as Task;
  const maxSteps = task.budget.max_turns;
  if (!Number.isInteger(maxSteps) || maxSteps < 1) {
    throw new RangeError('budget.max_turns має бути додатним цілим числом');
  }

  const root = process.cwd();
  const allowedWrites = new Set((task.files ?? []).map(normalizePath));
  const local = MODELS.local;
  const model = createOpenAICompatible({
    name: 'ollama',
    baseURL: `${local.baseUrl}/v1`,
  })(local.id);

  const agent = new ToolLoopAgent({
    model,
    instructions:
      'Виконуй задачу, використовуючи лише надані файлові інструменти. ' +
      'Працюй тільки всередині робочої копії. Записуй лише у перелічені дозволені файли. ' +
      'Не стверджуй, що зміни зроблені або перевірки пройшли, якщо цього не підтверджують інструменти.',
    tools: {
      list_files: tool({
        description: 'Перелічити файли в теці робочої копії',
        inputSchema: z.object({ path: z.string() }),
        execute: async ({ path }) => readdir(resolveInside(root, normalizePath(path))),
      }),
      read_file: tool({
        description: 'Прочитати текстовий файл у робочій копії',
        inputSchema: z.object({ path: z.string() }),
        execute: async ({ path }) =>
          readFile(resolveInside(root, normalizePath(path)), 'utf8'),
      }),
      write_file: tool({
        description: 'Записати файл із дозволеного списку',
        inputSchema: z.object({ path: z.string(), content: z.string() }),
        execute: async ({ path, content }) => {
          const normalized = normalizePath(path);
          if (!allowedWrites.has(normalized)) {
            throw new Error(`Запис у файл не дозволено: ${normalized}`);
          }

          const destination = resolveInside(root, normalized);
          await mkdir(dirname(destination), { recursive: true });
          await writeFile(destination, content, 'utf8');
          return { ok: true, path: normalized };
        },
      }),
    },
    stopWhen: isStepCount(maxSteps),
  });

  const result = await agent.generate({
    prompt: [
      `Задача ${task.id}:`,
      task.input,
      `Дозволені для запису файли: ${(task.files ?? []).join(', ') || '(немає)'}.`,
      `Acceptance-команди виконає harness після завершення: ${task.acceptance.join('; ')}.`,
    ].join('\n\n'),
  });

  const usage = result.steps.reduce(
    (total, step) => ({
      input_tokens: total.input_tokens + (step.usage.inputTokens ?? 0),
      output_tokens: total.output_tokens + (step.usage.outputTokens ?? 0),
    }),
    { input_tokens: 0, output_tokens: 0 },
  );

  process.stdout.write(
    `${JSON.stringify({
      task_id: task.id,
      text: result.text,
      steps: result.steps.length,
      ...usage,
    })}\n`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});