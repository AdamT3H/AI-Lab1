import { resolve } from 'node:path';
import { cosineSimilarity } from 'ai';

import { geminiEmbedder } from '../src/rag/embed';
import { bm25From, DEPTH } from '../src/rag/search';
import { loadIndex } from '../src/rag/store';
import { searchBm25 } from '../src/rag/bm25';
import { rrf, RRF_K } from '../src/rag/rrf';

const args = process.argv.slice(2);
const explain = args.includes('--explain');
const query = args.filter((arg) => arg !== '--explain').join(' ').trim();

if (query === '') {
  throw new Error('Вкажіть текст запиту.');
}

const embedder = geminiEmbedder(768);
const index = loadIndex(resolve('data/index.json'), embedder);
const words = bm25From(index);
const queryVector = await embedder.embedQuery(query);

const vectorResults = index.chunks
  .map((chunk) => ({
    id: chunk.id,
    score: cosineSimilarity(queryVector, chunk.vector),
  }))
  .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  .slice(0, DEPTH);

const wordResults = searchBm25(words, query, DEPTH);
const fused = rrf(
  [vectorResults.map((item) => item.id), wordResults.map((item) => item.id)],
  RRF_K,
);

const print = (
  title: string,
  results: readonly { id: string; score: number }[],
): void => {
  console.log(`\n${title}`);
  results.forEach((result, i) => {
    console.log(`${String(i + 1).padStart(2)}  ${result.id}  ${result.score.toFixed(5)}`);
  });
};

if (explain) {
  print('Вектор (cosine)', vectorResults);
  print('Слова (BM25)', wordResults);
  print('Злиття (RRF, k=60)', fused);
} else {
  print('Гібридний пошук (топ-5)', fused.slice(0, 5));
}