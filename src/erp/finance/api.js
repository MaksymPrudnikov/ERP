/* =====================================================================
   erp/finance/api  ·  finance-api-1.0
   Что Finance даёт другим разделам: список имён с одной строкой «что
   делает». Таблицы денег (FIN_OWN в erp/finance/ledger) пишет только
   Finance; Sales, Shipping, документы, отчёты, архив и база зовут эти
   имена и ничего другого из Finance (план «до 10», этап 5, 12.11.2026).
   IN : функции erp/finance/* и экранов Finance (erp/views/finance*,
        erp/views/commissions)
   OUT: FIN_API — набор имён (что делает — комментарий у имени); сверяет
        test/finance-api.js
   Имена остаются прежними (глобальные функции раздела, как в плане:
   «явные функции раздела»), список — договор. Нужно новое имя снаружи —
   сначала строка здесь, иначе сторож красный.
   ===================================================================== */
const FIN_API=new Set([
 /* Команды для других разделов: переносы денег, которые делает сама система. */
 'finCaptureTerms', // Save заказа: запомнить условия оплаты (новый клиент — новые условия, запись в журнал денег).
 'finReleaseCancelled', // Заказ отменён целиком: оплаты или лишнее сверх сделанного — на депозит.
 'finReleaseOrder', // Отмена заказа: его оплаты уходят на депозит клиента.
 'finReceiptReplay', // Оплату отклонил сервер, а заказ сняли: записать снова, деньги — на депозит (erp/cloud-sync).
 'finDropOrder', // Удаление заказа: оплаты — на депозит, условия оплаты — прочь.
 'finReleaseCurrency', // Смена валюты заказа: оплаты в прежней валюте уходят на депозит.
 'finCurrencyMoved', // Какие оплаты уйдут на депозит при смене валюты (Save спрашивает об этом).
 /* Чтения: деньги заказа. */
 'finOrderTotals', // Итог заказа (Subtotal, HST, Total) из расчёта самого заказа.
 'finOrderPaid', // Сколько разнесено на заказ.
 'finOrderBalance', // Итог, оплачено, долг и состояние заказа (due, paid, overpaid, review).
 'finOwes', // Должен ли клиент по заказу — да или нет, и там, где сумм нет (компьютер цеха).
 'finOrderFinancial', // Деньги заказа для таблиц: долг, срок, просрочка.
 'finOrderCounts', // Считается ли заказ в деньгах (не квота, не черновик, не отменён).
 'finOrderReceiptIds', // Квитанции, разнесённые на заказ (область записи отмены и Save).
 'finLastPaymentDate', // Дата последней оплаты заказа (отметка PAID документов).
 'finTermsFor', // Условия оплаты заказа: cash или credit, депозит, дни.
 'finBillingDate', // День счёта заказа.
 'finInvoiceDate', // День счёта, если заказ выдан.
 'finPaymentDue', // Срок оплаты заказа.
 /* Чтения: деньги клиента. */
 'finCustomerAccount', // Счёт клиента: долг, депозит, лимит.
 'finCustomerMoney', // Долг, просрочка и депозит клиента для таблицы Customers.
 'finCustomerOverdue', // Просрочка клиента.
 'finCustomerLate', // Есть ли у клиента просроченный заказ — да или нет, без сумм.
 'finActiveReceipts', // Действующие (не аннулированные) квитанции.
 'finReceiptOnAccount', // Свободный остаток квитанции на счёте клиента.
 'finLatestReceipts', // Последние квитанции, новые сверху (образец в конструкторе форм).
 /* Чтения: выписка, квитанция, выгрузка QuickBooks — документы и архив. */
 'finStatementOrderLine', // Строка выписки: заказ.
 'finStatementPaymentLine', // Строка выписки: оплата.
 'finStatementRefundLine', // Строка выписки: возврат.
 'finStatementModel', // Выписка клиента для бланка.
 'finReceiptModel', // Квитанция для бланка.
 'finDocBase', // Общие поля бланков Finance.
 'finDocTable', // Таблица бланка Finance.
 'finMonthRange', // Первый и последний день месяца со сдвигом.
 'finExportRecord', // Отметка выгрузки QuickBooks у заказа или оплаты.
 'finExportPending', // Что ещё не выгружено в QuickBooks (архив ждёт выгрузки).
 /* Экраны Finance, которые открывают из других разделов. */
 'finStartOrderPayment', // Take payment: форма оплаты на этот заказ, после Save — назад.
 'viewFinance', // Экран Finance.
 'viewCommissions', // Экран Agents (комиссии).
 'salesPaymentStrip', // Полоса оплаты в заказе Sales.
 'salesDepositHint', // Подсказка депозита в заказе Sales.
 'salesOrderIsSaved', // Заказ уже сохранён (окно долга в Sales).
 'finDropDrafts', // Выход из входа: забыть недописанную оплату.
 'finApplyModal', // Окно зачёта депозита в заказ (из заказа в Sales).
 'finCustomerStrip', // Полоса денег клиента в карточке Customers.
 'finListScope', // Таблица Finance в общем движке таблиц Sales: какая.
 'finListColumns', // Колонки таблиц Finance.
 'finListDefaults', // Колонки по умолчанию таблиц Finance.
 'finListDefaultSort', // Сортировка по умолчанию таблиц Finance.
 'finListDateColumn', // Колонка даты таблиц Finance.
 'finListInfos', // Строки таблиц Finance.
 'finListContextHTML', // Правый клик в таблицах Finance.
 'finConfirmApply', // Кнопка записи Finance (база узнаёт её по onclick).
 'finExportQuickBooks', // Кнопка выгрузки QuickBooks (база узнаёт её по onclick).
 'comListScope', // Таблица Agents в общем движке таблиц: какая.
 'comListColumns', // Колонки таблицы Agents.
 'comHstHidden', // Скрыта ли HST в комиссиях.
 'comDue', // Долг комиссии агенту по заказам.
 'comOrders', // Заказы агента за период.
 'comWithScope', // Один проход расчёта комиссий на отчёт.
 /* База, облако, архив: служебное. */
 'normalizeReceipts', // Привести квитанции при загрузке.
 'normalizeFinanceLedger', // Привести журнал денег при загрузке.
 'normalizeCommissions', // Привести агентов и выплаты при загрузке.
 'FIN_METHODS', // Способы оплаты (Cash, Cheque…) для отчётов.
 'FIN_EVENT_LABELS', // Подписи записей журнала денег (журнал заказа).
 'finValidatePayload', // Import: проверка денег в файле базы.
 'finJournalTop', // Последний номер журнала денег (счётчик сервера).
 'finTotalsWarm', // Прогреть итоги заказов после загрузки.
 'finTotalsForget', // Забыть итоги изменившихся заказов.
 'finPayCapture', // Отметка «оплачен» заказа для компьютеров без цен — той же записью.
 'finPayMark', // Отметки «оплачен» всех заказов — перед Upload.
 'finTotalsKeep', // Держать итоги заказов архива на время отчёта.
 /* Общие помощники: дата и деньги — ими пользуются все разделы. */
 'finToday', // Сегодня, ГГГГ-ММ-ДД.
 'finLocalDate', // Дата по часам цеха из времени ISO.
 'finAddDays', // Дата плюс дни.
 'finMoney', // Округление денег до цента.
 'finFmt', // Деньги для экрана: $1,234.56.
 'finCurrency', // Валюта записи, по умолчанию CAD.
]);
