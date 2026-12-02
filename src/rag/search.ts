import { cosineSimilarity } from 'ai';

import type { Embedder } from './embed';
import type { IndexFile, IndexedChunk } from './store';
import { buildBm25, searchBm25, type Bm25Index } from './bm25';
import { rrf, RRF_K } from './rrf';

export const DEPTH = 20;

export interface Hit {
  readonly chunk: IndexedChunk;
  readonly rrf: number;
  readonly cosine: number;
  readonly rankVector: number | null;
  readonly rankWords: number | null;
}

export function bm25From(index: IndexFile): Bm25Index {
  return buildBm25(index.chunks.map((chunk) => ({
    id: chunk.id,
    text: chunk.text,
  })));
}

export async function hybridSearch(
  index: IndexFile,
  words: Bm25Index,
  embedder: Embedder,
  query: string,
  topK = 5,
): Promise<Hit[]> {
  const queryVector = await embedder.embedQuery(query);
  const cosines = new Map(
    index.chunks.map((chunk) => [
      chunk.id,
      cosineSimilarity(queryVector, chunk.vector),
    ]),
  );

  const vectorList = [...cosines.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, DEPTH)
    .map(([id]) => id);

  const wordList = searchBm25(words, query, DEPTH).map((result) => result.id);
  const byId = new Map(index.chunks.map((chunk) => [chunk.id, chunk]));

  const rank = (list: readonly string[], id: string): number | null => {
    const position = list.indexOf(id);
    return position === -1 ? null : position + 1;
  };

  return rrf([vectorList, wordList], RRF_K)
    .slice(0, topK)
    .map(({ id, score }) => {
      const chunk = byId.get(id);
      if (chunk === undefined) {
        throw new Error(`RRF повернув відсутній фрагмент: ${id}`);
      }

      return {
        chunk,
        rrf: score,
        cosine: cosines.get(id) ?? 0,
        rankVector: rank(vectorList, id),
        rankWords: rank(wordList, id),
      };
    });
}