# Task 2B.01f — Social Media Safe Zone Guides

Все кадры — реальные Remotion-кадры 1080 × 1920 из production-сборки. Player-кадры сняты через `@remotion/player`, Renderer-кадры — через `renderFramesOnWeb` из `@remotion/web-renderer`.

## Контактные листы

- [final-guides.png](final-guides.png) — финал с четырьмя материалами: выключено, Balans Grid, Instagram Reels, TikTok.
- [two-card-guides.png](two-card-guides.png) — две карточки: Balans Grid, Instagram и TikTok на 01/02 и 02/02.
- [export-proof.png](export-proof.png) — Player с Instagram, Renderer с `safeZone`, Renderer без `safeZone` (путь экспорта) и разница.

## Исключение из экспорта

| Сравнение | Пикселей с разницей > 8/255 | Средняя разница |
| --- | --- | --- |
| Player off / Renderer без `safeZone` | 25 703 из 2 073 600 (1,239 %) | 0,535/255 |
| Player Instagram / Renderer с `safeZone` | 29 501 из 2 073 600 (1,423 %) | 0,601/255 |
| Player Instagram / Renderer без `safeZone` | 770 773 из 2 073 600 (37,17 %) | 15,14/255 |

Первые две строки — антиалиасинг по краям текста и фото. Третья строка — именно направляющие: Renderer без `safeZone` использует тот же вход, что и `browserRenderProvider`, и на кадре нет ни легенды, ни заливок, ни линий.

## Отдельные кадры

`raw/`:

- `final-off.png`, `final-balans.png`, `final-instagram.png`, `final-tiktok.png` — финал с 4 материалами;
- `two-cards-balans.png`, `two-cards-instagram-1.png`, `two-cards-tiktok-1.png`, `two-cards-instagram-2.png`, `two-cards-tiktok-2.png` — две карточки;
- `renderer-final-off.png` — Renderer без `safeZone`;
- `renderer-instagram-guide.png` — Renderer с `safeZone`;
- `renderer-instagram-export.png` — Renderer без `safeZone`, путь экспорта;
- `renderer-two-cards-*` — двухкарточные Renderer-кадры;
- `diff-player-renderer-off.png`, `diff-player-renderer-guide.png`, `diff-guides-vs-export.png` — карты различий.

Тестовые исходники — доступное изображение интерьера из `docs/assets/2b01d/raw`; текст тестовый.
