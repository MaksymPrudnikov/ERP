/* Цех на нескольких компьютерах (аудит 24.11.2026, PR 1 «цех»): скан не
   теряется, правки не теряются в очереди, станция видит связь. Каждый
   сценарий — ошибка аудита, повторённая настоящим путём синхронизации
   (test/shop-pcs.js: склад cloud, cloudSyncTick, F5) против настоящего SQL
   сервера на PGlite. Имена — номера аудита (К1, В2, А1…). */
const { shopPcs } = require('./shop-pcs');

/* База: клиент и заказ в батче — 6 стёкол на станциях. */
const make = () => {
  oqReset(); const c = oqCustomer(); const id = oqOrder(c); salesDraftDrop(); oqThrough(id, 'batched');
  return { id, pieces: shopPieces().filter(x => x.o === id).map(x => x.k) };
};
const scans = x => x.p.evaluate(() => (DB.stationScan || []).filter(s => !s.undoneAt).map(s => s.piece).sort());
const live = async (srv, pieces) => {
  const out = [];
  for (const id of await srv.ids('stationScan')) { const r = await srv.row('stationScan', id); const s = r && JSON.parse(r.data); if (s && !s.undoneAt) out.push(s.piece); }
  return out.filter(p => !pieces || pieces.includes(p)).sort();
};
const save = (x, id, notes) => x.p.evaluate(([id, notes]) => { tab = 'sales'; salesOrderEdit(id); soDraft.notes = notes; const ok = salesOrderSave(); salesDraftDrop(); return ok; }, [id, notes]);

module.exports = async function ({ page, eq, ok }) {
  console.log('shop sync');
  const run = async (n, fn) => { const w = await shopPcs(page, n, make); try { await fn(w); } finally { await w.close(); } };

  /* К1: офис сохранил заказ, пока станция сканировала его стекло. */
  await run(2, async ({ pcs: [A, B], seed, srv, tick, quiet }) => {
    eq('К1: скан станции записан', (await B.p.evaluate(p => shopScan(p, 'Op B'), seed.pieces[0])).ok, true);
    eq('К1: офис сохранил тот же заказ', await save(A, seed.id, 'office note'), true);
    await tick(A); await tick(B); await quiet();
    eq('К1: скан не пропал после Save офиса — на сервере', await live(srv), [seed.pieces[0]]);
    eq('К1: … и на обоих компьютерах', [await scans(A), await scans(B)], [[seed.pieces[0]], [seed.pieces[0]]]);
    eq('К1: заметка офиса тоже на месте', JSON.parse((await srv.row('salesOrder', seed.id)).data).notes, 'office note');
    eq('К1: о скане, который удалось повторить, не предупреждают', await B.p.evaluate(() => cloudSync.warn), '');
  });

  /* К1: две станции сканируют разные стёкла одного батча в ту же минуту. */
  await run(3, async ({ pcs: [A, B, C], seed, srv, tick, quiet }) => {
    eq('К1: две станции — оба скана записаны', [(await B.p.evaluate(p => shopScan(p, 'Op B'), seed.pieces[0])).ok, (await C.p.evaluate(p => shopScan(p, 'Op C'), seed.pieces[1])).ok], [true, true]);
    await tick(B); await tick(C); await quiet();
    const want = [seed.pieces[0], seed.pieces[1]].sort();
    eq('К1: две станции на одном батче — оба скана на сервере', await live(srv), want);
    eq('К1: … и на всех компьютерах', [await scans(A), await scans(B), await scans(C)], [want, want, want]);
  });

  /* К1: станция без связи сделала 3 скана, офис тем временем сохранил заказ. */
  await run(3, async ({ pcs: [A, , C], seed, srv, tick, quiet }) => {
    C.offline = true;
    for (const p of seed.pieces.slice(0, 3)) await C.p.evaluate(p => shopScan(p, 'Op C'), p);
    eq('К1: офис сохранил заказ, пока станция без связи', await save(A, seed.id, 'office while offline'), true);
    await tick(A); await tick(C);
    C.offline = false; await quiet();
    eq('К1: все 3 скана без связи дошли до сервера', await live(srv), seed.pieces.slice(0, 3).sort());
  });

  /* В2: без входа на сервер после F5 правки не вставали в очередь. */
  await run(2, async ({ pcs: [, B], seed, srv, f5, quiet }) => {
    await B.p.evaluate(() => shopSession(false)); await f5(B);
    eq('В2: скан без входа записан', (await B.p.evaluate(p => shopScan(p, 'Op B'), seed.pieces[0])).ok, true);
    eq('В2: без входа очередь видна — 1 waiting', await B.p.evaluate(() => cloudSyncText()), 'Sign in to sync · 1 waiting');
    await f5(B);
    await B.p.evaluate(() => { shopSession(true); cloudSync.loaded = false; }); await quiet();
    eq('В2: после входа скан без входа ушёл на сервер (и пережил F5)', await live(srv), [seed.pieces[0]]);
  });

  /* А3: правка после F5 до первого такта синхронизации — второй F5 её терял. */
  await run(2, async ({ pcs: [, B], seed, srv, f5, quiet }) => {
    await f5(B);
    await B.p.evaluate(p => shopScan(p, 'Op B'), seed.pieces[0]);
    await B.p.evaluate(() => storageFlush()); await f5(B); await quiet();
    eq('А3: скан до первого такта пережил второй F5 и ушёл на сервер', await live(srv), [seed.pieces[0]]);
  });

  /* А1: после F5 новой сборки компьютер отправлял чужие сканы — Undo станции отклонялся. */
  await run(3, async ({ pcs: [, B, C], seed, srv, tick, f5, quiet }) => {
    const r = await B.p.evaluate(p => shopScan(p, 'Op B'), seed.pieces[0]);
    await quiet();
    await C.p.evaluate(() => storageIdbMetaPut('build', 'old-build')); await f5(C);
    eq('А1: F5 новой сборки не делает чужие сканы изменёнными', await C.p.evaluate(() => storageDiff(DB).filter(c => c.tbl === 'stationScan').length), 0);
    await tick(C);
    eq('А1: Undo станции записан', !!(await B.p.evaluate(id => stationUndo(id, { name: 'Op B' }), r.id)).ok, true);
    await tick(B); await quiet();
    eq('А1: Undo станции дошёл до сервера', await live(srv), []);
    eq('А1: … и на компьютере, сделавшем F5', await scans(C), []);
  });

  /* А2: сразу после входа номер скана брался из своего счётчика и совпадал с номером из блока. */
  await run(2, async ({ pcs: [, B], seed, srv, tick, quiet }) => {
    const ids = [];
    ids.push((await B.p.evaluate(p => shopScan(p, 'Op B'), seed.pieces[0])).id); await tick(B);
    await B.p.evaluate(() => { shopSession(false); shopSession(true); cloudSync.loaded = false; });
    ids.push((await B.p.evaluate(p => shopScan(p, 'Op B'), seed.pieces[1])).id); await tick(B);
    ids.push((await B.p.evaluate(p => shopScan(p, 'Op B'), seed.pieces[2])).id); await quiet();
    eq('А2: номера сканов после входа не повторяются', new Set(ids).size, 3);
    eq('А2: журнал сканов на сервере — строками, а не одной записью «*»', (await srv.ids('stationScan')).includes('*'), false);
    eq('А2: все 3 скана на сервере', await live(srv), seed.pieces.slice(0, 3).sort());
  });

  /* Т1: порядок сканов для Undo — по маршруту, а не по номеру из блока своего компьютера. */
  await run(3, async ({ pcs: [, B, C], seed, tick, quiet }) => {
    const p = seed.pieces[0];
    const first = await C.p.evaluate(p => shopScan(p, 'Op C'), p); await tick(C); await tick(B);
    const second = await B.p.evaluate(p => shopScan(p, 'Op B'), p); await tick(B); await quiet();
    ok('Т1: номер второго скана меньше первого (блоки разных ПК)', +second.id.slice(3) < +first.id.slice(3), [first.id, second.id]);
    eq('Т1: отменить первый скан, когда стекло прошло дальше, нельзя', (await C.p.evaluate(id => stationUndo(id, { name: 'Op C' }), first.id)).error, 'Glass has moved on — undo the later scan first.');
    eq('Т1: последний скан отменяется', !!(await B.p.evaluate(id => stationUndo(id, { name: 'Op B' }), second.id)).ok, true);
  });

  /* С2: команда, которую сервер раз за разом не принимает, не держит очередь. Не подходят данные — отклонена, как
     конфликт; не справился сервер (timeout) — отложена и повторится, работа не пропадает (аудит 22.12.2026, №1). */
  const po = (x, id, v) => x.p.evaluate(([id, v]) => storageCommand(() => { DB.salesOrder.find(o => o.id === id).customerPo = v; return true; }, { salesOrder: [id] }).ok, [id, v]);
  const poAt = async (srv, id) => JSON.parse((await srv.row('salesOrder', id)).data).customerPo;
  const see = (x, id) => x.p.evaluate(id => ({ po: DB.salesOrder.find(o => o.id === id).customerPo, text: cloudSyncText() }), id);
  await run(2, async ({ pcs: [, B], seed, srv, tick }) => {
    const add = name => B.p.evaluate(name => { const c = oqCustomer({ legalName: name }); return c.id || c; }, name);
    await po(B, seed.id, 'PO-SLOW'); const cust = await add('After Slow'); let msg = 'canceling statement due to statement timeout';
    const first = await B.p.evaluate(() => cloudSync.out[0].id);
    B.err = (fn, a) => fn === 'erp_apply' && a.command_id === first ? msg : '';
    for (let i = 0; i < 4; i++) await tick(B);
    eq('С2: очередь не стоит за командой, с которой сервер не справился', !!(await srv.row('customer', cust)), true);
    eq('С2: … а сама она ждёт, правка на месте', await see(B, seed.id), { po: 'PO-SLOW', text: '1 waiting · will retry' });
    B.err = null; await tick(B);
    eq('С2: повтор — не раньше CLOUD_HOLD_MS', (await see(B, seed.id)).text, '1 waiting · will retry');
    await B.p.evaluate(() => { cloudSync.out.forEach(c => { c.hold.at -= CLOUD_HOLD_MS; }); }); await tick(B);
    eq('С2: повторена — на сервере', [await poAt(srv, seed.id), (await see(B, seed.id)).text], ['PO-SLOW', 'Synced']);
    await po(B, seed.id, 'PO-BAD'); msg = 'Bad document number.';
    B.err = fn => fn === 'erp_apply' ? msg : ''; for (let i = 0; i < 4; i++) await tick(B); B.err = null;
    eq('С2: данные не подходят — отклонена, серверная копия', await see(B, seed.id), { po: 'PO-SLOW', text: 'Synced' });
  });

  /* №1 (аудит 22.12.2026): на сервере кончилось место или он не отвечает — работа ждёт на компьютере, а не стирается. */
  for (const [msg, text] of [['cannot execute INSERT in a read-only transaction', 'Server is full'], ['Server error 503', 'Server is busy']]) await run(1, async ({ pcs: [A], seed, srv, tick }) => {
    A.err = fn => fn === 'erp_apply' ? msg : '';
    await po(A, seed.id, 'PO-KEEP'); const cust = await A.p.evaluate(() => { const c = oqCustomer({ legalName: 'Keep Me' }); return c.id || c; });
    for (let i = 0; i < 8; i++) await tick(A);
    eq('№1: ' + text + ' — правка и новый клиент на месте', [(await see(A, seed.id)), await A.p.evaluate(id => !!DB.customer.find(c => c.id === id), cust)], [{ po: 'PO-KEEP', text: text + ' · 2 waiting' }, true]);
    const bar = await A.p.evaluate(() => { afterRender(); const el = document.getElementById('storageAlert'); return el && !el.hidden ? el.textContent : ''; });
    eq('№1: … полоса сверху — только когда нет места', bar, text === 'Server is full' ? 'Server is full. 2 changes wait on this computer. Tell admin.' : '');
    A.err = null; await tick(A);
    eq('№1: … сервер снова пишет — всё на нём', [await poAt(srv, seed.id), !!(await srv.row('customer', cust)), (await see(A, seed.id)).text], ['PO-KEEP', true, 'Synced']);
  });

  /* Причину отказа различают код Postgres и HTTP (cloudFetch), а не только текст; ошибка самой программы видна как есть. */
  await run(1, async ({ pcs: [A], tick }) => {
    const kinds = await A.p.evaluate(() => [['x', '25006', 405], ['x', '53100', 503], ['x', '57014', 500], ['x', 'P0001', 400], ['x', '42501', 403], ['x', '', 502], ['x', '', 429], ['x', '', 413], ['No connection to the server.']].map(([m, code, status]) => cloudErrorKind(Object.assign(new Error(m), { code, status }))));
    eq('№1: вид ошибки сервера', kinds, ['down', 'down', 'hold', 'data', 'wait', 'down', 'down', 'data', 'wait']);
    const f = await A.p.evaluate(async () => { cloudConfigSave(Object.assign(cloudConfig(), { url: 'https://audit.invalid' })); const real = window.fetch; window.fetch = async () => ({ ok: false, status: 405, json: async () => ({ code: '25006', message: 'cannot execute INSERT in a read-only transaction' }) }); let e; try { await cloudFetch('/rest/v1/rpc/erp_apply', {}); } catch (x) { e = x; } window.fetch = real; return [e.code, e.status, cloudErrorKind(e), cloudDownText(e)]; });
    eq('№1: … cloudFetch передаёт код', f, ['25006', 405, 'down', 'Server is full']);
    A.err = fn => fn === 'erp_whoami' ? 'x is not a function' : ''; await A.p.evaluate(() => { cloudSync.rightsAt = 0; }); await tick(A);
    eq('№1: … ошибка программы — своим текстом, не «Server is busy»', await A.p.evaluate(() => cloudSyncText()), 'x is not a function');
  });

  /* №2: правка в тот миг, когда после F5 читается очередь, оставалась отложенной при «Synced», а следующий F5 писал её —
     старую — поверх новой. */
  await run(2, async ({ pcs: [A, B], seed, srv, tick, f5 }) => {
    await f5(A);
    await A.p.evaluate(async id => {
      const real = storageIdbCloudHead; let n = 0;
      storageIdbCloudHead = function () { const p = real(); if (!n++) storageCommand(() => { DB.salesOrder.find(o => o.id === id).customerPo = 'PO-1-OLD'; return true; }, { salesOrder: [id] }); return p; };
      await cloudSyncTick(); storageIdbCloudHead = real; await storageFlush();
    }, seed.id);
    await tick(A);
    eq('№2: правка в миг чтения очереди ушла на сервер', await poAt(srv, seed.id), 'PO-1-OLD');
    await po(A, seed.id, 'PO-2-NEW'); await tick(A); await f5(A); await tick(A); await tick(B); await tick(A);
    eq('№2: после F5 старая не вернулась поверх новой', [await poAt(srv, seed.id), (await see(A, seed.id)).po, (await see(B, seed.id)).po], ['PO-2-NEW', 'PO-2-NEW', 'PO-2-NEW']);
  });

  /* №3: первая из двух правок отклонена, связь пропала, F5 — вторая уходила целой старой строкой и стирала правку A. */
  await run(2, async ({ pcs: [A, B], seed, srv, tick, f5, quiet }) => {
    const note = v => B.p.evaluate(([id, v]) => storageCommand(() => { DB.salesOrder.find(o => o.id === id).notes = v; return true; }, { salesOrder: [id] }).ok, [seed.id, v]);
    B.offline = true; await note('B-1'); await note('B-2'); await B.p.evaluate(() => storageFlush());
    await po(A, seed.id, 'PO-FROM-A'); await tick(A);
    B.offline = false; let gets = 0; B.err = (fn, a) => fn === 'erp_get' && a.keys.length > 1 && gets++ >= 1 ? 'No connection to the server.' : '';
    await tick(B); eq('№3: первая отклонена, вторая не ушла', (await see(B, seed.id)).text, 'Offline · 1 waiting');
    await f5(B); B.err = null; await tick(B); await quiet();
    eq('№3: после F5 правка другого компьютера цела', [await poAt(srv, seed.id), (await see(A, seed.id)).po, (await see(B, seed.id)).po], ['PO-FROM-A', 'PO-FROM-A', 'PO-FROM-A']);
    eq('№3: память об отказе кончилась вместе с очередью', await B.p.evaluate(async () => [cloudSync.lost.size, (await storageIdbCloudHead()).keys.includes('lost')]), [0, false]);
  });

  /* №4: оплату внёс бухгалтер, связи не было; за тем же компьютером вошёл продавец без Finance. */
  {
    const SALES = '00000000-0000-0000-0000-0000000000b7', FIN = '00000000-0000-0000-0000-0000000000b8';
    const who = { 'sales@x.ca': SALES, 'fin@x.ca': FIN };
    const setup = async ({ pcs: [A], srv, tick }) => {
      await A.p.evaluate(() => storageCommand(() => { DB.user.push({ name: 'Ann Finance', email: 'fin@x.ca', access: ['finance'] }); normalizeUsers(); return true; })); await tick(A);
      await srv.member(SALES, 'sales@x.ca', ['sales', 'customers']); await srv.member(FIN, 'fin@x.ca', ['sales', 'customers', 'finance']);
      await A.p.exposeFunction('a8as', (fn, a, email) => { if (A.offline) return Promise.reject(new Error('No connection to the server.')); return srv.rpc(fn, a, who[email]); });
      await A.p.evaluate(() => {
        cloudRpc = (n, a) => window.a8as(n, a, cloudWho());
        cloudFetch = async (path, b) => ({ access_token: 'x', refresh_token: 'r-' + b.email, expires_in: 3600, user: { email: b.email } });
        const c = cloudConfig(); c.session.email = 'fin@x.ca'; cloudConfigSave(c);
      });
    };
    const pay = A => A.p.evaluate(() => { const r = finPersist(() => finSaveReceiptRecord({ customerId: DB.salesOrder[0].customerId, date: finToday(), method: 'cheque', currency: 'CAD', amount: 5000, allocations: [] })); return r.ok; });
    const login = (A, email) => A.p.evaluate(email => cloudLogin(email, 'pw'), email);
    await run(1, async w => {
      const [A] = w.pcs; await setup(w); await w.tick(A);
      A.offline = true; eq('№4: оплата внесена без связи', await pay(A), true); await w.tick(A);
      await A.p.evaluate(() => { CLOUD_BEFORE_MS = 300; const c = cloudConfig(); c.session.email = 'sales@x.ca'; cloudConfigSave(c); cloudSync.loaded = false; });
      A.offline = false; await w.tick(A); await w.tick(A);
      eq('№4: вошёл продавец — оплата ждёт бухгалтера', [await w.srv.count('receipt'), await A.p.evaluate(() => cloudSyncText())], [0, '1 waiting for Ann Finance']);
      await po(A, w.seed.id, 'PO-SALES'); await w.tick(A);
      eq('№4: … а правки продавца идут', await poAt(w.srv, w.seed.id), 'PO-SALES');
      await w.f5(A); await A.p.evaluate(() => { cloudRpc = (n, a) => window.a8as(n, a, cloudWho()); const c = cloudConfig(); c.session.email = 'fin@x.ca'; cloudConfigSave(c); cloudSync.loaded = false; cloudSync.rightsAt = 0; });
      await w.tick(A); await w.tick(A);
      eq('№4: бухгалтер вернулся — оплата на сервере и на компьютере', [await w.srv.count('receipt'), await A.p.evaluate(() => [DB.receipt.length, cloudSyncText()])], [1, [1, 'Synced']]);
    });
    await run(1, async w => {
      const [A] = w.pcs; await setup(w); await w.tick(A);
      eq('№4: оплата внесена, ещё не ушла', await pay(A), true); await login(A, 'sales@x.ca');
      eq('№4: перед входом продавца очередь ушла под входом бухгалтера', [await w.srv.count('receipt'), await A.p.evaluate(() => cloudWho())], [1, 'sales@x.ca']);
    });
  }

  /* №5 (аудит 22.12.2026): заказ не пришёл (связь оборвалась между порциями) или закрыт этому человеку — старт программы
     считал его чертежи и номера стёкол ничьими и стирал их на сервере, у всего цеха. */
  await run(2, async ({ pcs: [, B], seed, srv, tick, f5, quiet }) => {
    const n = async () => [await srv.count('shapeDef'), await srv.count('glassPiece'), await srv.count('glassUnitId')], was = await n();
    await B.p.evaluate(async id => { storageApplyRecords([{ tbl: 'salesOrder', id, del: true }]); storageWrite([{ tbl: 'salesOrder', id, del: true }]); await storageFlush(); await storageIdbMetaPut('build', 'old'); await storageIdbMetaPut('counted', 'old'); }, seed.id);
    await f5(B); await tick(B); await B.p.evaluate(() => storageSweep()); await quiet();
    ok('№5: в базе есть чертежи и номера', was.every(x => x > 0), was);
    eq('№5: старт без заказа ничего не удалил на сервере', await n(), was);
    eq('№5: … и здесь чертежи на месте', await B.p.evaluate(() => DB.shapeDef.length > 0 && DB.glassPiece.length > 0), true);
  });
  await run(2, async ({ pcs: [A, B], seed, srv, tick }) => {
    const shapes = () => srv.count('shapeDef'), was = await shapes();
    const q = await A.p.evaluate(() => { const id = oqOrder(DB.customer[0], { kind: 'quote' }); salesDraftDrop(); return id; }); await tick(A); await tick(B);
    ok('№5: чертежи новой квоты на сервере', await shapes() > was);
    await A.p.evaluate(id => { window.confirm = () => true; salesQuoteDeleteGroup(salesRecord(id)); }, q); await tick(A); await tick(B);
    eq('№5: удалили квоту здесь — её чертежи убраны', [await shapes(), await B.p.evaluate(() => DB.shapeDef.length)], [was, was]);
    await A.p.evaluate(id => { tab = 'sales'; salesOrderEdit(id); const l = soDraft.lines[1].id; soDraft.lines = soDraft.lines.filter(x => x.id !== l); salesOrderSave(); salesDraftDrop(); }, seed.id); await tick(A);
    ok('№5: убрали строку заказа — её чертёж убран', await shapes() < was, [await shapes(), was]);
  });

  /* №22: вкладка со старой версией не отправляет строки без новых граф, а просит Reload. */
  await run(2, async ({ pcs: [A, B], seed, srv, tick, f5 }) => {
    const ver = async () => JSON.parse((await srv.row('_upload', 'state')).data).ver, bar = x => x.p.evaluate(() => { afterRender(); const el = document.getElementById('storageAlert'); return el && !el.hidden ? el.textContent : ''; });
    await po(B, seed.id, 'PO-B1'); await tick(B); const my = await B.p.evaluate(() => cloudAppVersion());
    ok('№22: версия программы известна', my >= 5412, my); eq('№22: отметка на сервере поднята', await ver(), my);
    await tick(A); await A.p.evaluate(() => { ERP_VERSION = 99999; }); await po(A, seed.id, 'PO-NEW'); await tick(A); await tick(A);
    eq('№22: новая версия подняла отметку и пишет', [await ver(), await poAt(srv, seed.id)], [99999, 'PO-NEW']);
    const c = await B.p.evaluate(() => oqCustomer({ legalName: 'Old Tab', code: 'OT-1' }).id); await tick(B); await tick(B);
    eq('№22: старая вкладка не отправляет и просит Reload', [!!(await srv.row('customer', c)), await B.p.evaluate(() => cloudSyncText()), await bar(B)], [false, 'New version · Reload · 1 waiting', 'A new version is out. Reload to sync.Reload']);
    await f5(B); await tick(B); await tick(B);
    eq('№22: перезагрузили — правка ушла, не застряла и на прежней версии', [!!(await srv.row('customer', c)), await B.p.evaluate(() => cloudSyncText())], [true, 'Synced']);
  });

  /* №24: порядок «Если с сервером беда» из руководства Users: Export → новый пустой сервер → Import → Upload → Download. */
  await run(1, async ({ pcs: [A], seed, tick }) => {
    await A.p.evaluate(p => shopScan(p, 'Op'), seed.pieces[0]); await tick(A);
    /* Содержание строк, а не порядок полей: команда дописывает поле в конец, Import складывает их по схеме. */
    const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((m, k) => (m[k] = canon(v[k]), m), {}) : v;
    const rows = async x => (await x.p.evaluate(() => [...storageBase].filter(([t]) => t !== '_meta' && t !== 'authEvent').flatMap(([t, m]) => [...m].map(([id, r]) => [t, id, r.t])))).map(([t, id, j]) => t + '|' + id + '|' + JSON.stringify(canon(JSON.parse(j)))).sort();
    const file = await A.p.evaluate(async () => new Blob(storageExportParts(await storageColdAll(), await storageIdbArchiveAll())).text()), was = await rows(A);
    const srv2 = await require('./cloud-server')([]), open = async i => {
      const x = await page(); await x.p.exposeFunction('a9rpc', (fn, a) => srv2.rpc(fn, a));
      await x.p.evaluate(i => { window.confirm = () => true; window.GF_CLOUD_MANUAL = true; cloudRpc = (n, a) => window.a9rpc(n, a); cloudConfigSave({ url: 'https://new.invalid', key: 'k', device: 'n' + i, session: { access: 'x', refresh: 'y', exp: Date.now() + 864e5, email: 'admin@glass-erp.test' } }); }, i);
      return x;
    };
    const C = await open(1), D = await open(2);
    const up = await C.p.evaluate(async t => { await storageImportFile(new File([t], 'copy.ndjson')); await storageFlush(); const ok = await cloudUpload(); return [ok, cloudSync.error]; }, file);
    const down = await D.p.evaluate(async () => { const ok = await cloudDownload(); await storageFlush(); return [ok, cloudSync.error, cloudSyncText()]; });
    eq('№24: копия загружена на новый сервер, второй компьютер её скачал', [up, down], [[true, ''], [true, '', 'Synced']]);
    const c = await rows(C), d = await rows(D), diff = (a, b) => a.filter(x => !b.includes(x)).map(x => x.slice(0, 400));
    eq('№24: … строки те же, что были: пропали / появились', [diff(was, c).slice(0, 5), diff(c, was).slice(0, 5), diff(c, d).slice(0, 5), diff(d, c).slice(0, 5)], [[], [], [], []]);
    await C.c.close(); await D.c.close(); await srv2.close();
  });

  /* №23: клиента удалили на одном компьютере, на другом ему в это время сделали заказ. */
  await run(2, async ({ pcs: [A, B], srv, tick, quiet }) => {
    const c = await A.p.evaluate(() => { const x = oqCustomer({ legalName: 'Twice Ltd', code: 'TW-1' }); return x.id; }); await tick(A); await tick(B);
    B.offline = true; const o = await B.p.evaluate(id => { const n = oqOrder(DB.customer.find(x => x.id === id)); salesDraftDrop(); return n; }, c);
    await A.p.evaluate(id => { window.confirm = () => true; customerDelete(id); }, c); await tick(A);
    eq('№23: удалён на сервере', !!(await srv.row('customer', c)), false);
    B.offline = false; await quiet();
    eq('№23: у клиента есть заказ — карточка вернулась всем', [!!(await srv.row('customer', c)), ...(await Promise.all([A, B].map(x => x.p.evaluate(([c, o]) => !!DB.customer.find(x => x.id === c) && salesRecord(o).customerId === c, [c, o]))))], [true, true, true]);
    eq('№23: … об этом сказано', await B.p.evaluate(() => cloudSync.warn), 'Twice Ltd: deleted on another computer, kept here — has orders.');
  });

  /* А4: отклонено несколько команд — предупреждение называет все, а не последнюю. */
  await run(2, async ({ pcs: [A, B], srv, tick }) => {
    const ids = await A.p.evaluate(() => { const c = DB.customer[0]; const a = oqOrder(c); salesDraftDrop(); const b = oqOrder(c); salesDraftDrop(); return [a, b]; });
    await tick(A); await tick(B);
    const nums = await A.p.evaluate(ids => ids.map(id => salesRecord(id).businessNumber), ids);
    for (const id of ids) await save(A, id, 'A');
    for (const id of ids) await save(B, id, 'B');
    await tick(A); await tick(B);
    const w = await B.p.evaluate(() => cloudSync.warn);
    eq('А4: предупреждение называет оба отклонённых заказа', nums.every(n => w.includes(n)), true);
  });

  /* С1: зависший запрос к серверу кончается сам — синхронизация не встаёт до F5. */
  {
    const { p, c } = await page();
    const r = await p.evaluate(async () => {
      cloudConfigSave({ url: 'https://audit.invalid', key: 'k' });
      window.fetch = () => new Promise(() => {}); CLOUD_FETCH_MS = 200;
      const t = Date.now(); let e = '';
      try { await cloudFetch('/rest/v1/rpc/erp_whoami', {}); } catch (x) { e = x.message; }
      return { e, fast: Date.now() - t < 3000 };
    });
    eq('С1: зависший запрос кончается сам — «No connection»', r, { e: 'No connection to the server.', fast: true });
    await c.close();
  }

  /* А5: Convert квоты сразу выдаёт номера стёкол заказа. */
  {
    const { p, c } = await page();
    await require('./optimization-fixture')(p);
    const r = await p.evaluate(() => {
      oqReset(); const cu = oqCustomer(); const q = oqOrder(cu, { kind: 'quote' }); salesDraftDrop();
      salesConvertQuoteRecord(q, 'PO-A5'); const o = DB.salesOrder.find(x => x.fromQuoteId === q); salesDraftDrop();
      const mine = DB.glassPiece.filter(r => r.key.startsWith(o.id + '|'));
      const saved = storageBase.get('glassPiece');
      return { n: mine.reduce((n, r) => n + r.ids.filter(Boolean).length, 0), saved: mine.every(r => saved && saved.has(r.key)) };
    });
    eq('А5: Convert выдал номера всем стёклам и записал их', r, { n: 6, saved: true });
    await c.close();
  }

  /* К2: станция видит связь с сервером и сканы, которые не удалось записать. */
  await run(2, async ({ pcs: [, B], seed, tick }) => {
    await B.p.evaluate(() => { stationCode = 'CUT'; tab = 'station'; DB.user = DB.user.filter(u => u.name !== 'Op'); DB.user.push({ name: 'Op', role: 'Shop', station: 'CUT', skills: [], pin: '0000' }); normalizeUsers(); stationLogin(DB.user[DB.user.length - 1].viewProfileId); render(); });
    const chip = () => B.p.evaluate(() => { const el = document.querySelector('[data-station-sync]'); return el ? el.textContent.trim() : null; });
    await tick(B);
    eq('К2: на станции виден статус сервера', await chip(), 'Synced');
    B.offline = true; await B.p.evaluate(p => shopScan(p, 'Op'), seed.pieces[0]); await tick(B);
    eq('К2: без связи станция пишет «Offline» и сколько ждёт', await chip(), 'Offline · 1');
    B.offline = false; await tick(B);
    eq('К2: связь вернулась — снова Synced', await chip(), 'Synced');
    await B.p.evaluate(() => { cloudSync.scanFail = [{ piece: 'G-0000001', station: 'CUT', at: new Date().toISOString(), why: 'Glass has moved on' }]; afterRender(); });
    const bar = await B.p.evaluate(() => { const el = document.getElementById('storageAlert'); return el && !el.hidden ? el.textContent : ''; });
    ok('К2: скан, который не удалось записать, — полоса с номером стекла', /G-0000001/.test(bar) && /Scan again/i.test(bar), bar);
  });
};
