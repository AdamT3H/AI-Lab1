import { describe, expect, it } from 'vitest';

import { buildBm25, searchBm25, tokenize } from '../src/rag/bm25';
import {
  renderContext,
  renderCitation,
  toCitation,
  validateAnswer,
} from '../src/rag/cite';
import { fakeEmbedder, type Embedder } from '../src/rag/embed';
import { rrf } from '../src/rag/rrf';
import { bm25From, hybridSearch } from '../src/rag/search';
import { RULE, type Chunk } from '../src/rag/chunk';
import type { IndexFile, IndexedChunk } from '../src/rag/store';

const miniDocs = [
  { id: 'c-1', text: 'Помилка E-418 означає, що формат заявки не підтримується.' },
  { id: 'c-2', text: 'Відмова у реєстрації оскаржується протягом тридцяти днів.' },
  { id: 'c-3', text: 'Заявка подається через особистий кабінет.' },
] as const;

async function makeMiniIndex(embedder: Embedder): Promise<IndexFile> {
  const vectors = await embedder.embedDocuments(miniDocs.map((doc) => doc.text));

  const chunks: IndexedChunk[] = miniDocs.map((doc, i) => {
    const vector = vectors[i];
    if (vector === undefined) throw new Error(`Немає тестового вектора для ${doc.id}`);

    const chunk: Chunk = {
      id: `${doc.id}#0000`,
      docId: doc.id,
      heading: '',
      start: 0,
      end: doc.text.length,
      text: doc.text,
    };

    return { ...chunk, vector };
  });

  return {
    version: 1,
    builtAt: '2026-01-01T00:00:00.000Z',
    embedder: embedder.id,
    dimensions: embedder.dimensions,
    rule: RULE,
    normalization: 'Тестовий мінікорпус',
    documents: miniDocs.map((doc) => ({
      id: doc.id,
      path: `test/${doc.id}.md`,
      chars: doc.text.length,
      sha256: 'test',
    })),
    chunks,
  };
}

describe('RRF', () => {
  it('відтворює приклад із методички й рахує ранги з одиниці', () => {
    const fused = rrf([['A', 'B', 'C'], ['C', 'A', 'D']]);

    expect(fused.map((item) => item.id)).toEqual(['A', 'C', 'B', 'D']);
    expect(fused.find((item) => item.id === 'A')?.score).toBeCloseTo(1 / 61 + 1 / 62, 10);
    expect(fused.find((item) => item.id === 'C')?.score).toBeCloseTo(1 / 63 + 1 / 61, 10);
  });

  it('не додає бал за список, у якому фрагмента немає', () => {
    const fused = rrf([['A', 'B'], ['A']]);

    expect(fused.find((item) => item.id === 'B')?.score).toBeCloseTo(1 / 62, 10);
  });
});

describe('BM25', () => {
  const index = buildBm25(miniDocs);

  it('токенізує кирилицю та код помилки', () => {
    expect(tokenize('Помилка E-418')).toEqual(['помилка', '418']);
  });

  it('знаходить фрагмент із рідкісним точним кодом', () => {
    expect(searchBm25(index, 'E-418')[0]?.id).toBe('c-1');
  });

  it('повертає порожній список, якщо спільних слів немає', () => {
    expect(searchBm25(index, 'куди звертатися після відхилення')).toEqual([]);
  });
});

describe('цитати', () => {
  const served = [{
    id: 'doc-03#0004',
    docId: 'doc-03',
    heading: 'Розділ 4',
    start: 100,
    end: 150,
    text: 'Тридцять днів на оскарження.',
    vector: [],
  }] satisfies IndexedChunk[];

  it('передає ID фрагмента в контексті й форматує посилання', () => {
    const chunk = served[0];
    if (chunk === undefined) throw new Error('Немає тестового фрагмента');

    expect(renderContext(served)).toContain('[doc-03#0004]');
    expect(renderCitation(toCitation(chunk, 'Тридцять днів')))
      .toContain('[doc-03#0004] doc-03 › Розділ 4');
  });

  it('відхиляє відповідь без цитати', () => {
    expect(validateAnswer('Тридцять днів.', served)).toContain('у відповіді немає жодної цитати');
  });

  it('відхиляє цитату на невиданий фрагмент', () => {
    expect(validateAnswer('Відповідь [doc-99#0001].', served).join(' '))
      .toContain('такого фрагмента асистентові не давали');
  });

  it('приймає цитату на виданий фрагмент', () => {
    expect(validateAnswer('Тридцять днів [doc-03#0004].', served)).toEqual([]);
  });
});

describe('гібридний пошук', () => {
  it('об’єднує векторний і словесний пошук на мінікорпусі без мережі', async () => {
    const embedder = fakeEmbedder();
    const index = await makeMiniIndex(embedder);
    const hits = await hybridSearch(index, bm25From(index), embedder, 'E-418');

    expect(hits[0]?.chunk.id).toBe('c-1#0000');
    expect(hits[0]?.rankWords).toBe(1);
    expect(hits[0]?.rankVector).not.toBeNull();
  });
});