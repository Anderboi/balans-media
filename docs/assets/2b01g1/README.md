# Task 2B.01g.1 — BPM Sync Precision

## Файлы

- [sync-offset-settings.png](sync-offset-settings.png) — настройки «Музыка и ритм»: BPM 127,5, первая доля 0,50 с, `syncOffsetMs = −100`, кнопки −10/+10/Сбросить, фактические секунды и итог 19,22 с / 577 кадров.
- [animation-compare.png](animation-compare.png) — Board → Material 01: прежняя 12-кадровая анимация против прямой склейки.
- [outro-compare.png](outro-compare.png) — Material 04 → Outro: прежний opacity-фейд против прямой склейки.
- [offset-compare.png](offset-compare.png) — один и тот же музыкальный удар при `syncOffsetMs` −100, 0, +100.
- [audio-onsets.json](audio-onsets.json) — измеренные в MP4 моменты кликов.
- [alignment.json](alignment.json) — визуальные cut-кадры, аудио-onsets и расхождения.
- [two-cards-plan.json](two-cards-plan.json) — 10 материалов, две карточки, offset −100.
- [report.json](report.json) — сводка MP4, ритм-планов и измерений.

## MP4

| Файл | Длительность | Размер | Содержание |
| --- | --- | --- | --- |
| existing-128.mp4 | 13,65 с | 2,12 МБ | прежняя анимация, клик 128 BPM |
| direct-128.mp4 | 13,65 с | 2,00 МБ | прямая склейка, клик 128 BPM |
| offset-minus-128.mp4 | 13,55 с | 2,00 МБ | offset −100 мс |
| offset-plus-128.mp4 | 13,74 с | 2,01 МБ | offset +100 мс |
| fractional-1275.mp4 | 13,67 с | 2,00 МБ | дробный BPM 127,5 |
| bpm-90.mp4 | 16,51 с | 2,24 МБ | 90 BPM |
| music-120.mp4 | 12,01 с | 1,88 МБ | обычная музыкальная петля 120 BPM |

Все MP4 — 1080 × 1920, H.264, AAC 48 кГц stereo.

## Аудио

Контрольные клики измерены в экспортированных MP4 после AAC-декодирования. Первый клик опаздывает примерно на 9,5 мс; все проверенные удары укладываются в один кадр 30 FPS (33,3 мс). Остаточный разброс — разрешение AAC-кадра 1024/48000 = 21,3 мс и фаза клика.

## Тестовые материалы

Карточки INTRO / BOARD / MATERIAL 01–04 и клик/музыкальные треки — синтетические QA-исходники; в шаблон и приложение они не входят.
