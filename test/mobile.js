/* Телефон (владелец 30.11.2026: «лёгкий, комфортный, без проблем»; аудит Codex того же дня).
   Экран 390 × 844: ничего шире экрана; таблицы — строками (вариант A: тап раскрывает,
   спрятанные колонки парами, Open и ⋯); поиск над таблицей; панель More; кнопки окон и
   форм не под нижним меню; заказ по ширине экрана и «назад» спрашивает, как Close; заказ проще
   (строка № · MU · Qty · Width · Height · Shape, остальное по нажатию; поля 16 px); Shipping → Ready —
   Exact словом, Create packing slip внизу, вторая строчка;
   станция — только скан и меню ☰; камера только у скана станции: поддельное видео со штрихкодом стекла.
   На ПК (1400) таблица остаётся таблицей. */
module.exports = async function ({ page, eq }) {
  console.log('mobile');
  const t = await page(undefined, { width: 390, height: 844 });
  await require('./optimization-fixture')(t.p);
  const wide = () => t.p.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const inScroll = e => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowX) && p.scrollWidth > p.clientWidth) return true; } return false; };
    return { doc: document.documentElement.scrollWidth <= vw, out: [...document.querySelectorAll('#app *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > vw + 1 && getComputedStyle(e).position !== 'fixed' && !inScroll(e); }).length };
  });
  const fits = { doc: true, out: 0 };
  /* Центр кнопки получает касание: сверху в этой точке — она сама, а не нижнее меню. */
  const hits = sel => t.p.evaluate(sel => { const b = document.querySelector(sel); if (!b) return 'missing'; b.scrollIntoView({ block: 'end' }); const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && (e === b || b.contains(e)); }, sel);

  const ids = await t.p.evaluate(() => {
    oqReset(); const c = oqCustomer({ legalName: 'Harbour Windows Ltd' }), d = oqCustomer({ legalName: 'Maple Ridge Homes' });
    const a = oqOrder(c, { dueDate: '2026-12-03' }); salesDraftDrop(); const b = oqOrder(d, { dueDate: '2026-12-05' }); salesDraftDrop();
    salesListClearAll(); navGo('sales'); return [a, b].map(id => salesRecord(id).businessNumber);
  });

  /* --- Sales: строки вместо таблицы ------------------------------------ */
  const list = await t.p.evaluate(() => {
    const rows = [...document.querySelectorAll('#app tr.m-row')], r = rows.find(x => /Harbour/.test(x.textContent));
    const cell = m => { const td = r && r.querySelector(`td[data-m="${m}"]`); return td ? td.textContent.trim() : ''; };
    return { rows: rows.length, head: getComputedStyle(document.querySelector('#app table.m-table thead')).display, ini: r && r.querySelector('td.sl-check').dataset.ini,
      title: cell('title'), amount: /\$/.test(cell('amount')), status: !!cell('status'), id: cell('id').length > 0,
      hidden: r ? getComputedStyle(r.querySelector('td[data-label="PO"]')).display : '' };
  });
  eq('Sales на телефоне: заказы строками — заголовков колонок нет, кружок с инициалами, клиент, сумма, статус и номер; PO спрятан до тапа',
    list, { rows: 2, head: 'none', ini: 'HW', title: 'Harbour Windows Ltd', amount: true, status: true, id: true, hidden: 'none' });
  eq('Sales на телефоне: ничего шире экрана', await wide(), fits);
  await t.p.click('#app tr.m-row:has-text("Harbour") td[data-m="title"]');
  const open = await t.p.evaluate(() => { const r = document.querySelector('#app tr.m-row.m-open'); return r && { po: getComputedStyle(r.querySelector('td[data-label="PO"]')).display, open: !!r.querySelector('[data-m-open]'), more: !!r.querySelector('[data-m-more]') }; });
  eq('тап по строке раскрывает её: спрятанные колонки парами, кнопки Open и ⋯', open, { po: 'flex', open: true, more: true });
  await t.p.click('#app tr.m-row.m-open [data-m-more]');
  eq('⋯ — то же правое меню, что на ПК, шторкой снизу', await t.p.evaluate(() => { const m = document.querySelector('#app .sl-ctx'); return !!m && Math.round(m.getBoundingClientRect().bottom) === innerHeight; }), true);
  await t.p.evaluate(() => salesListCloseMenu());
  await t.p.evaluate(() => { window.mFindEl = document.querySelector('#app .m-find-input'); });
  await t.p.fill('#app .m-find-input', 'maple'); await t.p.waitForTimeout(400);
  const typing = await t.p.evaluate(() => ({ same: document.querySelector('#app .m-find-input') === window.mFindEl, rows: document.querySelectorAll('#app tr.m-row').length }));
  await t.p.press('#app .m-find-input', 'Enter'); await t.p.waitForTimeout(200);
  eq('поиск над таблицей: пока печатают — поле то же (клавиатура iPhone не прячется); Search — по любой видимой колонке', { typing,
    found: await t.p.evaluate(() => [...document.querySelectorAll('#app tr.m-row td[data-m="title"]')].map(x => x.textContent.trim())) }, { typing: { same: true, rows: 2 }, found: ['Maple Ridge Homes'] });
  await t.p.fill('#app .m-find-input', ''); await t.p.waitForTimeout(200);
  eq('очистили поиск — список сразу полный', await t.p.evaluate(() => document.querySelectorAll('#app tr.m-row').length), 2);

  /* --- Фильтр колонки: Apply и Clear не под нижним меню ---------------- */
  await t.p.selectOption('#app .m-find-filter', 'customer');
  eq('фильтр колонки — шторкой, Apply и Clear получают касание (меню не перекрывает)', {
    apply: await hits('#app .sl-menu [data-filter-apply], #app .sl-menu button.pri'),
    layer: await t.p.evaluate(() => getComputedStyle(document.querySelector('.main')).viewTransitionName)
  }, { apply: true, layer: 'none' });
  await t.p.evaluate(() => salesListCloseMenu());

  /* --- Нижнее меню: More ------------------------------------------------ */
  await t.p.click('#side .nav-more');
  const more = await t.p.evaluate(() => ({ sheet: document.querySelectorAll('#side .nav-sheet .nav-sheet-item').length > 3, tabs: [...document.querySelectorAll('#side > .nav-item:not(.nav-extra):not(.nav-more)')].every(b => b.getBoundingClientRect().width > 40) }));
  await t.p.click('#side .nav-sheet-item:has-text("Reports")');
  const after = await t.p.evaluate(() => ({ tab, sheet: !!document.querySelector('#side .nav-sheet'), label: document.querySelector('#side .nav-more').textContent.trim(), on: document.querySelector('#side .nav-more').classList.contains('on') }));
  eq('More — панель над вкладками, вкладки не сжимаются; выбранный раздел — на кнопке More', { more, after },
    { more: { sheet: true, tabs: true }, after: { tab: 'reports', sheet: false, label: 'Reports', on: true } });

  await t.p.evaluate(() => repNew());
  eq('Reports → + New: редактор в одну колонку, по ширине экрана', { cols: await t.p.evaluate(() => getComputedStyle(document.querySelector('.rep-app.rep-edit')).gridTemplateColumns.split(' ').length), fit: await wide() }, { cols: 1, fit: fits });
  await t.p.evaluate(() => { repDropDraft(); render(); });

  /* --- Finance: Save receipt над меню ------------------------------------ */
  await t.p.evaluate(() => { navGo('finance'); finNewReceipt(); });
  eq('Finance → New receipt: Save receipt получает касание (над нижним меню)', await hits('#app .fin-form-actions button.pri, #app .fin-form-actions button:last-child'), true);
  await t.p.evaluate(() => { finEdit = null; finDraft = null; navGo('sales'); });

  /* --- Заказ ------------------------------------------------------------- */
  await t.p.evaluate(num => salesOrderEdit(DB.salesOrder.find(o => o.businessNumber === num).id), ids[0]);
  eq('заказ на телефоне по ширине экрана', await wide(), fits);
  /* Заказ проще (владелец 30.11.2026): строка — № · MU · Qty · Width · Height · Shape, над строками
     только + Line; Priority · Delivery · Currency · Branch и редактор макета свёрнуты; поля 16 px. */
  const vis = e => getComputedStyle(e).display !== 'none';
  const ord = await t.p.evaluate(() => {
    const vis = e => getComputedStyle(e).display !== 'none', tr = document.querySelector('#app .sales-lines-table tbody tr[data-metrics-line-id]');
    return { cells: [...tr.cells].filter(vis).map(c => c.dataset.lineCol), head: [...document.querySelectorAll('#app .sales-lines-table thead th')].filter(vis).map(c => c.textContent.trim().toLowerCase()),
      tools: [...document.querySelectorAll('#app .sales-line-tools>*')].filter(vis).map(e => e.textContent.trim()),
      small: [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]),select,textarea')].filter(e => e.offsetWidth && parseFloat(getComputedStyle(e).fontSize) < 16).length,
      more: [...new Set([...document.querySelectorAll('#app .so-head>.so-more')].map(e => getComputedStyle(e).display))], builder: getComputedStyle(document.querySelector('#app .mu-builder')).display,
      bar: getComputedStyle(document.querySelector('#app .sales-editor-main')).position };
  });
  eq('заказ на телефоне: в строке № · MU · Qty · Width · Height · Shape, над строками только + Line; реквизиты и макет свёрнуты; поля не мельче 16 px (iPhone не приближает)', ord,
    { cells: ['num', 'mu', 'qty', 'width', 'height', 'shape'], head: ['#', 'mu', 'qty', 'width', 'height', 'shape'], tools: ['+ Line'], small: 0, more: ['none'], builder: 'none', bar: 'fixed' });
  await t.p.click('#app .so-more-btn'); const moreOpen = await t.p.evaluate(() => [...new Set([...document.querySelectorAll('#app .so-head>.so-more')].map(e => getComputedStyle(e).display))]);
  await t.p.click('#app .mu-tab.on'); const muOpen = await t.p.evaluate(() => getComputedStyle(document.querySelector('#app .mu-builder')).display);
  await t.p.click('#app .mu-tab.on'); const muShut = await t.p.evaluate(() => getComputedStyle(document.querySelector('#app .mu-builder')).display);
  await t.p.click('#app .sales-lines-table td[data-line-col="num"]');
  const lineOpen = await t.p.evaluate(() => { const r = document.querySelector('#app .sales-lines-table tr.m-line-open'); return !!r && { mark: !!r.querySelector('input.line-mark') && getComputedStyle(r.querySelector('td[data-line-col="mark"]')).display !== 'none', label: r.querySelector('td[data-line-col="mark"]').dataset.label }; });
  await t.p.evaluate(() => { render(); }); const kept = await t.p.evaluate(() => !!document.querySelector('#app .sales-lines-table tr.m-line-open'));
  await t.p.click('#app .sales-lines-table td[data-line-col="num"]'); const lineShut = await t.p.evaluate(() => !document.querySelector('#app .sales-lines-table tr.m-line-open'));
  eq('Details ▸ открывает реквизиты; нажатие на макет — его редактор, ещё раз — свернуть; нажатие на № — строка целиком (Mark с подписью), переживает перерисовку, ещё раз — свернуть',
    { moreOpen, muOpen, muShut, lineOpen, kept, lineShut }, { moreOpen: ['block'], muOpen: 'block', muShut: 'none', lineOpen: { mark: true, label: 'Mark' }, kept: true, lineShut: true });
  eq('Close и Save — полосой над меню, Save получает касание', await hits('#app .sales-editor-main [data-order-save]'), true);
  await t.p.evaluate(() => { soHeadMore = null; render(); });
  const back = await t.p.evaluate(async () => {
    soDraft.customerPo = 'PO-CHANGED'; render();
    history.back(); await new Promise(r => setTimeout(r, 300));
    return { still: !!soEdit, asks: !!salesDialog };
  });
  eq('«назад» телефона с несохранённым заказом — вопрос «сохранить?», как у Close, а не уход со страницы', back, { still: true, asks: true });
  const left = await t.p.evaluate(async () => {
    const i = salesDialog ? salesDialog.buttons.findIndex(b => /^Don.t (save|update)/.test(b.label)) : -1; if (i >= 0) salesDialogChoose(i);
    await new Promise(r => setTimeout(r, 300)); const r = { closed: !soEdit, stale: !!(history.state && history.state.gfOrder) };
    soEdit = null; soDraft = null; render(); return r;
  });
  eq('после «Don\'t save» заказ закрыт и его запись снята из истории: следующий «назад» не пропадает впустую', left, { closed: true, stale: false });

  eq('в поиске над таблицей камеры нет — только у поля скана станции', await t.p.evaluate(() => !!document.querySelector('#app .m-find') && !document.querySelector('#app .m-find button[aria-label*="camera" i]')), true);

  /* --- Shipping → Ready: режим словом, Create packing slip внизу, вторая строчка ---- */
  const ship = await t.p.evaluate(async () => {
    const c = oqCustomer({ legalName: 'Pine Docks' }), id = oqOrder(c); salesDraftDrop(); oqThrough(id, 'ready');
    navGo('shipping'); shippingTab = 'ready'; render();
    const m = document.querySelector('#app .shipping-match'), rows = [...document.querySelectorAll('#app tr.m-row')], r = rows.find(x => /Pine Docks/.test(x.textContent));
    const before = { bar: getComputedStyle(document.querySelector('#app .ps-create')).display, top: Math.round(r.getBoundingClientRect().top + scrollY), word: getComputedStyle(m, '::after').content };
    r.querySelector('td.sl-check input').click(); await new Promise(res => setTimeout(res, 50));
    const r2 = [...document.querySelectorAll('#app tr.m-row')].find(x => /Pine Docks/.test(x.textContent));
    const out = { word: before.word, sub: /^Line 1 · .+ · \d+ ready$/.test((r.querySelector('.m-sub') || {}).textContent || ''), before: before.bar,
      after: getComputedStyle(document.querySelector('#app .ps-create')).position, moved: Math.round(r2.getBoundingClientRect().top + scrollY) - before.top };
    shippingSelection.clear(); render(); return out;
  });
  eq('Shipping → Ready на телефоне: режим номера словом (Exact), под клиентом «Line 1 · размер · N ready»; отметил строку — Create packing slip полосой внизу, список не сдвинулся',
    ship, { word: '"Exact"', sub: true, before: 'none', after: 'fixed', moved: 0 });
  eq('Shipping на телефоне: ничего шире экрана', await wide(), fits);
  await t.p.evaluate(() => navGo('sales'));

  /* --- Станция: только скан, остальное в ☰ -------------------------------- */
  const st = await t.p.evaluate(() => {
    DB.user.push({ name: 'Phone Op', role: 'Shop', station: 'CUT', skills: [], pin: '0000' }); normalizeUsers();
    stationCode = 'CUT'; tab = 'station'; stationLogin(DB.user.find(u => u.name === 'Phone Op').viewProfileId); stationTab = 'queue'; render();
    const vis = s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
    const shut = { tabs: vis('.st-top .st-tabs'), exit: vis('.st-top .st-exit'), menu: vis('.st-top .st-menu-btn'), scan: vis('.st-top .st-topscan') };
    document.querySelector('.st-menu-btn').click();
    const openMenu = { open: !!document.querySelector('.st-top.st-menu-open'), tabs: vis('.st-top .st-tabs'), exit: vis('.st-top .st-exit') };
    [...document.querySelectorAll('.st-top .st-tabs button')].find(b => b.textContent.trim() === 'Board').click();
    return { shut, openMenu, picked: { tab: stationTab, open: !!document.querySelector('.st-top.st-menu-open') } };
  });
  eq('станция на телефоне: в шапке скан и ☰; в меню — вкладки и ERP; выбор пункта закрывает меню', st, {
    shut: { tabs: false, exit: false, menu: true, scan: true }, openMenu: { open: true, tabs: true, exit: true }, picked: { tab: 'board', open: false } });
  eq('станция на телефоне: ничего шире экрана', await wide(), fits);
  /* Камера станции: поддельное видео со штрихкодом стекла — номер уходит в скан, как со сканера. */
  const cam = await t.p.evaluate(async () => {
    const code = 'G-0009999', c = document.createElement('canvas'); c.width = 640; c.height = 480;
    const x = c.getContext('2d'), mods = barcode128Modules(code), k = 3, total = mods.reduce((a, b) => a + b, 0) * k;
    const draw = () => { x.fillStyle = '#eee'; x.fillRect(0, 0, 640, 480); let cx = (640 - total) / 2; x.fillStyle = '#111'; mods.forEach((w, i) => { if (i % 2 === 0) x.fillRect(cx, 180, w * k, 120); cx += w * k; }); };
    draw(); const timer = setInterval(draw, 100), stream = c.captureStream(10);
    if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true });
    navigator.mediaDevices.getUserMedia = async () => stream;
    stationTab = 'scan'; render();
    const btn = document.querySelector('[data-station-cam]'); if (!btn) return 'no button';
    const got = []; const was = stationSubmit; stationSubmit = v => { got.push(v); return was(v); };
    btn.click();
    for (let i = 0; i < 60 && !got.length; i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 400));
    const open = !!document.querySelector('.scan-cam'), note = (document.querySelector('.scan-cam-read') || {}).textContent || '';
    document.querySelector('.scan-cam-close').click(); stationSubmit = was;
    const r = { got, open, note: note.startsWith(code), stopped: stream.getVideoTracks().every(tr => tr.readyState === 'ended'), closed: !document.querySelector('.scan-cam') };
    /* Ушли со станции не крестиком (выход, Switch) — камера закрывается сама. */
    const s2 = c.captureStream(10); navigator.mediaDevices.getUserMedia = async () => s2;
    document.querySelector('[data-station-cam]').click(); await new Promise(res => setTimeout(res, 300));
    const opened = !!document.querySelector('.scan-cam'); tab = 'sales'; render();
    r.left = { opened, closed: !document.querySelector('.scan-cam'), stopped: s2.getVideoTracks().every(tr => tr.readyState === 'ended') };
    /* Доступ к камере запрещён: окно с «Camera blocked» не остаётся после ухода со станции. */
    tab = 'station'; render(); navigator.mediaDevices.getUserMedia = async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); };
    document.querySelector('[data-station-cam]').click(); await new Promise(res => setTimeout(res, 100));
    const blocked = ((document.querySelector('.scan-cam-read') || {}).textContent || '').startsWith('Camera blocked');
    tab = 'sales'; render(); r.denied = { blocked, closed: !document.querySelector('.scan-cam') };
    clearInterval(timer); tab = 'station'; render(); return r;
  });
  eq('📷 станции: штрихкод стекла с камеры уходит в скан, как со сканера; камера ждёт следующий; ✕ выключает камеру; ушли со станции — камера выключилась сразу, и при запрещённом доступе окно не осталось', cam,
    { got: ['G-0009999'], open: true, note: true, stopped: true, closed: true, left: { opened: true, closed: true, stopped: true }, denied: { blocked: true, closed: true } });
  eq('без ошибок страницы на телефоне', t.errs, []);
  await t.c.close();

  /* --- ПК: таблица остаётся таблицей ------------------------------------- */
  const d = await page(undefined, { width: 1400, height: 900 });
  await require('./optimization-fixture')(d.p);
  eq('ПК (1400): Sales — обычная таблица, строк-карточек и поиска телефона нет', await d.p.evaluate(() => {
    oqReset(); oqOrder(oqCustomer()); salesDraftDrop(); salesListClearAll(); navGo('sales');
    return { rows: document.querySelectorAll('#app tr.m-row').length, find: !!document.querySelector('.m-find'), head: getComputedStyle(document.querySelector('#app table.sl-table thead')).display, layer: getComputedStyle(document.querySelector('.main')).viewTransitionName };
  }), { rows: 0, find: false, head: 'table-header-group', layer: 'erp-main' });
  eq('ПК (1400): заказ как был — группы телефона не видны, реквизиты в шапке, строки таблицей, кнопки Close · Update · Documents в шапке', await d.p.evaluate(() => {
    salesOrderEdit(DB.salesOrder[0].id);
    return { main: getComputedStyle(document.querySelector('.sales-editor-main')).display, btn: getComputedStyle(document.querySelector('.so-more-btn')).display,
      more: [...new Set([...document.querySelectorAll('.so-head>.so-more')].map(e => getComputedStyle(e).display))], lines: getComputedStyle(document.querySelector('.sales-lines-table')).display,
      cells: [...document.querySelector('.sales-lines-table tbody tr[data-metrics-line-id]').cells].filter(c => getComputedStyle(c).display !== 'none').length > 8,
      acts: [...document.querySelectorAll('.sales-editor-actions button')].map(b => b.textContent.trim()).slice(0, 3) };
  }), { main: 'contents', btn: 'none', more: ['block'], lines: 'table', cells: true, acts: ['Close', 'Update', 'Documents'] });
  await d.c.close();
};
