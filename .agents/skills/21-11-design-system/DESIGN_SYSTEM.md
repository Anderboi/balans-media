# 21·11 — Digital Design System v1.0.1

Architectural Interface v0.1 + Semantic Colors & States + Architectural Motion. Источник визуального языка — BRAND.md; машиночитаемые значения — tokens.json. Кодовые файлы — стартовая интеграция, не готовая React-библиотека.

## 1. Semantic tokens

| Token | Light | Dark |
|---|---|---|
| background | #EAECE3 | #191D17 |
| foreground | #22261F | #EAECE3 |
| card / popover | #F7F8F3 | #22261F |
| muted / secondary | #DFE2D7 | #2D332A |
| muted-foreground | #646B5F | #A4AC9C |
| border (decorative) | #C5CABE | #42493E |
| input / border-interactive | #737C6E | #737C6E |
| primary | #22261F | #EAECE3 |
| primary-foreground | #EAECE3 | #191D17 |
| primary-hover | #363C32 | #D8DCCF |
| primary-pressed | #191D17 | #C4C9BA |
| ring / brand-signal | #D65B38 | #ED7955 |
| signal-foreground (text on background) | #B04429 | #ED7955 |
| signal-action (proposed accessible fill) | #ED7955 | #ED7955 |
| signal-action-foreground | #191D17 | #191D17 |

Primary монохромная, Signal — специальный акцент. `accent` в shadcn означает интерактивный hover, не брендовый Signal. Signal #D65B38 на светлой теме не использовать как обычный мелкий текст или как заливку мелкой кнопки с Carbon/Obsidian: контраст недостаточен. Для специальной заливки предложена отдельная пара #ED7955/#191D17 (6,07:1), не изменение фирменной палитры. Контраст функциональных границ и focus-ring проверять на реальной соседней поверхности; для слабоконтрастного фона предусмотреть контрастное кольцо или двухслойный outline. Декоративный border не заменяет input border. Не использовать цвет единственным индикатором.

### Soft statuses

| Status | Light surface / fg | Dark surface / fg |
|---|---|---|
| Neutral | #DFE2D7 / #565E52 | #2D332A / #A4AC9C |
| Success | #DDE8D7 / #365B40 | #304234 / #B6D4AE |
| Warning | #F2E5CB / #76521C | #483B27 / #E7C58A |
| Error | #F2DEDB / #963D3B | #492D2B / #F0ACA5 |
| Info | #DDE7EA / #38596E | #2B3B45 / #A9CDDF |

Soft — выбранный основной стиль: 4 px radius, текст 12–13 px, локальная подложка. Значение статуса выражено текстом, при необходимости иконкой. Dot и Outline допустимы как специальные индикаторы/фильтры, но не основной стиль. Бизнес-статусы сопоставляются семантике: черновик/идея neutral; в работе info; требуется внимание warning; согласовано/опубликовано success; ошибка/просрочено error. Обычное отклонение клиентом не обязательно ошибка. Уведомления — нейтральная карточка, локальный семантический акцент.

## 2. Typography

Onest — основной шрифт; JetBrains Mono — технический, Montserrat — логотип. CSS использует отдельные семейства и fallback. Не загружать Montserrat для обычного интерфейса. Onest с font-variant-numeric: tabular-nums для сравнимых данных; проверить фактическую поддержку в поставляемом файле. Русский интерфейс: нормальный регистр, короткие ясные labels, аккуратные неразрывные пробелы, десятичная запятая и ₽. Uppercase только короткие редакционные маркировки, не длинные тексты.

| Role | Size px / line-height / weight |
|---|---|
| Display | 48 / 1.08 / 300 |
| H1 | 32 / 1.2 / 500 |
| H2 | 24 / 1.25 / 500 |
| H3 | 20 / 1.3 / 500 |
| H4 | 18 / 1.35 / 600 |
| Body L | 16 / 1.5 / 400 |
| Body M | 14 / 1.5 / 400 |
| Button | 14 / 1.4 / 500 |
| Input | 16 / 1.5 / 400 |
| Label | 13 / 1.4 / 500 |
| Caption | 12 / 1.4 / 400 |
| Mono data | 14 / 1.4 / 400 |
| Mono metric | 40 / 1.1 / 400 |

Adapt display/H1 to content width, never shrink core text just to fit. Technical documents use separate point-based scale in BRAND.md.

## 3. Geometry & layout

Radius: none 0 (brand, photographs); xs 2 (technical elements); sm 4 (statuses, small controls); md 6 (buttons, inputs); lg 8 (cards, menus); xl 12 (dialogs); full (avatars/switches only as needed). Spacing 4,8,12,16,20,24,32,40,48,64,80,96 px; large editorial sections up to 128. Grid 12 desktop / 8 tablet / 4 mobile. Gutter 24/16/12; application margins 24–32/24/16. Standard border 1 px. Flat surfaces first; shadows for genuinely floating menus/dialogs/dragged elements, not every card.

Recursive Layout: 21fr 11fr or reversed; use minmax(0,...) and content constraints, gaps excluded from ratio. R01 Dual, R02 Hierarchy, R03 Horizontal, R04 Recursive. Responsive collapse to one column when necessary. Never force data distributions into 21:11. Tables and repeatable entity cards may be regular grids.

## 4. Components

- Button variants: primary, secondary, outline, ghost, signal (rare), destructive. XS 28/12/8, SM 32/13/12, MD 40/14/16, LG 48/16/20, XL 56/16/24 (height/font/horizontal padding in px). Radius 6. Hover, pressed, focus-visible, disabled, loading. Mobile comfortable hit area ~44 px or larger; smaller visual control may have larger actual hit area. No icon-only actions without accessible name.
- Input: **Outlined only** as default (no Editorial variant in approved UI). Paper/card surface, interactive border, radius 6. Persistent label, helper/error, unit suffix; placeholder not a label. Mobile font at least 16 px. Select, textarea, date, combobox follow same family.
- Cards: C01 Entity Card (data), C02 Metric Card (numerical hierarchy), C03 Action Card (next task), C04 Editorial Card (imaging). Radius 8. Different card hierarchy based on meaning. Technical component styles do not override content.
- Navigation: Workspace Sidebar (multi-section), Top Navigation (simple tools), Sequential Navigation (Brief). Current state explicit and accessible; navigation signal optional. Brief step numbers 01–07 without duplicate step counter; accessible name/current step still required.
- Tables: Compact and Comfortable. Row minimum 40/64 px, thumbnails 28–32/40–48 px, main 14/14–16 px, secondary 12/12–13 px, padding vertical 6–8/12 px. Horizontal separators, right-aligned numbers, sticky header when useful. Search, sorting, filtering, selection, bulk actions only as necessary. Preserve meaningful information across density modes. Mobile alternatives, horizontal scroll or responsive disclosure; don't hide crucial data.
- Dialog: confirmation 400–440 px; standard 480–640 px; side sheet 440–560 px; expanded 960–1200 px, max viewport width. Radius 12 for dialog, 0 at sheet edge. Preserve focus, keyboard dismissal and restoration, scroll bounds. Complex objects can be separate URL pages.
- Feedback: neutral toast surface with semantic icon/text; persistent inline errors. Skeleton preserves layout. Architectural Empty State with relevant action, not decorative filler.
- Switch/checkbox/radio: familiar visual convention, clear labels, no color-only state.

Approved signature components: **Metric Card, Measure Progress, Stage Sequence, Editorial Card, Architectural Empty State**. Page headers, Index Label, Recursive Grid and StatusBadge are useful composition/primitive abstractions, not an additional approval list. Measure scales reflect real values; Stage Sequence distinguishes current/completed/future; Distribution chart proportions reflect data, not brand ratio. Motion should not delay updates or constantly count up numbers.

## 5. Iconography

Lucide, base viewBox 24, strokeWidth 1.75, size 20 (16 compact, 24 large), currentColor, round ends/joins. Use consistent size policy; scaling naturally changes visible stroke unless an absolute stroke is deliberately set. Custom Architectural Diagrams remain separate from UI icon system. Original user illustration assets are included in `diagrams/`; preserve their native viewBox, strokes and colors. Display on Chalk; dark variants are not approved.

## 6. Motion

Durations: instant 0, micro 100, fast 160, normal 240, medium 320, slow 480, editorial 800, cinematic 1200 ms. Easing standard (0.2,0,0,1), enter (0,0,0.2,1), exit (0.4,0,1,1), editorial (0.75,0,0.25,1), linear. Distances 4/8/16/24 px. Button 100–160, dropdown 160–240, sheet 280–320, tabs 200–240, drag rearrange 160–240. Motion tokens are preferred presets; actual timings can be tuned to usability. Prefer CSS for simple transitions, Motion for React for complex sequences, Remotion for video. Respect prefers-reduced-motion: disable nonessential motion, preserve functionality and state cues. No scroll hijack, endless decorative movement or blocking brand intros.

BPM: beatFrame(n) = round((firstBeatMs/1000 + n*60/bpm)*fps). Derive every absolute beat from source, not previous rounded frame. Transition key moment may align with beat; use actual audio offset. Validate BPM and firstBeatMs, clamp frame bounds. No actual audio processing in this starter kit.

## 7. Implementation

Next.js / TypeScript / Tailwind / shadcn/ui. Layers: tokens -> primitives -> shared composite components -> product business components. Keep application-specific logic in products. CSS includes basic shadcn aliases as full CSS color values; adapt to installed Tailwind/shadcn version and avoid replacing existing globals blindly. For Tailwind v4, example @theme inline bridge provided in globals.css comments. Preserve existing dark-mode strategy (class or data-theme) and font loading setup. Validate component states, contrast, keyboard, mobile, density and SSR/hydration before rollout.

Suggested repo: packages/tokens, packages/ui/primitives, packages/ui/components, packages/ui/layouts, packages/brand. No repository was modified. No production library or automated accessibility audit was performed.
