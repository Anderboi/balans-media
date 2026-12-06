# Task 2B.01b — интерфейс

Скриншоты сняты в локальном QA-рендере `VideoMontage` (headless Chrome, 1600 px). Рабочая папка в QA подключена через OPFS-мок File System Access API; сервер Supabase в локальном режиме недоступен, поэтому на третьем снимке показан локальный черновик, а не успешный серверный autosave.

- [01-folder-disconnected.png](01-folder-disconnected.png) — папка не подключена, действие «Подключить папку».
- [02-folder-connected.png](02-folder-connected.png) — папка подключена без перезагрузки, действие «Изменить папку».
- [03-local-save-status.png](03-local-save-status.png) — после изменения параметра черновик сохранён локально.
- [04-local-draft-banner.png](04-local-draft-banner.png) — выбор между локальным черновиком и серверной версией.

Скриншоты подтверждают интерфейсные состояния; серверный autosave и конфликт revision проверяются в приложении с авторизованной рабочей областью.
