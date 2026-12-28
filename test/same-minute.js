/* Два компьютера в одну минуту (аудит 28.12.2026, PR 2; А1, А13 — номера Астры, Ц — цех). Раньше сервер принимал оба действия, хотя одно
   отменяло другое, или отклонял второе, а человек видел «готово». Сервер — настоящий SQL (test/shop-pcs.js): «в одну минуту» — оба сделали
   своё до обмена, потом отправили по очереди. */
const { shopPcs } = require('./shop-pcs');
const make = () => {
  oqReset(); DB.receipt = []; DB.refund = []; DB.financeEvent = [];
  const c = oqCustomer({ paymentMode: 'cash', creditDays: null, depositPercent: 0 }), one = po => { const id = oqOrder(c, { customerPo: po }); salesDraftDrop(); return id; };
  const pay = [one('P-1'), one('P-2'), one('P-3'), one('P-4')], ps = [one('S-1'), one('S-2'), one('S-3')], brk = one('BRK'), yes = one('YES'), load = one('LOAD'), off = one('OFF'), igu = one('IGU');
  [...ps, brk, yes, load, off, igu].forEach(id => oqThrough(id, 'batched')); [...ps, load, off].forEach(oqReady);
  const of = id => shopPieces().filter(x => x.o === id).map(x => x.k), first = id => ({ customerId: c.id, method: 'delivery', shipTo: { address1: '1 X' }, date: finToday(), items: shippingAvailable(salesRecord(id)).slice(0, 1).map(shippingItem), extras: [] });
  const trip = id => { const r = shippingCreate(first(id)); if (!r.ok) throw new Error(r.error); return r.value.id; };
  /* IGU: оба стекла строки «2 шт» стоят у станции сборки. */
  const to = (p, st) => { for (let i = 0; i < 9; i++) { const at = stationPlace(stationGlass(p)).waiting; if (at === st) return; const r = stationMove(at, stationCheck(at, p), { name: 'Op' }, {}); if (!r.ok) throw new Error(r.error); } };
  of(igu).forEach(p => to(p, 'IGU')); const l = salesRecord(igu).lines[0], keys = glassBatchComponents(salesRecord(igu), l).map(x => x.key);
  return { c: c.id, pay, ps, brk, yes, load, off, igu, brkP: of(brk), yesP: of(yes), trip: trip(load), offTrip: trip(off), line: l.id, lites: keys.map(k => DB.glassPiece.find(r => r.key === k).ids.slice()), truck: truckAdd('Truck 1').value.id };
};
module.exports = async function ({ page, eq, ok }) {
  console.log('same minute');
  const w = await shopPcs(page, 2, make);
  try {
    const [A, B] = w.pcs, { seed: s, tick, quiet, srv } = w, both = async (fn, a) => [await A.p.evaluate(fn, a), await B.p.evaluate(fn, a)];
    const send = async (x, y) => { await tick(x); await tick(y); await quiet(); }, hush = async () => { for (const x of [A, B]) await x.p.evaluate(() => { cloudWarnHide(); cloudSync.scanFail = []; }); };
    const said = []; for (const x of [A, B]) x.p.on('dialog', d => said.push(d.message()));

    /* --- А1: оплата и Cancel / Delete заказа, в обоих порядках --- */
    const money = () => both(([c]) => ({ paid: DB.receipt.filter(r => !r.voided).map(r => [r.amount, r.allocations.filter(a => { const o = salesRecord(a.orderId); return !o || o.status === 'cancelled'; }).length]), deposit: finCustomerDeposit(c) }), [s.c]);
    const end = (x, id, how) => x.p.evaluate(([id, how]) => how === 'delete' ? salesOrderDelete(id) : !!salesSetRecordStatus(id, 'cancelled'), [id, how]);
    const pay = (x, id) => x.p.evaluate(id => { const o = salesRecord(id), d = { customerId: o.customerId, date: finToday(), method: 'cash', currency: 'CAD', amount: 100, allocations: [{ orderId: id, amount: 100 }] }; return finPersist(() => finSaveReceiptRecord(d), finReceiptScope(d)).ok; }, id);
    let n = 0;
    for (const [how, first] of [['cancel', 'A'], ['delete', 'A'], ['cancel', 'B'], ['delete', 'B']]) {
      const id = s.pay[n++], did = [await end(A, id, how), await pay(B, id)];
      if (first === 'A') await send(A, B); else await send(B, A);
      const say = 'А1: ' + how + (first === 'A' ? ' успел раньше оплаты' : ' после оплаты') + ' — ';
      if (first === 'A') {
        ok(say + 'бухгалтеру сказано, где деньги', /is on the customer deposit/.test(await B.p.evaluate(() => cloudSync.warn)), await B.p.evaluate(() => cloudSync.warn));
      } else {
        eq(say + 'заказ на месте вместе с оплатой, повтор переносит её на депозит', [await A.p.evaluate(id => { const o = salesRecord(id); return !!o && o.status !== 'cancelled'; }, id), await A.p.evaluate(() => /Changed on another computer/.test(cloudSync.warn)), await end(A, id, how)], [true, true, true]);
        await quiet();
      }
      const want = { paid: Array(n).fill([100, 0]), deposit: 100 * n };
      eq(say + 'на обоих одна оплата, на депозите, не на снятом заказе', [did, await money()], [[true, true], [want, want]]);
      await hush();
    }
    await w.f5(B); await tick(B);
    eq('А1: после F5 то же', (await money())[1], { paid: Array(4).fill([100, 0]), deposit: 400 });

    /* --- Ц2: накладная и Delete заказа --- */
    const slip = (x, id) => x.p.evaluate(id => { const o = salesRecord(id); const r = shippingCreate({ customerId: o.customerId, method: 'pickup', date: finToday(), items: shippingAvailable(o).map(shippingItem), extras: [] }); return r.ok; }, id);
    const view = () => both(ids => { const out = {}; for (const t of ['shipments', 'delivery']) { tab = 'shipping'; shippingSetTab(t); render(); out[t] = true; } out.lost = DB.shipment.filter(p => p.status !== 'cancelled' && p.items.some(i => { const o = salesRecord(i.orderId); return !o || o.status === 'cancelled'; })).length; try { prepareImportedState(JSON.parse(JSON.stringify(DB))); out.copy = 'ok'; } catch (e) { out.copy = e.message; } return out; }, s.ps);
    for (const [i, first, how] of [[0, 'A', 'delete'], [1, 'B', 'delete'], [2, 'A', 'cancel']]) {
      const did = [await end(A, s.ps[i], how), await slip(B, s.ps[i])]; if (first === 'A') await send(A, B); else await send(B, A);
      const fine = { shipments: true, delivery: true, lost: 0, copy: 'ok' };
      eq('Ц2: ' + how + ' и PS, первым — ' + (first === 'A' ? how : 'PS') + ': накладных без заказа нет, экраны и копия базы целы', [did, await view()], [[true, true], [fine, fine]]); await hush();
    }

    /* Такая накладная могла остаться с прежней версии: списки её терпят, Cancel PS убирает. */
    eq('Ц2: накладная без заказа из прежней базы — экран цел, Cancel PS работает', await A.p.evaluate(() => {
      const p = JSON.parse(JSON.stringify(DB.shipment.find(x => x.status === 'planned'))); Object.assign(p, { id: 'PS-lost', number: 'PS-9999' }); p.items = p.items.map(i => Object.assign(i, { orderId: 'SO-gone' })); DB.shipment.push(p);
      const out = ['shipments', 'delivery'].map(t => { tab = 'shipping'; shippingSetTab(t); render(); return /PS-9999/.test(document.body.innerText); }), r = shippingRevert('PS-lost', 'cancel');
      const end = [out[0], r.ok || r.error, shippingFind('PS-lost').status]; storageCommand(() => { sectionMark('shipping', 'shipment'); DB.shipment = DB.shipment.filter(x => x.id !== 'PS-lost'); return true; }); return end; }), [true, true, 'cancelled']); await quiet();

    /* --- Ц1: станция не теряет Recut, «Yes, done» и погрузку --- */
    const note = (x, id) => x.p.evaluate(id => { const r = storageCommand(() => { const o = salesRecord(id); o.notes = 'office ' + Date.now(); return true; }, { salesOrder: [id] }); return r.ok; }, id);
    const at = (x, code) => x.p.evaluate(code => { stationCode = code; tab = 'station'; stationSessionsSave(Object.assign(stationSessions(), { [code]: { id: 'op', name: 'Op' } })); }, code);
    const cut = await B.p.evaluate(p => { const at = stationPlace(stationGlass(p)).waiting; stationMove(at, stationCheck(at, p), { name: 'Op' }, {}); return stationPlace(stationGlass(p)).waiting; }, s.brkP[0]); await quiet();
    await note(A, s.brk);
    const made = await B.p.evaluate(([p, st]) => { const r = stationBreak(st, stationCheck(st, p), { name: 'Op', id: 'op' }, ncrReasonsFor(st, { activeOnly: true })[0].id, {}); return r.error || r.allNew; }, [s.brkP[0], cut]);
    await send(A, B);
    eq('Ц1: Recut дошёл, номер нового стекла — тот же, что на экране станции', await both(([o, p]) => [recutForOrder(o).length, !!stationPlace(stationGlass(p)).broken, glassRecutSlots(o).map(x => (DB.glassPiece.find(r => r.key === x.key).extra[x.ref] || [])[x.k - 1])], [s.brk, s.brkP[0]]), Array(2).fill([1, true, made]));
    eq('Ц1: … заметка офиса цела, предупреждать не о чем', [/^office/.test(JSON.parse((await srv.row('salesOrder', s.brk)).data).notes), await B.p.evaluate(() => [cloudSync.warn, cloudSync.scanFail.length])], [true, ['', 0]]);

    const other = s.yesP.find(p => p !== s.yesP[0]);
    await A.p.evaluate(p => stationMove('CUT', stationCheck('CUT', p), { name: 'Cutter' }, {}).ok, s.yesP[0]);
    const next = await B.p.evaluate(p => { const st = DB.station.map(x => x.code).find(c => { const k = stationCheck(c, p); return k && k.kind === 'skipped' && k.missed.join() === 'CUT'; }); const r = stationConfirmSkipped(st, p, { name: 'Op', id: 'op' }, {}); return r.error || st; }, other).catch(e => String(e.message).slice(0, 200));
    await send(A, B);
    eq('Ц1: «CUT DONE? Yes» не пропал, скан CUT другого стекла тоже', await both(([a, b]) => [a, b].map(p => stationScansFor(p).map(x => x.station)), s.yesP.slice(0, 1).concat(other)), Array(2).fill([['CUT'], ['CUT', next]]));

    await A.p.evaluate(([ps, t]) => deliveryAssign(ps, t).ok, [s.trip, s.truck]);
    const unit = await B.p.evaluate(ps => { const u = shippingLoadState(shippingFind(ps)).units[0], r = shippingLoad(u.pieces[0], ps, { name: 'Loader', id: 'ld' }); return r.kind; }, s.trip);
    await send(A, B);
    eq('Ц1: погрузка не пропала, машина офиса на месте', [unit, await both(ps => { const x = shippingFind(ps); return [shippingLoadState(x).loaded.length, !!x.truckId]; }, s.trip)], ['shipLoaded', Array(2).fill([1, true])]);

    /* Повторить нельзя (стекло тем временем отменили) — станция говорит об этом сама: низ экрана на станции скрыт. */
    await hush(); await at(B, cut);
    await B.p.evaluate(() => { cloudWarn('Changed on another computer: 76031. Server copy shown.'); render(); });
    eq('Ц1: предупреждение сервера видно на станции', await B.p.evaluate(() => { const b = document.getElementById('storageAlert'); return [!b.hidden, b.innerText.includes('Changed on another computer: 76031')]; }), [true, true]);
    await hush(); await B.p.evaluate(() => { tab = 'sales'; render(); });

    /* --- Ц6: номер юнита — по первому стеклу; два экрана IGU не дают один номер дважды --- */
    const join = (x, list) => x.p.evaluate(list => list.map(p => { const r = stationMove('IGU', stationCheck('IGU', p), { name: 'Op', id: 'op' }, {}); return r.ok ? r.value.rec.unit || 0 : r.error; }), list);
    const [L1, L2] = s.lites, units = () => both(([o, l]) => stationAsms(salesRecord(o), salesRecord(o).lines.find(x => x.id === l), 'IGU').map(a => a.unit).sort(), [s.igu, s.line]);
    eq('Ц6: первым отсканировано «Unit 2» — пакет получает номер второго юнита', await join(A, [L1[1], L2[0]]), [0, 2]); await send(A, B);
    await A.p.evaluate(p => { const r = (DB.stationScan || []).filter(x => x.piece === p && !x.undoneAt && x.station === 'IGU').pop(); return stationUndo(r.id, { name: 'Op' }); }, L2[0]);
    await A.p.evaluate(p => { const r = (DB.stationScan || []).filter(x => x.piece === p && !x.undoneAt && x.station === 'IGU').pop(); return stationUndo(r.id, { name: 'Op' }); }, L1[1]); await quiet();
    const gave = [await join(A, [L1[1], L2[0]]), await join(B, [L2[1], L1[0]])]; await send(A, B);
    eq('Ц6: два экрана взяли один номер — второй получил следующий свободный', [gave, await units()], [[[0, 2], [0, 2]], [[1, 2], [1, 2]]]);
    const ids = await A.p.evaluate(([o, l]) => [1, 2].map(n => unitIdAt(o, l, n)), [s.igu, s.line]);
    eq('Ц6: … и сказал, какой стикер напечатать заново', await B.p.evaluate(() => cloudSync.warn), 'Number changed: ' + ids[1] + ' → ' + ids[0] + '. Print the unit sticker again.');
    await hush();

    /* --- Ц7: погрузили, а офис в ту же минуту отменил юнит --- */
    const line = await A.p.evaluate(id => salesRecord(id).lines[0].id, s.off);
    const gone = await A.p.evaluate(([o, l]) => { const r = unitCancel(o, l, 1, 'client', { glass: 'scrap', chargeOverride: '0' }); return r.ok ? r.value.units[0].pieces[0] : r.error; }, [s.off, line]);
    const put = await B.p.evaluate(([p, ps]) => shippingLoad(p, ps, { name: 'Loader', id: 'ld' }).kind, [gone, s.offTrip]); await send(A, B);
    const ask = await A.p.evaluate(ps => { tab = 'shipping'; shippingLoaded(ps); const d = salesDialog; return d && [d.title, d.buttons.map(b => b.label)]; }, s.offTrip);
    eq('Ц7: отменённый юнит погружен — Ship спрашивает', [put, ask], ['shipLoaded', ['1 cancelled unit is loaded', ['Back', 'Ship anyway']]]);
    eq('Ц7: … «Ship anyway» записывает то, что уехало', await A.p.evaluate(ps => { while (salesDialog) { const i = salesDialog.buttons.findIndex(b => /anyway|^Ship/.test(b.label)); salesDialogChoose(i); } return shippingFind(ps).status; }, s.offTrip), 'shipped');

    /* --- Ц15: предупреждение называет заказ, а не внутренний ключ --- */
    eq('Ц15: строка маршрута названа номером заказа', await A.p.evaluate(id => cloudRejectNames({ changes: [] }, { conflict: [{ tbl: 'productionRoute', id: id + '|L|M' }, { tbl: 'glassPiece', id: id + '|L|M' }] }), s.brk), [await A.p.evaluate(id => salesRecord(id).businessNumber, s.brk)]);

    /* Намерение живёт одну команду: оплату не записали (ошибка в форме), следующая команда чужая — повторять нечего. */
    eq('А1: намерение неудавшейся оплаты не переходит к следующей команде', await A.p.evaluate(c => { const r = finPersist(() => { finSaveReceiptRecord({ customerId: c, date: finToday(), method: 'cash', currency: 'CAD', amount: 5, allocations: [] }); throw new Error('no'); }); return [r.ok, cloudSync.intent]; }, s.c), [false, null]);

    /* --- А13: не записалось, а в ту же минуту вышла новая версия --- */
    const x = await page(); await x.p.reload(); await x.p.evaluate(() => storageReady);
    await x.p.evaluate(async () => { storageCommand(() => { DB.customer.push(normalizeCustomer({ id: 'C-A13', code: 'A13', legalName: 'Before' })); return true; }); await storageFlush(); });
    await x.p.evaluate(() => { window.keep13 = 1; storageIdbWrite = () => new Promise((r, no) => setTimeout(() => no(new Error('Simulated failure')), 200)); storageCommand(() => { DB.customer.find(c => c.id === 'C-A13').legalName = 'After'; return true; }); storageOnMessage({ type: 'hello', build: 'test-next' }); });
    await x.p.waitForTimeout(700);
    eq('А13: правка не записалась — вкладка не перезагрузилась, просит Export и Reload', await x.p.evaluate(() => { const b = document.getElementById('storageAlert'); return [window.keep13 || 0, DB.customer.find(c => c.id === 'C-A13').legalName, !b.hidden && b.innerText.replace(/\s+/g, ' ').trim(), [...b.querySelectorAll('button')].map(e => e.textContent)]; }),
      [1, 'After', 'Not saved, and a newer version is open. Export your changes, then reload. Export Reload', ['Export', 'Reload']]);
    await x.c.close();
    eq('ошибок на страницах нет', [A.errs, B.errs], [[], []]);
  } finally { await w.close(); }
};
