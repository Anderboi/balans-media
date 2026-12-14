# AGENTS.md

## 21·11 Design System

This project is part of the 21·11 ecosystem and must follow the approved Architectural Organic design system.

Before creating, modifying or reviewing any UI, visual component, layout, styling, document, graphic or animation, use the design system skill located at:

`.agents/skills/21-11-design-system/SKILL.md`

### Sources of truth

All paths below are relative to `.agents/skills/21-11-design-system/`:

- `BRAND.md` — brand identity, graphic language and art direction.
- `DESIGN_SYSTEM.md` — UI components, layouts, typography and interaction rules.
- `tokens.json` — authoritative design token values.
- `globals.css` — CSS token integration reference.
- `motion.css` — animation tokens.
- `CONTRAST.md` — verified color combinations.
- `brand-book.html` — visual reference.
- `logos/`, `diagrams/`, `patterns/` — original brand assets.

### Mandatory rules

- Use Onest as the primary typeface.
- Use JetBrains Mono for technical typography and selected metrics.
- Use Montserrat only for approved brand identity elements.
- Use semantic design tokens instead of arbitrary hardcoded colors.
- Support Light and Dark themes.
- Use monochrome Primary buttons and Signal only for special accents.
- Use Soft semantic statuses and Outlined form controls.
- Follow the approved spacing, typography and radius scales.
- Use Recursive Layout with the 21:11 proportion where appropriate.
- Use Lucide icons with strokeWidth 1.75 on a 24-unit base.
- Preserve approved SVG logos and illustrations without unauthorized modifications.
- Prefer existing shared components over new implementations.

### Implementation workflow

1. Read the relevant design system instructions.
2. Inspect the existing project architecture, dependencies and components.
3. Reuse existing primitives and semantic tokens.
4. Preserve business logic and existing functionality.
5. Validate responsive behavior, accessibility and both color themes.
6. Run the relevant project checks.

Do not overwrite existing globals.css blindly. Integrate design tokens into the existing styling architecture.

Do not modify the imported design system files without explicit approval. If a design system change is required, propose it separately.

If the design system files are missing or inaccessible, report the problem before inventing alternative styling.

Русскоязычная редакционная система для автора контента бренда 21·11. Рабочая папка проекта — `E:\repositories\balans-media`. Контрольный коммит архитектуры — `a0ba400`; текущее состояние — после Task 2B.02f.1 (читаемость метаданных обложки Interior Showcase).

## С чего начинать

1. [docs/PROGRESS.md](docs/PROGRESS.md) — что уже сделано.
2. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — слои, маршруты, Universal Scene Engine и хранение.
3. [docs/ROADMAP.md](docs/ROADMAP.md) — текущий этап и очередь Layout.
4. [docs/TESTING.md](docs/TESTING.md) — обязательные проверки и Definition of Done.

Держи правила редакционного домена отдельно от Next.js, React и адаптеров хранения. Используй токены 21·11, доступную навигацию и короткие подписи на русском.

## Текущее состояние

- Phase 2A завершена: Studio Navigation, Template Builder, пользовательские шаблоны, создание роликов из шаблонов, сохранение проектов, Supabase и экспорт MP4.
- В Universal Scene Engine реализованы Layout v1: `F01` Full Bleed, `F02` Caption, `E02` Cinema, `S01` Duo, `M01` Material Editorial.
- Приоритет — производственные шаблоны. Расширение универсальной библиотеки Layout приостановлено: Universal Scene Engine, Motion Lab и Template Builder сохраняются в текущем состоянии, новые Layout, включая `F04`, не начинаются до отдельного решения. `F02` реализован и ожидает визуального согласования; очередь Layout сохранена в [ROADMAP.md](docs/ROADMAP.md) как история.
- Редакторы монтажа и шаблонов используют inline-подключение рабочей папки, Autosave с revision и локальный черновик в IndexedDB. Готовый MP4 можно скачать без папки и сохранить в неё без повторного рендера.
- Material Composition имеет две версии: старый `material-editorial` и новый `material-editorial-v2` (full-bleed board, адаптивный Outro со split, необязательный брендинг финала, preview-only направляющие безопасных зон Instagram/TikTok и необязательная BPM-синхронизация сцен с дробным BPM и точным `syncOffsetMs`). При включённой синхронизации сцены Editorial V2 меняются прямой склейкой; при выключенной сохраняется прежняя wipe-анимация. Старый шаблон и сохранённые проекты не меняются; новые V2-проекты создаются без брендинга и с выключенной синхронизацией, старые V2 сохраняют прежние длительности и `BALANS`.
- Interior Showcase — второй производственный шаблон: обложка, общий вид, деталь, перспектива из двух кадров, атмосфера и необязательный финал. Реализован в Task 2B.02a; обложка уточнена в Task 2B.02b (темы Light/Dark, интенсивность вуали, числовая площадь, разделитель). Доступен в библиотеке шаблонов и списке «Шаблон монтажа»; ожидает пользовательской приёмки. Спецификации — [2B.02a](docs/2B.02a-INTERIOR-SHOWCASE-INTEGRATION.md), [2B.02b](docs/2B.02b-COVER-REFINEMENT.md), [2B.02](docs/2B.02-INTERIOR-SHOWCASE.md).
- Видимость шаблонов — пользовательская настройка: скрытые системные и пользовательские шаблоны не предлагаются при создании видео, но остаются в библиотеке для возврата. Хранится в `localStorage` с привязкой к пользователю и workspace; реестр шаблонов и Supabase schema не меняются. Описание — [2B.02c](docs/2B.02c-TEMPLATE-VISIBILITY.md).
- Карточка готового видео с пустой внешней ссылкой сохраняется, если монтаж сохранён: payload не трогает `video_montage`, revision проверяется атомарно. Для этого нужна миграция `20261208153000_allow_local_ready_video.sql`; без неё hosted Postgres возвращает check violation. Описание — [2B.02d](docs/2B.02d-VIDEO-CARD-SAVE.md).
- Interior Showcase получил три стиля обложки: Editorial (прежний), Minimal (локальное затенение, метаданные 40 px) и Pure; плюс настройку появления текста и минимум 1,5 с. Старые проекты остаются Editorial. Описание — [2B.02e](docs/2B.02e-COVER-HOOK.md), артефакты — [docs/assets/2b02e](docs/assets/2b02e).
- Для медиа Interior Showcase добавлена интенсивность движения Soft / Medium / Strong и три одномоментных пресета ритма Portfolio / Editorial / Social. Старые проекты без `motionIntensity` сохраняют прежнее движение; пресеты меняют только длительности и удары. Описание — [2B.02f](docs/2B.02f-MOTION-PACING.md), артефакты — [docs/assets/2b02f](docs/assets/2b02f).
- Метаданные обложки Interior Showcase получили иерархию IBM Plex Mono (тип 26 px, город/площадь и дескриптор 36 px, минимум 34 px), Lora-заголовок 140 px, динамические отступы по фактической высоте и независимый переключатель типа объекта. Новые проекты создаются без типа; старые сохраняют прежнюю видимость. Описание — [2B.02f.1](docs/2B.02f1-COVER-READABILITY.md), артефакты — [docs/assets/2b02f1](docs/assets/2b02f1).
- В коде компоненты по умолчанию `Draft`. `Approved` — только результат явного согласования в Motion Lab, а не значение по умолчанию.

## Постоянные правила

1. **Переиспользуй Universal Scene Engine.** Любой новый Layout — сцена `UniversalScene`, а не новый видеодвижок. Устройство движка — в [ARCHITECTURE.md](docs/ARCHITECTURE.md#universal-scene-engine).
2. **Новые Layout добавляй через существующий реестр.** Расширяй `layouts` в `src/lib/video/scene-registry.ts`, компонент в `src/video/universal-scene.tsx` и демо-сцену в `src/lib/video/scene-demo.ts`. Не дублируй контракт сцены.
3. **Не создавай отдельные Remotion-композиции без обоснованной необходимости.** Для Layout уже есть `UniversalSceneV1`; отдельная композиция оправдана только принципиально иным форматом, рендером или собственным набором сцен и настроек производственного шаблона (Material Composition, Interior Showcase).
4. **Не нарушай совместимость сохранённых проектов.** `content_items.video_montage`, `video_templates` и снимки `output` должны читаться после изменений. Новые поля — необязательные или со значением по умолчанию; удаление Layout, слотов и параметров требует миграции.
5. **Не изменяй утверждённые версии Layout без версионирования.** Версия фиксируется в реестре и в ключе `layout:<id>:v<version>`. Визуальная правка утверждённого Layout без новой версии или идентификатора запрещена: сохранённые проекты используют текущую реализацию. Ограничение описано в [ARCHITECTURE.md](docs/ARCHITECTURE.md#совместимость-и-версионирование).
6. **Используй существующие `motionDesign` и `editorialTheme`.** Цвета, поля, сетка, шрифты и безопасные зоны берутся из `src/lib/video/motion-design.ts`; не вводи параллельные токены.
7. **Player и Renderer должны использовать общий источник данных.** `EditPlan` и `videoComposition(plan)` — единая точка для `@remotion/player` и `browserRenderProvider`. Не собирай отдельный план для экспорта.
8. **Не подключай AI API к приложению.** Никаких ключей, SDK и сетевых вызовов моделей; будущие интеграции остаются вне клиента.
9. **Не добавляй зависимости без необходимости.** Сначала проверь существующие пакеты и стандартные средства. Новые зависимости — только с обоснованием в задаче.
10. **Не изменяй файлы вне текущей задачи.** Документация и проверки — часть задачи; рефакторинг соседнего кода — нет.
11. **Не раскрывай секреты и содержимое `.env`.** В документации, логах и коммитах — только имена переменных и примеры без значений.
12. **Не присваивай новым визуальным компонентам статус `Approved` автоматически.** Согласование выполняет человек в Motion Lab; сервер повторно проверяет статус при сохранении шаблона и создании ролика.
13. **После каждой задачи запускай проверки.** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`; для Layout — ещё визуальную проверку в Motion Lab и Template Builder.
14. **Один Layout — одна задача.** Не объединяй несколько Layout и не начинай следующий до визуального согласования предыдущего. Очередь Layout приостановлена; производственные шаблоны идут отдельными задачами и не смешиваются с расширением библиотеки.

Полные проверки и Definition of Done — в [TESTING.md](docs/TESTING.md#готовность-layout).

## Supabase

Перед работой с Supabase проверь ID проекта `lzarofdolvjxyuvhorqa`. Добавляй миграции с проверкой RLS и целостности, секреты держи вне репозитория. Схема — в [DATA_MODEL.md](docs/DATA_MODEL.md), SQL-проверки — в [TESTING.md](docs/TESTING.md#supabase-sql).

## Документация

| Документ                                             | Назначение                                       |
| ---------------------------------------------------- | ------------------------------------------------ |
| [docs/PROGRESS.md](docs/PROGRESS.md)                 | Хронология этапов и результаты проверок          |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)         | Слои, маршруты, Universal Scene Engine, хранение |
| [docs/ROADMAP.md](docs/ROADMAP.md)                   | Этапы, Phase 2A/2B и очередь Layout              |
| [docs/TESTING.md](docs/TESTING.md)                   | Команды, тесты, визуальный QA                    |
| [docs/DECISIONS.md](docs/DECISIONS.md)               | Принятые решения                                 |
| [docs/VIDEO_ENGINE.md](docs/VIDEO_ENGINE.md)         | Монтаж, Player и Renderer                        |
| [docs/MOTION_TEMPLATES.md](docs/MOTION_TEMPLATES.md) | Системные шаблоны и MotionTemplate               |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md)             | Таблицы, RLS и хранение                          |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)       | Токены и типографика                             |
| [docs/PRD.md](docs/PRD.md)                           | Требования к продукту                            |
| [docs/USER_FLOWS.md](docs/USER_FLOWS.md)             | Пользовательские сценарии                        |
| [docs/SCHEDULING.md](docs/SCHEDULING.md)             | Целевой планировщик                              |

`README.md` содержит инструкции запуска и работы с приложением; не дублируй их здесь.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
