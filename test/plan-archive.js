/* Отчёты и архив, 29.12.2026. План против факта: батч двух заказов, один ушёл в архив — листы, разбитое стекло и резчик те же, что до архива; части архива складываются
   без повторов; строка из одной части не меняется. Километры рейса — у настоящей первой остановки. */
module.exports = async function ({ page, eq }) {
  console.log('plan archive'); const t = await page(); await require('./optimization-fixture')(t.p);
  await t.p.evaluate(() => { window.confirm = () => true; window.alert = () => {};
    window.paOrder = sizes => { const id = oqOrder(oqCustomer({ legalName: 'Plan Co' }), { dueDate: '2026-10-20' }); salesOrderEdit(id); const m = soDraft.makeups[0]; m.unitType = 'single'; m.panes = [m.panes[0]]; m.cavities = []; soDraft.lines = sizes.map(([w, h, q], i) => { const l = normalizeSalesOrderLine({ makeupId: m.id, width16: w * 16, height16: h * 16, qty: q, mark: 'M' + (i + 1) }); salesEnsureLineShape(l); return l; });
      soDraft.lines.forEach(l => salesLineChargeRows(l).forEach(r => { salesEnsureChargePricing(l, r).orderRate = 0.013; })); if (!soDraft.customerPo) soDraft.customerPo = 'PO-PA'; if (!salesOrderSave()) throw new Error('order not saved'); soDraft = null; soEdit = null; oqThrough(id, 'verified'); return id; };
    window.paCut = (piece, name) => { const st = stationCutCode(); if (!stationRecord(st, stationCheck(st, piece), { name, id: 'U-' + name })) throw new Error('scan failed'); };
    window.paRow = () => repPlanFacts().filter(r => r.glass === '6CLEAR').map(r => ({ plan: r.planSheets, cut: r.cutSheets, over: r.diffSheets, ft2: r.cutFt2, good: r.goodFt2, recut: r.recutFt2, bad: r.recutN, waste: r.actualWaste, by: r.person, first: r.cutAt })); });
  const made = await t.p.evaluate(async () => {
    oqReset(); DB.receipt = []; DB.sheetBreak = []; DB.cutting = cutSettingsDefault(); DB.glassSheet = [normalizeGlassSheet({ productCode: '6CLEAR', supplier: 'Vitro', sheetWIn: 130, sheetHIn: 96, availability: 'stock' })];
    /* Четыре больших стекла — по листу на каждое; два малых ложатся к ним. */
    const a = paOrder([[100, 80, 2], [20, 20, 1]]), b = paOrder([[100, 80, 2], [20, 20, 1]]); glassBatchAssign(glassBatchRows([salesRecord(a), salesRecord(b)]), {}); const n = DB.glassBatch[DB.glassBatch.length - 1].number; cutPlanRun(n);
    const own = id => [...stationPieceIndex()].filter(([, h]) => h.orderId === id).map(([p]) => p); own(a).forEach(p => paCut(p, 'Anna')); own(b).forEach(p => paCut(p, 'Boris'));
    /* Стекло заказа a разбили на станции: Recut порезан и доехал вместе с ним. */
    const x = own(a)[0], at = stationPlace(stationGlass(x)).waiting; stationBreak(at, stationCheck(at, x), { name: 'Anna', id: 'U-Anna' }, (DB.ncrReason || [])[0] && DB.ncrReason[0].id || ''); await storageFlush();
    return { a, b, n, row: paRow() }; });
  eq('батч двух заказов: четыре листа порезаны, одно стекло разбито', [made.row.length, made.row[0].plan, made.row[0].cut, made.row[0].bad], [1, 4, 4, 1]);
  /* Заказ a уходит в архив так, как его раскладывает archiveCalc: его сканы — в части архива, батч и раскрой остаются в работе. */
  const split = await t.p.evaluate(({ a, b, n }) => { const whole = JSON.stringify(paRow()), scans = DB.stationScan, ix = stationPieceIndex(), of = id => scans.filter(s => { const h = ix.get(s.piece); return h && h.orderId === id; });
    const calc = list => { DB.stationScan = list; repPlanCache = { stamp: '', rows: null }; storageInvalidate(); return repPlanFacts().map(r => Object.assign({}, r)); }; const cold = calc(of(a)), hot = calc(of(b)); DB.stationScan = scans; repPlanCache = { stamp: '', rows: null }; storageInvalidate();
    const keep = archiveScope, view = rows => { const real = window.repPlanFacts; window.repPlanFacts = () => rows; try { return JSON.stringify(paRow()); } finally { window.repPlanFacts = real; } }, frozen = JSON.stringify(hot);
    try { archiveScope = { ready: true, rows: new Map([['plan', archiveJoin('plan', cold)]]), merged: new Map() }; const both = view(archiveFactsMerge('plan', hot, []));
      /* Два месяца архива с одним батчем: общий лист не считается дважды. */
      archiveScope = { ready: true, rows: new Map([['plan', archiveJoin('plan', cold.concat(hot, cold))]]), merged: new Map() }; const months = view(archiveFactsMerge('plan', [], []));
      return { alone: [hot[0].cutSheets < 4, cold[0].cutSheets < 4], both: both === whole, months: months === whole, untouched: JSON.stringify(hot) === frozen, one: typeof repPlanJoin === 'function' && repPlanJoin([hot[0]])[0] === hot[0] }; } finally { archiveScope = keep; } }, made);
  eq('работа + архив и два месяца архива — та же строка, что до архива: листы, ft², разбитое, отход, резчик; строки памяти не меняются', split, { alone: [true, true], both: true, months: true, untouched: true, one: true });
  eq('настоящий уход в архив: отчёт за всё время тот же', await t.p.evaluate(async ({ a, n }) => {
    recutSlots && (DB.recut || []).forEach(r => { const rows = glassBatchRows([salesRecord(a)]).filter(z => z.recut); if (rows.length) { glassBatchAssign(rows, {}); cutPlanRun(DB.glassBatch[DB.glassBatch.length - 1].number); } }); oqReady(a); oqFulfill(a, 'pickup'); oqPay(a); await storageFlush();
    const q = { source: 'plan', date: { from: '', to: '' }, dims: ['batch'], metrics: REP_SRC.plan.metrics.map(m => m.k), filters: [] }, rep = repClean({ date: { from: '', to: '' }, pages: [{ widgets: [{ type: 'table', q }] }] }), page = rep.pages[0], range = [['', '']], need = repArchiveNeed(rep, page);
    const num = () => readScope(() => { const r = repQuery(q); return JSON.stringify([r.count, r.total, [...r.rowTotals].sort()]); }), was = num(); const run = archiveRun(finAddDays(finToday(), 60)); await storageFlush(); const lost = num() !== was;
    archiveScopeDrop(); for (let i = 0; i < 500 && archiveScopeFor(range, need) !== 'ready'; i++) await new Promise(r => setTimeout(r, 20)); const now = num(); archiveScopeDrop(); return [run.value.orders, !!salesRecord(a), lost, now === was]; }, made), [1, false, true, true]);
  /* Километры рейса — у первой остановки: первый заказ ушёл в архив, второй не оплачен и остался. */
  eq('км рейса после архива — у того же клиента; рейс один', await t.p.evaluate(async () => {
    oqReset(); DB.receipt = []; DB.tripKm = []; const mk = name => { const id = oqOrder(oqCustomer({ legalName: name }), { delivery: 'delivery' }); salesDraftDrop(); oqThrough(id, 'ready'); oqFulfill(id, 'delivery'); return id; }, a = mk('First Stop Co'), b = mk('Second Stop Co');
    const ps = DB.shipment.slice(-2), day = ps[0].date; DB.truck = [{ id: 'T1', name: 'Truck 1', active: true }]; ps.forEach((s, i) => { s.truckId = 'T1'; s.stop = i + 1; }); DB.tripKm = [{ key: day + '|T1', km: 174.7, stops: ps.map(s => s.number), at: '' }]; touch(); oqPay(a); await storageFlush();
    const q = { source: 'deliveries', date: { from: '', to: '' }, dims: ['customer'], metrics: ['km', 'trips'], filters: [] }, rep = repClean({ date: { from: '', to: '' }, pages: [{ widgets: [{ type: 'table', q }] }] }), page = rep.pages[0], range = [['', '']], need = repArchiveNeed(rep, page);
    const num = () => readScope(() => { const r = repQuery(q); return [...r.rowTotals].filter(([k]) => /Stop Co/.test(k)).map(([k, v]) => k + ': ' + v.join(' / ')).sort().concat('total ' + r.total.join(' / ')); }), was = num(), run = archiveRun(finAddDays(finToday(), 60)); await storageFlush();
    archiveScopeDrop(); for (let i = 0; i < 500 && archiveScopeFor(range, need) !== 'ready'; i++) await new Promise(r => setTimeout(r, 20)); const now = num(); archiveScopeDrop(); return [run.value.orders, !!salesRecord(a), !!salesRecord(b), was, now]; }), [1, false, true].concat([0, 1].map(() => ['First Stop Co: 174.7 / 1', 'Second Stop Co: 0 / 1', 'total 174.7 / 1'])));
  eq('plan archive: без ошибок страницы', t.errs, []); await t.c.close();
};
