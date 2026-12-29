# Purchasing

Раздел хендоффа: как устроено сейчас и правила владельца. Оглавление и «Общее» (читать всем) — [`docs/GLASS_ERP_HANDOFF.md`](../GLASS_ERP_HANDOFF.md).

Поставщики, заказы поставщику (PO), заявки на доставку, приёмка, счета и оплаты поставщикам, доска Held.
Код `src/erp/purchasing/`, `views/purchas*.js`; данные `DB.supplier`, `DB.purchaseOrder`, `DB.purchaseReceipt`,
`DB.purchaseDeliveryRequest`, `DB.purchaseInvoice`, `DB.purchasePayment`, `DB.purchasingEvent`. Решения задания —
`решения-из-заданий.md` → Purchasing.

**Правила владельца**
- **Без кирпичей** (12.10): PO правится и удаляется на любом этапе с журналом; приёмка без условий (больше, меньше,
  без PO); всё отменяется встречной записью; предупреждения не мешают Save.
- **Стекло — только из каталога** (`productId`), поставщик — карточка (`supplierId`); база CAD, валюта — из карточки
  (13–14.10). Старое имя точки поставки раскроя (`glassSheet.supplier`) никогда не переписывается. Разовый магазин —
  с карточкой или без.
- Закупаем листы, материалы IGU, иногда готовое стекло; **фурнитуру не покупаем и не продаём**. Блоки и листы
  раздельно, листов в блоке — у строки; неизвестное — Not complete, не ноль.
- **Held** у поставщика не принимается само — только приёмкой по заявке; бой: Replacement ждём, Credit / Written off
  — нет (14.10). Замену засчитываем от того же поставщика, того же стекла и в той же единице (29.12). Доска Held: темп 90 дней, «заказать до» = закончится − Lead time.
- Письмо — PDF + Gmail compose, вложение руками, Mark sent отдельно; Gmail API — не делать (13.10). Поставщику —
  Name стекла. Закупочные цены в PO и счетах видны без галочки Cost & margin (26.10).
- Счета поставщиков и оплаты им — свои; в Finance клиентов и QuickBooks не идут; оплата записывает факт, переводов
  нет. USD и CAD не складываются (We owe по поставщику и валюте).
- Не делать: «что заказать» автоматически, утверждение, фурнитура, счета поставщиков в QuickBooks.

**Как устроено**: `purchasing/suppliers.js` (`purPersist` → `storageCommand`), `orders.js`, `receiving.js` (приёмка
двигает склад — см. Inventory), `invoices.js`, `documents.js` (бланк на конструкторе форм); номера PO-, GR-, DR-,
PI-, PP- с сервера. Факты — `CLOUD_FACT`. Экраны — на действиях `onAct`: поля пишут в
черновик `purSupplierSet` / `purOrderSet` / `purOrderLineSet` / `purFulfilSet` / `purFulfilLineSet` / `purMoneySet`;
выбор поставщика и валюты берут функцию (`purCurrencyControl(d, id, set)`). Сторожа: `test/purchasing*.js`, `purchase-orders`, `supply-points`.
