import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { chatCompletionsModel } from '../src/agent/adapters';
import type { Message } from '../src/agent/agent-loop';
import { priceUsd } from '../src/cost';
import { CATALOG, MODELS, type ModelSpec } from '../src/models';
import { renderContext } from '../src/rag/cite';
import { geminiEmbedder } from '../src/rag/embed';
import { bm25From, hybridSearch } from '../src/rag/search';
import { loadIndex } from '../src/rag/store';

interface Budget {
  readonly maxBranches: number;
  readonly maxTokens: number;
  readonly maxWallMs: number;
}

const BUDGET: Budget = {
  maxBranches: 8,
  maxTokens: 60_000,
  maxWallMs: 10 * 60_000,
};

interface Entry {
  id: string;
  query: string;
  must_cite: string[];
}

interface BranchResult {
  id: string;
  inputTokens: number;
  outputTokens: number;
  listCostUsd: number;
  ms: number;
}

type Provider = 'google' | 'ollama';

function readModel(provider: Provider): {
  spec: ModelSpec;
  url: string;
  headers: Readonly<Record<string, string>>;
} {
  if (provider === 'ollama') {
    return {
      spec: MODELS.local,
      url: `${MODELS.local.baseUrl}/v1/chat/completions`,
      headers: {},
    };
  }

  const modelId = (process.env.BASELINE_MODEL ?? 'gemini-3.5-flash-lite').trim();
  const apiKey = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) throw new Error('Для Google-моделі задай API key у .env.local');

  if (modelId === 'gemini-3.5-flash-lite') {
    return {
      spec: CATALOG['gemini-3.5-flash-lite'],
      url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      headers: { Authorization: `Bearer ${apiKey}` },
    };
  }

  if (modelId === 'gemini-3.8-flash') {
    return {
      spec: CATALOG['gemini-3.8-flash'],
      url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      headers: { Authorization: `Bearer ${apiKey}` },
    };
  }

  throw new Error('Для Google підтримуються gemini-3.5-flash-lite або gemini-3.8-flash');
}

async function runPool<T>(
  tasks: readonly (() => Promise<T>)[],
  budget: Budget,
  spentTokens: () => number,
): Promise<{ results: (T | Error)[]; stoppedEarly: boolean }> {
  const results: (T | Error)[] = new Array(tasks.length);
  const startedAt = performance.now();
  let next = 0;
  let stoppedEarly = false;

  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      if (
        spentTokens() >= budget.maxTokens ||
        performance.now() - startedAt >= budget.maxWallMs
      ) {
        stoppedEarly = true;
        return;
      }

      const i = next++;
      try {
        results[i] = await tasks[i]!();
      } catch (error) {
        results[i] = error instanceof Error ? error : new Error(String(error));
      }
    }
  };

  const width = Math.min(budget.maxBranches, tasks.length);
  await Promise.all(Array.from({ length: width }, worker));
  return { results, stoppedEarly };
}

const width = Number(process.argv[2] ?? 1);
if (!Number.isInteger(width) || width < 1 || width > BUDGET.maxBranches) {
  throw new Error(`Ширина має бути цілим числом від 1 до ${BUDGET.maxBranches}`);
}

const providerValue = (process.env.BASELINE_PROVIDER ?? 'google').trim().toLowerCase();
if (providerValue !== 'google' && providerValue !== 'ollama') {
  throw new Error('BASELINE_PROVIDER має бути google або ollama');
}
const provider: Provider = providerValue;
const { spec, url, headers } = readModel(provider);
const model = chatCompletionsModel({ url, model: spec.id, headers });

const entries = readFileSync('docs/lab2/golden/queries.jsonl', 'utf8')
  .replace(/^\uFEFF/, '')
  .split(/\r?\n/)
  .filter((line) => line.trim() !== '')
  .map((line) => JSON.parse(line) as Entry);

const embedder = geminiEmbedder(768);
const index = loadIndex('data/index.json', embedder);
const words = bm25From(index);
const K = 5;
const SYSTEM_PROMPT =
  'Ти корисний асистент. Відповідай на запитання користувача стисло й тією самою мовою. ' +
  'Не стверджуй, що бачив документи або джерела. Якщо не знаєш відповіді, скажи про це прямо.';

let spentTokens = 0;

let nextModelStartAt = 0;

async function waitForModelSlot(): Promise<void> {
  const now = Date.now();
  const startAt = Math.max(now, nextModelStartAt);
  nextModelStartAt = startAt + 5_000;
  await new Promise<void>((resolve) => setTimeout(resolve, startAt - now));
}

const tasks = entries.map((entry) => async (): Promise<BranchResult> => {
  const started = performance.now();
  const searchHits = await hybridSearch(index, words, embedder, entry.query, K);
  const context = renderContext(searchHits.map((hit) => hit.chunk));
  const messages: Message[] = [{
    role: 'user',
    text: `${entry.query}\n\nЗнайдений контекст:\n${context}`,
  }];

  await waitForModelSlot();

  const turn = await model(SYSTEM_PROMPT, messages, []);
  const inputTokens = turn.usage.inputTokens ?? 0;
  const outputTokens = turn.usage.outputTokens ?? 0;
  spentTokens += inputTokens + outputTokens;

  return {
    id: entry.id,
    inputTokens,
    outputTokens,
    listCostUsd: priceUsd(spec, turn.usage),
    ms: Math.round(performance.now() - started),
  };
});

const budget: Budget = { ...BUDGET, maxBranches: width };
const wallStart = performance.now();
const { results, stoppedEarly } = await runPool(tasks, budget, () => spentTokens);
const wallMs = Math.round(performance.now() - wallStart);

const completed = results.filter((result): result is BranchResult => !(result instanceof Error));
const failed = results.filter((result): result is Error => result instanceof Error);

const output = 'docs/lab2/parallel-run.json';
mkdirSync(dirname(output), { recursive: true });
writeFileSync(
  output,
  `${JSON.stringify({
    runAt: new Date().toISOString(),
    model: `${spec.id} / ${spec.provider}`,
    k: K,
    budget,
    wallMs,
    sumBranchMs: completed.reduce((sum, branch) => sum + branch.ms, 0),
    inputTokens: completed.reduce((sum, branch) => sum + branch.inputTokens, 0),
    outputTokens: completed.reduce((sum, branch) => sum + branch.outputTokens, 0),
    listCostUsd: completed.reduce((sum, branch) => sum + branch.listCostUsd, 0),
    done: completed.length,
    failed: failed.map((error) => error.message),
    stoppedEarly,
    branches: completed,
  }, null, 2)}\n`,
  'utf8',
);

console.log({
  width,
  wallMs,
  sumBranchMs: completed.reduce((sum, branch) => sum + branch.ms, 0),
  inputTokens: completed.reduce((sum, branch) => sum + branch.inputTokens, 0),
  outputTokens: completed.reduce((sum, branch) => sum + branch.outputTokens, 0),
  listCostUsd: completed.reduce((sum, branch) => sum + branch.listCostUsd, 0),
  done: completed.length,
  failed: failed.length,
  stoppedEarly,
});