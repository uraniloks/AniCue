# Компоненты AniCue

[MIT](LICENSE) распространяется на собственный код AniCue. У сторонних компонентов, данных и изображений свои условия. Ниже указаны их источники и места, где хранятся уведомления.

## Расширение и списки фильтров

[uBlock Origin Lite для Edge, 2026.1210.1510](https://github.com/uBlockOrigin/uBOL-home/releases/tag/2026.1210.1510) от Raymond Hill и участников проекта находится в [vendor/uBOLite](vendor/uBOLite). Это распакованная оригинальная поставка с [лицензией GPL](vendor/uBOLite/LICENSE.txt), правилами и уведомлениями зависимостей. [Происхождение, контрольная сумма и исходники](licenses/uBOLite/ORIGIN.txt) · [Инструкция для сборки расширения](vendor/uBOLite/README.md).

AniCue упаковывает это расширение для отдельного профиля WebView2. Для встроенной фильтрации доменов `build.rs` также читает простые правила из EasyList и RU AdList. Состав и источники списков указаны в [описании наборов правил](vendor/uBOLite/rulesets/ruleset-details.json).

## Данные и изображения

- [Таблица идентификаторов](vendor/anime-ids/catalog.tsv) получена из [anime-offline-database, снимок 2026-27](https://github.com/manami-project/anime-offline-database/releases/tag/2026-27) от manami-project. База распространяется по ODbL 1.0, отдельные записи по DbCL 1.0. В [каталоге данных](vendor/anime-ids) находятся [тексты лицензий](vendor/anime-ids/LICENSE) и [скрипт преобразования](vendor/anime-ids/build.cjs).
- [Onest](https://github.com/simpals/onest) распространяется по [SIL Open Font License 1.1](web/Onest-LICENSE.txt).
- Сведения о персонажах и адреса портретов берутся из AniDB и архива AniMap. В [web/offline.js](web/offline.js) есть резервные имена файлов из XML для [«Токийского гуля»](https://animap.id/api/anidb/10401/raw/xml) и [«Мемуаров Ванитаса»](https://animap.id/api/anidb/16367/raw/xml). [Список ссылок для локального кеша](PORTRAITS.txt) относится к готовой версии 2.1.4. Сами портреты в репозиторий не входят. Права на изображения, видео и субтитры принадлежат их правообладателям.

## Сборка для Windows

- [Зависимости Rust](licenses/DEPENDENCIES.txt) зафиксированы в [Cargo.lock](Cargo.lock). Уведомления библиотек и компилятора находятся в [licenses](licenses).
- Для WebView2 используются [webview2-rs](licenses/webview2-rs.txt), [windows-rs](licenses/windows-rs.txt) и загрузчик Microsoft из пакета `webview2-com-sys`. См. [лицензию](licenses/WebView2-LICENSE.txt) и [уведомления](licenses/WebView2-NOTICE.txt). Сам WebView2 Runtime устанавливается отдельно на условиях Microsoft.
- Условия инструментов и библиотек MinGW-w64 приведены в [MinGW-w64.txt](licenses/MinGW-w64.txt), [GPL-3.0.txt](licenses/GPL-3.0.txt) и [GCC-exception-3.1.txt](licenses/GCC-exception-3.1.txt).

В сборках, подготовленных через `build.ps1`, копии расширения, наборов правил и таблицы со скриптом находятся в `licenses/components.zip`. Код приложения и документы доступны в [репозитории AniCue](https://github.com/uraniloks/AniCue).
