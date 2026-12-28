/* Компьютер, до которого цены ещё не дошли (аудит 28.12.2026, срочные 1 и 2): человеку станции только что дали Sales и Data. Сервер ему
   уже верит, а в базе компьютера нули. Раньше такой компьютер стирал цены у всех: Update prices обнулял заказ, Save as Draft писал битую
   строку, заметка в карточке стекла — цену стекла, новый заказ сохранялся с нулями. И битая строка с сервера: остальное доходит. */
const { shopPcs } = require('./shop-pcs');
const server = require('./cloud-server');
module.exports = async function ({ page, eq, ok }) {
  console.log('no price pc');
  const MAN = '00000000-0000-0000-0000-0000000000d1', GLASS = 'GL-6CLEAR', LATE = 'Prices are still loading. Try again in a minute.';
  const make = () => {
    oqReset(); DB.receipt = [];
    const net = oqCustomer({ legalName: 'Net Co', creditDays: 30 });
    const a = oqOrder(net, { customerPo: 'PO-A', adjustments: [{ label: 'Rush', amount: 321.09 }] }); salesDraftDrop();
    const d = oqOrder(net, { customerPo: 'PO-D' }); salesDraftDrop();
    storageCommand(() => { salesRecord(a).lines[1].priceManual = 987.65; salesRecord(d).isDraft = true; return true; });
    return { a, d, net: net.id };
  };
  const w = await shopPcs(page, 2, make);
  try {
    const [A, B] = w.pcs, { srv, tick, seed } = w;
    const recs = await A.p.evaluate(() => { finPayMark(); return cloudRecords().map(cloudChange); }); await tick(A);
    for (let i = 0; i < recs.length; i += 400) await srv.rpc('erp_apply', { command_id: 'up-all-' + i, build: 'x', device: 'seed', expect: [], changes: recs.slice(i, i + 400) });
    await tick(A); await tick(B);
    const row = async (tbl, id) => (await srv.row(tbl, id)).data, said = []; B.p.on('dialog', d => said.push(d.message()));
    const total = id => A.p.evaluate(id => salesOrderCommercialTotals(salesRecord(id)).grand, id), glass = () => A.p.evaluate(id => { const g = DB.glassProduct.find(g => g.id === id); return [g.salePriceAnnealed, g.note || '']; }, GLASS);
    const run = (x, id, kind) => x.p.evaluate(([id, kind]) => { tab = 'sales'; salesOrderEdit(id); render(); soDraft.notes = kind; let r = null;
      if (kind === 'draft') r = salesOrderSaveDraft(); else { plUpdatePricesAsk(); r = salesOrderSave(); }
      const why = r ? '' : salesOrderErrorBox().textContent, hidden = salesPricesHidden(soDraft); salesDraftDrop(false); return [r, why, hidden]; }, [id, kind]);

    await srv.member(MAN, 'man@x.ca', ['production']); B.user = MAN; await B.p.evaluate(() => { cloudSync.rightsAt = 0; }); await tick(B); await tick(B);
    const was = { total: await total(seed.a), glass: (await glass())[0], order: await row('salesOrder', seed.a), draft: await row('salesOrder', seed.d) };
    ok('в офисе есть суммы и цена стекла', was.total > 0 && was.glass > 0, was);

    /* Права на сервере новые, компьютер о них ещё не знает — и после F5 тоже. */
    await srv.member(MAN, 'man@x.ca', ['sales', 'masterdata']); await w.f5(B);
    eq('Update prices без цен — отказ, Save — тоже', await run(B, seed.a, 'update'), [false, 'Prices are still loading. Close the order and open it again in a minute.', true]);
    ok('Update prices сказал почему', said.includes(LATE), said);
    eq('Save as Draft без цен — отказ', await run(B, seed.d, 'draft'), [false, 'Prices are still loading. Close the order and open it again in a minute.', true]);
    said.length = 0;
    eq('новый заказ без цен не начинается', [await B.p.evaluate(() => { salesOrderNew('order'); const r = !!soDraft; salesDraftDrop(false); return r; }), said.slice()], [false, [LATE]]);
    said.length = 0;
    eq('прайс клиента без цен не пишется', [await B.p.evaluate(id => { const n = DB.priceList.length; plNewPersonal(id); return DB.priceList.length - n; }, seed.net), said.slice()], [0, [LATE]]);
    eq('Data без цен закрыта с пояснением', await B.p.evaluate(() => { tab = 'masterdata'; render(); const t = document.body.innerText; tab = 'sales'; render(); return [/Prices are still loading/.test(t), /0\.00/.test(t)]; }), [true, false]);
    /* Любая другая запись с такого компьютера: своё пишет, цен не трогает — даже заказ, потерявший отметку «скрыто». */
    const wrote = await B.p.evaluate(([a, g]) => [storageCommand(() => { DB.glassProduct.find(x => x.id === g).note = 'from B'; return true; }).ok,
      storageCommand(() => { const o = salesRecord(a); delete o.priceBook['snap:hidden']; o.notes = 'from B'; return true; }, { salesOrder: [a] }).ok], [seed.a, GLASS]);
    await tick(B); await tick(A);
    eq('заметки дошли, цены у офиса прежние', [wrote, await glass(), await total(seed.a), await A.p.evaluate(id => salesRecord(id).notes, seed.a)], [[true, true], [was.glass, 'from B'], was.total, 'from B']);
    eq('черновик на сервере не тронут', await row('salesOrder', seed.d), was.draft);

    /* Пришла строка людей — права проверяются сразу, а не через пять минут. */
    await A.p.evaluate(() => { const r = storageCommand(() => { DB.user.push({ id: 'U-x', name: 'New Man', access: [] }); return true; }); if (!r.ok) throw new Error(r.error); }); await tick(A);
    await tick(B); await tick(B);
    eq('цены пришли: каталог, заказ, ничего не прячется', await B.p.evaluate(([id, g]) => [cloudPricesLate(), DB.salesOrder.some(salesPricesHidden), DB.glassProduct.find(x => x.id === g).salePriceAnnealed, salesOrderCommercialTotals(salesRecord(id)).grand], [seed.a, GLASS]), [false, false, was.glass, was.total]);
    eq('теперь Update prices, черновик и новый заказ работают', [(await run(B, seed.a, 'update'))[0], (await run(B, seed.d, 'draft'))[0], await B.p.evaluate(() => { salesOrderNew('order'); const r = !!soDraft; salesDraftDrop(true); return r; })], [true, true, true]);
    await tick(B); await tick(A);
    eq('у офиса: сумма та же, заказ и черновик целы', [await total(seed.a), await A.p.evaluate(s => [s.a, s.d].map(id => salesRecord(id).notes), seed)], [was.total, ['update', 'draft']]);

    /* Права сняли посреди правки, F5 до первого обмена: компьютер помнит, что цены в пути. */
    await A.p.evaluate(() => { const r = storageCommand(() => { salesRecord(DB.salesOrder[0].id).notes = 'x'; return true; }); if (!r.ok) throw new Error(r.error); }); await tick(A);
    eq('цены в пути помнит и F5', await B.p.evaluate(async () => { cloudSync.pw = true; storageWrite([], [['pw', 1]]); await storageFlush(); return cloudPricesLate(); }).then(async x => { await w.f5(B); const y = await B.p.evaluate(() => cloudPricesLate()); await tick(B); return [x, y, await B.p.evaluate(() => cloudPricesLate())]; }), [true, true, false]);

    /* Битая строка на сервере (наследство v5.446): соседние правки доходят и до диска, номер заказа назван, Save с целой копией её чинит. */
    await srv.break('salesOrder', seed.a);
    await A.p.evaluate(id => { const r = storageCommand(() => { DB.customer.find(c => c.id === id).notes = 'next to it'; return true; }); if (!r.ok) throw new Error(r.error); }, seed.net);
    await tick(A); await tick(B); await tick(B);
    const no = await A.p.evaluate(id => salesRecord(id).businessNumber, seed.a);
    eq('рядом с битой строкой: правка пришла, заказ назван', await B.p.evaluate(id => [DB.customer.find(c => c.id === id).notes, cloudSync.warn, cloudSync.error], seed.net), ['next to it', 'Damaged on the server: ' + no + '. Save it again on a computer that has it.', '']);
    await w.f5(B); await tick(B);
    eq('после F5 правка на месте, заказ — прежняя копия', await B.p.evaluate(([c, a]) => [DB.customer.find(x => x.id === c).notes, salesOrderCommercialTotals(salesRecord(a)).grand], [seed.net, seed.a]), ['next to it', was.total]);
    const C = await page(); await C.p.reload(); await C.p.evaluate(() => storageReady); await C.p.exposeFunction('a8rpc', (fn, a) => srv.rpc(fn, a));
    const got = await C.p.evaluate(async id => { cloudRpc = (n, a) => window.a8rpc(n, a); cloudConfigSave({ url: 'https://audit.invalid', key: 'k', device: 'dev-c', session: { access: 'x', refresh: 'y', exp: Date.now() + 864e5, email: 'admin@glass-erp.test' } }); const r = await cloudDownload(); return [r, cloudSync.error, DB.salesOrder.map(o => o.id), cloudSync.warn]; }, seed.a);
    eq('новый компьютер: Download проходит без битого заказа и называет его', got, [true, '', [seed.d], 'Damaged on the server: ' + no + '. Save it again on a computer that has it.']);
    await C.c.close();
    await B.p.evaluate(id => { tab = 'sales'; salesOrderEdit(id); soDraft.notes = 'mended'; const r = salesOrderSave(); salesDraftDrop(false); return r; }, seed.a); await tick(B); await tick(A);
    eq('Save с целой копией починил строку на сервере', [JSON.parse(await row('salesOrder', seed.a)).notes, await A.p.evaluate(id => salesRecord(id).notes, seed.a), await total(seed.a)], ['mended', 'mended', was.total]);

    eq('ошибок на страницах нет', [A.errs, B.errs], [[], []]);
  } finally { await w.close(); }

  /* Версию программы на сервере поднимает любой вошедший (Б5): раньше — только администратор, и старые вкладки писали, пока он не откроет новую. */
  const s = await server([{ tbl: '_upload', id: 'state', data: JSON.stringify({ id: 'U1', done: true, ver: 5446 }), seq: 0 }]);
  try {
    await s.member(MAN, 'man@x.ca', ['production']);
    const ver = async () => JSON.parse((await s.row('_upload', 'state')).data), up = async v => { await s.rpc('erp_version', { v }, MAN); return (await ver()).ver; };
    eq('версию поднимает станция, только вверх и не на выдуманную', [await up(5447), await up(5440), await up(99999999), await ver()], [5447, 5447, 5447, { id: 'U1', ver: 5447, done: true }]);
  } finally { await s.close(); }
};
