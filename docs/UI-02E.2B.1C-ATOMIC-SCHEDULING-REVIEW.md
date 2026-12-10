# UI-02E.2B.1C — Atomic Scheduling Migration Review & Fix

## 1. Как устранено расхождение defaultSchedule

Причина: `readScheduleTemplate` использовал `templateSchema.safeParse(...).data ?? defaultSchedule`, поэтому `NULL` и некорректный JSON давали стандартный шаблон, а `[]` — пустой. RPC использовал `coalesce(schedule_template, '[]'::jsonb)`, поэтому `NULL` давал пустой шаблон и назначение в стандартный `mon-video` отклонялось как `slot_incompatible`.

Исправление:

- Добавлена SQL-функция `public.default_schedule_template()`, возвращающая JSONB-литерал, совпадающий с `defaultSchedule` из `src/lib/schedule-template.ts`.
- RPC выбирает действующий шаблон так:
  - `schedule_template IS NULL` → `default_schedule_template()`;
  - `schedule_template_is_valid(schedule_template)` → сохранённый шаблон;
  - иначе → `default_schedule_template()`.
- В TypeScript добавлена `parseScheduleTemplate(value)`; `readScheduleTemplate` использует её. Это единое правило: `NULL`/некорректный JSON → стандартный шаблон, `[]` → пустой, валидный пользовательский → пользовательский.
- `tests/default-schedule-sql.test.ts` статически извлекает JSON из SQL-функции и сравнивает с `defaultSchedule`, а также сверяет SQL-справочник способов с `publicationMethodDefinitions`.

## 2. Поведение NULL, [] и пользовательского шаблона

| `schedule_template` | TypeScript | SQL RPC |
| --- | --- | --- |
| `NULL` | `defaultSchedule` | `default_schedule_template()` |
| `[]` | `[]` | `[]` |
| валидный пользовательский массив | пользовательский | пользовательский |
| `{}`, `null`, неполный слот, несовместимая цель | `defaultSchedule` | `default_schedule_template()` |

- Стандартный `mon-video`: `day 0`, `19:00`, `video`, платформы `instagram` и `vk`, без `targets`.
- Пользовательский шаблон имеет приоритет, включая собственное время, площадки и цели.
- Существующий `schedule_template` не перезаписывается автоматически; RPC только читает его под `FOR SHARE`.
- `templateRevision` продолжает проверяться: для `NULL`-шаблона используется `schedule_revision` (обычно 0).

## 3. Изменённый SQL

Файл: `supabase/migrations/20261210150000_atomic_publication_group.sql`.

Добавлено:

- `public.default_schedule_template()` — стандартный JSONB-шаблон.
- `public.schedule_template_is_valid(jsonb)` — проверка, повторяющая `templateSchema`: массив до 40 слотов, уникальные id, day 0–6, title/description/time/format, platforms 1–20 без дублей, targets 1–20 с уникальными platformKey, совпадением с platforms и совместимостью способа с форматом.
- `EXECUTE` на обе функции выдан только `authenticated`; `public`/`anon` отозваны.

Изменено в `move_publication_group`:

- Действующий шаблон вычисляется через `default_schedule_template` и `schedule_template_is_valid`.
- `target` и `templateRevision` обязательны как ключи; отсутствие `target` — `invalid_request`, `target = null` — явный возврат в резерв.
- `revision` и `templateRevision` проверяются на диапазон без cast-переполнения.
- Дата проверяется на формат, `0000-` и реальную календарную дату; ошибка cast превращается в `invalid_request`.
- JSON-типы полей проверяются: `id`/`date`/`slot` — строки, `revision`/`templateRevision` — числа.
- `unique_violation` различается по `constraint_name`:
  - `publications_unique_occupied_slot_platform`, `publications_unique_scheduled_slot_platform` → `position_occupied` с `platformKey`;
  - `publications_one_active_method_idx`, `publications_one_active_idx` → `active_method_conflict`;
  - иначе → `unique_conflict` без выдуманной площадки.
- Для update-time конфликта сохраняются `publicationId` и `platformKey` последнего обновляемого выпуска.

`SECURITY INVOKER`, `FOR SHARE`, RLS и существующие права не расширены.

## 4. Обработка некорректных запросов

| Случай | Результат |
| --- | --- |
| `payload` не объект / нет `publications` | `invalid_request` |
| нет ключа `target` | `invalid_request`, не возврат в резерв |
| `target = null` | возврат scheduled в резерв |
| нет ключа `templateRevision` | `invalid_request` |
| невалидная календарная дата (`2026-02-31`, `0000-01-01`) | `invalid_request` |
| переполнение `revision` / `templateRevision` | `invalid_request`, не `22003` |
| некорректный UUID / отсутствующие поля / неверные JSON-типы | `invalid_request` |
| занятая позиция | `position_occupied` + `platformKey` |
| конфликт активного способа | `active_method_conflict` + `platformKey` |
| неизвестное unique-нарушение | `unique_conflict` (UI: общий конфликт) |
| stale revision | `release_changed` |
| stale templateRevision | `template_changed` |

`groupMoveError` больше не маппит произвольный `23505` в `position_occupied`; неизвестный unique-конфликт остаётся общим `conflict`. Для `active_method_conflict` добавлено отдельное сообщение с площадкой.

## 5. Результаты тестов

- `npm run typecheck` — успешно.
- `npm run lint` — без ошибок и предупреждений.
- `npm test` — **288 тестов**, все прошли. Добавлено 6 тестов:
  - SQL default-шаблон = `defaultSchedule`;
  - SQL-справочник способов = `publicationMethodDefinitions`;
  - `parseScheduleTemplate`: NULL/некорректный JSON → стандартный, `[]` → пустой;
  - статические проверки ключевых мест RPC;
  - CASE в условиях IF заключён в скобки;
  - SQL-тест не пишет JSON-объект в `schedule_template`.
- `npm run build` — успешно.

## 6. Результаты SQL-интеграционных проверок

`supabase/tests/atomic_publication_group.sql` расширен:

1. `schedule_template IS NULL` и стандартный `mon-video`.
2. Назначение двух выпусков в стандартный слот.
3. `[]` не заменяется стандартным шаблоном.
4. Пользовательский шаблон имеет приоритет (время 20:00).
5. `templateRevision` для стандартного шаблона.
6. Некорректные даты `2026-02-31` и `0000-01-01`.
7. Переполнение `revision`.
8. Переполнение `templateRevision`.
9. Отсутствующий `target` не возвращает выпуск в резерв; `target = null` возвращает.
10. Несовместимый способ публикации.
11. Published занимает позицию и возвращает `platformKey`.
12. Конфликт во время фактического UPDATE: тестовый `BEFORE UPDATE`-триггер вставляет занятую позицию для второго выпуска; последовательность доказывает, что первый UPDATE успел выполниться. После `position_occupied` проверяются откат первого обновления, отсутствие вставленного занятого выпуска и неизменные ревизии.

**SQL-тест не выполнялся:** в окружении нет PostgreSQL/`psql`/Docker, миграция не применена к удалённой базе. Поэтому результаты сценариев 1–12, `FOR SHARE` под `authenticated`, `constraint_name` для unique-индексов и фактический транзакционный откат остаются неподтверждёнными. `tests/default-schedule-sql.test.ts` — статическая сверка литералов, а не доказательство выполнения SQL.

Hotfix после пробного применения на PostgreSQL 17.12: `IF CASE ... END` и `OR CASE ... END` в PL/pgSQL заключены в скобки (ошибка `42601`). Интеграционный тест, писавший JSON-объект в `schedule_template`, заменён на массив: CHECK допускает только массив или SQL NULL.

## 7. Непроверенные сценарии

- Реальное применение миграции и выполнение всех SQL-сценариев на изолированной PostgreSQL.
- `FOR SHARE` под `authenticated` и ожидание блокировки `saveScheduleTemplate`.
- `GET STACKED DIAGNOSTICS constraint_name` для partial unique indexes в используемой версии PostgreSQL.
- Конкурентные транзакции в двух psql-сессиях.
- Поведение `schedule_template_is_valid` на экзотических Unicode-пробелах/эмодзи: SQL считает символы и `btrim`, TypeScript — UTF-16 и `trim`; для обычных русских шаблонов расхождения нет.
- Реальный Supabase и RLS в hosted-проекте.
- Применение миграции к рабочему Supabase не выполнялось; migration repair и db push не выполнялись.

## 8. Готовность миграции к применению

Миграция статически исправлена и покрыта расширенным SQL-тестом, но **не готова к применению до успешного прогона SQL-теста на изолированной PostgreSQL**. Без прогона нельзя подтвердить:

- синтаксис PL/pgSQL в целевой версии PostgreSQL;
- фактическое выполнение `FOR SHARE` под `authenticated`;
- имена ограничений в `unique_violation`;
- транзакционный откат сценария 12.

Перед применением также нужно проверить в целевом окружении, что версия `20261210150000` отсутствует в истории миграций (по контексту задачи она не применялась). Если она уже применена, редактировать файл нельзя — нужна новая миграция.

## 9. Коммит

Локальный коммит: `fix(schedule): align atomic scheduling with default template`. Hash указывается в финальном отчёте. Push не выполнялся.
