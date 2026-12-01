import type { IndexedChunk } from './store';

export interface Citation {
  readonly chunkId: string;
  readonly docId: string;
  readonly heading: string;
  /** 0-based зсуви в нормалізованому тексті документа. */
  readonly start: number;
  readonly end: number;
  readonly quote: string;
}

export function toCitation(chunk: IndexedChunk, quote: string): Citation {
  return {
    chunkId: chunk.id,
    docId: chunk.docId,
    heading: chunk.heading,
    start: chunk.start,
    end: chunk.end,
    quote,
  };
}

export function renderCitation(citation: Citation): string {
  const heading = citation.heading === '' ? '' : ` › ${citation.heading}`;
  return `[${citation.chunkId}] ${citation.docId}${heading} · символи ${citation.start}–${citation.end}`;
}

export function renderContext(chunks: readonly IndexedChunk[]): string {
  return chunks
    .map((chunk) =>
      `[${chunk.id}] ${chunk.docId}${chunk.heading === '' ? '' : ` › ${chunk.heading}`}\n${chunk.text}`,
    )
    .join('\n\n---\n\n');
}

const CITED_ID = /\[([a-z0-9][a-z0-9-]*#\d{4})]/gi;

export function validateAnswer(
  answer: string,
  served: readonly IndexedChunk[],
): string[] {
  const problems: string[] = [];
  const servedIds = new Set(served.map((chunk) => chunk.id));
  const citedIds = [...answer.matchAll(CITED_ID)].map((match) => match[1]);

  if (citedIds.length === 0) {
    problems.push('у відповіді немає жодної цитати');
  }

  for (const id of citedIds) {
    if (id !== undefined && !servedIds.has(id)) {
      problems.push(`цитата [${id}]: такого фрагмента асистентові не давали`);
    }
  }

  return problems;
}