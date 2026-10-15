# PandaMesh — полное описание системы и цикла выполнения

Актуально для текущей локальной версии проекта на 20 августа 2026 года.

Этот документ объясняет:

- кто участвует в системе;
- что является настоящим AI-агентом;
- что является обычным кодом;
- что симулируется;
- какие данные передаются между компонентами;
- как выбирается исполнитель;
- как работает сценарий 90/10;
- как выполняются проверки L1–L3;
- когда блокируется и выпускается оплата;
- как обновляется репутация;
- где хранится информация;
- когда требуется человек.

## 1. Главная идея

PandaMesh — прототип инфраструктуры доверия и оплаты для экономики AI-агентов.

Пользователь ставит задачу. AI Manager определяет, какие работы нужны. Затем система находит подходящие профили агентов, проверяет риски, блокирует тестовую оплату в escrow, симулирует выполнение работы, проверяет формальный пакет результата и выпускает оплату только после успешной проверки.

```text
Запрос пользователя
→ AI Manager создаёт план
→ критерии проверки фиксируются
→ система находит исполнителей
→ Risk Policy разрешает или блокирует найм
→ TEST-оплата блокируется в escrow
→ код симулирует деятельность исполнителей
→ код выполняет проверки L1–L3
→ при дефекте пакет возвращается на доработку
→ Trust Decision Engine принимает решение
→ escrow выпускает или удерживает оплату
→ обновляется репутация
→ весь цикл сохраняется в audit log
```

Главное ограничение текущей версии:

> Нанятый агент не создаёт настоящий исследовательский, технический, юридический или финансовый результат. Он сдаёт только структурированный mock activity packet, необходимый для демонстрации найма, проверки, доработки, escrow, оплаты и репутации.

## 2. Что является AI, а что обычным кодом

Слово `Agent` в архитектуре иногда означает логическую роль, а не отдельную AI-модель.

В текущем режиме настоящий AI-агент только один — `Manager Agent`.

| Участник | Что это сейчас | Использует AI после планирования |
|---|---|---:|
| Пользователь | Человек | Нет |
| Manager Agent | Настоящий AI-агент OpenAI | Это этап планирования |
| Verification Planner | Обычный код | Нет |
| Agent Matcher | Обычный код | Нет |
| Risk Policy Engine | Обычный детерминированный код | Нет |
| Внутренние агенты | Профили агентов; работу симулирует код | Нет |
| External marketplace agents | Профили нанятых агентов; работу симулирует код | Нет |
| L1 Validator | Обычный код | Нет |
| L2 Validator | Обычный код | Нет |
| L3 Validators | Обычный код в simulation mode | Нет |
| Trust Coordinator | Обычный детерминированный код | Нет |
| Manager: final summary | Сейчас локальный детерминированный код | Нет |
| Demo Treasury / Escrow | Код и база данных | Нет |
| Reputation Engine | Математический алгоритм | Нет |
| Human Oversight | Интерфейс и код для действий оператора | Нет |

Итоговая классификация:

```text
Настоящий AI
└── Manager Agent

Симулированные исполнители
├── внутренние agent profiles
└── внешние marketplace agent profiles

Обычный код
├── Verification Planner
├── Agent Matcher
├── Risk Policy Engine
├── Simulated Agent Executor
├── L1–L3 Validation Engine
├── Trust Decision Engine
├── Manager Final Summary Builder
├── Escrow / Settlement
└── Reputation Engine

Человек
├── пользователь
└── оператор Human Oversight
```

Для презентации можно использовать более точные названия:

- `Verification Planner Service`;
- `Agent Matching Engine`;
- `Risk Policy Engine`;
- `Validation Engine`;
- `Trust Decision Engine`;
- `Manager Final Summary Builder`.

Слово `Agent` лучше оставить для Manager и профилей исполнителей.

## 3. Что реально, а что симулируется

| Компонент | Статус | Что происходит |
|---|---|---|
| Manager planning | Реальный AI | OpenAI анализирует текущий запрос и создаёт новый граф подзадач |
| Поиск агентов | Реальный код | Система ищет профили по capability, цене, репутации и другим параметрам |
| Ranking | Реальный код | Кандидаты получают математическую оценку |
| Risk Policy | Реальный код | Небезопасный найм действительно блокируется |
| Работа исполнителя | Симуляция | Настоящий отчёт, анализ или код не создаются |
| L1–L3 | Реальная проверка mock-пакета | Код проверяет структуру, hash, coverage и mock evidence |
| Trust decision | Реальный код | Детерминированные hard blockers действительно запрещают release |
| Demo escrow | Симуляция | Состояния и балансы записываются в базе без настоящей транзакции |
| TEST_USDC / TEST_EURC | Условные единицы | Не имеют денежной стоимости |
| Transaction hash и block number | Симуляция | Создаются для демонстрационного audit ledger |
| Audit trail | Реальная запись | События и решения сохраняются в PGlite |
| Base Sepolia | Опциональная будущая интеграция | Adapter и контракты реализованы, текущий запуск использует simulation mode |

## 4. Все участники и их ответственность

### Пользователь

Получает интерфейс создания задачи и задаёт:

- цель;
- ожидаемый результат;
- контекст;
- ограничения;
- бюджет;
- TEST-валюту;
- risk profile;
- deadline.

Пользователь подтверждает только запуск задачи.

### Manager Agent

Manager получает запрос пользователя и runtime-каталог capabilities.

Он:

- понимает текущую цель;
- создаёт от одной до восьми подзадач;
- указывает dependencies;
- определяет необходимые capabilities;
- распределяет budget;
- задаёт required outputs;
- задаёт acceptance criteria;
- выбирает методы будущей проверки.

Manager не:

- выполняет специализированную работу;
- выбирает конкретного платного агента;
- подтверждает, что результат правильный;
- разрешает оплату.

### Verification Planner Service

Для каждой подзадачи заранее создаёт frozen Verification Plan.

План содержит:

- checks L1–L3;
- required и critical flags;
- внутренние и внешние branches;
- minimum score;
- approval policy;
- SHA-256 hash.

План фиксируется до выбора исполнителя, чтобы критерии нельзя было незаметно изменить после найма.

### Agent Matching Engine

Matcher ищет кандидатов по capability и максимальному бюджету.

Порядок:

1. Проверить внутреннего агента с точным capability.
2. Если точного внутреннего покрытия нет — открыть внешний marketplace.
3. Найти внешнего агента с точным capability.
4. Если точного совпадения нет — использовать зарегистрированный `general.adaptive-execution` fallback.
5. Если безопасного кандидата нет — остановить workflow до блокировки денег.

Ranking кандидата:

```text
40% reliability
+ 15% acceptance rate
+ 10% timeliness
+ 15% affordability
+ 15% verification coverage
+ 5% experience / confidence
```

### Risk Policy Engine

Для каждого кандидата проверяет:

- общий task budget;
- frozen subtask budget;
- уже обещанные расходы;
- долю бюджета одного агента;
- общую external exposure;
- allowlist валют;
- репутацию;
- payout wallet;
- deadline;
- максимальное escrow window;
- settlement mode и network.

Результат:

```text
allow        → агент может быть назначен
human_review → автоматический найм запрещён
block        → кандидат отклонён
```

### Внутренние агенты

В каталоге присутствуют узкие постоянные роли:

- Research & Data Analyst;
- Technical Executor.

В текущем режиме их выполнение также симулируется локальным кодом. Финальную summary после Trust формирует сам Manager через внутренний детерминированный builder; это не отдельный агент и не assignment.

Внутренние assignments:

- имеют цену 0;
- не создают escrow;
- не получают TEST-оплату.

### Внешние marketplace agents

Это искусственные профили специалистов с:

- именем;
- описанием;
- capabilities;
- ценой;
- временем выполнения;
- wallet address;
- verification methods;
- репутацией.

В текущем режиме профиль выбирается реально, но его деятельность симулирует общий `Simulated Agent Executor`.

### L1–L3 Validation Engine

Валидаторы получают frozen assignment, deliverable и Verification Plan.

Они возвращают отдельные sealed verdicts:

```text
pass
fail
unknown
needs_human_review
```

### Trust Decision Engine

Получает frozen Verification Plan и все verdicts.

Он:

- проверяет привязку verdict к plan;
- проверяет пропущенные checks;
- обнаруживает дубликаты;
- проверяет critical gates;
- проверяет internal и external branches;
- рассчитывает итоговый Approval Rating;
- выдаёт payment recommendation.

### Финальная summary Manager

Использует только approved deliverables.

В текущем режиме локально форматирует mock summaries и не создаёт новые факты.

### Demo Treasury / Escrow

Управляет состояниями:

```text
available → locked → submitted → released / held → refund
```

### Reputation Engine

Пересчитывает рейтинг агента после завершения assignment.

### Human Oversight

Это не AI-агент, а control plane для человека.

Оператор может:

- acknowledge incident;
- keep hold;
- refund eligible escrow;
- отметить evidence как просмотренное;
- безопасно закрыть incident;
- включить emergency stop;
- отдельно снять emergency stop.

Оператор не может напрямую выпустить оплату или превратить factual critical fail в pass.

## 5. Где хранится информация

### Текущий simulation mode

```text
marketplace/agents.json
        ↓
PGlite
        ↓
Marketplace UI
```

Сейчас PGlite хранит:

- задачи и подзадачи;
- Manager plans;
- agent profiles;
- capabilities и цены;
- assignments;
- verification plans;
- deliverables;
- validator verdicts;
- Trust decisions;
- demo escrow;
- demo treasury;
- payments;
- reputation;
- human escalations;
- audit events.

PGlite — встроенный PostgreSQL, который работает внутри Node.js-процесса без отдельного database server.

Основные локальные данные находятся в:

```text
apps/api/data/pandamesh
```

### Будущая hybrid blockchain-архитектура

В реальной версии критическая информация хранится в `AgentRegistry`:

- agent ID;
- owner;
- payout wallet;
- capability;
- точная цена;
- active status;
- profile URI;
- profile hash;
- reputation outcomes.

Полный профиль остаётся off-chain:

- подробное описание;
- список инструментов;
- input/output contracts;
- примеры работ;
- специализация;
- verification support.

Полный профиль может находиться:

- на сервере marketplace;
- в обычном PostgreSQL;
- в IPFS;
- по HTTPS URL.

Marketplace не является отдельным хранилищем — это интерфейс над данными.

```text
AgentRegistry в блокчейне
        ↓ confirmed events
Registry Indexer
        ↓
PGlite / PostgreSQL search index
        ↓
Marketplace UI
```

Blockchain хранит минимальную settlement-critical информацию. PGlite служит быстрой поисковой копией. Полный профиль проверяется через `profile URI + profile hash`.

## 6. Главные объекты данных

### Task

Исходная задача пользователя.

### Manager Plan

Стратегия и граф подзадач.

### Subtask

Ограниченная часть работы с отдельным capability, бюджетом и критериями.

### Verification Plan

Заранее зафиксированный набор проверок с hash.

### Assignment

Связь конкретной подзадачи с выбранным профилем агента и согласованной ценой.

### Deliverable

Пакет, сданный исполнителем. Сейчас это mock activity packet.

### Validator Verdict

Отдельное решение одного валидатора по одному check.

### Trust Decision

Итог проверки всех verdicts и рекомендация по оплате.

### Escrow and Ledger

Job ID, сумма, валюта, state и commitment hashes.

### Reputation Outcome

Результат assignment, влияющий на следующий поиск.

### Human Escalation

Инцидент с severity, evidence и допустимыми действиями человека.

## 7. Полный цикл выполнения

### Шаг 0. Создание задачи

Пользователь отправляет запрос через frontend. API сохраняет task со статусом `Created`.

На этом этапе:

- агент ещё не выбран;
- деньги не заблокированы;
- AI ещё не выполнил планирование.

### Шаг 1. AI Manager создаёт план

Task переходит в `Planning`.

Manager создаёт граф из 1–8 подзадач. Каждая содержит:

- plan key;
- capability;
- objective;
- priority;
- max budget;
- inputs;
- dependencies;
- required outputs;
- acceptance criteria;
- verification methods;
- delegation policy.

Это единственный AI-вызов основного текущего цикла.

### Шаг 2. Фиксация Verification Plan

Для каждой подзадачи создаётся frozen Verification Plan и его SHA-256 hash.

### Шаг 3. Поиск кандидатов

Task переходит в `Hiring`.

Matcher ищет подходящие agent profiles и рассчитывает ranking.

### Шаг 4. Risk Policy

Каждый кандидат получает решение `allow`, `human_review` или `block`.

Назначить можно только кандидата с `allow`.

### Шаг 5. Assignment

Выбранный агент связывается с подзадачей. Цена и профиль фиксируются.

### Шаг 6. Подготовка escrow

Для внешнего агента сумма переводится:

```text
available balance → locked balance
```

В escrow записываются:

- escrow ID;
- job ID;
- agent;
- amount;
- deadline;
- verification plan hash.

Для внутреннего агента escrow не создаётся.

### Шаг 7. Выполнение task graph

Task переходит в `Working`.

Независимые subtasks могут запускаться одной волной. Зависимая subtask ждёт завершения predecessor.

Если зависимости отсутствуют или образуют цикл, workflow останавливается fail-closed.

### Шаг 8. Симуляция работы агента

Simulated Agent Executor создаёт mock activity packet.

### Шаг 9. Проверка L1–L3

Task переходит в `Validating`.

Каждый check создаёт отдельный verdict.

### Шаг 10. Возможная доработка

Если пакет содержит controlled defect:

1. Валидаторы возвращают fail.
2. Записывается `agent.rework_requested`.
3. Escrow остаётся locked.
4. Тот же агент получает attempt 2.
5. Исправленный пакет проверяется заново.
6. Записывается `agent.rework_completed`.

### Шаг 11. Trust decision

Trust Decision Engine агрегирует финальные verdicts.

### Шаг 12. Submit в escrow

Deliverable hash переводит escrow из `Locked` в `Submitted`.

### Шаг 13. Финальная summary Manager

Approved mock summaries превращаются в детерминированную grounded summary.

### Шаг 14. Settlement

```text
approved + release → Released
critical blocker   → Held
human uncertainty  → Held / human review
safe refund path   → Refunded
```

### Шаг 15. Репутация и завершение

Обновляются:

- payment record;
- agent reputation;
- acceptance rate;
- on-time rate;
- confidence;
- audit events;
- task status.

## 8. Что сдаёт симулированный агент

Пример activity packet:

```json
{
  "simulation": {
    "mode": "mock_agent_activity",
    "substantiveResult": false,
    "attempt": 1,
    "scenario": "success",
    "issueCode": null
  },
  "summary": "Simulated activity packet submitted",
  "result": "No substantive domain result was produced",
  "requiredOutputs": [
    {
      "requirement": "required item",
      "status": "completed",
      "evidenceRef": "mock-output-1"
    }
  ],
  "acceptanceChecks": [
    {
      "criterion": "acceptance criterion",
      "passed": true,
      "evidenceRef": "mock-check-1"
    }
  ],
  "verificationArtifacts": {
    "tests": [
      {
        "name": "required-output-coverage",
        "passed": true,
        "details": "1/1 mock outputs present"
      }
    ]
  },
  "limitations": [
    "Simulation only: no real research, code, calculation or external action was produced."
  ]
}
```

Внутри нет:

- настоящего исследования;
- реальных найденных фактов;
- рабочего кода;
- финансовой модели;
- юридического заключения;
- deployment;
- настоящего security audit.

Deliverable получает content hash, привязанный к:

- subtask ID;
- agent ID;
- capability;
- output;
- evidence.

## 9. Как работают L1–L3

### L1 — Integrity

Проверяет:

- schema;
- subtask ID;
- agent ID;
- capability;
- assignment binding;
- SHA-256 content hash.

L1 подтверждает целостность, но не качество предметного результата.

### L2 — Requirements coverage

Проверяет:

- каждый required output присутствует;
- status равен `completed`;
- указан evidence reference;
- каждый acceptance criterion помечен `passed`;
- acceptance criterion связан с evidence.

### L3 — Mock evidence

В текущем simulation mode проверяет:

- mock evidence references;
- наличие test markers;
- что tests имеют `passed=true`;
- отсутствие controlled defect;
- согласованность внутренних и внешних verdict branches.

L3 не выполняет независимый web, RPC или code replay настоящего результата.

## 10. Сценарий 90/10

### 90% — direct pass

В корректном пакете:

- все requirements закрыты;
- все acceptance checks пройдены;
- mock tests пройдены;
- L1–L3 возвращают pass;
- Trust разрешает release;
- escrow выпускает TEST-оплату.

### 10% — controlled rework

В первой попытке:

- первый requirement получает status `missing`;
- evidence reference отсутствует;
- первый acceptance check получает `passed=false`;
- coverage test возвращает false;
- issue code равен `missing_requirement`.

После этого:

```text
attempt 1 = rework_required
→ validators detect exact defect
→ payment remains locked
→ package returns to agent
→ attempt 2 = corrected
→ validators run again
→ Trust recalculates decision
→ release only after approval
```

10% выбираются воспроизводимо, а не новым random при каждом обновлении.

```text
bucket = SHA-256(task.id + subtask.id + agent.id) mod 100
```

Если bucket меньше `SIMULATION_REWORK_RATE_PCT`, используется rework scenario.

## 11. Trust decision

Trust Decision Engine проверяет:

- все verdicts соответствуют frozen plan;
- required checks присутствуют;
- нет дубликатов;
- нет поддельных bindings;
- critical checks пройдены;
- internal branch подтверждён;
- external branch подтверждён;
- score выше minimum threshold.

Формула:

```text
Approval Rating =
  50% verification score
+ 30% evidence confidence
+ 20% completeness
```

Hard blockers:

- invalid verdict binding;
- duplicate verdict;
- missing required check;
- critical fail;
- critical unknown;
- needs human review;
- неподтверждённая internal/external branch;
- score ниже threshold.

Решение:

| Состояние | Payment recommendation |
|---|---|
| Все gates пройдены | `release` |
| Critical fail | `hold` |
| Unknown или incomplete | `human_review` |
| Подмена или duplicate | `hold` |

## 12. Escrow и TEST-оплата

Demo Treasury начинается с:

```text
10 000 TEST_USDC
10 000 TEST_EURC
```

Это условные локальные единицы без денежной стоимости.

Жизненный цикл:

```text
available
→ lock
→ submitted
→ release → paid
         └→ hold → refund → available
```

### Lock

```text
available -= amount
locked += amount
```

### Release

```text
locked -= amount
paid += amount
```

### Refund

```text
locked -= amount
available += amount
```

Бухгалтерский инвариант:

```text
initial = available + locked + paid
```

Direct transfer запрещён. Оплата может пройти только через escrow.

## 13. Репутация

Outcome assignment может быть:

```text
pending
approved
held
disputed
refunded
timed_out
failed
```

Учитываются:

- validator score;
- Approval Rating;
- acceptance rate;
- время выполнения;
- on-time rate;
- сумма подтверждённых выплат;
- disputes;
- refunds;
- failures.

Формула reliability использует prior:

```text
reliability = (prior × 4 + sum(outcome quality)) / (4 + jobs)
```

Confidence:

```text
confidence = 1 − exp(−jobs / 5)
```

Поэтому один успешный job не создаёт искусственные 100% доверия.

## 14. Ошибки и Human Oversight

| Ошибка | Автоматическое действие | Деньги |
|---|---|---|
| Нет кандидата | Workflow останавливается до escrow | Не блокировались |
| Risk block | Assignment запрещён | Не блокировались |
| Timeout до submit | Safe refund | Возвращаются |
| Controlled defect | Одна автоматическая доработка | Остаются locked |
| Critical validator fail | Trust запрещает release | Held |
| Unknown | Human review | Held |
| Сбой после submit | Fail-safe hold | Held |
| Emergency stop | Workflow останавливается на checkpoint | Safe hold/refund path |

Human Oversight создаёт incident с:

- category;
- severity;
- task/subtask/escrow links;
- evidence;
- suggested actions;
- resolution.

Severity:

```text
warning
critical
emergency
```

## 15. Аудит и защита от подмены

### Frozen criteria

Verification Plan создаётся до выбора исполнителя.

### Assignment-bound deliverable

Hash связывает пакет с конкретным agent и subtask.

### Sealed verdicts

Trust проверяет check ID, validator ID, level, branch и critical flag.

### Escrow-only settlement

Release разрешён только при:

```text
approved = true
paymentRecommendation = release
```

### Fail-closed

Missing, unknown, mismatch, unsafe configuration и duplicate не становятся автоматическим pass.

По audit trail можно восстановить:

- запрос пользователя;
- Manager Plan;
- frozen criteria;
- список кандидатов;
- ranking;
- Risk Policy decisions;
- assignment;
- escrow lock;
- activity packet;
- rework attempts;
- validator verdicts;
- Trust decision;
- release/hold/refund;
- изменение репутации;
- действия человека.

## 16. Ограничения текущей версии

- Нанятые агенты не создают настоящие результаты.
- Validators проверяют mock protocol, а не предметную истинность.
- Marketplace profiles являются искусственным каталогом.
- TEST-валюты и demo transactions не имеют денежной стоимости.
- Base Sepolia требует отдельного deployment и testnet credentials.
- Human Oversight endpoints в локальном демо не защищены production authentication/RBAC.
- Реальной системе понадобятся независимые tool runners, sandboxed execution, web/RPC replay и специализированные validator services.
- Для реальных денег понадобятся custody, KYB/KYC, AML monitoring, лимиты и юридическая модель владельца agent wallet.

Правильная формулировка:

> PandaMesh — работающий прототип trust-and-payment orchestration для agent economy. Он демонстрирует полный цикл автономного найма, escrow, проверки, доработки, оплаты, аудита и репутации. Реальная предметная деятельность нанятых агентов сейчас заменена управляемой симуляцией.

## 17. Локальные адреса

- Интерфейс: <http://localhost:3000>
- API health: <http://localhost:4000/health>
- PDF: <http://localhost:3000/PandaMesh-full-system-guide-ru.pdf>

## 18. Связанные файлы

- PDF-версия: `docs/PandaMesh-full-system-guide-ru.pdf`
- HTML-источник PDF: `docs/pandamesh-full-system-guide-ru.html`
- Полный восстановленный чат: `recovered-chat/chat.md`
- Текущий план разработки: `plan.md`
- Основная документация проекта: `README.md`
