# PandaMesh — актуальный план разработки

Обновлено 15 августа 2026 года.

## Цель

PandaMesh — независимая инфраструктура, в которой AI-агенты находят и нанимают других агентов через marketplace, а оплата проходит в стейблкоинах через escrow. Текущая версия демонстрирует координацию и платёжный протокол: после AI-планирования деятельность исполнителей и L1–L3 проверки симулируются локально без создания настоящего содержательного результата.

```text
User request
→ Manager task graph
→ frozen verification plan
→ permanent capability check
→ external Agent Registry when expertise is missing
→ confirmed-event Registry Indexer and candidate search
→ deterministic Risk Policy
→ stablecoin escrow
→ simulated activity packet + evidence + hash
→ simulated L1 / L2 / L3 Validators
→ Trust decision
→ release / hold / refund
→ Manager grounded final summary
→ on-chain reputation event
```

## Статус

- [x] Этап 1. Технический фундамент, API, web и PostgreSQL-совместимое хранилище.
- [x] Этап 2. Manager Agent и динамический граф capabilities.
- [x] Этап 3. Market Agent с реальными данными GeckoTerminal.
- [x] Этап 4. On-chain Agent с EVM RPC и опциональным Etherscan.
- [x] Этап 5. Agent Registry, Matcher, постоянные агенты и внешний найм.
- [x] Этап 5.6. Dynamic Verification Network и Trust Coordinator.
- [x] Этап 5.7. Research & Data Analyst и Technical Executor.
- [x] Этап 5.8. Финальная grounded summary Manager после Trust decisions.
- [x] Этап 5.9. Hybrid Agent Marketplace и подтверждаемый Registry Indexer — код и локальные тесты.
- [x] Этап 6. Детерминированный Risk Policy Engine перед assignment.
- [x] Этап 7. MockUSDC и AgentEscrow smart contracts.
- [x] Этап 7.5. Demo Treasury: мнимый TEST_USDC/TEST_EURC баланс, escrow и blockchain-like audit ledger без кошелька.
- [x] Этап 7.6. Бесплатная симуляция работы и L1–L3: 90% direct pass, 10% controlled defect → rework → повторная проверка.
- [ ] Этап 8. Base Sepolia adapter и реальные testnet-транзакции — adapter готов, deploy ожидает testnet credentials.
- [x] Этап 9. Внешние специалисты остаются обычными записями marketplace, без отдельного системного Security Agent.
- [x] Этап 10. Hybrid reputation, disputes и timeouts.
- [x] Этап 10.5. Human Oversight Controller, escalation inbox и emergency stop.
- [ ] Этап 11. Финальная независимая демонстрация agent-to-agent marketplace.

## Что уже построено

### Manager и исполнение

- Manager создаёт от одной до восьми подзадач непосредственно из текущего запроса.
- Live Manager получает runtime-каталог с описаниями, ценами и input/output contracts, а зависимые исполнители получают content-addressed результаты предыдущих подзадач; отсутствие predecessor output останавливает выполнение.
- Каждая подзадача содержит capability, входы, бюджет, зависимости, required outputs и acceptance criteria.
- Внутренние агенты проверяются первыми, но покрывают только узкие вспомогательные scopes.
- Simulation и testnet используют один искусственный каталог; неизвестная bounded capability направляется зарегистрированному `general.adaptive-execution` fallback, а при отсутствии подходящего агента найм останавливается.
- Market и On-chain Agents являются внешними catalog-исполнителями и получают цену назначения.

### Постоянные агенты

- `Research & Data Analyst` только собирает релевантные данные и анализирует их.
- `Technical Executor` создаёт ограниченные технические артефакты и не заявляет неподтверждённый запуск.
- `Manager` формирует финальную summary только из approved deliverables после Trust decisions.
- `Manager` координирует, но не выполняет специализированную работу.
- `Trust Coordinator` агрегирует verdicts, но не может отменить провал critical check.

Внутренние назначения имеют цену `0` и не создают escrow payment. Security, Legal, Finance, Design, DevOps, production deployment и неподдерживаемые capabilities остаются внешней работой.

### Симуляция выполнения и проверки

- `VerificationPlan` создаётся и фиксируется SHA-256 hash до выбора исполнителя.
- После Manager и marketplace-поиска новые платные OpenAI-вызовы по умолчанию не выполняются.
- Нанятый агент возвращает только mock activity packet, явно помеченный `substantiveResult: false`.
- L1 проверяет реальную целостность, assignment identity и hash; L2 проверяет mock coverage требований; L3 проверяет mock evidence и test markers.
- В 90% случаев пакет проходит сразу; в 10% воспроизводимо содержит конкретный дефект, возвращается агенту и после одного исправления проверяется повторно.
- Verdicts сохраняются независимо и только затем передаются Trust Coordinator.
- `fail`, `unknown` и `needs_human_review` не превращаются в автоматический approval.
- Deliverable, verification plan и финальная Manager summary имеют content hash.
- Уровень L4 и платный независимый marketplace-валидатор отложены.

## Этап 6. Risk Policy Engine — выполнено

Risk Policy реализован детерминированным кодом и запускается для каждого кандидата до `assignAgent`.

### Проверки назначения

- глобальный предел бюджета задания;
- allowlist тестовых стейблкоинов;
- цена агента относительно frozen subtask budget;
- суммарная стоимость уже принятых assignments;
- максимальная доля бюджета на одного внешнего агента;
- максимальная совокупная external exposure;
- минимальная репутация в зависимости от risk profile;
- валидный EVM payout wallet внешнего агента;
- будущий deadline и максимальное escrow window;
- запрет небезопасного settlement configuration.

### Результаты политики

```text
allow        → агент может быть назначен
human_review → автоматическое назначение запрещено
block        → кандидат отклонён
```

Каждое решение сохраняет policy version, snapshot лимитов, отдельные checks, risk score и event log. Matcher выбирает только кандидата с `allow`.

### Политика будущих платежей

- разрешены только `escrow_lock`, `escrow_release` и `escrow_refund`;
- direct transfer запрещён;
- разрешена только Base Sepolia;
- в simulation разрешены `TEST_USDC` и `TEST_EURC`, Base Sepolia adapter принимает только `TEST_USDC`;
- обязательны escrow ID, положительная сумма и EVM recipient;
- mainnet и неизвестный settlement mode блокируют все транзакции.

### Проверка готовности

- безопасный внешний агент проходит policy;
- превышение цены или отсутствие wallet приводит к `block`;
- недостаточная репутация приводит к `human_review`;
- direct transfer, Ethereum/Base mainnet и настоящий USDC блокируются;
- внутренние агенты проходят без payout wallet и без escrow;
- неизвестная bounded capability нанимает adaptive fallback из единого искусственного каталога;
- risk decisions видны в API, audit log и интерфейсе.

## Этап 7. MockUSDC и AgentEscrow — выполнено

### Контракты

```text
MockUSDC
├── тестовый ERC-20 stablecoin с 6 decimals
└── mint доступен только owner

AgentEscrow
├── createJob
├── fundJob
├── assignAgent
├── submitResultHash
├── approveResult
├── releasePayment
├── holdPayment
├── refundPayment
├── claimTimeoutRefund
├── openDispute
└── resolveDispute
```

### On-chain состояния

```text
Created → Funded → Assigned → Submitted → Approved → Released
              │          │          ├────→ Held → Refunded / Released
              └──────────┴──────────→ Timeout refund
                                    └────→ Disputed → Approved / Held
```

### Обязательные свойства

- контракт принимает только один immutable ERC-20 и переводит его через `SafeERC20`;
- сумма и verification plan hash фиксируются при создании, payout address и agent profile hash — до начала работы;
- только авторизованный resolver может approve, hold, release, обычный refund и dispute resolution;
- payer может выполнить отдельный timeout refund после дедлайна, только пока результат не отправлен;
- проверки состояния и `ReentrancyGuard` исключают повторный release/refund;
- `totalLocked` отражает сумму активных депозитов;
- events содержат job ID, payer/agent, amount и commitment hashes;
- локальные EVM-тесты покрывают success, hold/refund, dispute, timeout, permissions и double-settlement;
- testnet deployment и подключение backend намеренно оставлены этапу 8.

## Этап 7.5. Demo Treasury — выполнено

Основной демонстрационный режим не требует криптокошелька и настоящих денег. Две кассы начинают с `10 000 TEST_USDC` и `10 000 TEST_EURC`; это условные единицы без денежной стоимости.

```text
available → lock → submitted → release → paid
                    └────────→ hold → refund → available
```

Каждое действие записывается в PGlite с вымышленными transaction hash и block number. Интерфейс прямо показывает пометку `NO REAL FUNDS`, доступный, заблокированный и выплаченный баланс, hashes результата и verification plan, а также ledger. Бухгалтерский инвариант закреплён в базе: `initial = available + locked + paid`. Реализуемость настоящей версии отдельно подтверждается теми же lifecycle-тестами Solidity-контрактов в локальной EVM.

## Этап 8. Base Sepolia integration — adapter выполнен, deploy ожидает окружение

- [ ] пополненный demo treasury/resolver wallet — нужен testnet-only private key и Base Sepolia ETH;
- [x] payout wallets внешних агентов фиксируются до начала работы;
- [x] проверка MockUSDC balance, decimals и allowance;
- [x] escrow transaction adapter подключён к Manager → Executor → Trust lifecycle;
- [x] on-chain state используется как idempotency guard при повторном вызове;
- [x] ожидание confirmations и сохранение chain ID, addresses, block/transaction hashes;
- [x] BaseScan links и состояния escrow отображаются в интерфейсе;
- [x] reconciliation endpoint повторно проверяет receipt и canonical block hash;
- [x] reverted/orphaned transactions переводят settlement в `Failed`;
- [x] deployment script проверяет chain ID `84532`, gas balance и защищён от случайного redeploy;
- [x] `AgentRegistry` связывает agentId, owner, подтверждённый payout wallet, profile hash/URI, capability и единственную цену;
- [x] Manager в testnet-режиме рассматривает только внутренних или индексированных on-chain агентов;
- [x] Registry Indexer читает подтверждённые события, проверяет profile hash и останавливается при reorg;
- [x] искусственный marketplace содержит 100 уникальных внешних профилей, 102 capability и зарегистрированный adaptive fallback;
- [x] каталог покрывает crypto/EVM/Solidity, legal, finance, software, DevOps, data, design, product, marketing, AI, security, operations и research;
- [x] Manager получает список точных доступных capability при live-планировании, а deterministic fallback распознаёт основные specialist intents;
- [x] интерфейс marketplace поддерживает поиск, фильтр по domain и компактный показ первых 18 кандидатов;
- [x] gas-sponsored registration создаёт отдельный контролируемый testnet wallet для каждого искусственного агента;
- [x] escrow получает payout wallet и цену непосредственно из Registry и записывает outcome обратно в reputation;
- [ ] развернуть AgentRegistry, MockUSDC и AgentEscrow, зарегистрировать каталог и провести реальный end-to-end testnet flow.

После интеграции внешний flow должен стать таким:

```text
Risk allow
→ create/fund escrow
→ assign on-chain agentId and freeze registry profile
→ execute work
→ submit deliverable hash
→ validator verdict hashes
→ Trust resolution
→ release, hold or refund
```

## Hybrid Agent Marketplace — код выполнен, on-chain seed ожидает Base Sepolia

Источник истины — `AgentRegistry` в Base Sepolia. Контракт хранит минимальные settlement-critical поля: `agentId`, owner, payout wallet, profile URI/hash, active status, capability и одну точную цену. Подробный профиль находится вне блокчейна; его содержимое проверяется по on-chain hash.

Registry events материализуются в PGlite индексатором. Manager ищет по capability, бюджету, репутации, скорости и verification coverage через индекс, а AgentEscrow повторно проверяет agentId, capability, цену, wallet и profile hash непосредственно в Registry перед назначением.

Для adaptive fallback исходная capability и acceptance criteria остаются в verification plan, а assignment отдельно фиксирует зарегистрированную settlement-capability `general.adaptive-execution`. Поэтому контракт может проверить её точную цену; если fallback не зарегистрирован и не проиндексирован, testnet-найм останавливается.

```text
AgentRegistry events
→ confirmed-block Indexer
→ searchable marketplace
→ Manager candidate ranking
→ Risk Policy
→ AgentEscrow(agentId, capabilityHash, exact price, profileHash)
→ validation outcome
→ Registry reputation event
→ Indexer reputation refresh
```

Полностью on-chain поиск не используется: блокчейн остаётся проверяемым источником истины, индексатор — производной поисковой проекцией. При несовпадении canonical block hash индексатор останавливает найм fail-closed.

## Этап 9. Внешние специалисты marketplace — выполнено

Security specialist не является отдельным системным агентом. Это одна из обычных записей искусственного marketplace, которую Manager может найти и нанять только тогда, когда задача действительно требует security-capability. Тот же путь используется для compliance, financial modelling, design, deployment и других внешних специализаций.

Capabilities:

- `solidity.security-audit`;
- `evm.token-security`;
- `evm.permission-analysis`.

Источники и инструменты: verified source, Etherscan, GoPlus и позднее изолированный Slither runner. Каждая находка должна иметь severity, evidence, confidence и явно обозначенные data gaps.

## Этап 10. Hybrid reputation, disputes и timeouts — выполнено

- [x] базовая on-chain репутация по отдельной capability;
- [x] approved, held, refunded и timed-out outcome events;
- [x] средний validator score и сумма подтверждённых выплат;
- [x] Approval Rating 0–100 с отдельными verification, confidence и completeness компонентами;
- [x] hard blockers для critical fail, unknown, missing/duplicate/forged verdict и неподтверждённых веток;
- [x] одинаковый запрет release без `approved + paymentRecommendation=release` в simulation и testnet;
- [x] release из `Held` запрещён непосредственно в AgentEscrow;
- [x] execution timeout и автоматический demo refund, если результат не был отправлен;
- [x] fail-safe hold для submitted-результата при сбое verification/финальной summary;
- [x] восстановление незавершённых workflow после рестарта без повторной оплаты;
- [x] simulation dispute с human resolver и запретом переопределять factual critical fail;
- [x] единая запись репутации на assignment вместо несвязанных повторных событий;
- [x] failed и disputed lifecycle в поисковом рейтинге;
- [x] процент принятых результатов и расширенная формула ranking;
- [x] фактическое время выполнения, on-time rate и средняя длительность;
- [x] Bayesian prior и confidence, чтобы один заказ не создавал искусственные 100%;
- [x] capability-specific reputation при поиске специалиста;
- [x] дедупликация одной работы между локальной записью assignment и индексированным on-chain outcome по jobId;
- [x] сроки выполнения и deadline guards;
- [x] timeout refund;
- [x] третий validator или human resolver при конфликте;
- [x] on-chain commitment репутационного события;
- [x] полные evidence остаются off-chain, в блокчейне хранится hash.

Формула поиска Manager: reliability 40%, acceptance rate 15%, фактическая своевременность 10%, affordability 15%, verification coverage 15%, confidence/experience 5%. Неуспешная проверка оставляет оплату в hold; refund, timeout, execution failure и dispute отражаются в той же записи assignment и пересчитывают рейтинг. В интерфейсе marketplace показываются reliability, acceptance, on-time, jobs, confidence и проблемные outcomes.

## Этап 10.5. Human Oversight Controller — выполнено

- [x] отдельная системная очередь human escalation, а не новый функциональный агент;
- [x] три уровня severity: warning, critical и emergency;
- [x] автоматические escalation для неопределённого Manager plan, отсутствия кандидата, отказа Risk Policy, human-review/hold verdict, timeout, dispute, workflow failure, escrow recovery failure, restart recovery и Registry failure;
- [x] dashboard и audit-log уведомления с task, subtask, escrow, evidence и рекомендуемыми действиями;
- [x] acknowledge, keep hold, refund, reviewed и safe close;
- [x] human action не может обойти factual hard blockers или напрямую выпустить оплату;
- [x] глобальный emergency stop запрещает новые запуски и останавливает активный workflow на ближайшем checkpoint;
- [x] clearing emergency stop требует отдельного явного human action;
- [x] dedupe инцидентов и полная запись resolution в task audit trail.

В simulation dashboard является операторским каналом. Перед публичным production/testnet deployment mutation endpoints Human Oversight должны быть закрыты корпоративной аутентификацией и RBAC; webhook/email/Slack уведомления подключаются как внешний канал, но не требуются для локальной демонстрации.

## Этап 11. Финальное демо

Нужны четыре воспроизводимых сценария:

1. Внутренняя research-задача: цена `0`, escrow не создаётся.
2. Внешний специалист успешно выполняет работу: TEST_USDC выпускается из escrow.
3. Внешний агент возвращает неверный результат: critical validator блокирует оплату.
4. Валидаторы расходятся: средства остаются заблокированными до dispute resolution.

Главная сцена демо — внешний специалист из marketplace: Manager обнаруживает недостающую capability, Risk Policy разрешает найм, escrow блокирует stablecoin, симулятор создаёт activity packet, L1–L3 проверяют его, Trust принимает решение, escrow выпускает оплату, а интерфейс показывает полный audit trail. Rework-сцена показывает controlled defect, возврат агенту, исправление и оплату только после повторной проверки.
