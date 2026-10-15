# Сверка раскрывающихся описаний BOOTS

Проверено 15 сентября 2026. Область: все 18 описаний, открываемых двойным нажатием, в `apps/web/components/workflow-stage-guides.ts`. Проверялись утверждения, значения, формулы, порядок действий и границы симуляции. Анимации и Allo в эту правку не входят.

## Источники и приоритет

- [Полное описание системы, PDF — 32 страницы](PandaMesh-full-system-guide-ru.pdf), версия 21.08.2026. Проверен именно PDF, включая страницы 21–27 с protocol v2 и формулами. Одноимённый Markdown короче и не заменяет эту версию PDF.
- [План разработки](../plan.md), версия 15.08.2026. Это более ранний документ: например, он перечисляет старые раздельные методы escrow. Текущий контракт уже содержит `startJob`, `submitResultRoot`, `finalizeJob`.
- [Криптографическая симуляция v2, PDF — 6 страниц](PandaMesh-crypto-simulation-v2-ru.pdf).
- Код API, frontend fixtures и контрактов ниже. При расхождении документа с реализацией описание текущего поведения опирается на код; различие обозначено явно.

BOOTS — отдельная scripted presentation. Её воспроизведение не создаёт API task, не вызывает настоящего исполнителя и не записывает показанные данные в backend. При этом отдельный API workflow действительно выполняет локальные проверки, hashing, signing и записи в PGlite. Эти два уровня теперь разделены в описаниях.

## Сверка всех этапов

| № | Этап | Исправление / подтверждённая граница | Источник |
|---|---|---|---|
| 1 | Planning | Q2 2026, ledger, bank exports, 50 TEST_USDC и 24 часа — данные примера, не загруженные файлы. Backend Manager создаёт собственный task graph. | PDF с. 3–7; `apps/web/app/page.tsx`: `bootsPlanningInputLines`; `apps/api/src/workflow.ts`: `run`; `manager.ts` |
| 2 | Verification Plan | Восемь финансовых пунктов и подпись «5 critical» — frontend checklist, причём конкретные пять не размечены. В `financial_model` на сервере шесть required critical checks: schema, requirements, logic, math, source-replay, data-retrieval. Удалено смешение этих списков. | PDF с. 25–26; `verification.ts`: `checksFor`, `VerificationPlanner.createPlan` |
| 3 | Plan Frozen | SHA-256 Verification Plan включает schemaVersion, subtaskId, deliverableType, checks, approvalPolicy. Цена/deadline входят отдельно в assignmentHash. Показанный BOOTS hash задан константой. | PDF с. 7, 21; `verification.ts`: `createPlan`, `verifyPlanHash`; `repository.ts`: `saveVerificationPlan`, `prepareDemoEscrows` |
| 4 | Agent Search | Веса K соответствуют коду. Affordability делится на subtask.maxBudget, а не обязательно task.budget. Имена, числа и шесть фильтров BOOTS — иллюстрация; нет шести отдельных backend hard filters IFRS/Time/etc. | PDF с. 7, 26; `registry.ts`: `hire`, `scoreAgent`; frontend candidate constants |
| 5 | Risk Check | Проверены все десять правил. Wallet check проверяет синтаксис, а не владение; default simulation допускает и TEST_EURC. Репутация 0.98 — фиксированная цифра сцены. Expired deadline блокирует, >168h требует review; лимиты настраиваются. | PDF с. 7, 26; `risk.ts`: `evaluateAssignment`, `createRiskRuntime`; `demo-runtime-policy.ts` |
| 6 | Agent Selected | Удалён выдуманный backend handshake со Стивом. Matcher сохраняет assignment после Risk allow; sending/receipt/confirmation — анимация. | PDF с. 5–7; `registry.ts`: `hire`; `repository.ts`: `assignAgent` |
| 7 | Escrow Locked | 8 — quote примера, не весь бюджет. Backend связывает job/assignment/capability/profile/plan, меняет available → locked и пишет start локально. | PDF с. 13, 21; `repository.ts`: `prepareDemoEscrows`; `simulation-crypto.ts` |
| 8 | Task Assigned | Пять acknowledgements — иллюстрация, не пять API вызовов. Реальный assignment сохраняется раньше escrow; исполнение получает subtask и predecessor results. | PDF с. 7–8; `workflow.ts`: `run`, `executeGraph`; `execution-context.ts` |
| 9 | Work in Progress | Убрано утверждение о реальном чтении ledger, классификации, сверке банков и создании отчётности. Исполнитель формирует mock activity packet с substantiveResult=false. | PDF с. 8–11; `executors.ts`: `SimulatedAgentExecutor` |
| 10 | Deliverable Submitted | Реальная структура — JSON envelope, identity, evidence, contentHash и запись попытки; не готовые финансовые файлы/manifest. Protocol submit происходит позже приёмки/rework. | PDF с. 8–9, 21; `executors.ts`: `buildDeliverable`, `hashDeliverableContent`; `repository.ts`: `saveDeliverable`, `recordSimulationAttempt` |
| 11 | Cryptographic Commitment | Описаны действительные evidence/artifact/attempt roots и состав submissionRoot. Он не является Merkle root из шести названий отчётов. Подписи EIP-712 реальные, но identities локальные, chain ID 31337. | PDF с. 21–22; `simulation-crypto.ts`; `repository.ts`: `recordSimulationAttempt`, `submitDemoEscrow` |
| 12 | Independent Verification | Убрано обещание реального math/source replay для BOOTS. L1 проверяет hash/identity; остальные проверки mock-пакета используют одну локальную функцию coverage/tests. Internal/external — роли внутри demo. | PDF с. 10, 24–25; `verification.ts`: `schemaValidation`, `simulatedActivityValidation`, `runCheck` |
| 13 | Rework | Одна управляемая коррекция, те же criteria, сохранённые attempt commitments. Уточнено: таблица verdicts upsert-ит текущие verdicts; ранние события остаются в audit log, но полный независимый архив verdicts каждой попытки не реализован. | PDF с. 8, 11, 21; `workflow.ts`: rework branch; `repository.ts`: `recordSimulationAttempt`, `saveValidatorVerdicts` |
| 14 | Trust Decision | Прописаны реальные bindings, duplicate/missing blockers, веса и threshold. Payment recommendations: release/hold/human_review. `Trust.decide` не проверяет EIP-712; подписи создаются/проверяются repository при finalize. | PDF с. 12, 22, 26; `trust.ts`: `decide`; `repository.ts`: `finalizeDemoEscrows` |
| 15 | Manager Summary | Это grounded summary approved mock packets, а не готовые финансовые результаты. Указаны approvedSources, unresolved work, hash и локальный finalizer. | PDF с. 8, 29; `synthesis.ts`: `summarize`, `deterministicContent`; `repository.ts`: `saveManagerSummary` |
| 16 | Escrow Unlocked | Четыре визуальные проверки не названы четырьмя отдельными backend gates. Реальный release использует сохранённый escrow, submission root и approved + release. Base Sepolia на карточке не означает отправку в сеть. | PDF с. 13, 21–22, 31; `repository.ts`: `finalizeDemoEscrows`; `demo-runtime-policy.ts`; `escrow-release-scene.tsx` |
| 17 | Final Cryptographic Record | Исправлено SHA-256/0x00/0x01 → реальная схема Keccak-256. finalizationRoot — hash протокольного объекта, не корень шести UI карточек. Receipt не входной лист, finalizationRoot создаётся до изменения балансов. | PDF с. 21–22; `simulation-crypto.ts`: `orderedMerkleRoot`, `protocolHash`; `repository.ts`: `finalizeDemoEscrows`; `final-record-scene.tsx` |
| 18 | Reputation & Audit | Убран выдуманный gate из четырёх галочек и фиксированный +0.025 как backend-формула. Outcome записывается уже на Trust, затем обновляется settlement/failure путями. Расчёт Bayesian reliability 0–1, acceptance/on-time/confidence; 4.875 → 4.9 — пример сцены. | PDF с. 14, 27; `reputation.ts`: `calculateReputation`; `repository.ts`: `saveTrustDecision`, `recordApprovedPayments`, `getReputationSummary`; `reputation-scene.tsx` |

## Отличия, которые остаются в самой анимации

Подробные описания теперь называют эти отличия прямо. Графику и сценарий эта правка не меняет:

- Восемь финансовых пунктов / «5 critical» не совпадают с шестью серверными `financial_model` checks.
- Финальное дерево A–F использует свой заранее рассчитанный SHA-256 пример, а backend protocol v2 — Keccak-256 и другой состав finalizationRoot.
- Визуальный порядок «commitment → verification» и «payment → final record → reputation» не является буквальной последовательностью API операций. Подписанные попытки сохраняются до проверки; protocol submit — после неё; finalizationRoot — перед settlement; первая reputation observation — на Trust.
- Base Sepolia, имена, сокращённый wallet, quotes, K и пятибалльный рейтинг не загружаются из backend этого сценария.

Не следует использовать эти визуальные значения как доказательство backend-выполнения. Для такого доказательства нужны записи конкретного API task, его сохранённые commitments, verdicts и ledger.

## Проверка

- TypeScript frontend: `npm run typecheck -w @pandamesh/web`.
- Существующие тесты API: verification, risk, registry, reputation, simulation-crypto, workflow, demo-runtime-policy.
- Browser check: открытие всех 18 описаний, вкладки, отсутствие горизонтального переполнения, мобильная ширина и закрытие панели.

## Обновление оформления Independent Verification — 15.09.2026

Сцена получила отдельные карточки L1/L2/L3, голубое выделение активного уровня, общий индикатор хода и более читаемую строку текущей проверки. Зелёные статусные отметки сохранены. Массив `bootsIndependentVerificationLevels`, все 11 существующих анимационных подписей и таймер последовательности проверены на побайтовое совпадение до и после изменения. Это 11 поясняющих шагов презентации, а не изменение шести серверных checks для `financial_model`.

Повторно прочитаны `checksFor`, `schemaValidation`, `simulatedActivityValidation` и live-capable validator branches в `apps/api/src/verification.ts`. Backend и подробное описание различий simulation/live не изменены. Все 9 существующих тестов `verification.test.ts` прошли. В браузере проверены полный проход L1 → L2 → L3, обе ветви, пауза и размеры 1440×768, 1366×720 и 390×844 без переполнения.
