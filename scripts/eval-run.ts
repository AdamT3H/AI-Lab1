import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

import { z } from 'zod';

import { chatCompletionsModel } from '../src/agent/adapters';
import type { Message } from '../src/agent/agent-loop';
import { addUsage, priceUsd, ZERO_USAGE, type Usage } from '../src/cost';
import { CATALOG, MODELS, type ModelSpec } from '../src/models';
import { geminiEmbedder } from '../src/rag/embed';
import { renderContext } from '../src/rag/cite';
import { bm25From, hybridSearch } from '../src/rag/search';
import { loadIndex } from '../src/rag/store';
import {
  mean,
  proportionCI95,
  recallAtK,
  reciprocalRank,
  transitions,
  type Hit as MetricHit,
  type Verdict,
} from '../src/metrics';

const Query = z.object({
  id: z.string().min(1),
  query: z.string().min(1),
  expected: z.union([z.string(), z.array(z.string())]),
  must_cite: z.array(z.string()),
  tags: z.array(z.string()),
});

const SYSTEM_PROMPT =
  'Ти корисний асистент. Відповідай на запитання користувача стисло й тією самою мовою. ' +
  'Не стверджуй, що бачив документи або джерела. Якщо не знаєш відповіді, скажи про це прямо.';

type Provider = 'google' | 'ollama';

interface Row {
  id: string;
  tags: string[];
  expected: string | string[];
  must_cite: string[];
  hits: MetricHit[];
  recallAtK: number | null;
  reciprocalRank: number | null;
  answer: string;
  citedDocs: string[];
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  listCostUsd: number;
  verdict: Verdict | null;
  baselineVerdict: Verdict | null;
  citationCorrect: boolean | null;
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

function readQueries(text: string): z.infer<typeof Query>[] {
  const queries: z.infer<typeof Query>[] = [];

  for (const [index, line] of text.replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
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

  if (queries.length === 0) throw new Error('Файл не містить запитів');
  return queries;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').replaceAll('|', '\\|').trim();
}

const K = 5;
const OUT = 'docs/lab2/eval-run.json';

interface RunFile {
  k: number;
  rows: Row[];
}

async function run(file: string): Promise<void> {
  const queries = readQueries(await readFile(file, 'utf8'));
  const provider = readProvider();
  const { spec, url, headers } = readModel(provider);
  const model = chatCompletionsModel({ url, model: spec.id, headers });

  const embedder = geminiEmbedder(768);
  const ragIndex = loadIndex('data/index.json', embedder);
  const words = bm25From(ragIndex);
  const rows: Row[] = [];
  let totalUsage = ZERO_USAGE;

  for (const [queryIndex, entry] of queries.entries()) {
    if (queryIndex > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 5_000));
    }

    const started = performance.now();
    const searchHits = await hybridSearch(ragIndex, words, embedder, entry.query, K);
    const context = renderContext(searchHits.map((hit) => hit.chunk));
    const hits: MetricHit[] = searchHits.map(({ chunk }) => ({
      docId: chunk.docId,
      chunkId: chunk.id,
    }));

    const messages: Message[] = [{
      role: 'user',
      text: `${entry.query}\n\nЗнайдений контекст:\n${context}`,
    }];

    const turn = await model(SYSTEM_PROMPT, messages, []);
    const latencyMs = Math.round(performance.now() - started);
    const answerable = entry.must_cite.length > 0;
    const citedDocs = [...new Set(
      [...turn.text.matchAll(/\[([a-z0-9][a-z0-9-]*)#\d{4}\]/gi)]
        .map((match) => match[1])
        .filter((docId): docId is string => docId !== undefined),
    )];

    rows.push({
      id: entry.id,
      tags: entry.tags,
      expected: entry.expected,
      must_cite: entry.must_cite,
      hits,
      recallAtK: answerable ? recallAtK(hits, entry.must_cite, K) : null,
      reciprocalRank: answerable ? reciprocalRank(hits, entry.must_cite, K) : null,
      answer: turn.text,
      citedDocs,
      inputTokens: turn.usage.inputTokens ?? 0,
      outputTokens: turn.usage.outputTokens ?? 0,
      latencyMs,
      listCostUsd: priceUsd(spec, turn.usage),
      verdict: null,
      baselineVerdict: null,
      citationCorrect: null,
    });

    totalUsage = addUsage(totalUsage, turn.usage);
    const row = rows.at(-1);
    console.log(
      `${entry.id}  recall@${K}=${row?.recallAtK ?? '—'}  ` +
      `rr=${row?.reciprocalRank ?? '—'}  ${oneLine(turn.text)}`,
    );
  }

  mkdirSync('docs/lab2', { recursive: true });
  writeFileSync(
    OUT,
    `${JSON.stringify({
      runAt: new Date().toISOString(),
      model: `${spec.id} / ${spec.provider}`,
      k: K,
      setFile: file,
      totalInputTokens: totalUsage.inputTokens,
      totalOutputTokens: totalUsage.outputTokens,
      rows,
    }, null, 2)}\n`,
    'utf8',
  );

  console.log(`\nЗбережено ${OUT}; запитів: ${rows.length}`);
}

function summary(file: string): void {
  const data = JSON.parse(readFileSync(file, 'utf8')) as RunFile;
  const incomplete = data.rows.filter(
    (row) => row.verdict === null || row.baselineVerdict === null,
  );

  if (incomplete.length > 0) {
    throw new Error(`Спершу вручну заповни verdict і baselineVerdict: ${incomplete.length} рядків`);
  }

  const answerable = data.rows.filter((row) => row.must_cite.length > 0);
  const correct = answerable.filter((row) => row.verdict === 'correct').length;
  const recall = mean(answerable.map((row) => row.recallAtK ?? 0));
  const mrr = mean(answerable.map((row) => row.reciprocalRank ?? 0));
  const ci = proportionCI95(correct, answerable.length);

  console.log(`| Точність (correct / ${answerable.length}) | ${(100 * correct / answerable.length).toFixed(0)}% |`);
  console.log(`| recall@${data.k} | ${recall.toFixed(2)} |`);
  console.log(`| MRR@${data.k} | ${mrr.toFixed(2)} |`);
  console.log(
    `Інтервал точності: ${(100 * ci.p).toFixed(0)}% ± ` +
    `${(100 * ci.halfWidth).toFixed(0)} п. п. (нормальне наближення, ` +
    `n=${answerable.length}, обчислено).`,
  );

  const before = Object.fromEntries(
    data.rows.filter((row) => row.baselineVerdict !== null)
      .map((row) => [row.id, row.baselineVerdict as Verdict]),
  );
  const after = Object.fromEntries(
    data.rows.filter((row) => row.verdict !== null)
      .map((row) => [row.id, row.verdict as Verdict]),
  );

  console.log('\n| було | стало | скільки | запити |');
  console.log('|---|---|---:|---|');
  for (const transition of transitions(before, after)) {
    console.log(
      `| ${transition.from} | ${transition.to} | ${transition.ids.length} | ` +
      `${transition.ids.join(', ')} |`,
    );
  }
}

const [first, second] = process.argv.slice(2);
if (first === '--summary') {
  summary(second ?? OUT);
} else {
  await run(first ?? 'docs/lab2/golden/queries.jsonl');
}