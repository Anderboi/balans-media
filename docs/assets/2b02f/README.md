# Task 2B.02f — Motion Intensity & Pacing, артефакты

Кадры сняты с реального Remotion Player; MP4 экспортированы через `browserRenderProvider` из того же `EditPlan`.

## Файлы

| Файл | Что показывает |
| --- | --- |
| [motion-intensity-sheet.png](motion-intensity-sheet.png) | Zoom In / Zoom Out / Pan X / Pan Y, Soft / Medium / Strong |
| [geometry-sheet.png](geometry-sheet.png) | Static, вертикальное/горизонтальное/квадратное фото, focus 0/100, contain, Perspective |
| [settings-motion.png](settings-motion.png) | Тип движения и интенсивность в настройках кадра |
| [settings-presets.png](settings-presets.png) | Portfolio / Editorial / Social и ожидаемая длительность |
| [preset-timing.md](preset-timing.md) | Фактические длительности и склейки по пресетам и BPM |
| [preset-cuts.csv](preset-cuts.csv) | Покадровые/миллисекундные границы каждой сцены для 80/100/128/160 BPM |
| [portfolio.mp4](portfolio.mp4) | Portfolio, один набор исходников, 10,0 с |
| [editorial.mp4](editorial.mp4) | Editorial, тот же набор, 6,5 с |
| [social.mp4](social.mp4) | Social, тот же набор, 5,1 с |

## Проверено

- Soft / Medium / Strong для Zoom In, Zoom Out, Pan X и Pan Y.
- Старые проекты без `motionIntensity` сохраняют кубический zoom, линейный pan, `scale 1.12` и смещение 3,5%.
- При cover Pan получает компенсирующий масштаб; пустых областей нет. Contain остаётся contain с полями.
- Горизонтальные, вертикальные и квадратные фото; focus 0 и 100; Static; Perspective с двумя изображениями.
- Пресеты меняют только длительности и удары; порядок, исходники, движение, фокус, масштаб, обложка и брендинг сохраняются.
- Editorial Cover сохраняет минимум 2 с даже в Social; Pure может быть 1,5 с.
- BPM 80 / 100 / 128 / 160: границы сцен совпадают с суммой durationFrames, накопленной ошибки нет.
- Три MP4: 1080 × 1920, 30 FPS, H.264, одинаковый набор исходников.

## Ограничения

- Сравнительные кадры — конечные точки движения; сравнение скорости требует просмотра MP4/Player.
- Contain намеренно показывает поля; это не ошибка рендера.
- QA без Supabase-сессии; серверное сохранение не затрагивалось.
