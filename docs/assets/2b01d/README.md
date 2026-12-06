# Task 2B.01d — Material Composition Editorial V2

Все JPG-кадры в `raw/` — реальные Remotion-кадры 1080 × 1920 (Player, seekTo), а не дизайн-макеты. MP4 экспортирован через `browserRenderProvider` / `@remotion/web-renderer`.

## Сравнение и контроль

- [Board controls](board-controls.png) — vertical, square, landscape, contain, video.
- [Outro controls](outro-controls.png) — 1, 2, 4, 6, 10 коротких, 10 длинных на двух карточках.
- [v1 → v2 сравнение](v1-v2-comparison.png) — старый `material-editorial` и новый `material-editorial-v2`.
- [Кадры из MP4](mp4-proof.png) — board и outro из экспортированного файла.

## MP4

- [material-editorial-v2-qa.mp4](material-editorial-v2-qa.mp4) — 1080 × 1920, 14 с, H.264, 4 материала, видео-board. Сохранён через `browserRenderProvider`, не запись Player.

## Отдельные кадры

`raw/`:

- `board-vertical|square|landscape.jpg` — cover;
- `board-landscape-contain.jpg` — contain без автоматического кропа;
- `board-video.jpg` — видео на board;
- `outro-1.jpg`, `outro-2.jpg`, `outro-4.jpg`, `outro-6.jpg` — адаптивные количества;
- `outro-10-short.jpg` — две колонки;
- `outro-10-long-card1.jpg`, `outro-10-long-card2.jpg` — split, сквозная нумерация и индикатор;
- `outro-video-board.jpg` — статичный кадр видео-board в финале;
- `v1-board.jpg`, `v1-outro-4.jpg` — регрессия старого шаблона;
- `mp4-final-board.jpg`, `mp4-final-outro.jpg` — кадры, извлечённые из MP4.

Исходники `final-4.mp4` в рабочей папке отсутствуют; использованы доступные тестовые фото и видео, текст тестовый.
