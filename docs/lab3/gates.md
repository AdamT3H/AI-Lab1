# Ланцюг детермінованих брам

- Workflow: [.github/workflows/gates.yml](https://github.com/AdamT3H/AI-Lab1/blob/main/.github/workflows/gates.yml)
- Порядок: `types → lint → tests → build → record`
- Чому такий порядок: `types` і `lint` — швидкі статичні перевірки; `tests` перевіряє поведінку; `build` — найдорожча перевірка, тому запускається останньою. Вказані нижче хвилини — таймаути, не виміряна тривалість.
- Concurrency: група `${{ github.workflow }}-${{ github.ref }}`, `cancel-in-progress: true`
- Артефакти: `actions/upload-artifact@v7` / `actions/download-artifact@v8`

## 1. Таблиця брам

| брама | що доводить | ліміт часу (хв) | що пише |
|---|---|---:|---|
| `types` | TypeScript-перевірка не виявила помилок типів | 5 | вихід `verdict` і лог перевірки |
| `lint` | код проходить ESLint | 5 | вихід `verdict` і лог перевірки |
| `tests` | автоматичні тести проходять | 10 | вихід `verdict`, артефакт `gate-tests` |
| `build` | проєкт успішно збирається | 15 | вихід `verdict`, артефакт `gate-build` |
| `record` | збирає результати брам; сама не є брамою | 5 | `gate-record.json`; оновлений `run.json`, якщо його знайшли серед артефактів |

Фактичний час виконання окремих брам не зафіксовано.

## 2. Обов'язкові перевірки

Налаштування набору правил на `main` і перелік обов'язкових status checks не підтверджені наданими доказами.  
Потрібні перевірки: `types`, `lint`, `tests`, `build`.  
`Require branches to be up to date before merging`: стан не зафіксований.  
Скріншот налаштувань: не наданий.

## 3. Навмисне падіння

Гілка: `harness/red-2026-12-03` — назву слід звірити з гілкою запуску в GitHub Actions.  
Що зламано: за протоколом навмисного падіння додано тест `expect(true).toBe(false)`, щоб перевірити браму `tests`.

[Список запусків workflow gates](https://github.com/AdamT3H/AI-Lab1/actions/workflows/gates.yml):

| Запуск | Коміт | Результат | Примітка |
|---|---|---|---|
| #1 | [`3b56c18`](https://github.com/AdamT3H/AI-Lab1/commit/3b56c18) — `feat: add lab 3 harness gates` | червоний | `record` не знайшов `scripts/harness/record-gates.mjs` |
| #2 | [`cb71585`](https://github.com/AdamT3H/AI-Lab1/commit/cb71585) — `fix: add gate result recorder` | червоний | `record` впав через відсутню теку `docs/lab3/runs` |
| #3 | [`b5a7ef0`](https://github.com/AdamT3H/AI-Lab1/commit/b5a7ef0) — `fix: add gate result recorder` | зелений | на скриншоті GitHub Actions показує успішний workflow |

Наданих доказів недостатньо, щоб підтвердити, що в одному й тому самому запуску `tests` була єдиною очікувано червоною брамою, `build` став `skipped`, а `record` успішно записав `gate-record.json`. Запуски #1 і #2 не є повним доказом навмисного падіння, бо `record` у них також завершився помилкою. URL окремого запуску та вміст `gate-record.json` не зафіксовані.

## 4. Зв'язок із фабрикою

У повідомлених помилках і скриншоті немає `task_id` чи `artifact_dir` з `run.json`. Зв'язок запуску брам із конкретним прогоном фабрики не зафіксований.