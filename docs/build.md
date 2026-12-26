# Сборка AniCue для Windows x64

## Инструменты

- Windows 10 или 11 x64, Git и PowerShell. Команды проверены в PowerShell 7.
- [Rust через rustup](https://rustup.rs/) и цель `x86_64-pc-windows-gnu`.
- MinGW-w64 с `gcc.exe` и `windres.exe` в `PATH`. Подойдёт [w64devkit](https://github.com/skeeto/w64devkit/releases). После распаковки добавь каталог `bin` в путь текущего терминала.
- Для запуска нужен [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).

Выполни команды из корня репозитория

```powershell
rustup target add x86_64-pc-windows-gnu
Get-Command cargo, gcc, windres
.\build.ps1
```

Скрипт собирает приложение с `Cargo.lock`, кладёт рядом с программой x64-версию `WebView2Loader.dll` из соответствующего пакета `webview2-com-sys` и создаёт переносной ZIP в `dist`. Запустить сборку можно прямо из каталога Cargo

```powershell
.\target\x86_64-pc-windows-gnu\release\anicue.exe
```

Если задана переменная `CARGO_TARGET_DIR`, смотри путь в выводе `build.ps1`. Для первого получения библиотек Cargo потребуется интернет. После загрузки зависимостей доступна сборка `.\build.ps1 -Offline`.

**Данные приложения.** При обычном запуске все сборки 2.x используют `%LOCALAPPDATA%\AniCue2`. Если нужно проверить изменения на отдельных данных, закрой запущенную тестовую копию и укажи для нового процесса отдельную папку. В PowerShell 7.4 и новее это можно сделать так

```powershell
$profileDir = New-Item -ItemType Directory -Force -Path .\target\test-profile
Start-Process -FilePath .\target\x86_64-pc-windows-gnu\release\anicue.exe -Environment @{LOCALAPPDATA=$profileDir.FullName}
```

## Установщик

Для сборки установщика понадобятся [Inno Setup 6](https://jrsoftware.org/isinfo.php) с русской локализацией и подписанный Microsoft файл **Evergreen Bootstrapper** со [страницы WebView2](https://developer.microsoft.com/microsoft-edge/webview2/). Укажи пути к обоим файлам

```powershell
.\build.ps1 -Bootstrapper .\MicrosoftEdgeWebview2Setup.exe -IsccPath 'C:\Program Files (x86)\Inno Setup 6\ISCC.exe'
```

Получится `dist\AniCue-Setup.exe`. Скрипт проверяет подпись загрузчика WebView2 и использует отдельную папку для упаковки. Установка и публикация остаются отдельными действиями.

## Состав исходников

| Путь | Что здесь находится |
| --- | --- |
| [src/desktop.rs](../src/desktop.rs) | Окно Win32 и связь интерфейса с WebView2 |
| [src/data.rs](../src/data.rs), [src/net.rs](../src/net.rs) | Проекты, поиск по названиям и сетевые запросы |
| [src/updates.rs](../src/updates.rs) | Проверка релизов, скачивание, проверка SHA-256 и запуск установщика |
| [web/app.js](../web/app.js), [web/cast.js](../web/cast.js) | Состояние редактора, эпизоды, выбор ролей и фильтры |
| [web/reader.js](../web/reader.js) | Чтение страниц AnimeJoy, YummyAnime и AniDB |
| [web/portraits.js](../web/portraits.js), [web/png.js](../web/png.js) | Портреты, предпросмотр и картинка для чата |
| [build.rs](../build.rs), [vendor](../vendor) | Ресурсы Windows, расширение и таблица идентификаторов |

Интерфейс встраивается в EXE. После правок в `web` собери приложение заново. Исходники расширения и таблицы включены в репозиторий. Условия их распространения перечислены в [THIRD_PARTY.md](../THIRD_PARTY.md).

В релизы 2.1.4–2.1.6 входит дополнительный кеш из 12 портретов. В чистой сборке те же персонажи получают изображения через CDN и локальный кеш при первом обращении. Для автономной сборки с уже имеющимся полным набором помести файлы из [списка](../PORTRAITS.txt) в `web/portraits` перед сборкой. Эта папка исключена из Git. В тестах вместо рисунков используются сгенерированные цветовые образцы.

## Проверки

```powershell
cargo test --locked --target x86_64-pc-windows-gnu
node .\tests\subs.cjs
```

Для тестов интерфейса нужны Python 3.11 или новее и Playwright с Chromium. Тесты копирования PNG используют системный буфер обмена. Запускай их по очереди

```powershell
python -m venv .venv
$python = '.\.venv\Scripts\python.exe'
& $python -m pip install -r tests/requirements.txt
& $python -m playwright install chromium
foreach ($test in 'features','layout','updates','share_audio','ui','portraits','ghoul','shield','seasons') {
    & $python -B ".\tests\$test.py"
    if ($LASTEXITCODE) { throw "Test failed: $test" }
}
```

Для установленного отдельно Chromium можно задать `CHROMIUM`. Для проверки расширения в полном Chromium есть `tests/ubol.py` и переменная `CHROMIUM_FULL`. Тест `tests/window.py` запускает собранный EXE с отдельным профилем и проверяет изменение размеров встроенного окна.

```powershell
& $python -B .\tests\window.py
```

Дополнительные сетевые проверки обращаются к внешним сайтам. Тест `ghoul_live.py` запускает собранный EXE с пустым кешем и тестовым кастом из 14 ролей в отдельном профиле. Проверка канала обновлений скачивает установщик во временную папку без запуска.

```powershell
& $python -B .\tests\vanitas.py
& $python -B .\tests\ghoul_live.py
cargo test --locked --target x86_64-pc-windows-gnu -- --ignored --skip webview_window_audio --nocapture
```

## Звук окна

При старте AniCue проверяет наличие файла `%LOCALAPPDATA%\AniCue2\share-audio.enabled`. Когда режим включён, для своего окружения WebView2 приложение задаёт `--disable-features=AudioServiceOutOfProcess`. Это экспериментальная настройка. [Microsoft не гарантирует поддержку флагов](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/webview-features-flags) и не рекомендует полагаться на них в релизах. По умолчанию флаг отсутствует. Изоляция [аудиослужбы Chromium](https://chromium.googlesource.com/chromium/src/+/HEAD/services/audio/SECURITY.md) при включении режима меняется.

Проверка использует [WASAPI Application Loopback](https://learn.microsoft.com/en-us/samples/microsoft/windows-classic-samples/applicationloopbackaudio-sample/) для текущего процесса и его дочерних процессов. Тест запускает отдельный WebView2, воспроизводит тихий сигнал две секунды и проверяет число кадров со звуком. Нужны собранное приложение, Windows с поддержкой этого API и устройство вывода. Запускай в отдельном терминале PowerShell.

```powershell
$env:PATH = "$PWD\target\x86_64-pc-windows-gnu\release;$env:PATH"
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--autoplay-policy=no-user-gesture-required'
cargo test --locked --target x86_64-pc-windows-gnu webview_window_audio -- --ignored --nocapture
```

Переменная `ANICUE_AUDIO_BASELINE=1` выбирает обычный режим для сравнения. С `ANICUE_AUDIO_LATE=1` проверка начинается после старта воспроизведения. После проверки закрой тестовый терминал.

## Собственная сборка и обновления

В [release-repo.txt](../release-repo.txt) задан канал `uraniloks/AniCue`. При распространении форка замени его на свой `owner/repository` до сборки. Иначе приложение предложит обновление из основного проекта. Для независимой установки также задай свой AppId в `setup.iss`, имя каталога данных и класс окна в `src/desktop.rs`.

Проверка обновлений использует стабильные релизы с именами тегов вида `v2.1.4` и установщиком `AniCue-Setup.exe`. При подготовке версии синхронизируй `Cargo.toml`, `Cargo.lock`, `app.rc`, `setup.iss` и версию в `src/net.rs`. Текст окна «Что нового» находится в `releaseNotes` в `web/app.js`.
