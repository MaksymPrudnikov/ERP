# Glass Farm for Gmail — расширение Chrome

Панель справа в Gmail: заказ Glass Farm рядом с открытым письмом — статус, сколько готово, где стекло; кнопки
Create order, Create quote, Link to order, Open in ERP; под карточкой — конверт (текст по шаблону ERP в ответ) и
скрепка (PDF бланка к ответу). Задание — `docs/ЗАДАЧА_ПОЧТА_ЗАКАЗЫ.md` (раздел «Логика
панели»), руководство для людей — `docs/manual/gmail.ru.md` / `.en.md` (там же установка).

## Файлы

| Файл | Где работает | Что делает |
|---|---|---|
| `manifest.json` | — | Manifest V3. Разрешения: `scripting` и адреса ERP; Gmail — только для панели |
| `gmail-style.js` | вкладка Gmail | Вид панели: цвета Glass Farm (`src/styles/tokens.css`), Shadow DOM |
| `gmail.js` | вкладка Gmail | Читает открытую ветку, ищет номера заказов в тексте, рисует панель. Разметка Gmail — объект `SEL` в начале |
| `gmail-attach.js` | вкладка Gmail, мир страницы | Скрепка: вместо окна выбора файла кладёт PDF в input type=file кнопки Attach files (`world: MAIN`) |
| `background.js` | фон | Находит вкладку ERP, пересылает запрос и ответ, выводит ERP вперёд |
| `erp.js` | вкладка ERP | Передаёт запрос странице ERP (`window.postMessage`) и ответ обратно |

Ответы даёт сама страница ERP — модуль `src/erp/mail-bridge.js`. Расширение без открытой вкладки Glass Farm ничего
не знает и показывает «Glass Farm is not open in this browser.»

## Сторона ERP

Перенесено из хендоффа (раздел Sales, «Как устроено») 01.12.2026 без изменений по смыслу: здесь — всё о письмах и
панели по шагам, в хендоффе — ссылка.

- Письма: `erp/sales/order-emails.js` — `order.emails[]` (поля нет, пока писем нет), запись `{threadId, messageId,
  account, from, fromName, subject, at, by, addedAt}`; `orderEmailAdd` / `orderEmailRemove` — команда с областью
  одного заказа, открытый черновик получает то же; ссылка `orderEmailUrl` (ящик `authuser` + `#all/<ветка>`),
  запасная `orderEmailFindUrl` (поиск по отправителю и теме); адрес из строки браузера — `orderEmailFromLink`.
  Экран — `salesMailRow` / `salesMailStrip` (`views/sales.js`), в списке — `salesListMailCell` (`views/sales-list-ui.js`): у закрытого заказа шапка `inert`, письма — полосой
  над ней. Журнал заказа: «Email linked», «Email removed» (`orderEmailLogNotes`).
- Шаблоны ответов: `erp/sales/mail-templates.js` — `DB.emailTemplate` (свои и правленые; четыре встроенных
  `MAIL_TPL_BUILTIN`, удалённый встроенный — строка `{id, deleted:true}`), поля `MAIL_TPL_FIELDS` по группам,
  `mailTplRender(text, order, {from})`: неизвестное поле остаётся в тексте, нет данных — пусто, денег в полях нет;
  back order — только строки с остатком (`salesLineProgress`, те же четыре кучки по строкам), состав — именами стекла,
  как на бланках клиента; подпись `{my name}` — вошедший. Экран — `views/md-mail-templates.js` (Master Data → Company &
  print → Email templates, правит галочка Master Data).
- Прогресс: `erp/sales/order-progress.js` — `salesOrderProgress(o)` → статус, Hold, срок, `units {total, shipped, ready,
  inProduction, notStarted, done}` (четыре кучки в сумме всегда `total`, `done = shipped + ready`), товары склада
  отдельно (`extras`), станции — клетки `prodBoard` и только пока стекло в цеху. Отгружено и готово — из
  `shippingSummary`; «не начато» — юниты, у которых ни одно режущееся стекло не в батче и не порезано сканом
  (`salesProgressNotStarted`): юнит с одним стеклом в батче уже в производстве. У квоты — статус, срок цен, число юнитов. Показывает расчёт панель Gmail; своего
  экрана в ERP у него нет.
- Адрес `…#order=<номер>` (`salesOrderHashOpen`): открывает заказ или квоту по номеру (архивный — `archiveOpen`),
  адрес сразу снимается; вход включён, а человека нет — ждёт входа (`signinAs`); нет Sales — ничего; номера нет —
  «Order … was not found.» и список Sales.
- Мост панели Gmail: `erp/mail-bridge.js` слушает сообщения `window` `{gf:'mail', id, req}` только от своего окна и
  адреса, отвечает `{gf:'mail-reply', id, res}`. Шаг 0 — `mailBridgeGate` (`signin` / `access`). Чтение (`readScopeNow`):
  `lookup {from, threadId, messageId}` — клиент по точному адресу (у двух клиентов не выбирает), привязанное к ветке
  (`linked`, `closed`, `archived`; заказ из открытого письма первым) либо до трёх открытых заказов клиента, счётчик и
  `known` — номера и PO для поиска в тексте на стороне панели; `orders {ids}`; `search {q}`. Команды: `openOrder`,
  `openCustomer` (Sales с фильтром по клиенту), `newOrder` (черновик с клиентом и письмом), `linkEmail`. Текст письма
  мост не получает, сам ничего не привязывает, денег в ответах нет. Ответ: `templates`, `reply` (текст шаблона на заказе), `documents`, `document`
  (имя и число частей, сами части — `part`, по 4 МБ base64; PDF бланка: Work order, Order confirmation, Proforma, Invoice — после последнего юнита, отправленные PS;
  у квоты — Quote; настройки бланков из Master Data; **Drawings** — чертежи всех строк заказа одним PDF:
  `erp/documents/drawings-pdf.js` (базовый вид Forms → Drawing: Metric detail на время сборки выключен) рисует каждый лист (`salesLineDrawing`, листы стёкол ступенчатого юнита, без Recut)
  браузером в картинку 850 × 1100 с полем 34 px, как в окне Drawings, стили — правила страницы, что касаются листа;
  альбомный лист — страница `/Rotate 90`; ответ моста — Promise, `erp.js` ждёт его до 2 мин; больше 40 МБ мост не
  отдаёт), `mailLog` («Reply text», «Document attached»), `threadLog` —
  письма привязанной переписки в журнал каждого её заказа: «Customer email» / «Reply sent» (`mailIsOurs`: письмо с
  ящика, открытого в Gmail, или с адреса нашего домена, которого нет у клиента), только время, кто и тема, одна запись на письмо (id события `OEM-<заказ>-<письмо>`); `lookup`
  у привязанного заказа несёт `talk` — последнее письмо клиента и наш ответ. «Открытый» — `mailIsOpen` (выданный — 14 дней).
  Указатель архива несёт ветки заказа (`mail` в `archiveRowOf`). Правила — раздел «Логика панели» задания.
- Панель в Gmail — расширение Chrome `extension/gmail/` (не модуль ERP, в `build/manifest.json` его нет; устройство и
  правила — `extension/gmail/README.md`): `gmail.js` читает открытую ветку (разметка Gmail — объект `SEL`), ищет номера
  из `known` в тексте сам, рисует панель (`createElement`, закрытый Shadow DOM); `background.js` находит вкладку ERP;
  `erp.js` передаёт сообщения странице. Под карточкой — Open in ERP, конверт (текст в поле ответа:
  `execCommand('insertText')` там, где курсор; поля нет — нажимает Reply) и скрепка (PDF «перетаскивается» в ответ
  нажатием Attach files ответа — `gmail-attach.js` в мире страницы Gmail вместо окна выбора кладёт файл в его
  input type=file; нет кнопки или файл не появился за 8 с — событием drop; и так нет — панель пишет «Gmail did not
  take …», в Загрузки не сохраняет: владелец — «чтобы он ложился в письмо»; больше 25 МБ Gmail сам кладёт ссылкой на
  Drive); кнопки не забирают фокус у Gmail. Время писем для
  журнала — подсказка у даты (английский Gmail). Сети нет. Адреса ERP — `manifest.json` и `ERP_MATCH`, совпадают (тест);
  старого `maksymprudnikov.github.io` в них нет: он переводит на сайт ERP, а на нём же — другие сайты владельца;
  ERP файлом с диска — `file:///*GLASS_ERP*` и «Allow access to file URLs». Разметка настоящего Gmail проверяется
  на пилоте — тест идёт по образцу.

## Правила

- **Сети нет.** Ни `fetch`, ни внешних адресов: только сообщения между вкладками этого Chrome. Проверяет
  `test/gmail-extension.js`.
- **Текст письма из вкладки Gmail не выходит.** В ERP уходят адрес отправителя, номера ветки и письма; при создании и
  привязке — ещё тема и дата. Номера заказов клиента ERP отдаёт списком, ищет их в тексте `gmail.js` — точно, целым
  словом, PO от 4 знаков.
- **Ничего не угадывает и само не привязывает** — только по нажатию человека. Ответ не отправляет: текст и PDF
  кладёт в поле ответа, Send нажимает человек.
- **Журнал заказа.** Письма привязанной переписки — в журнал её заказов: номер письма, адрес, имя, время (подсказка у
  даты, английский Gmail) и тема; текста нет. Поле ответа и кнопка Reply — `SEL.compose`, `SEL.reply`.
- **Разметка — `createElement` и `textContent`.** Gmail требует Trusted Types; `innerHTML` запрещён тестом.
- **Shadow DOM закрыт** (`GF_SHADOW_MODE`): скрипты Gmail панель не читают. Тест открывает его в своей копии.
- Тексты интерфейса — на английском; комментарии — по-русски.

## Адреса ERP

Списком в двух местах — `manifest.json` (`host_permissions` и второй `content_scripts`) и `ERP_MATCH` в
`background.js`; тест сверяет, что они совпадают. Новый домен ERP — строка в обоих. Что открыть, если вкладки ERP нет, —
`ERP_OPEN`.

## Проверка

- `test/gmail-extension.js` (входит в `node test/run.js`): Chromium с загруженным расширением, страница-образец Gmail с
  той же разметкой, что читает `gmail.js`, и вкладка ERP рядом; сеть подменена.
- **Разметка настоящего Gmail проверяется только на пилоте.** Если панель не видит письмо — смотреть объект `SEL` в
  `gmail.js`: Gmail иногда меняет классы.
- Установка руками: `chrome://extensions` → Developer mode → Load unpacked → эта папка.
