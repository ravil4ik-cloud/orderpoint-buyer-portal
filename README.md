# ORDERPOINT

Статический кабинет покупателя по учебной заявке №853933. Покупатель видит ход подбора, предложения поставщика, сроки, текущую стоимость, статус оплаты счёта и реквизиты. Исходный счёт скачивается в PDF.

По умолчанию видны 10 позиций. Девять подобраны на 131 786 ₽, ещё одна ожидает подбора. Поиск работает по названиям и артикулам. Фильтр изменяет видимые строки, сохраняя общую стоимость заявки. Мобильная версия показывает позиции карточками.

## Запуск

Нужны Node.js 22 или новее и Python 3. Для основного приложения установка npm-пакетов не требуется.

```sh
npm start
```

Откройте http://localhost:3000/. HTTP нужен для загрузки ES Modules и JSON. Статический сервер раздаёт файлы каталога проекта.

### Windows 10/11 (PowerShell)

1. Установите Node.js 22+ (включает npm). Для запуска через Python установите Python 3 и команду `py` или `python` в PATH. Для `audit.py` также установите Poppler и добавьте `pdftotext.exe` в PATH. Приложение не требует npm-пакетов при обычном запуске.
2. Откройте PowerShell в корне проекта (там, где `index.html`). Проверьте версии: `node --version`, `npm.cmd --version`, `py -3 --version`, `pdftotext -v` (последние две команды нужны для Python и PDF-аудита). Если доступна только команда `python`, используйте её вместо `py -3`.
3. Запустите локальный сервер, не открывая порт для внешней сети:

```powershell
py -3 -X utf8 -m http.server 3000 --bind 127.0.0.1
```

Откройте http://127.0.0.1:3000/ в браузере. Остановить сервер можно Ctrl+C. `npm start` в исходных скриптах использует имя `python3`, которое на Windows может отсутствовать.

#### Альтернативный запуск только с Node.js (без Python, без установки пакетов)

В той же папке выполните этот блок PowerShell; он раздаёт только файлы, необходимые приложению, на loopback-адресе. Откройте http://127.0.0.1:3000/ (Ctrl+C для остановки).

```powershell
@'
const http = require("node:http");
const fs = require("node:fs/promises");
const files = {
  "/": "text/html; charset=utf-8",
  "/index.html": "text/html; charset=utf-8",
  "/favicon.svg": "image/svg+xml",
  "/src/style.css": "text/css; charset=utf-8",
  "/src/main.js": "text/javascript; charset=utf-8",
  "/src/order.js": "text/javascript; charset=utf-8",
  "/originals/order.json": "application/json",
  "/originals/invoice-demo.pdf": "application/pdf"
};
http.createServer(async (req, res) => {
  const url = req.url.split("?")[0];
  if (!Object.hasOwn(files, url)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const file = url === "/" ? "index.html" : url.slice(1);
    res.writeHead(200, { "Content-Type": files[url] })
       .end(await fs.readFile(file));
  } catch {
    res.writeHead(500).end();
  }
}).listen(3000, "127.0.0.1", () => console.log("http://127.0.0.1:3000/"));
'@ | node --input-type=commonjs
```

#### Тесты на Windows

```powershell
npm.cmd test
py -3 -X utf8 tests/audit.py
npm.cmd install --no-save --package-lock=false playwright@1.62.1
npx.cmd playwright install chromium
npm.cmd run test:browser
```

Если Python установлен под именем `python`, используйте `python -X utf8 tests/audit.py`. При наличии локального Chrome можно вместо установки Chromium указать `$env:ORDERPOINT_CHROMIUM = 'C:\Program Files\Google\Chrome\Application\chrome.exe'` перед браузерным тестом. PDF-аудиту нужен Poppler вне зависимости от способа запуска приложения.

## Проверки

```sh
npm test
npm run audit
npm run test:browser
```

Аудит источников использует `pdftotext` из Poppler. Для браузерных тестов нужны Playwright и Chromium. При отсутствии установите их локально:

```sh
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
```

При наличии системного Chromium тест использует `/usr/bin/chromium`. Через `ORDERPOINT_CHROMIUM` можно указать другой путь к исполняемому файлу. Чтобы сохранить снимки, запустите `ORDERPOINT_SCREENSHOTS=1 npm run test:browser`.

## Стек и данные

HTML, CSS и JavaScript ES Modules подходят для одного экрана со статическими данными. Приложение загружается без сборки и внешних API. Node.js запускает модульные тесты, Python сверяет оригиналы и служит локальным HTTP-сервером, Playwright проверяет интерфейс в Chromium.

| Путь | Назначение |
| --- | --- |
| `index.html`, `src/style.css` | Страница, таблица и мобильные карточки |
| `src/main.js` | Состояние интерфейса, вывод, скачивание, копирование |
| `src/order.js` | Загрузка, валидация, сценарии, расчёт и фильтрация |
| `originals/` | Исходные brief.md, order.json, positions.csv и PDF |
| `tests/` | Аудит материалов, тесты Node и браузерные проверки |
| `docs/` | Архитектура, матрица, результаты, руководство и тексты для сдачи |
| `screenshots/` | Снимки Chromium на 1440 и 390 px |

## Обработка, оплата и счёт

Шкала отражает движение от получения заявки через подбор и готовое предложение до подготовки и отгрузки. Счёт может быть выставлен за уже подобранные позиции во время подбора. В сводке отдельно указан прогресс подбора товаров.

Переключатель «Демонстрационный сценарий» показывает исходную заявку, её раннее состояние без предложений или оплату исходного счёта. В сценарии оплаты остаётся одна ожидающая позиция и тот же этап подбора. После перезагрузки открывается исходная заявка. Дальнейшие этапы видны на шкале.

Стоимость позиции равна цене в копейках, умноженной на количество. Прототип проверяет суммы из JSON и вычисляет итог по подобранным строкам. Для ожидающих позиций цена отсутствует. Рубли и копейки форматируются для вывода.

Скачивание использует оригинальный PDF из `originals/`. Прототип не изменяет вложенный абсолютный путь в JSON и вычисляет URL от ES-модуля. При ответе с ошибкой или без сигнатуры PDF интерфейс предлагает повторить скачивание.

## Публикация на GitHub Pages

Публикация из этой рабочей среды пока не выполнена. Для публикации создайте пустой репозиторий `orderpoint-buyer-portal` с доступом проверяющему. Для публичного репозитория подготовьте отдельный checkout с материалами, предназначенными для сдачи. Из этого проекта перенесите `index.html`, `favicon.svg`, `src/`, `originals/`, `tests/`, `package.json`, `README.md`, `.gitignore`, `.gitattributes`, `.nojekyll`, `docs/ARCHITECTURE.md`, `docs/REQUIREMENTS_MATRIX.md` и `docs/TEST_REPORT.md`. Файлы внутренней передачи и анкету кандидата храните отдельно.

1. В корне нового checkout выполните `git init -b main`, `git add .` и `git commit -m "Publish ORDERPOINT prototype"`.
2. Выполните `git remote add origin https://github.com/<account>/orderpoint-buyer-portal.git` с фактическим именем аккаунта, затем `git push -u origin main`.
3. В Settings → Pages выберите Deploy from a branch, ветку `main`, каталог `/ (root)`, затем Save.
4. После успешного деплоя откройте ссылку из Settings → Pages в приватном окне. Проверьте заявку, переключатель сценариев и скачивание PDF. Сравните документ с `tests/originals.sha256`.
5. Впишите проверенные адреса приложения и репозитория в `docs/SUBMISSION.md` перед сдачей.

## Ограничения

Данные статические и учебные. Оплата демонстрационная. Для реальных заявок нужны серверный API, доступ по ролям и защищённая выдача счетов. Возможный серверный контур описан в [ARCHITECTURE.md](docs/ARCHITECTURE.md).

При подготовке кода, тестов и документации использован OpenAI Codex. Фактически выполненные проверки перечислены в [TEST_REPORT.md](docs/TEST_REPORT.md).
