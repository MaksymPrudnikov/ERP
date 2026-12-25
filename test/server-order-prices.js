/* Цены заказов не доходят до компьютеров без Sales, Finance и Commissions (владелец, 22.10.2026: «цены не должны доходить до пользователя»;
   25.12.2026 — на сервере). A — администратор, B — компьютер цеха. Сервер — настоящий SQL (schema.sql на PGlite); сами правила полей —
   tools/supabase/check.sql. Здесь — что программа без цен работает: не считает нули суммой, не портит заказ, знает «оплачен или нет». */
const { shopPcs } = require('./shop-pcs');
module.exports = async function ({ page, eq, ok }) {
  console.log('server order prices');
  const MAN = '00000000-0000-0000-0000-0000000000d1';
  const make = () => {
    oqReset(); DB.receipt = [];
    const cash = oqCustomer({ legalName: 'Cash Co', paymentMode: 'cash', depositPercent: 50, creditDays: null }), net = oqCustomer({ legalName: 'Net Co', creditDays: 30 });
    const a = oqOrder(cash, { customerPo: 'PO-A', adjustments: [{ label: 'Rush', amount: 321.09 }] }); salesDraftDrop();
    const b = oqOrder(net, { customerPo: 'PO-B' }); salesDraftDrop();
    storageCommand(() => { const o = salesRecord(a); o.lines[1].priceManual = 987.65; DB.priceList.push({ id: 'PL-net', kind: 'customer', name: '', customerId: net.id, rows: [{ id: 'R1', target: 'item:gasProduct:GAS-ARGON', price: 45.67, at: '' }] }); return true; });
    oqThrough(a, 'batched'); oqThrough(b, 'batched'); return { a, b, cash: cash.id, net: net.id };
  };
  const w = await shopPcs(page, 2, make);
  try {
    const [A, B] = w.pcs, { srv, tick, seed } = w;
    /* Строки базы — в журнал сервера, как после Upload: иначе «всё заново» их не приносит. */
    const recs = await A.p.evaluate(() => { finPayMark(); return cloudRecords().map(cloudChange); }); await tick(A);
    for (let i = 0; i < recs.length; i += 400) await srv.rpc('erp_apply', { command_id: 'up-all-' + i, build: 'x', device: 'seed', expect: [], changes: recs.slice(i, i + 400) });
    await tick(A); await tick(B);
    const money = () => A.p.evaluate(() => DB.salesOrder.map(o => { const b = finOrderBalance(o); return [o.id, b.total, b.paid, salesOrderCommercialTotals(o).complete]; }));
    const before = await money();
    ok('у офиса есть суммы', before.every(x => x[1] > 0 && x[3]), before);
    const as = async sections => { await srv.member(MAN, 'man@x.ca', sections); B.user = MAN; await B.p.evaluate(() => { cloudSync.rightsAt = 0; }); await tick(B); await tick(B); };
    /* Всё, что похоже на цену, во всей базе компьютера: по именам полей и по самим числам. */
    const seen = () => B.p.evaluate(() => { const out = new Set(), rx = /^(priceOverride|priceManual|catalogRate|orderRate|chargeOverride|salePrice\w*|minCharge|price)$|^(glass|interlayer|item|minCharge):/;
      const walk = (v, t) => { if (v && typeof v === 'object') Object.keys(v).forEach(k => { if (rx.test(k) && typeof v[k] === 'number' && v[k]) out.add(t + '.' + k.split(':')[0]); walk(v[k], t); }); };
      Object.keys(DB).forEach(t => walk(DB[t], t));
      const all = JSON.stringify(DB) + [...storageBase.values()].map(m => [...m.values()].map(r => r.t).join('')).join(''); /* Число целиком: «5.55» есть и во времени журнала — «…:45.552Z». */
      ['987.65', '321.09', '45.67', '5.55'].forEach(n => { const own = new RegExp('(?<![\\d.])' + n.replace('.', '\\.') + '(?!\\d)'); if (own.test(all)) out.add(n + ' ' + [...storageBase].filter(([, m]) => [...m.values()].some(r => own.test(r.t))).map(x => x[0]) + (own.test(JSON.stringify(DB)) ? ' DB' : '')); });
      return [...out].sort(); });
    ok('до сужения прав цены на компьютере были', (await seen()).length > 5);

    await as(['production', 'shipping']);
    eq('цех: ни одной цены в базе', await seen(), []);
    eq('цех: оплат и прайсов клиентов нет, заказы на месте', await B.p.evaluate(() => [DB.receipt.length, DB.priceList.length, DB.salesOrder.length, DB.salesOrder.every(salesPricesHidden), cloudPricesMissing()]), [0, 0, 2, true, true]);
    await w.f5(B); await tick(B);
    eq('цех: после F5 база не отличается от принятой, своих правок нет', await B.p.evaluate(() => [storageDiff(DB).map(c => c.tbl + ' ' + c.id), cloudSync.out.length]), [[], 0]);
    const shop = x => x.p.evaluate(s => [s.a, s.b].map(id => { const o = salesRecord(id); return JSON.stringify([o.lines.map(l => [salesLineWeight(l, o), salesLineAreas(l, o)])]); }), seed);
    eq('цех: вес и площадь те же, что в офисе', await shop(B), await shop(A));

    const checks = (x, id, next) => x.p.evaluate(([id, next]) => { const o = salesRecord(id); return salesTransitionChecks(Object.assign({}, o), next).map(c => [c.title, JSON.stringify(c.rows), c.pay, c.anyway]); }, [id, next]);
    const num = await A.p.evaluate(id => salesRecord(id).businessNumber, seed.a);
    eq('цех: депозита нет — предупреждение без суммы', await checks(B, seed.a, 'batched'), [['Deposit not received — order ' + num, '[]', 0, 'Send anyway']]);
    eq('цех: выдача в долг — предупреждение без суммы', await checks(B, seed.a, 'done'), [['Order ' + num + ' has a balance due', '[]', 0, 'Pick up anyway']]);
    eq('цех: клиент в кредит, срок не вышел — без вопросов', await checks(B, seed.b, 'done'), []);
    eq('цех: метка Balance due — у неоплаченного cash-заказа', await B.p.evaluate(s => [s.a, s.b].map(id => shippingBalanceDue(salesRecord(id))), seed), [true, false]);
    const said = await B.p.evaluate(id => { shippingWithChecks([id], 'pickup', false, () => {}); render(); const t = document.body.innerText; salesDialogChoose(0); render(); return [/balance due/i.test(t), /\$\s?\d/.test(t)]; }, seed.a);
    eq('цех: окно выдачи — долг виден, сумм на экране нет', said, [true, false]);

    /* Бухгалтер принял оплату — цех видит «оплачен». Раньше оплаты цеху не приходили, и долг висел у каждого cash-заказа. */
    const pay = (id, part) => A.p.evaluate(([id, part]) => { const o = salesRecord(id), t = Math.round(finOrderBalance(o).balance * part * 100) / 100;
      const r = finPersist(() => finSaveReceiptRecord({ customerId: o.customerId, date: finToday(), method: 'cash', currency: 'CAD', amount: t, allocations: [{ orderId: id, amount: t }] }), finReceiptScope({ allocations: [{ orderId: id }] })); if (!r.ok) throw new Error(r.error); return r.value.id; }, [id, part]);
    const flag = () => B.p.evaluate(id => [finOrderBalance(salesRecord(id)).pay, shippingBalanceDue(salesRecord(id))], seed.a);
    eq('до оплаты', await flag(), ['due', true]);
    await pay(seed.a, .6); await tick(A); await tick(B);
    eq('депозит внесён: в батч без вопросов, при выдаче — долг', [await flag(), await checks(B, seed.a, 'batched'), (await checks(B, seed.a, 'done')).length], [['part', true], [], 1]);
    const last = await pay(seed.a, 1); await tick(A); await tick(B);
    eq('оплачен целиком: выдача без вопросов', [await flag(), await checks(B, seed.a, 'done')], [['paid', false], []]);
    await A.p.evaluate(id => { const r = finPersist(() => finVoidReceipt(id, 'Bounced')); if (!r.ok) throw new Error(r.error); }, last); await tick(A); await tick(B);
    eq('оплату аннулировали — долг вернулся', await flag(), ['part', true]);

    /* Заказ подорожал после оплаты и клиент в кредит просрочил — отметки едут с самой правкой. */
    await pay(seed.a, 1); await tick(A); await tick(B);
    const more = v => A.p.evaluate(([id, v]) => { tab = 'sales'; salesOrderEdit(id); soDraft.adjustments[0].amount = v; const r = salesOrderSave(); salesDraftDrop(false); return r; }, [seed.a, v]);
    eq('заказ оплачен, потом подорожал — цех снова видит долг', [(await flag())[0], await more(500.5), await tick(A), await tick(B), (await flag())[0], await more(321.09), await tick(A), await tick(B), (await flag())[0]], ['paid', true, null, null, 'part', true, null, null, 'paid'].map(x => x === null ? undefined : x));
    await A.p.evaluate(id => { const r = finPersist(() => { finSaveTerms(id, { paymentMode: 'credit', depositPercent: 0, creditDays: 30, issuedOn: '2026-01-05', dueOn: '2026-02-04' }, 'QA'); return true; }, { financeTerms: [id], financeEvent: [] }); if (!r.ok) throw new Error(r.error); }, seed.b); await tick(A); await tick(B);
    eq('клиент в кредит просрочил — выдача предупреждает без суммы', await checks(B, seed.b, 'done'), [['Net Co has overdue payments', '[]', null, 'Pick up anyway']]);
    eq('Customers: баланс не $0.00, а прочерк', await B.p.evaluate(() => { tab = 'customers'; render(); return [custInfos().every(i => i.memo.balance === null), /\$\s?\d/.test(document.body.innerText)]; }), [true, false]);

    /* Цех сканирует: заказ пишет компьютер без цен, у офиса суммы те же. */
    const mid = await money(), row = async id => JSON.parse((await srv.row('salesOrder', id)).data);
    const scans = await B.p.evaluate(id => shopPieces().filter(x => x.o === id).slice(0, 2).map(x => shopScan(x.k)), seed.a);
    await B.p.evaluate(id => { const o = salesRecord(id), r = storageCommand(() => { o.notes = 'From the shop'; return true; }, { salesOrder: [id] }); if (!r.ok) throw new Error(r.error); }, seed.a);
    await tick(B); await tick(A);
    const now = await row(seed.a);
    eq('скан и правка цеха: суммы у офиса те же', [scans.every(x => x.ok), now.notes, await money()], [true, 'From the shop', mid]);
    eq('на сервере цены прежние, отметки «скрыто» нет', [now.lines[1].priceManual, now.adjustments[0].amount, now.makeups[0].panes[0].priceOverride, JSON.stringify(now).includes('snap:hidden')], [987.65, 321.09, 5.55, false]);

    /* Переделка NCR со станции: новый заказ без нулей вместо цен. */
    const made = await B.p.evaluate(id => { const o = salesRecord(id), where = 'SHIP', reason = ncrReasonsFor(where, { activeOnly: true })[0];
      const r = ncrCreate({ orderId: id, where, reasonId: reason.id, action: NCR_REMAKE, lines: { [o.lines[0].id]: { on: true, qty: 1, which: 'unit' } }, note: '' }); return r.error || r.ncr.remakeOrderId; }, seed.b);
    await tick(B); await tick(A);
    const remake = await A.p.evaluate(id => { const o = salesRecord(id); if (!o) return 'нет заказа'; const free = salesOrderCommercialTotals(o), paid = salesOrderCommercialTotals(Object.assign({}, o, { noCharge: false }));
      const live = salesOrderCommercialTotals(normalizeSalesOrder(Object.assign(JSON.parse(JSON.stringify(o)), { noCharge: false, priceBook: undefined }))); return [free.grand, free.complete, paid.complete, paid.grand > 0, paid.grand === live.grand, salesPricesHidden(o)]; }, made);
    eq('переделка со станции: $0, а без No charge — цены каталога', remake, [0, true, true, true, true, false]);

    /* Новый заказ офиса — сразу с отметкой, той же записью. */
    const fresh = await A.p.evaluate(id => { const x = oqOrder(salesFindCustomer(id), { customerPo: 'PO-NEW' }); salesDraftDrop(false); return x; }, seed.cash); await tick(A); await tick(B);
    eq('новый заказ офиса: в цехе — без цен и «депозит не внесён»', await B.p.evaluate(id => { const o = salesRecord(id); return [salesPricesHidden(o), finOrderBalance(o).pay]; }, fresh), [true, 'due']);

    /* Компьютер без цен — не источник базы. */
    const told = []; const hear = d => told.push(d.message()); B.p.on('dialog', hear);
    await B.p.evaluate(() => doExport());
    const up = await B.p.evaluate(async () => { const rpc = cloudRpc; cloudRpc = async (n, a) => n === 'erp_whoami' ? { admin: true, sections: [], schema: CLOUD_SCHEMA } : n === 'erp_changes' ? { rows: [], last: 0 } : rpc(n, a); try { const r = await cloudUpload(); return [r, cloudSync.error]; } finally { cloudRpc = rpc; cloudSync.error = ''; } });
    eq('Export и Upload без цен — отказ', [told.some(t => /Nothing exported/.test(t)), up], [true, [false, 'Prices are hidden on this computer. Upload from another one.']]);
    /* Человек с Sales сел за компьютер станции раньше, чем пришли цены: заказ с нулями не пишется. */
    const kept = await B.p.evaluate(id => { tab = 'sales'; salesOrderEdit(id); render(); soDraft.notes = 'zero'; const r = salesOrderSave(), why = salesOrderErrorBox().textContent; salesDraftDrop(false); return [r, /still loading/.test(why), salesRecord(id).notes]; }, seed.a);
    eq('Save заказа без цен — отказ', kept, [false, true, 'From the shop']);
    B.p.off('dialog', hear);

    await as(['sales']);
    eq('дали Sales — цены и суммы пришли, те же, что в офисе', [await B.p.evaluate(() => [DB.salesOrder.some(salesPricesHidden), DB.priceList.length, cloudPricesMissing()]), await B.p.evaluate(() => DB.salesOrder.map(o => { const b = finOrderBalance(o); return [o.id, b.total, b.paid, salesOrderCommercialTotals(o).complete]; }).sort())], [[false, 1, false], (await money()).sort()]);
    await as(['masterdata']);
    eq('Data без Sales: цены каталога видны, цен заказов нет', await B.p.evaluate(() => [DB.glassProduct.some(g => g.salePriceAnnealed > 0), DB.priceList.length, DB.salesOrder.every(salesPricesHidden)]), [true, 1, true]);
    const buy = () => B.p.evaluate(() => DB.glassProduct.find(g => g.id === 'GL-6CLEAR').purchasePrice);
    await A.p.evaluate(() => { const r = storageCommand(() => { DB.glassProduct.find(g => g.id === 'GL-6CLEAR').purchasePrice = 2.22; return true; }); if (!r.ok) throw new Error(r.error); }); await tick(A); await tick(B);
    eq('закупочная цена: без Cost & margin её нет, с галочкой — приходит', [await buy(), await as(['masterdata', 'cost']), await buy()], [null, undefined, 2.22]);
    await as(['production']);
    eq('права сузили — цены с компьютера ушли', await seen(), []);
    eq('ошибок на страницах нет', [A.errs, B.errs], [[], []]);
  } finally { await w.close(); }
};
