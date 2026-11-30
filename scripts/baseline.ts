/**
 * Базова лінія без пошуку для кроку 01.
 * Мережеві виклики виконуються лише при ручному запуску, не під час тестів.
 *
 * Приклад:
 * npx tsx --env-file=.env.local scripts/baseline.ts docs/lab2/golden/queries.jsonl
 */
import { readFile } from 'node:fs/promises';

import { z } from 'zod';

import { chatCompletionsModel } from '../src/agent/adapters';
import type { Message } from '../src/agent/agent-loop';
import { addUsage, priceUsd, ZERO_USAGE, type Usage } from '../src/cost';
import { CATALOG, MODELS, type ModelSpec } from '../src/models';

const Query = z.object({
  id: z.string().min(1),
  query: z.string().min(1),
  tags: z.array(z.string()),
});

const SYSTEM_PROMPT =
  'Ти корисний асистент. Відповідай на запитання користувача стисло й тією самою мовою. ' +
  'Не стверджуй, що бачив документи або джерела. Якщо не знаєш відповіді, скажи про це прямо.';

type Provider = 'google' | 'ollama';

interface Result {
  readonly id: string;
  readonly tags: readonly string[];
  readonly answer: string;
  readonly usage: Usage;
  readonly latencyMs: number;
  readonly listCostUsd: number;
}

function readProvider(): Provider {
  const value = (process.env.BASELINE_PROVIDER ?? 'google').trim().toLowerCase();

  if (value === 'google' || value === 'ollama') return value;

  throw new Error('BASELINE_PROVIDER має бути google або ollama');
}

function readModel(provider: Provider): {
  readonly spec: ModelSpec;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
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

  if (!apiKey) {
    throw new Error('Для Google-моделі задай GEMINI_API_KEY у .env.local');
  }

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

  throw new Error(
    'Для Google у BASELINE_MODEL підтримуються gemini-3.5-flash-lite або gemini-3.8-flash',
  );
}

function readQueries(text: string): z.infer<typeof Query>[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const queries: z.infer<typeof Query>[] = [];

  for (const [index, line] of lines.entries()) {
    if (line.trim() === '') continue;

    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      throw new Error(`Рядок ${index + 1}: невалідний JSON`);
    }

    const parsed = Query.safeParse(raw);
    if (!parsed.success) {
      throw new Error(`Рядок ${index + 1}: ${z.prettifyError(parsed.error)}`);
    }

    queries.push(parsed.data);
  }

  if (queries.length === 0) {
    throw new Error('Файл не містить запитів');
  }

  return queries;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const lower = sorted[middle - 1];
  const upper = sorted[middle];

  if (lower === undefined || upper === undefined) {
    throw new Error('Неможливо обчислити медіану порожнього списку');
  }

  return sorted.length % 2 === 0 ? (lower + upper) / 2 : upper;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').replaceAll('|', '\\|').trim();
}

const file = process.argv[2] ?? 'docs/lab2/golden/queries.jsonl';
const queries = readQueries(await readFile(file, 'utf8'));
const provider = readProvider();
const { spec, url, headers } = readModel(provider);
const model = chatCompletionsModel({ url, model: spec.id, headers });

const results: Result[] = [];
let totalUsage = ZERO_USAGE;

console.log(`# Базова лінія без пошуку`);
console.log(`- Дата: ${new Date().toISOString().slice(0, 10)}`);
console.log(`- Набір: ${file}; запитів: ${queries.length}`);
console.log(`- Модель і провайдер: ${spec.id} / ${spec.provider}`);
console.log(`- Системний промпт: ${SYSTEM_PROMPT}`);
console.log('- Документів у контексті: 0');
console.log('- У модель передається лише поле query; expected, must_cite і tags не надсилаються.');
console.log('');
console.log('| id | tags | вердикт | відповідь моделі | вхідні токени | вихідні токени | затримка, мс | вартість за прайсом, USD |');
console.log('|---|---|---|---|---:|---:|---:|---:|');

for (const [index, query] of queries.entries()) {
    if (index > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 5_000));
    }
  const messages: Message[] = [{ role: 'user', text: query.query }];
  const started = performance.now();
  const turn = await model(SYSTEM_PROMPT, messages, []);
  const latencyMs = performance.now() - started;
  const answer = oneLine(turn.text);
  const listCostUsd = priceUsd(spec, turn.usage);

  totalUsage = addUsage(totalUsage, turn.usage);
  results.push({
    id: query.id,
    tags: query.tags,
    answer,
    usage: turn.usage,
    latencyMs,
    listCostUsd,
  });

  console.log(
    `| ${query.id} | ${query.tags.join(', ')} | <оцінити> | ${answer || '<порожня відповідь>'} | ` +
      `${turn.usage.inputTokens} | ${turn.usage.outputTokens} | ${Math.round(latencyMs)} | ${listCostUsd.toFixed(6)} |`,
  );
}

const totalListCostUsd = results.reduce((sum, result) => sum + result.listCostUsd, 0);
const latencies = results.map((result) => result.latencyMs);

console.log('');
console.log('## Підсумок вимірювань');
console.log(`- Сумарні токени (вхід / вихід): ${totalUsage.inputTokens} / ${totalUsage.outputTokens}`);
console.log(`- Загальна вартість за прайсом каталогу: $${totalListCostUsd.toFixed(6)}`);
console.log(`- Медіанна затримка: ${(median(latencies) / 1000).toFixed(2)} с`);
console.log('- Цитати: 0% — документи моделі не передавалися.');
console.log('- Вердикти `<оцінити>` потрібно виставити вручну за протоколом у методичці.');