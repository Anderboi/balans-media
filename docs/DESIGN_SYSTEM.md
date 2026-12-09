# Дизайн-система Balans Media

Версия 0.2.1 (UI-01A, UI-01B). Основа — Balans Design System v0.1. Версия 0.2 добавила семантические токены категорий публикаций и геометрию компонентов; версия 0.2.1 — общие UI-компоненты. Внешний вид страниц не менялся: токены и компоненты подготовлены, но не подключены к существующим экранам.

## 1. Источник токенов

- Единственный источник значений — CSS-переменные в `src/app/globals.css` (`:root`).
- Tailwind CSS 4.3.5 работает в CSS-first режиме: отдельного `tailwind.config.*` нет, семантические токены регистрируются в `@theme inline` и становятся utilities.
- React-компоненты используют семантические utilities и переменные. Статические HEX-значения в новом коде не пишем.
- Существующие имена и значения не переименовываются: `--neutral-*`, `--terra*`, `--background`, `--card`, `--muted`, `--accent`, `--border`, `--input`, `--ring`, `--destructive` сохраняются для обратной совместимости.
- Параллельная CSS-система не создаётся. Глобальный CSS отвечает за базу, раскладку и сложные состояния; стили компонентов — Tailwind.

## 2. Основная палитра

| Semantic token | CSS-переменная | Tailwind | HEX |
| --- | --- | --- | --- |
| Canvas | `--neutral-canvas` → `--background` | `bg-background` | `#F3F0E8` |
| Surface | `--neutral-surface` → `--card` | `bg-card` | `#FAF8F3` |
| Surface muted | `--neutral-subtle` → `--muted`, `--secondary` | `bg-muted`, `bg-secondary` | `#EAE5DB` |
| Text primary | `--neutral-ink` → `--foreground`, `--primary` | `text-foreground` | `#201F1B` |
| Text secondary | `--neutral-caption` → `--muted-foreground` | `text-muted-foreground` | `#706A60` |
| Border | `--neutral-divider` → `--border` | `border-border` | `#D6CFC2` |
| Control border | `--neutral-control` → `--input` | `border-input` | `#8C8377` |
| Accent | `--terra` → `--accent-foreground`, `--ring` | `text-accent-foreground`, `border-ring` | `#9B4D35` |
| Accent muted | `--terra-subtle` → `--accent` | `bg-accent` | `#EEDFD7` |
| Success | `--success` | `text-success`, `bg-success` | `#326348` |
| Warning | `--warning` | `text-warning`, `bg-warning` | `#87500F` |
| Error | `--destructive` | `text-destructive`, `bg-destructive` | `#A33131` |
| Info | `--info` | `text-info`, `bg-info` | `#315B8A` |

Правила:

- Canvas — фон приложения; Surface — карточки, панели и диалоги; Surface muted — подложки, hover и неактивные области.
- Акцент (`--terra`) применяется к выбранной навигации, ссылкам и фокусу. `--accent` — это фон выбора, `--accent-foreground` — текст и иконки на нём.
- Success, Warning, Error и Info обозначают состояние и всегда сопровождаются текстом или иконкой. Цвет не является единственным носителем смысла.

## 3. Категории публикаций

Категории — визуальная классификация контента. Они не являются статусом готовности, публикации или согласования. Значения enum, модели данных и схема Supabase не меняются.

| Category | Background | Foreground | Tailwind background | Tailwind foreground | Контраст |
| --- | --- | --- | --- | --- | --- |
| video | `#E1E9DD` | `#487058` | `bg-content-video` | `text-content-video-foreground` | 4.53 |
| stories | `#F4E8C9` | `#836222` | `bg-content-stories` | `text-content-stories-foreground` | 4.61 |
| article | `#E1E9F1` | `#456987` | `bg-content-article` | `text-content-article-foreground` | 4.73 |
| telegram | `#E0ECEA` | `#45706F` | `bg-content-telegram` | `text-content-telegram-foreground` | 4.57 |
| threads | `#F0E2DC` | `#8D584D` | `bg-content-threads` | `text-content-threads-foreground` | 4.57 |
| carousel | `#F1E2D3` | `#8C5A38` | `bg-content-carousel` | `text-content-carousel-foreground` | 4.56 |

CSS-переменные: `--content-<category>` и `--content-<category>-foreground`; в `@theme inline` они зарегистрированы как `--color-content-<category>` и `--color-content-<category>-foreground`.

### Корректировка контраста

Исходные foreground из спецификации не проходили WCAG AA для обычного текста (4,5:1). Оттенок и насыщенность сохранены, уменьшена только светлота.

| Category | Было | Стало | Контраст до | Контраст после |
| --- | --- | --- | --- | --- |
| video | `#4D785E` | `#487058` | 4.06 | 4.53 |
| stories | `#947027` | `#836222` | 3.74 | 4.61 |
| article | `#456987` | без изменений | 4.73 | 4.73 |
| telegram | `#497675` | `#45706F` | 4.20 | 4.57 |
| threads | `#925C50` | `#8D584D` | 4.30 | 4.57 |
| carousel | `#A16840` | `#8C5A38` | 3.62 | 4.56 |

### Правила использования категорий

- Фон и текст категории используются только парой: `bg-content-*` + `text-content-*-foreground`.
- Категория всегда подписана текстом. Один цвет без подписи или иконки недопустим.
- Категория не заменяет статус: «Готов», «Запланировано», «Опубликовано», «Ошибка» показываются отдельными токенами Success / Warning / Error / Info и текстом.
- Категория не меняет расписание, Drag & Drop, бизнес-логику и данные. Это только оформление.

## 4. Геометрия интерфейса

| Token | CSS-переменная | Tailwind | Значение | Назначение |
| --- | --- | --- | --- | --- |
| control | `--radius` | `rounded-control` (совместимый алиас — `rounded-md`) | 8px | кнопки, поля ввода |
| card | `--card-radius` | `rounded-card` | 12px | карточки материалов и слотов |
| panel | `--panel-radius` | `rounded-panel` | 16px | рабочие панели |

- Базовая сетка отступов — 4px. Это стандартная шкала Tailwind (`--spacing: 0.25rem`): `p-1` = 4px, `p-2` = 8px, `gap-4` = 16px, `p-6` = 24px. Отдельные spacing-токены не вводятся.
- `--radius` остаётся базовым радиусом 8px и используется существующими стилями. `rounded-control` — семантическое имя того же значения для новых компонентов.
- В версии 0.2 новые радиусы не применяются глобально к существующим страницам. `rounded-card` и `rounded-panel` доступны, но используются только там, где это явно предусмотрено задачей редизайна.

## 5. Типографика

Шрифты подключены локально и не меняются. Новые гарнитуры не добавляются.

| Роль | Гарнитура | CSS-переменная | Tailwind |
| --- | --- | --- | --- |
| Заголовки страниц и редакционные заголовки | PT Serif | `--balans-serif` → `--font-serif` | `font-serif` |
| Основной интерфейс | Golos Text | `--balans-sans` → `--font-sans` | `font-sans` |
| Время, таймкоды, технические значения | IBM Plex Mono | `--balans-mono` → `--font-mono` | `font-mono` |

- Заголовок Workspace: PT Serif 40/44 px на широких экранах и 32/36 px на узких. Значения заданы существующими стилями `.page-heading h1` и не меняются.
- Основной текст — Golos Text, базовый размер 16/24. Подписи, навигация и служебные строки — 14 px; технические метки — 12 px IBM Plex Mono.
- Mono используется для дат, времени, таймкодов, счётчиков, BPM и других технических значений. Для основного текста он не применяется.
- Начертания: 400 для текста, 500–550 для заголовков и акцентов. Курсив и декоративные начертания не вводятся.

## 6. Правила использования Tailwind

- Стилизация — Tailwind utilities. Новые React-компоненты не содержат статических HEX-значений; используются семантические классы и CSS-переменные.
- Сначала используется существующий семантический токен; произвольные значения (`bg-[#...]`, `rounded-[13px]`) допустимы только при отсутствии токена и с обоснованием.
- Классы объединяются через `cn()` из `@/lib/utils`, чтобы варианты компонентов предсказуемо переопределялись.
- Не переименовывать и не дублировать существующие токены. При расширении палитры добавлять новое семантическое имя, а не второй HEX-токен с тем же значением.
- Глобальный CSS не дублирует utilities: он остаётся для базовых стилей, раскладки страниц и сложных состояний, которые неудобно выражать классами.
- Категории и статусы не смешивать в одном наборе классов: `bg-content-*` — классификация, `text-success`/`text-warning`/`text-destructive`/`text-info` — состояние.
- Новые скругления не применяются ко всем страницам сразу: `rounded-control`, `rounded-card`, `rounded-panel` вводятся постранично в рамках редизайна.

### Примеры

```tsx
// Категория публикации: фон и текст только парой, подпись обязательна
<span className="rounded-control bg-content-video px-2 py-1 text-sm text-content-video-foreground">
  Видео
</span>

// Карточка материала или слота
<article className="rounded-card border border-border bg-card p-4">
  <h3 className="font-serif text-lg">Заголовок материала</h3>
  <p className="text-sm text-muted-foreground">Площадка · формат</p>
</article>

// Рабочая панель
<section className="rounded-panel border border-border bg-card p-6">
  ...
</section>

// Статус: цвет плюс текст или иконка, а не только цвет
<p className="flex items-center gap-2 text-sm text-success">
  <CheckIcon aria-hidden="true" /> Готово
</p>
```

## 7. Доступность

- Текст на фоне — не ниже WCAG AA: 4,5:1 для обычного текста и 3:1 для крупного. Все пары категорий проверены и проходят AA.
- Контраст основного текста на Canvas — 14,5:1, вторичного — 4,7:1. Акцентный текст на Accent muted — 4,6:1.
- Смысл не передаётся только цветом: категории и статусы всегда имеют текстовую подпись или иконку.
- Фокус видимый: существующее правило `:focus-visible` с `--ring` сохраняется.
- Основная область нажатия на мобильном — не меньше 44 px; на узком экране навигация складывается.
- Проверять длинные русские заголовки, масштабирование текста до 200% и работу с клавиатуры.

## 8. Правила дальнейшего редизайна страниц

1. Редизайн выполняется постранично. Первая страница — «График»; остальные страницы переводятся отдельными задачами.
2. Структура Workspace, Sidebar и маршруты не меняются без отдельного решения.
3. Бизнес-логика, Supabase, RLS, схема данных, расписание публикаций, Drag & Drop, Remotion и редакторы Studio в задачах редизайна не изменяются.
4. Новые UI-компоненты создаются только в задачах, где они предусмотрены; задача токенов ограничивается токенами и документацией.
5. Семантика важнее внешнего вида: сначала выбирается токен по смыслу, затем подбирается конкретный класс.
6. Обратная совместимость сохраняется: существующие классы, CSS-переменные и сохранённые проекты продолжают работать.
7. Перед завершением задачи выполняются `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` и визуальная проверка затронутых страниц.
8. После визуального согласования страницы обновляется версия этого документа и фиксируются отклонения от спецификации.

## 9. Ограничения версии 0.2.1

- Внешний вид существующих страниц не изменён.
- Новые токены категорий и геометрии доступны, но не применены глобально.
- Общие UI-компоненты созданы, но не подключены к Workspace, Sidebar, странице «График» и другим экранам.
- Новые шрифты, зависимости и параллельная CSS-система не добавлены.
- Категории не добавлены в enum, модели данных и схему Supabase.
- Готовность материала и состояние выпуска остаются производными от существующих моделей; бизнес-логика не менялась.

## 10. Общие UI-компоненты

Компоненты находятся в `src/components/ui/` и не зависят от Supabase, серверных действий и конкретных разделов приложения. Они не содержат статических HEX-значений, inline-стилей и не требуют `"use client"`: обработчики и данные передаёт родитель. Если компоненту нужны `onClick` или другое клиентское поведение, его использует клиентский компонент.

Общие правила:

- Стилизация — только Tailwind utilities и семантические токены из версии 0.2.
- Компонент не задаёт внешние отступы и не позиционирует себя на странице: `className` передаётся вызывающей стороной.
- Длинные русские названия переносятся: используются `min-w-0`, `break-words` и `flex-wrap`.
- Иконки декоративны (`aria-hidden="true"`), если не несут самостоятельного смысла; текст всегда остаётся доступным.

### 10.1 Surface

Назначение: единый контейнер для карточек, рабочих панелей и вторичных поверхностей. Не задаёт тень, ширину, высоту и внутренние отступы.

Публичный API:

| Prop | Тип | По умолчанию | Назначение |
| --- | --- | --- | --- |
| `variant` | `"card" \| "panel" \| "subtle"` | `"card"` | вариант поверхности |
| `className` | `string` | — | дополнительные классы, включая отступы |
| `...props` | `ComponentProps<"div">` | — | стандартные атрибуты `div` |

Варианты:

- `card` — `rounded-card`, `bg-card`, `border-border`; карточки материалов и слотов.
- `panel` — `rounded-panel`, `bg-card`, `border-border`; рабочие панели.
- `subtle` — `rounded-card`, `bg-muted`, `border-border`; вторичная поверхность.

```tsx
<Surface variant="card" className="p-4">
  <SectionHeader title="Материал" />
</Surface>

<Surface variant="panel" className="p-6">
  ...
</Surface>
```

Ограничения: контейнер не является семантическим landmark. Если поверхность образует секцию страницы, используйте внешний `<section>` и `aria-labelledby`. На варианте `subtle` вторичный текст `text-muted-foreground` может не пройти AA: для текста внутри такой поверхности используйте `text-foreground`.

### 10.2 SectionHeader

Назначение: заголовок рабочего блока с необязательными описанием, иконкой, счётчиком и действиями.

Публичный API:

| Prop | Тип | По умолчанию | Назначение |
| --- | --- | --- | --- |
| `title` | `ReactNode` | — | обязательный заголовок |
| `description` | `ReactNode` | — | пояснение под заголовком |
| `icon` | `LucideIcon` | — | декоративная иконка |
| `count` | `number` | — | счётчик рядом с заголовком |
| `actions` | `ReactNode` | — | действия справа |
| `as` | `"h2" \| "h3" \| "h4"` | `"h2"` | уровень заголовка |
| `id` | `string` | — | `id` самого заголовка для `aria-labelledby` |
| `headingRef` | `Ref<HTMLHeadingElement>` | — | ref заголовка для программного фокуса |
| `headingTabIndex` | `number` | — | `tabIndex` заголовка |
| `className` | `string` | — | дополнительные классы |
| `...props` | `ComponentProps<"div">` без `title` и `id` | — | атрибуты контейнера |

```tsx
<SectionHeader
  title="Ближайшие публикации"
  description="Запланированные выпуски на неделю"
  icon={CalendarDays}
  count={3}
  actions={<Button variant="ghost">Открыть график</Button>}
/>
```

Ограничения: компонент не создаёт `<section>` и не управляет раскладкой страницы. `description` рассчитан на текст или inline-элементы. Уровень заголовка выбирается по иерархии страницы; пропускать уровни нельзя. Счётчик — визуальное число, а не замена заголовку. `headingRef` и `headingTabIndex` используются для focus management: на странице «График» фокус возвращается на заголовок «Резерв» после удаления выпуска.

### 10.3 ContentTypeBadge

Назначение: компактное визуальное обозначение категории публикации. Категория — только оформление и не является форматом материала в базе данных.

Публичный API:

| Prop | Тип | По умолчанию | Назначение |
| --- | --- | --- | --- |
| `category` | `string`; известные значения — `ContentCategory` | — | обязательная категория |
| `label` | `string` | — | переопределение текста |
| `showIcon` | `boolean` | `true` | показывать ли иконку |
| `className` | `string` | — | дополнительные классы |
| `...props` | `ComponentProps<"span">` без `children` | — | стандартные атрибуты `span` |

Категории:

| `category` | Текст | Иконка Lucide |
| --- | --- | --- |
| `video` | Видео | `Video` |
| `stories` | Stories | `CircleDashed` |
| `article` | Статья | `FileText` |
| `telegram` | Telegram | `Send` |
| `threads` | Threads | `AtSign` |
| `carousel` | Карусель | `Layers` |
| неизвестная | Контент | без иконки, нейтральный `bg-muted text-foreground` |

Классы категорий хранятся статически в `src/components/ui/content-type.ts` (`bg-content-video text-content-video-foreground` и аналогичные). Динамическая конкатенация `bg-content-${category}` запрещена: Tailwind должен видеть полные имена классов. Значения foreground — скорректированные в UI-01A (см. раздел 3).

```tsx
<ContentTypeBadge category="video" />
<ContentTypeBadge category="stories" showIcon={false} />
<ContentTypeBadge category="article" label="Лонгрид" />
<ContentTypeBadge category="unknown" />
```

Ограничения: компонент не меняет enum, Zod-схемы и Supabase. Нельзя использовать категорию как статус готовности или публикации. Фон и текст категории применяются только парой; контраст проверен для WCAG AA. Иконка дополняет текст, но не заменяет его.

### 10.4 PlatformLabel

Назначение: нейтральное обозначение площадки публикации. Поддерживает существующие и будущие текстовые названия.

Публичный API:

| Prop | Тип | По умолчанию | Назначение |
| --- | --- | --- | --- |
| `label` | `string` | — | обязательное название площадки |
| `platformKey` | `string` | — | ключ для выбора иконки |
| `showIcon` | `boolean` | `true` | показывать ли иконку |
| `className` | `string` | — | дополнительные классы |
| `...props` | `ComponentProps<"span">` без `children` | — | стандартные атрибуты `span` |

Иконки подбираются по `platformKey`; внешние изображения и CDN не используются. Если подходящей иконки нет, остаётся только текст.

| `platformKey` | Примеры `label` | Иконка |
| --- | --- | --- |
| `instagram` | Instagram, Instagram Reels, Instagram Stories | `Camera` |
| `telegram` | Telegram | `Send` |
| `threads` | Threads | `AtSign` |
| `tiktok` | TikTok | `Music2` |
| `youtube_shorts` | YouTube Shorts | `Video` |
| `vk` | VK, VK Клипы | без иконки |
| `dzen` | Дзен | без иконки |
| неизвестный ключ | любое название | без иконки |

```tsx
<PlatformLabel label="Instagram Reels" platformKey="instagram" />
<PlatformLabel label="VK Клипы" platformKey="vk" />
<PlatformLabel label="Дзен" platformKey="dzen" />
```

Ограничения: компонент не добавляет площадки в базу и не меняет существующий список платформ. Оформление нейтральнее цветных категорий: нет цветного фона и брендовых логотипов. Текст используется как `Text secondary`; на поверхности `subtle` при необходимости переопределите цвет через `className` (`text-foreground`). Для доступности название всегда видно, иконка декоративна.

### 10.5 StatusLabel

Назначение: отображение состояния в одной из двух независимых групп. Готовность материала и состояние выпуска не объединяются в один бизнес-статус.

Публичный API:

| Prop | Тип | По умолчанию | Назначение |
| --- | --- | --- | --- |
| `group` | `"readiness" \| "publication"` | — | обязательная группа статуса |
| `status` | `ReadinessStatus` для `readiness`; `PublicationStatus` для `publication` | — | обязательное значение из модели |
| `className` | `string` | — | дополнительные классы |
| `...props` | `ComponentProps<"span">` без `children` | — | стандартные атрибуты `span` |

Группы:

| `group` | `status` | Текст | Тон |
| --- | --- | --- | --- |
| `readiness` | `draft` | Черновик | нейтральный |
| `readiness` | `ready` | Готово | success |
| `publication` | `reserve` | В резерве | нейтральный |
| `publication` | `scheduled` | В графике | info |
| `publication` | `published` | Опубликовано | success |

```tsx
<StatusLabel group="readiness" status="draft" />
<StatusLabel group="readiness" status="ready" />
<StatusLabel group="publication" status="reserve" />
<StatusLabel group="publication" status="scheduled" />
<StatusLabel group="publication" status="published" />
```

Типы берутся из существующих моделей: `Readiness` из `src/lib/studio.ts` и `Publication["status"]` из `src/lib/publications.ts`. Подпись «Готово» относится к новому интерфейсу; существующий словарь `readiness` в модели не изменялся.

Ограничения: компонент не меняет данные и не выполняет переходы статусов. Нейтральный тон использует `bg-muted text-foreground`, success и info — 10%-й оттенок токена и цветной текст. Состояние всегда подписано текстом; цвет не является единственным носителем смысла.

### 10.6 IconButton

Назначение: компактная кнопка только с иконкой. Реализована как обёртка над существующим `Button`, глобальные варианты `Button` не изменяются.

Публичный API:

| Prop | Тип | По умолчанию | Назначение |
| --- | --- | --- | --- |
| `label` | `string` | — | обязательный доступный label (`aria-label`) |
| `icon` | `LucideIcon` | — | обязательная иконка Lucide |
| `variant` | `"default" \| "ghost" \| "outline" \| "destructive"` | `"default"` | визуальный вариант |
| `className` | `string` | — | дополнительные классы |
| `...props` | `ComponentProps<typeof Button>` без `children`, `variant`, `aria-label` | — | `onClick`, `type`, `disabled` и другие атрибуты кнопки |

```tsx
<IconButton label="Удалить материал" icon={Trash2} variant="destructive" onClick={remove} />
<IconButton label="Редактировать идею" icon={Pencil} variant="ghost" />
```

Поведение:

- `default`, `ghost`, `outline` наследуются от `Button`.
- `destructive` — локальная комбинация `text-destructive` и `hover:bg-destructive/10`; глобальный `Button` не меняется.
- Область нажатия: 44 px на мобильном (`size-11`) и 40 px на широком экране (`md:size-10`).
- `title` по умолчанию равен `label`; видимый фокус обеспечивает существующее правило `:focus-visible`.

Ограничения: только иконка; для кнопки с текстом используйте `Button`. Кликабельные `div` не допускаются. `label` обязателен и должен описывать действие, а не иконку.

### 10.7 EmptyState

Назначение: универсальное пустое состояние, не привязанное к разделу приложения.

Публичный API:

| Prop | Тип | По умолчанию | Назначение |
| --- | --- | --- | --- |
| `title` | `ReactNode` | — | обязательный заголовок |
| `description` | `ReactNode` | — | необязательное пояснение |
| `icon` | `LucideIcon` | — | декоративная иконка |
| `action` | `ReactNode` | — | необязательное действие |
| `compact` | `boolean` | `false` | компактные отступы и иконка |
| `dashed` | `boolean` | `false` | пунктирная граница |
| `className` | `string` | — | дополнительные классы |
| `...props` | `ComponentProps<"div">` без `title` и `children` | — | стандартные атрибуты `div` |

```tsx
<EmptyState icon={CalendarDays} title="Нет публикаций" description="На этой неделе слотов пока нет." />
<EmptyState compact icon={Layers} title="Резерв пуст" description="Перенесите выпуск в резерв из графика." />
<EmptyState dashed icon={FileText} title="Нет материалов" action={<Button>Создать материал</Button>} />
<EmptyState icon={Lightbulb} title="Нет сохранённых идей" action={<Button variant="outline">Добавить идею</Button>} />
```

Ограничения: компонент не загружает данные и не управляет действиями. `action` передаётся готовым элементом с собственным доступным именем. Иконка декоративна; заголовок и пояснение остаются текстом.

### 10.8 Композиция

- Surface задаёт поверхность, SectionHeader — заголовок, ContentTypeBadge и StatusLabel — независимые оси классификации и состояния.
- В одной строке можно сочетать `ContentTypeBadge` и `PlatformLabel`: категория цветная, площадка нейтральная.
- `StatusLabel` не заменяет `ContentTypeBadge`: категория отвечает на вопрос «что это», статус — «в каком состоянии».
- `EmptyState` используется внутри `Surface` или секции, когда список пуст; действие передаётся через `action`.

## История версий

- 0.1 — базовая палитра Workspace, шрифты PT Serif / Golos Text / IBM Plex Mono, принципы доступности.
- 0.2 (UI-01A) — семантические категории публикаций, геометрия control / card / panel, Tailwind-регистрация Success / Warning / Info, правила Tailwind и редизайна, проверка контраста категорий.
- 0.2.1 (UI-01B) — общие UI-компоненты Surface, SectionHeader, ContentTypeBadge, PlatformLabel, StatusLabel, IconButton и EmptyState; статические карты категорий и статусов; целевые тесты отображения.
