# Task 2B.01e — Optional Outro Branding

Все кадры — реальные Remotion-кадры 1080 × 1920 из production-сборки. Player-кадры сняты через `@remotion/player`, Renderer-кадры — через `renderFramesOnWeb` из `@remotion/web-renderer`, то есть тот же путь, который использует экспорт.

## Контактные листы

- [branding-controls.png](branding-controls.png) — выключенный брендинг, BALANS, 21/11 студия дизайна, длинное название на 50 символов, центр, справа, без линии, legacy V2 и V1.
- [two-card-controls.png](two-card-controls.png) — две карточки: 01/02 и 02/02 слева и справа, отдельный Renderer-кадр.
- [two-card-off.png](two-card-off.png) — две карточки с выключенным брендингом: имени и линии нет, индикатор карточек остаётся.
- [player-renderer.png](player-renderer.png) — Player, Renderer и diff одного кадра.
- [settings-ui.png](settings-ui.png) — поля брендинга в четырёх состояниях.

## Сравнение Player и Renderer

Сценарий: `21/11 студия дизайна`, финальная карточка, кадр 452 (после анимации футера), 1080 × 1920.

| Метрика | Значение |
| --- | --- |
| Пикселей с разницей > 8/255 | 26 650 из 2 073 600 (1,285 %) |
| Средняя разница канала | 0,557/255 |
| Характер различий | Только антиалиасинг по краям текста и фотографии; геометрия, кегли и цвета совпадают |

## Отдельные кадры

`raw/`:

- `brand-off.png` — брендинг выключен;
- `brand-balans.png` — BALANS, слева, линия включена;
- `brand-studio.png` — «21/11 студия дизайна», кириллица и цифры;
- `brand-long.png` — 50-символьное название, fitting до 24 px;
- `align-center.png`, `align-right.png` — выравнивание;
- `divider-off.png` — линия выключена;
- `legacy.png` — старая V2-запись без `branding` (BALANS + линия);
- `v1.png` — Material Editorial V1 без изменений;
- `two-cards-left-1.png`, `two-cards-left-2.png`, `two-cards-right-1.png`, `two-cards-right-2.png` — две карточки;
- `two-cards-left-1-renderer-still.png` — Renderer-кадр двухкарточного финала;
- `two-cards-off-1.png`, `two-cards-off-2.png` — две карточки без брендинга;
- `renderer-brand-studio.png`, `renderer-brand-long.png` — Renderer-кадры ключевых состояний;
- `diff-brand-studio.png` — карта различий Player/Renderer;
- `settings-ui.png` — исходный скриншот панели настроек.

Тестовые исходники — доступные изображения интерьера из `docs/assets/2b01d/raw`; текст тестовый.
