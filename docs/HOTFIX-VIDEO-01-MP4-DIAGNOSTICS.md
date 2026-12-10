# HOTFIX-VIDEO-01 — MP4 Export Diagnostics

## 1. Проблема

`src/video/browser-renderer.ts` вызывал `canRenderMediaOnWeb` и при `canRender: false` выбрасывал общее сообщение:

> Браузер не поддерживает MP4 с этими параметрами. Нужна поддержка H.264 и AAC в WebCodecs.

Причина не сообщалась. Кроме того, `hasAudio` проверял `plan.scenes[].volume` без учёта того, что большинство шаблонов монтируют `<Video muted>`, а `Interior Showcase` использует ещё и звук второго видео.

## 2. Что изменено

- Добавлен `src/video/export-diagnostics.ts`:
  - `planHasAudio` и `planVideoAudioCount` — шаблонно-зависимое определение звука;
  - `diagnoseExport` — структурированные проверки и технический отчёт;
  - `ExportDiagnosticError` — ошибка с `diagnostics.technical`.
- `src/video/browser-renderer.ts`:
  - одинаковые `container`, `videoCodec`, `audioCodec`, `muted`, `width`, `height`, `videoBitrate`, `audioBitrate` передаются в предварительную проверку и в `renderMediaOnWeb`;
  - `sampleRate` 48 000 передаётся в рендер (для остальных шаблонов это прежнее значение по умолчанию);
  - `canRenderMediaOnWeb` и `renderMediaOnWeb`/`getBlob` оборачиваются в диагностику;
  - `ExportDiagnosticError` не меняет монтаж, настройки, проект или черновик.
- `src/components/studio/video-montage.tsx`:
  - ошибка диагностики показывает конкретную причину и блок «Технические детали экспорта»;
  - технические детали можно выделить и скопировать, есть кнопка «Копировать детали»;
  - к сообщению добавлено «Монтаж и настройки не изменены».
- `tests/video-export-diagnostics.test.ts` — 10 тестов диагностики и `hasAudio` для всех шаблонов.

Шаблоны, композиции, тайминги, музыка, качество видео, Studio design, Supabase и RLS не изменялись. Новые зависимости не устанавливались.

## 3. Проверки

`diagnoseExport` отдельно проверяет:

1. secure context;
2. WebCodecs `VideoEncoder`;
3. H.264 (по `canRenderMediaOnWeb`);
4. AAC (по `canRenderMediaOnWeb`, только если в проекте есть звук);
5. разрешение и чётность сторон;
6. FPS;
7. video/audio bitrate;
8. sample rate;
9. наличие аудиодорожек и видео-звука;
10. WebGL;
11. контейнер MP4;
12. output target;
13. прозрачность;
14. ошибку фактического рендера.

Для роликов без звука:

- `planHasAudio` возвращает false, если нет `plan.audio` и нет видео-звука;
- `muted: true` передаётся и в precheck, и в render;
- AAC-проверка получает статус «skipped»: «Аудиодорожек нет — AAC не требуется»;
- отсутствие AAC не может заблокировать такой экспорт.

Важно: AAC не блокируется только из-за отсутствия `typeof AudioEncoder`. `canRenderMediaOnWeb` использует AAC-энкодер Remotion/mediabunny, который может работать без WebCodecs AudioEncoder. Проверка AAC опирается на `canRenderMediaOnWeb`, а `AudioEncoder` остаётся только в технических деталях.

### hasAudio по шаблонам

| Шаблон | Видео-звук | Источник звука |
| --- | --- | --- |
| Material Editorial V1 | да, `scene.volume > 0` | музыка/озвучка + видео |
| Material Editorial V2 | нет (видео всегда muted) | музыка/озвучка |
| Interior Showcase | да, primary и secondary video volume | музыка + видео |
| Materials Composition V1/V2 | нет | музыка/эффекты |
| Clay Story | нет | озвучка/музыка |
| Universal Scene | нет | audio плана |
| Scene project | нет | audio плана |

## 4. Браузерные проверки

Временный harness вызывал реальный `browserRenderProvider` с одним изображением и WAV-дорожкой. После проверки harness удалён; снимки — в [docs/assets/hotfix-video-01](assets/hotfix-video-01).

Google Chrome 158 и Chromium 1208, secure context:

- `VideoEncoder` доступен, `AudioEncoder` доступен;
- H.264 high поддерживается, baseline — нет;
- AAC поддерживается;
- экспорт **без музыки**: успешно, 164 455 байт;
- экспорт **с музыкой**: успешно, 221 841 байт;
- после удаления `window.AudioEncoder` экспорт с музыкой всё равно успешен — AAC-энкодер Remotion не зависит от WebCodecs AudioEncoder;
- при контролируемом удалении `window.VideoEncoder` получено: «MP4 не создан. WebCodecs VideoEncoder недоступен в этом браузере. Нужен Chrome или Edge с поддержкой WebCodecs» + копируемые технические детали.

Пользовательскую ошибку с общим сообщением воспроизвести не удалось: в проверенных Chromium/Chrome оба экспорта проходят. Точная причина в окружении пользователя будет названа новой диагностикой. Если ошибка возникла из-за отсутствия H.264/AAC/WebCodecs, сообщение укажет конкретный пункт.

## 5. Резервный локальный экспорт (предложение, без реализации)

Браузерный экспорт зависит от WebCodecs и кодеков конкретного браузера. Резервный путь должен быть отдельным локальным/серверным рендерером, а не подменой MP4 на WebM.

Предлагаемая архитектура:

- **Отдельный renderer-процесс** (Node/Electron/Tauri companion) с `@remotion/renderer` и FFmpeg. Не запускать `@remotion/renderer` внутри Next.js client/server action: ему нужен Node, headless Chrome и файловая система.
- **DTO задания**: `project` (VideoProject/EditPlan), версия шаблона, `assetManifest` с локальными путями или байтами, параметры экспорта (1080×1920, 30/60 FPS, H.264, AAC, bitrate, sampleRate).
- **Разрешение ассетов**: текущие `File`/Blob URL не подходят для Node. Нужно либо передать локальные пути из рабочей папки, либо загрузить байты во временную папку задания. Пути валидировать, не принимать произвольные абсолютные пути.
- **Рендер**: `bundle()`/`selectComposition()`/`renderMedia()` с `codec: "h264"`, `audioCodec: "aac"`, `imageFormat`, `inputProps`; FFmpeg используется Remotion для мультиплексирования. При необходимости — отдельный FFmpeg-проход для аудио/видео.
- **Прогресс и отмена**: IPC/SSE, отдельный job id, отмена процесса, очистка временных файлов.
- **UI**: после ошибки браузерной совместимости показывать «Экспортировать локально», только если companion доступен. Пользователь явно выбирает этот путь; автоматически не менять контейнер/кодек и не отключать звук.
- **Сохранение монтажа**: job получает снимок проекта; ошибка рендера не трогает локальный черновик и серверную версию. Результат скачивается/сохраняется в рабочую папку.
- **Безопасность/лицензии**: companion работает локально, не получает Supabase-секреты; проверить лицензию Remotion для организаций; ограничить пути и размеры файлов.

Ограничения предложения: `@remotion/renderer` и FFmpeg не установлены; реализация требует отдельного этапа, зависимостей и проверки на Windows/macOS.

## 6. Проверки проекта

- `npm run typecheck` — успешно.
- `npm run lint` — без ошибок и предупреждений.
- `npm test` — 298 тестов, все прошли.
- `npm run build` — успешно.

Реальный MP4 с музыкой и без музыки проверен в Chromium/Chrome через временный harness. SQL/Supabase не затрагивались.

## 7. Непроверенные сценарии

- Браузер пользователя, в котором исходная ошибка воспроизводится (Firefox/Safari/корпоративные политики).
- Реальный экспорт существующих пользовательских проектов со всеми шаблонами (юнит-тесты покрывают `hasAudio`, harness — один Clay Story).
- Копирование технических деталей через clipboard в не-secure context.
- Локальный `@remotion/renderer` + FFmpeg: только архитектура, реализации нет.
- Автоматический переход на WebM или отключение звука: намеренно не реализованы.

## 8. Коммит

`fix(video): diagnose MP4 encoder compatibility`. Hash указывается в финальном отчёте. Push не выполнялся.
