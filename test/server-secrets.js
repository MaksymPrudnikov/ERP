/* Сервер и доступ по аудиту 22.12.2026: отпечатки паролей и PIN по правам (№20), предупреждения (№38). Сервер — настоящий SQL
   (schema.sql на PGlite); права цен, счётчики и служебные функции проверяет tools/supabase/check.sql. */
const { shopPcs } = require('./shop-pcs');
module.exports = async function ({ page, eq }) {
  console.log('server secrets');
  const MAN = '00000000-0000-0000-0000-0000000000c1', make = () => { oqReset(); const c = oqCustomer(), id = oqOrder(c); salesDraftDrop(); oqThrough(id, 'batched'); return { id }; };
  const w = await shopPcs(page, 2, make);
  try {
    const [A, B] = w.pcs, { srv, tick } = w;
    await A.p.evaluate(() => storageCommand(() => { const u = { name: 'Boss', no: 71, access: ['users'] }; userPasswordSet(u, 'boss-password'); userPinSet(u, '4321'); DB.user.push(u); normalizeUsers(); return true; }));
    await tick(A);
    const full = async () => { for (const id of await srv.ids('user')) { const u = JSON.parse((await srv.row('user', id)).data); if (u.name === 'Boss') return u; } };
    const was = await full();
    await B.p.exposeFunction('b9as', (fn, a) => srv.rpc(fn, a, MAN));
    const as = async sections => { await srv.member(MAN, 'man@x.ca', sections); await B.p.evaluate(() => { cloudRpc = (n, a) => window.b9as(n, a); cloudSync.rightsAt = 0; }); await tick(B); await tick(B);
      return B.p.evaluate(() => { const u = DB.user.find(x => x.name === 'Boss');
        stationPinError = ''; stationLoginNo = '71'; stationLoginStep = 'pin'; stationPin = '432'; let said = ''; const login = stationLogin; stationLogin = () => { said = 'in'; }; try { stationLoginKey('1'); } finally { stationLogin = login; }
        return [userHasPassword(u), userPasswordCheck(u, 'boss-password'), userPinCheck(u, '4321'), said || stationPinError]; }); };
    eq('№20: компьютер продаж — ни пароля, ни PIN; станция говорит, чего не хватает', await as(['sales', 'customers']), [true, false, false, 'This computer needs Production access']);
    eq('№20: станция — PIN работает, пароля нет', await as(['production']), [true, false, true, 'in']);
    eq('№20: с Users — как раньше', await as(['users']), [true, true, true, 'in']);
    eq('№20: права сузили — отпечатки с компьютера ушли', await as(['sales']), [true, false, false, 'This computer needs Production access']);
    eq('№20: на сервере пароль и PIN те же', await full(), was);
    const sql = require('fs').readFileSync(require('path').join(__dirname, '../tools/supabase/schema.sql'), 'utf8').match(/'schema', '([\d.]+)'/)[1];
    eq('№24: сервер со старым SQL — строка администратору; с этим — молчит', await A.p.evaluate(async sql => { tab = 'users'; const see = () => usersCloudSyncHTML().includes('data-cloud-schema'); cloudSync.rightsAt = 0; await cloudRightsCheck(); const now = see(); cloudSync.schema = ''; const old = see(); cloudSync.schema = CLOUD_SCHEMA; return [CLOUD_SCHEMA === sql, now, old]; }, sql), [true, false, true]);
    const warn = await A.p.evaluate(() => { const c = { changes: [{ tbl: 'orderEvent', id: 'OE-ab12', data: JSON.stringify({ id: 'OE-ab12', orderId: 'x', no: '76002' }) }, { tbl: 'salesOrder', id: 'x', data: JSON.stringify({ businessNumber: '76002' }) }] };
      cloudWarnNames(cloudRejectNames(c, {}), 'Changed on another computer'); return cloudSync.warn; });
    eq('№38: в предупреждении — номер заказа, один раз, без внутреннего ключа', warn, 'Changed on another computer: 76002. Server copy shown.');
    await w.f5(A); await tick(A);
    eq('№38: предупреждение пережило F5, по щелчку уходит', await A.p.evaluate(() => { const t = cloudSync.warn; storageCloudWarnHide(); return [t, cloudSync.warn, sessionStorage.getItem(CLOUD_WARN_KEY)]; }), [warn, '', null]);
  } finally { await w.close(); }
};
