# Task 2B.02f.1 — артефакты

Все кадры — 1080 × 1920 из реального Remotion Player. Сравнения «до/после» дополнительно уменьшены до ширины 360 px.

| Файл | Содержимое |
| --- | --- |
| [readability-sheet.png](readability-sheet.png) | Editorial/Minimal Light/Dark, длинные метаданные, многострочный заголовок, с типом и без, без метаданных, без заголовка, Instagram/TikTok |
| [before-after-phone.png](before-after-phone.png) | Editorial и Minimal до/после, ширина 360 px |
| [object-type-phone.png](object-type-phone.png) | С типом объекта / без типа, ширина 360 px |
| [settings-default.png](settings-default.png) | «Показывать тип объекта» выключен — состояние нового проекта |
| [settings.png](settings.png) | Переключатель включён, значение objectType сохранено |
| [frames/](frames/) | Отдельные кадры 1080 × 1920: темы, длинный текст, отсутствие полей, safe zones |

## Что проверено по кадрам

- Editorial Light / Dark и Minimal Light / Dark.
- Тип объекта 30 px; город, площадь и проект 40 px; line-height 1.3.
- Перенос длинных метаданных без уменьшения ниже 36 px.
- Многострочный заголовок Lora; заголовок и его размеры не менялись.
- Динамические отступы: без типа, без метаданных, без заголовка.
- Отсутствие дублирования проекта.
- Instagram Reels и TikTok: метаданные и заголовок выше нижней безопасной границы и левее кнопок.
- До/после на ширине телефона 360 px.

## Методика

- После: `docs/2B.02f1` из Player, `prepareInteriorTypography` + `InteriorShowcase`.
- До: кадры Task 2B.02e (`editorial` с метаданными 22 px; `minimal-light` с типом 40 px).
- Масштаб 360 px: изображение 1080 × 1920 уменьшено до 360 × 640 без изменения пропорций.
