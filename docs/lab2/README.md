# Лабораторна 2 — індекс і докази

Усі посилання на файли — відносно кореня репозиторію. Гілка доказів: [`lab2/gate-smoke-test`](https://github.com/AdamT3H/AI-Lab1/tree/lab2/gate-smoke-test).

## Специфікація та набір оцінювання

| Артефакт | Призначення |
|---|---|
| [`spec.md`](spec.md) | Специфікація та критерії приймання A1–A7 |
| [`eval-set.md`](eval-set.md) | Опис еталонного набору |
| [`golden/queries.jsonl`](golden/queries.jsonl) | Заморожений набір із 20 запитів |
| [`baseline.md`](baseline.md) | Результати базової лінії |
| [`calibration/`](calibration/) | Артефакти калібрування оцінювання |
| [`../../scripts/validate-golden.ts`](../../scripts/validate-golden.ts) | Перевірка структури еталонного набору |
| [`../../scripts/baseline.ts`](../../scripts/baseline.ts) | Прогін базової лінії |
| [`eval-report.md`](eval-report.md) | Порівняння baseline і пошуку, метрики та обмеження |

## Індекс і retrieval

| Артефакт | Призначення |
|---|---|
| [`indexing.md`](indexing.md) | Методика та результати індексації |
| [`../../data/index.json`](../../data/index.json) | Згенерований індекс |
| [`retrieval.md`](retrieval.md) | Опис гібридного пошуку й цитування |
| [`../../src/rag/bm25.ts`](../../src/rag/bm25.ts) | Пошук BM25 |
| [`../../src/rag/rrf.ts`](../../src/rag/rrf.ts) | Злиття рейтингів |
| [`../../src/rag/search.ts`](../../src/rag/search.ts) | Гібридний пошук |
| [`../../src/rag/cite.ts`](../../src/rag/cite.ts) | Формування та перевірка цитат |
| [`../../tests/retrieval.test.ts`](../../tests/retrieval.test.ts) | Тести retrieval |

## Граф, бюджет і субагенти

| Артефакт | Призначення |
|---|---|
| [`budget.md`](budget.md) | Граф залежностей, бюджет, виміри ширин і висновок |
| [`subagents.md`](subagents.md) | Делегування, залежності субагентів і докази |
| [`autonomy-log.md`](autonomy-log.md) | Журнал автономності та межі делегування |
| [`../../scripts/parallel-eval.ts`](../../scripts/parallel-eval.ts) | Скрипт вимірювання паралельних прогонів |
| [`parallel-run.json`](parallel-run.json) | Результат останнього прогону; архіви ширин — поруч, якщо додані |

## MCP-сервер та інтеграція

| Артефакт | Призначення |
|---|---|
| [`mcp-spec.md`](mcp-spec.md) | Специфікація інструментів і меж безпеки |
| [`../../src/mcp/tools.ts`](../../src/mcp/tools.ts) | Zod-схеми та обробники інструментів |
| [`../../src/mcp/server.ts`](../../src/mcp/server.ts) | Реєстрація інструментів і stdio-транспорт |
| [`../../tests/mcp.test.ts`](../../tests/mcp.test.ts) | Тести нормального виклику, схеми й відмови |
| [`mcp-integration.md`](mcp-integration.md) | Підключення до агента та клієнта застосунку |
| [`../../scripts/mcp-demo.ts`](../../scripts/mcp-demo.ts) | MCP-клієнт застосунку |
| [`traces/`](traces/) | Траси й транскрипти фактичних викликів |

## Критерії приймання

| Критерій | Доказ |
|---|---|
| A1 — typecheck, lint, tests, build | [CI workflow](../../.github/workflows/ci.yml), [останній успішний CI](https://github.com/AdamT3H/AI-Lab1/actions/runs/46702643192) |
| A2 — 20 валідних запитів | [`golden/queries.jsonl`](golden/queries.jsonl), [`validate-golden.ts`](../../scripts/validate-golden.ts) |
| A3 — baseline і пошукове оцінювання | [`baseline.md`](baseline.md), [`eval-report.md`](eval-report.md), [`baseline.ts`](../../scripts/baseline.ts), `scripts/eval-run.ts` |
| A4 — валідні цитати | [`cite.ts`](../../src/rag/cite.ts), [`retrieval.test.ts`](../../tests/retrieval.test.ts), [`eval-report.md`](eval-report.md) |
| A5 — read-only MCP і відмова поза корпусом | [`mcp-spec.md`](mcp-spec.md), [`tools.ts`](../../src/mcp/tools.ts), [`mcp.test.ts`](../../tests/mcp.test.ts) |
| A6 — виклики з агента й застосунку | [`mcp-integration.md`](mcp-integration.md), [`traces/`](traces/) |
| A7 — CI без мережевих API-ключів | [CI workflow](../../.github/workflows/ci.yml), [CI run](https://github.com/AdamT3H/AI-Lab1/actions/runs/46702643192) |

## Коміти, що закріплюють основні етапи

| Етап | Коміт |
|---|---|
| Початкова специфікація Лабораторної 2 | [`1a92950`](https://github.com/AdamT3H/AI-Lab1/commit/1a9295032f4f8ed4613f506d1b44aa6d2634cc0b) |
| Валідатор еталонного набору | [`4c66af9`](https://github.com/AdamT3H/AI-Lab1/commit/4c66af9efc146b4371e2e8e896dc59cc1cdd225d) |
| Тести валідатора | [`9c2adf1`](https://github.com/AdamT3H/AI-Lab1/commit/9c2adf116449f9d55a7e73b883f3546591886e39) |
| Замороження 20 запитів | [`553405c`](https://github.com/AdamT3H/AI-Lab1/commit/553405c175266959ef6b3df146ed91a44a143603) |
| Baseline без retrieval | [`164a74c`](https://github.com/AdamT3H/AI-Lab1/commit/164a74cb2ebd105f827f77fdab08fdedd6334635) |
| Верифікатор | [`6c1e273`](https://github.com/AdamT3H/AI-Lab1/commit/6c1e27329ec1f3484e2141b3d5e454255126b9c1) |
| Індексація | [`9f20fd6`](https://github.com/AdamT3H/AI-Lab1/commit/9f20fd6e9cd66268e31e6346d58b4cf86e9e84e7) |
| Гібридний retrieval і цитати | [`38bd182`](https://github.com/AdamT3H/AI-Lab1/commit/38bd182fff19f732fe8ce034e8612440cc1c7de9) |

## CI та верифікатор

- [CI для `38bd182` — success](https://github.com/AdamT3H/AI-Lab1/actions/runs/46702643192)
- [Ще один успішний CI для `38bd182`](https://github.com/AdamT3H/AI-Lab1/actions/runs/46702626517)
- [Verifier gate для `38bd182` — success](https://github.com/AdamT3H/AI-Lab1/actions/runs/46702642838)
- [Verifier gate для `6c1e273` — success](https://github.com/AdamT3H/AI-Lab1/actions/runs/46614750518)
- [Verifier gate для `8f47257` — failure](https://github.com/AdamT3H/AI-Lab1/actions/runs/46612987316); наступний успішний прогін — на `6c1e273`.

**Актуальність:** наведені CI-прогони завершилися на коміті `38bd182` і не перевіряють пізніші локальні зміни MCP. Після коміту та push цих змін додати сюди посилання на нові CI і Verifier gate runs. Так само додати посилання на локальні коміти MCP після того, як вони будуть опубліковані.