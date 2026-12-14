# Design System — Media

## Актуальная система

21·11 Architectural Organic v1.0.1.

Прежняя дизайн-система Balans больше не является
источником визуальных правил.

## Источники

Все утверждённые материалы находятся в:

`.agents/skills/21-11-design-system/`

- BRAND.md
- DESIGN_SYSTEM.md
- SKILL.md
- tokens.json
- globals.css
- motion.css
- CONTRAST.md

Эталонные файлы не изменяются без согласования.

## Интеграция

- Next.js App Router
- React
- Tailwind CSS 4
- shadcn/ui
- Radix UI
- Lucide Icons

shadcn/ui является функциональной основой
компонентов, но не отдельной дизайн-системой.

Цвета, типографика, геометрия и анимации
наследуются из 21·11.

## Typography

- Onest — основной интерфейс.
- JetBrains Mono — технические данные.
- Montserrat — айдентика.

Прежние шрифты сохраняются для совместимости
с существующими видеопроектами.

## Workspace Shell

Компоненты находятся в:

`src/components/layout/`

- workspace-shell.tsx
- app-sidebar.tsx
- studio-sidebar-menu.tsx
- quick-create-menu.tsx
- quick-create-receiver.tsx

## Sidebar

- Expanded: 240 px.
- Compact: 64 px.
- Mobile: 288 px.
- Motion: 240 ms.
- Breakpoint: 768 px.
- Icons: Lucide, 20 px, stroke 1.75.
- Persistence: sidebar_state cookie.
- Keyboard: Ctrl/Cmd+B вне полей ввода.

Темы: Light, Dark, System.

## Navigation

Планирование:

- Сегодня
- График
- Идеи

Производство:

- Studio
  - Все материалы
  - Видеоролики
  - Шаблоны
  - Motion Lab

Библиотека:

- Медиатека
- Архив

Служебная область:

- Настройки
- Оформление
- Личное пространство
- Выход

## Quick Create

- Новая идея.
- Материал.
- Видеоролик.

Используются существующие формы и серверные методы.
Новые модели данных не вводятся.

## Compatibility

Маршруты, база данных, бизнес-логика,
видеошаблоны и сохранённые проекты не меняются
при обновлении UI-компонентов.

Историческая документация:
DESIGN_SYSTEM_LEGACY.md.
