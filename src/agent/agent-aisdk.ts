import { appendFileSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import {
  ToolLoopAgent,
  tool,
  isStepCount,
  Output,
  type LanguageModel,
  type ModelMessage,
  type ToolApprovalResponse,
} from 'ai';
import { google } from '@ai-sdk/google';
import { createOllama } from 'ollama-ai-provider-v2';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { z } from 'zod';
import { CATALOG, MODELS } from '../models';
import { resolveInside } from './tools';

/** Файлова система передається ззовні: у тестах — підробка, у CLI — справжня. */
export interface FileOps {
  list(dir: string): Promise<string[]>;
  read(path: string): Promise<string>;
  write(path: string, content: string): Promise<void>;
}

/** Провайдер — змінною LLM_PROVIDER; модель — з реєстру models.ts. */
export function pickModel(): LanguageModel {
  const local = MODELS.local;
  if (process.env.LLM_PROVIDER === 'ollama') {
    return createOllama({ baseURL: `${local.baseUrl}/api` })(local.id);
  }
  if (process.env.LLM_PROVIDER === 'openai-compatible') {
    return createOpenAICompatible({
      name: 'ollama',
      baseURL: `${local.baseUrl}/v1`,
    })(local.id);
  }
  return google(CATALOG['gemini-3.8-flash'].id);
}

export const Report = z.object({
  summary: z.string(),
  written: z.array(z.string()),
});

function loggedStepLimit(
  maxSteps: number,
  taskId: string,
  stepOffset: number,
  totalSteps: number,
) {
  const inner = isStepCount(maxSteps);
  const wrapped: typeof inner = async (...args) => {
    const hit = await inner(...args);
    if (!hit) return false;
  
    appendFileSync(
      'docs/lab3/stop-log.jsonl',
      `${JSON.stringify({
        at: new Date().toISOString(),
        taskId,
        limit: 'isStepCount',
        step: stepOffset + maxSteps,
        totalSteps,
      })}\n`,
      'utf8',
    );
  
    return true;
  };
  return wrapped;
}

export function createAgent(
  model: LanguageModel,
  fs: FileOps,
  maxSteps = 5,
  taskId = 'agent-aisdk',
  stepOffset = 0,
  totalSteps = stepOffset + maxSteps,
) {
  return new ToolLoopAgent({
    model,
    instructions: 'Ти файловий асистент. Якщо запис відхилено, не повторюй його.',
    tools: {
      list_files: tool({
        description: 'Показати файли в теці (безпечно)',
        inputSchema: z.object({ path: z.string() }),
        execute: async ({ path }) => fs.list(path),
      }),
      read_file: tool({
        description: 'Прочитати текстовий файл (безпечно)',
        inputSchema: z.object({ path: z.string() }),
        execute: async ({ path }) => fs.read(path),
      }),
      write_file: tool({
        description: 'Записати файл (перезаписує вміст)',
        inputSchema: z.object({ path: z.string(), content: z.string() }),
        execute: async ({ path, content }) => {
          await fs.write(path, content);
          return { ok: true, path };
        },
      }),
    },
    toolApproval: { write_file: 'user-approval' },
    stopWhen: loggedStepLimit(maxSteps, taskId, stepOffset, totalSteps),
    ...(process.env.STOP_TEST_FORCE_TOOL === '1'
      ? {}
      : { output: Output.object({ schema: Report }) }),
  });
}

export type Ask = (toolName: string, input: unknown) => Promise<boolean>;

export type AgentFactory = (
  maxSteps: number,
  stepOffset: number,
  totalSteps: number,
) => ReturnType<typeof createAgent>;

/** Двоетапне підтвердження з єдиним лімітом кроків на всю послідовність. */
export async function runWithApproval(
  makeAgent: AgentFactory,
  prompt: string,
  ask: Ask,
  maxSteps = 5,
  taskId = 'agent-aisdk',
) {
  if (!Number.isInteger(maxSteps) || maxSteps < 1) {
    throw new RangeError('maxSteps має бути додатним цілим числом');
  }

  const messages: ModelMessage[] = [{ role: 'user', content: prompt }];
  const first = await makeAgent(maxSteps, 0, maxSteps).generate({
    messages,
    ...(process.env.STOP_TEST_FORCE_TOOL === '1'
      ? { toolChoice: { type: 'tool', toolName: 'list_files' } }
      : {}),
  });

  const remaining = Math.max(0, maxSteps - first.steps.length);
  const approvals: ToolApprovalResponse[] = [];

  if (remaining > 0) {
    for (const part of first.content) {
      if (part.type === 'tool-approval-request' && !part.isAutomatic) {
        const approved = await ask(part.toolCall.toolName, part.toolCall.input);
        approvals.push({
          type: 'tool-approval-response',
          approvalId: part.approvalId,
          approved,
        });
      }
    }
  }

  const second =
    approvals.length > 0 && remaining > 0
      ? await makeAgent(remaining, first.steps.length, maxSteps).generate({
          messages: [
            ...messages,
            ...first.responseMessages,
            { role: 'tool', content: approvals },
          ],
        })
      : undefined;

  const steps = [...first.steps, ...(second?.steps ?? [])].map((step) => step.usage);
  const inputTokens = steps.reduce((total, usage) => total + (usage.inputTokens ?? 0), 0);
  const outputTokens = steps.reduce((total, usage) => total + (usage.outputTokens ?? 0), 0);

  return {
    first,
    final: second ?? first,
    approvals,
    steps,
    inputTokens,
    outputTokens,
    taskId,
  };
}

if (process.argv[1]?.endsWith('agent-aisdk.ts')) {
  const root = process.cwd();
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const taskId = 'agent-aisdk-cli';
  const model = pickModel();

  const fs: FileOps = {
    list: (dir) => readdir(resolveInside(root, dir)),
    read: (path) => readFile(resolveInside(root, path), 'utf8'),
    write: (path, content) => writeFile(resolveInside(root, path), content),
  };

  const makeAgent: AgentFactory = (maxSteps, stepOffset, totalSteps) =>
    createAgent(model, fs, maxSteps, taskId, stepOffset, totalSteps);

  const maxSteps = Number(process.env.STOP_TEST_MAX_STEPS ?? '5');
  if (!Number.isInteger(maxSteps) || maxSteps < 1) {
    throw new RangeError('STOP_TEST_MAX_STEPS має бути додатним цілим числом');
  }

  const run = await runWithApproval(
    makeAgent,
    process.argv[2] ?? 'Створи notes.txt з текстом hi',
    async (name, input) =>
      (await rl.question(`Дозволити ${name} ${JSON.stringify(input)}? (y/n) `))
        .trim() === 'y',
    maxSteps,
    taskId,
  );

  console.dir(
    run.first.steps.map((step, index) => ({
      step: index + 1,
      finishReason: step.finishReason,
      toolCalls: step.toolCalls?.map((call) => call.toolName),
      toolResults: step.toolResults?.map((result) => result.toolName),
    })),
    { depth: null },
  );

  rl.close();

  try {
    console.log(run.final.output);
  } catch {
    console.log('Структурованого виходу немає: агент зупинився на ліміті кроків.');
  }

  console.log({
    inputTokens: run.inputTokens,
    outputTokens: run.outputTokens,
    steps: run.steps,
  });
}