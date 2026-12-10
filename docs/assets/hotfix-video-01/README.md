# HOTFIX-VIDEO-01 — MP4 export diagnostics

Снимки сделаны на временном harness (`/preview/video-export`), который вызывал реальный `browserRenderProvider` и `renderMediaOnWeb` с одним изображением и синтетической WAV-дорожкой. После проверки маршрут удалён. Данные Supabase не использовались, Studio и шаблоны не менялись.

## Файлы

- `export-no-audio.png` — реальный MP4 без музыки: 164 455 байт.
- `export-with-audio.png` — реальный MP4 с музыкой: 221 841 байт.
- `forced-webcodecs-error.png` — контролируемое удаление `window.VideoEncoder`: диагностика с конкретной причиной и техническими деталями.

## Результаты

Проверено в Google Chrome 158 (headless) и Chromium 1208:

- secure context: да;
- `VideoEncoder`: доступен;
- `AudioEncoder`: доступен;
- H.264 high (`avc1.640028`): поддерживается; baseline (`avc1.42001E`) — нет;
- AAC (`mp4a.40.2`): поддерживается;
- экспорт без музыки: успешно, 164 455 байт;
- экспорт с музыкой: успешно, 221 841 байт;
- после удаления `AudioEncoder` экспорт с музыкой всё равно успешен: AAC-энкодер Remotion работает без WebCodecs AudioEncoder. Поэтому диагностика не блокирует AAC только из-за отсутствия `typeof AudioEncoder`.

Пользовательскую ошибку «Браузер не поддерживает MP4 с этими параметрами» воспроизвести не удалось: в Chromium/Chrome оба экспорта проходят. Новая диагностика покажет точную причину в его браузере: WebCodecs, H.264, AAC, WebGL, разрешение, FPS, bitrate, sample rate или аудиодорожки.
