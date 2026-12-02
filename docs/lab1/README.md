# Лабораторна 2 — індекс і докази

Гілка роботи: [`lab2/gate-smoke-test`](https://github.com/AdamT3H/AI-Lab1/tree/lab2/gate-smoke-test).  
Цей README — навігація за специфікаціями, реалізацією, вимірюваннями та доказами.

## Специфікація й оцінювання

| Артефакт | Призначення |
|---|---|
| [`spec.md`](spec.md) | Специфікація проєкту та критерії приймання A1–A7 |
| [`eval-set.md`](eval-set.md) | Опис еталонного набору |
| [`golden/queries.jsonl`](golden/queries.jsonl) | Заморожений набір із 20 запитів |
| [`baseline.md`](baseline.md) | Результати базової лінії без retrieval |
| [`eval-report.md`](eval-report.md) | Порівняння baseline і пошуку, помилки та обмеження |
| [`../../scripts/validate-golden.ts`](../../scripts/validate-golden.ts) | Валідація еталонного набору |
| [`../../scripts/baseline.ts`](../../scripts/baseline.ts) | Запуск baseline |
| [`../../scripts/eval-run.ts`](../../scripts/eval-run.ts) | Запуск оцінювання з retrieval |

## Індекс і пошук

| Артефакт | Призначення |
|---|---|
| [`indexing.md`](indexing.md) | Методика й результати індексації |
| [`../../data/index.json`](../../data/index.json) | Згенерований індекс документів |
| [`retrieval.md`](retrieval.md) | Опис гібридного пошуку та цитування |
| [`../../src/rag/bm25.ts`](../../src/rag/bm25.ts) | Пошук BM25 |
| [`../../src/rag/rrf.ts`](../../src/rag/rrf.ts) | Злиття рейтингів |
| [`../../src/rag/search.ts`](../../src/rag/search.ts) | Гібридний пошук |
| [`../../src/rag/cite.ts`](../../src/rag/cite.ts) | Формування й перевірка цитат |
| [`../../tests/retrieval.test.ts`](../../tests/retrieval.test.ts) | Тести retrieval |

## Паралельність, бюджет і субагенти

| Артефакт | Призначення |
|---|---|
| [`budget.md`](budget.md) | Граф залежностей, бюджет, вимірювання ширин і висновок |
| [`subagents.md`](subagents.md) | Ролі, залежності та докази делегування |
| [`autonomy-log.md`](autonomy-log.md) | Журнал автономності |
| [`../../scripts/parallel-eval.ts`](../../scripts/parallel-eval.ts) | Скрипт вимірювання паралельних прогонів |
| [`parallel-run.json`](parallel-run.json) | JSON останнього прогону |
| [`parallel-run-width-1.json`](parallel-run-width-1.json) | Прогін ширини 1 |
| [`parallel-run-width-2.json`](parallel-run-width-2.json) | Прогін ширини 2 |
| [`parallel-run-width-4.json`](parallel-run-width-4.json) | Прогін ширини 4 |
| [`parallel-run-width-8.json`](parallel-run-width-8.json) | Прогін ширини 8 |

## MCP-сервер та інтеграція

| Артефакт | Призначення |
|---|---|
| [`mcp-spec.md`](mcp-spec.md) | Контракти інструментів і вимоги безпеки |
| [`../../src/mcp/tools.ts`](../../src/mcp/tools.ts) | Схеми та обробники MCP-інструментів |
| [`../../src/mcp/server.ts`](../../src/mcp/server.ts) | Реєстрація інструментів і stdio-транспорт |
| [`../../tests/mcp.test.ts`](../../tests/mcp.test.ts) | Тести виклику, валідації та відмови |
| [`mcp-integration.md`](mcp-integration.md) | Підключення агента й клієнта застосунку |
| [`../../scripts/mcp-demo.ts`](../../scripts/mcp-demo.ts) | MCP-клієнт застосунку |
| [`traces/mcp-calls.jsonl`](traces/mcp-calls.jsonl) | Журнал фактичних викликів MCP |
| [`traces/`](traces/) | Скріншоти або транскрипти викликів |

## Докази за критеріями приймання

| Критерій | Артефакти |
|---|---|
| A1 — typecheck, lint, tests і build | [`CI workflow`](../../.github/workflows/ci.yml), [`Verifier workflow`](../../.github/workflows/verify.yml) |
| A2 — 20 валідних запитів | [`golden/queries.jsonl`](golden/queries.jsonl), [`validate-golden.ts`](../../scripts/validate-golden.ts) |
| A3 — baseline і пошукове оцінювання | [`baseline.md`](baseline.md), [`eval-report.md`](eval-report.md), [`baseline.ts`](../../scripts/baseline.ts), [`eval-run.ts`](../../scripts/eval-run.ts) |
| A4 — валідні цитати | [`cite.ts`](../../src/rag/cite.ts), [`retrieval.test.ts`](../../tests/retrieval.test.ts), [`eval-report.md`](eval-report.md) |
| A5 — read-only MCP і відмова поза корпусом | [`mcp-spec.md`](mcp-spec.md), [`tools.ts`](../../src/mcp/tools.ts), [`mcp.test.ts`](../../tests/mcp.test.ts) |
| A6 — виклики з агента й застосунку | [`mcp-integration.md`](mcp-integration.md), [`traces/`](traces/), [`mcp-calls.jsonl`](traces/mcp-calls.jsonl) |
| A7 — CI без мережевих API-ключів | [`CI workflow`](../../.github/workflows/ci.yml) |

### Історичні CI-прогони

Ці прогони завершилися на комітах до MCP-змін; вони не є CI-перевіркою пізнішого локального MCP-коду.

- [CI для `38bd182` — success](https://github.com/AdamT3H/AI-Lab1/actions/runs/46702643192)
- [Повторний CI для `38bd182` — success](https://github.com/AdamT3H/AI-Lab1/actions/runs/46702626517)
- [Verifier gate для `38bd182` — success](https://github.com/AdamT3H/AI-Lab1/actions/runs/46702642838)
- [Verifier gate для `6c1e273` — success](https://github.com/AdamT3H/AI-Lab1/actions/runs/46614750518)
- [Verifier gate для `8f47257` — failure](https://github.com/AdamT3H/AI-Lab1/actions/runs/46612987316)

Після публікації фінальних змін додати посилання на відповідні нові CI та Verifier gate runs.

## Основні коміти

- [Початкова специфікація Лабораторної 2 — `1a92950`](https://github.com/AdamT3H/AI-Lab1/commit/1a9295032f4f8ed4613f506d1b44aa6d2634cc0b)
- [Валідатор набору — `4c66af9`](https://github.com/AdamT3H/AI-Lab1/commit/4c66af9efc146b4371e2e8e896dc59cc1cdd225d)
- [Тести валідатора — `9c2adf1`](https://github.com/AdamT3H/AI-Lab1/commit/9c2adf116449f9d55a7e73b883f3546591886e39)
- [Замороження golden-набору — `553405c`](https://github.com/AdamT3H/AI-Lab1/commit/553405c175266959ef6b3df146ed91a44a143603)
- [Baseline — `164a74c`](https://github.com/AdamT3H/AI-Lab1/commit/164a74cb2ebd105f827f77fdab08fdedd6334635)
- [Верифікатор — `6c1e273`](https://github.com/AdamT3H/AI-Lab1/commit/6c1e27329ec1f3484e2141b3d5e454255126b9c1)
- [Індексація — `9f20fd6`](https://github.com/AdamT3H/AI-Lab1/commit/9f20fd6e9cd66268e31e6346d58b4cf86e9e84e7)
- [Гібридний retrieval і цитати — `38bd182`](https://github.com/AdamT3H/AI-Lab1/commit/38bd182fff19f732fe8ce034e8612440cc1c7de9)

Після push додати сюди посилання на окремий коміт MCP-специфікації, коміти реалізації MCP та коміт цього індексу, якщо вони відсутні серед наведених.