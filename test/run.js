#!/usr/bin/env node
/* =====================================================================
   test/run.js — регрессионные тесты модулей и оболочки.
   Запуск:  node test/run.js
   Проверяет ГЕОМЕТРИЮ (Shape/Muntin) на эталонных числах из порта v4.5
   плюс устойчивость оболочки к битым данным.
   Если правишь модуль и число здесь поехало — ты сломал перенос.
   ===================================================================== */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const EXE = process.env.CHROME_PATH || undefined;
const TARGET = process.env.TARGET === 'dist'
  ? 'file://' + path.join(ROOT, 'dist/GLASS_ERP.html')
  : 'file://' + path.join(ROOT, 'src/index.html');

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : `\n         got  ${JSON.stringify(got)}\n         want ${JSON.stringify(want)}`));
};
const ok = (name, cond, info) => eq(name, cond ? true : (info || false), true);

(async () => {
  console.log('target:', TARGET);

  /* --- 0. язык интерфейса: статическая проверка исходников ----------
     Тест «EN без русского остатка» ходит по текстовым узлам внутри #app и
     поэтому НЕ видит alert/confirm — их вообще нет в DOM. Именно там русский
     и оставался в английском интерфейсе. Проверяем исходники напрямую. */
  {
    console.log('язык интерфейса');
    const walk = (dir, out = []) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        e.isDirectory() ? walk(p, out) : (p.endsWith('.js') && out.push(p));
      }
      return out;
    };
    const cyr = /[А-яЁё]/, leaks = [];
    for (const f of walk(path.join(ROOT, 'src'))) {
      const src = fs.readFileSync(f, 'utf8');
      const re = /(?:alert|confirm)\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g;
      let m;
      while ((m = re.exec(src))) if (cyr.test(m[2])) leaks.push(path.relative(ROOT, f) + ': ' + m[2].slice(0, 40));
    }
    eq('в alert/confirm нет русского текста', leaks, []);
    /* Текст исключения уезжает пользователю через alert('...: '+e.message) —
       та же утечка, что и в диалогах, только через неудачный импорт. В DOM их
       тоже нет, поэтому проверка статическая. */
    const throwLeaks = [];
    for (const f of walk(path.join(ROOT, 'src'))) {
      const src = fs.readFileSync(f, 'utf8');
      src.split('throw new Error(').slice(1).forEach(chunk => {
        const stmt = chunk.split(');')[0];
        if (cyr.test(stmt)) throwLeaks.push(path.relative(ROOT, f) + ': ' + stmt.slice(0, 40));
      });
    }
    eq('в текстах ошибок нет русского', throwLeaks, []);
    /* Раздел 11 схемы: словарь не вычищают — его УДАЛЯЮТ. Пока прослойка
       есть, новый экран можно написать по-русски, и он «почти работает»:
       переведётся то, что попало в словарь. Ровно так русский и остался
       в Catalogues. Проверяем не качество перевода, а отсутствие самой
       возможности: нет файла, нет LANG, нет вызовов tx/applyLang. */
    ok('словарь интерфейса удалён', !fs.existsSync(path.join(ROOT, 'src/erp/i18n.js')));
    const langLeaks = [];
    walk(path.join(ROOT, 'src')).forEach(f => {
      const src = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      if (/\bLANG\b|\bapplyLang\s*\(|\bsetLang\s*\(|(?<![A-Za-z0-9_.])tx\s*\(/.test(src)) langLeaks.push(path.relative(ROOT, f));
    });
    eq('в коде не осталось языкового слоя', langLeaks, []);
    const shell2 = fs.readFileSync(path.join(ROOT, 'src/shell.html'), 'utf8');
    ok('в шапке нет переключателя RU / EN', !/lang-switch|langRu|langEn/.test(shell2));
    /* Модули — один общий скрипт: функция, объявленная второй раз, молча
       заменяет первую (аудит Codex 09.11.2026, F03). */
    const seenFn = new Map(), dupFn = [];
    /* src/vendor/ — чужая библиотека целиком в своём замыкании (jsQR): её внутренние
       функции стоят с начала строки, но наружу не выходят. */
    require(path.join(ROOT, 'build/manifest.json')).scripts.filter(f => !f.startsWith('src/vendor/')).forEach(f => {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of src.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)) {
        if (seenFn.has(m[1])) dupFn.push(m[1] + ': ' + seenFn.get(m[1]) + ' · ' + f); else seenFn.set(m[1], f);
      }
    });
    eq('функция верхнего уровня объявлена один раз', dupFn, []);
  }
  const b = await chromium.launch(EXE ? { executablePath: EXE } : {});

  /* Вход в офис по PIN (erp/signin) проверяет test/order-log.js; остальным
     тестам экран «Who is working?» не нужен. */
  /* База — записи в IndexedDB (erp/storage-records), запись идёт в фоне.
     Тесты смотрят на то, что ушло в базу (опорное состояние storageBase), и
     ломают запись подменой storageWrite — она отказывает синхронно, как
     прежде localStorage.setItem. */
  const storageHelpers = () => {
    window.testStoredState = () => {
      const out = {};
      storageBase.forEach((m, tbl) => { if (tbl === '_meta') m.forEach((x, k) => { out[k] = JSON.parse(x.t); }); else out[tbl] = storageBaseRows(tbl); });
      Object.keys(DEFAULT).forEach(k => { if (Array.isArray(DEFAULT[k]) && !(k in out)) out[k] = []; });
      return Object.keys(out).sort().reduce((o, k) => (o[k] = out[k], o), {});
    };
    window.testStoredText = () => JSON.stringify(testStoredState());
    /* Отказ записи — после записанной подготовки: заготовки проверок кладут
       строки прямо в DB, а в программе перед действием несохранённого нет
       (storageCommand сравнивает до команды только фигуры, П5). */
    window.testFailWrite = (fn, error) => {
      touch();
      const keep = window.storageWrite;
      window.storageWrite = () => { throw error || new DOMException('Test quota', 'QuotaExceededError'); };
      try { return fn(); } finally { window.storageWrite = keep; }
    };
    window.testWriteBreak = (error, onTry) => {
      if (!window.testWriteKeep) touch();
      if (!window.testWriteKeep) window.testWriteKeep = window.storageWrite;
      window.storageWrite = () => { if (onTry) onTry(); throw error || new DOMException('Test quota', 'QuotaExceededError'); };
    };
    window.testWriteHeal = () => { if (window.testWriteKeep) { window.storageWrite = window.testWriteKeep; window.testWriteKeep = null; } };
    /* Другая вкладка записала next: её записи — в базу, этой — сообщение. */
    window.testOtherTab = async next => {
      await storageFlush();
      const changes = storageDiff(next), rev = storageRev + 1;
      await storageIdbWrite(changes, rev, storageBuildId());
      const writer = storageWriter; storageWriter = false;
      try { await storageApplySaved({ type: 'saved', build: storageBuildId(), rev, keys: changes.map(c => [c.tbl, c.id]) }); } finally { storageWriter = writer; }
    };
  };
  /* Засев — записями как есть, затем F5 (тот же старт, что у живой базы). */
  async function seedDb(p, text) {
    await p.evaluate(v => storageSeed(JSON.parse(v)), text);
    await p.reload();
    await p.evaluate(() => window.storageReady);
  }
  /* Область записи команды (storageCommand): вне неё команда ничего не меняет. */
  const outsideScope = [];
  /* Запись таблицы раздела без его отметки (erp/sections: sectionGuardCheck, этап 5). */
  const outsideSection = [];
  /* Политика содержимого (CSP, build/build.js): ни один тест не упирается в запрет браузера. */
  const cspViolations = [];
  /* Итоги заказов из памяти Finance (finTotalsKeep) — те же, что расчёт заново. */
  const staleTotals = [];
  /* Быстрый F5 и Ready без перебора стёкол — те же ответы, что проход целиком. */
  const staleFast = [];
  /* Количества работ, записанные в строке при Save (sales/line-measure), — те же, что расчёт по фигуре. */
  const staleMeasure = [];
  const staleLine = [];
  /* Цены заказа, посчитанные Save в фоне заранее (sales/save-job), — те же, что расчёт при записи. */
  const staleBook = [];
  async function page(seedLS, viewport, opts) {
    const c = await b.newContext(viewport ? { viewport } : {});
    if (!(opts && opts.signin)) await c.addInitScript(() => { window.GF_NO_SIGNIN = true; });
    /* Уход в архив сам (erp/archive) — не посреди проверки: test/archive зовёт archiveRun сам. */
    await c.addInitScript(() => { window.GF_NO_ARCHIVE = true; window.GF_SCOPE_CHECK = true; });
    await c.addInitScript(storageHelpers);
    await c.addInitScript(() => { document.addEventListener('securitypolicyviolation', e => window.cspExpected || console.error('CSP violation: ' + e.violatedDirective + ' ' + (e.blockedURI || '') + ' ' + (e.sourceFile || '') + ':' + (e.lineNumber || 0))); });
    const p = await c.newPage();
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && m.text().startsWith('CSP violation')) cspViolations.push(m.text()); if (m.type() === 'error' && m.text().startsWith('Outside scope')) outsideScope.push(m.text()); if (m.type() === 'error' && m.text().startsWith('Outside section')) outsideSection.push(m.text()); if (m.type() === 'error' && m.text().startsWith('Stale totals')) staleTotals.push(m.text()); if (m.type() === 'error' && /^Stale (boot|ready)/.test(m.text())) staleFast.push(m.text()); if (m.type() === 'error' && m.text().startsWith('Stale measure')) staleMeasure.push(m.text()); if (m.type() === 'error' && m.text().startsWith('Stale line memo')) staleLine.push(m.text()); if (m.type() === 'error' && m.text().startsWith('Stale save book')) staleBook.push(m.text()); });
    p.on('dialog', d => d.accept());
    await p.goto(TARGET);
    await p.evaluate(() => window.storageReady);
    if (seedLS !== undefined) await seedDb(p, seedLS);
    return { p, c, errs };
  }

  /* --- 1. core/dim — разбор размеров ------------------------------- */
  {
    const { p, c, errs } = await page();
    const r = await p.evaluate(() => ({
      plain: inch('48'),
      space: inch('48 1/2'),
      hyphen: inch('48-1/2'),
      bare: inch('3/4'),
      garbage: inch('12abc'),
      empty: inch(''),
      huge: fabParseDimStrict('9'.repeat(400)).ok,
      strictHyphen: fabParseDimStrict('48-1/2').v,
      strictBad: fabParseDimStrict('12abc').ok,
      print: dimIn(48.5)
    }));
    console.log('core/dim');
    eq('inch("48")', r.plain, 48);
    eq('inch("48 1/2")', r.space, 48.5);
    eq('inch("48-1/2") == strict parser', r.hyphen, 48.5);
    eq('inch("3/4")', r.bare, 0.75);
    eq('inch("12abc") отбрасывается', r.garbage, 0);
    eq('inch("")', r.empty, 0);
    eq('fabParseDimStrict("12abc").ok', r.strictBad, false);
    eq('переполнение числа отклоняется', r.huge, false);
    eq('dimIn(48.5)', r.print, '48 1/2″');
    eq('без ошибок страницы', errs, []);
    await c.close();
  }

  /* --- 2. modules/shape — эталонная геометрия ---------------------- */
  {
    const { p, c } = await page();
    console.log('modules/shape');
    const rect = await p.evaluate(() => {
      const s = { id: 't', name: 't', w: '48', h: '36', smart: ssNormalize({}) };
      const r = ShapeModule.compute(s);
      return { valid: r.valid, w: r.width, h: r.height, area: r.area, pts: r.points.length };
    });
    eq('прямоугольник 48×36', rect, { valid: true, w: 48, h: 36, area: 1728, pts: 4 });

    const rake = await p.evaluate(() => {
      const s = { id: 't', name: 't', w: '48', h: '36', smart: ssNormalize({}) };
      s.smart.C.len = '30';
      const r = ShapeModule.compute(s);
      return { valid: r.valid, w: r.width, h: r.height, area: r.area, pts: r.points.length };
    });
    eq('трапеция C=30 (AUTO-D)', rake, { valid: true, w: 48, h: 36, area: 1584, pts: 4 });

    const corner = await p.evaluate(() => {
      const s = { id: 't', name: 't', w: '48', h: '36', smart: ssNormalize({}) };
      s.smart.corners.tl = 'single';
      const S = { w: s.w, h: s.h, shape: { type: 'smart', smart: s.smart } };
      ssSyncExtra(S); s.smart = S.shape.smart;
      const before = ShapeModule.compute(s);
      Object.keys(s.smart.extraEdges).forEach(k => s.smart.extraEdges[k].len = '4');
      const after = ShapeModule.compute(s);
      return { ids: Object.keys(s.smart.extraEdges), blocked: before.valid, pts: after.points.length, area: after.area };
    });
    eq('угловой блок Single → рёбра E/F', corner.ids, ['E', 'F']);
    eq('пустые угловые рёбра = невалидно', corner.blocked, false);
    /* Угловой блок ДОСТРАИВАЕТСЯ снаружи, а не вырезается: длины рёбер вводятся
       от края до края, поэтому стояк 4 идёт сверх левого ребра 36 и панель
       становится 48 × 40. Так же в Smart-Shape: там правая сторона 60, а нотч
       под ней добавляет ещё 4-1/8 и 1/8. */
    eq('угловой блок 4×4 достраивается снаружи: 6 точек, 48 × 40', { pts: corner.pts, area: corner.area }, { pts: 6, area: 1816 });

    /* Скос ребра нотча. Перпендикулярный вынос входит в суммы угла, поэтому
       контур обязан остаться замкнутым, а габарит — прежним. Разошлось —
       сломана связка ssCornerTotals ↔ ssStairs. */
    const notchSkew = await p.evaluate(() => {
      function mk(E, F) {
        const s = { id: 't', name: 't', w: '48', h: '36', smart: ssNormalize({}) };
        s.smart.corners.tl = 'single';
        const S = { w: s.w, h: s.h, shape: { type: 'smart', smart: s.smart } };
        ssSyncExtra(S); s.smart = S.shape.smart;
        s.smart.extraEdges.E = E; s.smart.extraEdges.F = F;
        return ShapeModule.compute(s);
      }
      const flat = mk({ len: '10', out: '0', dir: null }, { len: '8', out: '0', dir: null });
      const skew = mk({ len: '10', out: '1', dir: 'right' }, { len: '8', out: '0', dir: null });
      const tooBig = mk({ len: '10', out: '10', dir: 'right' }, { len: '8', out: '0', dir: null });
      const noDir = mk({ len: '10', out: '1', dir: null }, { len: '8', out: '0', dir: null });
      let gaps = -1;
      if (skew.valid) {
        const e = skew.geometry.edges; gaps = 0;
        for (let i = 0; i < e.length; i++) { const q = e[(i + 1) % e.length]; if (Math.hypot(q.p1[0] - e[i].p2[0], q.p1[1] - e[i].p2[1]) > 1e-7) gaps++; }
      }
      return { flatValid: flat.valid, skewValid: skew.valid, gaps,
        w: skew.width, h: skew.height,
        sameBox: flat.width === skew.width && flat.height === skew.height,
        tipMoved: JSON.stringify(flat.points) !== JSON.stringify(skew.points),
        tooBigRejected: !tooBig.valid, noDirRejected: !noDir.valid };
    });
    eq('скос ребра нотча не рвёт контур и не двигает габарит',
      { flat: notchSkew.flatValid, skew: notchSkew.skewValid, gaps: notchSkew.gaps, box: notchSkew.sameBox, w: notchSkew.w, h: notchSkew.h },
      { flat: true, skew: true, gaps: 0, box: true, w: 48, h: 46 });
    /* Площадь здесь не меняется по геометрии: обе соседние вершины лежат на одной
       высоте, и вершина стояка едет параллельно хорде между ними. Проверять надо
       форму — что скос вообще сдвинул точку. */
    eq('скос ребра нотча сдвигает вершину стояка', notchSkew.tipMoved, true);
    eq('скос больше самого ребра отклоняется', notchSkew.tooBigRejected, true);
    eq('скос без направления отклоняется', notchSkew.noDirRejected, true);

    /* Лесенка нотча привязана к РЕАЛЬНОМУ концу подрезанной стороны.
       Если A имеет уклон, ребро нотча в 10″ обязано остаться ровно 10″:
       раньше привязка к вершине габарита превращала его в 10-7/64″. */
    const notchAnchor = await p.evaluate(() => {
      const s = { id: 't', name: 't', w: '80', h: '90', smart: ssNormalize({}) };
      s.smart.elbowsOn = false;
      s.smart.A.out = '1'; s.smart.A.dir = 'right'; s.smart.C.len = '90';
      s.smart.corners.tl = 'single';
      const S = { w: s.w, h: s.h, shape: { type: 'smart', smart: s.smart } };
      ssSyncExtra(S); s.smart = S.shape.smart;
      s.smart.extraEdges.E = { len: '10', out: '2', dir: 'right' };
      s.smart.extraEdges.F = { len: '10', out: '0', dir: null };
      const r = ShapeModule.compute(s);
      if (!r.valid) return { valid: false, reason: r.reason };
      const byId = {}; r.geometry.edges.forEach(e => byId[e.id] = e);
      const chain = shapeAnnChainItems(r, r.line, 'top');
      return { valid: true,
        fRun: Math.abs(byId.F.p2[0] - byId.F.p1[0]),
        eRise: Math.abs(byId.E.p2[1] - byId.E.p1[1]),
        chainIds: chain.map(q => q.id),
        chainPlusGap: chain.reduce((a, q) => a + q.v, 0) + byId.F.p1[0],
        width: r.width };
    });
    eq('уклон стороны не искажает ребро нотча', { valid: notchAnchor.valid, f: notchAnchor.fRun, e: notchAnchor.eRise }, { valid: true, f: 10, e: 10 });
    eq('верхняя цепочка включает поперечное ребро нотча', notchAnchor.chainIds, ['F', 'E', 'D']);
    eq('верхняя цепочка сходится с габаритом', Math.abs(notchAnchor.chainPlusGap - notchAnchor.width) < 1e-9, true);

    /* Координата угла живёт только вместе с угловым блоком. Иначе она правит
       геометрию, но в интерфейсе скрыта — размер «залипает» и его не найти. */
    const orphanOffset = await p.evaluate(() => {
      function mk(corner) {
        const s = { id: 't', name: 't', w: '24', h: '90', smart: ssNormalize({}) };
        s.smart.C.len = '90';
        s.smart.corners.tl = corner;
        s.smart.cornerOffsets = { tl: { plumb: '1', plumbDir: 'left', level: '2', levelDir: 'up' } };
        s.smart = ssNormalize(s.smart);
        if (corner !== 'none') {
          const S = { w: s.w, h: s.h, shape: { type: 'smart', smart: s.smart } };
          ssSyncExtra(S); s.smart = S.shape.smart;
          Object.keys(s.smart.extraEdges).forEach(k => s.smart.extraEdges[k].len = '4');
        }
        return ShapeModule.compute(s);
      }
      const off = mk('none'), on = mk('single');
      return { offW: off.width, offH: off.height, offDout: off.base.Dout,
        onApplied: Math.abs(on.base.AT[0] - (-1)) < 1e-9 };
    });
    eq('без углового блока координата угла не влияет на геометрию',
      { w: orphanOffset.offW, h: orphanOffset.offH, dout: orphanOffset.offDout }, { w: 24, h: 90, dout: 0 });
    eq('с угловым блоком координата угла работает', orphanOffset.onApplied, true);

    /* Тот же инвариант, но по пути СОХРАНЁННОЙ модели: она уже полностью
       сформирована, и ранний выход из ssNormalize раньше пропускал её мимо
       нормализации — скрытый вынос угла продолжал жить после перезагрузки. */
    const storedOrphan = await p.evaluate(() => {
      const z = { plumb: '0', plumbDir: null, level: '0', levelDir: null };
      const smart = {
        elbowsOn: true,
        A: { len: '', out: '0', dir: null, elbow: { to: '0', elbowLen: '0', past: '0', mode: null } },
        B: { len: '', out: '0', dir: null, elbow: { to: '0', elbowLen: '0', past: '0', mode: null } },
        C: { len: '90', out: '0', dir: null, elbow: { to: '0', elbowLen: '0', past: '0', mode: null } },
        corners: { tl: 'none', tr: 'none', br: 'none', bl: 'none' }, extraEdges: {},
        cornerOffsets: { tl: { plumb: '1', plumbDir: 'left', level: '2', levelDir: 'up' },
          tr: Object.assign({}, z), br: Object.assign({}, z), bl: Object.assign({}, z) }
      };
      const r = ShapeModule.compute({ id: 't', name: 't', type: 'smart', w: '24', h: '90', smart: smart });
      return { w: r.width, h: r.height, dout: r.base.Dout };
    });
    eq('сохранённый вынос угла без блока не переживает загрузку',
      storedOrphan, { w: 24, h: 90, dout: 0 });

    /* Печать. Лист должен нести СВОИ идентификаторы: на странице одновременно
       живёт превью с тем же <marker id>, и по первому совпадению в документе
       ссылка уходила в скрытый элемент — на бумаге пропадали стрелки размеров. */
    const printSheetCheck = await p.evaluate(() => {
      const d = { id: 't', name: 'Печать', type: 'smart', w: '24', h: '90', thickness: '6',
        smart: ssNormalize({ elbowsOn: false, C: { len: '90' } }), features: [], edgeOps: {} };
      const r = ShapeModule.compute(d);
      const before = document.querySelectorAll('#printSheetHost svg').length;
      printSheetPrepare(ShapeModule.productionSvg(r), 'Печать · Production Drawing');
      const host = document.getElementById('printSheetHost');
      const svg = host.querySelector('svg');
      const html = svg.innerHTML;
      const ids = (html.match(/id=["']([^"']+)["']/g) || []).map(x => x.slice(4, -1));
      const refs = (html.match(/url\(#([^)]+)\)/g) || []).map(x => x.slice(5, -1));
      const resolved = refs.every(id => ids.indexOf(id) >= 0);
      const printing = document.body.classList.contains('printing');
      const caption = (host.textContent || '').indexOf('Production Drawing') >= 0;
      printSheetCleanup();
      return { before, made: !!svg, resolved, refs: refs.length, printing, caption,
        cleared: document.getElementById('printSheetHost').innerHTML === '',
        classGone: !document.body.classList.contains('printing') };
    });
    eq('лист печати самодостаточен и убирается за собой',
      printSheetCheck,
      { before: 0, made: true, resolved: true, refs: printSheetCheck.refs, printing: true, caption: true, cleared: true, classGone: true });
    ok('в листе печати есть ссылки на маркеры размеров', printSheetCheck.refs > 0);

    /* Кавычки. Разметка Cutout собирается шаблонными строками, и её маркер
       объявлен через одинарную кавычку. Пока переименование смотрело только на
       двойные, такой id оставался прежним, а ссылка url(#…) суффикс получала —
       и на бумаге пропадали ровно красные стрелки размеров Cutout. Проверка
       предыдущего теста этого не ловила: у голой формы такой маркер не рисуется. */
    const printIdQuotes = await p.evaluate(() => {
      const out = printSheetUniqueIds(
        `<svg><defs><marker id='shapeMiDimArrow'/><marker id="shpArr"/></defs>` +
        `<line marker-start='url(#shapeMiDimArrow)' marker-end="url(#shpArr)"/></svg>`);
      const ids = (out.match(/id=["']([^"']+)["']/g) || []).map(x => x.slice(4, -1));
      const refs = (out.match(/url\(#([^)]+)\)/g) || []).map(x => x.slice(5, -1));
      return { ids: ids.length, refs: refs.length,
        resolved: refs.every(r => ids.indexOf(r) >= 0),
        renamed: ids.every(i => /-pr[a-z0-9]+$/.test(i)) };
    });
    eq('переименование id при печати не зависит от кавычек', printIdQuotes,
      { ids: 2, refs: 2, resolved: true, renamed: true });

    /* Новая Smart-Shape — нейтральный шаблон 1×1 без примера геометрии. */
    const neutralStart = await p.evaluate(() => {
      const d = newShapeDef('smart'), r = ShapeModule.compute(d);
      return { w: d.w, h: d.h, valid: r.valid, corners: Object.values(d.smart.corners).join(','),
        extras: Object.keys(d.smart.extraEdges).length,
        offsets: Object.values(d.smart.cornerOffsets).map(o => o.plumb + '/' + o.level).join(',') };
    });
    eq('новая Smart-Shape стартует нейтральной 1×1',
      neutralStart, { w: '1', h: '1', valid: true, corners: 'none,none,none,none', extras: 0, offsets: '0/0,0/0,0/0,0/0' });

    /* Координаты углов живут только вместе с угловым блоком, поэтому здесь
       блок выбирается явно — иначе значения будут обнулены по инварианту. */
    const cornerOffsets = await p.evaluate(() => {
      const s={id:'t',name:'t',w:'48',h:'36',smart:ssNormalize({})};
      s.smart.corners.bl='single';
      const S={w:s.w,h:s.h,shape:{type:'smart',smart:s.smart}};ssSyncExtra(S);s.smart=S.shape.smart;
      Object.keys(s.smart.extraEdges).forEach(k=>s.smart.extraEdges[k].len='2');
      s.smart.cornerOffsets.tl.plumb='2';s.smart.cornerOffsets.tl.plumbDir='right';
      s.smart.cornerOffsets.tr.level='3';s.smart.cornerOffsets.tr.levelDir='down';
      const r=ShapeModule.compute(s),payload=ShapeModule.machinePayload(r);
      return {valid:r.valid,tl:r.base.AT,tr:r.base.CT,outer:payload.outer.points};
    });
    eq('отклонения TL/TR меняют finished и cutting geometry', {valid:cornerOffsets.valid,tl:cornerOffsets.tl,tr:cornerOffsets.tr}, {valid:true,tl:[2,36],tr:[50,31]});
    ok('отклонения углов попадают в machine payload', cornerOffsets.outer.some(p=>Math.abs(p[0]-2)<1e-9&&Math.abs(p[1]-36)<1e-9));

    const badCornerOffset = await p.evaluate(() => {
      const s={id:'t',name:'t',w:'48',h:'36',smart:ssNormalize({})};
      s.smart.corners.tr='single';
      const S={w:s.w,h:s.h,shape:{type:'smart',smart:s.smart}};ssSyncExtra(S);s.smart=S.shape.smart;
      Object.keys(s.smart.extraEdges).forEach(k=>s.smart.extraEdges[k].len='2');
      s.smart.cornerOffsets.bl.plumb='1';return ShapeModule.compute(s).valid;
    });
    eq('отклонение угла без направления блокируется', badCornerOffset, false);

    /* Верхняя сторона D. Её концы задаёт замыкание контура, поэтому проверяем
       две вещи сразу: излом появляется — и концы при этом НЕ сдвигаются.
       До правки D была прямым отрезком [AT,CT], и ступень на верху задать было
       нечем: из двух горизонтальных сторон управлялась только нижняя. */
    const topElbow = await p.evaluate(() => {
      const rr = v => Math.round(v * 1e6) / 1e6;
      const mk = mode => {
        const s = { id:'t', name:'t', w:'40', h:'40', smart: ssNormalize({}) };
        s.smart.elbowsOn = true;
        s.smart.D.elbow = { to:'4', elbowLen:'10', past:'0', mode };
        const S = { w:s.w, h:s.h, shape:{ type:'smart', smart:s.smart } };
        const G = ssContour(S);
        return { segs: G.segs.filter(x => x.id === 'D').map(x => [[rr(x.p1[0]),rr(x.p1[1])],[rr(x.p2[0]),rr(x.p2[1])]]),
                 AT: G.base.AT.map(rr), CT: G.base.CT.map(rr), valid: ShapeModule.compute(s).valid };
      };
      const up = mk('m1'), down = mk('m3');
      return { up: up.segs, down: down.segs, AT: up.AT, CT: up.CT, valid: up.valid };
    });
    eq('излом верхней стороны даёт ступень', topElbow.up, [[[0,40],[10,44]],[[10,44],[40,40]]]);
    eq('излом верхней стороны вниз — зеркало', topElbow.down, [[[0,40],[10,36]],[[10,36],[40,40]]]);
    eq('излом верхней стороны не двигает её концы', { AT: topElbow.AT, CT: topElbow.CT }, { AT:[0,40], CT:[40,40] });
    ok('форма с изломом верха валидна', topElbow.valid);

    /* Нижняя сторона трогаться не должна: числа сняты до правки. */
    const bottomElbow = await p.evaluate(() => {
      const rr = v => Math.round(v * 1e6) / 1e6;
      const s = { id:'t', name:'t', w:'40', h:'40', smart: ssNormalize({}) };
      s.smart.elbowsOn = true;
      s.smart.B.elbow = { to:'0', elbowLen:'10', past:'4', mode:'m1' };
      const S = { w:s.w, h:s.h, shape:{ type:'smart', smart:s.smart } };
      return ssContour(S).segs.map(x => [x.id, [rr(x.p1[0]),rr(x.p1[1])], [rr(x.p2[0]),rr(x.p2[1])]]);
    });
    eq('излом нижней стороны не изменился', bottomElbow,
      [['A',[0,0],[0,40]],['D',[0,40],[40,44]],['C',[40,44],[40,4]],['B',[40,4],[10,0]],['B',[10,0],[0,0]]]);

    /* Излом без уклона хотя бы с одной стороны раньше молча выбрасывался:
       длина введена, на чертеже ничего, причина нигде не названа. */
    const elbowNoOutage = await p.evaluate(() => {
      const s = { id:'t', name:'t', w:'40', h:'40', smart: ssNormalize({}) };
      s.smart.elbowsOn = true;
      s.smart.B.elbow = { to:'0', elbowLen:'10', past:'0', mode:'m1' };
      const r = ShapeModule.compute(s);
      return { valid: r.valid, msg: (r.errors || []).join(' ') };
    });
    eq('излом без уклона больше не проглатывается', elbowNoOutage.valid, false);
    ok('и причина названа', /at least one side of the elbow/.test(elbowNoOutage.msg), elbowNoOutage.msg);

    /* Сохранённые формы записи D не имеют — она должна достраиваться при чтении,
       не меняя геометрию. */
    const legacyNoD = await p.evaluate(() => {
      const m = ssNormalize({}); delete m.D;
      const r = ShapeModule.compute({ id:'t', name:'t', w:'40', h:'40', smart: m });
      const d = r.definition && r.definition.smart;
      return { valid: r.valid, hasD: !!(d && d.D && d.D.elbow), pts: r.points ? r.points.length : 0 };
    });
    eq('старая модель без D читается и достраивается', { valid: legacyNoD.valid, hasD: legacyNoD.hasD }, { valid:true, hasD:true });
    eq('и остаётся прямоугольником', legacyNoD.pts, 4);

    /* Производственный чертёж рисует не саму форму, а отклонения от базы, усиленные
       для читаемости. База обязана быть прямоугольной. Пока в ней оставалась разная
       высота слева и справа, ровный верх получал ненулевое отклонение, усиление
       перелетало через ноль — и верх рисовался наклонным, хотя уход у него нулевой.
       Случай снят с реального заказа: A 36, B 48 с уклоном 1/8 вниз, C 36 1/8. */
    const levelTop = await p.evaluate(() => {
      const rr = v => Math.round(v * 1e6) / 1e6;
      /* Чертёж рисуется из открытого черновика — маркеры производства читают sDraft. */
      const prevTab = tab, prevSub = subtab;
      tab = 'configurators'; subtab = 'shape'; openShapeNew('smart');
      sDraft.w = '48'; sDraft.h = '36';
      sDraft.smart.C.len = '36 1/8'; sDraft.smart.B.out = '1/8'; sDraft.smart.B.dir = 'down';
      const S = shapeDraftLine(), real = ssContour(S);
      /* Контур чертежа идёт первым и в порядке обхода A → D → C → B. */
      const doc = new DOMParser().parseFromString(shapeDrawnProductionSvg(shapeDraftResult(), false), 'image/svg+xml');
      const L = [...doc.querySelectorAll('line')].slice(0, 4)
        .map(l => ({ y1:+l.getAttribute('y1'), y2:+l.getAttribute('y2') }));
      const top = L.reduce((a, b) => (a.y1 + a.y2) < (b.y1 + b.y2) ? a : b);
      const out = { Dout: real.base.Dout, topSkew: rr(Math.abs(top.y1 - top.y2)) };
      sEdit = null; sDraft = null; tab = prevTab; subtab = prevSub; render();
      return out;
    });
    /* Ровный верх может складываться не только из A/C и уклона B, но и из
       вертикального ребра угловой лесенки. Случай владельца: A=36, BR notch=1,
       C=35. В резе D горизонтальна, однако нейтральная база раньше ставила
       C=36 поверх notch и усиленная визуализация показывала ложный скос.

       Проверяем все четыре угла, весь найденный диапазон сетки, а также Double,
       Triple и notch со своим скосом — это соседние варианты той же ошибки. */
    const levelNotches = await p.evaluate(() => {
      const vals = ['1/16','1/8','1/4','1/2','1','1 1/16','1 1/8','1 1/4','1 1/2','1 5/8','1 7/8','2'];
      const corners = ['tl','tr','br','bl'], bad = [];
      let checked = 0;
      function probe(corner, kind, lens, skew){
        const s = { id:'t', name:'t', w:'48', h:'36', smart:ssNormalize({}) };
        s.smart.corners[corner] = kind;
        const S = { w:s.w, h:s.h, shape:{ type:'smart', smart:s.smart } };
        ssSyncExtra(S); s.smart = S.shape.smart;
        const map = ssEdgeMap(S).all;
        map.forEach(e => { s.smart.extraEdges[e.id].len = Array.isArray(lens) ? lens[e.step] : lens; });
        if(skew){
          const hEdge = map.find(e => e.axis === 'h');
          s.smart.extraEdges[hEdge.id].out = '1/2';
          s.smart.extraEdges[hEdge.id].dir = 'up';
        }
        const T = {};
        corners.forEach(c => { T[c] = ssCornerTotals(S,c).v; });
        s.smart.C.len = String(36 + T.tl + T.bl - T.tr - T.br);
        const r = ShapeModule.compute(s);
        let shown = Infinity;
        if(r.valid){
          const F = shapeProductionDrawingFrame(r,{}), DP = p => shapeAt(F,p);
          shown = Math.max(0,...r.geometry.edges.filter(e => e.id === 'D').map(e => {
            const a=DP(e.p1), b=DP(e.p2); return Math.abs(a[1]-b[1]);
          }));
        }
        checked++;
        if(!r.valid || r.base.Dout > 1e-8 || shown > 1e-7){
          bad.push({ corner, kind, lens, valid:r.valid, real:r.base&&r.base.Dout, shown:+shown.toFixed(3) });
        }
      }
      corners.forEach(c => vals.forEach(v => probe(c,'single',v,false)));
      corners.forEach(c => {
        probe(c,'double',['1/16','1/8'],false);
        probe(c,'triple',['1/16','1/8','3/16'],false);
      });
      probe('br','single','2',true);
      return { checked, bad };
    });
    /* Автоматически считается только D. Пустое C — это подстановка «как A», а не
       расчёт, поэтому в поле должен стоять фактический размер, а не слово AUTO:
       иначе правая сторона нигде не видна и её приходится держать в голове. */
    /* Проверять надо ЖИВОЙ ввод, а не свежий рендер. Первая версия этого теста
       смотрела только что построенную разметку и потому не заметила, что при
       наборе подсказка застывает: редактор не перерисовывает левую колонку,
       а слой перевода кэшировал первое значение placeholder и возвращал его
       навсегда. Поэтому здесь именно input-событие, как от рук. */
    const cHint = await p.evaluate(() => {
      const prevTab = tab, prevSub = subtab;
      tab = 'configurators'; subtab = 'shape'; openShapeNew('smart');
      sDraft.w = '48'; sDraft.h = '36'; sDraft.smart.C.len = ''; render();
      /* У Smart-Shape размеры живут ТОЛЬКО в матрице: шапка их больше не
         дублирует, поэтому и проверять здесь нечего, кроме матрицы. */
      const snap = () => ({
        matrixA: document.getElementById('emAlen').value,
        cPh: document.getElementById('emClen').getAttribute('placeholder'),
        cRo: document.getElementById('emClen').hasAttribute('readonly'),
        dRo: document.getElementById('emDlen').hasAttribute('readonly')
      });
      const before = snap();
      const cell = document.getElementById('emAlen');
      cell.focus(); cell.value = '40 1/2'; cell.dispatchEvent(new Event('input', { bubbles:true }));
      const after = snap(), focus = document.activeElement && document.activeElement.id;
      sEdit = null; sDraft = null; tab = prevTab; subtab = prevSub; render();
      return { before, after, focus };
    });
    eq('пустое C подсказывает фактический размер, а не AUTO', cHint.before.cPh, '36″');
    eq('подсказка едет за высотой при живом вводе', cHint.after.cPh, '40 1/2″');
    eq('матрица держит введённый размер', cHint.after.matrixA, '40 1/2');
    eq('каретка остаётся в том поле, где печатают', cHint.focus, 'emAlen');
    eq('C остаётся вводимым, автоматической остаётся только D', { c: cHint.after.cRo, d: cHint.after.dRo }, { c: false, d: true });

    eq('ровный верх остаётся ровным в геометрии', levelTop.Dout, 0);
    eq('ровный верх рисуется ровным', levelTop.topSkew, 0);
    eq('notch не создаёт ложный скос ровного верха', levelNotches.bad, []);
    eq('проверены четыре угла, Single/Double/Triple и сетка 1/16', levelNotches.checked, 57);

    /* Усиление обязано работать в одну сторону: поднимать то, что иначе не видно,
       и не трогать настоящий уклон. Прежняя формула подменяла величину и упиралась
       в потолок 46 px, поэтому клин 50 → 10 при ширине чертежа 660 px выходил
       почти прямоугольником, а размерные линии ставились по искажённой форме. */
    const magScale = await p.evaluate(() => {
      const prevTab = tab, prevSub = subtab;
      tab = 'configurators'; subtab = 'shape';
      function probe(w, h, cLen, bOut, bDir){
        openShapeNew('smart');
        sDraft.w = w; sDraft.h = h;
        if (cLen) sDraft.smart.C.len = cLen;
        if (bOut) { sDraft.smart.B.out = bOut; sDraft.smart.B.dir = bDir; }
        render();
        const doc = new DOMParser().parseFromString(shapeDrawnProductionSvg(shapeDraftResult(), false), 'image/svg+xml');
        const L = [...doc.querySelectorAll('line')].slice(0, 4)
          .map(l => ({ x1:+l.getAttribute('x1'), y1:+l.getAttribute('y1'), x2:+l.getAttribute('x2'), y2:+l.getAttribute('y2') }));
        const vert = L.filter(l => Math.abs(l.x1 - l.x2) < 1).sort((a, b) => a.x1 - b.x1);
        const top = L.reduce((a, b) => (a.y1 + a.y2) < (b.y1 + b.y2) ? a : b);
        const bot = L.reduce((a, b) => (a.y1 + a.y2) > (b.y1 + b.y2) ? a : b);
        return {
          leftPx: vert.length ? Math.abs(vert[0].y2 - vert[0].y1) : 0,
          rightPx: vert.length > 1 ? Math.abs(vert[vert.length-1].y2 - vert[vert.length-1].y1) : 0,
          topSkew: Math.round(Math.abs(top.y1 - top.y2)),
          botSkew: Math.round(Math.abs(bot.y1 - bot.y2))
        };
      }
      const wedge = probe('40', '50', '10');
      const small = probe('48', '36', '36 1/8', '1/8', 'down');
      sEdit = null; sDraft = null; tab = prevTab; subtab = prevSub; render();
      return { ratio: +(wedge.leftPx / wedge.rightPx).toFixed(2), wedgeTop: wedge.topSkew, smallBot: small.botSkew, smallTop: small.topSkew };
    });
    /* Нотч со скошенным верхом. D строилась хордой от угла до угла, а лесенку
       принудительно сажали на эту хорду — введённый стояк 12 молча становился
       9-1/2, левая сторона переставала складываться в заданную высоту, и в резку
       уходил короткий контур. Числа сверены со Smart-Shape на тех же входных. */
    const notchSlope = await p.evaluate(() => {
      const rr = v => Math.round(v * 1e6) / 1e6;
      const s = { id:'t', name:'t', w:'48', h:'36', smart: ssNormalize({}) };
      s.smart.C.len = '24'; s.smart.corners.tl = 'single';
      const S = { w:s.w, h:s.h, shape:{ type:'smart', smart:s.smart } };
      ssSyncExtra(S);
      S.shape.smart.extraEdges.E.len = '12';
      S.shape.smart.extraEdges.F.len = '10';
      const G = ssContour(S), B = G.base, len = {};
      G.segs.forEach(x => { len[x.id] = (len[x.id] || 0) + Math.hypot(x.p2[0]-x.p1[0], x.p2[1]-x.p1[1]); });
      const xs = G.pts.map(q => q[0]), ys = G.pts.map(q => q[1]);
      return {
        riser: rr(len.E), shelf: rr(len.F), left: rr(len.A),
        run: rr(B.Dlen), drop: rr(B.Dout),
        deg: +(Math.atan2(B.Dout, B.Dlen) * 180 / Math.PI).toFixed(1),
        w: rr(Math.max(...xs) - Math.min(...xs)), h: rr(Math.max(...ys) - Math.min(...ys))
      };
    });
    eq('введённый стояк нотча равен нарисованному', { riser: notchSlope.riser, shelf: notchSlope.shelf }, { riser: 12, shelf: 10 });
    eq('верх считается от верха лесенки, как в Smart-Shape', { run: notchSlope.run, drop: notchSlope.drop, deg: notchSlope.deg }, { run: 38, drop: 24, deg: 32.3 });
    eq('габарит = ширина на левое ребро плюс стояк', { w: notchSlope.w, h: notchSlope.h }, { w: 48, h: 48 });
    eq('левое ребро нарисовано ровно введённым', notchSlope.left, 36);

    /* Владелец: «добавил нотч, поставил обработку, убрал нотч — и всё сломалось».
       Обработка кромки по рёбрам снятого угла оставалась в edgeOps, форма навсегда
       падала в «Edge processing references missing edge», а убрать её из интерфейса
       было нечем: строки такого ребра там больше нет. Обработка основных сторон
       обязана пережить снятие нотча. */
    const notchOpsCleanup = await p.evaluate(() => {
      const prevTab = tab, prevSub = subtab;
      tab = 'configurators'; subtab = 'shape'; openShapeNew('smart');
      sDraft.h = '80'; sDraft.w = '26'; setShapeC('79');
      setShapeCorner('br', 'single'); setShapeExtra('E', '6'); setShapeExtra('F', '6');
      const ids = shapeGroups().map(g => g.id), fp = SHAPE_EDGE_OPS.indexOf('Flat Polish');
      toggleShapeEdgeOp(ids.indexOf('A'), fp, true);
      toggleShapeEdgeOp(ids.indexOf('E'), fp, true);
      toggleShapeEdgeOp(ids.indexOf('F'), fp, true);
      const withNotch = { ops: Object.keys(sDraft.edgeOps).sort(), valid: shapeDraftResult().valid };
      setShapeCorner('br', 'none');
      const r = shapeDraftResult();
      /* Красная панель обязана пропасть В ТОМ ЖЕ кадре: она рисуется раньше блока
         Smart-полей, поэтому уборка только при перерисовке полей опаздывала. */
      const badbox = [...document.querySelectorAll('.validation-box.badbox')].map(x => x.textContent).join(' ');
      const out = { withNotch, ops: Object.keys(sDraft.edgeOps).sort(), valid: r.valid,
        errors: r.errors || [], missingEdgeShown: /missing edge/.test(badbox) };
      sEdit = null; sDraft = null; tab = prevTab; subtab = prevSub; render();
      return out;
    });
    eq('снятый нотч уносит обработку своих рёбер и не блокирует форму', notchOpsCleanup,
      { withNotch: { ops: ['A', 'E', 'F'], valid: true }, ops: ['A'], valid: true, errors: [],
        missingEdgeShown: false });

    /* Выноска уклона: величина и угол по собственному пробегу ребра. Раньше
       верхняя сторона не подписывалась вовсе — её исключала явная строка. */
    const skewCallout = await p.evaluate(() => {
      const prevTab = tab, prevSub = subtab;
      tab = 'configurators'; subtab = 'shape'; openShapeNew('smart');
      sDraft.w = '48'; sDraft.h = '36'; sDraft.smart.C.len = '24';
      sDraft.smart.corners.tl = 'single';
      const S0 = shapeDraftLine(); ssSyncExtra(S0); sDraft.smart = S0.shape.smart;
      sDraft.smart.extraEdges.E.len = '12'; sDraft.smart.extraEdges.F.len = '10';
      render();
      const doc = new DOMParser().parseFromString(shapeDrawnProductionSvg(shapeDraftResult(), false), 'image/svg+xml');
      const texts = [...doc.querySelectorAll('text')].map(t => t.textContent.trim());
      /* Углы — по выбору (владелец, 03.12.2026): сами не стоят, включили все
         вершины — уголки у прямых, градусы у остальных. */
      const squares = d => [...d.querySelectorAll('path')].filter(x => x.getAttribute('stroke-width') === '.7').length;
      window.allAngles = () => { const d = document.createElement('div'); d.innerHTML = shapeDrawnProductionSvg(shapeDraftResult(), true); d.querySelectorAll('.shape-angle-spot').forEach(x => { shapeLayoutEntry(x.getAttribute('data-layout-key')).show = true; }); };
      const auto = squares(doc); allAngles();
      const on = new DOMParser().parseFromString(shapeDrawnProductionSvg(shapeDraftResult(), false), 'image/svg+xml');
      const marks = [auto, squares(on), on.querySelectorAll('.shape-angle-arc').length];
      /* Чистый прямоугольник: отмечать нечего, когда прямое всё. */
      openShapeNew('smart'); sDraft.w = '48'; sDraft.h = '36'; render(); allAngles();
      const plain = [...new DOMParser().parseFromString(shapeDrawnProductionSvg(shapeDraftResult(), false), 'image/svg+xml')
        .querySelectorAll('path')].filter(x => x.getAttribute('stroke-width') === '.7').length;
      sEdit = null; sDraft = null; tab = prevTab; subtab = prevSub; render();
      return { hasDrop: texts.includes('24'), hasAngle: texts.includes('(32.3°)'), marks, plain };
    });
    eq('верхняя сторона получила выноску уклона с углом', { drop: skewCallout.hasDrop, angle: skewCallout.hasAngle }, { drop: true, angle: true });
    eq('углы сами не стоят; включённые — уголок у четырёх прямых из шести, градусы у двух', skewCallout.marks, [0, 4, 2]);
    eq('на чистом прямоугольнике квадратиков нет', skewCallout.plain, 0);

    /* Уход в 1/16″ — это уже не прямой угол, и метка о прямом угле там ложь.
       Прежние допуски (0.08, затем 0.02) объявляли прямыми углы в 85° и 89.28°.
       Заодно проверяем, что габаритная пара с кавычкой больше не дублирует
       цепочки: снизу читалось «48» и тут же «48″». */
    const tightSquare = await p.evaluate(() => {
      const prevTab = tab, prevSub = subtab;
      tab = 'configurators'; subtab = 'shape'; openShapeNew('smart');
      sDraft.w = '48'; sDraft.h = '36';
      sDraft.smart.B.out = '1/16'; sDraft.smart.B.dir = 'up';
      render(); allAngles();
      const r = shapeDraftResult();
      const doc = new DOMParser().parseFromString(shapeDrawnProductionSvg(r, false), 'image/svg+xml');
      const marks = [...doc.querySelectorAll('path')].filter(x => x.getAttribute('stroke-width') === '.7').length;
      const quoted = [...doc.querySelectorAll('text')].map(t => t.textContent.trim())
        .filter(s => /^[\d\-\/ ]+[″”"]$/.test(s));
      const P = r.points;
      const worst = Math.max(...P.map((b, i) => {
        const a = P[(i - 1 + P.length) % P.length], c = P[(i + 1) % P.length];
        const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
        const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1]));
        return Math.abs(90 - Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI);
      }));
      sEdit = null; sDraft = null; tab = prevTab; subtab = prevSub; render();
      return { marks, quoted, offBy: +worst.toFixed(3) };
    });
    ok('уход 1/16″ действительно уводит угол от прямого', tightSquare.offBy > 0.05, tightSquare.offBy);
    eq('и такой угол меткой прямого не помечается', tightSquare.marks, 0);
    eq('габаритная пара больше не дублирует цепочки', tightSquare.quoted, []);

    /* Подпись рисуется с белой обводкой: наложение не «сливается», а ЗАТИРАЕТ
       соседнее число целиком. Плюс мелкий шрифт — чертёж показывается меньше
       своего viewBox, и 8 px превращались в нечитаемые 5. Проверяем на трёх
       формах сразу: ни одного пересечения подписей, ни одной подписи на контуре,
       шрифт не мельче 13. */
    const legible = await p.evaluate(() => {
      const prevTab = tab, prevSub = subtab;
      tab = 'configurators'; subtab = 'shape';
      function boxes(){
        const doc = new DOMParser().parseFromString(shapeDrawnProductionSvg(shapeDraftResult(), false), 'image/svg+xml');
        const T = [...doc.querySelectorAll('text')].map(t => {
          const s = t.textContent.trim(), size = +(t.getAttribute('font-size') || 11);
          const rot = /rotate\(-?90/.test(t.getAttribute('transform') || '');
          let w = s.length * size * 0.62, h = size * 1.15; if (rot) { const q = w; w = h; h = q; }
          const anchor = t.getAttribute('text-anchor') || 'middle';
          const x = +t.getAttribute('x'), y = +t.getAttribute('y');
          const ax = anchor === 'start' ? 0 : anchor === 'end' ? -w : -w / 2;
          return { s, size, x1:x+ax, y1:y-h, x2:x+ax+w, y2:y+3 };
        }).filter(b => !/PRODUCTION|Shape s|Area|Finished geometry|SMART|SO ·/.test(b.s));
        let hits = 0;
        for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
          const a = T[i], b = T[j];
          if (a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1) hits++;
        }
        const lines = [...doc.querySelectorAll('line')].filter(l => +l.getAttribute('stroke-width') >= 1.2)
          .map(l => ({ x1:+l.getAttribute('x1'), y1:+l.getAttribute('y1'), x2:+l.getAttribute('x2'), y2:+l.getAttribute('y2') }));
        const onLine = T.filter(b => lines.some(L => {
          for (let t = 0; t <= 40; t++) { const x = L.x1 + (L.x2-L.x1)*t/40, y = L.y1 + (L.y2-L.y1)*t/40;
            if (x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2) return true; } return false; })).length;
        /* Мало не пересекаться — надо ещё и отстоять: подпись впритык к линии
           читается не лучше, чем на ней. */
        const gapTo = (b, L) => { let m = 1e9;
          for (let t = 0; t <= 60; t++) { const x = L.x1 + (L.x2-L.x1)*t/60, y = L.y1 + (L.y2-L.y1)*t/60;
            const dx = Math.max(b.x1-x, 0, x-b.x2), dy = Math.max(b.y1-y, 0, y-b.y2);
            m = Math.min(m, Math.hypot(dx, dy)); } return m; };
        const minGap = Math.round(Math.min(...T.map(b => Math.min(...lines.map(L => gapTo(b, L))))));
        return { hits, onLine, minGap, minSize: Math.min(...T.map(b => b.size)) };
      }
      openShapeNew('smart'); sDraft.w='48'; sDraft.h='36'; sDraft.smart.C.len='55';
      sDraft.smart.corners.bl='single';
      const S0 = shapeDraftLine(); ssSyncExtra(S0); sDraft.smart = S0.shape.smart;
      Object.keys(sDraft.smart.extraEdges).forEach(k => { sDraft.smart.extraEdges[k].len='4'; });
      render();
      const steep = boxes();
      openShapeNew('smart'); sDraft.w='48'; sDraft.h='36'; render();
      const plain = boxes();
      sEdit = null; sDraft = null; tab = prevTab; subtab = prevSub; render();
      return { steep, plain };
    });
    /* Подпись уклона стоит в ЦЕНТРЕ ЗАЗОРА между пунктирной базой и ребром, на
       уровне того конца, где зазор шире всего: там уход физически виден — между
       отвесом/уровнем и стеклом. Сверено с эталонным чертежом: у наклонной с
       низким концом на 470 и базой на 110 подпись стоит на 290, ровно посередине.
       Ни центр линии, ни сам конец не годятся: по центру число повисает вдоль
       ребра, у конца садится на угол. */
    const calloutAtEnd = await p.evaluate(() => {
      const prevTab = tab, prevSub = subtab;
      tab = 'configurators'; subtab = 'shape'; openShapeNew('smart');
      /* Ровно одна скошенная сторона и ровно одна выноска — тогда пара
         «ребро ↔ подпись» однозначна и тест меряет именно то, что нужно. */
      sDraft.w = '48'; sDraft.h = '36'; sDraft.smart.C.len = '60';
      render();
      const doc = new DOMParser().parseFromString(shapeDrawnProductionSvg(shapeDraftResult(), false), 'image/svg+xml');
      /* Контур рисуется цветом ребра, размерные линии — тёмным #101828.
         Верхняя сторона — та, что выше всех по экрану. */
      const edges = [...doc.querySelectorAll('line')]
        .filter(l => +l.getAttribute('stroke-width') >= 1.2 && (l.getAttribute('stroke') || '') !== '#101828')
        .map(l => ({ x1:+l.getAttribute('x1'), y1:+l.getAttribute('y1'), x2:+l.getAttribute('x2'), y2:+l.getAttribute('y2') }))
        .sort((a, b) => (a.y1 + a.y2) - (b.y1 + b.y2));
      const L = edges[0];
      const lab = [...doc.querySelectorAll('text')].map(t => ({ s:t.textContent.trim(), x:+t.getAttribute('x'), y:+t.getAttribute('y') }))
        .filter(t => /°/.test(t.s))[0];
      sEdit = null; sDraft = null; tab = prevTab; subtab = prevSub; render();
      if (!L || !lab) return null;
      const d = (px, py) => Math.hypot(lab.x - px, lab.y - py);
      return {
        toNearestEnd: Math.round(Math.min(d(L.x1, L.y1), d(L.x2, L.y2))),
        toMiddle: Math.round(d((L.x1+L.x2)/2, (L.y1+L.y2)/2))
      };
    });
    ok('выноска уклона стоит у конца скоса, в зазоре до базы',
      calloutAtEnd && calloutAtEnd.toNearestEnd < calloutAtEnd.toMiddle, JSON.stringify(calloutAtEnd));

    eq('подписи не затирают друг друга на крутом скосе', legible.steep.hits, 0);
    eq('и ни одна не ложится на контур', legible.steep.onLine, 0);
    ok('подписи отстоят от контура, а не жмутся к нему', legible.steep.minGap >= 8, legible.steep.minGap);
    ok('шрифт размеров читаемый', Math.min(legible.steep.minSize, legible.plain.minSize) >= 13,
      Math.min(legible.steep.minSize, legible.plain.minSize));

    /* Рабочая сетка изделия — 1/16″, а форматирование шло через frac64: длины,
       посчитанные из геометрии, печатались как 43-1/32 и 49-53/64. Цех такого не
       отрежет, а на чертеже это читается как ложная точность. Каталожные размеры
       (ширина спейсера 17/32″) остаются на frac64 и здесь не участвуют. */
    const grid16 = await p.evaluate(() => {
      const prevTab = tab, prevSub = subtab;
      tab = 'configurators'; subtab = 'shape'; openShapeNew('smart');
      sDraft.w = '48'; sDraft.h = '36'; sDraft.smart.C.len = '50';
      sDraft.smart.A.out = '1/16'; sDraft.smart.A.dir = 'left';
      sDraft.smart.B.out = '2';    sDraft.smart.B.dir = 'up';
      sDraft.smart.C.out = '7/8';  sDraft.smart.C.dir = 'left';
      sDraft.smart.corners.br = 'single';
      const S0 = shapeDraftLine(); ssSyncExtra(S0); sDraft.smart = S0.shape.smart;
      Object.keys(sDraft.smart.extraEdges).forEach(k => { sDraft.smart.extraEdges[k].len = '4'; });
      render();
      const doc = new DOMParser().parseFromString(shapeDrawnProductionSvg(shapeDraftResult(), false), 'image/svg+xml');
      const texts = [...doc.querySelectorAll('text')].map(t => t.textContent.trim());
      const cells = [...document.querySelectorAll('.em-row input')].map(i => i.value || i.getAttribute('placeholder') || '');
      const denoms = [...new Set((texts.concat(cells).join(' ').match(/\/(\d+)/g) || []).map(s => +s.slice(1)))].sort((a, b) => a - b);
      sEdit = null; sDraft = null; tab = prevTab; subtab = prevSub; render();
      return denoms;
    });
    eq('на чертеже и в матрице только сетка 1/16', grid16.filter(d => 16 % d !== 0), []);

    eq('настоящий клин рисуется в истинной пропорции 50:10', magScale.ratio, 5);
    ok('и его перепад не срезан потолком', magScale.wedgeTop > 300, magScale.wedgeTop);
    ok('микро-уклон 1/8″ на 48″ остаётся различимым', magScale.smallBot >= 12, magScale.smallBot);
    eq('и ровный верх при этом не наклоняется', magScale.smallTop, 0);

    const bad = await p.evaluate(() => {
      const s = { id: 't', name: 't', w: '48', h: '36', smart: ssNormalize({}) };
      s.smart.C.len = '0';
      return ShapeModule.compute(s).valid;
    });
    eq('C=0 отклоняется', bad, false);
    const missingSize = await p.evaluate(() => {
      const mk=(w,h)=>ShapeModule.compute({id:'t',name:'t',w,h,smart:ssNormalize({})}).valid;
      return { blank:mk('',36), zero:mk(0,36) };
    });
    eq('пустой размер не превращается в 48″', missingSize.blank, false);
    eq('нулевой размер не превращается в 48″', missingSize.zero, false);

    const schemaV2 = await p.evaluate(() => {
      const presets=SHAPE_PRESETS.map(x=>({id:x.id,valid:ShapeModule.compute(newShapeDef(x.id)).valid}));
      /* Новая фигура открывается нейтральным шаблоном 1×1, поэтому здесь
         размеры задаются явно: тест про features, а не про значения по умолчанию. */
      const d=newShapeDef('rectangle');d.w='48';d.h='36';
      d.edgeOps.A=[shapeNormalizeOp({type:'Flat Polish'})];d.edgeOps.B=[shapeNormalizeOp({type:'Flat Polish'})];
      d.features.push(shapeNormalizeFeature({type:'radius',vertexId:'BL',radius:'2'}));
      d.features.push(shapeNormalizeFeature({type:'hole',diameter:'1',x:'10',y:'10',minEdge:'1/2'}));
      d.features.push(shapeNormalizeFeature({type:'cutout',width:'5',height:'4',x:'20',y:'12',cornerRadius:'1'}));
      d.features.push(shapeNormalizeFeature({type:'stamp',x:'4',y:'2',text:'TEMPER'}));
      const r=ShapeModule.compute(d),payload=ShapeModule.machinePayload(r),dxf=ShapeModule.genericDxf(r);
      const conflict=newShapeDef('rectangle');conflict.edgeOps.A=[shapeNormalizeOp({type:'Flat Polish'}),shapeNormalizeOp({type:'Rough Arris'})];
      const badParam=newShapeDef('notch-middle');badParam.params.width='abc';
      const circle=newShapeDef('circle'),badCircle=newShapeDef('circle');badCircle.w='36';badCircle.h='35';
      return {presets,valid:r.valid,rounded:r.points.length>4&&r.featureGeometry.cutouts[0].points.length>4,
        payloadHoles:payload.holes.length,payloadCutouts:payload.cutouts.length,payloadHardware:payload.hardware.length,
        finishedHoles:r.featureGeometry.holes.length,finishedCutouts:r.featureGeometry.cutouts.length,
        stampLeaked:JSON.stringify(payload).includes('TEMPER'),allowance:r.cutting.minX<0&&r.cutting.minY<0,
        dxf:!dxf.includes('CUT_HOLES')&&!dxf.includes('CUT_INNER')&&dxf.includes('CUT_OUTER')&&dxf.endsWith('EOF\n'),
        requirements:r.requirements.map(x=>x.stationClass),conflict:ShapeModule.compute(conflict).valid,badParam:ShapeModule.compute(badParam).valid,circle:ShapeModule.compute(circle).valid,badCircle:ShapeModule.compute(badCircle).valid};
    });
    eq('все каталожные Shape имеют валидные defaults', schemaV2.presets.filter(x=>!x.valid), []);
    eq('два равных радиуса могут сомкнуться в полноценную полукруглую арку', await p.evaluate(() => {
      const d=newShapeDef('rectangle');d.w='20';d.h='36';
      d.features=[shapeNormalizeFeature({type:'radius',vertexId:'BL',radius:'10'}),shapeNormalizeFeature({type:'radius',vertexId:'BR',radius:'10'})];
      const r=ShapeModule.compute(d),bottom=(r.edges||[]).filter(e=>e.id==='B'),dxf=r.valid?ShapeModule.genericDxf(r):'';
      return {valid:r.valid,errors:r.errors||[],bottomStraight:bottom.length,arcs:Object.keys(r.geometry&&r.geometry.radiusMeta||{}).length,dxf:dxf.includes('CUT_OUTER')&&dxf.endsWith('EOF\n')};
    }), {valid:true,errors:[],bottomStraight:0,arcs:2,dxf:true});
    eq('Smart Shape exposes physical corners and accepts Radius corner', await p.evaluate(() => {
      const d=newShapeDef('smart');d.w='20';d.h='36';d.smart=ssNormalize({elbowsOn:false,C:{len:'36'}});
      const base=ShapeModule.compute(d),ids=base.vertices.map(v=>v.id),old=sDraft;sDraft=d;
      d.features=[shapeNormalizeFeature({type:'radius',vertexId:'BL',radius:'2'})];
      const r=ShapeModule.compute(d),editor=shapeGeometryBodyHTML(base.geometry);sDraft=old;
      return {base:base.valid,ids:ids,button:editor.includes('+ Radius corner'),valid:r.valid,rounded:r.points.length>4,arc:Object.keys(r.geometry.radiusMeta||{})};
    }), {base:true,ids:['BL','TL','TR','BR'],button:true,valid:true,rounded:true,arc:['R:BL']});
    eq('радиус Smart Shape сохраняет исходные размеры и видимый скос, показывает один R вместо длины дуги', await p.evaluate(() => {
      const d=newShapeDef('smart');d.w='37 5/8';d.h='82 9/16';d.smart=ssNormalize({elbowsOn:false,C:{len:'82 11/16'},B:{out:'1/8',dir:'down'}});
      const base=ShapeModule.compute(d);
      function drawing(r,opts){
        const doc=new DOMParser().parseFromString(ShapeModule.productionSvg(r,opts||{annotation:{interactive:true}}),'image/svg+xml');
        const chains=[...doc.querySelectorAll('[data-inch-primary-key^="inch:chain:"]')].map(g=>[g.getAttribute('data-inch-primary-key'),[...g.querySelectorAll('text')].map(t=>t.textContent)]);
        const F=shapeProductionDrawingFrame(r),L=shapeAnnotationLayer(r,F,null,{});
        return {chains,skew:Math.abs(L.DP([0,0])[1]-L.DP([37.625,-.125])[1]),color:['#153470','#6e4a19','#4e274b','#034a2e'].every(c=>!!doc.querySelector('line[stroke="'+c+'"]')),radius:[...doc.querySelectorAll('.shape-radius-callout text')].map(t=>t.textContent),edgeLengths:doc.querySelectorAll('.shape-inch-edge-length').length};
      }
      const before=drawing(base);d.features=[shapeNormalizeFeature({type:'radius',vertexId:'TR',radius:'12'})];const after=ShapeModule.compute(d),screen=drawing(after),print=drawing(after,{sheet:true,annotation:{interactive:true}}),metric=drawing(after,{metric:{}});
      return {valid:after.valid,chainsSame:JSON.stringify(before.chains)===JSON.stringify(screen.chains),skewSame:Math.abs(before.skew-screen.skew)<.01,skewVisible:screen.skew>15,colors:screen.color,
        radius:screen.radius,printed:print.radius,extraEdgeLengths:screen.edgeLengths,metricInchRadius:metric.radius.length};
    }), {valid:true,chainsSame:true,skewSame:true,skewVisible:true,colors:true,radius:['R 12'],printed:['R 12'],extraEdgeLengths:0,metricInchRadius:0});
    eq('радиусы во всех углах Smart Shape сохраняют размеры; нижняя левая подпись не теснится со скосом', await p.evaluate(() => {
      const d=newShapeDef('smart');d.w='37 5/8';d.h='82 9/16';d.smart=ssNormalize({elbowsOn:false,C:{len:'82 11/16'},B:{out:'1/8',dir:'down'}});
      function drawing(corner){
        d.features=corner?[shapeNormalizeFeature({type:'radius',vertexId:corner,radius:'8'})]:[];
        const r=ShapeModule.compute(d),host=document.createElement('div');host.style.cssText='position:absolute;left:-10000px';host.innerHTML=ShapeModule.productionSvg(r,{annotation:{interactive:true}});document.body.appendChild(host);
        const svg=host.querySelector('svg'),chains=[...svg.querySelectorAll('[data-inch-primary-key^="inch:chain:"]')].map(g=>[g.getAttribute('data-inch-primary-key'),g.textContent]);
        const radius=svg.querySelector('.shape-radius-callout text'),skew=[...svg.querySelectorAll('text')].find(t=>t.textContent==='1/8'&&!t.hasAttribute('transform')&&+t.getAttribute('x')>100);
        const rb=radius&&radius.getBBox(),sb=skew&&skew.getBBox(),gap=rb&&sb?sb.x-rb.x-rb.width:null,green=svg.querySelector('line[stroke="#6e4a19"]');
        /* Уход — в зазоре у угла: цифры (±5 от середины) ниже кромки и выше пунктира, который идёт через нижний её конец
           (14.12.2026: и у Smart между стеклом и пунктиром; раньше число стояло за ним). */
        const G=green&&['x1','y1','x2','y2'].map(k=>+green.getAttribute(k)),yAt=x=>G[1]+(G[3]-G[1])*(x-G[0])/(G[2]-G[0]),mid=sb&&sb.y+sb.height/2,clear=!!(sb&&G&&Math.max(yAt(sb.x+2),yAt(sb.x+sb.width-2))<mid-5&&mid+5<Math.max(G[1],G[3]));
        host.remove();return {valid:r.valid,chains,radius:radius&&radius.textContent,gap,clear};
      }
      const base=drawing(null),corners=['TL','TR','BR','BL'].map(drawing);
      return {valid:corners.every(x=>x.valid),chainsSame:corners.every(x=>JSON.stringify(x.chains)===JSON.stringify(base.chains)),radii:corners.map(x=>x.radius),lowerLeftGap:corners[3].gap>24,lowerLeftClear:corners[3].clear};
    }), {valid:true,chainsSame:true,radii:['R 8','R 8','R 8','R 8'],lowerLeftGap:true,lowerLeftClear:true});
    eq('Rectangle uses only its four edge dimensions, like Smart Shape', await p.evaluate(() => {
      const d=newShapeDef('rectangle');d.w='60';d.h='80';
      const doc=new DOMParser().parseFromString(ShapeModule.productionSvg(ShapeModule.compute(d)),'image/svg+xml');
      return {edges:[...doc.querySelectorAll('.shape-inch-edge-dimension')].map(x=>x.getAttribute('data-edge-id')),overall:doc.querySelectorAll('[data-inch-primary-key^="inch:overall:"]').length};
    }), {edges:['A','D','C','B'],overall:0});
    eq('ручной отступ габарита имеет те же координаты на экране и в печати', await p.evaluate(() => {
      /* Эллипс: у raked общей ширины больше нет — её даёт сторона B во всю ширину. */
      const d=newShapeDef('ellipse');d.w='33';d.h='80';const r=ShapeModule.compute(d);
      function read(sheet,offsets){
        const annotation={interactive:true,offsets:offsets||{}};
        const doc=new DOMParser().parseFromString(ShapeModule.productionSvg(r,{sheet:sheet,annotation:annotation}),'image/svg+xml');
        const svg=doc.documentElement,g=doc.querySelector('[data-inch-primary-key="inch:overall:width"]'),line=g&&g.querySelector('line[marker-start]'),label=g&&g.querySelector('text');
        return {viewBox:svg.getAttribute('viewBox'),line:line&&['x1','y1','x2','y2'].map(k=>line.getAttribute(k)),label:label&&[label.getAttribute('x'),label.getAttribute('y')]};
      }
      const screen=read(false,{'inch:overall:width':2}),print=read(true,{'inch:overall:width':2}),base=read(false,{});
      return {same:JSON.stringify(screen)===JSON.stringify(print),shift:+screen.label[1]-+base.label[1],sameFrame:screen.viewBox===print.viewBox};
    }), {same:true,shift:16,sameFrame:true});
    eq('у Smart Shape нет внешней штриховой рамки', await p.evaluate(() => {
      const d=newShapeDef('smart');d.w='54';d.h='54';d.smart=ssNormalize({corner:'BL',style:'single',notchW:'4',notchH:'4'});
      const doc=new DOMParser().parseFromString(ShapeModule.productionSvg(ShapeModule.compute(d)),'image/svg+xml');
      return {count:doc.querySelectorAll('rect[stroke-dasharray="7 6"]').length,contour:!!doc.querySelector('.shape-sheet-glass')};
    }), {count:0,contour:true});
    const paraModes = await p.evaluate(() => {
      function make(mode,direction,params){
        const d=newShapeDef('parallelogram');d.w='37 1/2';d.h='80';
        d.params=Object.assign({},d.params,{measureMode:mode,slopeDirection:direction},params||{});
        const q=shapeParallelogramValues(d.w,d.h,d.params),r=ShapeModule.compute(d);
        return {valid:r.valid,q:{w:+q.width.toFixed(3),h:+q.height.toFixed(3),oos:+q.outOfSquare.toFixed(3),diagonal:+q.diagonal.toFixed(3),angle:+q.angle.toFixed(3)},
          points:r.points.map(p=>p.map(v=>+v.toFixed(3)))};
      }
      function drawing(direction,opts){
        const d=newShapeDef('parallelogram');d.w='40';d.h='36';Object.assign(d.params,{measureMode:'height-oos',outOfSquare:'4',slopeDirection:direction});
        const doc=new DOMParser().parseFromString(ShapeModule.productionSvg(ShapeModule.compute(d),opts||{}),'image/svg+xml');
        const dims=[...doc.querySelectorAll('.shape-para-oos-dimension')];
        return {refs:doc.querySelectorAll('.shape-para-oos-reference').length,
          axes:dims.map(x=>x.classList.contains('horizontal')?'h':'v'),positions:dims.map(x=>x.getAttribute('data-oos-position')),
          values:dims.map(x=>x.getAttribute('data-oos-value')),labels:dims.map(x=>(x.querySelector('text')||{}).textContent||''),
          oldReference:doc.querySelectorAll('rect[stroke-dasharray="7 6"]').length};
      }
      const legacy=normalizeShapeDef({id:'old-para',name:'Old PARA',type:'parallelogram',w:'48',h:'36',params:{skew:'4'}}),legacyResult=ShapeModule.compute(legacy);
      const badDiagonal=newShapeDef('parallelogram');badDiagonal.w='37 1/2';badDiagonal.h='80';Object.assign(badDiagonal.params,{measureMode:'height-diagonal',diagonal:'79'});
      const badAngle=newShapeDef('parallelogram');badAngle.w='37 1/2';badAngle.h='80';Object.assign(badAngle.params,{measureMode:'height-angle',angle:'90'});
      const rounded=newShapeDef('parallelogram');rounded.w='40';rounded.h='36';rounded.params.outOfSquare='4';rounded.features=[shapeNormalizeFeature({type:'radius',vertexId:'BL',radius:'1'})];
      const tiny=newShapeDef('parallelogram');tiny.w='1000';tiny.h='1000';tiny.params.outOfSquare='1/16';
      const calculated=newShapeDef('parallelogram');calculated.w='37 1/2';calculated.h='80';Object.assign(calculated.params,{measureMode:'height-diagonal',diagonal:'81'});
      function oosLabels(def){const doc=new DOMParser().parseFromString(ShapeModule.productionSvg(ShapeModule.compute(def)),'image/svg+xml');return [...doc.querySelectorAll('.shape-para-oos-dimension text,[data-layout-key^="out:"] text')].map(x=>x.textContent.trim());}
      function oosInteractive(offsets,selectedKey){
        const d=newShapeDef('parallelogram');d.w='40';d.h='36';d.params.outOfSquare='4';
        const doc=new DOMParser().parseFromString(ShapeModule.productionSvg(ShapeModule.compute(d),{annotation:{interactive:true,offsets:offsets||{},selectedKey:selectedKey||null}}),'image/svg+xml');
        const line=doc.querySelector('[data-inch-primary-key="inch:para:oos:top-left"] .shape-para-oos-dimension line[marker-start]');
        return {wrappers:doc.querySelectorAll('.shape-para-oos-layer .shape-inch-primary-movable').length,menus:doc.querySelectorAll('.shape-para-oos-layer .shape-inch-primary-menu').length,y:line&&+line.getAttribute('y1')};
      }
      const oosInteractiveBase=oosInteractive({},null),oosInteractiveMoved=oosInteractive({'inch:para:oos:top-left':1},'inch:para:oos:top-left');
      const noOosRect=newShapeDef('rectangle'),noOosSmart=newShapeDef('smart');
      return {
        modes:{
          oos:make('height-oos','right',{outOfSquare:'12 11/16'}),
          diagonal:make('height-diagonal','right',{diagonal:'81'}),
          diagonalAngle:make('diagonal-angle','right',{diagonal:'81',angle:'9.01'}),
          heightAngle:make('height-angle','right',{angle:'9.01'})
        },
        directions:{
          left:make('height-oos','left',{outOfSquare:'12 11/16'}).points,
          right:make('height-oos','right',{outOfSquare:'12 11/16'}).points,
          up:make('height-oos','up',{outOfSquare:'12 11/16'}).points,
          down:make('height-oos','down',{outOfSquare:'12 11/16'}).points
        },
        drawings:{right:drawing('right'),left:drawing('left'),up:drawing('up'),down:drawing('down'),metric:drawing('right',{metric:{}}),sheet:drawing('right',{sheet:true})},
        drawingSafety:{rounded:oosLabels(rounded),tiny:oosLabels(tiny),calculated:oosLabels(calculated),interactive:{base:{wrappers:oosInteractiveBase.wrappers,menus:oosInteractiveBase.menus},moved:{wrappers:oosInteractiveMoved.wrappers,menus:oosInteractiveMoved.menus},delta:oosInteractiveMoved.y-oosInteractiveBase.y},
          rectangle:(ShapeModule.productionSvg(ShapeModule.compute(noOosRect)).match(/shape-para-oos-layer/g)||[]).length,
          smart:(ShapeModule.productionSvg(ShapeModule.compute(noOosSmart)).match(/shape-para-oos-layer/g)||[]).length,
          cutting:(ShapeModule.cuttingSvg(ShapeModule.compute(rounded)).match(/shape-para-oos-layer/g)||[]).length},
        legacy:{w:legacy.w,mode:legacy.params.measureMode,oos:legacy.params.outOfSquare,direction:legacy.params.slopeDirection,points:legacyResult.points},
        invalid:{shortDiagonal:ShapeModule.compute(badDiagonal).valid,rightAngle:ShapeModule.compute(badAngle).valid}
      };
    });
    eq('Parallelogram: Height + OOS вычисляет диагональ и угол', paraModes.modes.oos.q, {w:37.5,h:80,oos:12.688,diagonal:81,angle:9.012});
    eq('Parallelogram: Height + Diagonal вычисляет OOS', paraModes.modes.diagonal.q, {w:37.5,h:80,oos:12.689,diagonal:81,angle:9.012});
    eq('Parallelogram: Diagonal + Angle вычисляет Height', paraModes.modes.diagonalAngle.q, {w:37.5,h:80.001,oos:12.685,diagonal:81,angle:9.01});
    eq('Parallelogram: Height + Angle вычисляет OOS и диагональ', paraModes.modes.heightAngle.q, {w:37.5,h:80,oos:12.685,diagonal:80.999,angle:9.01});
    eq('Parallelogram: направления Left / Right / Up / Down меняют нужную пару углов', paraModes.directions, {
      left:[[12.688,0],[0,80],[37.5,80],[50.188,0]],right:[[0,0],[12.688,80],[50.188,80],[37.5,0]],
      up:[[0,0],[0,80],[37.5,92.688],[37.5,12.688]],down:[[0,12.688],[0,92.688],[37.5,80],[37.5,0]]
    });
    eq('Parallelogram: OOS стоит на чертеже у двух смещённых концов', paraModes.drawings, {
      right:{refs:2,axes:['h','h'],positions:['top-left','bottom-right'],values:['4','4'],labels:['4','4'],oldReference:0},
      left:{refs:2,axes:['h','h'],positions:['top-right','bottom-left'],values:['4','4'],labels:['4','4'],oldReference:0},
      up:{refs:2,axes:['v','v'],positions:['top-left','bottom-right'],values:['4','4'],labels:['4','4'],oldReference:0},
      down:{refs:2,axes:['v','v'],positions:['top-right','bottom-left'],values:['4','4'],labels:['4','4'],oldReference:0},
      metric:{refs:2,axes:['h','h'],positions:['top-left','bottom-right'],values:['4','4'],labels:['101.60','101.60'],oldReference:0},
      sheet:{refs:2,axes:['h','h'],positions:['top-left','bottom-right'],values:['4','4'],labels:['4','4'],oldReference:0}
    });
    eq('Parallelogram: OOS не исчезает при radius, малом размере и расчёте из diagonal', paraModes.drawingSafety, {
      rounded:['4','4'],tiny:['1/16','1/16'],calculated:['12-11/16','12-11/16'],interactive:{base:{wrappers:2,menus:0},moved:{wrappers:2,menus:1},delta:8},rectangle:0,smart:0,cutting:0
    });
    eq('Parallelogram: старый skew мигрируется без изменения контура', paraModes.legacy, {w:'44',mode:'height-oos',oos:'4',direction:'right',points:[[0,0],[4,36],[48,36],[44,0]]});
    eq('Parallelogram: невозможные diagonal/angle блокируются', paraModes.invalid, {shortDiagonal:false,rightAngle:false});
    const rakedModes = await p.evaluate(() => {
      function make(rakeSide,shortSide){
        const d=newShapeDef('raked');d.w='48';d.h='36';Object.assign(d.params,{shortHeight:'24',rakeSide:rakeSide,shortSide:shortSide});
        const r=ShapeModule.compute(d);return {valid:r.valid,points:r.points.map(p=>p.map(v=>+v.toFixed(3))),area:+r.area.toFixed(3)};
      }
      const old=normalizeShapeDef({id:'old-rake',type:'raked',w:'48',h:'36',params:{leftDrop:'0',rightDrop:'12'}});
      const oldSide=normalizeShapeDef({id:'old-side-rake',type:'raked',w:'48',h:'36',params:{shortHeight:'24',rakeSide:'right',shortSide:'left'}});
      function drawing(metric){
        const d=newShapeDef('raked');d.w='48';d.h='36';Object.assign(d.params,{shortHeight:'30',rakeSide:'top',shortSide:'right'});
        const svg=ShapeModule.productionSvg(ShapeModule.compute(d),metric?{metric:{}}:{}),doc=new DOMParser().parseFromString(svg,'image/svg+xml');
        return {labels:[...doc.querySelectorAll('.shape-raked-difference[data-raked-role="difference"] text')].map(x=>x.textContent.trim()),units:doc.querySelector('.shape-raked-difference[data-raked-role="difference"]')?.getAttribute('data-units')||'',dimensions:doc.querySelectorAll('.shape-raked-difference-layer .shape-raked-difference').length,inchRefs:doc.querySelectorAll('.shape-metric-layer .shape-inch-reference-layer').length};
      }
      /* Разница стоит в углу, который забрал рез: линия идёт по продолжению
         короткой стороны от базы полной высоты до вершины контура. Проверяем
         это геометрией самого SVG, а не координатами, списанными с картинки. */
      function anchor(rakeSide,shortSide){
        const d=newShapeDef('raked');d.w='48';d.h='36';Object.assign(d.params,{shortHeight:'30',rakeSide:rakeSide,shortSide:shortSide});
        const doc=new DOMParser().parseFromString(ShapeModule.productionSvg(ShapeModule.compute(d),{}),'image/svg+xml');
        const g=doc.querySelector('.shape-raked-difference'),line=[...g.querySelectorAll('line')].find(l=>l.getAttribute('marker-start')),n=a=>+line.getAttribute(a);
        const pts=doc.querySelector('path[fill="#fff"]').getAttribute('d').split(' ').map(Number).filter(v=>!isNaN(v));
        const xs=pts.filter((v,i)=>i%2===0),ys=pts.filter((v,i)=>i%2===1),vertical=g.getAttribute('class').indexOf('vertical')>=0;
        const fixed=vertical?n('x1'):n('y1'),ends=vertical?[n('y1'),n('y2')]:[n('x1'),n('x2')];
        const datum=vertical?(rakeSide==='top'?Math.min.apply(null,ys):Math.max.apply(null,ys)):(rakeSide==='left'?Math.min.apply(null,xs):Math.max.apply(null,xs));
        const near=Math.abs(ends[0]-datum)<Math.abs(ends[1]-datum)?ends[0]:ends[1],far=near===ends[0]?ends[1]:ends[0];
        let onCorner=false;
        for(let k=0;k<xs.length;k++){const px=vertical?xs[k]:ys[k],py=vertical?ys[k]:xs[k];if(Math.abs(px-fixed)<.6&&Math.abs(py-far)<.6)onCorner=true;}
        return {cls:vertical?'vertical':'horizontal',square:Math.round(vertical?n('x1')-n('x2'):n('y1')-n('y2')),datum:Math.round(near-datum),onCorner:onCorner};
      }
      function anchors(){
        const axes=[],offDatum=[],offCorner=[];
        ['top','bottom','left','right'].forEach(r=>['left','right'].forEach(s=>{
          const a=anchor(r,s),k=r+'/'+s;axes.push(k+':'+a.cls);
          if(a.square!==0||a.datum!==0)offDatum.push(k);
          if(!a.onCorner)offCorner.push(k);
        }));
        return {axes:axes,offDatum:offDatum,offCorner:offCorner};
      }
      tab='configurators';subtab='shape';openShapeNew('raked');
      const ui={long:document.querySelector('#shapeHField')?.previousElementSibling?.textContent||'',short:document.querySelector('.shape-raked-editor input')?.value||'',rake:[...document.querySelectorAll('.shape-raked-editor select')][0]?.options.length||0,shortSide:[...document.querySelectorAll('.shape-raked-editor select')][1]?.options.length||0};
      setShapeParam('rakeSide','right');ui.sideLabel=document.querySelector('.shape-raked-editor label')?.textContent||'';ui.sideOptions=[...document.querySelectorAll('.shape-raked-editor select')[1].options].map(x=>x.textContent);
      sEdit=null;sDraft=null;render();
      return {topRight:make('top','right'),topLeft:make('top','left'),bottomRight:make('bottom','right'),left:make('left','right'),right:make('right','left'),legacy:{short:old.params.shortHeight,rake:old.params.rakeSide,side:old.params.shortSide,hasDrops:old.params.leftDrop!=null||old.params.rightDrop!=null,sideShort:oldSide.params.shortHeight,sideAgain:normalizeShapeDef(oldSide).params.shortHeight,sidePoints:ShapeModule.compute(oldSide).points.map(p=>p.map(n=>+n.toFixed(3)))},ui:ui,drawing:{inch:drawing(false),metric:drawing(true)},anchors:anchors()};
    });
    eq('Raked Rectangle: long/short height и четыре стороны', rakedModes, {
      topRight:{valid:true,points:[[0,0],[0,36],[48,24],[48,0]],area:1440},
      topLeft:{valid:true,points:[[0,0],[0,24],[48,36],[48,0]],area:1440},
      bottomRight:{valid:true,points:[[0,0],[0,36],[48,36],[48,12]],area:1440},
      left:{valid:true,points:[[24,0],[0,36],[48,36],[48,0]],area:1296},
      right:{valid:true,points:[[0,0],[0,36],[48,36],[24,0]],area:1296},
      legacy:{short:'24',rake:'top',side:'right',hasDrops:false,sideShort:'36',sideAgain:'36',sidePoints:[[0,0],[0,36],[48,36],[36,0]]},
      ui:{long:'Long Height',short:'30',rake:4,shortSide:2,sideLabel:'Short Width',sideOptions:['Bottom','Top']},
      drawing:{inch:{labels:['6'],units:'in',dimensions:1,inchRefs:0},metric:{labels:['152.40'],units:'mm',dimensions:1,inchRefs:2}},
      anchors:{axes:['top/left:vertical','top/right:vertical','bottom/left:vertical','bottom/right:vertical','left/left:horizontal','left/right:horizontal','right/left:horizontal','right/right:horizontal'],offDatum:[],offCorner:[]}
    });
    eq('Raked Rectangle: боковой короткий размер и пунктир перепада', await p.evaluate(() => {
      const make=(w,h,short,rake)=>{const d=newShapeDef('raked');d.w=w;d.h=h;Object.assign(d.params,{shortHeight:short,rakeSide:rake,shortSide:'right'});const r=ShapeModule.compute(d),svg=ShapeModule.productionSvg(r,{}),doc=new DOMParser().parseFromString(svg,'image/svg+xml'),line=doc.querySelector('.shape-raked-datum[stroke-dasharray]'),attr=n=>line&&+line.getAttribute(n);return {valid:r.valid,points:r.points.map(pt=>pt.map(n=>+n.toFixed(4))),area:+r.area.toFixed(4),delta:doc.querySelector('.shape-raked-difference')?.getAttribute('data-raked-value'),datum:line?(attr('y1')===attr('y2')?'horizontal':attr('x1')===attr('x2')?'vertical':'slanted'):null,frame:doc.querySelectorAll('rect[stroke-dasharray="7 6"]').length};};
      const impossible=newShapeDef('raked');impossible.w='31 5/16';impossible.h='56 1/4';Object.assign(impossible.params,{shortHeight:'50',rakeSide:'right',shortSide:'right'});
      return {top:make('48','36','30','top'),side:make('31 5/16','56 1/4','7 7/8','right'),invalid:ShapeModule.compute(impossible).valid};
    }), {top:{valid:true,points:[[0,0],[0,36],[48,30],[48,0]],area:1584,delta:'6',datum:'horizontal',frame:0},side:{valid:true,points:[[0,0],[0,56.25],[7.875,56.25],[31.3125,0]],area:1102.1484,delta:'23.4375',datum:'vertical',frame:0},invalid:false});
    const triModes = await p.evaluate(() => {
      function mk(params){const d=newShapeDef('triangle');d.w='48';d.h='36';Object.assign(d.params,params);return normalizeShapeDef(d);}
      function pts(def){const r=ShapeModule.compute(def);return (r.points||[]).map(p=>p.map(v=>+v.toFixed(3)));}
      function set(q){return {mode:q.measureMode,offset:q.topOffset,left:q.leftEdge,right:q.rightEdge};}
      const square=mk({measureMode:'square',topOffset:'12'}),diagonal=mk({measureMode:'diagonal',leftEdge:'37 15/16',rightEdge:'50 15/16'});
      const legacy=normalizeShapeDef({id:'old-tri',type:'triangle',w:'48',h:'36',params:{apexX:'12'}});
      const impossible=ShapeModule.compute(mk({measureMode:'diagonal',leftEdge:'5',rightEdge:'5'}));
      const outside=ShapeModule.compute(mk({measureMode:'square',topOffset:'60'}));
      function drawing(metric){
        const doc=new DOMParser().parseFromString(ShapeModule.productionSvg(ShapeModule.compute(square),metric?{metric:{}}:{}),'image/svg+xml');
        const g=doc.querySelector('.shape-tri-offset[data-tri-role="offset"]');
        return {label:g?g.querySelector('text').textContent.trim():'',units:g?g.getAttribute('data-units'):'',layers:doc.querySelectorAll('.shape-tri-offset-layer').length};
      }
      /* Прямоугольный треугольник: вершина стоит ровно над левым низом, мерить
         нечего — размера смещения на чертеже быть не должно. */
      const rightAngle=ShapeModule.productionSvg(ShapeModule.compute(mk({measureMode:'square',topOffset:'0'})),{});
      tab='configurators';subtab='shape';openShapeNew('triangle');
      const ui={bottom:document.querySelector('#shapeWField')?.previousElementSibling?.textContent||'',modes:document.querySelector('.shape-tri-editor select')?.options.length||0,entry:document.querySelectorAll('.shape-tri-editor .shape-para-entry input').length};
      sDraft.w='48';sDraft.h='36';Object.assign(sDraft.params,{measureMode:'square',topOffset:'12'});shapeTriApplyResolved();render();
      const apexBefore=pts(sDraft)[1];setShapeTriMeasure('diagonal');const apexAfter=pts(sDraft)[1];
      const switched={mode:sDraft.params.measureMode,heightReadonly:!!(document.querySelector('#shapeHField')||{}).readOnly,steady:Math.hypot(apexAfter[0]-apexBefore[0],apexAfter[1]-apexBefore[1])<1/16};
      sEdit=null;sDraft=null;render();
      return {square:{set:set(square.params),pts:pts(square)},diagonal:{h:diagonal.h,set:set(diagonal.params),pts:pts(diagonal)},
        legacy:{set:set(legacy.params),apexGone:legacy.params.apexX===undefined,pts:pts(legacy)},
        impossible:{valid:impossible.valid,error:(impossible.errors||[])[0]||''},
        outside:{valid:outside.valid,error:(outside.errors||[])[0]||''},
        rightAngle:rightAngle.indexOf('shape-tri-offset-layer')<0,
        ui:ui,switched:switched,drawing:{inch:drawing(false),metric:drawing(true)}};
    });
    eq('Triangle: режимы Square и Diagonal, старый apexX и смещение вершины на чертеже', triModes, {
      square:{set:{mode:'square',offset:'12',left:'37 15/16',right:'50 15/16'},pts:[[0,0],[12,36],[48,0]]},
      diagonal:{h:'36',set:{mode:'diagonal',offset:'11 15/16',left:'37 15/16',right:'50 15/16'},pts:[[0,0],[11.965,36.001],[48,0]]},
      legacy:{set:{mode:'square',offset:'12',left:'37 15/16',right:'50 15/16'},apexGone:true,pts:[[0,0],[12,36],[48,0]]},
      impossible:{valid:false,error:'Triangle: Bottom, Left and Right edges do not close a triangle.'},
      outside:{valid:false,error:'Triangle: Top Offset must be between zero and Bottom.'},
      rightAngle:true,
      ui:{bottom:'B · Bottom',modes:2,entry:1},
      switched:{mode:'diagonal',heightReadonly:true,steady:true},
      drawing:{inch:{label:'12',units:'in',layers:1},metric:{label:'304.80',units:'mm',layers:1}}
    });
    const polyModes = await p.evaluate(() => {
      function mk(params){const d=newShapeDef('polygon');Object.assign(d.params,params);return normalizeShapeDef(d);}
      function pts(def){const r=ShapeModule.compute(def);return (r.points||[]).map(p=>p.map(v=>+v.toFixed(3)));}
      function err(def){return (ShapeModule.compute(def).errors||[])[0]||'';}
      const hex=newShapeDef('polygon'),tri=mk({sides:'3',sideLength:'12'}),oct=mk({sides:'8',sideLength:'9'}),fourteen=mk({sides:'14',sideLength:'12'}),fifteen=mk({sides:'15',sideLength:'12'});
      /* Свободный контур, сохранённый старым Polygon, обязан уехать в Custom
         Shape со своими точками: форма на экране не должна измениться. */
      const legacy=normalizeShapeDef({id:'old-poly',type:'polygon',w:'48',h:'36',polygon:[{id:'PV1',x:'0',y:'0'},{id:'PV2',x:'0',y:'36'},{id:'PV3',x:'48',y:'36'},{id:'PV4',x:'30',y:'10'}]});
      const resaved=normalizeShapeDef(JSON.parse(JSON.stringify(hex)));
      tab='configurators';subtab='shape';openShapeNew('polygon');
      const polyUi={editor:!!document.querySelector('.shape-poly-editor'),entry:document.querySelectorAll('.shape-poly-editor .shape-para-entry input').length,widthReadonly:!!(document.querySelector('#shapeWField')||{}).readOnly,width:(document.querySelector('#shapeWField')||{}).value||'',sidesMin:document.querySelector('#shapePolySidesField')?.getAttribute('min')||'',sidesMax:document.querySelector('#shapePolySidesField')?.getAttribute('max')||''};
      setShapeParam('sides','8');setShapeParam('sideLength','9');
      const live={w:sDraft.w,h:sDraft.h,edges:ShapeModule.compute(sDraft).geometry.edges.length};
      openShapeNew('custom');
      const customUi={rows:document.querySelectorAll('.shape-vertex-row').length,points:!!document.querySelector('.shape-vertex-grid')};
      addPolygonVertex();
      const added={rows:document.querySelectorAll('.shape-vertex-row').length,id:sDraft.polygon[sDraft.polygon.length-1].id,contour:ShapeModule.compute(sDraft).points.length};
      sEdit=null;sDraft=null;render();
      return {hex:{w:hex.w,h:hex.h,sides:hex.params.sides,side:hex.params.sideLength,pts:pts(hex)},
        tri:{w:tri.w,h:tri.h,pts:pts(tri)},oct:{w:oct.w,h:oct.h,corners:pts(oct).length},
        legacy:{type:legacy.type,pts:pts(legacy),ids:legacy.polygon.map(v=>v.id)},
        resavedType:resaved.type,
        limit:{valid14:ShapeModule.compute(fourteen).valid,valid15:ShapeModule.compute(fifteen).valid},
        errors:[err(mk({sides:'2',sideLength:'12'})),err(mk({sides:'6.5',sideLength:'12'})),err(mk({sides:'6',sideLength:'0'}))],
        polyUi:polyUi,live:live,customUi:customUi,added:added};
    });
    eq('Polygon: правильный многоугольник, а свободный контур переехал в Custom Shape', polyModes, {
      hex:{w:'24',h:'20 13/16',sides:'6',side:'12',pts:[[6,0],[0,10.392],[6,20.785],[18,20.785],[24,10.392],[18,0]]},
      tri:{w:'12',h:'10 3/8',pts:[[0,0],[6,10.392],[12,0]]},
      oct:{w:'21 3/4',h:'21 3/4',corners:8},
      legacy:{type:'custom',pts:[[0,0],[0,36],[48,36],[30,10]],ids:['PV1','PV2','PV3','PV4']},
      resavedType:'polygon',
      limit:{valid14:true,valid15:false},
      errors:['Polygon: Number of Sides must be between 3 and 14.','Polygon: Number of Sides must be a whole number.','Polygon: Side Length must be greater than zero.'],
      polyUi:{editor:true,entry:2,widthReadonly:true,width:'24',sidesMin:'3',sidesMax:'14'},
      live:{w:'21 3/4',h:'21 3/4',edges:8},
      customUi:{rows:4,points:true},
      added:{rows:5,id:'PV5',contour:5}
    });
    /* Кривая в метрике получает одну подпись вместо подписи на каждый отрезок
       тесселяции: у круга их было больше двух тысяч, и лист не читался. */
    const curveMetric = await p.evaluate(() => {
      function stat(type,w,h){
        const d=newShapeDef(type);d.w=w;d.h=h;
        const doc=new DOMParser().parseFromString(ShapeModule.productionSvg(ShapeModule.compute(normalizeShapeDef(d)),{metric:{}}),'image/svg+xml');
        return {texts:doc.querySelectorAll('text').length,
          diameter:[...doc.querySelectorAll('.shape-metric-diameter text')].map(x=>x.textContent.trim()),
          radius:[...doc.querySelectorAll('.shape-metric-radius text')].map(x=>x.textContent.trim()),
          lengths:[...doc.querySelectorAll('.shape-metric-layer .shape-metric-length')].map(x=>x.textContent.trim()).sort(),
          angles:doc.querySelectorAll('.shape-metric-angle').length};
      }
      return {circle:stat('circle','36','36'),ellipse:stat('ellipse','48','30'),oval:stat('oval','60','24'),rect:stat('rectangle','48','36')};
    });
    /* Шапка листа — без номера фигуры и площади (владелец, 09.12.2026): на два текста меньше. */
    eq('Метрика кривых: диаметр у круга, радиусы у овала, оси у эллипса', curveMetric, {
      circle:{texts:10,diameter:['Ø 914.40'],radius:[],lengths:['Ø 914.40'],angles:0},
      ellipse:{texts:9,diameter:[],radius:[],lengths:[],angles:0},
      oval:{texts:15,diameter:[],radius:['R 304.80','R 304.80'],lengths:['(914.40)','(914.40)','R 304.80','R 304.80'],angles:0},
      /* Прямоугольник — габарит с четырёх сторон (владелец, 04.12.2026): плюс ширина сверху и высота справа, каждый с дюймами. */
      rect:{texts:13,diameter:[],radius:[],lengths:[],angles:0}
    });
    const customShape = await p.evaluate(() => {
      const creation=shapePresetChoices().map(x=>x.id);
      /* Вырезы ушли из списка создания, но сохранённая форма обязана открыться:
         тип остаётся в каталоге и показывается в селекте своей же формы. */
      const legacy=normalizeShapeDef({id:'old-notch',type:'notch-middle',w:'48',h:'36',params:{width:'8',depth:'8',fromLeft:'20'}});
      const legacyResult=ShapeModule.compute(legacy);
      const sized=normalizeShapeDef({id:'c1',type:'custom',w:'99',h:'99',polygon:[{id:'PV1',x:'0',y:'0'},{id:'PV2',x:'0',y:'20'},{id:'PV3',x:'30',y:'20'},{id:'PV4',x:'30',y:'5'},{id:'PV5',x:'12',y:'0'}]});
      const cross=ShapeModule.compute(normalizeShapeDef({id:'c2',type:'custom',polygon:[{id:'PV1',x:'0',y:'0'},{id:'PV2',x:'30',y:'30'},{id:'PV3',x:'30',y:'0'},{id:'PV4',x:'0',y:'30'}]}));
      const dup=ShapeModule.compute(normalizeShapeDef({id:'c3',type:'custom',polygon:[{id:'PV1',x:'0',y:'0'},{id:'PV2',x:'0',y:'20'},{id:'PV3',x:'0',y:'20'},{id:'PV4',x:'30',y:'20'},{id:'PV5',x:'30',y:'0'}]}));
      tab='configurators';subtab='shape';openShapeNew('custom');
      const ui={readonly:!!(document.querySelector('#shapeWField')||{}).readOnly,label:document.querySelector('#shapeWField')?.previousElementSibling?.textContent||''};
      setPolygonCoord(2,'x','60');
      const live={draft:sDraft.w,field:(document.querySelector('#shapeWField')||{}).value||''};
      sEdit=null;sDraft=null;render();
      return {notchInCreation:creation.filter(id=>id.indexOf('notch')===0),
        customOffered:creation.indexOf('custom')>=0,
        legacy:{valid:legacyResult.valid,points:(legacyResult.points||[]).length,shown:shapePresetChoices('notch-middle').map(x=>x.id).filter(id=>id.indexOf('notch')===0)},
        sized:{w:sized.w,h:sized.h},
        crossError:(cross.errors||[])[0]||'',
        dupError:(dup.errors||[])[0]||'',
        ui:ui,live:live};
    });
    eq('Custom Shape ведёт габарит по точкам, а notch-типы ушли из создания', customShape, {
      notchInCreation:[],customOffered:true,
      legacy:{valid:true,points:8,shown:['notch-middle']},
      sized:{w:'30',h:'20'},
      crossError:'Finished contour self-intersects.',
      dupError:'Custom Shape point PV3 repeats point PV2.',
      ui:{readonly:true,label:'B · Width · from points'},
      live:{draft:'60',field:'60'}
    });
    const customCutting = await p.evaluate(() => {
      const points=[{id:'PV1',x:'0',y:'0'},{id:'PV2',x:'0',y:'40'},{id:'PV3',x:'18',y:'40'},{id:'PV4',x:'18',y:'22'},{id:'PV5',x:'30',y:'22'},{id:'PV6',x:'30',y:'40'},{id:'PV7',x:'48',y:'40'},{id:'PV8',x:'48',y:'0'}];
      const d=normalizeShapeDef({id:'custom-concave',type:'custom',thickness:'6',polygon:points}),plain=ShapeModule.compute(d);
      points.forEach(function(v){d.edgeOps['E:'+v.id]=[shapeNormalizeOp({type:'Flat Polish'})];});
      const r=ShapeModule.compute(d),payload=ShapeModule.machinePayload(r);
      const reversed=points.slice().reverse().map(function(v,i){return {id:'RV'+(i+1),x:v.x,y:v.y};});
      const rd=normalizeShapeDef({id:'custom-concave-reversed',type:'custom',thickness:'6',polygon:reversed});
      reversed.forEach(function(v){rd.edgeOps['E:'+v.id]=[shapeNormalizeOp({type:'Flat Polish'})];});
      const rr=ShapeModule.compute(rd),rb=fabEdgeBounds(r.cutting.points),rrb=fabEdgeBounds(rr.cutting.points);
      const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
      const legacy=normalizeShapeDef({id:'legacy-notch',type:'notch-middle',w:'48',h:'36',params:{width:'8',depth:'8',fromLeft:'20'}}),legacyResult=ShapeModule.compute(legacy);
      return {valid:r.valid,finished:plain.points,plainSame:same(plain.cutting&&plain.cutting.points,plain.points),removed:r.cutting&&r.cutting.notchesRemoved,
        pointCount:r.cutting&&r.cutting.points.length,allowances:r.cutting&&r.cutting.allowances.filter(x=>x>0).length,machineSame:same(payload&&payload.outer&&payload.outer.points,r.cutting&&r.cutting.points),warning:(r.cutting&&r.cutting.warnings||[]).some(x=>x.indexOf('Notches and cutouts are excluded')>=0),
        orientation:{ccwValid:rr.valid,cwBounds:[rb.minX,rb.minY,rb.maxX,rb.maxY],ccwBounds:[rrb.minX,rrb.minY,rrb.maxX,rrb.maxY],cwArea:Math.abs(fabSignedArea(r.cutting.points)),ccwArea:Math.abs(fabSignedArea(rr.cutting.points))},
        legacyRemoved:legacyResult.cutting&&legacyResult.cutting.notchesRemoved,legacyWarning:(legacyResult.cutting&&legacyResult.cutting.warnings||[]).some(x=>x.indexOf('Notches and cutouts are excluded')>=0)};
    });
    /* С 10.12.2026 (владелец: «никаких внутренних в cutting table — может угробить стекло») стол режет внешнюю оболочку и у
       Custom Shape: выемка 12 × 18 делается после кромки, фигура (finished) — как есть. */
    eq('Custom Shape: на стол — внешняя оболочка, выемка после кромки (с предупреждением); фигура как есть', customCutting, {
      valid:true,
      finished:[[0,0],[0,40],[18,40],[18,22],[30,22],[30,40],[48,40],[48,0]],
      plainSame:false,removed:4,pointCount:4,allowances:4,machineSame:true,warning:true,
      orientation:{ccwValid:true,cwBounds:[-0.0625,-0.0625,48.0625,40.0625],ccwBounds:[-0.0625,-0.0625,48.0625,40.0625],cwArea:1931.015625,ccwArea:1931.015625},
      /* снятых точек выреза — все четыре: правило реза одно для всех фигур (14.12.2026) */legacyRemoved:4,legacyWarning:true
    });
    /* Свободный контур сохраняет цвет сторон и размеры скосов. Буквы
       остаются только в редакторе, где выбирают обработку кромки. */
    const customDrawing = await p.evaluate(() => {
      const pts=[{id:'PV1',x:'0',y:'0'},{id:'PV2',x:'0',y:'30'},{id:'PV3',x:'36',y:'30'},{id:'PV4',x:'36',y:'12'},{id:'PV5',x:'20',y:'0'}];
      const d=normalizeShapeDef({id:'c-draw',type:'custom',polygon:pts});
      const r=ShapeModule.compute(d);
      const parse=o=>new DOMParser().parseFromString(ShapeModule.productionSvg(r,o),'image/svg+xml');
      const screen=parse({}),sheet=parse({sheet:true});
      const poly=normalizeShapeDef(Object.assign(newShapeDef('polygon'),{params:{sides:'5',sideLength:'12'}}));
      const polyDoc=new DOMParser().parseFromString(ShapeModule.productionSvg(ShapeModule.compute(poly),{}),'image/svg+xml');
      tab='configurators';subtab='shape';openShapeNew('custom');
      sDraft.polygon=pts.map(p=>Object.assign({},p));shapeCustomApplyResolved();sEdgeworkOpen=true;sView='cutting';render();
      const ui={edgework:[...document.querySelectorAll('.shape-edge-code b')].map(b=>b.textContent),
        border:[...document.querySelectorAll('.shape-border-edge b')].map(b=>b.textContent)};
      sEdgeworkOpen=false;sEdit=null;sDraft=null;render();
      return {labels:[...screen.querySelectorAll('.shape-edge-label-outside,.shape-inch-edge-length')].map(t=>t.textContent.trim()),
        colors:[...new Set([...screen.querySelectorAll('line[stroke-width="2.4"]')].map(l=>l.getAttribute('stroke')))],
        monoLetters:[...sheet.querySelectorAll('.shape-edge-letter')].map(t=>t.textContent.trim()),
        polygonLabels:[...polyDoc.querySelectorAll('.shape-edge-label-outside,.shape-inch-edge-length')].map(t=>t.textContent.trim()),
        machineId:[...screen.querySelectorAll('.shape-edge-label-outside,.shape-inch-edge-length')].some(t=>t.textContent.indexOf('PV')>=0),
        ui:ui};
    });
    eq('Custom Shape и Polygon: размеры без букв на чертеже, выбор сторон в редакторе', customDrawing, {
      labels:['30','36','18','20','20'],
      colors:['#153470','#6e4a19','#4e274b','#034a2e','#156d8b'],
      monoLetters:[],
      polygonLabels:['12','12','12','12','12'],
      machineId:false,
      ui:{edgework:['A','B','C','D','E'],border:['A','B','C','D','E']}
    });
    eq('все типы: на чертеже и в печати нет букв и внешней рамки, метрика сохраняет дюймы', await p.evaluate(() => {
      const custom=normalizeShapeDef({id:'inch-custom',type:'custom',polygon:[
        {id:'PV1',x:'0',y:'0'},{id:'PV2',x:'40 13/16',y:'0'},
        {id:'PV3',x:'40 13/16',y:'55 5/16'},{id:'PV4',x:'0',y:'11/16'}]});
      const defs=['smart','rectangle','triangle','parallelogram','raked','polygon','circle','ellipse','oval'].map(newShapeDef).concat(custom);
      const rows=defs.map(d=>{
        const r=ShapeModule.compute(d),parse=opts=>new DOMParser().parseFromString(ShapeModule.productionSvg(r,opts),'image/svg+xml');
        const screen=parse({metric:{}}),sheet=parse({metric:{},sheet:true});
        return {type:d.type,valid:r.valid,letters:screen.querySelectorAll('.shape-edge-letter').length+sheet.querySelectorAll('.shape-edge-letter').length,
          frame:screen.querySelectorAll('rect[stroke-dasharray="7 6"]').length+sheet.querySelectorAll('rect[stroke-dasharray="7 6"]').length,
          inches:screen.querySelectorAll('.shape-inch-reference').length>=2&&sheet.querySelectorAll('.shape-inch-reference').length>=2};
      });
      /* Дюймы габаритов стоят каждый у своего мм-числа (владелец, 20.10.2026). */
      const c=parse=>[...parse.querySelectorAll('.shape-inch-overall')].map(x=>x.textContent).join(' '),customInches=c(new DOMParser().parseFromString(ShapeModule.productionSvg(ShapeModule.compute(custom),{metric:{}}),'image/svg+xml'));
      return {all:rows.every(x=>x.valid&&!x.letters&&!x.frame&&x.inches),customInches:customInches.includes('40 13/16')&&customInches.includes('55 5/16')};
    }), {all:true,customInches:true});
    const paraUi = await p.evaluate(() => {
      const prevTab=tab,prevSub=subtab;tab='configurators';subtab='shape';openShapeNew('parallelogram');
      sDraft.w='37 1/2';sDraft.h='80';Object.assign(sDraft.params,{measureMode:'diagonal-angle',diagonal:'81',angle:'9.01',slopeDirection:'right'});render();
      const modes=[...document.querySelectorAll('.shape-para-editor select option')].map(x=>x.textContent.trim());
      const directions=[...document.querySelectorAll('.shape-para-directions button')].map(x=>x.textContent.trim());
      const right={heightReadonly:document.getElementById('shapeHField').readOnly,height:document.getElementById('shapeHField').value};
      setShapeParaDirection('up');
      const up={widthReadonly:document.getElementById('shapeWField').readOnly,width:document.getElementById('shapeWField').value,hasInch:document.getElementById('shapeWField').value.includes('″')};
      sEdit=null;sDraft=null;tab=prevTab;subtab=prevSub;render();return {modes,directions,right,up};
    });
    eq('Parallelogram UI: четыре Measure и четыре Slope Direction', {modes:paraUi.modes,directions:paraUi.directions}, {
      modes:['Height and OOS','Height and Diagonal','Diagonal and Angle','Height and Angle'],directions:['←Left','→Right','↑Up','↓Down']
    });
    eq('Parallelogram UI: расчётное поле меняется при повороте, знак дюйма в input не пишется', paraUi, {
      modes:['Height and OOS','Height and Diagonal','Diagonal and Angle','Height and Angle'],directions:['←Left','→Right','↑Up','↓Down'],
      right:{heightReadonly:true,height:'80'},up:{widthReadonly:true,width:'80',hasInch:false}
    });
    /* Порядок цеха: рез → кромка → отверстия/нотчи. Всё, что после кромки,
       базируется на обработанном крае и в cutting-файл не попадает никогда. */
    eq('отверстия, вырезы и фурнитура НЕ попадают в cutting payload', {valid:schemaV2.valid,rounded:schemaV2.rounded,holes:schemaV2.payloadHoles,cutouts:schemaV2.payloadCutouts,hardware:schemaV2.payloadHardware,stampLeaked:schemaV2.stampLeaked}, {valid:true,rounded:true,holes:0,cutouts:0,hardware:0,stampLeaked:false});
    eq('готовый чертёж сохраняет отверстия и вырезы', {holes:schemaV2.finishedHoles,cutouts:schemaV2.finishedCutouts}, {holes:1,cutouts:1});
    eq('припуск Flat Polish меняет cutting contour', schemaV2.allowance, true);
    eq('Generic DXF содержит только внешний контур', schemaV2.dxf, true);
    ok('маршрут выводится из геометрии', schemaV2.requirements.includes('POLISHING')&&schemaV2.requirements.includes('DRILLING')&&schemaV2.requirements.includes('CNC'));
    eq('конфликтующие finishes блокируются', schemaV2.conflict, false);
    eq('некорректный параметр preset не заменяется default', schemaV2.badParam, false);
    eq('круг имеет один физический диаметр', {equal:schemaV2.circle,mismatch:schemaV2.badCircle}, {equal:true,mismatch:false});

    const stampModel = await p.evaluate(() => {
      const d=newShapeDef('rectangle');d.id='stamp-drawn';d.w='48';d.h='36';
      const emptyFingerprint=shapeFingerprint(d);
      d.features=[shapeNormalizeFeature({id:'stamp-1',type:'stamp',x:'46',y:'2',text:'HS Stamp'})];
      const r=ShapeModule.compute(d),withStamp=shapeFingerprint(d),production=ShapeModule.productionSvg(r),payload=ShapeModule.machinePayload(r);
      const moved=normalizeShapeDef(JSON.parse(JSON.stringify(d)));moved.features[0].x='45';const movedFingerprint=shapeFingerprint(moved);
      d.dims={'stamp-1':{h:{ref:'left',off:2},v:{ref:'top',hide:true}}};
      const withUiDims=shapeFingerprint(normalizeShapeDef(d));
      const legacy=shapeNormalizeFeature({id:'old-stamp',type:'stamp',x:'4',y:'2',text:'TEMPER'});
      const own=shapeNormalizeFeature({id:'own-stamp',type:'stamp',x:'4',y:'2',stampType:'OWN Stamp',text:'ACME & CO'});
      const ownDef=newShapeDef('rectangle');ownDef.w='48';ownDef.h='36';ownDef.features=[own];
      const ownResult=ShapeModule.compute(ownDef),ownDrawing=ShapeModule.productionSvg(ownResult);
      const external=newShapeDef('rectangle');external.id='stamp-dxf';external.thickness='6';external.source={kind:'dxf',fileName:'stamp.dxf',fileSize:1200,uploadedAt:'2026-09-01T12:00:00.000Z',note:'',preview:{units:'in',points:[[0,0],[48,0],[48,36],[0,36]],width16:768,height16:576}};
      const externalEmpty=shapeFingerprint(external);external.features=[shapeNormalizeFeature({id:'stamp-dxf-1',type:'stamp',x:'46',y:'2',text:'Lami Stamp'})];
      const externalResult=ShapeModule.dxfProductionResult(external),externalMoved=shapeFingerprint(external);
      external.features[0].x='60';const externalOutside=ShapeModule.dxfProductionResult(external);
      return {types:SHAPE_STAMP_TYPES.slice(),valid:r.valid,point:r.featureGeometry.stamps[0].point,text:r.featureGeometry.stamps[0].text,
        drawing:production.includes('shape-temper-stamp')&&production.includes('HS Stamp'),machine:JSON.stringify(payload).includes('HS Stamp'),
        fingerprint:{added:emptyFingerprint!==withStamp,moved:withStamp!==movedFingerprint,dimsIgnored:withStamp===withUiDims},legacy:{type:legacy.stampType,text:legacy.text},
        own:{type:own.stampType,text:ownResult.featureGeometry.stamps[0].text,drawing:ownDrawing.includes('ACME &amp; CO')},
        external:{valid:externalResult.valid,text:externalResult.featureGeometry.stamps[0].text,changed:externalEmpty!==externalMoved,outside:externalOutside.valid}};
    });
    eq('штамп хранит четыре коротких типа и остаётся только на производственном чертеже', {
      types:stampModel.types,valid:stampModel.valid,point:stampModel.point,text:stampModel.text,drawing:stampModel.drawing,machine:stampModel.machine,legacy:stampModel.legacy,own:stampModel.own
    }, {types:['Temp Stamp','HS Stamp','Lami Stamp','OWN Stamp'],valid:true,point:[46,2],text:'HS Stamp',drawing:true,machine:false,legacy:{type:'OWN Stamp',text:'TEMPER'},own:{type:'OWN Stamp',text:'ACME & CO',drawing:true}});
    eq('позиция штампа меняет ревизию, оформление размеров — нет; DXF проверяет контур', stampModel.fingerprint, {added:true,moved:true,dimsIgnored:true});
    eq('штамп поддерживается и на производственном чертеже внешнего DXF', stampModel.external, {valid:true,text:'Lami Stamp',changed:true,outside:false});

    const sandblastModel = await p.evaluate(() => {
      const d=newShapeDef('rectangle');d.id='sandblast-drawn';d.w='48';d.h='36';
      const empty=shapeFingerprint(d);d.features=[shapeNormalizeFeature({id:'sand-1',type:'sandblast',x:'24',y:'18',coverage:'full',side:'front'})];
      const r=ShapeModule.compute(d),drawing=ShapeModule.productionSvg(r),payload=ShapeModule.machinePayload(r),withMark=shapeFingerprint(d);
      const bad=normalizeShapeDef(JSON.parse(JSON.stringify(d)));bad.features[0].x='60';
      const external=newShapeDef('rectangle');external.id='sandblast-dxf';external.thickness='6';external.source={kind:'dxf',fileName:'sandblast.dxf',fileSize:1200,uploadedAt:'2026-09-01T12:00:00.000Z',note:'',preview:{units:'in',points:[[0,0],[48,0],[48,36],[0,36]],width16:768,height16:576}};
      const externalEmpty=shapeFingerprint(external);external.features=[shapeNormalizeFeature({id:'sand-dxf-1',type:'sandblast',x:'24',y:'18',coverage:'pattern',side:'back'})];
      const externalResult=ShapeModule.dxfProductionResult(external),externalMarked=shapeFingerprint(external);external.features[0].y='50';const externalOutside=ShapeModule.dxfProductionResult(external);
      const normalized=shapeNormalizeFeature({type:'sandblast',coverage:'unknown',side:'unknown'});
      return {valid:r.valid,point:r.featureGeometry.sandblasts[0].point,text:r.featureGeometry.sandblasts[0].text,
        drawing:drawing.includes('shape-sandblast-mark')&&drawing.includes('SANDBLAST · FRONT')&&drawing.includes('>FULL COVERED<'),
        requirement:r.requirements.filter(q=>q.stationClass==='SAND').map(q=>[q.operation,q.params.coverage,q.params.side]),
        machine:JSON.stringify(payload).includes('SANDBLAST'),fingerprint:empty!==withMark,outside:ShapeModule.compute(bad).valid,
        normalized:[normalized.coverage,normalized.side],external:{valid:externalResult.valid,text:externalResult.featureGeometry.sandblasts[0].text,changed:externalEmpty!==externalMarked,outside:externalOutside.valid}};
    });
    eq('Sandblast хранит покрытие и сторону, печатается текстом и не попадает в cutting payload', sandblastModel,
      {valid:true,point:[24,18],text:'SANDBLAST · FULL COVERED · FRONT',drawing:true,requirement:[['Sandblast · Full covered · Front','full','front']],machine:false,fingerprint:true,outside:false,normalized:['full','front'],external:{valid:true,text:'SANDBLAST · PATTERN · BACK',changed:true,outside:false}});

    const slenderSandblast = await p.evaluate(() => {
      const d=newShapeDef('rectangle');d.w='20';d.h='80';
      ['A','B','C','D'].forEach(id=>d.edgeOps[id]=[shapeNormalizeOp({type:'Flat Polish'})]);
      d.features=[shapeNormalizeFeature({id:'sand-slender',type:'sandblast',x:'10',y:'40',coverage:'full',side:'front'})];
      const r=ShapeModule.compute(d),F=shapeDrawingFrame(r.points),spec=shapeSandblastDrawingSpec(d.features[0],F.W*F.sc),svg=ShapeModule.productionSvg(r);
      const markAt=svg.indexOf('shape-sandblast-mark'),lastEdgeLabelAt=svg.lastIndexOf('FP');
      return {valid:r.valid,glassPx:Math.round(F.W*F.sc*10)/10,width:spec.w,font:spec.font,lines:spec.lines,
        ratio:Math.round(spec.w/(F.W*F.sc)*1000)/1000,edgeLabelsAbove:markAt>=0&&lastEdgeLabelAt>markAt};
    });
    eq('Sandblast на узком стекле 20×80 масштабируется и не закрывает подписи кромки', slenderSandblast,
      {valid:true,glassPx:120,width:108,font:8.7,lines:['SANDBLAST · FRONT','FULL COVERED'],ratio:.9,edgeLabelsAbove:true});

    /* --- Safety Border ------------------------------------------------
       Защитный отступ при резке и ломке вдоль скошенных и дуговых кромок.
       В контур реза НЕ входит: деталь режется по finished + припуск кромки.
       Бордер говорит раскрою, сколько пустого места оставить — и до соседней
       детали, и до края листа. Клиент за него платит (лист расходуется из-за
       его скоса), поэтому он входит в оплачиваемый габарит. */
    const border = await p.evaluate(() => {
      const mk=(type,th,b)=>{const d=newShapeDef(type);d.w='48';d.h='36';d.thickness=String(th);if(b!=null)d.safetyBorder=String(b);return d;};
      const rect=ShapeModule.compute(mk('rectangle',10));
      const raked=ShapeModule.compute(mk('raked',10)),raked6=ShapeModule.compute(mk('raked',6)),raked19=ShapeModule.compute(mk('raked',19)),raked3=ShapeModule.compute(mk('raked',3));
      const over=ShapeModule.compute(mk('raked',10,'2 1/16')),odd=ShapeModule.compute(mk('raked',10,'1.03')),junk=ShapeModule.compute(mk('raked',10,'abc'));
      const plain=ShapeModule.compute(mk('raked',10)),withB=ShapeModule.compute(mk('raked',10,'3'));
      const pPlain=ShapeModule.machinePayload(plain),pWith=ShapeModule.machinePayload(withB);
      return {
        rect:{applies:rect.cutting.safetyBorder.applies,value:rect.cutting.safetyBorder.value},
        auto:{applies:raked.cutting.safetyBorder.applies,mm10:raked.cutting.safetyBorder.value,mm6:raked6.cutting.safetyBorder.value,state:raked.cutting.safetyBorder.state},
        outside:{mm19:{value:raked19.cutting.safetyBorder.value,manual:raked19.cutting.safetyBorder.manualRequired},mm3:{value:raked3.cutting.safetyBorder.value,manual:raked3.cutting.safetyBorder.manualRequired}},
        override:{state:over.cutting.safetyBorder.state,value:over.cutting.safetyBorder.value,rounded:odd.cutting.safetyBorder.value,junkState:junk.cutting.safetyBorder.state},
        contourSame:JSON.stringify(plain.cutting.points)===JSON.stringify(withB.cutting.points),
        outerSame:JSON.stringify(pPlain.outer)===JSON.stringify(pWith.outer),
        footprintGrows:(withB.cutting.footprint.width-withB.cutting.width)+(withB.cutting.footprint.height-withB.cutting.height),
        payloadValue:pWith.safetyBorder.value
      };
    });
    eq('прямые кромки под 90° бордера не требуют', border.rect, {applies:false,value:0});
    eq('скос требует бордер, значение автоматом от толщины', border.auto, {applies:true,mm10:1.5,mm6:1,state:'AUTO'});
    /* 16–19 mm получили авто-значение 1/2" (владелец, 31 августа 2026): редкие
       толщины, и этого бордера хватает. Ручной ввод остаётся обязательным
       только вне таблицы — тоньше 4 mm и толще 19 mm. */
    eq('15–19 мм — бордер 3″, 3 мм — 1″ (таблица цеха, 17 сентября 2026)', border.outside, {mm19:{value:3,manual:false},mm3:{value:1,manual:false}});
    eq('ручной ввод даёт OVERRIDE, дробь и округление 1/16″', border.override, {state:'OVERRIDE',value:2.0625,rounded:1,junkState:'AUTO'});
    eq('бордер НЕ меняет контур реза', {contour:border.contourSame,payloadOuter:border.outerSame}, {contour:true,payloadOuter:true});
    eq('бордер увеличивает оплачиваемый габарит и уходит в payload', {grew:border.footprintGrows,payload:border.payloadValue}, {grew:3,payload:3});

    /* Цеховая таблица припуска на рез. Значения подтверждены владельцем
       31 августа 2026: 16–19 мм раньше блокировали рез, потому что правила
       для них просто не было, а Rough Arris не увеличивает лист никогда —
       это ручная зачистка фаски, контур она не съедает. */
    eq('припуск на рез по толщине стекла', await p.evaluate(() => {
      const v=(type,mm)=>{const r=ShapeModule.productionAllowanceForOps([{type:type}],mm);return r.ok?r.value:'blocked';};
      return {
        arris:[v('Rough Arris',6),v('Rough Arris',19)],
        flat:[v('Flat Polish',6),v('Flat Polish',10),v('Flat Polish',12),v('Flat Polish',16),v('Flat Polish',19)],
        miter:[v('Mitering',16),v('Mitering',19)],
        bevel:[v('Beveling',16),v('Beveling',19)],
        cnc:[v('CNC Shape Polish',6),v('CNC Shape Polish',12),v('CNC Shape Polish',15),v('CNC Shape Polish',19)]
      };
    }), {arris:[0,0],flat:[1/16,1/8,3/16,.5,.5],miter:[.5,.5],bevel:[.5,.5],cnc:[.25,.25,.5,.5]});
    /* Таблица припуска должна быть ОДНА. Их было две: производственная и та, по
       которой ShapeModule.compute считает рез рассчитанной геометрии. После
       правки цеховых цифр они разошлись — рассчитанная геометрия продолжала
       блокировать рез на 16–19 mm, пока производственный путь уже считал 1/2".
       Тест сверяет обе точки входа, чтобы это не повторилось. */
    eq('припуск считается одной таблицей, а не двумя', await p.evaluate(() => {
      const mm=[3,4,5,6,8,10,12,15,16,19];
      const prod=type=>mm.map(m=>{const r=ShapeModule.productionAllowanceForOps([{type:type}],m);return r.ok?r.value:'blocked';});
      const feat=type=>mm.map(m=>shapeOperationAllowance(type,m));
      const gap=(type,m)=>{const r=ShapeModule.productionAllowanceForOps([{type:type}],m);return {prod:r.ok?r.value:'blocked',feat:shapeOperationAllowance(type,m)};};
      const d=newShapeDef('rectangle');d.w='30';d.h='50';d.thickness='19';
      d.edgeOps={A:[shapeNormalizeOp({type:'Flat Polish'})]};
      return {
        flat:JSON.stringify(prod('Flat Polish'))===JSON.stringify(feat('Flat Polish')),
        cnc:JSON.stringify(prod('CNC Shape Polish'))===JSON.stringify(feat('CNC Shape Polish')),
        unconfigured:gap('Flat Polish',7),
        calculated19:ShapeModule.compute(d).valid
      };
    }), {flat:true,cnc:true,unconfigured:{prod:'blocked',feat:0},calculated19:true});

    const dxfSource = await p.evaluate(() => {
      const legacy=normalizeShapeDef({id:'legacy',name:'Legacy',type:'rectangle',w:'48',h:'36',smart:ssNormalize({})});
      /* Эталон — payload ДО появления способа изготовления нотча: у ручного
         нотча поле в отпечаток не входит, иначе одно его появление сменило бы
         отпечаток каждой уже сохранённой фигуре. */
      const oldFingerprint=(def=>{const sm=Object.assign({},def.smart);delete sm.notch;const src=JSON.stringify({type:def.type,w:def.w,h:def.h,thickness:def.thickness,params:def.params,polygon:def.polygon,smart:sm,features:def.features,edgeOps:def.edgeOps});let h=2166136261;for(let i=0;i<src.length;i++){h^=src.charCodeAt(i);h=Math.imul(h,16777619);}return 'shp-'+(h>>>0).toString(16).padStart(8,'0');})(legacy);
      const sample='0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n1\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n90\n4\n70\n1\n10\n-0.062693900897917293\n20\n-0.062339039673932138\n10\n0.18769175581660708\n20\n80.56184242240289\n10\n23.874610399584448\n20\n80.813162514113941\n10\n24.375388895415785\n20\n-0.12516187462589493\n0\nENDSEC\n0\nEOF\n';
      const parsed=shapeParseFusionDxf(sample),d=newShapeDef('rectangle');d.id='fusion';d.source={kind:'dxf',fileName:'panel-01.DXF',fileSize:54321,uploadedAt:'2026-08-24T15:00:00.000Z',note:'shop copy',preview:parsed.preview};
      const r=ShapeModule.compute(d),m=newMuntinDef(d.id),mr=MuntinModule.compute(d,m);
      const badUnits=shapeParseFusionDxf(sample.replace('$INSUNITS\n70\n1','$INSUNITS\n70\n4'));
      const openContour=shapeParseFusionDxf(sample.replace('90\n4\n70\n1','90\n4\n70\n0'));
      const bad=ShapeModule.compute(Object.assign({},d,{source:{kind:'dxf',fileName:'panel.txt',fileSize:0,uploadedAt:''}}));
      const concavePoints=[[0,0],[0,40],[18,40],[18,22],[30,22],[30,40],[48,40],[48,0]],concave=normalizeShapeDef({id:'fusion-concave',type:'rectangle',w:'48',h:'40',thickness:'6',source:{kind:'dxf',fileName:'concave.DXF',fileSize:54321,uploadedAt:'2026-08-24T15:00:00.000Z',note:'',preview:{units:'in',points:concavePoints,width16:768,height16:640}}}),concaveResult=ShapeModule.dxfProductionResult(concave),concaveCut=concaveResult.cutting,concavePayload=ShapeModule.machinePayload(concaveResult),concaveDxf=ShapeModule.genericDxf(concaveResult);
      return {legacySource:legacy.source,legacyFingerprintStable:shapeFingerprint(legacy)===oldFingerprint,
        parsed:{ok:parsed.ok,width16:parsed.preview.width16,height16:parsed.preview.height16,points:parsed.preview.points.length,mm:badUnits.ok&&[badUnits.preview.width16,badUnits.preview.height16],open:openContour.ok},
        external:{valid:r.valid,external:r.externalFile,sourceValid:r.sourceValid,cutting:!!r.cutting,fingerprint:!!r.fingerprint,width16:Math.round(r.width*16),height16:Math.round(r.height*16),billable:+(r.billableArea/144).toFixed(4)},
        muntin:{valid:mr.valid,code:mr.code},bad:{sourceValid:bad.sourceValid},concave:{valid:concaveResult.valid,cuttingValid:!!(concaveCut&&concaveCut.valid),points:concaveCut&&concaveCut.points.length,removed:concaveCut&&concaveCut.notchesRemoved,exact:!!(concaveCut&&JSON.stringify(concaveCut.points)===JSON.stringify(concavePoints)),machineExact:!!(concavePayload&&JSON.stringify(concavePayload.outer.points)===JSON.stringify(concavePoints)),dxfLines:(concaveDxf&&concaveDxf.match(/\nLINE\n/g)||[]).length}};
    });
    eq('legacy Shape получает drawn source без изменения fingerprint', {source:dxfSource.legacySource,stable:dxfSource.legacyFingerprintStable}, {source:{kind:'drawn',fileName:'',fileSize:0,uploadedAt:'',note:''},stable:true});
    eq('Fusion DXF читается в inches и округляется до 1/16; файл в мм пересчитывается', dxfSource.parsed, {ok:true,width16:391,height16:1295,points:4,mm:[15,51],open:false});
    eq('DXF source fail-closed для Cutting Geometry, но даёт габариты и billable area', dxfSource.external, {valid:false,external:true,sourceValid:true,cutting:false,fingerprint:true,width16:391,height16:1295,billable:13.7355});
    eq('Muntin ложится на контур внешнего DXF (владелец, 23.12.2026), хотя сам DXF — не рассчитанная ERP-геометрия', dxfSource.muntin, {valid:true});
    eq('битый DXF source отклоняется', dxfSource.bad, {sourceValid:false});
    /* С 10.12.2026 стол режет внешнюю оболочку и у DXF (владелец: «никаких внутренних в cutting table — может угробить стекло»):
       вогнутый файл на стол — 4 точки оболочки, выемка после кромки; чертёж и Finished DXF — файл как есть. С 10.12 DXF пишет
       прямые LINE, а не точки POLYLINE: на стол — 4 прямые. */
    eq('вогнутый DXF: на стол — внешняя оболочка (выемка после кромки), файл на чертеже — как есть', dxfSource.concave, {valid:true,cuttingValid:true,points:4,removed:4,exact:false,machineExact:false,dxfLines:4});

    const manufacturing = await p.evaluate(() => {
      const base=newShapeDef('rectangle');base.id='mi-base';base.w='20';base.h='40';
      const d=normalizeShapeDef(JSON.parse(JSON.stringify(base)));
      d.manufacturingItems=[
        shapeNormalizeManufacturingItem({id:'mh',type:'hole',x:3.0625,y:12.125,diameter:'3/4',hRef:'left',vRef:'bottom'}),
        shapeNormalizeManufacturingItem({id:'mc',type:'clamp',edge:'right',distance:6.125}),
        shapeNormalizeManufacturingItem({id:'mg',type:'hinge',edge:'bottom',distance:7.5})
      ];
      const r=ShapeModule.compute(d),payload=ShapeModule.machinePayload(r);
      const req=(r.requirements||[]).filter(q=>q.source==='MANUFACTURING');
      const machineReq=(payload&&payload.requirements||[]).filter(q=>q.source==='MANUFACTURING');
      const dxf=normalizeShapeDef(newShapeDef('rectangle'));dxf.id='mi-dxf';dxf.source={kind:'dxf',fileName:'mi.dxf',fileSize:1200,uploadedAt:'2026-08-24T15:00:00.000Z',note:'',preview:{units:'in',points:[[0,0],[20,0],[20,40],[0,40]],width16:320,height16:640}};dxf.manufacturingItems=[shapeNormalizeManufacturingItem({id:'dc',type:'clamp',edge:'left',distance:4})];
      const dr=ShapeModule.compute(dxf);
      return {
        valid:r.valid,
        count:r.definition.manufacturingItems.length,
        hole:[r.definition.manufacturingItems[0].x,r.definition.manufacturingItems[0].y,r.definition.manufacturingItems[0].diameter],
        edge:[r.definition.manufacturingItems[1].edge,r.definition.manufacturingItems[1].distance],
        req:req.map(q=>q.stationClass+':'+q.operation).sort(),
        cutting:[r.cutting.holes.length,r.cutting.hardware.length],
        machineReq:machineReq.length,
        fingerprintChanged:shapeFingerprint(d)!==shapeFingerprint(base),
        external:{sourceValid:dr.sourceValid,requirements:(dr.requirements||[]).filter(q=>q.source==='MANUFACTURING').map(q=>q.operation)}
      };
    });
    eq('Manufacturing items сохраняются в ревизии и дают требования цеху', {valid:manufacturing.valid,count:manufacturing.count,hole:manufacturing.hole,edge:manufacturing.edge,req:manufacturing.req}, {valid:true,count:3,hole:[3.0625,12.125,'3/4'],edge:['right',6.125],req:['DRILLING:Drill Hole','SERVICE:Clamp','SERVICE:Hinge']});
    eq('Manufacturing items не попадают в Cutting Geometry / machine payload', {cutting:manufacturing.cutting,machineReq:manufacturing.machineReq}, {cutting:[0,0],machineReq:0});
    eq('Manufacturing items меняют fingerprint ревизии, DXF сохраняет requirements отдельно', {fingerprint:manufacturing.fingerprintChanged,external:manufacturing.external}, {fingerprint:true,external:{sourceValid:true,requirements:['Clamp']}});

    const holeDouble = await p.evaluate(() => {
      const legacy=shapeNormalizeManufacturingItem({id:'single',type:'hole',x:3,y:4,diameter:'3/4',hRef:'left',vRef:'bottom'});
      const pair=shapeNormalizeManufacturingItem({id:'double',type:'hole',x:4,y:5,diameter:'3/4',hRef:'left',vRef:'bottom',count:2,spacing:'2 1/16',axis:'horizontal'});
      const d=newShapeDef('rectangle');d.w='20';d.h='40';d.manufacturingItems=[pair];const r=ShapeModule.compute(d),req=r.requirements.find(q=>q.id==='MANUFACTURING:double');
      const overlap=newShapeDef('rectangle');overlap.w='20';overlap.h='40';overlap.manufacturingItems=[shapeNormalizeManufacturingItem({id:'overlap',type:'hole',x:4,y:5,diameter:'1',count:2,spacing:'1/2',axis:'horizontal'})];
      const outside=newShapeDef('rectangle');outside.w='20';outside.h='40';outside.manufacturingItems=[shapeNormalizeManufacturingItem({id:'outside',type:'hole',x:19,y:5,diameter:'3/4',count:2,spacing:'2',axis:'horizontal'})];
      const external=newShapeDef('rectangle');external.thickness='6';external.source={kind:'dxf',fileName:'hole-double.dxf',fileSize:900,uploadedAt:'2026-09-01T12:00:00.000Z',note:'',preview:{units:'in',points:[[0,0],[20,0],[20,40],[0,40]],width16:320,height16:640}};external.manufacturingItems=[pair];const er=ShapeModule.dxfProductionResult(external);
      return {legacyKeys:Object.keys(legacy).sort(),pair:{count:pair.count,spacing:pair.spacing,axis:pair.axis,centers:shapeHoleCenters(pair)},valid:r.valid,
        req:[req.operation,req.params.count,req.params.spacing,req.params.axis,req.params.centers],overlap:ShapeModule.compute(overlap).valid,outside:ShapeModule.compute(outside).valid,
        external:{valid:er.valid,operation:er.requirements.find(q=>q.id==='MANUFACTURING:double').operation}};
    });
    eq('Hole Double хранит C-C и направление, даёт два центра и остаётся обратно совместимым с Single', holeDouble,
      {legacyKeys:['diameter','hRef','id','note','type','vRef','x','y'],pair:{count:2,spacing:2.0625,axis:'horizontal',centers:[[4,5],[6.0625,5]]},valid:true,req:['Drill Hole × 2',2,2.0625,'horizontal',[[4,5],[6.0625,5]]],overlap:false,outside:false,external:{valid:true,operation:'Drill Hole × 2'}});

    const holeTriple = await p.evaluate(() => {
      const triple=shapeNormalizeManufacturingItem({id:'triple',type:'hole',x:4,y:5,diameter:'3/4',hRef:'left',vRef:'bottom',count:3,verticalSpacing:'3 1/16',horizontalSpacing:'2 1/8',horizontalDirection:'right'});
      const d=newShapeDef('rectangle');d.w='20';d.h='40';d.manufacturingItems=[triple];d.dims={triple:{cv:{off:2},ch:{hide:true}}};const r=ShapeModule.compute(d),req=r.requirements.find(q=>q.id==='MANUFACTURING:triple'),normalized=normalizeShapeDef(d);
      const tight=newShapeDef('rectangle');tight.w='20';tight.h='40';tight.manufacturingItems=[shapeNormalizeManufacturingItem({id:'tight',type:'hole',x:4,y:5,diameter:'1',count:3,verticalSpacing:'1/2',horizontalSpacing:'2',horizontalDirection:'right'})];
      const outside=newShapeDef('rectangle');outside.w='20';outside.h='40';outside.manufacturingItems=[shapeNormalizeManufacturingItem({id:'outside-triple',type:'hole',x:4,y:39,diameter:'3/4',count:3,verticalSpacing:'2',horizontalSpacing:'2',horizontalDirection:'right'})];
      const external=newShapeDef('rectangle');external.thickness='6';external.source={kind:'dxf',fileName:'hole-triple.dxf',fileSize:900,uploadedAt:'2026-09-01T12:00:00.000Z',note:'',preview:{units:'in',points:[[0,0],[20,0],[20,40],[0,40]],width16:320,height16:640}};external.manufacturingItems=[triple];const er=ShapeModule.dxfProductionResult(external),ereq=er.requirements.find(q=>q.id==='MANUFACTURING:triple');
      return {stored:{count:triple.count,vertical:triple.verticalSpacing,horizontal:triple.horizontalSpacing,direction:triple.horizontalDirection},centers:shapeHoleCenters(triple),valid:r.valid,
        req:[req.operation,req.params.count,req.params.verticalSpacing,req.params.horizontalSpacing,req.params.horizontalDirection,req.params.centers],tight:ShapeModule.compute(tight).valid,outside:ShapeModule.compute(outside).valid,
        dims:normalized.dims.triple,external:{valid:er.valid,operation:ereq.operation,centers:ereq.params.centers}};
    });
    eq('Hole Triple хранит L-схему, два C-C и три центра; DXF использует тот же контракт', holeTriple,
      {stored:{count:3,vertical:3.0625,horizontal:2.125,direction:'right'},centers:[[4,5],[4,8.0625],[6.125,8.0625]],valid:true,req:['Drill Hole × 3',3,3.0625,2.125,'right',[[4,5],[4,8.0625],[6.125,8.0625]]],tight:false,outside:false,dims:{cv:{off:2},ch:{hide:true}},external:{valid:true,operation:'Drill Hole × 3',centers:[[4,5],[4,8.0625],[6.125,8.0625]]}});

    /* Виды меток — открытый список. Раньше нормализация отдавала 'hole' на
       любой незнакомый тип: патч на кромке превращался в отверстие в нулевой
       точке, то есть в чужую деталь. */
    const openKinds = await p.evaluate(() => {
      const patch=shapeNormalizeManufacturingItem({id:'p',type:'patch',edge:'top',distance:6,modelId:'hw-patch-ph20',model:'PH20'});
      const own=shapeNormalizeManufacturingItem({id:'v',type:'pivot',edge:'left',distance:3});
      const junk=shapeNormalizeManufacturingItem({id:'j',type:'ПЕТЛЯ 1',edge:'left',distance:3});
      const d=normalizeShapeDef(newShapeDef('rectangle'));d.w='20';d.h='40';d.manufacturingItems=[patch,own];
      const r=ShapeModule.compute(d),payload=ShapeModule.machinePayload(r);
      return {patch:[patch.type,patch.edge,patch.distance,patch.modelId,patch.model],
        own:[own.type,own.edge,own.distance],junk:junk.type,
        req:(r.requirements||[]).filter(q=>q.source==='MANUFACTURING').map(q=>q.stationClass+':'+q.operation),
        models:(r.requirements||[]).filter(q=>q.source==='MANUFACTURING').map(q=>q.params.model),
        cutting:[r.cutting.holes.length,r.cutting.hardware.length,r.cutting.points.length],
        machineReq:(payload&&payload.requirements||[]).filter(q=>q.source==='MANUFACTURING').length};
    });
    eq('вид метки — открытый список, незнакомый тип не становится отверстием', {patch:openKinds.patch,own:openKinds.own,junk:openKinds.junk},
      {patch:['patch','top',6,'hw-patch-ph20','PH20'],own:['pivot','left',3],junk:'hole'});
    eq('патч и добавленный вид дают требование SERVICE с именем модели', {req:openKinds.req,models:openKinds.models}, {req:['SERVICE:Patch','SERVICE:Pivot'],models:['PH20','']});
    eq('патч и добавленный вид не попадают в Cutting Geometry / machine payload', {cutting:openKinds.cutting,machineReq:openKinds.machineReq}, {cutting:[0,0,4],machineReq:0});

    /* Отпечаток ревизии считается по JSON меток. Пустые поля модели в записи
       сдвинули бы его у КАЖДОЙ старой фигуры с зажимом или петлёй, и
       привязанная раскладка Muntin решила бы, что геометрия изменилась. */
    const modelSnapshot = await p.evaluate(() => {
      const legacy=shapeNormalizeManufacturingItem({id:'c1',type:'clamp',edge:'left',distance:4});
      const named=shapeNormalizeManufacturingItem({id:'c2',type:'hinge',edge:'right',distance:6,modelId:'hw-hinge-vienna-180',model:'Vienna 180'});
      const base=normalizeShapeDef(newShapeDef('rectangle'));base.w='20';base.h='40';
      const withLegacy=JSON.parse(JSON.stringify(base));withLegacy.manufacturingItems=[legacy];
      const withNamed=JSON.parse(JSON.stringify(base));withNamed.manufacturingItems=[named];
      /* переименование в справочнике не переписывает принятый заказ */
      const row=hardwareModelById('hw-hinge-vienna-180'),before=row.name;row.name='Vienna 180 SS';
      const shown=hardwareItemModelName(named);row.name=before;
      return {legacyKeys:Object.keys(legacy).sort(),namedKeys:Object.keys(named).sort(),
        legacyFingerprint:shapeFingerprint(normalizeShapeDef(withLegacy)),
        namedChanges:shapeFingerprint(normalizeShapeDef(withNamed))!==shapeFingerprint(base),
        shown:shown,custom:hardwareItemIsCustomModel(shapeNormalizeManufacturingItem({id:'c3',type:'hinge',edge:'left',distance:1,model:'Своя петля'}))};
    });
    eq('метка без модели не меняет форму записи, отпечаток старой ревизии стоит на месте',
      {keys:modelSnapshot.legacyKeys,fingerprint:modelSnapshot.legacyFingerprint},
      {keys:['distance','edge','id','note','type'],fingerprint:'shp-ca83dccc'});
    /* Оформление размера — не геометрия. Если бы карта `dims` входила в
       отпечаток, решение «этот размер мешает, убери его с листа» выглядело бы
       как новая геометрия и поднимало тревогу у привязанной раскладки Muntin. */
    eq('оформление размеров не входит в отпечаток ревизии и переживает нормализацию', await p.evaluate(() => {
      const base=normalizeShapeDef(newShapeDef('rectangle'));base.w='20';base.h='40';
      base.manufacturingItems=[shapeNormalizeManufacturingItem({id:'m1',type:'patch',edge:'left',distance:6})];
      const plain=normalizeShapeDef(JSON.parse(JSON.stringify(base)));
      const styled=normalizeShapeDef(Object.assign(JSON.parse(JSON.stringify(base)),{dims:{m1:{e:{hide:true,off:3,ref:'end'}},junk:{q:{off:1}},empty:{h:{}}}}));
      return {same:shapeFingerprint(plain)===shapeFingerprint(styled),dims:styled.dims,
        clamped:normalizeShapeDef(Object.assign(JSON.parse(JSON.stringify(base)),{dims:{m1:{e:{off:99}}}})).dims};
    }), {same:true,dims:{m1:{e:{hide:true,off:3,ref:'end'}}},clamped:{m1:{e:{off:12}}}});
    eq('модель хранится снимком: переименование справочника не трогает заказ',
      {keys:modelSnapshot.namedKeys,changed:modelSnapshot.namedChanges,shown:modelSnapshot.shown,custom:modelSnapshot.custom},
      {keys:['distance','edge','id','model','modelId','note','type'],changed:true,shown:'Vienna 180',custom:true});

    /* Метрический лист — только производное представление готового контура.
       Проверяем отдельно математику и экранный переключатель, чтобы ни один
       машинный экспорт не получил скрытую зависимость от UI-состояния. */
    const metric = await p.evaluate(() => {
      const f = v => (+v).toFixed(2);
      const ref = {id:'metric-ref',name:'Metric reference',w:'40',h:'50',smart:ssNormalize({})};
      ref.smart.C.len='20';
      const rr=ShapeModule.compute(ref),rm=shapeMetricAnnotations(rr);
      const rectangle=newShapeDef('rectangle');rectangle.w='48';rectangle.h='36';
      const rectMetric=shapeMetricAnnotations(ShapeModule.compute(rectangle));
      const notchPoints=[[0,0],[4,0],[4,4],[2,4],[2,2],[0,2]];
      const notchResult={points:notchPoints,geometry:{pointEdgeIds:['A','B','C','D','E','F']}};
      const notch=shapeMetricAnnotations(notchResult),concave=notch.vertices.find(v=>!v.convex);
      const polygon=shapeMetricAnnotations({points:[[0,0],[7,0],[9,3],[6,8],[1,6]],geometry:{}});
      return {
        reference:{ids:rm.segments.map(s=>s.edgeId),lengths:rm.segments.map(s=>f(s.lengthMm)),angles:rm.vertices.map(v=>f(v.angleDeg)),sum:f(rm.vertices.reduce((a,v)=>a+v.angleDeg,0)),perimeter:f(rm.perimeterMm),box:[f(rm.bbox.widthMm),f(rm.bbox.heightMm)]},
        polygonSum:f(polygon.vertices.reduce((a,v)=>a+v.angleDeg,0)),polygonExpected:f((polygon.vertices.length-2)*180),
        rectangle:{lengths:rectMetric.segments.map(s=>f(s.lengthMm)),angles:rectMetric.vertices.map(v=>f(v.angleDeg)),perimeter:f(rectMetric.perimeterMm)},
        notch:concave&&{angle:f(concave.angleDeg),convex:concave.convex},
        slope:{length:f(rm.segments[1].lengthMm),bearing:rm.segments[1].bearingDeg},
        renderedUniqueLengths:(ShapeModule.productionSvg(rr,{metric:{}}).match(/class="shape-metric-length"/g)||[]).length,
        renderedInchReferences:(ShapeModule.productionSvg(rr,{metric:{}}).match(/class="shape-inch-reference(?:\s|\")/g)||[]).length
      };
    });
    eq('метрика эталона 40 × 50 × C20 совпадает с Fusion-образцом', metric.reference, {
      ids:['A','D','C','B'],lengths:['1270.00','1270.00','508.00','1016.00'],angles:['90.00','53.13','126.87','90.00'],sum:'360.00',perimeter:'4064.00',box:['1016.00','1270.00']
    });
    eq('сумма внутренних углов следует (N − 2) × 180', metric.polygonSum, metric.polygonExpected);
    /* Контур проекта обходится A → D → C → B, поэтому у прямоугольника
       вертикальная сторона идёт первой; полный набор чисел тот же. */
    eq('метрика прямоугольника 48 × 36', metric.rectangle, {lengths:['914.40','1219.20','914.40','1219.20'],angles:['90.00','90.00','90.00','90.00'],perimeter:'4267.20'});
    eq('вогнутая вершина нотча честно показывает 270°', metric.notch, {angle:'270.00',convex:false});
    ok('скошенная сторона возвращает гипотенузу и ненулевой bearing', metric.slope.length==='1270.00'&&metric.slope.bearing!==0&&Math.abs(metric.slope.bearing)!==90, metric.slope);
    eq('габаритные прямые рёбра не повторяют W/H, уникальные участки остаются', metric.renderedUniqueLengths, 2);
    eq('дюймы возвращаются один раз для W/H и уникальных участков', metric.renderedInchReferences, 4);

    const metricUi = await p.evaluate(() => {
      const oldTab=tab,oldSub=subtab;
      localStorage.removeItem(SHAPE_METRIC_STORAGE_KEY);localStorage.removeItem(SHAPE_METRIC_OFFSETS_STORAGE_KEY);sMetricDetail=false;sMetricOffsets={};sMetricDimEdit=null;sLayoutEdit=null;
      tab='configurators';subtab='shape';openShapeNew('rectangle');
      sDraft.w='48';sDraft.h='36';sDraft.name='Metric UI';sView='production';
      sDraft.features=[shapeNormalizeFeature({id:'metric-hole',type:'hole',diameter:'1/2',x:'10',y:'10',minEdge:'1/2'}),shapeNormalizeFeature({id:'metric-hw',type:'hardware',name:'Clamp',edgeId:'A',distance:'10',inset:'0',prepWidth:'2',prepHeight:'2',holeDia:'1/2'})];
      render();
      const r=shapeDraftResult(),fp=shapeFingerprint(r.definition),machine=JSON.stringify(ShapeModule.machinePayload(r)),dxf=ShapeModule.genericDxf(r),cutting=ShapeModule.cuttingSvg(r);
      const before={state:sMetricDetail,stored:localStorage.getItem(SHAPE_METRIC_STORAGE_KEY),layers:document.querySelectorAll('.shape-metric-layer').length,hatches:document.querySelectorAll('.shape-glass-hatch').length};
      toggleShapeMetricDetail();
      const layer=document.querySelector('.shape-metric-layer');
      const inchRef=layer&&layer.querySelector('.shape-inch-reference');
      const on={layers:document.querySelectorAll('.shape-metric-layer').length,lengths:layer&&layer.querySelectorAll('.shape-metric-length').length,angles:layer&&layer.querySelectorAll('.shape-metric-angle').length,featureLeak:layer&&/[Ø]|CUTOUT|Clamp/.test(layer.textContent),production:shapeDrawnProductionSvg(r,false).includes('shape-metric-layer'),cutting:cutting.includes('shape-metric-layer'),hierarchy:{imperialCount:document.querySelectorAll('.shape-imperial-layer').length,imperialEdgeLabels:document.querySelectorAll('.shape-edge-label-outside').length,inchLayers:layer&&layer.querySelectorAll('.shape-inch-reference-layer').length,inchLabels:layer&&layer.querySelectorAll('.shape-inch-reference').length,inchColor:inchRef&&inchRef.getAttribute('fill'),inchWeight:inchRef&&inchRef.getAttribute('font-weight'),summaryHasBox:/\d+\.\d{2}\s*×\s*\d/.test((layer&&(layer.querySelector('.shape-metric-summary')||{}).textContent)||''),overallFont:layer&&layer.querySelector('[data-metric-role="width"]').getAttribute('font-size'),overallWeight:layer&&layer.querySelector('[data-metric-role="width"]').getAttribute('font-weight'),color:layer&&layer.querySelector('[data-metric-role="width"]').getAttribute('fill'),contourFill:layer&&layer.querySelector('.shape-metric-contour').getAttribute('fill'),movable:layer&&layer.querySelectorAll('.shape-layout-item').length,hatches:document.querySelectorAll('.shape-glass-hatch').length,hatchLines:document.querySelectorAll('.shape-glass-hatch>g>line').length,cuttingHatch:cutting.includes('shape-glass-hatch')}};
      /* Раскладка мм — та же, что у дюймов: линия габарита тянется поперёк
         себя, лежит в самой форме (drawingLayout), печать её повторяет, но
         без меню и обработчиков (владелец, 20.10.2026). */
      const wKey='mm:overall:width',line=document.querySelector('.shape-metric-layer [data-layout-key="'+wKey+'|line"]');
      shapeLayoutNudge(wKey+'|line',0,40);
      const moved=document.querySelector('.shape-metric-layer [data-layout-key="'+wKey+'|line"]');
      shapeLayoutSelect(wKey);const menu=[...document.querySelectorAll('.shape-layout-menu text')].map(x=>x.textContent);
      const printSvg=shapeDrawnProductionSvg(shapeDraftResult(),false,{sheet:true}),printDoc=new DOMParser().parseFromString(printSvg,'image/svg+xml');
      const move={axis:line&&line.getAttribute('data-layout-axis'),transform:moved&&moved.getAttribute('transform'),stored:JSON.parse(JSON.stringify(sDraft.drawingLayout[wKey+'|line']||{})),menu:menu,
        printMatches:printDoc.querySelector('[data-layout-key="'+wKey+'|line"]').getAttribute('transform')==='translate(0 40)',printClean:!/(shape-layout-menu|onpointerdown)/.test(printSvg)};
      /* Углы в мм — по выбору (08.12.2026): прячем второй габарит высоты.  */
      const aKey=[...document.querySelectorAll('.shape-metric-layer .shape-layout-item')].map(g=>g.getAttribute('data-layout-key')).find(k=>k==='mm:overall:height2');
      shapeLayoutHide(aKey);
      const hiddenPrint=new DOMParser().parseFromString(shapeDrawnProductionSvg(shapeDraftResult(),false,{sheet:true}),'image/svg+xml');
      const hidden={key:aKey==='mm:overall:height2',screen:document.querySelectorAll('.shape-metric-layer .shape-layout-item[data-layout-key="'+aKey+'"]').length,ghosts:document.querySelectorAll('.shape-metric-layer .shape-layout-ghost').length,print:hiddenPrint.querySelectorAll('[data-layout-key="'+aKey+'"]').length,angles:document.querySelectorAll('.shape-metric-angle,.shape-angle-label').length,restore:document.querySelectorAll('.shape-hidden-layout button').length,stored:sDraft.drawingLayout[aKey]&&sDraft.drawingLayout[aKey].hide===true};
      shapeLayoutShow(aKey);shapeLayoutReset(wKey+'|line');
      sDraft.lites={'1':{inset:{A:'1',B:'1',C:'1',D:'1'},edgeOps:{}}};sEdgeLite=1;render();
      const liteLayer=document.querySelector('.shape-metric-layer');
      const lite={width:liteLayer&&liteLayer.querySelector('[data-metric-role="width"]').textContent,label:liteLayer&&liteLayer.querySelector('.shape-metric-summary').textContent};
      const stable={fingerprint:shapeFingerprint(shapeDraftResult().definition)===fp,machine:JSON.stringify(ShapeModule.machinePayload(shapeDraftResult()))===machine,dxf:ShapeModule.genericDxf(shapeDraftResult())===dxf,cutting:ShapeModule.cuttingSvg(shapeDraftResult())===cutting};
      setShapeMetricDetail(false);localStorage.removeItem(SHAPE_METRIC_OFFSETS_STORAGE_KEY);sMetricOffsets={};sMetricDimEdit=null;sLayoutEdit=null;sEdgeLite=null;sEdit=null;sDraft=null;tab=oldTab;subtab=oldSub;render();
      return {before,on,move,hidden,lite,stable};
    });
    eq('подробный мм-вид выключен по умолчанию', {before:metricUi.before,layers:metricUi.on.layers}, {before:{state:false,stored:null,layers:0,hatches:0},layers:1});
    eq('метрический SVG убирает повтор W/H; углы — по выбору, как на дюймовом (08.12.2026)', {lengths:metricUi.on.lengths,angles:metricUi.on.angles,featureLeak:metricUi.on.featureLeak,production:metricUi.on.production,cutting:metricUi.on.cutting}, {lengths:0,angles:0,featureLeak:false,production:true,cutting:false});
    eq('дюймовые справочные размеры серые и отдельно, метрика SemiBold', metricUi.on.hierarchy, {imperialCount:0,imperialEdgeLabels:0,inchLayers:4,inchLabels:4,inchColor:'#98a2b3',inchWeight:'600',summaryHasBox:false,overallFont:'16',overallWeight:'600',color:'#111827',contourFill:'#f2f4f7',movable:8,hatches:1,hatchLines:3,cuttingHatch:false});
    eq('мм-размер тянется как дюймовый, лежит в форме и печатается без меню', metricUi.move, {axis:'y',transform:'translate(0 40)',stored:{dy:40},menu:['A−','A+','↻','Hide','Reset'],printMatches:true,printClean:true});
    eq('Hide у мм-подписи: второй габарит высоты уходит с экрана и печати, кружок «+» и строка Hidden её возвращают; углов в мм без выбора нет', metricUi.hidden, {key:true,screen:0,ghosts:1,print:0,angles:0,restore:1,stored:true});
    ok('выбранный лайт использует свой inset-контур и назван в сводке', metricUi.lite.width==='1168.40'&&metricUi.lite.label.includes('Lite 2'), metricUi.lite);
    eq('переключатель не меняет fingerprint и машинные файлы', metricUi.stable, {fingerprint:true,machine:true,dxf:true,cutting:true});
    await c.close();
  }

  /* --- 3. modules/muntin — эталонный раскрой ----------------------- */
  {
    const { p, c } = await page();
    console.log('modules/muntin');
    const r = await p.evaluate(() => {
      const s = { id: 'g', name: 'g', w: '48', h: '36', smart: ssNormalize({}) };
      s.smart.C.len = '30';
      const m = { id: 'g', name: 'g', shapeId: 'g', muntin: defaultMuntinModel() };
      const res = MuntinModule.compute(s, m);
      return {
        segs: res.count, adaptive: res.geo.shapeAdaptive, mode: res.geo.edgeMode,
        cuts: res.verticalSegments.concat(res.horizontalSegments).map(x => +x.cut.toFixed(6))
      };
    });
    eq('трапеция 2V×1H: 3 сегмента, shape-adaptive, offset',
       { segs: r.segs, adaptive: r.adaptive, mode: r.mode }, { segs: 3, adaptive: true, mode: 'offset' });
    eq('cut lengths обрезаны реальным контуром', r.cuts, [33.113783, 31.129408, 47.125]);

    const rectM = await p.evaluate(() => {
      const s = { id: 'g', name: 'g', w: '48', h: '36', smart: ssNormalize({}) };
      const m = { id: 'g', name: 'g', shapeId: 'g', muntin: defaultMuntinModel() };
      const res = MuntinModule.compute(s, m);
      return { adaptive: res.geo.shapeAdaptive, cuts: res.verticalSegments.concat(res.horizontalSegments).map(x => +x.cut.toFixed(4)) };
    });
    eq('прямоугольник не считается shape-adaptive', rectM.adaptive, false);
    eq('прямоугольник: бары = габарит − 2×inset', rectM.cuts, [35.125, 35.125, 47.125]);

    const forced = await p.evaluate(() => {
      const s = { id: 'g', name: 'g', w: '48', h: '36', smart: ssNormalize({}) };
      const m = { id: 'g', name: 'g', shapeId: 'g', muntin: defaultMuntinModel() };
      m.muntin.production.edgeInsetX = 2;
      const res = MuntinModule.compute(s, m);
      return { mode: res.geo.edgeMode, forced: res.geo.edgeModeForced };
    });
    eq('разные inset X/Y → откат на axis с флагом', forced, { mode: 'axis', forced: true });

    const zero = await p.evaluate(() => {
      const s = { id: 'g', name: 'g', w: '48', h: '36', smart: ssNormalize({}) };
      const m = { id: 'g', name: 'g', shapeId: 'g', muntin: defaultMuntinModel() };
      m.muntin.layout.verticalBars = 0; m.muntin.layout.horizontalBars = 0;
      const res = MuntinModule.compute(s, m);
      return { valid: res.valid, count: res.count };
    });
    eq('0 баров = валидно, 0 сегментов', zero, { valid: true, count: 0 });

    const orphan = await p.evaluate(() => MuntinModule.compute(null, { muntin: defaultMuntinModel() }).valid);
    eq('мунтин без фигуры не падает', orphan, false);

    const layoutErrors = await p.evaluate(() => {
      const shape=(w,h)=>({id:'g',name:'g',w:String(w),h:String(h),smart:ssNormalize({})});
      const tiny=defaultMuntinModel();tiny.layout.verticalBars=1;tiny.layout.horizontalBars=0;
      const duplicate=defaultMuntinModel();duplicate.layout.verticalBars=2;duplicate.layout.horizontalBars=0;
      duplicate.production.mode='custom';duplicate.production.verticalPositions=[10,10];
      const wrongCount=defaultMuntinModel();wrongCount.layout.verticalBars=2;wrongCount.layout.horizontalBars=0;
      wrongCount.production.mode='custom';wrongCount.production.verticalPositions=[10];
      return {
        tiny:MuntinModule.compute(shape(1,36),{muntin:tiny}).code,
        duplicate:MuntinModule.compute(shape(48,36),{muntin:duplicate}).code,
        wrongCount:MuntinModule.compute(shape(48,36),{muntin:wrongCount}).code
      };
    });
    eq('бар, который физически не помещается, отклоняется', layoutErrors.tiny, 'MUNTIN_NO_ROOM');
    eq('совпадающие оси мунтина отклоняются', layoutErrors.duplicate, 'MUNTIN_OVERLAP');
    eq('неполный список custom-позиций отклоняется', layoutErrors.wrongCount, 'MUNTIN_CUSTOM_COUNT');


    eq('быстро созданные определения получают уникальные id', await p.evaluate(() => {
      const ids=[];for(let i=0;i<100;i++){ids.push(newShapeDef('smart').id,newMuntinDef('s1').id);}
      return new Set(ids).size===ids.length;
    }), true);

    eq('Muntin не пересчитывается молча после смены Shape revision', await p.evaluate(() => {
      const s=newShapeDef('rectangle'),m=newMuntinDef(s.id),sr=ShapeModule.compute(s);m.shapeId=String(s.id||sr.definition.id);m.shapeRevision=sr.definition.revision||0;m.shapeFingerprint=sr.fingerprint;s.w='60';return MuntinModule.compute(s,m).code;
    }), 'MUNTIN_SHAPE_REVISION');

    eq('grid = 1/16"', await p.evaluate(() => MUNTIN_GRID), 0.0625);

    const centeredGaps = await p.evaluate(() => {
      const gaps=units=>equalClearPositions(4,units/16+2*7/16+4*5/8,7/16,5/8).clears.map(dimIn);
      return {oneLarge:gaps(746),twoLarge:gaps(747),twoSmall:gaps(748),oneSmall:gaps(749)};
    });
    eq('редкий больший или меньший просвет расположен у центра симметрично', centeredGaps, {
      oneLarge:['9 5/16″','9 5/16″','9 3/8″','9 5/16″','9 5/16″'],
      twoLarge:['9 5/16″','9 3/8″','9 5/16″','9 3/8″','9 5/16″'],
      twoSmall:['9 3/8″','9 5/16″','9 3/8″','9 5/16″','9 3/8″'],
      oneSmall:['9 3/8″','9 3/8″','9 5/16″','9 3/8″','9 3/8″']
    });
    eq('при чётном числе просветов несовпадение пары остаётся у центра', await p.evaluate(() => {
      return [1,3,5].map(rem=>equalClearPositions(5,(6*149+rem)/16,0,0).clears.map(x=>x*16));
    }), [[149,149,150,149,149,149],[149,150,150,149,150,149],[150,150,149,150,150,150]]);
    eq('все остатки для 1–12 баров сохраняют размер, сетку и допустимую симметрию', await p.evaluate(() => {
      const errors=[],eps=1e-9;
      for(let count=1;count<=12;count++)for(const base of [0,1,16,149]){
        const n=count+1;
        for(let rem=0;rem<n;rem++){
          const span=2*7/16+count*5/8+(base*n+rem)/16,r=equalClearPositions(count,span,7/16,5/8),c=r.clears;
          const bad=[];
          if(c.length!==n||r.positions.length!==count)bad.push('count');
          if(Math.abs(c.reduce((a,b)=>a+b,0)+2*7/16+count*5/8-span)>eps)bad.push('span');
          if(Math.min(...c)<0||Math.max(...c)-Math.min(...c)>1/16+eps)bad.push('clear');
          if(r.positions.some((v,i)=>Math.abs(v*16-Math.round(v*16))>eps||(i&&v-r.positions[i-1]<5/8-eps)))bad.push('axes');
          if(n%2||rem%2===0){
            if(c.some((v,i)=>v!==c[n-1-i])||r.positions.some((v,i)=>Math.abs(v+r.positions[count-1-i]-span)>eps))bad.push('mirror');
          }else if(c.some((v,i)=>i!==n/2-1&&i!==n/2&&v!==c[n-1-i]))bad.push('off-center');
          if(Math.min(rem,n-rem)===1&&c[Math.floor((n-1)/2)]===c[0]&&n>2)bad.push('rare-gap');
          if(bad.length)errors.push({count,base,rem,bad});
        }
      }
      return errors;
    }), []);
    eq('нестандартный остаток сохраняет точный габарит без сдвига осей с сетки', await p.evaluate(() => {
      const span=50+1/64,r=equalClearPositions(4,span,7/16,5/8);
      return {closed:r.clears.reduce((a,b)=>a+b,0)+2*7/16+4*5/8===span,axes:r.positions};
    }), {closed:true,axes:[10.0625,20,30,39.9375]});
    eq('ручные оси баров не меняются от нового автоматического распределения', await p.evaluate(() => {
      const m=defaultMuntinModel();m.layout.verticalBars=4;m.production.mode='custom';m.production.verticalPositions=[5,12,25,42];
      return productionGeometry(m,50,50).v;
    }), [5,12,25,42]);

    await c.close();
  }

  /* --- 4. Shape → Muntin: единственный источник размеров ----------- */
  {
    const { p, c } = await page();
    console.log('контракт Shape → Muntin');
    const follows = await p.evaluate(() => {
      const s = { id: 'g', name: 'g', w: '48', h: '36', smart: ssNormalize({}) };
      const m = { id: 'g', name: 'g', shapeId: 'g', muntin: defaultMuntinModel() };
      const a = MuntinModule.compute(s, m).geo.spanW;
      s.w = '60';
      const b = MuntinModule.compute(s, m).geo.spanW;
      return [a, b];
    });
    eq('размер мунтина идёт от Shape', follows, [48, 60]);
    await c.close();
  }

  /* --- 5. оболочка: устойчивость к битым данным -------------------- */
  {
    console.log('оболочка / хранилище');
    let t = await page(JSON.stringify({ user: null, station: null, operation: null, workPosition: null, terminal: null }));
    const len = await t.p.evaluate(() => document.getElementById('app').innerHTML.length);
    ok('битая база не даёт белый экран', len > 200, 'app length=' + len + ' errs=' + JSON.stringify(t.errs));
    await t.c.close();

    /* Запись, которую не разобрать: старт не падает, база уходит в Recovery,
       а сама запись остаётся нетронутой. */
    t = await page();
    await t.p.evaluate(async () => {
      await storageSeed({});
      await storageIdbTx(['record'], 'readwrite', tx => { tx.objectStore('record').put({ tbl: 'customer', id: '*', seq: 0, data: '{не json' }); });
    });
    await t.p.reload(); await t.p.evaluate(() => window.storageReady);
    eq('нечитаемая запись не роняет старт', await t.p.evaluate(async () => {
      const kept = await storageIdbGet([['customer', '*']]);
      return [document.getElementById('app').innerHTML.length > 200, storageRecovery, kept.records[0].data];
    }), [true, true, '{не json']);
    await t.c.close();

    /* --- справочники цеха: четыре РАЗНЫЕ сущности (порция 5·2) ---------
       Раньше «станция» означала и шаг маршрута, и станок, а «уровень» дублировал
       первое отдельной таблицей. Разведено: station — шаг маршрута, workPosition —
       где делают, operation — что делают, terminal — чем сканируют. */
    t = await page();
    eq('четыре справочника цеха заведены и разведены', await t.p.evaluate(() => [
      DB.station.length, DB.terminal.length, DB.operation === undefined, DB.workPosition === undefined, DB.level === undefined
    ]), [15, 0, true, true, true]);
    eq('станции идут по порядку, всегда проходятся только три', await t.p.evaluate(() => [
      DB.station.map(s => s.seq), DB.station.filter(s => s.always).map(s => s.code)
    ]), [[1,2,2,2,2,2,3,5,6,7,8,9,10,11,12], ['CUT','SHIPR','SHIP']]);
    /* Станция FAB упразднена 11 сентября 2026: зонтик над сверловкой и ЧПУ не
       говорил цеху, на чём делают деталь. Проверяем именно отсутствие — иначе
       она тихо вернётся с чьим-нибудь сохранённым localStorage. */
    eq('FAB упразднена, вместо неё DRILL и CNC', await t.p.evaluate(() => [
      DB.station.some(s => s.code === 'FAB'),
      DB.station.some(s => s.code === 'DRILL'),
      DB.station.some(s => s.code === 'CNC')
    ]), [false, true, true]);
    /* Арисинг один: руками или на станке решает цех, цена одна, продажа этой
       разницы не видит. Две операции делили работу по невидимому признаку. */
    eq('аррисинг одной операцией', await t.p.evaluate(() =>
      (DB.serviceRate || []).filter(w => w.name.toLowerCase().indexOf('arris') >= 0).map(w => w.id)
    ), ['roughArris']);
    /* Габарит станции: засев 144 × 100, и он ПОМЕЧЕН как непроверенный. Без
       пометки непроверенное число через месяц выглядит замером. */
    eq('габарит станций засеян и помечен как незамеренный', await t.p.evaluate(() => [
      DB.station.every(s => s.maxW === 144 && s.maxL === 100),
      DB.station.some(s => s.sizeMeasured === true)
    ]), [true, false]);
    await t.c.close();

    /* Работа несёт станцию сама. Второй таблицы, которая знала бы то же самое,
       больше нет — расходиться нечему. */
    t = await page();
    eq('станция знает свои работы, а работа свою станцию', await t.p.evaluate(() => {
      const cnc = (DB.serviceRate || []).filter(w => w.station === 'CNC').map(w => w.id);
      const drill = (DB.serviceRate || []).filter(w => w.station === 'DRILL').map(w => w.id);
      return [cnc.includes('notchCnc'), cnc.includes('cutout'), drill.includes('hinge'), drill.includes('notchHand')];
    }), [true, true, true, true]);
    /* Момент маршрута принадлежит РАБОТЕ: на одном ЧПУ отверстия обязаны быть
       до печи, а полировка ламината — после. Держи это на станке — и третий
       визит детали затрёт первый, ровно как у Spil. */
    eq('до/после печи — свойство работы', await t.p.evaluate(() =>
      ['cncShapePolish','cncLamiPolish','lamination','tempering'].map(c => (DB.serviceRate || []).find(w => w.id === c).stage)
    ), ['pre_temper','post_temper','post_temper','heat']);
    /* «После склейки» — не то же, что «после печи»: ламинация и сборка пакета
       тоже post_temper, но по другой причине. Признак отдельный. */
    eq('полировка склеенной кромки помечена как «после слияния»', await t.p.evaluate(() =>
      ['flatPolish','lamiPolish','cncLamiPolish','lamination'].map(c => (DB.serviceRate || []).find(w => w.id === c).afterMerge)
    ), [false, true, true, false]);
    /* Шаги без цены — тоже работы: без них путь стекла по цеху обрывается. */
    eq('шаги без цены остались работами со станцией', await t.p.evaluate(() =>
      ['cutting','tempering','lamination','igu_assembly'].map(c => {
        const w = (DB.serviceRate || []).find(x => x.id === c);
        return w ? w.station + ':' + (w.tiers[0].price === null) : 'нет';
      })
    ), ['CUT:true','HEAT:true','LAM:true','IGU:true']);
    await t.c.close();

    /* ГЛАВНЫЙ ПУТЬ ПЕРЕЕЗДА. В браузере пользователя под ключом station лежат
       СТАНКИ прошлой модели. Тест механизма пересева не заменяет тест пути в
       него — поэтому здесь именно сохранённые данные, а не вызов руками. */
    t = await page(JSON.stringify({
      refVersion: 2,
      station: [{ code: 'CUT1', name: 'Раскроечный стол', levels: [1], minTh: 3, maxTh: 19 },
                { code: 'EDGE1', name: 'Кромкообрабатывающая линия', levels: [2] },
                { code: 'CNC1', name: 'Обрабатывающий центр ЧПУ', levels: [2, 3], maxW: 60, maxL: 122 }],
      level: [{ n: 1, label: 'Резка' }, { n: 2, label: 'Кромка' }],
      user: [{ name: 'Ivan', role: 'Владелец', station: 'CNC1', skills: [] },
             { name: 'Petr', role: 'Продажи', station: 'EDGE1', skills: [] }]
    }));
    eq('станки прошлой модели не остаются станциями', await t.p.evaluate(() => [
      DB.refVersion, DB.station.map(s => s.code), DB.workPosition === undefined
    ]), [9, ['CUT','ARRIS','POLISH','BEVEL','MITER','CNC','DRILL','CERP','HEAT','SAND','PAINT','LAM','IGU','SHIPR','SHIP'], true]);
    /* Станции по умолчанию у людей больше нет (Users, 3 октября 2026): старый
       код станка отбрасывается, офисная роль становится всеми разделами. */
    eq('станок у человека отброшен, роль стала галочками', await t.p.evaluate(() =>
      DB.user.map(u => [u.name, 'station' in u, u.workPosition === undefined, u.access.length])
    ), [['Ivan',false,true,15], ['Petr',false,true,15]]);
    await t.c.close();

    /* Данных без refVersion — так выглядит браузер, который не открывали с
       прошлой заливки. Именно ради этого случая в DEFAULT стоит ноль. */
    t = await page(JSON.stringify({ station: [{ code: 'OLDX', name: 'Старьё', level: 1 }], level: [{ n: 1, label: 'Старый этап' }] }));
    eq('данные без версии справочника пересеваются', await t.p.evaluate(() =>
      [DB.refVersion, DB.station.length, DB.station.some(s => s.code === 'OLDX')]), [9, 15, false]);
    await t.c.close();

    t = await page(JSON.stringify({ user: [{ name: 'Ivan', role: 'Владелец', workPosition: '', skills: [] }] }));
    eq('пересев не трогает пользователей', await t.p.evaluate(() =>
      [DB.user.map(u => u.name), DB.station.length]), [['Ivan'], 15]);
    await t.c.close();

    t = await page();
    eq('пересев обновляет справочники и не трогает рабочие данные', await t.p.evaluate(() => {
      DB.station = []; DB.refVersion = 1;
      const shapes = DB.shapeDef.length, users = DB.user.length;
      const did = reseedReferenceTables();
      return [did, DB.station.length, DB.refVersion,
              DB.shapeDef.length === shapes, DB.user.length === users];
    }), [true, 15, 9, true, true]);
    await t.c.close();

    t = await page();
    eq('на актуальной версии пересев не повторяется', await t.p.evaluate(() => reseedReferenceTables()), false);
    await t.c.close();

    /* На этом поведении держится всё требование владельца от 10 сентября 2026:
       «сделай мне мастер-дату максимально от тебя не зависящую, чтобы я мог ней
       управлять, добавлять, изменять без тебя». Справочники, которые он ведёт
       сам, пересев обязан НЕ трогать: ни заведённые им строки, ни его правки
       заводских. Иначе следующее же обновление системы молча вернёт всё к моему
       виду, и обещание окажется ложью. Заводские позиции при этом доливаются:
       без этого Opaci Coat и Backpainting не доехали бы до уже работающего
       браузера вовсе. */
    t = await page();
    eq('пересев не трогает справочники владельца, но доливает заводские', await t.p.evaluate(() => {
      /* Владелец переименовал заводской цвет, завёл свой, поправил цену и
         добавил собственный спандрел. */
      DB.spandrelColour.find(c => c.id === 'SPC-3-818').name = 'Shop Black';
      DB.spandrelColour.push({ id: 'SPC-MY', name: 'Deep Ocean', code: '#7-1234', family: 'Blue', productId: '', active: true });
      DB.spandrelProduct.find(p => p.id === 'SPAN-SILICONE').salePrice = 9.99;
      DB.spandrelProduct.push({ id: 'SPAN-MY', type: 'spandrel', name: 'Shop Panel', code: 'SPAN-MY', salePrice: 3, active: true });
      /* Заводскую позицию удаляем: долив обязан вернуть именно её, а не все. */
      DB.spandrelProduct = DB.spandrelProduct.filter(p => p.id !== 'SPAN-CERAMIC');

      DB.refVersion = 1;
      const did = reseedReferenceTables();
      normalizeMasterData();

      const colour = id => DB.spandrelColour.find(c => c.id === id);
      const product = id => DB.spandrelProduct.find(p => p.id === id);
      return {
        reseeded: did,
        ownColourKept: !!colour('SPC-MY'),
        ownRenameKept: colour('SPC-3-818').name,
        ownPriceKept: product('SPAN-SILICONE').salePrice,
        ownProductKept: !!product('SPAN-MY'),
        deletedFactoryRowRestored: !!product('SPAN-CERAMIC'),
        /* Считать строки нельзя: владелец заводит свои, и число поедет.
           Сторожим то, что важно — ни одна заводская не пропала. */
        factoryColoursIntact: DEFAULT.spandrelColour.every(f => DB.spandrelColour.some(c => c.id === f.id))
      };
    }), { reseeded: true, ownColourKept: true, ownRenameKept: 'Shop Black', ownPriceKept: 9.99,
          ownProductKept: true, deletedFactoryRowRestored: true, factoryColoursIntact: true });
    await t.c.close();

    /* 13 сентября 2026, на выгрузке владельца. Переделка работ от 11 сентября
       до его браузера не доехала: долив по id только ДОБАВЛЯЕТ строки. Правка
       разовая и точечная — меняет только то, что ещё стоит заводским, и идёт
       без подъёма версии справочников: пересев заменил бы spacerVariant
       целиком и унёс бы собственную рамку владельца. Путь — сохранённый
       браузер, а не вызов функции руками. */
    t = await page(JSON.stringify({
      refVersion: 9,
      serviceRate: [
        { id: 'clamp', name: 'Clamp', unit: 'pc', kind: 'band', bands: { '6': 5, '8-10': 8, '12-19': 10 }, station: '' },
        { id: 'hinge', name: 'Hinge', unit: 'pc', kind: 'band', bands: { '6': 10, '8-10': 15, '12-19': 20 }, station: 'CNC' },
        { id: 'hole:1-2', name: 'Hole 1-1/16″–2″', unit: 'pc', kind: 'band', bands: { '6': 6, '8-10': 7, '12-19': 8 }, station: '', active: true },
        { id: 'SVC-OWN', name: 'Own work', unit: 'pc', kind: 'flat', flat: 3, station: '' }
      ],
      spacerVariant: [{ id: 'SP-OWN-1616', system: 'Black Warm Edge', size: '16/16', name: 'Black Warm Edge 16/16″' }],
      spandrelProduct: [{ id: 'SPAN-SILICONE', name: 'Silicone Spandrel', supplier: '' }]
    }));
    eq('разовая правка доводит заводские работы до сохранённого браузера', await t.p.evaluate(() => {
      const w = id => DB.serviceRate.find(r => r.id === id);
      const silicone = DB.spandrelProduct.find(p => p.id === 'SPAN-SILICONE');
      return {
        version: [DB.refVersion, DB.dataFix],
        clamp: w('clamp').station,
        hole12Off: w('hole:1-2').active === false,
        ownStationKept: w('hinge').station,
        ownWorkUntouched: w('SVC-OWN').station,
        spacersNotReseeded: DB.spacerVariant.map(s => s.id),
        silicone: [silicone.name, silicone.supplier]
      };
    }), { version: [9, 14], clamp: 'DRILL', hole12Off: true, ownStationKept: 'CNC', ownWorkUntouched: '',
          spacersNotReseeded: ['SP-OWN-1616'], silicone: ['Opaci-Coat · Silicone Spandrel', 'ICD'] });
    /* Правка разовая. Вернул владелец полосу — после перезагрузки она осталась. */
    /* Запись идёт в фоне за записью старта: без storageFlush перезагрузка
       иногда успевала раньше неё (гонка теста, на main тоже). */
    await t.p.evaluate(async () => { DB.serviceRate.find(r => r.id === 'hole:1-2').active = true; touch(); await storageFlush(); });
    await t.p.reload();await t.p.evaluate(()=>window.storageReady);
    await t.p.waitForTimeout(250);
    eq('выполненная правка не повторяется после перезагрузки', await t.p.evaluate(() =>
      [DB.serviceRate.find(r => r.id === 'hole:1-2').active, DB.dataFix]), [true, 14]);
    await t.c.close();

    /* Старый файл Export JSON — тот же путь, номера правки в нём нет. Цену
       полосы владелец уже правил — значит, выключать её нельзя. Файл с номером
       правку не получает второй раз. */
    t = await page();
    eq('правка срабатывает на импорте старого файла и не трогает правленую цену', await t.p.evaluate(() => {
      const clamp = { id: 'clamp', name: 'Clamp', unit: 'pc', kind: 'band', bands: { '6': 5, '8-10': 8, '12-19': 10 }, station: '' };
      const old = prepareImportedState({ refVersion: 9, serviceRate: [clamp,
        { id: 'hole:1-2', name: 'Hole 1-1/16″–2″', unit: 'pc', kind: 'band', bands: { '6': 6, '8-10': 7, '12-19': 9 }, station: '', active: true }] });
      const fresh = prepareImportedState({ refVersion: 9, dataFix: 1, serviceRate: [clamp] });
      const w = (s, id) => s.serviceRate.find(r => r.id === id);
      return [w(old, 'clamp').station, w(old, 'hole:1-2').active, old.dataFix, w(fresh, 'clamp').station];
    }), ['DRILL', true, 14, '']);
    await t.c.close();

    /* Правка номер 2: заводские примечания каталога стекла были по-русски и
       видны в форме правки стекла. Своё примечание владельца — на любом
       языке — остаётся; правка номер 1 при этом второй раз не идёт. */
    t = await page(JSON.stringify({ refVersion: 9, dataFix: 1, glassProduct: [
      { id: 'GL-6LAM015', code: '6LAM015', name: 'Laminated 3mm + .015" PVB + 3mm', manufacturer: 'Woodbridge', thicknessMm: 6,
        note: 'ПОКУПНОЙ ламинат — не наше производство. Поставщика и размер листа заполнить.' },
      { id: 'GL-6E272', code: '6E272', name: 'LoE 272 on 6 mm Clear', manufacturer: 'Cardinal', thicknessMm: 6, note: 'заказываем у Cardinal напрямую' }] }));
    eq('заводские русские примечания стекла становятся английскими, свои остаются', await t.p.evaluate(() => {
      const g = id => DB.glassProduct.find(p => p.id === id);
      return [DB.dataFix, g('GL-6LAM015').note, g('GL-6E272').note];
    }), [14, 'PURCHASED laminate — not made in-house. Supplier and sheet size to be filled in.', 'заказываем у Cardinal напрямую']);
    await t.c.close();

    /* Правка номер 3: ставка Heat Soak. Пустая цена в браузере становится $5 за
       ft²; цена, которую владелец уже вписал сам, остаётся. */
    t = await page(JSON.stringify({ refVersion: 9, dataFix: 2, serviceRate: [
      { id: 'heat_soak', name: 'Heat Soak', station: 'HEAT', stage: 'heat', kind: 'flat', flat: null, unit: 'pc' }] }));
    eq('ставка Heat Soak доходит до сохранённого браузера, своя цена остаётся', await t.p.evaluate(() => {
      const w = DB.serviceRate.find(r => r.id === 'heat_soak');
      const own = prepareImportedState({ refVersion: 9, dataFix: 2, serviceRate: [
        { id: 'heat_soak', name: 'Heat Soak', station: 'HEAT', stage: 'heat', kind: 'flat', flat: 4, unit: 'ft²' }] }).serviceRate.find(r => r.id === 'heat_soak');
      return [DB.dataFix, w.tiers[0].price, w.unit, own.tiers[0].price];
    }), [14, 5, 'ft²', 4]);
    await t.c.close();

    /* Заводские примечания, написанные ещё по-русски, у сохранённого браузера
       остались как были, и экран Production показывал их в английском
       интерфейсе. Меняется только дословно заводской текст. */
    t = await page(JSON.stringify({
      refVersion: 9,
      station: [
        { seq: 1, code: 'CUT', name: 'Резка', nameEn: 'Cutting', always: true, note: 'режется только отожжённое стекло' },
        { seq: 6, code: 'HEAT', name: 'Термообработка', nameEn: 'Heat treatment', always: false, note: 'печь на ремонте до пятницы' }
      ],
      edgeAllowance: [{ id: 'ALW-ROUGHARRIS-MONO-0-1000', op: 'Rough Arris', scope: 'mono', minMm: 0, maxMm: 1000, allowance: '0', note: 'притупление контур не съедает' }],
      serviceRate: [{ id: 'muntinSection', name: 'Muntin section', unit: 'pc', kind: 'flat', flat: 4.5, station: 'IGU', note: 'Считается по ДЕЛЕНИЯМ, а не по длине бара' }]
    }));
    eq('заводские русские примечания становятся английскими, свои остаются', await t.p.evaluate(() => {
      const st = code => DB.station.find(s => s.code === code);
      return [st('CUT').note, st('HEAT').note,
        DB.edgeAllowance.find(r => r.id === 'ALW-ROUGHARRIS-MONO-0-1000').note,
        DB.serviceRate.find(r => r.id === 'muntinSection').note];
    }), ['only annealed glass is cut here', 'печь на ремонте до пятницы', 'arrising does not eat into the contour', 'Bars are installed at IGU assembly']);
    await t.c.close();

    /* Строки материалов, заведённые до общей шапки, получили пустую
       подкатегорию, а цвета ICD — пустую ссылку на тип спандрела, то есть
       «доступен любому». Правка берёт заводские значения и не трогает строки,
       которые владелец завёл сам. */
    t = await page(JSON.stringify({
      refVersion: 9,
      interlayerProduct: [
        { id: 'INT-EVA-CL', type: 'interlayer', name: 'EVA Clear', code: 'EVA-CL', subcategory: '', salePrice: 3 },
        { id: 'INT-OWN', type: 'interlayer', name: 'Shop Film', code: 'OWN-F', subcategory: '', salePrice: 4 }
      ],
      spandrelColour: [
        { id: 'SPC-3-818', name: 'Black', code: '#3-818', family: 'Black', productId: '' },
        { id: 'SPC-MY', name: 'Deep Ocean', code: '#7-1234', family: 'Blue', productId: '' }
      ]
    }));
    eq('плёнки получают подкатегорию, цвета ICD — свой тип спандрела', await t.p.evaluate(() => {
      const film = id => DB.interlayerProduct.find(p => p.id === id);
      const ceramic = spandrelColoursFor('SPAN-CERAMIC').map(c => c.id);
      return {
        films: [film('INT-EVA-CL').subcategory, film('INT-OWN').subcategory],
        icd: DB.spandrelColour.find(c => c.id === 'SPC-3-818').productId,
        ownColourAnyType: DB.spandrelColour.find(c => c.id === 'SPC-MY').productId,
        ceramicOffersIcd: ceramic.indexOf('SPC-3-818') >= 0,
        ceramicOffersOwn: ceramic.indexOf('SPC-MY') >= 0
      };
    }), { films: ['eva', ''], icd: 'SPAN-SILICONE', ownColourAnyType: '', ceramicOffersIcd: false, ceramicOffersOwn: true });
    await t.c.close();

    /* Цифровая печать заведена выключенной — «пока не работает». В браузере,
       где строка уже была, она оставалась в выборе заказа. */
    t = await page(JSON.stringify({ refVersion: 9, fritProduct: [
      { id: 'FRIT-DIGITAL', type: 'frit', name: 'Digital Ceramic Print', code: 'FRIT-DIG', salePrice: 5, active: true }] }));
    eq('цифровая печать у сохранённого браузера выключается', await t.p.evaluate(() =>
      [DB.fritProduct.find(p => p.id === 'FRIT-DIGITAL').active, activeSimple('fritProduct').some(p => p.id === 'FRIT-DIGITAL')]), [false, false]);
    await t.c.close();

    /* Экран справочников — единственное место, где владелец заводит позицию.
       Проверяется весь путь: форма → сохранение → нормализация → выбор в заказе.
       Идентификатор выводится из кода производителя: по нему позицию узнают в
       сохранённых заказах, и порядковый номер тут не годится. */
    t = await page();
    eq('владелец заводит цвет сам, и он доезжает до формы заказа', await t.p.evaluate(() => {
      const before = DB.spandrelColour.length;
      mdCatKind = 'spandrelColour'; mdCatEdit = null; mdCatDraft = null; render();
      mdCatNew();
      const host = document.createElement('div');
      host.innerHTML = mdCatForm();
      document.body.appendChild(host);
      host.querySelector('#md_catName').value = 'Deep Ocean';
      host.querySelector('#md_catCode').value = '#7-1234';
      host.querySelector('#md_catFamily').value = 'Blue';
      mdCatSave();
      host.remove();
      normalizeMasterData();
      const added = DB.spandrelColour.find(c => c.name === 'Deep Ocean');
      const options = salesSpandrelColourOptions(added ? added.id : '');
      return {
        grew: DB.spandrelColour.length === before + 1,
        idFromCode: added ? added.id : '',
        inOrderForm: options.indexOf('Deep Ocean') >= 0,
        groupedByFamily: /<optgroup label="Blue">[^]*Deep Ocean/.test(options),
        legacyValueKept: salesSpandrelColourOptions('Bronze').indexOf('not in the palette') >= 0
      };
    }), { grew: true, idFromCode: 'SPC-7-1234', inOrderForm: true, groupedByFamily: true, legacyValueKept: true });
    await t.c.close();

    /* Три отменённых типа спандрела остаются в сохранённом браузере: долив по
       id только добавляет, никогда не снимает. Проверяем весь путь — строка
       выключается, а не исчезает, и сохранённый заказ находит свой цвет
       автоматически, без похода в справочник. */
    t = await page();
    eq('старые типы спандрела выключаются, ссылки заказа переезжают', await t.p.evaluate(() => {
      DB.spandrelProduct.push({id:'SPAN-OC-STD',name:'Opaci-Coat · Standard Colour',code:'',active:true});
      DB.spandrelProduct.push({id:'SPAN-OC-CUST',name:'Opaci-Coat · Custom Colour',code:'',active:true});
      DB.spandrelProduct.push({id:'SPAN-BP',name:'Backpainting · Customer\'s Own Paint',code:'',active:true});
      normalizeMasterData();
      const std = DB.spandrelProduct.find(p => p.id === 'SPAN-OC-STD');
      const cust = DB.spandrelProduct.find(p => p.id === 'SPAN-OC-CUST');
      const bp = DB.spandrelProduct.find(p => p.id === 'SPAN-BP');
      const paneStd = normalizeSalesPane({category:'spandrel',spandrel:{productId:'SPAN-OC-STD',color:'SPC-3-818'}},0);
      const paneCust = normalizeSalesPane({category:'spandrel',spandrel:{productId:'SPAN-OC-CUST',color:''}},0);
      const paneBp = normalizeSalesPane({category:'spandrel',spandrel:{productId:'SPAN-BP',color:''}},0);
      return {
        stillListed: !!std && !!cust && !!bp,
        deactivated: [std.active, cust.active, bp.active],
        stdRemapped: paneStd.spandrel.productId,
        stdColourKept: paneStd.spandrel.color,
        custRemapped: [paneCust.spandrel.productId, paneCust.spandrel.color],
        bpRemapped: [paneBp.spandrel.productId, paneBp.spandrel.color]
      };
    }), { stillListed: true, deactivated: [false,false,false], stdRemapped: 'SPAN-SILICONE', stdColourKept: 'SPC-3-818',
          custRemapped: ['SPAN-SILICONE','SPC-OC-CUSTOM'], bpRemapped: ['SPAN-SILICONE','SPC-OC-OWN'] });
    await t.c.close();

    /* Кастомный цвет: поле появляется только у строки БЕЗ кода производителя,
       вписанное название доезжает до сводки строки и до маршрутной строки. */
    t = await page();
    eq('название кастомного цвета доезжает до сводки и до маршрута', await t.p.evaluate(() => {
      const codedField = salesSpandrelCustomColourField({spandrel:{color:'SPC-3-818',colorNote:''}},0);
      const customField = salesSpandrelCustomColourField({spandrel:{color:'SPC-OC-CUSTOM',colorNote:''}},0);
      const pane = salesDefaultPane(0);
      pane.category = 'spandrel';
      pane.spandrel = {productId:'SPAN-SILICONE',color:'SPC-OC-CUSTOM',colorNote:'Slate blue #4',surface:1};
      const summary = salesPaneProductSummary(pane,0);
      const routeText = salesRouteSurfaceTreatments(pane,0)[0].text;
      return {
        noFieldForCodedColour: codedField === '',
        fieldForCustomColour: customField.indexOf('Custom colour name') >= 0,
        inSummary: summary.indexOf('Slate blue #4') >= 0,
        inRoute: routeText.indexOf('Slate blue #4') >= 0
      };
    }), { noFieldForCodedColour: true, fieldForCustomColour: true, inSummary: true, inRoute: true });
    await t.c.close();

    /* Нормализация обязана пережить мусор: до пересева она видит именно старые
       данные, и если она упадёт — до пересева дело не дойдёт вообще. */
    t = await page();
    eq('мусор в справочниках цеха нормализуется, а не роняет старт', await t.p.evaluate(() => {
      DB.station = [{ code: 'A B' }, null, { code: 'CUT' }, { code: 'cut' }, 'мусор'];
      DB.terminal = [{ code: 'T1', stations: ['НЕТУ', 'CUT', 'CUT'] }];
      normalizeShopFloor();
      return [DB.station.map(s => s.code), DB.terminal[0].stations];
    }), [['A B','CUT'], ['CUT']]);
    await t.c.close();

    /* --- импорт двух файлов под заполнение ------------------------------
       Ради этого импорт и написан: 19 замеров из цеха должны доезжать файлом,
       а не правкой кода и новой сборкой. Файлы читает node и передаёт строкой —
       fetch на file:// в Chrome закрыт. */
    const stationsCsv = fs.readFileSync(path.join(ROOT, 'templates/STATIONS.csv'), 'utf8');
    t = await page();
    eq('templates/STATIONS.csv принимается целиком', await t.p.evaluate(csv => {
      const r = importStationsCsv(csv);
      return [r.accepted, r.added, r.updated, r.rejected.length, DB.station.map(s => s.code).join(',')];
    }, stationsCsv), [15, 0, 15, 0, 'CUT,ARRIS,POLISH,BEVEL,MITER,CNC,DRILL,CERP,HEAT,SAND,PAINT,LAM,IGU,SHIPR,SHIP']);
    await t.c.close();

    /* Отчёт обязан объяснить КАЖДУЮ отклонённую строку: строка, отклонённая
       без причины, возвращается пользователю загадкой. */
    t = await page();
    eq('импорт объясняет каждую отклонённую строку', await t.p.evaluate(() => {
      const bad = 'seq,code,name_en,name_ru,always_or_optional,note\n'
        + '1,GOOD1,Good,Годная,always,\n'
        + '2,BAD 1,X,Икс,always,\n'
        + '3,GOOD1,Dup,Дубль,always,\n';
      const r = importStationsCsv(bad);
      return [r.accepted, r.added, r.rejected.map(x => x.line)];
    }), [1, 1, [3, 4]]);
    eq('файл не того формата отклоняется целиком, а не молча', await t.p.evaluate(() => {
      const r = importStationsCsv('foo,bar\n1,2\n');
      /* 16, а не 15: предыдущий тест на этой же странице принял строку GOOD1.
         Важно здесь другое — файл не того формата не добавил НИ ОДНОЙ. */
      return [r.accepted, r.rejected.length, DB.station.length];
    }), [0, 1, 16]);
    await t.c.close();

    /* Пересев обязан отработать НА ИМПОРТЕ, а не через F5: иначе после загрузки
       чужого файла на экране лежат станки под видом шагов маршрута. */
    t = await page();
    eq('импорт старого файла пересевается сразу', await t.p.evaluate(() => {
      const next = prepareImportedState({ refVersion: 2,
        station: [{ code: 'CNC1', name: 'Обрабатывающий центр ЧПУ', levels: [2, 3] }],
        user: [{ name: 'Ivan', role: 'Владелец', station: 'CNC1', skills: [] }] });
      return [next.refVersion, next.station.length, next.workPosition === undefined,
              next.station[0].code, 'station' in next.user[0], next.user[0].access.length];
    }), [9, 15, true, 'CUT', false, 15]);
    await t.c.close();

    t = await page();
    eq('html в имени не исполняется', await t.p.evaluate(() => {
      DB.user.push({ name: '<img src=x onerror=alert(1)>', role: 'Админ', workPosition: '', skills: [] });
      tab = 'users'; subtab = 'list'; render();
      return document.querySelectorAll('#app img').length;
    }), 0);
    await t.c.close();

    t = await page(JSON.stringify({user:[{name:'Оператор',role:'неизвестно',workPosition:'',skills:[{skill:'Резка',level:'неизвестно'}]}]}));
    eq('неизвестная роль — без офиса, навыки отброшены: права не повышаются', await t.p.evaluate(() => ({access:DB.user[0].access,role:'role' in DB.user[0],skills:'skills' in DB.user[0]})), {access:[],role:false,skills:false});
    eq('человек без входа — во вкладке Production, PIN «–» (пустая ячейка списка)', await t.p.evaluate(() => {tab='users';subtab='production';render();return [...document.querySelectorAll('tbody tr td')].slice(2,4).map(td=>td.textContent.trim());}), ['Оператор','–']);
    await t.c.close();

    t = await page(JSON.stringify({user:[{name:'Оператор',role:'Цех',workPosition:'',skills:{skill:'Резка'}}]}));
    eq('skills не-массив не даёт белый экран', await t.p.evaluate(() => ({skills:'skills' in DB.user[0],hasUI:document.getElementById('app').innerHTML.length>200})), {skills:false,hasUI:true});
    await t.c.close();

    /* --- B8: реальные роли и демо-пользователи ---------------------- */
    t = await page();
    /* Плюс галочки без своего пункта меню (USER_ACCESS_LABELS): Screens — ставить отчёты на экраны. */
    eq('галочки доступа — ровно разделы меню, Screens и Cost & margin', await t.p.evaluate(() => ({same:JSON.stringify(USER_SECTIONS.filter(k=>!USER_ACCESS_LABELS[k]))===JSON.stringify(NAV.map(n=>n.k)),extra:Object.keys(USER_ACCESS_LABELS)})), {same:true,extra:['screens','cost']});
    eq('чистый браузер получает трёх демо-пользователей', await t.p.evaluate(() => DB.user.map(u => u.name + ' · ' + u.access.length)),
      ['Demo Sales · 6','Demo Accounting · 4','Demo Owner · 15']);
    /* Роли и навыки — ХРАНИМЫЕ значения, и английский интерфейс их переименовал.
       У владельца в браузере лежат пользователи со старыми русскими значениями:
       без переноса роль стала бы «unknown role» на импорте, а навыки исчезли бы
       молча — нормализация выбрасывает навык, которого нет в списке. */
    /* Роли до 3 октября 2026 переносятся в галочки: офисные видели всё и
       получают все разделы; Shop и неизвестная — без офиса. Навыки уходят. */
    eq('старые роли переносятся в галочки, навыки уходят, импорт старого файла проходит', await t.p.evaluate(() => {
      DB.user.push({name:'Legacy Person',role:'Бухгалтер',station:'CUT',skills:[{skill:'Закалка',level:'Мидл'}]},{name:'Legacy Shop',role:'Shop',pin:'1234'},{name:'Legacy Admin',role:'Admin'});
      normalizeUsers();
      const pick=n=>{const u=DB.user.find(x=>x.name===n);return [u.access.length,Object.keys(u).filter(k=>['role','skills','station'].includes(k)).length,userPinCheck(u,'1234')];};
      const imported=(()=>{try{return prepareImportedState({user:[{name:'X',role:'Владелец',skills:[{skill:'?'}]},{name:'Y',role:'Цех'}]}).user.map(u=>u.access.length).join('/');}catch(e){return 'ошибка: '+e.message;}})();
      const out={accounting:pick('Legacy Person'),shop:pick('Legacy Shop'),admin:pick('Legacy Admin'),imported};
      DB.user=DB.user.filter(x=>!/^Legacy /.test(x.name));return out;
    }), {accounting:[15,0,false],shop:[0,0,true],admin:[15,0,false],imported:'15/0'});
    /* Засев обязан быть одноразовым: иначе удалённые демо-записи возвращались бы
       после каждого обновления страницы, и удалить их было бы невозможно. */
    await t.p.evaluate(() => { DB.user=[]; touch(); });
    await t.p.reload();await t.p.evaluate(()=>window.storageReady);
    await t.p.waitForTimeout(200);
    eq('удалённые демо-пользователи не возвращаются после F5', await t.p.evaluate(() => DB.user.length), 0);
    await t.c.close();

    t = await page(JSON.stringify({user:[{name:'Real Person',role:'Админ',workPosition:'',skills:[]}]}));
    eq('демо-пользователи не подмешиваются к настоящим', await t.p.evaluate(() => DB.user.map(u => u.name)), ['Real Person']);
    await t.c.close();

    t = await page();
    eq('дубликат станции в импорте называется по-английски', await t.p.evaluate(() => {
      try{prepareImportedState({station:[{code:'A1',name:'x'},{code:'A1',name:'y'}]});return '';}catch(e){return e.message;}
    }), 'Stations: duplicate "A1".');
    eq('неизвестная роль в импорте — человек без офиса, а не ошибка', await t.p.evaluate(() => {
      try{return prepareImportedState({user:[{name:'X',role:'Начальник цеха'}]}).user[0].access;}catch(e){return e.message;}
    }), []);
    eq('битые галочки в импорте отклоняются по-английски', await t.p.evaluate(() => {
      try{prepareImportedState({user:[{name:'X',access:'all'}]});return '';}catch(e){return e.message;}
    }), 'User 1: access must be an array.');
    await t.c.close();

    t = await page();
    eq('невалидный импорт не меняет DB частично', await t.p.evaluate(() => {
      const before=JSON.stringify(DB);try{prepareImportedState({station:[{code:'"><img src=x onerror=alert(1)>',name:'x'}]});}catch(e){}
      return JSON.stringify(DB)===before;
    }), true);
    eq('старый импорт отбрасывает отдельный Muntin, включая осиротевшие записи', await t.p.evaluate(() => {
      const out=prepareImportedState({shapeDef:[],muntinDef:[{id:'m2',shapeId:'missing',muntin:{}}]});
      return {legacy:Object.prototype.hasOwnProperty.call(out,'muntinDef'),shapes:out.shapeDef.length};
    }), {legacy:false,shapes:0});
    await t.c.close();

    const payload='\"><\/select><img id=xss_probe src=x onerror=window.__xss=1>';
    t = await page(JSON.stringify({shapeDef:[{id:payload,name:'Bad id',w:'48',h:'36',smart:{}}],muntinDef:[]}));
    eq('id фигуры не может внедрить HTML в option', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';render();return {img:document.querySelectorAll('#xss_probe').length,ran:window.__xss||0};
    }), {img:0,ran:0});
    await t.c.close();

    t = await page();
    await t.p.evaluate(() => {DB.shapeDef=[];touch();});
    await t.p.reload();await t.p.evaluate(()=>window.storageReady);await t.p.waitForTimeout(200);
    eq('пустые Shape сохраняются без повторного seed', await t.p.evaluate(() => DB.shapeDef.length), 0);
    await t.c.close();
  }

  /* --- 5b. Sales / Configurators boundary ------------------------- */
  {
    console.log('Sales / Configurators');
    const t = await page();
    eq('Sales больше не рендерит Shape/Muntin', await t.p.evaluate(() => {
      tab='sales';subtab=null;render();
      return {
        hasOrders:!!document.querySelector('.sales-list-card'),
        hasShape:document.getElementById('app').textContent.includes('Production Shape'),
        hasMuntin:document.getElementById('app').textContent.includes('Adaptive Muntin')
      };
    }), {hasOrders:true,hasShape:false,hasMuntin:false});
    /* Библиотеки фигур нет: решение владельца 31 августа и 14 сентября 2026 —
       фигура живёт только внутри заказа. Без открытого редактора экран не
       предлагает ни списка, ни «новой фигуры», а пункта меню у него нет. */
    eq('Configurators не держит библиотеку фигур и не стоит в меню', await t.p.evaluate(() => {
      tab='configurators';subtab=null;render();
      const text=document.getElementById('app').textContent;
      return {
        library:!!document.querySelector('.shape-saved-details'),newShape:!!document.getElementById('s_new_type'),
        explains:text.includes('Shapes live inside order lines'),hasMuntin:text.includes('Adaptive Muntin'),
        inMenu:NAV.some(n=>n.k==='configurators')
      };
    }), {library:false,newShape:false,explains:true,hasMuntin:false,inMenu:false});
    eq('устаревшая вкладка Muntin возвращает к Shape', await t.p.evaluate(() => {
      tab='configurators';subtab='muntin';render();
      return subtab==='shape'&&!document.getElementById('app').textContent.includes('Adaptive Muntin');
    }), true);
    await t.c.close();

    /* Правило «фигура живёт, пока на неё ссылается строка заказа» — на запуске.
       Так у владельца уходят 51 проба: 18 из прежней библиотеки и 33 формы строк
       черновиков, закрытых без сохранения. Фигура строки сохранённого заказа
       остаётся — и общая, и форма лайта. */
    const shapesBoot = await page(JSON.stringify({
      shapeDef: [
        { id: 'LIB-1', name: 'Library', type: 'rectangle', w: '20', h: '30' },
        { id: 'DRAFT-X', name: 'Unsaved draft', type: 'rectangle', w: '20', h: '30', ownerLineId: 'LINE-GONE' },
        { id: 'KEEP-1', name: 'Saved line', type: 'rectangle', w: '20', h: '30', ownerLineId: 'LINE-1' },
        { id: 'KEEP-LITE', name: 'Saved lite', type: 'rectangle', w: '19', h: '29', ownerLineId: 'LINE-1' }
      ],
      salesOrder: [{ id: 'SO-KEEP', businessNumber: '76100', lines: [{ id: 'LINE-1', qty: 1, width16: 320, height16: 480,
        shapeRef: { id: 'KEEP-1', revision: 0 }, liteShapes: { '1': { id: 'KEEP-LITE', revision: 0 } } }] }]
    }));
    eq('на запуске остаются только фигуры строк сохранённых заказов', await shapesBoot.p.evaluate(() =>
      DB.shapeDef.map(s => s.id).sort()), ['KEEP-1', 'KEEP-LITE']);
    await shapesBoot.c.close();

    const shapesFlow = await page();
    eq('черновик без сохранения не оставляет фигур, строка сохранённого заказа — до сохранения', await shapesFlow.p.evaluate(() => {
      DB.customer=[{id:'CUS-SH',code:'SH',legalName:'Shapes',displayName:'Shapes',status:'active',contacts:[],addresses:[]}];
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\t20\t30\tA\n1\t24\t36\tB',0);salesExcelApply();
      const draftShapes=DB.shapeDef.length;
      /* Уход из черновика спрашивает «сохранить?» — Don't save. */
      const dontSave=()=>{if(salesDialog)salesDialogChoose(salesDialog.buttons.findIndex(b=>/^Don't/.test(b.label)));};
      salesOrderClose();dontSave();
      const afterClose=DB.shapeDef.length;
      salesOrderNew();soDraft.customerId='CUS-SH';soDraft.customerPo='PO-SH';soDraft.lines=[];
      salesExcelPasteText('1\t20\t30\tA\n1\t24\t36\tB',0);salesExcelApply();salesOrderSave();
      const saved=DB.shapeDef.length,id=soEdit;
      salesOrderRemoveLine(0);
      const removedInDraft=DB.shapeDef.length;
      salesOrderClose();dontSave();
      const closedWithoutSave=DB.shapeDef.length;
      salesOrderEdit(id);salesOrderRemoveLine(0);salesOrderSave();
      const afterSave=DB.shapeDef.length;
      salesOrderClose();
      return {draftShapes,afterClose,saved,removedInDraft,closedWithoutSave,afterSave};
    }), {draftShapes:2,afterClose:0,saved:2,removedInDraft:2,closedWithoutSave:2,afterSave:1});
    await shapesFlow.c.close();

    const serviceSetUi = await page();
    const serviceSetIds = await serviceSetUi.p.evaluate(() => {
      tab='sales';subtab=null;render();salesOrderNew();
      const line=soDraft.lines[0];
      line.width16=30*16;line.height16=50*16;salesEnsureLineShape(line);
      const set=salesNormalizeServiceSet({
        id:'SVC-QA',code:'S1',name:'QA Edgework',mode:'sides',
        sides:{A:[{type:'Rough Arris'}],B:[],C:[],D:[],other:[]}
      });
      soDraft.serviceSets=[set];render();
      return {lineId:line.id,setId:set.id};
    });
    await serviceSetUi.p.evaluate(id => salesOpenServiceSets(id), serviceSetIds.setId);
    eq('Edgework Sets показывает визуальную схему A/B/C/D', await serviceSetUi.p.locator('.ss-side-map-label').allTextContents(),
      ['D Top · Width','A Left · Height','C Right · Height','B Bottom · Width']);
    eq('каждая строка Set объясняет физическую сторону', await serviceSetUi.p.locator('.ss-set-side small').allTextContents(),
      ['Left · Height','Bottom · Width','Right · Height','Top · Width','Custom / extra edge']);
    await serviceSetUi.p.locator('.ss-set-modal').getByRole('button',{name:'Close',exact:true}).click();
    eq('до выбора строки bulk-панель скрыта', await serviceSetUi.p.locator('.ss-bulk').count(), 0);
    await serviceSetUi.p.locator('.sales-lines-table tbody .line-check input').check();
    eq('выбор отдельной Sales-строки показывает Bulk Set', await serviceSetUi.p.locator('.ss-bulk').count(), 1);
    /* Makeup — своя полоса (пункт 13): в .ss-bulk первым идёт Bulk Set. */
    await serviceSetUi.p.locator('.ss-bulk select').nth(0).selectOption(serviceSetIds.setId);
    await serviceSetUi.p.getByRole('button',{name:'Preview',exact:true}).click();
    eq('Preview готовит применение Edgework Set', await serviceSetUi.p.locator('.ss-preview').count(), 1);
    await serviceSetUi.p.locator('.ss-preview').getByRole('button',{name:'Apply',exact:true}).click();
    /* Apply больше не вешает ссылку на строку: операции набора уходят в форму
       этой строки, и правятся дальше там же, где вся геометрия. */
    eq('Apply пишет операции набора в форму строки', await serviceSetUi.p.evaluate(({lineId}) => {
      const line=soDraft.lines.find(l=>l.id===lineId),shape=salesShapeByRef(line.shapeRef);
      return {onLine:line.serviceSetId,edges:Object.keys(shape.edgeOps||{}),badge:document.querySelector('.ss-badge').textContent};
    }, serviceSetIds), {onLine:'',edges:['A'],badge:'Shape'});
    await serviceSetUi.c.close();

    const dxfUi = await page();
    eq('выбор DXF сохраняет только производный contour preview и размеры', await dxfUi.p.evaluate(async () => {
      tab='configurators';subtab='shape';render();openShapeNew('rectangle');
      const text='0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n1\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n90\n4\n70\n1\n10\n0\n20\n0\n10\n24.43808\n20\n0\n10\n24.43808\n20\n80.93832\n10\n0\n20\n80.93832\n0\nENDSEC\n0\nEOF\n';
      const file=new File([text], 'Fusion деталь 01.dxf',{type:'application/dxf'}),input={files:[file],value:'picked'};
      shapeAttachDxf(input);for(let i=0;i<50&&(!sDraft.source||sDraft.source.kind!=='dxf');i++)await new Promise(r=>setTimeout(r,10));
      const keys=Object.keys(sDraft.source).sort(),json=JSON.stringify(sDraft),rawName=!!document.querySelector('.shape-dxf-name [data-raw]'),svg=!!document.querySelector('#shapeLivePreview svg[aria-label="Production Drawing"]');
      const before={kind:sDraft.source.kind,name:sDraft.source.fileName,keys:keys,previewKeys:Object.keys(sDraft.source.preview).sort(),rawBodyLeaked:json.includes('$INSUNITS')||json.includes('LWPOLYLINE'),rawName:rawName,svg:svg,width16:sDraft.source.preview.width16,height16:sDraft.source.preview.height16};
      removeShapeDxf();before.removed=sDraft.source;return before;
    }), {kind:'dxf',name:'Fusion деталь 01.dxf',keys:['fileName','fileSize','kind','lay','note','preview','uploadedAt'],previewKeys:['height16','points','segments','units','width16'],rawBodyLeaked:false,rawName:true,svg:true,width16:391,height16:1295,removed:{kind:'drawn',fileName:'',fileSize:0,uploadedAt:'',note:''}});
    await dxfUi.c.close();

    const dxfSales = await page();
    eq('Sales получает Width и Height DXF, округлённые до 1/16', await dxfSales.p.evaluate(() => {
      const d=newShapeDef('rectangle');d.id='sales-dxf';d.revision=3;d.source={kind:'dxf',fileName:'sales.dxf',fileSize:2048,uploadedAt:'2026-08-24T15:00:00.000Z',note:'',preview:{units:'in',points:[[0,0],[24.43808,0],[24.43808,80.93832],[0,80.93832]],width16:391,height16:1295}};
      const line=normalizeSalesOrderLine({width16:800,height16:600,mark:'A'}),ok=salesSyncLineFromShape(line,d);
      return {ok:ok,width16:line.width16,height16:line.height16,id:line.shapeRef.id,revision:line.shapeRef.revision,hasFingerprint:/^shp-[0-9a-f]{8}$/.test(line.shapeRef.fingerprint)};
    }), {ok:true,width16:391,height16:1295,id:'sales-dxf',revision:3,hasFingerprint:true});
    eq('Services обычного Shape считаются по толщине Makeup в Sales Order', await dxfSales.p.evaluate(() => {
      const sh=newShapeDef('rectangle');sh.id='qa-service-shape';sh.w='20';sh.h='40';sh.manufacturingItems=[
        shapeNormalizeManufacturingItem({id:'c',type:'clamp',edge:'left',distance:4}),
        shapeNormalizeManufacturingItem({id:'g',type:'hinge',edge:'right',distance:5}),
        shapeNormalizeManufacturingItem({id:'h',type:'hole',x:3,y:8,diameter:'3/4',hRef:'left',vRef:'bottom'})
      ];DB.shapeDef=[normalizeShapeDef(sh)];
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];m.panes[0].glassProductId='';m.panes[0].thicknessMm=10;
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:320,height16:640,shapeRef:salesShapeRefFrom(DB.shapeDef[0])});soDraft.lines=[line];
      const rows=salesLineChargeRows(line).filter(r=>r.key.indexOf('MI:')===0),total=rows.reduce((n,r)=>n+(r.catalogRate==null?0:r.basis*r.catalogRate),0);
      return {total,rows:rows.map(r=>[r.label,r.basis,r.catalogRate,r.catalogRate==null?null:r.basis*r.catalogRate])};
    }), {total:29,rows:[['Clamp',1,8,8],['Hinge',1,15,15],['Hole 1/2″–1″',1,6,6]]});
    eq('Hole Double начисляется как два отверстия того же диаметра', await dxfSales.p.evaluate(() => {
      const sh=newShapeDef('rectangle');sh.id='qa-hole-double-price';sh.w='20';sh.h='40';sh.manufacturingItems=[shapeNormalizeManufacturingItem({id:'hd',type:'hole',x:4,y:8,diameter:'3/4',count:2,spacing:'2',axis:'horizontal'})];DB.shapeDef=[normalizeShapeDef(sh)];
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];m.panes[0].glassProductId='';m.panes[0].thicknessMm=10;
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:320,height16:640,shapeRef:salesShapeRefFrom(DB.shapeDef[0])});soDraft.lines=[line];
      const row=salesLineChargeRows(line).find(r=>r.key.indexOf('MI:hole:')===0);return {label:row.label,basis:row.basis,unit:row.unit,rate:row.catalogRate,total:row.basis*row.catalogRate};
    }), {label:'Hole 1/2″–1″',basis:2,unit:'pc',rate:6,total:12});
    eq('отверстие меньше 1/2″ считается по полосе сверловки 1/2″–1″, а не «invalid diameter»', await dxfSales.p.evaluate(() => {
      const sh=newShapeDef('rectangle');sh.id='qa-hole-small-price';sh.w='20';sh.h='40';sh.manufacturingItems=[shapeNormalizeManufacturingItem({id:'hs',type:'hole',x:4,y:8,diameter:'3/8'})];DB.shapeDef=[normalizeShapeDef(sh)];
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];m.panes[0].glassProductId='';m.panes[0].thicknessMm=10;
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:320,height16:640,shapeRef:salesShapeRefFrom(DB.shapeDef[0])});soDraft.lines=[line];
      const row=salesLineChargeRows(line).find(r=>r.key.indexOf('MI:hole:')===0);return {label:row.label,basis:row.basis,rate:row.catalogRate,band:shapeHoleServiceBand(3/8).key,zero:shapeHoleServiceBand(0)};
    }), {label:'Hole 1/2″–1″',basis:1,rate:6,band:'hole:0.5-1',zero:null});
    eq('Hole Triple начисляется как три отверстия того же диаметра', await dxfSales.p.evaluate(() => {
      const sh=newShapeDef('rectangle');sh.id='qa-hole-triple-price';sh.w='20';sh.h='40';sh.manufacturingItems=[shapeNormalizeManufacturingItem({id:'ht',type:'hole',x:4,y:8,diameter:'3/4',count:3,verticalSpacing:'2',horizontalSpacing:'2',horizontalDirection:'right'})];DB.shapeDef=[normalizeShapeDef(sh)];
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];m.panes[0].glassProductId='';m.panes[0].thicknessMm=10;
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:320,height16:640,shapeRef:salesShapeRefFrom(DB.shapeDef[0])});soDraft.lines=[line];
      const row=salesLineChargeRows(line).find(r=>r.key.indexOf('MI:hole:')===0);return {label:row.label,basis:row.basis,unit:row.unit,rate:row.catalogRate,total:row.basis*row.catalogRate};
    }), {label:'Hole 1/2″–1″',basis:3,unit:'pc',rate:6,total:18});
    /* Ставка владельца 2 сентября 2026: пескоструй считается по Net area —
       4 доллара за ft² сплошной обработки и 6 за узор. Сторона Front / Back на
       цену не влияет, но остаётся в имени начисления: цеху нужно знать, какую. */
    eq('Sandblast начисляется по Net area: 4 за сплошной, 6 за узор', await dxfSales.p.evaluate(() => {
      const sh=newShapeDef('rectangle');sh.id='qa-sandblast-price';sh.w='48';sh.h='36';sh.features=[
        shapeNormalizeFeature({id:'s1',type:'sandblast',x:'24',y:'18',coverage:'full',side:'front'}),
        shapeNormalizeFeature({id:'s2',type:'sandblast',x:'20',y:'16',coverage:'pattern',side:'back'})];DB.shapeDef=[normalizeShapeDef(sh)];
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];m.panes[0].glassProductId='';m.panes[0].thicknessMm=10;
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:768,height16:576,shapeRef:salesShapeRefFrom(DB.shapeDef[0])});soDraft.lines=[line];
      const rows=salesLineChargeRows(line).filter(r=>r.key.indexOf('FEATURE:sandblast-')===0);
      return {rows:rows.map(r=>[r.key,r.label,r.basis,r.unit,r.catalogRate]),unpriced:salesLinePricingSummary(line).unpriced};
    }), {rows:[['FEATURE:sandblast-full-front:8-10','Sandblast · Full covered · #1',12,'ft²',4],['FEATURE:sandblast-pattern-back:8-10','Sandblast · Pattern · #2',12,'ft²',6]],unpriced:0});

    eq('Shape Unit: только фигурный DGU/TGU, Single Lite бесплатно', await dxfSales.p.evaluate(() => {
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='double';m.panes=[salesDefaultPane(0),salesDefaultPane(1)];m.panes.forEach(p=>{p.glassProductId='';p.thicknessMm=6;});
      const rect=newShapeDef('rectangle');rect.id='qa-plain-rect';rect.w='48';rect.h='36';
      const raked=newShapeDef('raked');raked.id='qa-raked-surcharge';raked.w='48';raked.h='36';Object.assign(raked.params,{shortHeight:'24',rakeSide:'top',shortSide:'right'});
      DB.shapeDef=[normalizeShapeDef(rect),normalizeShapeDef(raked)];
      const plain=normalizeSalesOrderLine({makeupId:m.id,qty:2,width16:768,height16:576,shapeRef:salesShapeRefFrom(DB.shapeDef[0])});
      const shaped=normalizeSalesOrderLine({makeupId:m.id,qty:2,width16:768,height16:576,shapeRef:salesShapeRefFrom(DB.shapeDef[1])});soDraft.lines=[plain,shaped];
      const plainRow=salesLineChargeRows(plain).find(r=>r.key==='SURCHARGE:shape-unit');
      const row=salesLineChargeRows(shaped).find(r=>r.key==='SURCHARGE:shape-unit'),state=salesChargePricingState(shaped,row);
      m.unitType='single';m.panes=[m.panes[0]];const singleRow=salesLineChargeRows(shaped).find(r=>r.key==='SURCHARGE:shape-unit');
      return {rectangle:!!plainRow,single:!!singleRow,row:[row.label,row.basis,row.unit,row.catalogRate],basis:salesChargeBasisText(row,shaped),rate:salesRateText(state.effectiveRate,row.unit,soDraft.currency),total:row.basis*shaped.qty*state.effectiveRate,short:salesChargeShortLabel(row)};
    /* С 09.11.2026 площадь фигуры к оплате — по режущему прямоугольнику (Safety
       Border сверху 1″: 48 × 37 = 12.4 ft²); Shape Unit идёт по ней. */
    }), {rectangle:false,single:false,row:['Shape Unit',12.4,'ft²',1.25],basis:'12.40 ft² × 2 = 24.80 ft²',rate:'1.25 CAD/ft²',total:31,short:'SHAPE'});

    eq('внешний DXF считается Shape Unit даже при базовом типе Rectangle', await dxfSales.p.evaluate(() => {
      const sh=newShapeDef('rectangle');sh.id='qa-dxf-surcharge';sh.w='24';sh.h='48';sh.source={kind:'dxf',fileName:'custom.dxf',fileSize:100,uploadedAt:'2026-09-08T00:00:00.000Z',note:'',preview:{units:'in',points:[[0,0],[24,0],[24,48],[0,48]],width16:384,height16:768}};DB.shapeDef=[normalizeShapeDef(sh)];
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='double';m.panes=[salesDefaultPane(0),salesDefaultPane(1)];m.panes.forEach(p=>{p.glassProductId='';p.thicknessMm=6;});
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:384,height16:768,shapeRef:salesShapeRefFrom(DB.shapeDef[0])});soDraft.lines=[line];
      const row=salesLineChargeRows(line).find(r=>r.key==='SURCHARGE:shape-unit');return [row.label,row.basis,row.unit,row.catalogRate];
    }), ['Shape Unit',8,'ft²',1.25]);

    eq('Triple pricing replaces the old fixed fee with a percentage adjustment', await dxfSales.p.evaluate(() => {
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='triple';
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:3,width16:768,height16:576});soDraft.lines=[line];
      return {fixed:salesLineChargeRows(line).some(r=>r.key==='SURCHARGE:triple-igu'),percent:salesLineCommercialPrice(line,soDraft).adjustments[0].percent};
    }), {fixed:false,percent:50});

    eq('Pricing меняет только деньги, geometry basis остаётся системным', await dxfSales.p.evaluate(() => {
      const sh=newShapeDef('rectangle');sh.id='qa-price-shape';sh.w='20';sh.h='40';sh.edgeOps.A=[shapeNormalizeOp({type:'Flat Polish'})];sh.edgeOps.B=[shapeNormalizeOp({type:'Mitering',angle:45,side:'front'}),shapeNormalizeOp({type:'Beveling',width:'1'})];sh.manufacturingItems=[shapeNormalizeManufacturingItem({id:'qa-hng',type:'hinge',edge:'right',distance:5})];DB.shapeDef=[normalizeShapeDef(sh)];
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];m.panes[0].glassProductId='';m.panes[0].thicknessMm=10;const line=normalizeSalesOrderLine({makeupId:m.id,qty:2,width16:320,height16:640,shapeRef:salesShapeRefFrom(DB.shapeDef[0])});soDraft.lines=[line];
      const beforeShape=JSON.stringify(DB.shapeDef[0]),beforeRows=salesLineChargeRows(line).map(r=>({key:r.key,basis:r.basis,unit:r.unit,catalogRate:r.catalogRate}));const hinge=beforeRows.find(r=>r.key.indexOf('MI:hinge:')===0),flat=beforeRows.find(r=>r.key.indexOf('EDGE:flatPolish:')===0),miter=beforeRows.find(r=>r.key.indexOf('EDGE:miter:')===0),bevel=beforeRows.find(r=>r.key.indexOf('EDGE:bevel:')===0);
      salesSetOrderGroupRate('MI:hinge','12');const hRow=salesLineChargeRows(line).find(r=>r.key===hinge.key);salesSetChargeOrderRate(line.id,hRow.key,'10');const afterRows=salesLineChargeRows(line).map(r=>({key:r.key,basis:r.basis,unit:r.unit})),state=salesChargePricingState(line,hRow),summary=salesLinePricingSummary(line);
      return {hingeBasis:hinge.basis,flatBasis:flat.basis,miterCatalog:miter.catalogRate,bevelCatalog:bevel.catalogRate,effectiveHinge:state.effectiveRate,unpriced:summary.unpriced,sameShape:beforeShape===JSON.stringify(DB.shapeDef[0]),sameBasis:JSON.stringify(beforeRows.map(r=>[r.key,r.basis,r.unit]))===JSON.stringify(afterRows.map(r=>[r.key,r.basis,r.unit]))};
    /* 100″ = кромка A от формы (40) плюс C и D, которые форма не трогала и
       которые закрывает базовая кромка стекла 10 mm. B несёт только Mitering. */
    /* Митра 45° получила ставку 10 сентября, поэтому роль «начисления без цены»
       здесь играет фацет: цены на него владелец ещё не назвал, и строка обязана
       остаться непосчитанной, а не превратиться в ноль. */
    }), {hingeBasis:1,flatBasis:100,miterCatalog:.38,bevelCatalog:.65,effectiveHinge:10,unpriced:0,sameShape:true,sameBasis:true});
    eq('Сохранённый заказ держит snapshot Catalog rate, включая отсутствие цены', await dxfSales.p.evaluate(() => {
      const line=soDraft.lines[0],rows=salesLineChargeRows(line),flat=rows.find(r=>r.key.indexOf('EDGE:flatPolish:')===0),miter=rows.find(r=>r.key.indexOf('EDGE:miter:')===0),bevel=rows.find(r=>r.key.indexOf('EDGE:bevel:')===0);salesSnapshotAllChargePricing();const flatSaved=line.chargePricing[flat.key].catalogRate,miterSaved=line.chargePricing[miter.key].catalogRate,bevelSaved=line.chargePricing[bevel.key].catalogRate;salesServiceRateRow('flatPolish').tiers.find(x=>x.id==='8-10').price=.99;const flatNow=salesLineChargeRows(line).find(r=>r.key===flat.key),flatState=salesChargePricingState(line,flatNow),miterState=salesChargePricingState(line,salesLineChargeRows(line).find(r=>r.key===miter.key)),bevelState=salesChargePricingState(line,salesLineChargeRows(line).find(r=>r.key===bevel.key));salesResetChargeRate(line.id,flat.key);const resetCatalog=line.chargePricing[flat.key].catalogRate;salesServiceRateRow('flatPolish').tiers.find(x=>x.id==='8-10').price=.10;return {flatSaved,miterSaved,bevelSaved,flatEffective:flatState.effectiveRate,miterEffective:miterState.effectiveRate,bevelEffective:bevelState.effectiveRate,resetCatalog};
    }), {flatSaved:.1,miterSaved:.38,bevelSaved:.65,flatEffective:.1,miterEffective:.38,bevelEffective:.65,resetCatalog:.1});

    /* Этап 4 плана Master Data: у работы своя таблица «от – до мм → цена».
       Фацет — одна работа со своими строками 3-8 / 9-15 / 16-19: стык
       границ (8→9 и 15→16) без дыр и нахлёста. */
    eq('фацет: строки таблицы идут встык, без дыр и нахлёста', await dxfSales.p.evaluate(() =>
      [3,8,9,15,16,19].map(mm => salesCatalogRate('bevel', salesPricingBandFor(mm)))
    ), [0.45, 0.45, 0.65, 0.65, 1.2, 1.2]);
    /* Нахлёст строк — ошибка данных, а не повод выбрать первую подходящую:
       цена не должна зависеть от порядка строк. Карточка предупреждает. */
    eq('нахлёст строк таблицы не даёт цену молча, карточка предупреждает', await dxfSales.p.evaluate(() => {
      const w = salesServiceRateRow('bevel'), keep = w.tiers.slice();
      w.tiers = keep.concat([{ id: 'qa', from: 10, to: 20, price: 9 }]);
      const out = [salesCatalogRate('bevel', salesPricingBandFor(12)), salesCatalogRate('bevel', salesPricingBandFor(6)), serviceRateTierWarnings(w).some(x => /overlap/.test(x))];
      w.tiers = keep;
      return out;
    }), [null, 0.45, true]);
    /* Таблица — сколько угодно строк, можно одну толщину на строку. Пропуск
       ищется по толщинам стёкол каталога: 10 мм без строки — предупреждение. */
    eq('своя таблица работы: строка на одну толщину, пропуск — предупреждение', await dxfSales.p.evaluate(() => {
      const w = salesServiceRateRow('roughArris'), keep = w.tiers;
      w.tiers = [{ id: 'a', from: null, to: 6, price: .01 }, { id: 'b', from: 8, to: 8, price: .02 }, { id: 'c', from: 12, to: null, price: .05 }];
      const out = [6, 8, 10, 15].map(mm => salesCatalogRate('roughArris', salesPricingBandFor(mm))).concat([salesRateBandKey('roughArris', salesPricingBandFor(10)), serviceRateTierWarnings(w).join('|')]);
      w.tiers = keep;
      return out;
    }), [.01, .02, null, .05, 't10', 'No row for catalog glass 10 mm']);

    /* Ради этого весь этап и делался: владелец заводит работу сам, с экрана.
       Раньше кнопки «+ New» у прайса не было вовсе — заведённая руками строка
       ни к чему не привязывалась, потому что полосы были зашиты в код. */
    eq('владелец заводит работу с экрана: таблица цен по толщине, и она начисляется', await dxfSales.p.evaluate(() => {
      tab='masterdata';mdTab='works';mdCatKind='serviceRate';mdCatNew();render();
      const set=(id,v)=>{const el=document.getElementById(id);if(el)el.value=v;};
      set('md_catName','QA Engraving');set('md_catUnit','in');set('md_catStation','CNC');
      set('md_tierTo0','8');set('md_tierPrice0','2.5');mdWorkTierAdd();
      set('md_tierFrom1','9');set('md_tierPrice1','3');set('md_catActive','1');
      mdCatSave();
      const made=(DB.serviceRate||[]).find(r=>r.name==='QA Engraving');
      const out=made?[made.station,made.unit,made.tiers.map(t=>[t.from,t.to,t.price].join('/')).join(' '),made.active,salesCatalogRate(made.id,salesPricingBandFor(10))]:null;
      DB.serviceRate=(DB.serviceRate||[]).filter(r=>r.name!=='QA Engraving');
      mdCatEdit=null;mdCatDraft=null;
      return out;
    }), ['CNC','in','/8/2.5 9//3',true,3]);

    /* Нахлёст диапазона диаметра не запрещается (владелец: «предупреждать, а не
       запрещать») — работа сохраняется, карточка предупреждает. */
    eq('нахлёст диаметра сохраняется с предупреждением', await dxfSales.p.evaluate(() => {
      tab='masterdata';mdTab='works';mdCatKind='serviceRate';mdCatNew();render();
      const set=(id,v)=>{const el=document.getElementById(id);if(el)el.value=v;};
      set('md_catName','QA Hole clash');set('md_catAppliesBy','diameter');mdWorkDraftRead(true);render();
      set('md_catFamily','hole');set('md_catFrom','0.75');set('md_catTo','1.5');set('md_tierPrice0','1');set('md_catActive','1');
      mdCatSave();
      const made=(DB.serviceRate||[]).find(r=>r.name==='QA Hole clash');
      const out=[!!made,!!made&&mdWorkWarnings(made).some(x=>/overlaps/.test(x)),salesPricingHoleBand(0.8)];
      DB.serviceRate=(DB.serviceRate||[]).filter(r=>r.name!=='QA Hole clash');
      mdCatEdit=null;mdCatDraft=null;
      return out;
    }), [true,true,null]);

    /* Стоковая позиция: владелец заводит её в Master Data и включает "sells as
       its own order line" — карточка появляется в списке выбора строки заказа
       без геометрии, без Makeup и без маршрута (раздел 6 схемы). Сценарий
       владельца 11 сентября 2026: дверь $80 в заказе рядом с двумя фиксированными
       панелями, вместо того чтобы подгонять панели под кастомную дверь. */
    /* Пункт 10·5 схемы: «открыть каждый сохранённый заказ, сверить итог до и
       после». Этап 2 тронул нормализацию всех девяти справочников материалов,
       а нормализация прогоняется по сохранённым данным при КАЖДОЙ загрузке —
       то есть по живой базе владельца. Требование раздела 8 буквальное: ни
       один старый заказ не должен открыться сломанным, и ни одна цифра в нём
       не должна поехать.

       Заказ здесь собран так, чтобы задеть все затронутые категории сразу:
       стекло, спейсер и газ в пакете, ламинация, спандрел с цветом и стоковая
       позиция отдельной строкой. Снимаем итог, прогоняем нормализацию ещё
       дважды — как две перезагрузки страницы — и сверяем. */
    eq('сохранённый заказ переживает нормализацию: ни итог, ни ссылки не поехали', await dxfSales.p.evaluate(() => {
      DB.stockItem.push({id:'STK-QA-MIG',type:'stock',name:'QA Migration Door',code:'',thicknessMm:0,
        salePrice:120,availability:'stock',supplier:'',leadTimeDays:0,subcategory:'door',sellsAsOwnLine:true,active:true});
      normalizeMasterData();
      const o=newSalesOrderDraft();
      o.customerId=(DB.customer[0]||{}).id||'';
      const m=o.makeups[0];m.unitType='double';
      m.panes[1].category='spandrel';
      m.panes[1].spandrel.productId='SPAN-SILICONE';
      m.panes[1].spandrel.color='SPC-3-818';
      m.panes[1].spandrel.surface=1;
      o.lines[0].width16=40*16;o.lines[0].height16=30*16;o.lines[0].qty=2;
      o.extraItems=[normalizeSalesExtraItem({table:'stockItem',itemId:'STK-QA-MIG',qty:2})];
      o.businessNumber='SO-QA-MIG';o.id='SO-QA-MIG';
      DB.salesOrder.push(normalizeSalesOrder(o));
      const snap=id=>{
       const x=DB.salesOrder.find(s=>s.id===id);
       const t=salesOrderCommercialTotals(x);
       return JSON.stringify({subtotal:t.subtotal,qty:t.qty,missing:t.missing,
        glassId:x.makeups[0].panes[0].glassProductId,
        spandrel:[x.makeups[0].panes[1].spandrel.productId,x.makeups[0].panes[1].spandrel.color],
        spacer:x.makeups[0].cavities[0].spacerVariantId,
        gas:x.makeups[0].cavities[0].gasProductId,
        extra:x.extraItems.map(e=>[e.table,e.itemId,e.qty])});
      };
      const before=snap('SO-QA-MIG');
      /* Две перезагрузки подряд: миграция обязана быть идемпотентной, иначе
         второй запуск уводит данные дальше первого. */
      normalizeMasterData();normalizeSalesData();
      const after1=snap('SO-QA-MIG');
      normalizeMasterData();normalizeSalesData();
      const after2=snap('SO-QA-MIG');
      const opens=(()=>{try{salesOrderEdit('SO-QA-MIG');const ok=!!soDraft&&soDraft.lines.length===1;salesOrderClose();return ok;}catch(e){return 'ошибка: '+e.message;}})();
      DB.salesOrder=DB.salesOrder.filter(s=>s.id!=='SO-QA-MIG');
      DB.stockItem=DB.stockItem.filter(s=>s.id!=='STK-QA-MIG');
      soDraft=null;soEdit=null;
      return {stable1:after1===before,stable2:after2===before,opens,
        hasMoney:JSON.parse(before).subtotal>0};
    }), {stable1:true,stable2:true,opens:true,hasMoney:true});

    /* Этап 2 схемы, часть первая: ОДНА ФОРМА. Девять справочников материалов
       физически остаются своими таблицами, но шапка раздела 3.1 обязана быть
       на каждой строке — иначе «материал» остаётся словом в документе, а не
       свойством данных. */
    /* Пересборка справочников — один механизм (`mdRebuildTable`), различия
       между таблицами стали параметрами. Раньше это были четыре похожих куска
       кода, и расхождение между ними уже стоило багов: долив был заведён у
       плёнки и забыт у спандрела, из-за чего Opaci Coat и Backpainting не
       доезжали до владельца. Здесь закрепляется, ЧТО именно задумано по-разному,
       чтобы «так задумано» нельзя было спутать с «недосмотрели». */
    eq('долив заводских строк стоит там, где задуман, и не стоит там, где не задуман', await dxfSales.p.evaluate(() => {
      const killFirst=k=>{const id=(DB[k][0]||{}).id;DB[k]=DB[k].filter(x=>x.id!==id);return id;};
      const gone={spandrel:killFirst('spandrelProduct'),frit:killFirst('fritProduct'),
                  film:killFirst('interlayerProduct'),spacer:killFirst('spacerVariant'),
                  colour:killFirst('spandrelColour'),work:killFirst('serviceRate')};
      normalizeMasterData();
      const back=k=>id=>(DB[k]||[]).some(x=>x.id===id);
      return {
        /* доливаются: таблицы вне REFERENCE_TABLES, иначе заводские строки
           до владельца не доедут вовсе */
        spandrelВернулся:back('spandrelProduct')(gone.spandrel),
        fritВернулся:back('fritProduct')(gone.frit),
        плёнкаВернулась:back('interlayerProduct')(gone.film),
        цветВернулся:back('spandrelColour')(gone.colour),
        работаВернулась:back('serviceRate')(gone.work),
        /* НЕ доливается: номиналы спейсера ведёт владелец, и подчищенный им
           заводской список не должен возвращаться */
        спейсерНеВернулся:!back('spacerVariant')(gone.spacer)
      };
    }), {spandrelВернулся:true,fritВернулся:true,плёнкаВернулась:true,цветВернулся:true,
      работаВернулась:true,спейсерНеВернулся:true});

    eq('пересборка идемпотентна: второй прогон не двигает данные', await dxfSales.p.evaluate(() => {
      const tables=['glassProduct','glassSheet','heatTreatment','gasProduct','sealantProduct','interlayerProduct',
        'fritProduct','spandrelProduct','stockItem','serviceRate','spandrelColour','spacerVariant'];
      const snap=()=>JSON.stringify(tables.map(t=>(DB[t]||[]).map(r=>JSON.stringify(r))));
      normalizeMasterData();const a=snap();
      normalizeMasterData();const b=snap();
      normalizeMasterData();const c=snap();
      return {второйСовпал:a===b,третийСовпал:b===c};
    }), {второйСовпал:true,третийСовпал:true});

    eq('общая шапка материала есть у каждой из девяти таблиц', await dxfSales.p.evaluate(() => {
      const missing=[],wrongCat=[];
      materialTables().forEach(table=>{
       const rows=DB[table]||[];
       if(!rows.length)return;
       const r=rows[0];
       ['category','subcategory','purchasePrice','purchaseUnit','currency','priceDate','stockQty']
        .forEach(f=>{if(!(f in r))missing.push(table+'.'+f);});
       if(r.category!==MATERIAL_TABLE_MAP[table].category)wrongCat.push(table+'='+r.category);
      });
      return {missing,wrongCat,currencyDefault:(DB.gasProduct[0]||{}).currency};
    }), {missing:[],wrongCat:[],currencyDefault:'CAD'});

    /* Часть вторая: ОДИН ДОСТУП. Спросить «какие материалы этой категории»
       можно, не зная, в какой из девяти таблиц они лежат. */
    eq('выборка по категории собирает нужные таблицы', await dxfSales.p.evaluate(() => {
      const iguTables=Array.from(new Set(materialEntries('igu').map(e=>e.table))).sort();
      const glassCount=materialEntries('glass').length===DB.glassProduct.length;
      const allCount=materialEntries().length===materialTables().reduce((n,t)=>n+(DB[t]||[]).length,0);
      const surfaceTables=Array.from(new Set(materialEntries('surface').map(e=>e.table))).sort();
      return {iguTables,glassCount,allCount,surfaceTables};
    }), {iguTables:['gasProduct','iguPart','muntinBar','sealantProduct','spacerVariant'],glassCount:true,allCount:true,
      surfaceTables:['fritProduct','spandrelColour','spandrelProduct']});

    eq('владелец заводит сток и продаёт его отдельной строкой заказа', await dxfSales.p.evaluate(() => {
      DB.stockItem.push({id:'STK-QA-DOOR',type:'stock',name:'QA Stock Door',code:'',thicknessMm:0,
        salePrice:80,availability:'stock',supplier:'',leadTimeDays:0,subcategory:'door',sellsAsOwnLine:true,active:true});
      const before=salesExtraItemCandidates().some(c=>c.table==='stockItem'&&c.id==='STK-QA-DOOR');
      soDraft=newSalesOrderDraft();
      const noExtra=Array.isArray(soDraft.extraItems)&&soDraft.extraItems.length===0;
      salesExtraItemAdd('stockItem','STK-QA-DOOR');
      const x=soDraft.extraItems[0];
      const total1=salesExtraItemLineTotal(x);
      salesExtraItemSetQty(x.id,3);
      const total3=salesExtraItemLineTotal(x);
      salesExtraItemSetPrice(x.id,150);
      const overridden=salesExtraItemLineTotal(x);
      const totals=salesOrderCommercialTotals(soDraft);
      const name=salesExtraItemName(x);
      salesExtraItemRemove(x.id);
      const afterRemove=soDraft.extraItems.length;
      DB.stockItem=DB.stockItem.filter(s=>s.id!=='STK-QA-DOOR');
      soDraft=null;
      return {candidateListed:before,noExtraOnFreshOrder:noExtra,total1,total3,overridden,
        inSubtotal:totals.subtotal===450,name,afterRemove};
    }), {candidateListed:true,noExtraOnFreshOrder:true,total1:80,total3:240,overridden:450,
      inSubtotal:true,name:'QA Stock Door',afterRemove:0});
    /* Подкатегория стока — заводская подсказка (door/kit/consumable), не
       закрытый список: тот же приём, что у семейства цвета спандрела. Владелец
       11 сентября 2026 спросил прямо: «а я могу создавать саб категории
       самостоятельно?» — да, поле формы стало <input>+<datalist>. */
    eq('подкатегория стока — свободный текст, не закрытый список', await dxfSales.p.evaluate(() => {
      tab='masterdata';mdTab='materials';mdMatSwitch('stock','stockItem');mdCatNew();
      const isTextInput=(document.getElementById('md_catSubcategory')||{}).tagName==='INPUT';
      const hasHintList=!!document.getElementById('md_catSubcategoryList');
      const set=(id,v)=>{const el=document.getElementById(id);if(el)el.value=v;};
      set('md_catName','QA Window Screen');set('md_catSubcategory','Screen');set('md_catActive','1');
      mdCatSave();
      const saved=DB.stockItem.find(x=>x.name==='QA Window Screen');
      const customValueKept=saved&&saved.subcategory==='Screen';
      DB.stockItem=DB.stockItem.filter(x=>x.name!=='QA Window Screen');
      /* Пустая подкатегория по-прежнему честно откатывается к 'consumable'. */
      mdCatKind='stockItem';mdCatNew();
      set('md_catName','QA No Subcat');set('md_catSubcategory','');set('md_catActive','1');
      mdCatSave();
      const saved2=DB.stockItem.find(x=>x.name==='QA No Subcat');
      const emptyDefaultsToConsumable=saved2&&saved2.subcategory==='consumable';
      DB.stockItem=DB.stockItem.filter(x=>x.name!=='QA No Subcat');
      mdCatEdit=null;mdCatDraft=null;
      return {isTextInput,hasHintList,customValueKept,emptyDefaultsToConsumable};
    }), {isTextInput:true,hasHintList:true,customValueKept:true,emptyDefaultsToConsumable:true});

    /* Владелец 11 сентября 2026, посмотрев экран: «мы не к каждому заказу
       продаём дополнительные айтемы, интерфейс не должен быть навязчивый — а
       сейчас он прям кричит». Пустая секция — одна тихая строка без карточки
       и без заголовка; полная карточка только когда в заказе что-то лежит. */
    eq('пустая секция стока — тихая строка, не карточка; с позицией — полная карточка', await dxfSales.p.evaluate(() => {
      DB.stockItem.push({id:'STK-QA-QUIET',type:'stock',name:'QA Quiet Door',code:'',thicknessMm:0,
        salePrice:80,availability:'stock',supplier:'',leadTimeDays:0,subcategory:'door',sellsAsOwnLine:true,active:true});
      tab='sales';subtab=null;render();salesOrderNew();render();
      const quietBefore=!!document.querySelector('.sales-extra-items-quiet');
      const cardBefore=!!document.querySelector('.sales-extra-items');
      salesExtraItemAdd('stockItem','STK-QA-QUIET');render();
      const cardAfter=!!document.querySelector('.sales-extra-items');
      const quietAfter=!!document.querySelector('.sales-extra-items-quiet');
      DB.stockItem=DB.stockItem.filter(s=>s.id!=='STK-QA-QUIET');soDraft=null;
      return {quietBefore,cardBefore,cardAfter,quietAfter};
    }), {quietBefore:true,cardBefore:false,cardAfter:true,quietAfter:false});

    /* Владелец: «в печати я не вижу» стоковую позицию. Печатный ЗАКАЗ — не
       цеховой маршрут: у двери нет производства, но клиент платит и за неё,
       и документ обязан это показывать. */
    eq('стоковая позиция доезжает до печатного заказа', await dxfSales.p.evaluate(() => {
      DB.stockItem.push({id:'STK-QA-PRINT',type:'stock',name:'QA Print Door',code:'',thicknessMm:0,
        salePrice:80,availability:'stock',supplier:'',leadTimeDays:0,subcategory:'door',sellsAsOwnLine:true,active:true});
      soDraft=newSalesOrderDraft();
      const withoutItem=JSON.stringify(docBuildModel('proforma',soDraft)).includes('QA Print Door');
      salesExtraItemAdd('stockItem','STK-QA-PRINT');
      const withItem=JSON.stringify(docBuildModel('proforma',soDraft));
      DB.stockItem=DB.stockItem.filter(s=>s.id!=='STK-QA-PRINT');soDraft=null;
      return {withoutItem,named:withItem.includes('QA Print Door'),priced:withItem.includes('80.00')};
    }), {withoutItem:false,named:true,priced:true});

    /* Сценарий владельца 11 сентября 2026: клиент забрал два фиксированных
       стекла, уже оплатил, уехал, вспомнил про стоковую дверь. Igor открывает
       новый заказ ТОЛЬКО ради двери. Последний Makeup удалить нельзя — модель
       заказа на этом стоит, — но должна быть возможность убрать GLASS / IGU
       MAKEUPS с экрана, когда в заказе только сток.

       Первая версия делала это АВТОМАТИЧЕСКИ по числу строк: удалил последнюю
       строку стекла — раздел сам сворачивался. Владелец 11 сентября,
       посмотрев результат, попросил инверсию: по умолчанию раздел ОТКРЫТ, как
       было всегда, а сворачивает/разворачивает его только явная кнопка
       "− Makeup" / "+ Add Makeup" (soGlassOpen, orders.js) — удаление строки
       само по себе больше ничего не прячет. */
    eq('раздел стекла не сворачивается сам — только явная "− Makeup"; печать без пустой таблицы', await dxfSales.p.evaluate(() => {
      DB.stockItem.push({id:'STK-QA-DOORONLY',type:'stock',name:'QA Door Only',code:'',thicknessMm:0,
        salePrice:80,availability:'stock',supplier:'',leadTimeDays:0,subcategory:'door',sellsAsOwnLine:true,active:true});
      tab='sales';subtab=null;salesOrderNew();
      const glassCardBefore=!!document.querySelector('.sales-block:not(.sales-extra-items) .sales-block-head');
      salesOrderRemoveLine(0);render();
      /* Ключевая инверсия: строк 0, а карточка Makeup всё ещё на месте. */
      const staysOpenAfterLastLineRemoved=!!document.querySelector('.sales-block:not(.sales-extra-items) .sales-block-head');
      /* Строки есть — "− Makeup" обязана спросить подтверждение и, при отказе,
         ничего не тронуть. */
      soDraft.lines.push(normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,qty:1}));render();
      const oldConfirm=window.confirm;const asked=[];
      window.confirm=m=>{asked.push(m);return false;};
      salesGlassSectionClose();
      const survivedCancel=soDraft.lines.length===1&&!!document.querySelector('.sales-block:not(.sales-extra-items) .sales-block-head');
      window.confirm=m=>{asked.push(m);return true;};
      salesGlassSectionClose();
      window.confirm=oldConfirm;
      const quietAfterConfirmedClose=!!document.querySelector('.sales-extra-items-quiet');
      const linesGoneAfterConfirmedClose=soDraft.lines.length===0;
      const bothSectionsQuiet=document.querySelectorAll('.sales-extra-items-quiet').length===2;
      const makeupSurvived=soDraft.makeups.length===1;
      salesExtraItemAdd('stockItem','STK-QA-DOORONLY');render();
      const glassStillQuietWithDoorAdded=!!document.querySelector('.sales-extra-items-quiet')&&!document.querySelector('.sales-block:not(.sales-extra-items) .sales-block-head');
      const printModel=docBuildModel('proforma',soDraft);
      const noEmptyGlassTable=printModel.items.length===0;
      const hasDoor=!!printModel.extra&&printModel.extra.rows.some(r=>r.name==='QA Door Only');
      const totals=salesOrderCommercialTotals(soDraft);
      /* "+ Add Makeup" — обратная сторона: раздел разворачивается назад по
         нажатию, а не только когда в заказе снова появляется строка. */
      salesGlassSectionOpen();
      const reopensViaPlus=!!document.querySelector('.sales-block:not(.sales-extra-items) .sales-block-head');
      DB.stockItem=DB.stockItem.filter(s=>s.id!=='STK-QA-DOORONLY');soDraft=null;
      return {glassCardBefore,staysOpenAfterLastLineRemoved,askedOnClose:asked.length===2,survivedCancel,
        quietAfterConfirmedClose,linesGoneAfterConfirmedClose,bothSectionsQuiet,makeupSurvived,
        glassStillQuietWithDoorAdded,noEmptyGlassTable,hasDoor,subtotalIsJustDoor:totals.subtotal===80,reopensViaPlus};
    }), {glassCardBefore:true,staysOpenAfterLastLineRemoved:true,askedOnClose:true,survivedCancel:true,
      quietAfterConfirmedClose:true,linesGoneAfterConfirmedClose:true,bothSectionsQuiet:true,makeupSurvived:true,
      glassStillQuietWithDoorAdded:true,noEmptyGlassTable:true,hasDoor:true,subtotalIsJustDoor:true,reopensViaPlus:true});

    /* Владелец 11 сентября: инлайн <select> в тихой строке "не аппетитно" —
       выбор стокового айтема должен открывать окно, как Services/Excel, а не
       падающий список прямо в тихой строке. */
    eq('добавление стока: окно выбора вместо инлайн <select>, фильтр по подкатегории, Qty при добавлении', await dxfSales.p.evaluate(() => {
      DB.stockItem.push({id:'STK-QA-MODAL',type:'stock',name:'QA Modal Door',code:'',thicknessMm:0,
        salePrice:95,availability:'stock',supplier:'',leadTimeDays:0,subcategory:'door',sellsAsOwnLine:true,active:true});
      DB.stockItem.push({id:'STK-QA-KIT',type:'stock',name:'QA Modal Kit',code:'',thicknessMm:0,
        salePrice:12,availability:'stock',supplier:'',leadTimeDays:0,subcategory:'kit',sellsAsOwnLine:true,active:true});
      soDraft=newSalesOrderDraft();render();
      const closedBefore=!document.querySelector('.sales-service-modal-back');
      const noInlineSelect=!document.querySelector('#salesExtraPick');
      salesStockPickerOpen();
      const openAfterClick=!!document.querySelector('.sales-service-modal-back');
      const listedInModal=(document.querySelector('.sales-service-modal-back')||{}).textContent.includes('QA Modal Door');
      const bothSubcatsListedUnfiltered=document.querySelectorAll('.stock-picker-row').length>=2;
      /* Фильтр "door" сужает список — QA Modal Kit (kit) больше не в таблице. */
      salesStockPickerSetFilter('door');
      const kitHiddenByFilter=!Array.from(document.querySelectorAll('.stock-picker-row')).some(tr=>tr.textContent.includes('QA Modal Kit'));
      const doorStillShownByFilter=Array.from(document.querySelectorAll('.stock-picker-row')).some(tr=>tr.textContent.includes('QA Modal Door'));
      const row=Array.from(document.querySelectorAll('.stock-picker-row')).find(tr=>tr.textContent.includes('QA Modal Door'));
      row.querySelector('input[type=number]').value='3';
      row.querySelector('button').dispatchEvent(new Event('click',{bubbles:true}));
      const closedAfterChoose=!document.querySelector('.sales-service-modal-back');
      const added=soDraft.extraItems.find(x=>x.itemId==='STK-QA-MODAL');
      const qtyFromModal=added&&added.qty===3;
      DB.stockItem=DB.stockItem.filter(s=>s.id!=='STK-QA-MODAL'&&s.id!=='STK-QA-KIT');soDraft=null;
      return {closedBefore,noInlineSelect,openAfterClick,listedInModal,bothSubcatsListedUnfiltered,
        kitHiddenByFilter,doorStillShownByFilter,closedAfterChoose,added:!!added,qtyFromModal};
    }), {closedBefore:true,noInlineSelect:true,openAfterClick:true,listedInModal:true,bothSubcatsListedUnfiltered:true,
      kitHiddenByFilter:true,doorStillShownByFilter:true,closedAfterChoose:true,added:true,qtyFromModal:true});



    /* Продать своё расходное — не только сток. Владелец 11 сентября: «нужна
       опция не только для стоковых дверей... возможно, кому-то я должен продать
       свой рулон EVA». Признак принадлежит МАТЕРИАЛУ, а не категории. */
    eq('признак "своя строка" переключается у любого материала, не только у стока', await dxfSales.p.evaluate(() => {
      const roll=DB.interlayerProduct[0];
      const wasOwnLine=roll.sellsAsOwnLine;
      roll.sellsAsOwnLine=true;
      const listed=salesExtraItemCandidates().some(c=>c.table==='interlayerProduct'&&c.id===roll.id);
      roll.sellsAsOwnLine=wasOwnLine;
      return [wasOwnLine,listed];
    }), [false,true]);

    /* Позиция без цены — Rate required, не ноль: тот же честный ответ, что и у
       работ цеха. Заказ без extraItems вовсе (старые сохранённые заказы) не
       падает — нормализация даёт пустой массив. */
    eq('сток без цены не притворяется бесплатным; старый заказ без extraItems не падает', await dxfSales.p.evaluate(() => {
      DB.stockItem.push({id:'STK-QA-NOPRICE',type:'stock',name:'QA No Price',code:'',thicknessMm:0,
        salePrice:null,availability:'stock',supplier:'',leadTimeDays:0,subcategory:'kit',sellsAsOwnLine:true,active:true});
      soDraft=newSalesOrderDraft();
      salesExtraItemAdd('stockItem','STK-QA-NOPRICE');
      const unpriced=salesExtraItemLineTotal(soDraft.extraItems[0]);
      const totals=salesOrderCommercialTotals(soDraft);
      soDraft=null;
      DB.stockItem=DB.stockItem.filter(s=>s.id!=='STK-QA-NOPRICE');
      const legacy=normalizeSalesOrder({id:'SO-LEGACY',lines:[]});
      return [unpriced,totals.missing>0,Array.isArray(legacy.extraItems),legacy.extraItems.length];
    }), [null,true,true,0]);

    eq('добавленный вид фурнитуры попадает в счёт без ставки, а не нулём', await dxfSales.p.evaluate(() => {
      /* Патч с 10 сентября тарифицируется как петля, поэтому роль «вида без
         ставки» играет уже другой вид. Список типов меток открытый: пивот
         заводится справочником без правки кода — и обязан дойти до счёта без
         цены, а не нулём. Патч оставлен рядом, чтобы его новая ставка тоже
         была под проверкой. */
      const sh=newShapeDef('rectangle');sh.id='qa-newkind-price';sh.w='20';sh.h='40';sh.manufacturingItems=[
        shapeNormalizeManufacturingItem({id:'v',type:'pivot',edge:'left',distance:3,model:'Pivot 90'}),
        shapeNormalizeManufacturingItem({id:'p',type:'patch',edge:'left',distance:4,modelId:'hw-patch-ph20',model:'PH20'}),
        shapeNormalizeManufacturingItem({id:'h',type:'hinge',edge:'right',distance:5,modelId:'hw-hinge-vienna-180',model:'Vienna 180'})
      ];DB.shapeDef=[normalizeShapeDef(sh)];
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];m.panes[0].glassProductId='';m.panes[0].thicknessMm=10;
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:320,height16:640,shapeRef:salesShapeRefFrom(DB.shapeDef[0])});soDraft.lines=[line];
      const mi=salesLineChargeRows(line).filter(r=>r.key.indexOf('MI:')===0);
      /* Один и тот же разбор меток обязан работать в обеих ветках расчёта:
         обычной и через Service Set. Копия этого кода уже расходилась однажды. */
      const shared=salesManufacturingChargeRows(DB.shapeDef[0].manufacturingItems,salesPricingThickness(line));
      return {rows:mi.map(r=>[r.key,r.label,r.catalogRate,salesChargeShortLabel(r)]),
        unpriced:salesLinePricingSummary(line).unpriced,
        shared:JSON.stringify(shared.map(r=>[r.key,r.label,r.catalogRate]))===JSON.stringify(mi.map(r=>[r.key,r.label,r.catalogRate]))};
    }), {rows:[['MI:pivot:t10','Pivot',null,'PIVOT'],['MI:patch:8-10','Patch',15,'PATCH'],['MI:hinge:8-10','Hinge',15,'HNG']],unpriced:1,shared:true});
    await dxfSales.c.close();
  }

  /* --- 5c. Customers ------------------------------------------------ */
  {
    console.log('Customers');
    let t = await page();
    eq('старые данные стартуют с пустым справочником Customers', await t.p.evaluate(() => Array.isArray(DB.customer)&&DB.customer.length), 0);
    eq('новый клиент нормализуется и получает business code', await t.p.evaluate(() => {
      const c=newCustomerDraft();c.legalName='ABC Glass';c.displayName='ABC Glass';DB.customer.push(c);normalizeCustomers();
      if(!DB.customer[0].code)DB.customer[0].code=nextCustomerCode();touch();return {name:DB.customer[0].legalName,code:DB.customer[0].code,status:DB.customer[0].status};
    }), {name:'ABC Glass',code:'C-00001',status:'active'});
    await t.c.close();

    t = await page();
    eq('удаление customer с будущей ссылкой на Sales Order блокируется доменным guard', await t.p.evaluate(() => {
      const c=normalizeCustomer({code:'A1',legalName:'Ref'});DB.customer=[c];DB.salesOrder=[{customerId:c.id}];return customerHasReferences(c.id);
    }), true);
    await t.c.close();

    t = await page(JSON.stringify({customer:[{id:'c1',code:'A1',legalName:'<img id=xss_customer src=x onerror=window.__cx=1>',displayName:'<img id=xss_customer2 src=x onerror=window.__cx=1>',contacts:[],addresses:[]}]}));
    eq('Customer master не исполняет HTML из имени клиента', await t.p.evaluate(() => {tab='customers';render();return {imgs:document.querySelectorAll('#xss_customer,#xss_customer2').length,ran:window.__cx||0};}), {imgs:0,ran:0});
    await t.c.close();

    t = await page();
    eq('глобальный import/export contract принимает customer collection', await t.p.evaluate(() => {
      const next=prepareImportedState({customer:[{id:'c1',code:'A1',legalName:'Imported',contacts:[],addresses:[]}]});return {n:next.customer.length,name:next.customer[0].legalName};
    }), {n:1,name:'Imported'});
    await t.c.close();
  }

  /* --- 5d. Sales Order / order-scoped Makeups ------------------------ */
  {
    console.log('Sales Order / Makeups');
    let t = await page();
    eq('новый Sales Order получает локальный Makeup A', await t.p.evaluate(() => {
      const o=newSalesOrderDraft();return {n:o.makeups.length,code:o.makeups[0].code,type:o.makeups[0].unitType,panes:o.makeups[0].panes.length,cavities:o.makeups[0].cavities.length,lines:o.lines.length,blank:salesOrderLineIsBlank(o.lines[0]),global:Object.prototype.hasOwnProperty.call(DB,'salesConfiguration')};
    }), {n:1,code:'A',type:'double',panes:2,cavities:1,lines:1,blank:true,global:false});
    eq('код Makeup A может повторяться в разных заказах', await t.p.evaluate(() => {
      const a=newSalesOrderDraft(),b=newSalesOrderDraft();return [a.makeups[0].code,b.makeups[0].code];
    }), ['A','A']);
    eq('Sales хранит размеры точно в 1/16″', await t.p.evaluate(() => {
      const n=salesDimTo16('34 13/16');return {n,back:salesDimFrom16(n)};
    }), {n:557,back:'34 13/16'});
    eq('surface номера принадлежат конкретному Lite', await t.p.evaluate(() => [salesPaneSurfaces(0),salesPaneSurfaces(1),salesPaneSurfaces(2)]), [[1,2],[3,4],[5,6]]);
    eq('числовые legacy dimensions трактуются как inches, а width16 остаётся ticks', await t.p.evaluate(() => ({legacy:salesDimTo16(34),stored:normalizeSalesOrderLine({makeupId:'MU-X',width16:544,height16:576}).width16})), {legacy:544,stored:544});
    eq('Laminated overall thickness включает фактические плиты и interlayer', await t.p.evaluate(() => {
      const o=newSalesOrderDraft(),m=o.makeups[0];m.unitType='single';m.panes=[normalizeSalesPane({category:'laminated',laminated:{outerGlassProductId:'GL-6CLEAR',innerGlassProductId:'GL-6CLEAR',interlayerProductId:'INT-PVB030'}},0)];m.cavities=[];return salesMakeupThicknessMm(m).toFixed(3);
    }), '12.088');
    eq('толщина пакета берёт фактическое стекло, fallback nominal и PIB из рецепта рамки (0.4 mm на сторону)', await t.p.evaluate(() => {
      const glass=DB.glassProduct,spacers=DB.spacerVariant;
      try{
        DB.glassProduct=[{id:'G-A',thicknessMm:6,actualThicknessMm:5.7},{id:'G-B',thicknessMm:6,actualThicknessMm:6.76}];
        DB.spacerVariant=[{id:'SP-X',size:'1/2',thicknessMm:12.5,system:'Test',recipeId:'REC-BWE-1732'}];
        const m={panes:[{category:'vision',glassProductId:'G-A'},{category:'vision',glassProductId:'G-B'}],cavities:[{spacerVariantId:'SP-X'}]};
        const actual=salesMakeupThicknessMm(m).toFixed(2);
        DB.glassProduct[1].actualThicknessMm=null;
        return {actual:actual,fallback:salesMakeupThicknessMm(m).toFixed(2),pib:surroundPibMm(DB.spacerVariant[0],null)};
      }finally{DB.glassProduct=glass;DB.spacerVariant=spacers;}
    }), {actual:'25.76',fallback:'25.00',pib:.8});
    eq('подпись стекла сохраняет вторую толщину составного ламината', await t.p.evaluate(() => ({
      simple:salesGlassLabel({name:'Clear 6mm'}),
      composite:salesGlassLabel({name:'Laminated 3mm + .030" PVB + 3mm'})
    })), {simple:'Clear',composite:'Laminated 3mm + .030" PVB + 3mm'});
    eq('Laminated мигрирует старые поля в две плиты со своей закалкой', await t.p.evaluate(() => {
      const p=normalizeSalesPane({category:'laminated',heatTreatmentId:'HT-HS',laminated:{outerGlassProductId:'GL-6CLEAR',innerGlassProductId:'GL-6CLEAR',interlayerProductId:'INT-PVB060'}},0);
      return {outer:p.laminated.outer.glassProductId,inner:p.laminated.inner.glassProductId,outerHeat:p.laminated.outer.heatTreatmentId,innerHeat:p.laminated.inner.heatTreatmentId,films:p.laminated.interlayers.map(x=>[x.productId,x.layers,x.thicknessMm])};
    }), {outer:'GL-6CLEAR',inner:'GL-6CLEAR',outerHeat:'HT-HS',innerHeat:'HT-HS',films:[['INT-EVA-CL',4,1.52]]});
    eq('продукт плёнки и количество слоёв хранятся отдельно', await t.p.evaluate(() => {
      const film=salesDefaultPane(0).laminated.interlayers[0],rows=activeSimple('interlayerProduct');
      return {film:[film.productId,film.layers,film.thicknessMm],canonical:rows.some(x=>x.id==='INT-EVA-CL'&&x.code==='EVA-CL'&&x.thicknessMm==null),legacy:rows.some(x=>['INT-PVB030','INT-PVB060','INT-SGP035'].includes(x.id))};
    }), {film:['INT-EVA-CL',1,.38],canonical:true,legacy:false});
    eq('Laminated фильтрует каждую плиту и показывает две независимые закалки', await t.p.evaluate(() => {
      const p=normalizeSalesPane({category:'laminated',laminated:{outer:{manufacturer:'Vitro',thicknessMm:6,visionType:'lowe'},inner:{manufacturer:'Vitro',thicknessMm:6,visionType:'uncoated'}}},0),host=document.createElement('div');
      host.innerHTML=salesLaminatedFields(p,0);const outer=host.querySelector('[data-lam-ply="outer"]'),glass=outer.querySelector('.mu-lam-glass select'),coating=[...outer.querySelectorAll('label')].find(x=>x.textContent==='Selected Coating').parentElement.querySelector('select');
      return {cards:host.querySelectorAll('[data-lam-ply]').length,heat:[...host.querySelectorAll('.mu-lam-ply label')].filter(x=>x.textContent==='Heat Treatment').length,candidates:salesLaminatedPlyCandidates(p.laminated.outer).length,glassOptions:glass.options.length,firstCoating:coating.value};
    }), {cards:2,heat:2,candidates:92,glassOptions:14,firstCoating:'Solarban 60'});
    eq('Frit назначается одной laminated ply: снаружи плёнки по умолчанию или в плёнку', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();const p=salesCurrentMakeup().panes[0];p.category='laminated';
      const defaults=[p.laminated.outer.frit.position,p.laminated.inner.frit.position,p.laminated.outer.frit.enabled,p.laminated.inner.frit.enabled];
      salesPaneSetLamPlyType(0,'outer','frit');salesPaneSetLamFrit(0,'outer','position','in_film');salesPaneSetLamFrit(0,'outer','color','Acid Etched');
      const host=document.createElement('div');host.innerHTML=salesLaminatedFields(p,0);const outer=host.querySelector('[data-lam-ply="outer"]'),pos=outer.querySelector('.mu-lam-frit-grid select');
      return {defaults,outer:[p.laminated.outer.visionType,p.laminated.outer.frit.enabled,p.laminated.outer.frit.position,p.laminated.outer.frit.color],inner:[p.laminated.inner.frit.enabled,p.laminated.inner.frit.position,p.laminated.inner.frit.color],types:[...[...outer.querySelectorAll('label')].find(x=>x.textContent==='Type').parentElement.querySelector('select').options].map(x=>[x.textContent,x.selected]),grids:host.querySelectorAll('.mu-lam-frit-grid').length,positions:[...pos.options].map(x=>x.textContent),summary:salesPaneProductSummary(p,0)};
    }), {defaults:['outside','outside',false,false],outer:['uncoated',true,'in_film','Acid Etched'],inner:[false,'outside','White'],types:[['Uncoated',false],['Low-E',false],['Reflective',false],['Frit',true]],grids:1,positions:['#1 · Outside film (default)','Into film'],summary:'6CLEAR · FRIT into film + EVA-CL 0.38 mm + 6CLEAR'});
    eq('Laminated Frit показывает поверхность выбранного Lite и ply', await t.p.evaluate(() => {
      const p=salesDefaultPane(1);p.category='laminated';p.laminated.outer.frit.enabled=true;p.laminated.inner.frit.enabled=true;
      const host=document.createElement('div');host.innerHTML=salesLaminatedFields(p,1);
      const option=side=>host.querySelector('[data-lam-ply="'+side+'"] .mu-lam-frit-grid select option').textContent;
      return {surfaces:[salesLaminatedFritOutsideSurface(1,'outer'),salesLaminatedFritOutsideSurface(1,'inner')],options:[option('outer'),option('inner')],summary:salesPaneProductSummary(p,1)};
    }), {surfaces:[3,4],options:['#3 · Outside film (default)','#4 · Outside film (default)'],summary:'6CLEAR · FRIT #3 + EVA-CL 0.38 mm + 6CLEAR · FRIT #4'});
    eq('Laminated смешивает типы плёнки с отдельным количеством слоёв', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();const m=salesCurrentMakeup(),p=m.panes[0];p.category='laminated';m.unitType='single';m.panes=[p];m.cavities=[];
      salesPaneSetLamInterlayer(0,0,'INT-EVA-UC');salesPaneAddLamInterlayer(0);salesPaneSetLamInterlayer(0,1,'INT-EVA-MW');
      salesPaneSetLamInterlayerLayers(0,0,1);salesPaneSetLamInterlayerLayers(0,1,4);
      const host=document.createElement('div');host.innerHTML=salesLaminatedInterlayers(p,0);const layerSelect=host.querySelectorAll('.mu-lam-film select')[2];
      return {map:[1,2,3,4,5,6].map(salesInterlayerThicknessForLayers),clamped:salesInterlayerLayerCount(7),films:p.laminated.interlayers.map(x=>[x.productId,x.layers,x.thicknessMm]),options:[...layerSelect.options].map(x=>x.textContent),overall:salesMakeupThicknessMm(m).toFixed(2),production:salesPaneGlassThicknessMm(p).toFixed(2)};
    }), {map:[.38,.76,1.14,1.52,1.9,2.28],clamped:7,films:[['INT-EVA-UC',1,.38],['INT-EVA-MW',4,1.52]],options:['1 layer · 0.38 mm','2 layers · 0.76 mm','3 layers · 1.14 mm','4 layers · 1.52 mm','5 layers · 1.90 mm','6 layers · 2.28 mm'],overall:'13.23',production:'13.90'});
    eq('Makeup accordion начинает с Lite 1 и при переходе сворачивает его', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();salesSetUnitType('triple');const d=[...document.querySelectorAll('.mu-section')],initial=d.filter(x=>x.open).length,first=d.find(x=>x.open)&&d.find(x=>x.open).dataset.muSection;d[1].open=true;salesAccordionToggle(d[1],d[1].dataset.muSection);return {initial,first,open:d.filter(x=>x.open).length,key:soOpenSectionKey,lite1:d[0].open};
    }), {initial:1,first:'lite-0',open:1,key:'cavity-0',lite1:false});
    eq('Cavity выбирается в порядке Spacer → Width → Gas → Sealant → Price; в Width — только ширины выбранной рамки', await t.p.evaluate(() => {
      const c=normalizeSalesCavity({spacerVariantId:'SP-BWE-012',primarySealantId:'SEAL-HM'},0),host=document.createElement('div');
      host.innerHTML=salesCavitySection(c,0);const selects=[...host.querySelectorAll('.mu-cavity-grid select')];
      return {labels:[...host.querySelectorAll('.mu-cavity-grid label')].map(x=>x.textContent),widths:[...selects[1].options].map(x=>x.textContent),spacers:[...selects[0].options].map(x=>x.textContent),primary:c.primarySealantId,summary:salesCavitySummary(c)};
    }), {labels:['Spacer','Width','Gas','Sealant','Price · sq ft'],widths:['5/16″','3/8″','7/16″','1/2″','17/32″','9/16″','5/8″','11/16″','27/32″'],spacers:['AL — Aluminum','BL — Black Aluminum','WWE — White Warm Edge','LGWE — Light Grey Warm Edge','BWE — Black Warm Edge','SS — Stainless Steel','BSS — Black Stainless Steel'],primary:'SEAL-PIB',summary:'Black Warm Edge 1/2″ · Argon · PS'});
    eq('смена Width сохраняет spacer-систему и фильтрует недоступные размеры', await t.p.evaluate(() => {
      salesOrderNew();const c=salesCurrentMakeup().cavities[0];c.spacerVariantId='SP-AL-012';salesCavitySetWidth(0,'5/8');const same=c.spacerVariantId;c.spacerVariantId='SP-SS-012';salesCavitySetWidth(0,'3/8');return {same,fallback:c.spacerVariantId};
    }), {same:'SP-AL-058',fallback:'SP-AL-038'});
    eq('Spacer: видны все системы; у системы без текущей ширины — ближайшая её ширина, Width — только её ширины', await t.p.evaluate(() => {
      const c=normalizeSalesCavity({spacerVariantId:'SP-BWE-1732'},0),host=document.createElement('div');host.innerHTML=salesCavitySection(c,0);
      const ss=[...host.querySelectorAll('.mu-cavity-grid select')[0].options].find(o=>/^SS/.test(o.textContent));c.spacerVariantId=ss.value;host.innerHTML=salesCavitySection(c,0);
      return {ss:ss.value,widths:[...host.querySelectorAll('.mu-cavity-grid select')[1].options].map(x=>x.textContent)};
    }), {ss:'SP-SS-012',widths:['7/16″','1/2″','5/8″']});
    eq('Frit и Spandrel имеют независимые surface', await t.p.evaluate(() => {
      const p=normalizeSalesPane({visionType:'frit',frit:{surface:2},spandrel:{surface:1}},0);return {frit:p.frit.surface,spandrel:p.spandrel.surface,coating:p.coatingSurface};
    }), {frit:2,spandrel:1,coating:null});
    /* --- Frit к реальности: по умолчанию был Black + Full coverage, то есть
       изделие, которого цех не делает. --- */
    eq('новый лист получает Frit, который цех может изготовить', await t.p.evaluate(() => {
      const f=salesDefaultPane(0).frit;
      return {color:f.color,pattern:f.pattern,dotMm:f.dotMm,corner:f.marginFrom,w:f.marginW16,h:f.marginH16,coverage:Object.prototype.hasOwnProperty.call(f,'coverage')};
    }), {color:'White',pattern:'2 x 2 square',dotMm:5,corner:'Top right',w:16,h:16,coverage:false});
    eq('ассортимент фрита — только реальный', await t.p.evaluate(() => ({colors:FRIT_COLORS,patterns:FRIT_PATTERNS})),
      {colors:['White','Acid Etched'],patterns:['2 x 2 square','4 x 4 square','2 x 2 diamond','4 x 4 diamond','Custom — see silk screen sheet']});
    eq('старая спецификация Frit приводится к реальному ассортименту', await t.p.evaluate(() => {
      const p=normalizeSalesPane({visionType:'frit',frit:{color:'Black',pattern:'Full coverage',coverage:'100',marginFrom:'Somewhere'}},0);
      return {color:p.frit.color,pattern:p.frit.pattern,corner:p.frit.marginFrom,coverage:Object.prototype.hasOwnProperty.call(p.frit,'coverage')};
    }), {color:'White',pattern:'2 x 2 square',corner:'Top right',coverage:false});
    /* Ноль — законный отступ (узор идёт до кромки), поэтому у отступа свой
       парсер: salesDimTo16 отбрасывает 0 вместе с мусором. */
    eq('нулевой отступ узора сохраняется, мусор — нет', await t.p.evaluate(() => ({
      zero:salesMarginTo16('0'),half:salesMarginTo16('1 1/2'),garbage:salesMarginTo16('12abc'),
      kept:normalizeSalesPane({visionType:'frit',frit:{marginW16:0}},0).frit.marginW16,text:salesMarginFrom16(0)
    })), {zero:0,half:24,garbage:null,kept:0,text:'0'});
    eq('поля спецификации Frit на месте, Coverage % убран', await t.p.evaluate(() => {
      const html=salesFritFields(normalizeSalesPane({visionType:'frit'},0),0);
      return {coverage:html.includes('Coverage'),dot:html.includes('Dot diameter'),corner:html.includes('Margin measured from'),
        margins:html.split('Margin — ').length-1,marking:html.includes('Production marking')};
    }), {coverage:false,dot:true,corner:true,margins:2,marking:true});
    eq('300 строк сохраняют стабильные makeupId и integer-геометрию', await t.p.evaluate(() => {
      const o=newSalesOrderDraft(),mu=o.makeups[0].id;o.lines=[];for(let i=0;i<300;i++)o.lines.push(normalizeSalesOrderLine({makeupId:mu,qty:1,width:'48',height:'36',mark:'L'+i}));const n=normalizeSalesOrder(o);return {n:n.lines.length,refs:new Set(n.lines.map(x=>x.makeupId)).size,w:n.lines[299].width16,h:n.lines[299].height16};
    }), {n:300,refs:1,w:768,h:576});
    eq('import отклоняет строку с отсутствующим Makeup', await t.p.evaluate(() => {
      const o=newSalesOrderDraft();o.lines=[normalizeSalesOrderLine({makeupId:'MISSING',width:'10',height:'10'})];
      try{prepareImportedState({salesOrder:[o]});return false;}catch(e){return /Makeup/.test(e.message);}
    }), true);
    eq('старые ссылки раскладки удаляются при импорте, новые бары и цены каталога сохраняются', await t.p.evaluate(() => {
      const shape=newShapeDef('rectangle');shape.w='48';shape.h='36';shape.muntin=shapeNormalizeMuntin({enabled:true,verticalBars:2,horizontalBars:1});
      const o=newSalesOrderDraft();o.lines=[normalizeSalesOrderLine({makeupId:o.makeups[0].id,width:'48',height:'36',shapeRef:salesShapeRefFrom(shape)})];
      o.lines[0].muntinRef={id:'M-OLD',shapeId:'missing'};o.lines[0].muntinId='M-OLD';
      const src=JSON.parse(JSON.stringify(DB));src.refVersion=REFERENCE_VERSION;src.shapeDef=[shape];src.salesOrder=[o];src.muntinDef=[{id:'M-OLD',shapeId:'missing'}];src.glassProduct[0].salePriceAnnealed=987.65;
      const out=prepareImportedState(src),line=out.salesOrder[0].lines[0];
      return {oldTable:'muntinDef' in out,oldRef:'muntinRef' in line,oldId:'muntinId' in line,shape:line.shapeRef.id===shape.id,bars:out.shapeDef[0].muntin.verticalBars,price:out.glassProduct[0].salePriceAnnealed};
    }), {oldTable:false,oldRef:false,oldId:false,shape:true,bars:2,price:987.65});
    const legacyBoot = await t.p.evaluate(async () => {
      const src=JSON.parse(JSON.stringify(DB));src.refVersion=REFERENCE_VERSION;
      const o=newSalesOrderDraft();o.lines=[normalizeSalesOrderLine({makeupId:o.makeups[0].id,width:'48',height:'36',mark:'Keep me'})];
      o.lines[0].muntinRef={id:'M-OLD'};src.salesOrder=[o];src.muntinDef=[{id:'M-OLD',shapeId:'missing'}];
      src.glassProduct[0].salePriceAnnealed=987.65;await storageSeed(src);return o.id;
    });
    await t.p.reload();await t.p.evaluate(() => window.storageReady);
    eq('загрузка старой базы сохраняет заказ и удаляет старую раскладку из следующего экспорта', await t.p.evaluate(id => {
      touch();const out=testStoredState(),o=out.salesOrder.find(x=>x.id===id);
      return {oldTable:'muntinDef' in out,oldRef:'muntinRef' in o.lines[0],mark:o.lines[0].mark,price:out.glassProduct[0].salePriceAnnealed};
    },legacyBoot), {oldTable:false,oldRef:false,mark:'Keep me',price:987.65});
    await t.c.close();

    /* --- F5 своей базы той же сборки: строки не перебираются (X-02). Сверка
       с проходом целиком — на каждом таком F5 всех проверок (staleFast). --- */
    {
      const f = await page();
      const f5 = async () => { await f.p.reload(); await f.p.evaluate(() => window.storageReady); return f.p.evaluate(() => storageBootMs.same); };
      await f.p.evaluate(() => storageFlush().then(() => storageIdbMetaPut('counted', storageBuildId())));
      eq('F5 своей базы той же сборки — без прохода по строкам', await f5(), 1);
      await f.p.evaluate(() => storageIdbMetaPut('counted', 'old'));
      eq('цифры прежней сборки — проход целиком', await f5(), 0);
      await f.p.evaluate(() => storageIdbMetaPut('counted', storageBuildId()).then(() => storageIdbMetaPut('build', 'old')));
      eq('запись прежней сборки — проход целиком', await f5(), 0);
      await f.c.close();
    }

    /* --- ловушки Этапа 3C: молчаливая потеря работы и перевёрнутые размеры --- */
    t = await page();
    eq('пустой черновик закрывается без вопроса, черновик со строками — спрашивает', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();
      const emptyAsks=salesDraftHasWork();
      salesOrderAddLine();
      return {emptyAsks,withLineAsks:salesDraftHasWork()};
    }), {emptyAsks:false,withLineAsks:true});
    eq('строка без размеров не даёт сохранить заказ', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();
      DB.customer.push({id:'CUS-T',code:'C-1',legalName:'T',displayName:'T',status:'active',contacts:[],addresses:[]});touch();
      soDraft.customerId='CUS-T';soDraft.customerPo=soDraft.customerPo||'PO-T';
      salesOrderSave();
      const blocked=DB.salesOrder.length===0;
      soDraft.lines[0].width16=48*16;soDraft.lines[0].height16=36*16;salesOrderSave();
      return {blocked,savedAfterSize:DB.salesOrder.length===1};
    }), {blocked:true,savedAfterSize:true});
    eq('несовместимая закалка предупреждает, но разрешает явное сохранение', await t.p.evaluate(() => {
      DB.salesOrder=[];DB.customer=[{id:'CUS-WARN',code:'CW',legalName:'Warning test',displayName:'Warning test',status:'active',contacts:[],addresses:[]}];touch();
      tab='sales';render();salesOrderNew();soDraft.customerId='CUS-WARN';soDraft.customerPo=soDraft.customerPo||'PO-T';soDraft.lines[0].width16=160;soDraft.lines[0].height16=160;
      const banned=activeGlassProducts().find(glassBannedFromFurnace),required=activeGlassProducts().find(glassNeedsFurnace),m=soDraft.makeups[0];
      const pane=(g,heat,index)=>normalizeSalesPane({category:'vision',manufacturer:g.manufacturer,thicknessMm:g.thicknessMm,visionType:g.coatingFamily,glassProductId:g.id,heatTreatmentId:heat},index);
      m.unitType='double';m.panes=[pane(banned,'HT-FT',0),pane(required,'HT-AN',1)];
      const warnings=salesTemperCompatibilityWarnings(soDraft),prompts=[],oldConfirm=window.confirm,answers=[false,true];
      window.confirm=message=>{prompts.push(message);return answers.shift();};
      salesOrderSave();const afterCancel=DB.salesOrder.length;salesOrderSave();const afterConfirm=DB.salesOrder.length;window.confirm=oldConfirm;
      return {warningCount:warnings.length,afterCancel,afterConfirm,prompts:prompts.length,hasBanned:prompts[0].includes(banned.code),hasRequired:prompts[0].includes(required.code),offersOverride:prompts[0].includes('Save this order anyway?')};
    }), {warningCount:2,afterCancel:0,afterConfirm:1,prompts:2,hasBanned:true,hasRequired:true,offersOverride:true});
    eq('выбор стекла подставляет обязательную закалку, ручное решение сохраняется', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();
      const required=glassProductByCode('6SBN60VT')||activeGlassProducts().find(glassNeedsFurnace),banned=activeGlassProducts().find(glassBannedFromFurnace);
      const pane=salesCurrentMakeup().panes[0];
      salesPaneSetProduct(0,required.id);const requiredHeat=pane.heatTreatmentId;
      salesPaneSetHeat(0,'HT-AN');salesPaneSetProduct(0,required.id);const manual=pane.heatTreatmentId;
      salesPaneSetProduct(0,banned.id);const bannedHeat=pane.heatTreatmentId;
      salesPaneSetLamPlyProduct(0,'outer',required.id);const plyHeat=pane.laminated.outer.heatTreatmentId;
      const restored=normalizeSalesPane({category:'vision',manufacturer:required.manufacturer,thicknessMm:required.thicknessMm,visionType:required.coatingFamily,glassProductId:required.id,heatTreatmentId:'HT-AN'},0);
      return {catalog:required.code,required:requiredHeat,manual,banned:bannedHeat,ply:plyHeat,stored:restored.heatTreatmentId,warning:salesPaneTemperConflict(restored)};
    }), {catalog:'6SBN60VT',required:'HT-FT',manual:'HT-AN',banned:'HT-AN',ply:'HT-FT',stored:'HT-AN',warning:true});
    eq('смена толщины не снимает Heat Soak и ручной HS', await t.p.evaluate(() => {
      salesOrderNew();const pane=salesCurrentMakeup().panes[0];
      const g=activeGlassProducts().find(x=>glassNeedsFurnace(x)&&activeGlassProducts().some(y=>glassNeedsFurnace(y)&&y.coatingFamily===x.coatingFamily&&y.manufacturer===x.manufacturer&&y.thicknessMm!==x.thicknessMm));
      const other=activeGlassProducts().find(y=>glassNeedsFurnace(y)&&y.coatingFamily===g.coatingFamily&&y.manufacturer===g.manufacturer&&y.thicknessMm!==g.thicknessMm);
      salesPaneSetVisionType(0,g.coatingFamily);salesPaneSetProduct(0,g.id);salesSetHeatChoice(pane,'HT-FT-HST');
      salesPaneSetThickness(0,other.thicknessMm);const soak=[pane.heatTreatmentId,pane.heatSoak,glassNeedsFurnace(glassProductById(pane.glassProductId))];
      salesSetHeatChoice(pane,'HT-HS');salesPaneSetProduct(0,g.id);const hs=pane.heatTreatmentId;
      salesDraftDrop(true);return {soak,hs};
    }), {soak:['HT-FT',true,true],hs:'HT-HS'});
    /* Габарит станции — решения владельца 13 сентября 2026: сравнивается рез с
       припусками, стекло на станке можно повернуть, реакция — предупреждение
       при сохранении, а не запрет (габариты пока засеяны 144 × 100″). */
    eq('деталь крупнее станции маршрута подсвечена и предупреждает при сохранении', await t.p.evaluate(() => {
      DB.salesOrder=[];DB.customer=[{id:'CUS-SIZE',code:'CS',legalName:'Size test',displayName:'Size test',status:'active',contacts:[],addresses:[]}];touch();
      tab='sales';render();salesOrderNew();soDraft.customerId='CUS-SIZE';soDraft.customerPo=soDraft.customerPo||'PO-T';soDraft.lines=[];
      salesExcelPasteText('1\t150\t80\tBIG',0);salesExcelApply();render();
      const line=soDraft.lines[0],status=salesLineServiceStatus(line);
      soEdgeworkLineId=line.id;const modal=salesLineEdgeworkModal();soEdgeworkLineId=null;
      const badge=document.querySelector('.sales-lines-table .ss-badge');
      const prompts=[],oldConfirm=window.confirm,answers=[false,true];
      window.confirm=message=>{prompts.push(message);return answers.shift();};
      salesOrderSave();const afterCancel=DB.salesOrder.length;salesOrderSave();const afterConfirm=DB.salesOrder.length;window.confirm=oldConfirm;
      const text=prompts[0]||'';
      return {status:[status.key,status.label],attention:salesLineNeedsServiceAttention(line),badgeIssue:!!badge&&badge.classList.contains('issue'),
        modal:modal.indexOf('Does not fit a station of its route')>=0,afterCancel,afterConfirm,prompts:prompts.length,
        text:text.indexOf('Line 1 (BIG) · Lite 1, Lite 2: cut 150″ × 80″ does not fit CUT, ARRIS, IGU — 144″ × 100″ (size not verified in the shop)')>=0,
        override:text.indexOf('Save this order anyway?')>=0};
    }), {status:['size','Too large · CUT, ARRIS, IGU'],attention:true,badgeIssue:true,modal:true,afterCancel:0,afterConfirm:1,prompts:2,text:true,override:true});
    eq('габарит: стекло поворачивается, считается рез с припуском, замер снимает оговорку', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\t90\t140\tTALL\n1\t140\t90\tWIDE\n1\t144\t100\tEXACT',0);salesExcelApply();
      const by=mark=>soDraft.lines.find(l=>l.mark===mark),count=mark=>salesStationSizeProblems(by(mark),soDraft).length;
      const fits={tall:count('TALL'),wide:count('WIDE'),exactArris:count('EXACT')};
      const shape=salesLineGeometryShape(by('EXACT'));['A','B','C','D'].forEach(id=>{shape.edgeOps[id]=[shapeNormalizeOp({type:'Flat Polish'})];});
      const cut=DB.station.find(s=>s.code==='CUT');cut.sizeMeasured=true;
      const text=salesStationSizeWarnings(soDraft);cut.sizeMeasured=false;
      return {fits,text};
    }), {fits:{tall:0,wide:0,exactArris:0},text:[
      'Line 3 (EXACT) · Lite 1, Lite 2: cut 144 1/8″ × 100 1/8″ does not fit CUT — 144″ × 100″',
      'Line 3 (EXACT) · Lite 1, Lite 2: cut 144 1/8″ × 100 1/8″ does not fit POLISH, IGU — 144″ × 100″ (size not verified in the shop)']});
    /* Работа ужесточает станцию: EDGE берёт 144 × 100, а фацет на ней — только
       свой станок. Лимит не переносит работу на другую станцию, он предупреждает. */
    eq('ограничение работы жёстче станции: фацет 70 × 100 не пропускает 80 × 90', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\t80\t90\tBEV',0);salesExcelApply();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);m.unitType='single';m.panes=[m.panes[0]];m.cavities=[];
      const before=salesStationSizeProblems(line,soDraft).length;
      const shape=salesLineGeometryShape(line);['A','B','C','D'].forEach(id=>{shape.edgeOps[id]=[shapeNormalizeOp({type:'Beveling',width:'1/2'})];});
      const bevel=DB.serviceRate.find(r=>r.id==='bevel');bevel.maxW=70;bevel.maxL=100;
      const problems=salesStationSizeProblems(line,soDraft);bevel.maxW=null;bevel.maxL=null;
      return {before,stations:problems.map(p=>p.station),text:salesStationSizeTexts(problems)};
    }), {before:0,stations:['BEVEL'],text:['Lite 1: cut 80 1/8″ × 90 1/8″ does not fit BEVEL — Beveling 70″ × 100″']});
    /* Excel paste. Ввод — таблица с колонками Qty | Width | Height | Mark:
       проверяем и разбор буфера, и то, что на экране именно колонки, а не одна
       строка текста (на ней владелец и споткнулся: набранное через пробелы
       слипалось в одну ячейку). */
    eq('Excel-вставка кладёт ширину в ширину, а не в высоту', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('2\\t30\\t80\\tA1',0);salesExcelApply();
      const l=soDraft.lines[soDraft.lines.length-1];
      return {qty:l.qty,w:l.width16,h:l.height16,mark:l.mark};
    })()`), {qty:2,w:30*16,h:80*16,mark:'A1'});
    eq('подсказка Excel повторяет колонки самой сетки', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();salesExcelOpen();
      const hint=document.getElementById('salesExcelCols').textContent;
      const head=Array.from(document.querySelectorAll('#salesExcelGrid thead th'))
        .map(th=>th.textContent.trim()).filter(t=>t!=='#'&&t!=='Result').join(' | ');
      return {hint,head};
    }), {hint:'Qty | Width | Height | Mark',head:'Qty | Width | Height | Mark'});
    /* Вводом должна быть сетка: заголовки колонок и по ячейке на значение. */
    eq('вставка вводится таблицей, а не текстовым полем', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();salesExcelOpen();
      const modal=document.getElementById('salesExcelModal');
      const head=Array.from(modal.querySelectorAll('#salesExcelGrid thead th')).map(th=>th.textContent.trim());
      return {textarea:modal.querySelectorAll('textarea').length,head,
        cells:modal.querySelectorAll('#salesExcelGrid tbody input[data-c="qty"]').length>0};
    }), {textarea:0,head:['#','Qty','Width','Height','Mark','Result'],cells:true});
    /* Пробелы — такой же разделитель, как таб; дробь остаётся при своём числе. */
    eq('строка через пробелы раскладывается по колонкам', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('12 22 33 A1',0);
      const r=soExcelRows[0];
      return [r.qty,r.width,r.height,r.mark];
    }), ['12','22','33','A1']);
    eq('дробь не разваливается на два размера', await t.p.evaluate(() => {
      return salesExcelTokens('1 34 13/16 15 5/16 A1');
    }), ['1','34 13/16','15 5/16','A1']);
    /* Реальная вставка идёт через событие paste на ячейке — проверяем провод. */
    eq('paste в ячейку заполняет строки сетки', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];salesExcelOpen();
      const inp=document.querySelector('#salesExcelGrid input[data-r="0"][data-c="qty"]');
      const dt=new DataTransfer();dt.setData('text/plain','2\\t30\\t80\\tA1\\n1\\t24\\t42 1/2\\tB2');
      inp.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
      const c=salesExcelCounts();
      return {ready:c.ready,bad:c.bad,second:[soExcelRows[1].width,soExcelRows[1].height]};
    })()`), {ready:2,bad:0,second:['24','42 1/2']});
    /* Несколько значений, набранных в одну ячейку, тоже раскладываются. */
    eq('значения из одной ячейки уходят по колонкам вправо', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();soDraft.lines=[];salesExcelOpen();
      const q=document.querySelector('#salesExcelGrid input[data-r="0"][data-c="qty"]');
      q.value='12 22 33 A1';
      q.dispatchEvent(new Event('input',{bubbles:true}));
      q.dispatchEvent(new Event('change',{bubbles:true}));
      return ['qty','width','height','mark'].map(c=>document.querySelector('#salesExcelGrid input[data-r="0"][data-c="'+c+'"]').value);
    }), ['12','22','33','A1']);
    eq('строка шапки и лишняя колонка в заказ не уезжают', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('Qty\\tWidth\\tHeight\\tMark\\tNotes\\n2\\t30\\t80\\tA1\\trush',0);
      salesExcelApply();
      const l=soDraft.lines[0];
      return {lines:soDraft.lines.length,qty:l.qty,w:l.width16,mark:l.mark};
    })()`), {lines:1,qty:2,w:30*16,mark:'A1'});
    eq('колонки MU и Set распознаются сами', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();salesAddMakeup();soDraft.lines=[];
      soDraft.serviceSets=[salesNormalizeServiceSet({code:'S2',mode:'perimeter',perimeter:[{type:'Flat Polish'}]},1)];
      salesExcelPasteText('B\\tS2\\t2\\t30\\t80\\tA1',0);
      const shown={mu:soExcelShowMu,set:soExcelShowSet};
      salesExcelApply();
      const l=soDraft.lines[0];
      /* Набор из буфера — рецепт: операции легли в форму строки, а на самой
         строке ссылки не осталось. */
      const shape=salesShapeByRef(l.shapeRef);
      return {shown,mu:l.makeupId===soDraft.makeups[1].id,onLine:l.serviceSetId,edges:Object.keys(shape.edgeOps||{}).sort()};
    })()`), {shown:{mu:true,set:true},mu:true,onLine:'',edges:['A','B','C','D']});
    /* Раньше ошибочные строки исчезали в счётчике «Skipped: N» — исправить их
       было нечего. Теперь они остаются в сетке, а исправные уходят в заказ. */
    eq('строки с ошибкой остаются в сетке, исправные добавляются', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];salesExcelOpen();
      salesExcelPasteText('2\\t30\\t80\\tA1\\n1\\tabc\\t80\\tA2',0);
      salesExcelApply();
      const first={added:soDraft.lines.length,left:soExcelRows.filter(r=>!salesExcelRowIsBlank(r)).map(r=>r.width),open:soExcelOpen};
      /* Строку поправили — второй Add забирает её и не дублирует первую. */
      soExcelRows[0].width='20';salesExcelApply();
      return {first,total:soDraft.lines.length,closed:!soExcelOpen};
    })()`), {first:{added:1,left:['abc'],open:true},total:2,closed:true});
    eq('роль колонки переставляется и не занимает две колонки', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('7\\t2\\t30\\t80\\tA1',0);
      salesExcelSetRole(0,'skip');salesExcelSetRole(1,'qty');salesExcelSetRole(2,'width');salesExcelSetRole(3,'height');salesExcelSetRole(4,'mark');
      salesExcelApply();
      const l=soDraft.lines[0];
      return {qty:l.qty,w:l.width16,h:l.height16,mark:l.mark};
    })()`), {qty:2,w:30*16,h:80*16,mark:'A1'});
    /* Шапка, назвавшая только размеры, обязана остаться в силе: раньше она
       отбрасывалась целиком и разметка по содержимому уезжала на колонку
       влево — Width попадал в Qty, а Height в Width. */
    eq('шапка без Qty не сдвигает размеры', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('Width\\tHeight\\tMark\\n30\\t80\\tA1',0);
      const r=soExcelRows[0];salesExcelApply();
      const l=soDraft.lines[0];
      return {cells:[r.qty,r.width,r.height,r.mark],qty:l.qty,w:l.width16,h:l.height16};
    })()`), {cells:['','30','80','A1'],qty:1,w:30*16,h:80*16});
    /* После Add блок вставки забывается: иначе «Change columns» вернул бы уже
       добавленные строки обратно в сетку и повторный Add их удвоил. */
    eq('после Add блок вставки не хранится', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('2\\t30\\t80\\tA1\\n1\\t24\\t60\\tB2\\n5\\tabc\\t80\\tC3',0);
      salesExcelApply();
      return {lines:soDraft.lines.length,block:soExcelBlock};
    })()`), {lines:2,block:null});
    /* Кавычка — обёртка поля только в начале ячейки: в размерах '"' это дюймы. */
    eq('кавычки CSV не режут значение и не склеивают ячейки', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('2,30,80,"A1, left"',0);
      const csv=soExcelRows[0].mark;
      salesExcelClearGrid();
      salesExcelPasteText('1\\t30"\\t80\\tA1',0);
      const r=soExcelRows[0];
      return {csv,inches:[r.width,r.height,r.mark]};
    })()`), {csv:'A1, left',inches:['30"','80','A1']});
    /* Safety Border доезжает до строки заказа. Раньше он считался только
       внутри Shape: в Order Effective и в машинный payload заказа не попадал
       вовсе, поэтому раскрой не знал про отступ, за который платит клиент. */
    eq('бордер доезжает до Order Effective и в payload заказа', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t30\\t50\\tA1',0);salesExcelApply();
      const line=soDraft.lines[0];
      /* Обработка живёт на форме строки: полировка по периметру задаётся ей. */
      const ownRect=salesShapeByRef(line.shapeRef);
      ['A','B','C','D'].forEach(id=>ownRect.edgeOps[id]=[shapeNormalizeOp({type:'Flat Polish'})]);
      const rect=salesEffectiveCuttingPlan(line,null,soDraft);
      const def=normalizeShapeDef({id:'SHP-BORDER',name:'Raked',type:'raked',w:'30',h:'50',h2:'40',thickness:'6',edgeOps:{A:[{type:'Flat Polish'}],B:[{type:'Flat Polish'}],C:[{type:'Flat Polish'}],D:[{type:'Flat Polish'}]}});
      DB.shapeDef.push(def);line.shapeRef={id:'SHP-BORDER',revision:def.revision||0};
      const plan=salesEffectiveCuttingPlan(line,null,soDraft),pay=salesEffectiveMachinePayload(line);
      return {
        rect:{applies:rect.safetyBorder.applies,sameAsCut:rect.footprint.width===rect.cutW&&rect.footprint.height===rect.cutH},
        raked:{applies:plan.safetyBorder.applies,value:plan.safetyBorder.value,pad:plan.footprint.pad},
        payload:{value:pay.safetyBorder.value,sides:pay.billableFootprint.sides,outerSame:pay.outer.points.length===plan.cuttingPoints.length}
      };
    })()`), {rect:{applies:false,sameAsCut:true},raked:{applies:true,value:1,pad:{left:0,right:0,top:1,bottom:0}},payload:{value:1,sides:['top'],outerSame:true}});
    /* Rough Arris, Flat Polish и CNC Shape Polish взаимоисключающие: выбор
       новой обработки ПОДМЕНЯЕТ прежнюю. Раньше кнопка дописывала операцию, и
       CNC поверх уже стоявшей полировки давал ошибку и блокировал рез. */
    eq('базовые обработки кромки подменяют друг друга, а не спорят', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t30\\t50\\tA1',0);salesExcelApply();
      salesOrderConfigureShape(0);
      toggleShapeEdgeOp(0,1,true);const flat=(sDraft.edgeOps.A||[]).map(o=>o.type);
      toggleShapeEdgeOp(0,2,true);const cnc=(sDraft.edgeOps.A||[]).map(o=>o.type);
      const afterCnc=ShapeModule.compute(sDraft);
      toggleShapeEdgeOp(0,3,true);const withMiter=(sDraft.edgeOps.A||[]).map(o=>o.type);
      return {flat,cnc,valid:afterCnc.valid,errors:(afterCnc.errors||[]).length,withMiter};
    })()`), {flat:['Flat Polish'],cnc:['CNC Shape Polish'],valid:true,errors:0,withMiter:['CNC Shape Polish','Mitering']});
    /* Всё, что задано внутри формы, — база номер один. Массовое изменение идёт
       модификацией и не имеет права встать выше: оно заполняет только кромки,
       где на форме ничего нет. */
    eq('массовое изменение не перекрывает обработку формы', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t30\\t50\\tA1',0);salesExcelApply();
      const line=soDraft.lines[0],shape=salesShapeByRef(line.shapeRef);
      shape.edgeOps.A=[shapeNormalizeOp({type:'CNC Shape Polish'})];
      const set=salesNormalizeServiceSet({code:'S1',mode:'perimeter',perimeter:[{type:'Flat Polish'}]},0);
      soDraft.serviceSets=[set];
      salesApplySetOpsToShape(line,set);
      const after=salesShapeByRef(line.shapeRef).edgeOps;
      return {A:after.A.map(o=>o.type),B:(after.B||[]).map(o=>o.type)};
    })()`), {A:['CNC Shape Polish'],B:['Flat Polish']});
    /* Кромка считается ПО ЛАЙТАМ — правила цеха, владелец 31 августа 2026:
       стеклопакет получает арис на всех лайтах (кромка спрятана внутри),
       одиночное стекло — по толщине, ламинат — одна кромка на всю склейку.
       Комбинация 10 + 6 раньше упиралась в «Exact Makeup thickness is
       unresolved» и не считалась вовсе. */
    eq('пакет 10 + 6: арис на обоих лайтах, рез не блокируется, ставки свои', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t20\\t44\\tX',0);salesExcelApply();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
      const g=mm=>(DB.glassProduct||[]).find(x=>+x.thicknessMm===mm);
      m.unitType='double';
      m.panes[0].category='vision';m.panes[0].glassProductId=g(10).id;m.panes[0].thicknessMm=10;
      m.panes[1].category='vision';m.panes[1].glassProductId=g(6).id;m.panes[1].thicknessMm=6;
      const snap=salesEffectiveProductionSnapshot(line,null,soDraft),plan=salesEffectiveCuttingPlan(line,null,soDraft);
      return {
        lites:(snap.lites||[]).map(l=>[l.label,l.thicknessMm,l.baseEdgework].join(' ')),
        cutting:plan.valid,
        rows:salesLineChargeRows(line).map(r=>[r.label,r.basis,r.catalogRate].join(' ')),
        total:salesLinePricingSummary(line).total
      };
    })()`), {lites:['Lite 1 10 arris','Lite 2 6 arris'],cutting:true,
      rows:['Rough Arris · 10 mm 128 0.02','Rough Arris · 6 mm 128 0.01'],total:3.84});
    eq('одиночное стекло: до 8 мм арис, от 10 мм полировка', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t20\\t44\\tX',0);salesExcelApply();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
      const g=mm=>(DB.glassProduct||[]).find(x=>+x.thicknessMm===mm);
      m.unitType='single';m.panes=[m.panes[0]];
      m.panes[0].category='vision';m.panes[0].glassProductId=g(6).id;m.panes[0].thicknessMm=6;
      const thin=salesLineLites(line)[0].baseEdgework;
      m.panes[0].glassProductId=g(12).id;m.panes[0].thicknessMm=12;
      const thick=salesLineLites(line)[0].baseEdgework;
      const plan=salesEffectiveCuttingPlan(line,null,soDraft);
      return {thin,thick,lites:plan.lites.length,cut:[plan.cutW,plan.cutH]};
    })()`), {thin:'arris',thick:'polish',lites:1,cut:[20.375,44.375]});
    /* «Все лайты» означает ВСЕ: правка на этой вкладке снимает собственную
       обработку лайтов по этой кромке. Иначе выбор молча не срабатывал —
       обработка лайта сильнее общей. */
    eq('правка на вкладке «Все лайты» перебивает обработку лайтов', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t20\\t44\\tALL',0);salesExcelApply();
      salesOrderConfigureShape(0);
      setShapeEdgeLite(1);toggleShapeEdgeOp(0,1,true);          /* Lite 2: полировка на A */
      const onlyLite={lite:Object.keys(sDraft.lites['1'].edgeOps),shared:Object.keys(sDraft.edgeOps)};
      setShapeEdgeLite(null);toggleShapeEdgeOp(0,2,true);        /* все лайты: CNC на A */
      saveShape();tab='sales';render();
      const plan=salesEffectiveCuttingPlan(soDraft.lines[0],null,soDraft);
      return {onlyLite,liteLeft:Object.keys((salesShapeByRef(soDraft.lines[0].shapeRef).lites['1']||{}).edgeOps||{}),
        effect:plan.lites.map(l=>l.groups[0].ops.map(o=>o.type).join('+'))};
    })()`), {onlyLite:{lite:['A'],shared:[]},liteLeft:[],effect:['CNC Shape Polish','CNC Shape Polish']});
    /* Пакет из разных стёкол больше не проваливает редактор формы. Правило
       «одна толщина на строку» писалось до расчёта по лайтам: теперь у формы
       лайта берётся толщина ЕГО стекла, а у общей — самое толстое из тех, что
       на ней живут. Закрываемся только когда толщины нет вообще. */
    eq('пакет 6 + 12 не ломает редактор формы', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t30\\t60\\tMIX',0);salesExcelApply();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
      const g=mm=>(DB.glassProduct||[]).find(x=>+x.thicknessMm===mm);
      m.unitType='double';
      m.panes[0].category='vision';m.panes[0].glassProductId=g(6).id;m.panes[0].thicknessMm=6;
      m.panes[1].category='vision';m.panes[1].glassProductId=g(12).id;m.panes[1].thicknessMm=12;
      salesOrderConfigureShape(0);
      const shared={thickness:sDraft.thickness,valid:ShapeModule.compute(sDraft).valid};
      salesBridgeCancel('shape');
      salesOpenLiteShape(line.id,0);const lite1={thickness:sDraft.thickness,valid:ShapeModule.compute(sDraft).valid};saveShape();
      salesOpenLiteShape(line.id,1);const lite2={thickness:sDraft.thickness,valid:ShapeModule.compute(sDraft).valid};saveShape();
      tab='sales';render();
      salesOrderConfigureShape(0);
      const orphan=!!document.querySelector('.shape-lite-note.own');
      return {shared,lite1,lite2,orphanWarning:(sLiteSplitOpen=true,render(),!!document.querySelector('.shape-lite-cards .shape-lite-note.own'))};
    })()`), {shared:{thickness:'12',valid:true},lite1:{thickness:'6',valid:true},lite2:{thickness:'12',valid:true},orphanWarning:true});
    /* Кнопка AR · ALL AROUND — решение по всей форме, значит и по всем лайтам.
       Раньше она отрабатывала молча: форма получала полировку, а лайт со своей
       старой обработкой продолжал уходить в производство и в счёт арисом, при
       этом карточка кромки показывала полировку. */
    eq('AR · ALL AROUND снимает обработку лайтов, и карточка не врёт', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t48\\t36\\tAR',0);salesExcelApply();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
      m.unitType='single';m.panes=[m.panes[0]];
      m.panes[0].category='vision';m.panes[0].glassProductId='';m.panes[0].thicknessMm=6;
      salesOrderConfigureShape(0);
      setShapeEdgeLite(0);[0,1,2,3].forEach(gi=>toggleShapeEdgeOp(gi,0,true));   /* лайту арис */
      const liteBefore=Object.keys((sDraft.lites['0']||{}).edgeOps||{}).length;
      setShapeEdgeLite(null);
      shapeProdApplyConfiguredAR('Flat Polish');                                  /* полировка на всю форму */
      const liteAfter=Object.keys((sDraft.lites&&sDraft.lites['0']||{}).edgeOps||{}).length;
      saveShape();tab='sales';render();
      const snap=salesEffectiveProductionSnapshot(line,null,soDraft),plan=salesEffectiveCuttingPlan(line,null,soDraft);
      return {liteBefore,liteAfter,
        card:snap.groups.map(g=>(g.effectiveOps||g.ops).map(o=>o.type).join('+')),
        cut:[plan.cutW,plan.cutH],
        charge:salesLineChargeRows(line).map(r=>[r.label,r.basis].join(' '))};
    })()`), {liteBefore:4,liteAfter:0,
      card:['Flat Polish','Flat Polish','Flat Polish','Flat Polish'],
      cut:[48.125,36.125],charge:['Flat Polish 168']});
    /* Разделение лайтов вынесено в отдельную видимую секцию редактора формы:
       стёкла юнита почти всегда повторяют одну фигуру, поэтому отличия — это
       исключение, и место ему на виду, а не внутри обработки кромок.
       Зеркало нужно, когда стекло приходит перевёрнутым (например Low-E на #2),
       и работает для любого лайта, а не только для покрытий. */
    eq('лайт зеркалится и это видно в секции лайтов, а не в кромках', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t30\\t50\\tMIR',0);salesExcelApply();
      salesOrderConfigureShape(0);
      setShapeType('triangle');sDraft.params.topOffset='6';
      sLiteSplitOpen=true;render();
      const section=!!document.querySelector('.shape-lite-cards');
      const insideEdgework=!!document.querySelector('.shape-edgework-matrix .shape-lite-insets');
      const thumbsBefore=Array.from(document.querySelectorAll('.shape-lite-card svg.shape-mini path')).map(p=>p.getAttribute('d'));
      setShapeLiteMirror(1,true);sLiteSplitOpen=true;render();
      /* Зеркало не видно на общем чертеже формы — оно про отдельное стекло,
         поэтому у каждого лайта своя миниатюра контура. */
      const thumbsAfter=Array.from(document.querySelectorAll('.shape-lite-card svg.shape-mini path')).map(p=>p.getAttribute('d'));
      saveShape();tab='sales';render();
      const plan=salesEffectiveCuttingPlan(soDraft.lines[0],null,soDraft);
      return {section,insideEdgework,
        thumbs:thumbsAfter.length,thumbChanged:thumbsBefore[1]!==thumbsAfter[1],lite1Same:thumbsBefore[0]===thumbsAfter[0],
        mirrored:plan.lites.map(l=>!!l.mirrored),
        apex:plan.lites.map(l=>l.finishedPoints[1][0]),
        sizes:plan.lites.map(l=>[l.finishedW,l.finishedH].join('x'))};
    })()`), {section:true,insideEdgework:false,thumbs:2,thumbChanged:true,lite1Same:true,
      mirrored:[false,true],apex:[6,24],sizes:['30x50','30x50']});
    /* Фигура 10 + 6, где 6 мм просто другой контур: отступом это не описывается,
       поэтому лайт получает СВОЮ форму — копию общей на момент отделения. */
    eq('лайт получает собственную форму, а размеры строки остаются от общей', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t30\\t50\\tOWN',0);salesExcelApply();
      const line=soDraft.lines[0];
      salesOpenLiteShape(line.id,1);
      const bridge={lite:salesBridge.liteIndex,name:sDraft.name};
      sDraft.w='28';sDraft.h='46';saveShape();
      tab='sales';render();
      const plan=salesEffectiveCuttingPlan(line,null,soDraft),pay=salesEffectiveMachinePayload(line);
      return {bridge,
        lites:plan.lites.map(l=>[l.label,l.ownShape?'own':'shared',l.finishedW,l.finishedH].join(' ')),
        lineDims:[line.width16,line.height16],
        payload:pay.lites.map(l=>[l.width,l.height].join('x')),
        liteShapeInLibrary:DB.shapeDef.filter(s=>!salesShapeIsLineOwned(s)).some(s=>s.name.indexOf('Lite 2')>=0)};
    })()`), {bridge:{lite:1,name:'SO · OWN · Lite 2'},
      lites:['Lite 1 shared 30 50','Lite 2 own 28 46'],lineDims:[480,800],
      payload:['30x50','28x46'],liteShapeInLibrary:false});
    /* Ступенчатый пакет: у первого стекла контур формы, второе меньше на отступ,
       и у каждого своя кромка. Всё это задаётся ВНУТРИ формы — вкладками по
       лайтам, а не в карточке стекла. */
    eq('лайт получает свой отступ и свою кромку внутри формы', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t20\\t44\\tSTEP',0);salesExcelApply();
      salesOrderConfigureShape(0);
      [0,1,2,3].forEach(gi=>toggleShapeEdgeOp(gi,0,true));      /* арис на все кромки формы */
      setShapeEdgeLite(1);                                       /* вкладка Lite 2 */
      [0,1,2,3].forEach(gi=>setShapeLiteInsetFor(1,gi,'1/2'));
      toggleShapeEdgeOp(0,1,true);                               /* полировка на кромке A только у Lite 2 */
      const shared=Object.keys(sDraft.edgeOps).sort().join(',');
      const spec=sDraft.lites['1'];
      saveShape();tab='sales';render();
      const line=soDraft.lines[0],plan=salesEffectiveCuttingPlan(line,null,soDraft);
      return {
        shared,liteInsets:Object.keys(spec.inset).sort().join(','),liteOps:Object.keys(spec.edgeOps).join(','),
        finished:plan.lites.map(l=>[l.finishedW,l.finishedH].join('x')),
        cuts:plan.lites.map(l=>[l.cutW,l.cutH].join('x')),
        uniform:plan.uniformCut,
        charges:salesLineChargeRows(line).map(r=>[r.label,r.basis].join(' '))
      };
    })()`), {shared:'A,B,C,D',liteInsets:'A,B,C,D',liteOps:'A',
      finished:['20x44','19x43'],cuts:['20x44','19.0625x43'],uniform:false,
      charges:['Step Unit 1','Rough Arris 209','Flat Polish 43']});
    /* Ламинат — один кусок: плёнка не делит кромку на два стекла. База у него
       арис и в одиночке тоже: полировать склейку можно двумя способами с разной
       ценой, поэтому правило по толщине за продажника не решает. */
    eq('ламинат считается одной кромкой и базово получает арис', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t20\\t44\\tX',0);salesExcelApply();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
      const g=mm=>(DB.glassProduct||[]).find(x=>+x.thicknessMm===mm);
      const pane=salesDefaultPane(0);pane.category='laminated';
      pane.laminated.outer.glassProductId=g(6).id;pane.laminated.outer.thicknessMm=6;
      pane.laminated.inner.glassProductId=g(6).id;pane.laminated.inner.thicknessMm=6;
      m.unitType='single';m.panes=[normalizeSalesPane(pane,0)];
      const alone=salesLineLites(line);
      m.unitType='double';m.panes=[m.panes[0],normalizeSalesPane({category:'vision',glassProductId:g(6).id,thicknessMm:6},1)];
      const inUnit=salesLineLites(line);
      return {
        alone:{count:alone.length,kind:alone[0].baseEdgework,laminated:alone[0].laminated},
        inUnit:inUnit.map(l=>l.baseEdgework)
      };
    })()`), {alone:{count:1,kind:'arris',laminated:true},inUnit:['arris','arris']});

    /* ---- Полировка ламината -------------------------------------------
       Правило владельца: каждое стекло при резке — отдельная панель. Под
       инструментом лежит ПЛИТА, а не кусок суммарной толщины, поэтому и
       припуск, и банд прайса берутся по ней. Раньше 6+6 считался как 13.52 мм:
       рез на четверть дюйма крупнее, а 3+3, 10+10 и 12+12 не резались вовсе. */
    const LAM_SETUP=`
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\t20\t44\tX',0);salesExcelApply();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
      const g=mm=>(DB.glassProduct||[]).find(x=>+x.thicknessMm===mm);
      const lam=(a,b,c)=>{const p=salesDefaultPane(0);p.category='laminated';
        p.laminated.outer.glassProductId=g(a).id;p.laminated.outer.thicknessMm=a;
        p.laminated.inner.glassProductId=g(b).id;p.laminated.inner.thicknessMm=b;
        if(c)p.laminated.m1=Object.assign({},p.laminated.inner,{glassProductId:g(c).id,thicknessMm:c});
        m.unitType='single';m.panes=[normalizeSalesPane(p,0)];};
      const solo=mm=>{m.unitType='single';m.panes=[normalizeSalesPane({category:'vision',glassProductId:g(mm).id,thicknessMm:mm},0)];};
      const ops=t=>{const s=salesLineGeometryShape(line);['A','B','C','D'].forEach(id=>{s.edgeOps[id]=[shapeNormalizeOp({type:t})];});};
      const cut=()=>{const p=salesEffectiveCuttingPlan(line,salesLineGeometryShape(line),soDraft);return p.valid?[p.cutW,p.cutH]:['blocked'];};
      const edge=()=>salesLineChargeRows(line).filter(r=>String(r.key).indexOf('EDGE:')===0).map(r=>[r.key,r.basis,r.catalogRate]);`;

    eq('ламинат режется по толщине плиты, а не по сумме склейки', await t.p.evaluate(`(()=>{${LAM_SETUP}
      const out={};
      lam(6,6);ops('Flat Polish');out.p66=cut();
      lam(6,6);ops('Lami Polish');out.lami66=cut();
      lam(3,3);ops('Flat Polish');out.p33=cut();
      lam(10,10);ops('Lami Polish');out.lami1010=cut();
      lam(12,12);ops('Flat Polish');out.p1212=cut();
      lam(6,10);ops('Flat Polish');out.p610=cut();
      return out;
    })()`), {p66:[20.125,44.125],lami66:[20.125,44.125],p33:[20.125,44.125],
             lami1010:[20.25,44.25],p1212:[20.25,44.25],p610:[20.25,44.25]});

    /* Монолит обязан остаться прежним до знака: таблица переехала в данные, и
       эта проверка — канарейка заводского сида. */
    eq('одиночное стекло режется как раньше', await t.p.evaluate(`(()=>{${LAM_SETUP}
      const out={};
      solo(6);ops('Flat Polish');out.m6=cut();
      solo(12);ops('Flat Polish');out.m12=cut();
      solo(16);ops('Flat Polish');out.m16=cut();
      solo(10);ops('CNC Shape Polish');out.cnc=cut();
      solo(6);ops('Rough Arris');out.arris=cut();
      return out;
    })()`), {m6:[20.125,44.125],m12:[20.375,44.375],m16:[21,45],cnc:[20.5,44.5],arris:[20,44]});

    /* Цена владельца: 6+6 обычной полировкой — 0.07 по каждой плите, то есть
       два прохода по периметру. Lami Polish — 0.28 за каждую панель (руководство,
       владелец 04.12.2026: «для тройного 0.28 × 3 = 84 цента за инч»). */
    eq('обычная полировка ламината считается по плитам, лами — за каждую панель склейки', await t.p.evaluate(`(()=>{${LAM_SETUP}
      const out={};
      lam(6,6);ops('Flat Polish');out.plain=edge();
      lam(6,6);ops('Lami Polish');out.lami=edge();
      lam(6,6);ops('CNC Lami Polish');out.cncLami=edge();
      lam(6,10);ops('Flat Polish');out.mixed=edge();
      lam(10,10);ops('Lami Polish');out.thick=edge();
      lam(6,6,6);ops('Lami Polish');out.triple=edge();
      solo(6);ops('Flat Polish');out.solo=edge();
      return out;
    })()`), {plain:[['EDGE:flatPolish:6',256,0.07]],
             lami:[['EDGE:lamiPolish:flatx2',128,0.56]],
             cncLami:[['EDGE:cncLamiPolish:flatx2',128,0.56]],
             mixed:[['EDGE:flatPolish:6',128,0.07],['EDGE:flatPolish:8-10',128,0.1]],
             thick:[['EDGE:lamiPolish:flatx2',128,0.56]],
             triple:[['EDGE:lamiPolish:flatx3',128,0.84]],
             solo:[['EDGE:flatPolish:6',128,0.07]]});

    /* Аудит 04.12.2026: проверка выше — только прямоугольник. У фигуры кромка округлялась без допуска 1/256″, и точка
       на 0.0001″ выше (угол 2D sketch до сотых) давала Flat Polish 145 при периметре к продаже 144. Правило владельца —
       одно на всю продажу: хвост меньше 1/256″ — не дюйм. */
    eq('кромка фигуры с шумом четвёртого знака — те же дюймы, что периметр к продаже: 144, а не 145', await t.p.evaluate(`(()=>{${LAM_SETUP}
      const out={};
      const fig=(t,w)=>{const s=salesLineGeometryShape(line);s.type='custom';s.polygon=[[0,0],[w,0],[w,30],[0,30.0001]].map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));s.edgeOps={};
        ShapeModule.compute(s).edges.forEach(e=>{s.edgeOps[e.id]=[shapeNormalizeOp({type:t})];});};
      solo(6);fig('Flat Polish',42);out.flat=edge();out.perimeter=salesLineAreasLive(line,soDraft).perimeterIn;
      lam(6,6);fig('Flat Polish',42);out.plies=edge();
      lam(6,6);fig('Lami Polish',42);out.lami=edge();
      solo(6);fig('Flat Polish',42.03125);out.tail=edge();
      return out;
    })()`), {flat:[['EDGE:flatPolish:6',144,0.07]],perimeter:144,plies:[['EDGE:flatPolish:6',288,0.07]],
             lami:[['EDGE:lamiPolish:flatx2',144,0.56]],tail:[['EDGE:flatPolish:6',145,0.07]]});

    /* Владелец, 04.12.2026: «каждое стекло ломается отдельно» — бордер ламината по плите, и в счёте, и в форме. */
    eq('бордер ламината — по толщине плиты: 6+6 и 8+8+8 как одно стекло 6 и 8; форма показывает то же', await t.p.evaluate(`(()=>{${LAM_SETUP}
      const out={};
      const shape=()=>{const s=salesLineGeometryShape(line);s.type='custom';s.polygon=[['0','0'],['20','0'],['20','40'],['10','44'],['0','40']].map((q,i)=>({id:'PV'+(i+1),x:q[0],y:q[1]}));return s;};
      const border=()=>{const s=shape(),p=salesEffectiveCuttingPlan(line,s,soDraft),f=p.valid&&p.footprint;salesApplyLineGlassThicknessToShape(line,s);return [f?f.pad.top:'blocked',s.thickness];};
      lam(6,6);out.l66=border();solo(6);out.s6=border();lam(8,8,8);out.l888=border();solo(8);out.s8=border();
      return out;
    })()`), {l66:[1,'6'],s6:[1,'6'],l888:[1.5,'8'],s8:[1.5,'8']});

    /* Полировать склейку там, где склеивать нечего, цех не может. Молча
       выбросить операцию нельзя — она оплачиваемая. */
    eq('лами-операция на обычном стекле останавливает строку', await t.p.evaluate(`(()=>{${LAM_SETUP}
      solo(6);ops('Lami Polish');
      const snap=salesEffectiveProductionSnapshot(line,salesLineGeometryShape(line),soDraft);
      const st=salesLineServiceStatus(line);
      const manual=salesApplyLineEdgeOperation(line,'A','Lami Polish',true);
      lam(6,6);ops('Lami Polish');
      return {valid:snap.valid,flag:!!snap.lamiMisapplied,status:st.key,
              attention:salesLineNeedsServiceAttention(line)===false,
              manualOk:manual.ok,
              onLam:salesEffectiveProductionSnapshot(line,salesLineGeometryShape(line),soDraft).valid};
    })()`), {valid:false,flag:true,status:'lami',attention:true,manualOk:false,onLam:true});

    /* «Этот припуск мы обсуждаем каждый раз»: предложение видно, правка живёт
       в форме и попадает в отпечаток, поэтому рез не меняется молча. */
    eq('припуск правится по каждой стороне', await t.p.evaluate(`(()=>{${LAM_SETUP}
      lam(6,6);ops('Flat Polish');
      const before=cut();
      salesSetEdgeAllowance(line.id,'A','1/8');
      const after=cut();
      const plan=salesEffectiveCuttingPlan(line,salesLineGeometryShape(line),soDraft);
      const a=plan.groups.find(x=>x.id==='A'),b=plan.groups.find(x=>x.id==='B');
      salesSetEdgeAllowance(line.id,'A','316');
      const typo=cut();
      salesResetEdgeAllowances(line.id);
      return {before:before,after:after,manual:[a.allowanceManual,a.allowance,a.allowanceAuto],
              auto:[b.allowanceManual,b.allowance],typo:typo,reset:cut()};
    })()`), {before:[20.125,44.125],after:[20.1875,44.125],manual:[true,0.125,0.0625],
             auto:[false,0.0625],typo:[20.1875,44.125],reset:[20.125,44.125]});

    /* Таблица припуска переехала в справочник и правится владельцем. На
       двенадцати миллиметрах монолит и ламинат расходятся — признак меры
       обязателен, а не удобен. */
    eq('припуск задаётся справочником и правится в нём', await t.p.evaluate(() => {
      const r=(op,mm,scope)=>{const x=ShapeModule.productionAllowanceRule(op,mm,scope);return x.ok?x.value:'blocked';};
      const before=[r('Flat Polish',12),r('Flat Polish',12,'lami'),r('Lami Polish',6),r('CNC Shape Polish',25)];
      const row=DB.edgeAllowance.find(x=>x.op==='Flat Polish'&&x.scope==='lami'&&x.minMm===8);
      row.allowance='1/4';normalizeEdgeAllowance();
      const edited=r('Flat Polish',10,'lami');
      /* Непринятое значение выбрасывает строку целиком, и толщина падает в
         монолитную — объяснимое число вместо блокировки. */
      row.allowance='316';normalizeEdgeAllowance();
      const typo=r('Flat Polish',10,'lami');
      row.allowance='1/8';normalizeEdgeAllowance();
      DB.edgeAllowance.find(x=>x.op==='Flat Polish'&&x.scope==='mono'&&x.minMm===12).allowance='7/32';
      DB.edgeAllowance.push({id:'ALW-OWN-1',op:'Flat Polish',scope:'mono',minMm:20,maxMm:25,allowance:'5/8'});
      DB.refVersion=6;reseedReferenceTables(true);normalizeEdgeAllowance();
      const out={before:before,edited:edited,typo:typo,
                 keptEdit:r('Flat Polish',12),keptOwn:r('Flat Polish',22),factory:r('Flat Polish',6)};
      /* Справочник — общее состояние страницы: правленые значения протекали в
         следующие тесты, и 12 мм там резались по 7/32 вместо 3/16. */
      DB.edgeAllowance=ShapeModule.allowanceDefaults();normalizeEdgeAllowance();
      out.restored=r('Flat Polish',12);
      /* Пересев — как на старте: с нормализацией и записью. Иначе следующая запись с областью (Save revision) находила его правки чужими. */
      normalizeShopFloor();touch();
      return out;
    }), {before:[0.1875,0.125,0.0625,0.25],edited:0.25,typo:0.125,
         keptEdit:0.21875,keptOwn:0.625,factory:0.0625,restored:0.1875});

    /* Набор — рецепт на много строк, makeup он не знает. Лами-полировка в нём
       есть, но ложится только на строки со склейкой: на обычном стекле её
       выполнить нечем, а завести строку в непроходное состояние — хуже, чем
       отбросить операцию и сказать об этом в предпросмотре. */
    eq('лами-полировка из набора ложится только на ламинат', await t.p.evaluate(`(()=>{${LAM_SETUP}
      soDraft.serviceSets=[salesNormalizeServiceSet({id:'SVC-L',code:'SL',mode:'sides',
        sides:{A:[{type:'Lami Polish'}],B:[{type:'Flat Polish'}],C:[],D:[],other:[]}})];
      const set=soDraft.serviceSets[0];
      lam(6,6);salesApplySetOpsToShape(line,set);
      const onLam=salesLineGeometryShape(line);
      const lamOps={A:(onLam.edgeOps.A||[]).map(o=>o.type),B:(onLam.edgeOps.B||[]).map(o=>o.type)};
      const lamValid=salesEffectiveProductionSnapshot(line,onLam,soDraft).valid;
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\t20\t44\tY',0);salesExcelApply();
      soDraft.serviceSets=[set];
      const plainLine=soDraft.lines[0];
      salesApplySetOpsToShape(plainLine,set);
      const onPlain=salesLineGeometryShape(plainLine);
      return {lamOps:lamOps,lamValid:lamValid,
              plainOps:{A:(onPlain.edgeOps.A||[]).map(o=>o.type),B:(onPlain.edgeOps.B||[]).map(o=>o.type)},
              plainValid:salesEffectiveProductionSnapshot(plainLine,onPlain,soDraft).valid,
              setHasLami:salesSetHasLamiOps(set)};
    })()`), {lamOps:{A:['Lami Polish'],B:['Flat Polish']},lamValid:true,
             plainOps:{A:[],B:['Flat Polish']},plainValid:true,setHasLami:true});

    /* Ушла склейка — уходит и полировка склейки. Иначе операция оставалась в
       форме и держала строку в «Lami op on plain lite» навсегда: выйти можно
       было только сняв её вручную с каждой кромки. */
    eq('смена типа лайта убирает полировку склейки', await t.p.evaluate(`(()=>{${LAM_SETUP}
      const put=()=>{lam(6,6);ops('Lami Polish');if(typeof salesSelectMakeup==='function')salesSelectMakeup(m.id);};
      const state=()=>({status:salesLineServiceStatus(line).key,
                        ops:(salesLineGeometryShape(line).edgeOps.A||[]).map(o=>o.type)});
      put();const onLam=state();
      salesSetPaneCategory(0,'vision');
      const afterCategory=state();
      put();
      salesSetUnitType('double');salesSetPaneCategory(0,'vision');
      const afterUnit=state();
      return {onLam:onLam,afterCategory:afterCategory,afterUnit:afterUnit};
    })()`), {onLam:{status:'shape',ops:['Lami Polish']},
             afterCategory:{status:'ready',ops:[]},
             afterUnit:{status:'ready',ops:[]}});

    /* Припуск правится и в форме, и в строке заказа — это ОДНО значение:
       оно живёт в форме, поэтому попадает в отпечаток и рез не меняется молча. */
    eq('припуск из редактора формы доезжает до строки заказа', await t.p.evaluate(`(()=>{${LAM_SETUP}
      lam(6,6);ops('Flat Polish');
      const before=cut();
      const shape=salesLineGeometryShape(line);
      shape.edgeAllowances={A:'1/8'};
      shape.revision=(+shape.revision||0)+1;
      line.shapeRef=normalizeShapeRef({id:shape.id,revision:shape.revision});
      const plan=salesEffectiveCuttingPlan(line,salesLineGeometryShape(line),soDraft);
      const a=plan.groups.find(x=>x.id==='A'),b=plan.groups.find(x=>x.id==='B');
      return {before:before,after:[plan.cutW,plan.cutH],
              a:[a.allowanceManual,a.allowance,a.allowanceAuto],b:[b.allowanceManual,b.allowance]};
    })()`), {before:[20.125,44.125],after:[20.1875,44.125],a:[true,0.125,0.0625],b:[false,0.0625]});

    /* ---- Раскладка (muntin) -------------------------------------------
       Раскладка живёт в ФОРМЕ, а не в камере стеклопакета. Заказ сплошь и
       рядом выглядит как десяток одинаковых юнитов и ОДИН с баром: заводить
       ради него второй makeup неправильно, поэтому бар несёт форма, а платит
       только та строка, чья форма его несёт. Настраивают бар рядом с чертежом —
       там же, где он режется реальным контуром. */
    eq('раскладка живёт в форме: соседняя строка того же makeup не платит', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t48\\t36\\tA\\n1\\t48\\t36\\tB',0);salesExcelApply();
      const a=soDraft.lines[0],b=soDraft.lines[1],m=salesMakeupById(soDraft,a.makeupId);
      m.unitType='double';salesSelectMakeup(m.id);
      salesShapeByRef(a.shapeRef).muntin=shapeNormalizeMuntin({enabled:true,verticalBars:1,horizontalBars:1});
      const bar=r=>{const x=salesLineChargeRows(r).find(q=>String(q.key).indexOf('MUNTIN')===0);return x?[x.basis,x.catalogRate,x.source]:[];};
      soOpenSectionKey='cavity-0';render();
      const sec=document.querySelector('[data-mu-section="cavity-0"]');
      return {sameMakeup:a.makeupId===b.makeupId,withBar:bar(a),neighbour:bar(b),
              cavityClean:!!sec&&!/muntin/i.test(sec.innerHTML),
              totals:[+salesLinePricingSummary(a).total.toFixed(2),+salesLinePricingSummary(b).total.toFixed(2)]};
    })()`), {sameMakeup:true,withBar:[4,4.5,'Shape'],neighbour:[],cavityClean:true,totals:[21.36,3.36]});

    /* Цена — за ДЕЛЕНИЯ, а не за длину бара: один горизонтальный делит стекло
       на два прямоугольника, горизонтальный с вертикальным — на четыре. */
    eq('цена раскладки считается по делениям', await t.p.evaluate(`(()=>{
      const make=(v,h)=>{
        tab='sales';render();salesOrderNew();soDraft.lines=[];
        salesExcelPasteText('1\\t40\\t50\\tX',0);salesExcelApply();
        const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
        m.unitType='double';salesSelectMakeup(m.id);
        salesShapeByRef(line.shapeRef).muntin=shapeNormalizeMuntin({enabled:true,verticalBars:v,horizontalBars:h});
        const row=salesLineChargeRows(line).find(r=>String(r.key).indexOf('MUNTIN')===0);
        return row?[row.basis,row.catalogRate]:[];
      };
      return {h1:make(0,1),cross:make(1,1),v2h1:make(2,1),none:make(0,0)};
    })()`), {h1:[2,4.5],cross:[4,4.5],v2h1:[6,4.5],none:[]});

    /* Бар стоит МЕЖДУ стёклами. Форма общая и про makeup строки не знает,
       поэтому одиночное стекло с баром ловится на строке: денег не берём и
       говорим вслух — молча пропущенная услуга и есть потерянные деньги. */
    eq('бар на одиночном стекле не оплачивается и виден статусом', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t40\\t50\\tX',0);salesExcelApply();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
      m.unitType='double';salesSelectMakeup(m.id);
      salesShapeByRef(line.shapeRef).muntin=shapeNormalizeMuntin({enabled:true,verticalBars:1,horizontalBars:1});
      const paid=salesLineChargeRows(line).some(r=>String(r.key).indexOf('MUNTIN')===0);
      const unitStatus=salesLineServiceStatus(line).key;
      m.unitType='single';m.panes=[m.panes[0]];m.cavities=[];
      const solo=salesLineChargeRows(line).some(r=>String(r.key).indexOf('MUNTIN')===0);
      return {paid:paid,unitStatus:unitStatus,solo:solo,
              soloStatus:salesLineServiceStatus(line).key,attention:salesLineNeedsServiceAttention(line)};
    })()`), {paid:true,unitStatus:'ready',solo:false,soloStatus:'muntin',attention:true});

    /* Настройка живёт в ЛЕВОЙ колонке вкладки Fabrication (владелец,
       27.09.2026: в дизайне шейпа раскладке не место) и сворачивается как
       «Lites of the unit»: под чертежом она съедала место у самого чертежа.
       Добавление и удаление находятся в шапке, а сворачивание секции
       сохраняет раскладку. */
    eq('раскладка добавляется и удаляется в шапке, сворачивание сохраняет бары', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();soDraft.lines[0].width16=48*16;soDraft.lines[0].height16=36*16;
      const m=salesMakeupById(soDraft,soDraft.lines[0].makeupId);m.unitType='double';salesSelectMakeup(m.id);
      salesOrderConfigureShape(0);sMuntinOpen=false;sWorkspaceTab='designer';render();
      const designer=!!document.querySelector('.shape-muntin-editor');setShapeWorkspaceTab('cutout');
      const sec=()=>document.querySelector('.shape-muntin-editor'),action=()=>sec().querySelector('.shape-muntin-action');
      const off={designer,inLeft:!!document.querySelector('.shape-controls .shape-muntin-editor'),checkbox:!!sec().querySelector('input[type=checkbox]'),action:action().textContent,body:!!sec().querySelector('.shape-accordion-body')};
      action().click();setShapeMuntinSetup('verticalBars',2);setShapeMuntinSetup('horizontalBars',1);
      const on={open:!!sec().querySelector('.shape-accordion-body'),action:action().textContent,bars:document.querySelectorAll('#shapeLivePreview .shape-muntin-bar').length};
      sec().querySelector('button.shape-accordion-head').click();
      const folded={body:!!sec().querySelector('.shape-accordion-body'),bars:sDraft.muntin.verticalBars,expanded:sec().querySelector('button.shape-accordion-head').getAttribute('aria-expanded')};
      sDraft.dims={'mb:cv1':{offset:2},'keep:1':{offset:1}};
      action().click();const removed={enabled:!!sDraft.muntin.enabled,body:!!sec().querySelector('.shape-accordion-body'),action:action().textContent,bars:document.querySelectorAll('#shapeLivePreview .shape-muntin-bar').length,dims:Object.keys(sDraft.dims)};
      sWorkspaceTab='designer';cancelShapeEdit();return {off,on,folded,removed};
    }), {off:{designer:false,inLeft:true,checkbox:false,action:'+',body:false},on:{open:true,action:'−',bars:3},folded:{body:false,bars:2,expanded:'false'},removed:{enabled:false,body:false,action:'+',bars:0,dims:['keep:1']}});

    /* Владелец, 28.09.2026: размеры на чертеже крупнее — 18 (подписи уклона и
       буквы сторон 16) для всех типов; подпись на линии получает белую
       подложку; деталь стоит по центру листа, а не уезжает от размера слева;
       общий габарит прижат к детали — у круга лист почти весь занят кругом. */
    eq('печатный чертёж: размеры 18, подпись уклона 16 на белой подложке без рамки, деталь по центру листа', await t.p.evaluate(() => {
      const sheet=(type,setup)=>{tab='configurators';subtab='shape';openShapeNew(type);setup();render();const r=shapeDraftResult();
        printSheetPrepare(salesShapeSheetHTML(sDraft,r,shapeDrawnProductionSvg(r,false,{sheet:true}),''),'',salesSheetFitDrawing);
        const svg=document.querySelector('#printSheetHost .sheet-field svg'),vb=svg.getAttribute('viewBox').split(/\s+/).map(Number),g=svg.querySelector('.shape-sheet-glass').getBBox();
        const out={compact:vb[2]<g.width*1.45,sizes:[...new Set([...svg.querySelectorAll('text')].map(t=>t.getAttribute('font-size')).filter(Boolean))].sort(),
          bg:[...svg.querySelectorAll('.shape-ann-bg')].map(r=>getComputedStyle(r).stroke),
          centered:Math.abs((g.x+g.width/2)-(vb[0]+vb[2]/2))<vb[2]*0.01};
        printSheetCleanup();sEdit=null;sDraft=null;return out;};
      const smart=sheet('smart',()=>{setShapeField('h','90');setShapeField('w','20');setShapeC('60');});
      const circle=sheet('circle',()=>{setShapeField('w','24');});
      const rect=sheet('rectangle',()=>{setShapeField('w','48');setShapeField('h','36');});
      render();return {smart:{sizes:smart.sizes,bg:smart.bg.length>0&&smart.bg.every(s=>s==='none'),centered:smart.centered},circle:{sizes:circle.sizes,centered:circle.centered,compact:circle.compact},rect:{sizes:rect.sizes,centered:rect.centered}};
    }), {smart:{sizes:['16','18'],bg:true,centered:true},circle:{sizes:['18'],centered:true,compact:true},rect:{sizes:['18'],centered:true}});

    /* Бары раскладки — прямоугольники в корне чертежа. Когда подгонка листа
       убирает фон, первый бар становился «первым прямоугольником» и терял
       обводку по правилу для фона: белый бар на бумаге пропадал. */
    eq('белая раскладка: в печати обводку получает каждый бар', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();salesSetUnitType('double');
      soDraft.lines[0].width16=48*16;soDraft.lines[0].height16=36*16;
      salesOrderConfigureShape(0);setShapeMuntinEnabled(true);setShapeMuntinSetup('productId','mb058_white');
      setShapeMuntinSetup('verticalBars',3);setShapeMuntinSetup('horizontalBars',1);
      const r=shapeDraftResult();
      printSheetPrepare(salesShapeSheetHTML(sDraft,r,shapeDrawnProductionSvg(r,false,{sheet:true}),''),'',salesSheetFitDrawing);
      const host=document.getElementById('printSheetHost'),bars=[...host.querySelectorAll('.sheet-field .shape-muntin-bar')];
      const out={many:bars.length>=4,stroked:bars.every(b=>getComputedStyle(b).stroke!=='none')};
      printSheetCleanup();cancelShapeEdit();return out;
    }), {many:true,stroked:true});

    /* Сечение получает именно форму печатаемой строки, включая черновик.
       Проверяем настоящие размеры в режиме печати: общий CSS для SVG раньше
       мог растянуть маленький профиль до ширины всего листа. */
    await t.p.emulateMedia({media:'print'});
    eq('печатное сечение показывает профиль, ширину и цвета бара внутри камеры', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();salesSetUnitType('double');
      soDraft.lines[0].width16=48*16;soDraft.lines[0].height16=36*16;
      salesOrderConfigureShape(0);setShapeMuntinEnabled(true);
      const out=[];
      [['mb058_black',false],['mb058_white',false],['mb058_black_white',true],['mb100_black',false]].forEach(c=>{
        setShapeMuntinSetup('productId',c[0]);setShapeMuntinSetup('flipped',c[1]);
        const r=shapeDraftResult();
        printSheetPrepare(salesShapeSheetHTML(sDraft,r,shapeDrawnProductionSvg(r,false,{sheet:true}),''),'',salesSheetFitDrawing);
        const host=document.getElementById('printSheetHost'),svg=host.querySelector('.mk-muntin');
        const rect=svg.getBoundingClientRect(),cav=svg.parentElement.getBoundingClientRect();
        out.push({text:host.querySelector('.mk-muntin-text').textContent,
          size:[rect.width,rect.height],fills:[...svg.querySelectorAll('rect')].map(x=>x.getAttribute('fill')),
          outline:svg.lastElementChild.getAttribute('stroke'),
          inside:rect.left>cav.left&&rect.right<cav.right&&rect.top>cav.top&&rect.bottom<cav.bottom,
          fits:host.querySelector('.sheet-side').scrollWidth<=host.clientWidth});
        printSheetCleanup();
      });
      cancelShapeEdit();return out;
    }), [
      {text:'Muntin bar: Black 5/8″ × 1/4″',size:[20,8],fills:['#000000','none'],outline:'#000000',inside:true,fits:true},
      {text:'Muntin bar: White 5/8″ × 1/4″',size:[20,8],fills:['#ffffff','none'],outline:'#000000',inside:true,fits:true},
      {text:'Muntin bar: Black / White 5/8″ × 1/4″ · White ext / Black int',size:[20,8],fills:['#ffffff','#000000','none'],outline:'#000000',inside:true,fits:true},
      {text:'Muntin bar: Black 1″ × 1/4″',size:[32,8],fills:['#000000','none'],outline:'#000000',inside:true,fits:true}
    ]);
    await t.p.emulateMedia({media:'screen'});

    eq('печатная схема держит складские коды, FT и толщину ламината в одной строке', await t.p.evaluate(() => {
      const m=normalizeOrderMakeup({unitType:'double'}),sb=DB.glassProduct.find(x=>x.code==='6SBN60VT'),lam=DB.glassProduct.find(x=>x.code==='6LAM030');
      m.panes[0].glassProductId=sb.id;m.panes[0].visionType='lowe';m.panes[0].coatingSurface=2;m.panes[0].heatTreatmentId='HT-FT';
      m.cavities[0].spacerVariantId='SP-BWE-012';m.cavities[0].gasProductId='GAS-ARGON';
      m.panes[1].glassProductId=lam.id;m.panes[1].visionType='uncoated';m.panes[1].heatTreatmentId='HT-AN';
      const host=document.createElement('div');host.className='print-shape-sheet';host.innerHTML=salesSheetMakeupHTML(m);document.body.appendChild(host);
      const rows=[...host.querySelectorAll('.mk-row>span')].map(x=>({text:x.textContent,whiteSpace:getComputedStyle(x).whiteSpace}));
      host.remove();return rows;
    }), [
      {text:'Lite 1: 6SBN60VT #2 FT',whiteSpace:'nowrap'},
      /* Под камерой — её герметик (пункт 1 плана v1.16, вариант 2 владельца). */
      {text:'Cavity: 1/2 BWE+ARGSealant: Polysulphide',whiteSpace:'nowrap'},
      {text:'Lite 2: 6LAM030',whiteSpace:'nowrap'}
    ]);

    eq('Triple сохраняет выбранную камеру в форме и рисует бар только в ней', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();salesSetUnitType('triple');
      soDraft.lines[0].width16=48*16;soDraft.lines[0].height16=36*16;
      salesOrderConfigureShape(0);sWorkspaceTab='cutout';setShapeMuntinEnabled(true);sDraft.name='Triple cavity';
      const makeup=soDraft.makeups[0],before=shapeDraftResult().fingerprint;
      const select=()=>document.querySelector('.shape-muntin-cavity');
      const initial=select().value;
      const rows=()=>{const el=document.createElement('div');el.innerHTML=salesSheetMakeupHTML(makeup,sDraft);
        return [...el.querySelectorAll('.mk-cav')].map(x=>!!x.querySelector('.mk-muntin'));};
      const missing=rows();
      select().value='0';select().dispatchEvent(new Event('change',{bubbles:true}));const first=rows();
      select().value='1';select().dispatchEvent(new Event('change',{bubbles:true}));const second=rows();
      const fingerprintChanged=before!==shapeDraftResult().fingerprint;
      setShapeMuntinPosition('vertical',0,'20');resetShapeMuntinPositions();
      const afterReset=sDraft.muntin.cavityIndex;
      /* Shape открывается с чистого (17.11.2026): вкладку Cutout открываем заново. */
      saveShape();salesOrderConfigureShape(0);sWorkspaceTab='cutout';sMuntinOpen=true;render();
      const out={initial,missing,first,second,afterReset,saved:sDraft.muntin.cavityIndex,
        json:normalizeShapeDef(JSON.parse(JSON.stringify(sDraft))).muntin.cavityIndex,
        selected:select().value,fingerprintChanged,sections:shapeMuntinPriceText(sDraft.muntin).sections};
      sWorkspaceTab='designer';cancelShapeEdit();return out;
    }), {initial:'',missing:[false,false],first:[true,false],second:[false,true],afterReset:1,saved:1,json:1,selected:'1',fingerprintChanged:true,sections:4});

    eq('раскладка не переносится между строками с одним Makeup, пустая камера не угадывается', await t.p.evaluate(() => {
      const makeup=normalizeOrderMakeup({unitType:'double'});
      const yes=newShapeDef('rectangle');yes.muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black',cavityIndex:1});
      const no=newShapeDef('rectangle');
      const inspect=(m,shape)=>{const el=document.createElement('div');el.innerHTML=salesSheetMakeupHTML(m,shape);
        return {bars:el.querySelectorAll('.mk-muntin').length,labels:el.querySelectorAll('.mk-muntin-text').length,
          missing:el.querySelectorAll('.mk-muntin-unassigned').length};};
      const on=inspect(makeup,yes),off=inspect(makeup,no);
      const single=inspect(normalizeOrderMakeup({unitType:'single'}),yes);
      const triple=normalizeOrderMakeup({unitType:'triple'});
      delete yes.muntin.cavityIndex;const unspecified=inspect(triple,yes);
      yes.muntin.verticalBars=0;yes.muntin.horizontalBars=0;const empty=inspect(makeup,yes);
      const invalid=[null,'',false,-1,2,'bad',{},[]].map(v=>shapeNormalizeMuntin({enabled:true,cavityIndex:v}).cavityIndex==null);
      return {on,off,single,unspecified,empty,invalid:invalid.every(Boolean)};
    }), {on:{bars:1,labels:1,missing:0},off:{bars:0,labels:0,missing:0},single:{bars:0,labels:0,missing:0},
      unspecified:{bars:0,labels:0,missing:1},empty:{bars:0,labels:0,missing:0},invalid:true});

    eq('название профиля экранируется, размеры и цвет добавляются из каталога', await t.p.evaluate(() => {
      const p=normalizeMuntinProduct({id:'test-sheet-profile',label:'<img src=x onerror=alert(1)>',faceWidthIn:1,depthIn:.25,
        exteriorColor:'White',interiorColor:'White',exteriorHex:'bad',interiorHex:'bad'});
      MUNTIN_BARS.push(p);
      try{
        const shape=newShapeDef('rectangle');shape.muntin=shapeNormalizeMuntin({enabled:true,productId:p.id});
        const el=document.createElement('div');el.innerHTML=salesSheetMakeupHTML(normalizeOrderMakeup({unitType:'double'}),shape);
        return {image:!!el.querySelector('img'),text:el.querySelector('.mk-muntin-text').textContent,
          fill:el.querySelector('.mk-muntin rect').getAttribute('fill')};
      }finally{MUNTIN_BARS.pop();}
    }), {image:false,text:'Muntin bar: <img src=x onerror=alert(1)> · 1″ × 1/4″ · White',fill:'#ffffff'});

    eq('50×50 с четырьмя вертикальными барами: центральный просвет совпадает на чертеже и печати', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();soDraft.lines[0].width16=50*16;soDraft.lines[0].height16=50*16;
      const m=soDraft.makeups[0];m.unitType='double';salesSelectMakeup(m.id);salesOrderConfigureShape(0);
      setShapeMuntinEnabled(true);setShapeMuntinSetup('verticalBars',4);setShapeMuntinSetup('horizontalBars',1);
      const g=shapeMuntinGeoForDraft().geo,labels=root=>[...root.querySelectorAll('.shape-mi-prod-dims.clear text:not([transform])')].map(el=>el.textContent);
      const printed=document.createElement('div');printed.innerHTML=shapeDrawnProductionSvg(shapeDraftResult(),false,{sheet:true});
      const out={axes:g.v,screen:labels(document.getElementById('shapeLivePreview')),print:labels(printed)};
      cancelShapeEdit();return out;
    }), {axes:[10.0625,20,30,39.9375],screen:['9 5/16','9 5/16','9 3/8','9 5/16','9 5/16'],print:['9 5/16','9 5/16','9 3/8','9 5/16','9 5/16']});

    /* Посадка бара принадлежит изделию: зазор от кромки, торцевой зазор и оси
       задаются в форме и меняют и геометрию, и раскрой. На чертеже виден сам
       зазор пунктиром, размеры в свету отсчитываются ОТ НЕГО, а не от края
       стекла, и рядом идёт накопительная лесенка: от зазора до второго бара,
       до третьего и так далее. Первый накопительный размер повторил бы первый
       просвет, поэтому лесенка начинается со второго бара. */
    eq('зазор, размеры в свету, лесенка и раскрой живут в чертеже', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t48\\t36\\tX',0);salesExcelApply();
      const m=salesMakeupById(soDraft,soDraft.lines[0].makeupId);
      m.unitType='double';salesSelectMakeup(m.id);
      salesOrderConfigureShape(0);sWorkspaceTab='cutout';render();
      setShapeMuntinEnabled(true);
      setShapeMuntinSetup('verticalBars',2);setShapeMuntinSetup('horizontalBars',2);
      const lab=g=>[...document.querySelectorAll('#shapeLivePreview .shape-mi-prod-dims.'+g+' text')].map(t=>t.textContent);
      const cut=()=>document.querySelector('.shape-muntin-cut').textContent.replace(/\\s+/g,' ').trim();
      /* Подписи не должны наезжать друг на друга — считаем экранными
         прямоугольниками, потому что вертикальные подписи повёрнуты. */
      const clash=()=>{const r=[...document.querySelectorAll('#shapeLivePreview .shape-mi-prod-dims text')].map(t=>t.getBoundingClientRect());
        let c=0;for(let i=0;i<r.length;i++)for(let j=i+1;j<r.length;j++){const a=r[i],b=r[j];
          if(a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom)c++;}return c;};
      const g=shapeMuntinGeoForDraft().geo;
      const v=(g.v||[]).slice().sort((a,b)=>a-b),h=(g.h||[]).slice().sort((a,b)=>a-b);
      /* Зазор — чёрная полоса от кромки, пунктира нет; числа без знака дюйма (владелец, 08.12.2026). */
      const out={sightline:document.querySelectorAll('#shapeLivePreview .shape-muntin-sightline').length+':'+document.querySelectorAll('#shapeLivePreview .shape-muntin-gap').length,
        gap:lab('gap'),clear:lab('clear'),run:lab('run'),overlapping:clash()};
      /* Накопительный размер идёт от зазора до БЛИЖНЕГО лица бара. */
      out.fromGap=[frac64(v[1]-g.face/2-g.ix),frac64(h[1]-g.face/2-g.iy)];
      setShapeMuntinSetup('verticalBars',1);setShapeMuntinSetup('horizontalBars',1);
      out.singleBarRun=lab('run');
      const cut0=cut();
      setShapeMuntinSetup('edgeInsetY','2');
      const cutInset=cut();
      setShapeMuntinSetup('endClearance','1/8');
      const cutClear=cut();
      setShapeMuntinSetup('edgeInsetY','не размер');
      out.junkIgnored=cut()===cutClear;
      resetShapeMuntinPositions();
      out.restored=cut()===cut0;
      out.cutChanged=cutInset!==cut0;out.clearanceChanged=cutClear!==cutInset;
      sWorkspaceTab='designer';cancelShapeEdit();
      return out;
    })()`), {sightline:'0:1',gap:['7/16','7/16'],
             clear:['15 5/16','15 1/4','15 5/16','11 5/16','11 1/4','11 5/16'],
             run:['31 3/16','23 3/16'],overlapping:0,
             fromGap:['31 3/16','23 3/16'],singleBarRun:[],
             junkIgnored:true,restored:true,cutChanged:true,clearanceChanged:true});

    /* Бар — часть юнита, поэтому он рисуется на том же производственном
       чертеже, что и стекло: отдельного листа у раскладки нет. Оси двигают в
       форме, и один сдвинутый бар не должен уносить с чертежа остальные. */
    eq('бары рисуются на чертеже формы и двигаются по осям', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t48\\t36\\tX',0);salesExcelApply();
      const m=salesMakeupById(soDraft,soDraft.lines[0].makeupId);
      m.unitType='double';salesSelectMakeup(m.id);
      salesOrderConfigureShape(0);render();
      setShapeMuntinEnabled(true);
      setShapeMuntinSetup('verticalBars',2);setShapeMuntinSetup('horizontalBars',1);
      const at=()=>[...document.querySelectorAll('#shapeLivePreview .shape-muntin-bar')].map(r=>Math.round(+r.getAttribute('x')));
      const even=at();
      setShapeMuntinPosition('vertical',0,'12');
      const moved=at();
      setShapeMuntinPosition('vertical',0,'не размер');
      const junk=at();
      resetShapeMuntinPositions();
      const back=at();
      cancelShapeEdit();
      return {count:even.length,kept:moved.length,
              movedFirst:even[0]!==moved[0],restTouched:even.slice(1).join()!==moved.slice(1).join(),
              junkIgnored:moved.join()===junk.join(),restored:even.join()===back.join()};
    })()`), {count:3,kept:3,movedFirst:true,restTouched:false,junkIgnored:true,restored:true});

    /* Размеры раскладки — обычные размеры чертежа (09.12.2026): за линию весь размер
       поперёк (drawingLayout['mb:…|line']), за число — по одной оси, меню числа
       A− / A+ / ↻ / Hide / Reset (прежде — −/+ в sDraft.dims). В отпечаток формы оформление НЕ входит — подвинутая подпись
       не должна помечать все строки заказов устаревшими. На печати ни пилюль,
       ни следов скрытых размеров нет, а сама лесенка печатается. */
    eq('размер раскладки двигается, прячется и не меняет отпечаток', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t48\\t36\\tX',0);salesExcelApply();
      const m=salesMakeupById(soDraft,soDraft.lines[0].makeupId);
      m.unitType='double';salesSelectMakeup(m.id);
      salesOrderConfigureShape(0);render();
      setShapeMuntinEnabled(true);
      setShapeMuntinSetup('verticalBars',2);setShapeMuntinSetup('horizontalBars',2);
      /* Высота линии на листе — с её сдвигами (размер раскладки — подпись чертежа: test/muntin-labels.js). */
      const lineY=()=>{const l=document.querySelector('#shapeLivePreview .shape-mi-prod-dims.clear line[marker-end]'),svg=l.ownerSVGElement,q=svg.createSVGPoint();q.y=+l.getAttribute('y1');return Math.round(q.matrixTransform(svg.getCTM().inverse().multiply(l.getCTM())).y);};
      const at0=lineY();
      shapeLayoutSet('mb:cv1|line',0,-28);render();
      const out={shift:at0-lineY(),stored:JSON.parse(JSON.stringify(sDraft.drawingLayout||{}))};
      shapeLayoutSelect('mb:cv1');
      out.menu=[...document.querySelectorAll('#shapeLivePreview .shape-layout-menu .shape-dim-btn text')].map(x=>x.textContent);
      /* Размер раскладки не принадлежит ни элементу, ни фиче — карточке
         раскрываться не от чего. */
      out.noFeatureCard=sFeatureExpandedId===null;
      const fp0=shapeDraftResult().fingerprint;
      shapeLayoutHide('mb:cv1');
      out.hidden={clears:document.querySelectorAll('#shapeLivePreview .shape-mi-prod-dims.clear').length,
                  ghost:document.querySelectorAll('#shapeLivePreview .shape-dim-ghost').length};
      out.fingerprintSame=shapeDraftResult().fingerprint===fp0;
      const printed=shapeDrawnProductionSvg(shapeDraftResult(),false,{sheet:true});
      out.print={menu:/shape-dim-menu/.test(printed),ghost:/shape-dim-ghost/.test(printed),ladder:/mb:rv2/.test(printed)};
      shapeLayoutShow('mb:cv1');shapeLayoutReset('mb:cv1');shapeLayoutReset('mb:cv1|line');
      out.back=JSON.parse(JSON.stringify(sDraft.drawingLayout||{}));
      shapeLayoutSet('mb:rv2',0,28);
      setShapeMuntinSetup('verticalBars',0);
      out.prunedWhenBarsGone=Object.keys(sDraft.drawingLayout||{}).concat(Object.keys(sDraft.dims||{})).filter(k=>k.indexOf('mb:')===0).length;
      cancelShapeEdit();
      return out;
    })()`), {shift:28,stored:{'mb:cv1|line':{dy:-28}},menu:['A−','A+','↻','Hide','Reset'],noFeatureCard:true,
             hidden:{clears:5,ghost:1},fingerprintSame:true,
             print:{menu:false,ghost:false,ladder:true},back:{},prunedWhenBarsGone:0});

    /* Бар меняет само изделие, поэтому входит в отпечаток формы. Но входит
       ТОЛЬКО когда он есть: безусловное поле переклеймило бы каждую уже
       сохранённую форму и разом пометило все строки заказов устаревшими. */
    eq('бар входит в отпечаток формы, а его отсутствие — нет', await t.p.evaluate(`(()=>{
      const base=Object.assign(newShapeDef('smart'),{w:'48',h:'36'});
      const fp=d=>ShapeModule.compute(normalizeShapeDef(d)).fingerprint;
      const plain=fp(base),empty=fp(Object.assign({},base,{muntin:{}}));
      const bar=fp(Object.assign({},base,{muntin:{enabled:true,verticalBars:1,horizontalBars:1}}));
      return {computed:!!plain,emptyKeepsIt:plain===empty,barChangesIt:plain!==bar};
    })()`), {computed:true,emptyKeepsIt:true,barChangesIt:true});

    /* Полировка склейки — второй заход на ту же станцию, уже после ламинации.
       В общей полосе она встала бы по seq станции, то есть ДО склейки. */
    eq('лами-полировка печатается после точки слияния', await t.p.evaluate(`(()=>{${LAM_SETUP}
      const codes=()=>{const s=salesLineGeometryShape(line),res=ShapeModule.compute(s);
        return salesPrintRoute(line,soDraft,s,res).lites.map(l=>l.stations.map(x=>x.code));};
      const out={};
      lam(6,6);ops('Lami Polish');out.lami=codes();
      const s=salesLineGeometryShape(line),res=ShapeModule.compute(s);
      out.tail=salesPrintRoute(line,soDraft,s,res).lites[0].stations.slice(-1)[0].items.join('|').indexOf('Lami Polish')>=0;
      lam(6,6);ops('Flat Polish');out.plain=codes();
      return out;
    })()`), {lami:[['CUT','LAM','POLISH'],['CUT','LAM','POLISH']],tail:true,plain:[['CUT','POLISH','LAM'],['CUT','POLISH','LAM']]});
    /* Тот же лист в браузере, где работы заведены до 11 сентября: у полировки
       склейки там нет признака «после ламинации», и маршрут ставил её до LAM.
       Разовая правка ставит признак, но не трогает строку, которой владелец
       поставил свой этап. */
    const stale = await page(JSON.stringify({ refVersion: 9, serviceRate: [
      { id: 'lamiPolish', name: 'Lami Polish', unit: 'in', kind: 'flat', flat: 0.28, station: '', stage: 'pre_temper', afterMerge: false },
      { id: 'cncLamiPolish', name: 'CNC Lami Polish', unit: 'in', kind: 'flat', flat: 0.28, station: 'EDGE', stage: 'any', afterMerge: false }] }));
    eq('полировка склейки у сохранённого браузера печатается после ламинации', await stale.p.evaluate(`(()=>{${LAM_SETUP}
      const codes=()=>{const s=salesLineGeometryShape(line),res=ShapeModule.compute(s);
        return salesPrintRoute(line,soDraft,s,res).lites.map(l=>l.stations.map(x=>x.code));};
      lam(6,6);ops('Lami Polish');
      const w=id=>DB.serviceRate.find(r=>r.id===id);
      return {route:codes(),lami:[w('lamiPolish').stage,w('lamiPolish').afterMerge],ownStage:[w('cncLamiPolish').stage,w('cncLamiPolish').afterMerge]};
    })()`), {route:[['CUT','LAM','POLISH'],['CUT','LAM','POLISH']],lami:['post_temper',true],ownStage:['any',false]});
    await stale.c.close();
    /* Разная толщина — разный припуск, значит и рез у лайтов разный. */
    eq('лайты с разным припуском режутся по-разному и уходят разными файлами', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t20\\t44\\tX',0);salesExcelApply();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
      const g=mm=>(DB.glassProduct||[]).find(x=>+x.thicknessMm===mm);
      m.unitType='double';
      m.panes[0].category='vision';m.panes[0].glassProductId=g(12).id;m.panes[0].thicknessMm=12;
      m.panes[1].category='vision';m.panes[1].glassProductId=g(6).id;m.panes[1].thicknessMm=6;
      const shape=salesShapeByRef(line.shapeRef);
      ['A','B','C','D'].forEach(id=>shape.edgeOps[id]=[shapeNormalizeOp({type:'Flat Polish'})]);
      const plan=salesEffectiveCuttingPlan(line,null,soDraft),pay=salesEffectiveMachinePayload(line);
      return {
        cuts:plan.lites.map(l=>[l.thickness,l.cutW,l.cutH].join(' ')),
        uniform:plan.uniformCut,
        payloadLites:pay.lites.map(l=>[l.thicknessMm,l.width,l.height].join(' '))
      };
    })()`), {cuts:['12 20.375 44.375','6 20.125 44.125'],uniform:false,
      payloadLites:['12 20.375 44.375','6 20.125 44.125']});
    /* Базовая кромка от стекла — это работа, за которую выставляется счёт. */
    eq('базовая кромка от стекла попадает в начисления', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('2\\t30\\t50\\tA1',0);salesExcelApply();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
      /* Одиночное стекло: кромка по толщине — 6 mm арис, 12 mm полировка. */
      m.unitType='single';m.panes=[m.panes[0]];
      const arris=salesLineChargeRows(line).map(r=>({label:r.label,basis:r.basis,rate:r.catalogRate}));
      const g12=(DB.glassProduct||[]).find(g=>+g.thicknessMm===12);
      m.panes.forEach(p=>{p.category='vision';p.glassProductId=g12.id;p.thicknessMm=12;});
      const single=salesLineChargeRows(line).map(r=>({label:r.label,basis:r.basis,rate:r.catalogRate}));
      /* Стеклопакет из тех же 12 mm — арис на ОБОИХ лайтах, длина удваивается. */
      m.unitType='double';m.panes=[m.panes[0],normalizeSalesPane({category:'vision',glassProductId:g12.id,thicknessMm:12},1)];
      const unit=salesLineChargeRows(line).map(r=>({label:r.label,basis:r.basis,rate:r.catalogRate}));
      return {arris,single,unit,total:salesLinePricingSummary(line).total};
    })()`), {arris:[{label:'Rough Arris',basis:160,rate:.01}],
      single:[{label:'Flat Polish',basis:160,rate:.13}],
      unit:[{label:'Rough Arris',basis:320,rate:.03}],total:19.2});

    /* Оба состояния готовы; qualifier показывает, откуда взялась кромка, и не
       создаёт впечатление, будто строки находятся на разных стадиях. */
    eq('статус Ready различает default и custom edge', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t48\\t36\\tX',0);salesExcelApply();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
      m.unitType='single';m.panes=[m.panes[0]];m.cavities=[];salesSelectMakeup(m.id);render();
      const st=salesLineServiceStatus(line),defaultBadge=document.querySelector('.sales-lines-table .ss-badge').textContent.trim();
      const snap=salesEffectiveProductionSnapshot(line,salesLineGeometryShape(line),soDraft);
      const shape=salesLineGeometryShape(line);shape.edgeOps.A=[shapeNormalizeOp({type:'Flat Polish'})];render();
      const custom=salesLineServiceStatus(line);
      return {defaultLabel:st.label,defaultKey:st.key,customLabel:custom.label,customKey:custom.key,attention:salesLineNeedsServiceAttention(line),
              charged:salesLineChargeRows(line).map(r=>r.label),defaultBadge:defaultBadge,customBadge:document.querySelector('.sales-lines-table .ss-badge').textContent.trim(),
              sources:[...new Set(snap.groups.map(g=>g.source))],
              oldLabels:/Shape processing|Glass edgework/.test(document.querySelector('.sales-lines-table').textContent)};
    })()`), {defaultLabel:'Ready · default edge',defaultKey:'ready',customLabel:'Ready · custom edge',customKey:'shape',attention:false,
             charged:['Flat Polish','Rough Arris'],defaultBadge:'Arris',customBadge:'Shape',sources:['Glass'],oldLabels:false});
    /* 16–19 мм с полировкой раньше блокировали рез целиком. */
    eq('19 мм с Flat Polish режется, а не блокируется', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('1\\t30\\t50\\tA1',0);salesExcelApply();
      const line=soDraft.lines[0],mk=salesMakeupById(soDraft,line.makeupId);
      /* 19 mm получает Flat Polish базовой кромкой от самого стекла. Полировка
         по толщине — правило ОДИНОЧНОГО стекла: у пакета кромка спрятана и там
         арис на всех лайтах. */
      mk.unitType='single';mk.panes=[mk.panes[0]];
      const g19=(DB.glassProduct||[]).find(g=>+g.thicknessMm===19);
      soDraft.makeups[0].panes.forEach(pn=>{pn.category='vision';pn.glassProductId=g19.id;pn.thicknessMm=19;});
      const plan=salesEffectiveCuttingPlan(line,null,soDraft);
      return {valid:plan.valid,thickness:plan.thickness,cut:[plan.cutW,plan.cutH]};
    })()`), {valid:true,thickness:19,cut:[31,51]});
    eq('пустое Qty считается как одна штука и помечается', await t.p.evaluate(`(()=>{
      tab='sales';render();salesOrderNew();soDraft.lines=[];
      salesExcelPasteText('Qty\\tWidth\\tHeight\\tMark\\n\\t30\\t80\\tA1',0);
      const v=salesExcelValidateRow(soExcelRows[0]);
      return {qty:v.qty,assumed:v.qtyAssumed,ok:v.ok};
    })()`), {qty:1,assumed:true,ok:true});
    await t.c.close();

    t = await page();
    eq('Sales bridge сохраняет раскладку внутри Shape и возвращает в заказ', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();soDraft.lines[0].width16=48*16;soDraft.lines[0].height16=36*16;
      salesOrderConfigureShape(0);setShapeMuntinEnabled(true);setShapeMuntinSetup('verticalBars',2);saveShape();
      const shape=salesShapeByRef(soDraft.lines[0].shapeRef);
      return {back:tab==='sales'&&!!shape,bars:shape.muntin.verticalBars,legacy:'muntinRef' in soDraft.lines[0]};
    }), {back:true,bars:2,legacy:false});
    eq('Shape edge allowance берёт толщину из выбранного Sales Makeup', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();
      const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);
      m.panes.forEach(p=>{p.glassProductId='';p.thicknessMm=12;});
      salesOrderConfigureShape(0);const th12=sDraft.thickness,allow12=shapeOperationAllowance('Flat Polish',+sDraft.thickness);
      salesBridgeCancel('shape');m.panes.forEach(p=>{p.glassProductId='';p.thicknessMm=10;});
      salesOrderConfigureShape(0);const th10=sDraft.thickness,allow10=shapeOperationAllowance('Flat Polish',+sDraft.thickness);
      salesBridgeCancel('shape');
      if(m.panes.length<2)m.panes.push(salesDefaultPane(1));m.panes[0].glassProductId='';m.panes[0].thicknessMm=10;m.panes[1].glassProductId='';m.panes[1].thicknessMm=12;
      salesOrderConfigureShape(0);sDraft.edgeOps.A=[shapeNormalizeOp({type:'Flat Polish'})];const mixed=ShapeModule.compute(sDraft);
      return {th12,allow12,th10,allow10,mixedThickness:sDraft.thickness,mixedValid:mixed.valid,mixedError:(mixed.errors||[]).join(' | ')};
    /* Пакет из разных стёкол больше не закрывается: раньше одной безопасной
       толщины у него не было, теперь каждый лайт считается со своей, а общая
       форма показывает худший случай припуска — самое толстое стекло юнита. */
    }), {th12:'12',allow12:3/16,th10:'10',allow10:1/8,mixedThickness:'12',mixedValid:true,mixedError:''});
    await t.c.close();
  }

  /* --- 5e. Каталог стекла и точки поставки (порция 5·3) -------------
     511 позиций каталога лежали в templates/GLASS_PRODUCTS.csv и в систему не
     попадали: схема кода их не держала. Здесь проверяется, что каталог заехал
     целиком, что закалка стала гейтом, а поставка — отдельной таблицей. */
  {
    console.log('Каталог стекла / поставки');
    let t = await page();
    eq('каталог заехал целиком и без дублей', await t.p.evaluate(() => [
      DB.glassProduct.length,
      new Set(DB.glassProduct.map(p => p.id)).size,
      new Set(DB.glassProduct.map(p => p.code.toUpperCase())).size,
      DB.glassSheet.length
    ]), [520, 520, 520, 0]);  // 511 из шаблона + 9 COG 3–19 мм (14.10.2026)

    /* Два жёстких гейта. Q/VT обязано пройти печь, E без VT в печь пускать
       нельзя — на складе это два РАЗНЫХ товара, а не два написания одного. */
    eq('закалка стала гейтом, а не справкой', await t.p.evaluate(() => {
      const e = glassProductByCode('6SBN60'), vt = glassProductByCode('6SBN60VT');
      return [e.temperMode, glassBannedFromFurnace(e), vt.temperMode, glassNeedsFurnace(vt),
              e.id === vt.id, DB.glassProduct.filter(p => p.temperMode === 'annealed_only').length];
    }), ['annealed_only', true, 'temper_required', true, false, 10]);

    eq('колонки каталога доехали до записи', await t.p.evaluate(() => {
      const g = glassProductByCode('3COMFORTSELECT73');
      return [g.substrate, g.coatingFamily, g.deposition, g.exposureRule, g.allowedSurfaces,
              g.temperMode, g.optics.tvis, g.optics.coatedSide, g.origin.igdbSource,
              g.stockingUnit, g.salesUnit];
    }), ['clear', 'lowe', 'sputtered', 'cavity_only', [2, 3], 'temperable', 0.815568, 1, 'IGDB v89.0', 'sqft', 'sqft']);

    /* Позиция без галочки склада из выбора НЕ выпадает: её берут по предзаказу.
       Выпадает только снятая с производства. */
    eq('нет на складе — не значит нельзя выбрать', await t.p.evaluate(() => {
      const g = glassProductByCode('3COMFORTSELECT73');
      const before = activeGlassProducts().length;
      const lam = glassProductByCode('6LAM015');
      DB.glassProduct.find(p => p.code === '6LAM015').active = false;
      return [glassIsPreorder(g), activeGlassProducts().some(p => p.id === g.id),
              lam.stocked, before - activeGlassProducts().length];
    }), [true, true, true, 1]);
    await t.c.close();

    /* Единица — три разных вопроса (закупка, хранение, продажа) плюс
       калькуляция: площадь, длина или штуки. */
    t = await page();
    eq('единицы знают, как из детали получается количество', await t.p.evaluate(() => [
      mdUnit('sqft').calc, mdUnit('inch').calc, mdUnit('sheet').calc,
      mdUnitCode('ft2'), mdUnitCode('SQ FT'), mdUnitCode('щепотка', '')
    ]), ['area', 'linear', 'flat', 'sqft', 'sqft', '']);

    eq('прежняя схема продукта читается, а не теряется', await t.p.evaluate(() => [
      normalizeGlassProduct({ id: 'X', name: 'n', family: 'lowe' }).coatingFamily,
      normalizeGlassProduct({ id: 'X', name: 'n', availability: 'inactive' }).active
    ]), ['lowe', false]);

    /* Слияние ПО КОДУ: чужой файл обновляет свои строки и добавляет новые,
       а остальной каталог остаётся на месте и перечисляется в отчёте. */
    eq('импорт каталога сливает по коду и не теряет оптику', await t.p.evaluate(() => {
      const csv = 'manufacturer,code,name,substrate,coating_family,thickness_mm,temper_mode,exposure_rule,stocked\n' +
        'Vitro,6CLEAR,Clear 6mm цеховое имя,clear,uncoated,6,,any,YES\n' +
        'Trulite,6TRU-CLR,Trulite Clear 6mm,clear,uncoated,6,TEMPERED,any,YES\n';
      const rep = importGlassProductsCsv(csv), g = glassProductByCode('6CLEAR');
      return [rep.accepted, rep.added, rep.updated, rep.rejected.length, rep.missing.length,
              DB.glassProduct.length, g.id, g.name, g.origin.igdbSource.slice(0, 4),
              glassNeedsFurnace(glassProductByCode('6TRU-CLR'))];
    }), [2, 1, 1, 0, 519, 521, 'GL-6CLEAR', 'Clear 6mm цеховое имя', 'IGDB', true]);
    await t.c.close();

    /* Отчёт объясняет каждую отклонённую строку номером и причиной: строка,
       которую отклонили без причины, возвращается пользователю загадкой. */
    t = await page();
    eq('каждая отклонённая строка объяснена', await t.p.evaluate(() => {
      const csv = 'manufacturer,code,name,substrate,coating_family,thickness_mm,temper_mode,allowed_surfaces\n' +
        'Vitro,,Без кода,clear,uncoated,6,,\n' +
        'Vitro,6BAD!,Плохой код,clear,uncoated,6,,\n' +
        'Vitro,6THICK,Толстое,clear,uncoated,25,,\n' +
        'Vitro,6SUB,Подложка,стекло,uncoated,6,,\n' +
        'Vitro,6TEMP,Закалка,clear,uncoated,6,МОЖЕТ БЫТЬ,\n' +
        'Vitro,6SURF,Поверхности,clear,uncoated,6,,9\n' +
        'Vitro,6GOOD,Хорошая строка,clear,uncoated,6,,\n';
      const rep = importGlassProductsCsv(csv);
      return [rep.accepted, rep.rejected.length,
              rep.rejected.filter(r => !r.line || !r.why).length,
              rep.rejected.map(r => r.why.split(':')[0])];
    }), [1, 6, 0, ['empty code', 'code', 'thickness out of range 3–19 mm', 'substrate', 'temper_mode', 'allowed_surfaces']]);
    await t.c.close();

    /* Продукт и поставка — разные таблицы: валюта принадлежит ТОЧКЕ ПОСТАВКИ.
       Один и тот же 6CLEAR из Vitro Barrie идёт в CAD, из Vitro USA — в USD. */
    t = await page();
    const SHEETS = 'code,thickness_mm,supplier,currency,sheet_w_in,sheet_h_in,purchase_unit,purchase_price,price_date,freight_pct,lead_time_days,availability\n' +
      '6CLEAR,6,Vitro Barrie,CAD,130,96,sqft,1.00,2026-08-22,0,10,stock\n' +
      '6CLEAR,6,Vitro USA,USD,144,96,sqft,1.00,2026-08-22,0,15,order\n';
    eq('одна позиция — две точки поставки со своими валютами', await t.p.evaluate(csv => {
      const rep = importGlassSheetsCsv(csv), rows = glassSheetsFor('6CLEAR');
      return [rep.accepted, rep.added, rep.rejected.length, rows.length,
              rows.map(s => s.supplier + ' ' + s.currency).sort(),
              [rows[0].sheetWIn, rows[0].sheetHIn, rows[0].purchaseUnit, rows[0].purchasePrice],
              glassLeadTimeDays('6CLEAR'), glassProductByCode('6CLEAR').availability === undefined];
    }, SHEETS), [2, 2, 0, 2, ['Vitro Barrie CAD', 'Vitro USA USD'], [130, 96, 'sqft', 1], 10, true]);

    eq('повторная загрузка обновляет, а другой размер листа заводит свою строку', await t.p.evaluate(csv => {
      const again = importGlassSheetsCsv(csv);
      const other = importGlassSheetsCsv('code,supplier,currency,sheet_w_in,sheet_h_in,purchase_unit,purchase_price,lead_time_days,availability\n' +
        '6CLEAR,Vitro Barrie,CAD,96,48,sqft,1.20,10,stock\n');
      return [again.added, again.updated, other.added, glassSheetsFor('6CLEAR').length];
    }, SHEETS), [0, 2, 1, 3]);

    /* Цена, привязанная к продукту, которого нет, тихо ляжет в себестоимость —
       поэтому строка на неизвестный код отклоняется. А вот переименование кода
       пользователем цену НЕ уносит: строка остаётся видимой сиротой. */
    eq('цена без продукта не заводится, а переименование её не съедает', await t.p.evaluate(() => {
      const bad = importGlassSheetsCsv('code,thickness_mm,supplier,currency,purchase_unit,purchase_price,price_date,lead_time_days,availability\n' +
        '6НЕТУ,6,Vitro Barrie,CAD,sqft,1.00,2026-08-22,10,stock\n' +
        '6CLEAR,8,Vitro Barrie,CAD,sqft,1.00,2026-08-22,10,stock\n' +
        '6CLEAR,6,Vitro Barrie,CADD,sqft,1.00,2026-08-22,10,stock\n' +
        '6CLEAR,6,Vitro Barrie,CAD,щепотка,1.00,2026-08-22,10,stock\n' +
        '6CLEAR,6,Vitro Barrie,CAD,sqft,1.00,22.08.2026,10,stock\n');
      const before = DB.glassSheet.length;
      DB.glassProduct.find(p => p.code === '6CLEAR').code = '6CL-ЦЕХ';
      normalizeMasterData();
      return [bad.accepted, bad.rejected.length, bad.rejected[0].why.indexOf('is not in the catalogue') > 0,
              DB.glassSheet.length === before, glassOrphanSheets().length];
    }), [0, 5, true, true, 3]);
    await t.c.close();

    /* Конфигуратор — то место, где 511 позиций видно пользователю. */
    t = await page();
    eq('конфигуратор выбирает из настоящего каталога', await t.p.evaluate(() => {
      const pane = normalizeSalesPane({ category: 'vision', manufacturer: 'Vitro', thicknessMm: 6, visionType: 'lowe' }, 0);
      const rows = salesGlassCandidates(pane), th = salesThicknessesFor({ manufacturer: 'Vitro' });
      return [salesManufacturers(), rows.length > 0,
              rows.filter(g => g.coatingFamily !== 'lowe' || g.thicknessMm !== 6 || g.manufacturer !== 'Vitro').length,
              Math.min(...th), Math.max(...th)];
    }), [['COG', 'Cardinal', 'Pilkington', 'Vitro', 'Woodbridge'], true, 0, 3, 19]);

    eq('дубль позиции каталога виден при импорте JSON, а не после него', await t.p.evaluate(() => {
      const dump = JSON.parse(JSON.stringify(DB));
      dump.glassProduct.push(JSON.parse(JSON.stringify(dump.glassProduct[0])));
      try { prepareImportedState(dump); return 'принято'; }
      catch (e) { return [e.message.indexOf('Glass products') === 0, /[А-Яа-яЁё]/.test(e.message)]; }
    }), [true, false]);
    await t.c.close();
  }

  /* --- 5f. Экран Master Data и выбор стекла (порция 5·3, пункты 4–5) ---
     Каталог собран скриптом из чужой выгрузки, и первое, что с ним придётся
     сделать, — дописать своего поставщика и переименовать чужие коды в цеховые.
     Без экрана это Excel, пересборка каталога и новая заливка ради одной строки. */
  {
    console.log('Master Data / выбор стекла');
    let t = await page();
    eq('каталог показывается страницей, а не целиком', await t.p.evaluate(() => {
      tab = 'masterdata'; subtab = null; mdTab = 'materials'; mdMatSwitch('glass','glassProduct'); mdEdit = null;
      mdSearch = ''; mdMfr = ''; mdThick = ''; mdCoating = ''; mdStatus = 'all';
      render();
      return [document.querySelectorAll('#app tbody tr').length, DB.glassProduct.length];
    }), [60, 520]);

    /* Поиск идёт по подстроке: 6SBN60VT попадает и в цветные версии того же
       покрытия — ровно то поведение, которое нужно продавцу. */
    eq('фильтры сужают выбор', await t.p.evaluate(() => {
      mdMfr = 'Woodbridge'; const a = mdVisibleProducts().length;
      mdMfr = ''; mdCoating = 'reflective'; const b = mdVisibleProducts().length;
      mdCoating = ''; mdThick = '19'; const c = mdVisibleProducts().length;
      mdThick = ''; mdStatus = 'stocked'; const d = mdVisibleProducts().length;
      mdStatus = 'all'; mdSearch = '6sbn60vt'; const e = mdVisibleProducts().length;
      mdSearch = ''; render();
      return [a, b, c, d, e];
    }), [3, 51, 5, 54, 12]);  // 19 мм: 4 стекла + COG 19mm
    await t.c.close();

    t = await page();
    eq('новая позиция заводится через форму', await t.p.evaluate(() => {
      tab = 'masterdata'; mdTab = 'materials'; mdMatSwitch('glass','glassProduct'); mdGlassNew();
      const set = (id, v) => { document.getElementById(id).value = v; };
      set('md_code', '6TRU-CLR'); set('md_name', 'Trulite Clear 6mm'); set('md_mfr', 'Trulite');
      set('md_thick', '6'); set('md_actual', '5.7'); set('md_substrate', 'clear');
      set('md_coating', 'uncoated'); set('md_temper', 'temper_required'); set('md_exposure', 'any');
      set('md_stockunit', 'sheet'); set('md_salesunit', 'sqft');
      document.getElementById('md_stocked').checked = true;
      mdGlassSave();
      const p = glassProductByCode('6TRU-CLR');
      return [DB.glassProduct.length, mdEdit, p.id, p.thicknessMm, p.stockingUnit, p.stocked, glassNeedsFurnace(p)];
    }), [521, null, 'GL-6TRU-CLR', 6, 'sheet', true, true]);

    eq('дубль кода, негодная толщина и поверхность вне 1–8 не сохраняются', await t.p.evaluate(() => {
      const set = (id, v) => { document.getElementById(id).value = v; };
      const err = () => document.getElementById('e_mdGlass').textContent.length > 0;
      mdGlassNew();
      set('md_code', '6TRU-CLR'); set('md_name', 'Дубль'); set('md_thick', '6');
      mdGlassSave(); const dup = [DB.glassProduct.length, err()];
      set('md_code', '6TRU-THICK'); set('md_thick', '25');
      mdGlassSave(); const thick = [DB.glassProduct.length, err()];
      set('md_thick', '6'); set('md_surfaces', '9');
      mdGlassSave(); const surf = [DB.glassProduct.length, err()];
      mdEdit = null; mdDraft = null; render();
      return [dup, thick, surf];
    }), [[521, true], [521, true], [521, true]]);
    await t.c.close();

    /* То, ради чего экран и нужен в первую очередь: девять позиций 6BIRDSMART
       пользователь переписывает в свои цеховые коды. Ссылки из сохранённых
       Makeup держатся на идентификаторе и обязаны пережить переименование. */
    t = await page();
    eq('переименование кода сохраняет идентификатор', await t.p.evaluate(() => {
      tab = 'masterdata'; mdTab = 'materials'; mdMatSwitch('glass','glassProduct');
      const src = DB.glassProduct.find(p => p.code.indexOf('6BIRDSMART') === 0), id = src.id;
      mdGlassEdit(id);
      const set = (i, v) => { document.getElementById(i).value = v; };
      set('md_code', '6BS-70C'); set('md_name', src.name); set('md_thick', String(src.thicknessMm));
      mdGlassSave();
      const after = glassProductById(id);
      return [DB.glassProduct.length, after.code, after.id === id, glassProductByCode('6BS-70C').id === id];
    }), [520, '6BS-70C', true, true]);

    /* Позицию, которая стоит в Makeup, удалять нельзя: старый заказ показал бы
       `?` вместо кода стекла. Вместо удаления — обратимая пометка «снята». */
    eq('позицию из Makeup удалить нельзя — только снять с производства', await t.p.evaluate(() => {
      const id = DB.glassProduct[0].id;
      DB.salesOrder.push({ id: 'SO-X', makeups: [{ id: 'MU-X', panes: [{ glassProductId: id }] }], lines: [] });
      mdGlassDelete(id);
      const kept = !!glassProductById(id);
      mdGlassToggle(id);
      const off = [glassProductById(id).active, activeGlassProducts().some(p => p.id === id)];
      mdGlassToggle(id);
      return [kept, off[0], off[1], glassProductById(id).active];
    }), [true, false, false, true]);

    eq('свободную позицию удалить можно', await t.p.evaluate(() => {
      const id = DB.glassProduct[3].id, n = DB.glassProduct.length;
      mdGlassDelete(id);
      return [DB.glassProduct.length === n - 1, !glassProductById(id)];
    }), [true, true]);
    await t.c.close();

    t = await page();
    eq('строка поставки заводится через форму', await t.p.evaluate(() => {
      tab = 'masterdata'; mdTab = 'materials'; mdMatSwitch('glass','glassSheet'); mdSheetNew();
      const set = (id, v) => { document.getElementById(id).value = v; };
      set('md_sheetCode', '6CLEAR'); set('md_sheetSupplier', 'Vitro Barrie'); set('md_sheetCurrency', 'CAD');
      set('md_sheetW', '130'); set('md_sheetH', '96'); set('md_sheetUnit', 'sqft');
      set('md_sheetPrice', '1.25'); set('md_sheetDate', '2026-08-22'); set('md_sheetLead', '10');
      set('md_sheetAvail', 'stock');
      mdSheetSave();
      const s = DB.glassSheet[0];
      return [DB.glassSheet.length, s.productCode, s.currency, s.sheetWIn, s.purchasePrice,
              glassLeadTimeDays('6CLEAR'), mdUnit(s.purchaseUnit).calc];
    }), [1, '6CLEAR', 'CAD', 130, 1.25, 10, 'area']);

    eq('та же точка с тем же листом не удваивается, другой формат листа заводится', await t.p.evaluate(() => {
      const set = (id, v) => { document.getElementById(id).value = v; };
      mdSheetNew();
      set('md_sheetCode', '6CLEAR'); set('md_sheetSupplier', 'Vitro Barrie'); set('md_sheetCurrency', 'CAD');
      set('md_sheetW', '130'); set('md_sheetH', '96'); set('md_sheetPrice', '9.99');
      mdSheetSave();
      const blocked = [DB.glassSheet.length, document.getElementById('e_mdSheet').textContent.length > 0];
      set('md_sheetW', '96'); set('md_sheetH', '48');
      mdSheetSave();
      return blocked.concat([DB.glassSheet.length, glassSheetsFor('6CLEAR').length]);
    }), [1, true, 2, 2]);

    eq('половина размера листа, кривая дата и кривая валюта не сохраняются', await t.p.evaluate(() => {
      const set = (id, v) => { document.getElementById(id).value = v; };
      const err = () => document.getElementById('e_mdSheet').textContent.length > 0;
      mdSheetNew();
      set('md_sheetCode', '6CLEAR'); set('md_sheetSupplier', 'Vitro USA'); set('md_sheetCurrency', 'USD');
      set('md_sheetW', '144'); set('md_sheetH', '');
      mdSheetSave(); const half = [DB.glassSheet.length, err()];
      // Price date is a calendar field: a typed 22.08.2026 never reaches the save.
      set('md_sheetH', '96'); set('md_sheetDate', '22.08.2026');
      const date = [document.getElementById('md_sheetDate').type, document.getElementById('md_sheetDate').value];
      set('md_sheetDate', '2026-08-22'); set('md_sheetCurrency', 'CADD');
      mdSheetSave(); const cur = [DB.glassSheet.length, err()];
      mdSheetEdit = null; mdSheetDraft = null; render();
      return [half, date, cur];
    }), [[2, true], ['date', ''], [2, true]]);

    eq('обзор базы считает все коллекции', await t.p.evaluate(() => {
      mdTab = 'overview'; render();
      const html = document.getElementById('app').innerHTML;
      return [html.indexOf('glassProduct') > 0, html.indexOf('glassSheet') > 0, html.indexOf('salesOrder') > 0,
              MD_COLLECTIONS.filter(c => !Array.isArray(DB[c.key])).length];
    }), [true, true, true, 0]);
    await t.c.close();

    /* Пункт 5. Выбор не блокируется: позиция, которой у нас нет, помечается
       «по предзаказу» и остаётся выбираемой — с этого пользователь начал. */
    t = await page();
    eq('в списке выбора позиция без склада помечена, но остаётся', await t.p.evaluate(() => {
      const pre = DB.glassProduct.find(p => !p.stocked);
      const opts = salesGlassProductOptions([pre], '');
      return [opts.indexOf(glassLabel('stock', 'preorder')) > 0, opts.indexOf(pre.id) > 0];
    }), [true, true]);

    eq('под селектом видно подложку, покрытие и оба гейта закалки', await t.p.evaluate(() => {
      const vt = glassProductByCode('6SBN60VT'), e = glassProductByCode('6SBN60'), st = glassProductByCode('6CLEAR');
      const a = salesGlassMeta(vt), b = salesGlassMeta(e), c = salesGlassMeta(st);
      return [a.indexOf(glassLabel('substrate', vt.substrate)) > 0,
              a.indexOf(glassLabel('coatingFamily', vt.coatingFamily)) > 0,
              a.indexOf(glassLabel('temperMode', 'temper_required')) > 0,
              b.indexOf(glassLabel('temperMode', 'annealed_only')) > 0,
              c.indexOf(glassLabel('stock', 'stocked')) > 0,
              salesGlassMeta(glassProductByCode('3COMFORTSELECT73')).indexOf(glassLabel('stock', 'preorder')) > 0,
              salesGlassMeta(null)];
    }), [true, true, true, true, true, true, '']);

    eq('срок поставки показывается только тому, чего нет на складе', await t.p.evaluate(() => {
      const pre = DB.glassProduct.find(p => !p.stocked);
      DB.glassSheet.push(normalizeGlassSheet({ productCode: pre.code, supplier: 'Vitro Barrie', leadTimeDays: 12, availability: 'order' }));
      DB.glassSheet.push(normalizeGlassSheet({ productCode: '6CLEAR', supplier: 'Vitro Barrie', leadTimeDays: 9, availability: 'stock' }));
      return [salesGlassMeta(pre).indexOf('12 d') > 0, salesGlassMeta(glassProductByCode('6CLEAR')).indexOf('9 d') > 0];
    }), [true, false]);

    /* Доменные термины лежат рядом с данными двумя колонками. Русского
       интерфейса больше нет, поэтому читается английская — но вторая колонка
       остаётся на месте: её заполнял пользователь, и стирать её нельзя. */
    eq('термины каталога приходят из данных, а не из словаря', await t.p.evaluate(() => {
      const read = () => [glassLabel('substrate', 'low_iron'), glassLabel('temperMode', 'annealed_only'),
                          glassLabel('stock', 'preorder'), mdUnitName('sqft')];
      const v = read();
      return [v.some(x => /[А-Яа-яЁё]/.test(x)), v[3]];
    }), [false, 'sq ft']);
    await t.c.close();
  }

  /* --- 5g. Два шага выбора: покрытие → на каком стекле ------------------
     Каталог держит одну строку на пару «покрытие × базовое стекло», и Vitro
     6 мм Low-E — это 92 строки. Одним списком их выбирать нельзя; у самого
     поставщика тот же выбор сделан двумя шагами, и здесь так же. */
  {
    console.log('Покрытие → базовое стекло');
    let t = await page();

    /* Отдельных колонок под покрытие и базу в выгрузке нет — разбирается имя,
       по тем правилам, по которым имена и написаны. */
    eq('имя каталога разбирается на покрытие и базовое стекло', await t.p.evaluate(() => {
      const parts = code => { const p = glassProductByCode(code); return [glassCoatingName(p), glassBaseName(p)]; };
      return [parts('6SBN60VT-ACU'), parts('6SBN70-OBL'), parts('6Q180'),
              parts('6ECLIPSEADVANTAGEPARC'), parts('6ECLIPSEADVANTAGEARCT')];
    }), [['Solarban 60', 'Acuity'], ['Solarban 70', 'Optiblue (Solarban z75)'], ['LoE 180', 'Clear'],
         ['Eclipse Advantage +', 'Arctic Blue'], ['Eclipse Advantage', 'Arctic Blue']]);

    eq('92 позиции Vitro 6 мм Low-E стали 15 покрытиями', await t.p.evaluate(() => {
      const pane = { manufacturer: 'Vitro', thicknessMm: 6, visionType: 'lowe', glassProductId: '' };
      return [salesGlassCandidates(pane).length, salesGlassCoatings(pane).length,
              salesGlassVariants(pane, 'Solarban 60').length];
    }), [92, 15, 13]);

    eq('покрытия идут склад → предзаказ, а не просто по алфавиту', await t.p.evaluate(() => {
      const pane = { manufacturer: 'Vitro', thicknessMm: 6, visionType: 'lowe', glassProductId: '' };
      const coatings = salesGlassCoatings(pane), firstPreorder = coatings.findIndex(c => !salesGlassCoatingHasStock(pane, c));
      return [coatings.slice(0, 2), firstPreorder,
              coatings.slice(0, firstPreorder).every(c => salesGlassCoatingHasStock(pane, c)),
              coatings.slice(firstPreorder).every(c => !salesGlassCoatingHasStock(pane, c)),
              glassProductByCode('6SBN70GLASS').stocked];
    }), [['Solarban 60', 'Solarban 70'], 2, true, true, true]);

    eq('новый Lite сразу выбирает Clear', await t.p.evaluate(() => {
      const pane = salesDefaultPane(0), glass = glassProductById(pane.glassProductId);
      return [glass.code, glass.name, pane.laminated.outer.glassProductId,
              pane.laminated.inner.glassProductId];
    }), ['6CLEAR', 'Clear 6mm', 'GL-6CLEAR', 'GL-6CLEAR']);

    eq('обычное стекло идёт Clear → склад → предзаказ', await t.p.evaluate(() => {
      const pane = { manufacturer: 'Vitro', thicknessMm: 6, visionType: 'uncoated', glassProductId: '' };
      const rows = salesGlassCandidates(pane), firstPreorder = rows.findIndex(g => !g.stocked);
      const stockedNames = rows.slice(1, firstPreorder).map(g => g.name);
      const preorderNames = rows.slice(firstPreorder).map(g => g.name);
      const alpha = names => names.slice().sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true }));
      return [rows[0].code, firstPreorder > 1,
              rows.slice(1, firstPreorder).every(g => g.stocked === true),
              rows.slice(firstPreorder).every(g => g.stocked !== true),
              stockedNames.join('|') === alpha(stockedNames).join('|'),
              preorderNames.join('|') === alpha(preorderNames).join('|')];
    }), ['6CLEAR', true, true, true, true, true]);

    eq('после смены типа покрытие тоже стартует с Clear', await t.p.evaluate(() => {
      tab = 'sales'; subtab = null; render(); salesOrderNew();
      salesPaneSetVisionType(0, 'lowe');
      const glass = glassProductById(salesCurrentMakeup().panes[0].glassProductId);
      const rows = salesGlassVariants(salesCurrentMakeup().panes[0], glassCoatingName(glass));
      const html = salesVisionFieldsSafe(salesCurrentMakeup().panes[0], 0);
      return [glassCoatingName(glass), glassBaseName(glass), glass.stocked,
              glassBaseName(rows[0]), rows[0].id === glass.id,
              html.indexOf('BirdSmart (1) Solarban 65 (2) · '+glassLabel('stock', 'preorder')) > 0];
    }), ['Solarban 60', 'Clear', true, 'Clear', true, true]);

    /* «Solarban 60 on Clear» заведена и закаливаемой, и незакаливаемой — в
       списке вариантов это обязано быть видно, иначе две одинаковые строки. */
    eq('пара по закалке различима в списке вариантов', await t.p.evaluate(() => {
      const pane = { manufacturer: 'Vitro', thicknessMm: 6, visionType: 'lowe', glassProductId: '' };
      const rows = salesGlassVariants(pane, 'Solarban 60').filter(g => glassBaseName(g) === 'Clear');
      const labels = rows.map(salesGlassVariantLabel).sort();
      return [rows.length, labels[0] !== labels[1],
              labels.join(' | ').indexOf(glassLabel('temperMode', 'temper_required')) >= 0];
    }), [2, true, true]);

    /* Короткий код остаётся в шапке Lite и в коде makeup; в подписи выбора его
       нет — там он только мешал читать имя. */
    eq('короткого кода в подписи выбора нет', await t.p.evaluate(() => {
      const labels = html => [...html.matchAll(/>([^<>]*)<\/option>/g)].map(m => m[1]).join(' | ');
      const pane = { manufacturer: 'Vitro', thicknessMm: 6, visionType: 'lowe', glassProductId: '' };
      const coated = labels(salesGlassVariantOptions(salesGlassVariants(pane, 'Solarban 60'), ''));
      const plain = labels(salesGlassProductOptions(salesGlassCandidates({ manufacturer: 'Vitro', thicknessMm: 6, visionType: 'uncoated' }), ''));
      return [coated.indexOf('6SBN60') < 0, plain.indexOf('6CLEAR') < 0, coated.indexOf('Acuity') > 0];
    }), [true, true, true]);
    await t.c.close();

    /* Шаг покрытия есть только у покрытого стекла: у непокрытого он был бы
       пустой формальностью — там выбирают само стекло. */
    t = await page();
    eq('шаг покрытия появляется только у покрытого стекла', await t.p.evaluate(() => {
      tab = 'sales'; subtab = null; render(); salesOrderNew();
      const p = salesCurrentMakeup().panes[0];
      p.category = 'vision'; p.manufacturer = 'Vitro'; p.thicknessMm = 6; p.visionType = 'lowe';
      p.glassProductId = glassProductByCode('6SBN60VT-ACU').id;
      const coated = salesVisionFieldsSafe(p, 0);
      p.visionType = 'uncoated'; p.glassProductId = glassProductByCode('6CLEAR').id;
      const plain = salesVisionFieldsSafe(p, 0);
      return [coated.indexOf('Selected Coating') > 0, coated.indexOf('On Glass') > 0,
              plain.indexOf('Selected Coating') < 0, plain.indexOf('>Glass<') > 0];
    }), [true, true, true, true]);

    /* Порядок полей стекла (владелец, 29.10.2026, пункт 10 плана v1.16):
       Manufacturer → Thickness → Type → Glass → Heat Treatment → Price · sq ft
       в каждом лайте — Vision, Spandrel, обе плиты ламината; Tab идёт тем же
       порядком (DOM), выбранное в полях — на своих местах. */
    eq('порядок полей стекла: Type перед Glass во всех лайтах, значения на своих полях', await t.p.evaluate(() => {
      tab = 'sales'; subtab = null; salesOrderNew(); salesSetUnitType('triple');
      salesSetPaneCategory(1, 'spandrel'); salesSetPaneCategory(2, 'laminated'); soExpandAll = true; render();
      const grids = [...document.querySelectorAll('.mu-field-grid-6')];
      const labels = grids.map(g => [...g.children].map(c => c.querySelector('label').textContent.trim()));
      const p = salesCurrentMakeup().panes[0], vision = grids[0].children, tabbable = [...grids[0].querySelectorAll('select,input')];
      soExpandAll = false;
      return { grids: grids.length, labels, values: [vision[2].querySelector('select').value === p.visionType, vision[3].querySelector('select').value === p.glassProductId],
        tab: tabbable.map(x => x.closest('.mu-field-grid-6>div').querySelector('label').textContent.trim()) };
    }), { grids: 4, labels: [
      ['Manufacturer', 'Thickness', 'Type', 'Glass', 'Heat Treatment', 'Price · sq ft'],
      ['Manufacturer', 'Thickness', 'Type', 'Base Glass', 'Heat Treatment', 'Price · sq ft'],
      ['Manufacturer', 'Thickness', 'Type', 'Glass', 'Heat Treatment', 'Price · sq ft'],
      ['Manufacturer', 'Thickness', 'Type', 'Glass', 'Heat Treatment', 'Price · sq ft']],
      values: [true, true], tab: ['Manufacturer', 'Thickness', 'Type', 'Glass', 'Heat Treatment', 'Price · sq ft'] });

    /* Смена покрытия переносит базовое стекло: человек выбрал Azuria и на
       новом покрытии ждёт ту же Azuria, а не первую строку списка. */
    eq('смена покрытия в интерфейсе переносит базовое стекло', await t.p.evaluate(() => {
      tab = 'sales'; subtab = null; render(); salesOrderNew();
      const p = salesCurrentMakeup().panes[0];
      p.category = 'vision'; p.manufacturer = 'Vitro'; p.thicknessMm = 6; p.visionType = 'lowe';
      salesPaneSetProduct(0, glassProductByCode('6SBN60VT-AZ').id);
      soOpenSectionKey = 'lite-0'; render();
      const before = glassProductById(salesCurrentMakeup().panes[0].glassProductId).code;
      const sel = document.querySelectorAll('.mu-coating-grid select')[0];
      sel.value = 'Solarban 90';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      const after = glassProductById(salesCurrentMakeup().panes[0].glassProductId);
      return [before, after.code, glassBaseName(after)];
    }), ['6SBN60VT-AZ', '6SBN90-AZ', 'Azuria']);

    /* `allowed_surfaces` каталога наконец доехало до кнопок: напыление живёт
       на #2 снаружи. Но выбор не запирается — вторая кнопка нажимаема. */
    eq('напыление ставится на #2, а несходящийся каталог ничего не запирает', await t.p.evaluate(() => {
      const p = salesCurrentMakeup().panes[0];
      p.visionType = 'lowe'; p.coatingSurface = 1;
      salesPaneSetProduct(0, glassProductByCode('6SBN60VT-ACU').id);
      const html = salesCoatingSurfaceSelector(p, 0);
      const inner = DB.glassProduct.find(g => g.exposureRule === 'interior_only' && g.thicknessMm === 6);
      p.manufacturer = inner.manufacturer;
      salesPaneSetProduct(0, inner.id);
      const free = salesCoatingSurfaceSelector(p, 0);
      return [p.coatingSurface === 2 || salesAllowedCoatingSurfaces(p, 0).join() === '1,2',
              html.indexOf('default #2') > 0, html.indexOf('off-catalog') > 0,
              inner.allowedSurfaces, free.indexOf('off-catalog') < 0];
    }), [true, true, true, [4], true]);
    await t.c.close();
  }

  /* --- 5h. Cutout: одна категория и справочник фурнитуры -------------
     Владелец 31 августа 2026: «давай сделаем это одной категорией Cutout» и
     «hole тоже туда». Проверяем не оформление, а то, ради чего категорию не
     свели плоским списком: половина элементов меняет файл раскроя, половина
     нет, и это должно быть видно на каждой карточке. */
  {
    console.log('Cutout · справочник фурнитуры');
    let t = await page();
    eq('справочник фурнитуры засевается один раз: удалённая заводская строка не возвращается', await t.p.evaluate(() => {
      const seeded={kinds:DB.hardwareKind.map(k=>k.code),hinge:hardwareModelsFor('hinge').filter(m=>!m.maker).map(m=>m.name),crl:hardwareModelsFor('hinge').filter(m=>m.maker==='CRL'&&m.cutout).length,seed:DB.hardwareSeed};
      DB.hardwareModel=DB.hardwareModel.filter(m=>m.id!=='hw-clamp-scu4');
      DB.hardwareKind.push(normalizeHardwareKind({code:'pivot',name:'Пивот',nameEn:'Pivot',short:'PVT'}));
      DB.hardwareModel.push(normalizeHardwareModel({id:'own-1',kind:'pivot',name:'Мой пивот'}));
      normalizeHardwareCatalog();
      const afterDelete={scu4:!!hardwareModelById('hw-clamp-scu4'),ownKind:!!hardwareKindRow('pivot'),ownModel:!!hardwareModelById('own-1')};
      /* подъём версии — единственный случай, когда заводские строки приезжают снова */
      DB.hardwareSeed=0;normalizeHardwareCatalog();
      return {seeded,afterDelete,afterBump:!!hardwareModelById('hw-clamp-scu4'),ownSurvivedBump:!!hardwareModelById('own-1')};
    }), {
      /* С 09.12.2026 (v5.382, засев 3) ещё 28 петель CRL с вырезами — test/hardware-cutouts.js. */
      seeded:{kinds:['hinge','clamp','patch'],hinge:['Geneva 135 / 45','Geneva 180','Geneva 37','Geneva 90','Vienna 135 / 45','Vienna 180','Vienna 37','Vienna 90'],crl:28,seed:3},
      afterDelete:{scu4:false,ownKind:true,ownModel:true},afterBump:true,ownSurvivedBump:true});
    eq('битая строка справочника отбрасывается, модель без вида остаётся видимой', await t.p.evaluate(() => {
      DB.hardwareKind=DB.hardwareKind.concat([{code:'ПЕТЛЯ',name:'x',nameEn:'x'},{code:'ok-kind',name:'',nameEn:''}]);
      DB.hardwareModel=DB.hardwareModel.concat([{id:'no-name',kind:'hinge',name:''},{id:'orphan',kind:'ghost',name:'Ghost'}]);
      normalizeHardwareCatalog();
      return {badCode:!!hardwareKindRow('петля'),noName:!!hardwareKindRow('ok-kind'),
        noModelName:!!hardwareModelById('no-name'),orphan:!!hardwareModelById('orphan'),orphanKind:!!hardwareKindRow('ghost')};
    }), {badCode:false,noName:false,noModelName:false,orphan:true,orphanKind:false});
    await t.c.close();

    t = await page();
    /* Единственный аккордеон Fabrication — раскладка (с 27.09.2026 она здесь, а не в Designer). */
    eq('Cutout — одна категория с двумя подписанными группами и меткой на карточке', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='20';sDraft.h='40';
      sDraft.manufacturingItems=[
        shapeNormalizeManufacturingItem({id:'m1',type:'hinge',edge:'left',distance:6,modelId:'hw-hinge-vienna-180',model:'Vienna 180'}),
        shapeNormalizeManufacturingItem({id:'m2',type:'hole',x:3,y:8,diameter:'3/4',hRef:'left',vRef:'bottom'})];
      sDraft.features=[newShapeFeature('cutout',shapeDraftGeometry())];
      sWorkspaceTab='cutout';sManufacturingSelected='m1';render();
      const root=document.getElementById('app');
      const kinds=[...root.querySelectorAll('.shape-cut-group.marks .shape-mi-toolbar button')].map(b=>b.textContent.trim());
      /* Поля места — выше модели (11.12.2026): модель — свой select в строке Model. */
      const model=root.querySelector('.shape-mi-card.expanded .shape-hw-modelrow select');
      const marker=[...root.querySelectorAll('.shape-mi-marker text')].map(x=>x.textContent).join(' | ');
      const out={accordions:[...root.querySelectorAll('.shape-accordion-head b')].map(x=>x.textContent),
        cutout:root.querySelectorAll('.shape-cutout-workspace').length,
        groups:[...root.querySelectorAll('.shape-cut-group-head b')].map(x=>x.textContent),
        flags:{draw:root.querySelectorAll('.shape-cut-flag.draw').length,cut:root.querySelectorAll('.shape-cut-flag.cut').length},
        kinds:kinds,
        modelOptions:model?[...model.options].map(o=>o.textContent).filter(x=>!/^(GEN|PIN|VIE)\d/.test(x)):[],crlOptions:model?[...model.options].filter(o=>/^(GEN|PIN|VIE)\d/.test(o.textContent)).length:0,
        markerHasModel:marker.indexOf('VIE180')>=0};
      sEdit=null;sDraft=null;render();return out;
    /* Двух секций больше нет: «Manufacturing items» и «Geometry modifiers» сведены
       в одну категорию Cutout. Язык интерфейса по умолчанию английский. */
    }), {accordions:['Muntin bar'],cutout:1,
      groups:['Does not change the cut','Changes the cutting shape'],flags:{draw:2,cut:1},
      /* Зеркальные позиции заведены 10 сентября 2026 по решению владельца:
         «добавь в раздел Fabrication, пусть работают как сандбласт». */
      kinds:['+ Hole','+ Hinge','+ Clamp','+ Patch','+ Stamp','+ Sandblast','+ Mirror backer','+ Mirror sealant'],
      modelOptions:['— not selected —','Geneva 135 / 45','Geneva 180','Geneva 37','Geneva 90','Vienna 135 / 45','Vienna 180','Vienna 37','Vienna 90','Own model'],crlOptions:28,
      markerHasModel:true});
    eq('Библиотека Hole выбирает Single / Double / Triple, C-C двигаются, подсказки скрыты', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='20';sDraft.h='40';
      const item=shapeNormalizeManufacturingItem({id:'pair-ui',type:'hole',x:5,y:7,diameter:'3/4',hRef:'left',vRef:'bottom',count:2,spacing:'2 1/8',axis:'horizontal'});sDraft.manufacturingItems=[item];sWorkspaceTab='cutout';sManufacturingSelected=item.id;render();
      const card=document.querySelector('.shape-mi-card.expanded'),selects=[...card.querySelectorAll('select')],marker=document.querySelector('.shape-mi-marker.hole');
      const cLine=marker.querySelector('.shape-hole-pair-dim .shape-mi-prod-dims>line'),before=cLine&&cLine.getAttribute('y1');shapeNudgeDim(item.id,'c',2);const markerAfter=document.querySelector('.shape-mi-marker.hole'),after=markerAfter.querySelector('.shape-hole-pair-dim .shape-mi-prod-dims>line').getAttribute('y1'),cardAfter=document.querySelector('.shape-mi-card.expanded');
      const initial={title:(cardAfter.querySelector('.shape-mi-card-toggle b')||{}).textContent||'',short:(cardAfter.querySelector('.shape-mi-kind')||{}).textContent||'',types:[...cardAfter.querySelectorAll('.shape-hole-library-fields select')[0].options].map(o=>o.textContent.trim()),axes:[...cardAfter.querySelectorAll('.shape-hole-library-fields select')[1].options].map(o=>o.textContent.trim()),circles:markerAfter.querySelectorAll(':scope>circle').length,c2c:[...markerAfter.querySelectorAll('.shape-hole-pair-dim text')].some(x=>x.textContent.trim()==='2 1/8'),services:shapeDerivedServices().rows.map(x=>[x.label,x.qty]),diameterFont:getComputedStyle(markerAfter.querySelector(':scope>text')).fontSize,positionFont:getComputedStyle(markerAfter.querySelector('.shape-mi-prod-dims text')).fontSize,cControl:shapeDimOffset(sDraft,item.id,'c'),cMoved:before!==after,controls:[...document.querySelectorAll('.shape-dim-control>span')].map(x=>x.textContent.trim()),helperVisible:[...document.querySelectorAll('.shape-cut-group .shape-mi-card-body small,.shape-cut-group-head>small')].some(x=>getComputedStyle(x).display!=='none'),toolbarHints:document.querySelectorAll('.shape-mi-toolbar>span').length};
      shapeSetHoleAxis(item.id,'vertical');shapeSetHoleSpacing(item.id,'3 1/16');
      const changed={axis:item.axis,spacing:item.spacing,centers:shapeHoleCenters(item),circles:document.querySelectorAll('.shape-mi-marker.hole>circle').length,c2c:[...document.querySelectorAll('.shape-mi-marker.hole .shape-hole-pair-dim text')].some(x=>x.textContent.trim()==='3 1/16')};
      shapeSetHoleCount(item.id,3);shapeSetHoleTripleSpacing(item.id,'v','3 1/8');shapeSetHoleTripleSpacing(item.id,'h','2 1/4');shapeSetHoleTripleDirection(item.id,'left');shapeNudgeDim(item.id,'cv',2);shapeNudgeDim(item.id,'ch',-1);
      const tripleCard=document.querySelector('.shape-mi-card.expanded'),tripleMarker=document.querySelector('.shape-mi-marker.hole'),triple={title:(tripleCard.querySelector('.shape-mi-card-toggle b')||{}).textContent||'',short:(tripleCard.querySelector('.shape-mi-kind')||{}).textContent||'',centers:shapeHoleCenters(item),circles:tripleMarker.querySelectorAll(':scope>circle').length,labels:[...tripleMarker.querySelectorAll('.shape-hole-pair-dim text')].map(x=>x.textContent.trim()),services:shapeDerivedServices().rows.map(x=>[x.label,x.qty]),controls:[...tripleCard.querySelectorAll('.shape-dim-control>span')].map(x=>x.textContent.trim()),offsets:[shapeDimOffset(sDraft,item.id,'cv'),shapeDimOffset(sDraft,item.id,'ch')],staleC:!!(sDraft.dims[item.id]&&sDraft.dims[item.id].c)};
      const svg=document.querySelector('#shapeLivePreview svg'),edgeLabels=[...svg.querySelectorAll('.shape-edge-label-outside,.shape-inch-edge-length')],contour=[...svg.querySelectorAll('line')].filter(x=>Object.values(SHAPE_EDGE_HEX).includes(x.getAttribute('stroke'))),xs=contour.flatMap(x=>[+x.getAttribute('x1'),+x.getAttribute('x2')]),ys=contour.flatMap(x=>[+x.getAttribute('y1'),+x.getAttribute('y2')]),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
      const outside=edgeLabels.every(t=>{const e=contour.find(x=>x.getAttribute('stroke')===SHAPE_EDGE_HEX[t.dataset.edgeId]),mx=(+e.getAttribute('x1')+ +e.getAttribute('x2'))/2,my=(+e.getAttribute('y1')+ +e.getAttribute('y2'))/2,tx=+t.getAttribute('x'),ty=+t.getAttribute('y');return (tx-mx)*(mx-cx)+(ty-my)*(my-cy)>0;});
      const drawing={noInch:!svg.textContent.includes('″'),noInternalCodes:triple.labels.every(x=>!/[VH]|C-C/.test(x)),edgeLabels:edgeLabels.map(x=>x.textContent.trim()),outside};
      sEdit=null;sDraft=null;render();return {initial,changed,triple,drawing};
    }), {initial:{title:'Hole Double',short:'HOL2',types:['Hole Single','Hole Double','Hole Triple','Hole Row'],axes:['Horizontal →','Vertical ↑'],circles:2,c2c:true,services:[['Hole 1/2″–1″',2]],diameterFont:'14px',positionFont:'14px',cControl:2,cMoved:true,controls:['Horizontal','Vertical','C-C'],helperVisible:false,toolbarHints:0},changed:{axis:'vertical',spacing:3.0625,centers:[[5,7],[5,10.0625]],circles:2,c2c:true},triple:{title:'Hole Triple',short:'HOL3',centers:[[5,7],[5,10.125],[2.75,10.125]],circles:3,labels:['3 1/8','2 1/4'],services:[['Hole 1/2″–1″',3]],controls:['Horizontal','Vertical','Vertical C-C','Horizontal C-C'],offsets:[2,-1],staleC:false},drawing:{noInch:true,noInternalCodes:true,edgeLabels:['40','20','40','20'],outside:true}});
    /* A5 плана 15.12 (заметка 88697): отверстия в ряд — Hole Row: сколько, направление, шаг; у тройки — подсказка.
       Счёт услуг — по числу отверстий, на чертеже один размер «шагов × шаг». */
    eq('A5: Hole Row — N отверстий в ряд, шаг, направление; услуга по числу; размер «5 × 2»; за стекло не выходит', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';
      const item=shapeNormalizeManufacturingItem({id:'row-ui',type:'hole',x:4,y:5,diameter:'1/2',hRef:'left',vRef:'bottom',count:3,verticalSpacing:2,horizontalSpacing:2});
      sDraft.manufacturingItems=[item];sWorkspaceTab='cutout';sManufacturingSelected=item.id;render();
      const hint=/Hole Row/.test(document.querySelector('.shape-mi-card.expanded .shape-hole-row-hint').textContent);
      shapeSetHoleCount(item.id,'row');const n=document.querySelector('[data-hole-row-count]');n.value='6';n.dispatchEvent(new Event('change',{bubbles:true}));
      const it=sDraft.manufacturingItems[0],card=document.querySelector('.shape-mi-card.expanded');
      const r={title:(card.querySelector('.shape-mi-card-toggle b')||{}).textContent||'',short:(card.querySelector('.shape-mi-kind')||{}).textContent||'',
        centers:shapeHoleCenters(it).map(c=>c.join(',')).join(' '),circles:document.querySelectorAll('.shape-mi-marker.hole>circle').length,
        services:shapeDerivedServices().rows.map(x=>x.qty),
        cc:[...document.querySelectorAll('.shape-mi-marker.hole .shape-hole-pair-dim text')].map(x=>x.textContent.trim())};
      let said='';const A=window.alert;window.alert=m=>{said=m;};shapeSetHoleRowCount(item.id,'30');r.big=[said,shapeHoleCount(sDraft.manufacturingItems[0])];window.alert=A;
      shapeSetHoleAxis(item.id,'vertical');r.up=shapeHoleCenters(sDraft.manufacturingItems[0]).pop().join(',');
      r.valid=ShapeModule.compute(normalizeShapeDef(sDraft)).valid;
      sEdit=null;sDraft=null;sManufacturingSelected=null;render();return Object.assign({hint},r);
    }), {hint:true,title:'Hole Row',short:'HROW',centers:'4,5 6,5 8,5 10,5 12,5 14,5',circles:6,services:[6],cc:['5 × 2'],big:['A hole row has 2 to 24 holes.',6],up:'4,15',valid:true});
    /* Заготовка при дропе. Владелец: «отступ 3 по горизонтали, у двойного между
       отверстиями 6, у тройного 6 по вертикали и 12 по горизонтали». Высота —
       по месту дропа, горизонталь — со стандартного отступа от ближнего края. */
    eq('дроп отверстия приходит с заготовкой 3 / 6 / 6 × 12', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sWorkspaceTab='cutout';sView='production';render();
      /* Клик по чертежу: считаем экранную точку обратным ходом того же преобразования. */
      const drop=(x,y)=>{
        const svg=document.querySelector('.shape-drawn-production-interactive'),T=shapeDrawnPreviewTransform(shapeDraftResult()),r=svg.getBoundingClientRect();
        const vx=T.x0+(x-T.b.minX)*T.sc,vy=T.y0+T.dh-(y-T.b.minY)*T.sc;
        shapePlaceManufacturingFromEvent({clientX:r.left+vx*r.width/T.vw,clientY:r.top+vy*r.height/T.vh},svg);
      };
      const last=()=>{const i=shapeManufacturingItems()[shapeManufacturingItems().length-1],p=shapeManufacturingHolePosition(i);
        return {hRef:p.hRef,h:p.hDistance,v:p.vDistance,centers:shapeHoleCenters(i),dia:i.diameter};};
      shapeStartManufacturingPlacement('hole',1);drop(11,20);const single=last();
      shapeStartManufacturingPlacement('hole',2);drop(9,8);const double=last();
      shapeStartManufacturingPlacement('hole',3);drop(10,14);const triple=last();
      /* Тот же дроп справа от середины отсчитывает свои 3″ от правого края. */
      shapeStartManufacturingPlacement('hole',1);drop(40,6);const right=last();
      /* Перенос уже поставленного отверстия заготовку НЕ применяет: там место решает клик. */
      const moved=shapeManufacturingItems()[0];shapeMoveManufacturingItem(moved.id);drop(17,25);
      const afterMove=shapeManufacturingHolePosition(shapeManufacturingItemById(moved.id));
      /* Оформление размера: стрелка и стоп-рыска на каждом конце, между ними
         НИЧЕГО. Выносных линий нет вовсе — владелец 1 сентября: «не нужен
         лабиринт из полос, нужно начало и конец». */
      const svg=document.querySelector('.shape-drawn-production-interactive');
      const chain=svg.querySelector('.shape-hole-pair-dim .shape-mi-prod-dims');
      const style={ticks:chain.querySelectorAll('.shape-dim-tick').length===2,
        guides:svg.querySelectorAll('.shape-mi-prod-guide').length,
        arrows:!!chain.querySelector('line[marker-start][marker-end]')};
      const out={single,double,triple,right,move:{h:afterMove.hDistance,v:afterMove.vDistance},style};
      sEdit=null;sDraft=null;render();return out;
      /* v — расстояние до БЛИЖНЕГО горизонтального края, поэтому дроп на высоте 20
         при высоте стекла 36 читается как 16 от верха. Само место дропа видно в centers. */
    }), {single:{hRef:'left',h:3,v:16,centers:[[3,20]],dia:'1/2'},
      double:{hRef:'left',h:3,v:8,centers:[[3,8],[9,8]],dia:'1/2'},
      triple:{hRef:'left',h:3,v:14,centers:[[3,14],[3,20],[15,20]],dia:'1/2'},
      right:{hRef:'right',h:3,v:6,centers:[[45,6]],dia:'1/2'},
      move:{h:17,v:11},style:{ticks:true,guides:0,arrows:true}});
    /* Новый штамп — у нижнего правого угла, но вся надпись на стекле с запасом
       1″ (25.11.2026): прежняя точка 46, 2 на стекле 48 × 36 оставляла правый
       край надписи за кромкой. */
    eq('бесплатный Stamp в Cutout выбирает тип и двигается от четырёх краёв на сетке 1/16', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sWorkspaceTab='cutout';render();
      addShapeFeature('stamp');
      const f=sDraft.features.find(x=>x.type==='stamp'),index=sDraft.features.indexOf(f),initial={x:f.x,y:f.y,h:shapeDimRef(sDraft,f.id,'h',''),v:shapeDimRef(sDraft,f.id,'v','')};
      const root=document.getElementById('app'),typeSelect=root.querySelector('.shape-stamp-card select'),options=[...typeSelect.options].map(o=>o.textContent.trim());
      setShapeStampType(index,'HS Stamp');shapeSetDimRef(f.id,'h','left');shapeSetStampDistance(index,'h','3 1/16');shapeSetDimRef(f.id,'v','top');shapeSetStampDistance(index,'v','1 7/8');
      const r=ShapeModule.compute(sDraft),svg=shapeDrawnProductionSvg(r,false),services=shapeDerivedServices();
      const out={initial,options,stored:{x:f.x,y:f.y,text:f.text},point:r.featureGeometry.stamps[0].point,
        cardInMarks:!!document.querySelector('.shape-cut-group.marks .shape-stamp-card'),cardInCuts:!!document.querySelector('.shape-cut-group.cuts .shape-stamp-card'),
        free:(document.querySelector('.shape-service-summary strong')||{}).textContent||'',services:services.rows,
        drawing:svg.includes('shape-temper-stamp')&&svg.includes('HS Stamp')&&svg.includes('3 1/16')&&svg.includes('1 7/8')&&!svg.includes('″'),
        machine:JSON.stringify(ShapeModule.machinePayload(r)).includes('HS Stamp')};
      setShapeStampType(index,'OWN Stamp');
      out.ownField=!!document.querySelector('.shape-stamp-card input[placeholder="Enter stamp text"]');
      setShapeFeatureAndRender(index,'text','ACME GLASS');
      const ownResult=ShapeModule.compute(sDraft),ownSvg=shapeDrawnProductionSvg(ownResult,false);
      out.own={type:f.stampType,text:f.text,drawing:ownSvg.includes('ACME GLASS'),card:(document.querySelector('.shape-stamp-card b')||{}).textContent||''};
      const stampId=f.id;removeShapeFeature(index);out.deletePrunesDims=!sDraft.dims[stampId];
      sEdit=null;sDraft=null;render();return out;
    }), {initial:{x:'43 3/16',y:'2 3/4',h:'right',v:'bottom'},options:['Temp Stamp','HS Stamp','Lami Stamp','OWN Stamp'],stored:{x:'3 1/16',y:'34 1/8',text:'HS Stamp'},point:[3.0625,34.125],cardInMarks:true,cardInCuts:false,free:'FREE',services:[],drawing:true,machine:false,ownField:true,own:{type:'OWN Stamp',text:'ACME GLASS',drawing:true,card:'ACME GLASS'},deletePrunesDims:true});
    eq('Sandblast появляется в центре, выбирает Full/Pattern и Front/Back и двигается на 1/16', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sWorkspaceTab='cutout';render();
      addShapeFeature('sandblast');
      const f=sDraft.features.find(x=>x.type==='sandblast'),index=sDraft.features.indexOf(f),initial={x:f.x,y:f.y,h:shapeDimRef(sDraft,f.id,'h',''),v:shapeDimRef(sDraft,f.id,'v','')};
      const card=document.querySelector('.shape-sandblast-card'),selects=[...card.querySelectorAll('select')],coverage=[...selects[0].options].map(o=>o.textContent.trim()),sides=[...selects[1].options].map(o=>o.textContent.trim());
      ['h','v'].forEach(a=>shapeFabDimToggle(f.id,a));setShapeFeatureAndRender(index,'coverage','pattern');setShapeFeatureAndRender(index,'side','back');shapeSetDimRef(f.id,'h','right');shapeSetSandblastDistance(index,'h','5');shapeSetDimRef(f.id,'v','top');shapeSetSandblastDistance(index,'v','6');
      const r=ShapeModule.compute(sDraft),svg=shapeDrawnProductionSvg(r,false),services=shapeDerivedServices(),payload=ShapeModule.machinePayload(r);
      const out={initial,coverage,sides,stored:{x:f.x,y:f.y,coverage:f.coverage,side:f.side},point:r.featureGeometry.sandblasts[0].point,
        cardInMarks:!!document.querySelector('.shape-cut-group.marks .shape-sandblast-card'),cardInCuts:!!document.querySelector('.shape-cut-group.cuts .shape-sandblast-card'),
        service:services.rows.map(x=>[x.label,x.qty]),drawing:svg.includes('SANDBLAST · BACK')&&svg.includes('>PATTERN<')&&svg.includes('>5<')&&svg.includes('>6<')&&!svg.includes('″'),
        requirement:r.requirements.filter(q=>q.stationClass==='SAND').map(q=>q.operation),machine:JSON.stringify(payload).includes('SANDBLAST')};
      const id=f.id;removeShapeFeature(index);out.deletePrunesDims=!sDraft.dims[id];sEdit=null;sDraft=null;render();return out;
    }), {initial:{x:'24',y:'18',h:'left',v:'bottom'},coverage:['Full covered','Pattern'],sides:['Front','Back'],stored:{x:'43',y:'30',coverage:'pattern',side:'back'},point:[43,30],cardInMarks:true,cardInCuts:false,service:[['Sandblast · Pattern · Back',1]],drawing:true,requirement:['Sandblast · Pattern · Back'],machine:false,deletePrunesDims:true});
    eq('выбранная модель видна и после того, как её выключили или удалили из справочника', await t.p.evaluate(() => {
      function field(){const c=document.querySelector('.shape-mi-card.expanded');const sel=c.querySelector('.shape-hw-modelrow select'),lab=sel.closest('label');
        return {selected:sel.options[sel.selectedIndex].textContent,note:lab.querySelector('small').textContent};}
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='20';sDraft.h='40';
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'a',type:'hinge',edge:'left',distance:4,modelId:'hw-hinge-vienna-180',model:'Vienna 180'})];
      sWorkspaceTab='cutout';sManufacturingSelected='a';render();const listed=field();
      hardwareModelById('hw-hinge-vienna-180').active=false;render();const off=field();
      DB.hardwareModel=DB.hardwareModel.filter(m=>m.id!=='hw-hinge-vienna-180');render();const gone=field();
      sEdit=null;sDraft=null;render();return {listed,off,gone};
    }), {listed:{selected:'Vienna 180',note:'from the hardware catalog'},
      off:{selected:'Vienna 180',note:'this model is switched off in the catalog'},
      gone:{selected:'Vienna 180',note:'this model is not in the catalog'}});
    eq('у фигуры из DXF в категории только метки: своей геометрии в ERP нет', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');
      sDraft.source={kind:'dxf',fileName:'d.dxf',fileSize:900,uploadedAt:'2026-08-31T10:00:00.000Z',note:'',preview:{units:'in',points:[[0,0],[20,0],[20,40],[0,40]],width16:320,height16:640}};
      sDraft.w='20';sDraft.h='40';sDraft.thickness='10';
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'d1',type:'patch',edgeId:'seg1',distance:4,modelId:'hw-patch-ph20',model:'PH20'})];
      sWorkspaceTab='cutout';sManufacturingSelected='d1';render();
      const root=document.getElementById('app');
      const out={cutout:root.querySelectorAll('.shape-cutout-workspace').length,
        marks:root.querySelectorAll('.shape-cut-group.marks').length,
        cuts:root.querySelectorAll('.shape-cut-group.cuts').length,
        kind:(root.querySelector('.shape-mi-kind')||{}).textContent,
        title:(root.querySelector('.shape-mi-card b')||{}).textContent,
        marker:[...root.querySelectorAll('.shape-mi-marker text')].map(x=>x.textContent),
        model:!!root.querySelector('.shape-mi-card.expanded select')};
      /* Привязка вдоль сегмента работает и здесь: seg1 длиной 20″, 4″ от начала
         это 16″ от конца. Сама величина в записи не меняется. */
      shapeSetDimRef('d1','e','end');
      out.fromEnd=[...root.querySelectorAll('.shape-mi-marker text')].map(x=>x.textContent);
      out.stored=sDraft.manufacturingItems[0].distance;
      sEdit=null;sDraft=null;render();return out;
    }), {cutout:1,marks:1,cuts:0,kind:'PATCH',title:'Patch · PH20',marker:['4','PH20'],model:true,
      fromEnd:['16','PH20'],stored:4});
    await t.c.close();

    t = await page();
    /* Geometry/edgework and Cutout are separate working tabs. The drawing is
       persistent: switching the controls must never remove or shrink its DOM. */
    eq('Shape Designer и Cutout разделены, чертёж остаётся на месте', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sView='production';
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'a',type:'clamp',edge:'bottom',distance:44.25})];
      render();
      const left=document.querySelector('.shape-workspace-left').getBoundingClientRect(),right=document.querySelector('.shape-preview-side').getBoundingClientRect();
      const initial={tabs:[...document.querySelectorAll('.shape-workspace-tabs b')].map(x=>x.textContent.trim()),active:document.querySelector('.shape-workspace-tabs .on b').textContent.trim(),designer:document.querySelectorAll('.shape-master-fields').length,cutout:document.querySelectorAll('.shape-cutout-workspace').length,marks:document.querySelectorAll('.shape-mi-marker').length,drawing:document.querySelectorAll('#shapeLivePreview svg').length,mode:document.body.classList.contains('shape-workspace-mode'),chrome:{icons:[...document.querySelectorAll('.nav-item svg')].filter(x=>x.getBoundingClientRect().width>0).length,labelsHidden:[...document.querySelectorAll('.nav-item>span:nth-child(2)')].every(x=>getComputedStyle(x).display==='none'),headerHidden:getComputedStyle(document.querySelector('header')).display==='none',toggle:document.querySelectorAll('.side-toggle').length,bodyOverflow:getComputedStyle(document.body).overflow,leftOverflow:getComputedStyle(document.querySelector('.shape-controls')).overflowY,rightLarger:right.width>left.width},border:{panels:document.querySelectorAll('.shape-prod-border,.shape-prod-cutallow').length,rows:document.querySelectorAll('.shape-border-row,.shape-allow-row').length,duplicates:document.querySelectorAll('.shape-border-chain').length,derivedOverflow:getComputedStyle(document.getElementById('shapeLiveDerived')).overflow},footer:{screen:document.getElementById('shapeLivePreview').textContent.includes('Finished geometry'),file:shapeDrawnProductionSvg(shapeDraftResult(),false).includes('Finished geometry')}};
      setShapeView('cutting');
      const cuttingRows=[...document.querySelectorAll('.shape-border-row')];
      const cutting={panels:document.querySelectorAll('.shape-prod-border,.shape-prod-cutallow').length,borderRows:cuttingRows.length,allowanceRows:document.querySelectorAll('.shape-allow-row').length,oneLine:new Set(cuttingRows.map(x=>Math.round(x.getBoundingClientRect().top))).size===1};
      setShapeView('production');
      setShapeWorkspaceTab('cutout');
      const opened={active:document.querySelector('.shape-workspace-tabs .on b').textContent.trim(),designer:document.querySelectorAll('.shape-master-fields').length,cutout:document.querySelectorAll('.shape-cutout-workspace').length,marks:document.querySelectorAll('.shape-mi-marker').length,drawing:document.querySelectorAll('#shapeLivePreview svg').length};
      sEdit=null;sDraft=null;render();const closed=!document.body.classList.contains('shape-workspace-mode');return {initial,cutting,opened,closed};
    }), {initial:{tabs:['Shape Designer','Fabrication'],active:'Shape Designer',designer:1,cutout:0,marks:1,drawing:1,mode:true,chrome:{icons:13,labelsHidden:false,headerHidden:true,toggle:0,bodyOverflow:'hidden',leftOverflow:'auto',rightLarger:true},border:{panels:0,rows:0,duplicates:0,derivedOverflow:'visible'},footer:{screen:false,file:true}},cutting:{panels:2,borderRows:4,allowanceRows:4,oneLine:true},opened:{active:'Fabrication',designer:0,cutout:1,marks:1,drawing:1},closed:true});

    /* Выбор notch сначала создаёт E/F без размеров. Это нормальное промежуточное
       состояние ввода: Edge processing не должен исчезать из рабочего места.
       Список рёбер сверяем по составу, а не по порядку обхода контура: порядок
       принадлежит геометрическому модулю, экран им не управляет. */
    eq('при выборе notch Edge processing остаётся и обновляется после E/F', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('smart');sDraft.w='48';sDraft.h='36';setShapeC('36');
      setShapeCorner('br','single');
      const waiting={present:document.querySelectorAll('#shapeEdgeworkEditor').length,disabled:document.querySelectorAll('#shapeEdgeworkEditor.shape-edgework-disabled').length,text:document.getElementById('shapeEdgeworkEditor').textContent.includes('Edge processing')};
      sView='cutting';
      setShapeExtra('E','2');setShapeExtra('F','4');
      const ready={present:document.querySelectorAll('#shapeEdgeworkEditor').length,disabled:document.querySelectorAll('#shapeEdgeworkEditor.shape-edgework-disabled').length,edges:shapeGroups().map(x=>x.id).sort(),border:[...document.querySelectorAll('.shape-border-edge>b')].map(x=>x.textContent),post:document.querySelectorAll('.shape-border-row input:disabled').length,label:(document.querySelector('#shapeEdgeworkEditor .shape-accordion-head small')||{}).textContent};
      sEdit=null;sDraft=null;render();return {waiting,ready};
    }), {waiting:{present:1,disabled:1,text:true},ready:{present:1,disabled:0,edges:['A','B','C','D','E','F'],border:['A','B','C','D','E','F'],post:2,label:'6 physical edges · allowance and routing'}});

    /* Экран используется целиком. Меню Glass Farm — узкая полоса иконок с
       подписями (владелец, 1 октября 2026): помещается в экран без прокрутки и
       отдаёт рабочей области почти всю ширину. */
    eq('рабочая область занимает экран, меню помещается без прокрутки', await t.p.evaluate(() => {
      sEdit=null;sDraft=null;tab='dashboard';render();
      const side=document.getElementById('side'),main=document.querySelector('main');
      const wide=Math.round(main.getBoundingClientRect().width);
      return {cap:getComputedStyle(main).maxWidth,sideScroll:side.scrollHeight-side.clientHeight,fillsViewport:wide>innerWidth-100,
        labels:[...side.querySelectorAll('.nav-item')].filter(x=>x.getBoundingClientRect().width>0).map(x=>x.textContent.trim())};
    }), {cap:'none',sideScroll:0,fillsViewport:true,labels:['Sales','Optimize','Production','Shipping','Finance','Purchasing','Inventory','Customers','Reports','Agents','Data','Users','Overview']});
    eq('боковое меню не создаёт горизонтальную прокрутку', await t.p.evaluate(() => {
      const side=document.getElementById('side');render();return {fits:side.scrollWidth<=side.clientWidth};
    }), {fits:true});

    /* Заполнение нотча возвращает ПРОДОЛЖЕНИЕ реальной стороны, а не ребро
       нотча. Пока id брался у снятой кромки, нижняя сторона B выпадала из
       Safety Border как «N/A» и её нельзя было увеличить вручную, а её строку
       занимало ребро F, которого на контуре реза не существует. */
    eq('после нотча Safety Border держит реальные стороны, а B остаётся редактируемым', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('smart');sDraft.w='48';sDraft.h='36';setShapeC('36');
      setShapeCorner('br','single');setShapeExtra('E','2');setShapeExtra('F','4');sView='cutting';render();
      const hull=shapeDraftResult().cutting.edgeIds;
      const rows=[...document.querySelectorAll('.shape-border-row')].map(x=>[x.querySelector('.shape-border-edge>b').textContent,x.querySelector('input').disabled]);
      setShapeSafetyBorderEdge('B','1/2');
      const b=shapeDraftResult().cutting.safetyBorder.edges.find(e=>e.id==='B')||{};
      const out={hull:hull,rows:rows,bottom:{state:b.state,value:b.value}};
      sEdit=null;sDraft=null;render();return out;
    }), {hull:['A','D','C','B'],rows:[['A',false],['B',false],['C',false],['D',false],['E',true],['F',true]],
      bottom:{state:'OVERRIDE',value:.5}});

    /* Владелец: «кладу отверстие на левый край, а меряет от правого». У скошенной
       детали габаритный прямоугольник стоит на ДАЛЬНЕМ углу, и отсчёт от габарита
       давал расстояние до другой стороны стекла. Меряем до самой кромки на уровне
       отверстия, и выноска на чертеже начинается там же. */
    eq('на скошенной фигуре размер идёт от самой кромки, а не от габарита', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('smart');sDraft.w='59 1/8';sDraft.h='22 7/16';setShapeC('22 7/16');
      setShapeSimple('A','out','4');setShapeSimple('A','dir','right');
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'h1',type:'hole',x:3,y:14,diameter:'1/2',hRef:'left',vRef:'bottom'})];
      sManufacturingSelected='h1';sView='production';sWorkspaceTab='cutout';render();
      const g=shapeManufacturingGeometry(),pos=shapeManufacturingHolePosition(sDraft.manufacturingItems[0],g);
      const T=shapeDrawnPreviewTransform(shapeDraftResult());
      const line=document.querySelector('.shape-mi-marker.hole .shape-mi-prod-dims line');
      /* Начало линии на листе: от косой кромки размер — повёрнутой цепочкой (16.12.2026), x1 у неё в своих осях. */
      const p=line.ownerSVGElement.createSVGPoint();p.x=+line.getAttribute('x1');p.y=+line.getAttribute('y1');
      const s0=p.matrixTransform(line.ownerSVGElement.getScreenCTM().inverse().multiply(line.getScreenCTM())),foot=shapeAt(T,pos.hDim.foot);
      const out={contour:g.P.map(q=>[+q[0].toFixed(4),+q[1].toFixed(4)]),
        edgeAt14:+shapeRefDatums(g,3,14).left.toFixed(4),
        bboxWouldGive:shapeSnapManufacturing16(3-g.b.minX),
        h:pos.hDistance,v:pos.vDistance,
        leaderStartsAtEdge:Math.hypot(s0.x-foot[0],s0.y-foot[1])<1.5,
        card:(document.querySelector('.shape-mi-card.expanded input')||{}).value};
      sEdit=null;sDraft=null;render();return out;
    }), {contour:[[0,0],[4,22.4375],[59.125,22.4375],[59.125,0]],edgeAt14:2.4958,bboxWouldGive:3,
      h:.5,v:14,leaderStartsAtEdge:true,card:'1/2'});

    /* Production Drawing DXF — чертёж обычной формы (25.11.2026), у Cutting DXF
       своя рамка с бордером. Подписи под фигурой не выходят за поле чертежа;
       окно подгоняет его так же, как у обычной формы. Панели Safety Border /
       Allowance живут только в Cutting. */
    eq('вкладки DXF-чертежа: подписи под фигурой не режутся, панели только в Cutting', await t.p.evaluate(async () => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');
      sDraft.source={kind:'dxf',fileName:'skew.dxf',fileSize:2400,uploadedAt:'2026-09-02T10:00:00.000Z',note:'',
        preview:{units:'in',points:[[0,0],[54,0],[59.125,22.4375],[22,22.4375],[13,18],[0,10]],width16:946,height16:359}};
      sDraft.w='59 1/8';sDraft.h='22 7/16';sDraft.thickness='6';sView='production';render();
      /* Чертёж подгоняется под окно после отрисовки (shapeFitPreview, setTimeout 0). */
      await new Promise(function(r){setTimeout(r,50);});
      const box=document.getElementById('shapeLivePreview'),bb=box.getBoundingClientRect();
      const inside=function(el){if(!el)return false;const r=el.getBoundingClientRect();return r.height>0&&r.bottom<=bb.bottom+1&&r.top>=bb.top-1;};
      const pSvg=box.querySelector('svg'),productionPanels=document.querySelectorAll('.shape-prod-border,.shape-prod-cutallow').length;
      const texts=[...pSvg.querySelectorAll('text')].filter(function(el){return el.textContent.trim()&&el.getBoundingClientRect().height>0;}),lowest=texts.reduce(function(a,el){return el.getBoundingClientRect().bottom>a.getBoundingClientRect().bottom?el:a;});
      setShapeView('cutting');
      const out={drawingInside:(function(){const r=lowest.getBoundingClientRect(),v=pSvg.getBoundingClientRect();return r.bottom<=v.bottom+1&&r.top>=v.top-1;})(),productionPanels:productionPanels,cuttingPanels:document.querySelectorAll('.shape-prod-border,.shape-prod-cutallow').length,
        kpiVisible:inside(box.querySelector('.shape-prod-machine-kpi'))};
      sEdit=null;sDraft=null;sView='setup';render();return out;
    }), {drawingInside:true,productionPanels:0,cuttingPanels:2,kpiVisible:true});

    /* Нотч выпиливают ПОСЛЕ реза и после кромки, от обработанного края. Пока
       припуск снятых рёбер поднимался в оставшиеся, CNC на рёбрах нотча
       раздувал всю заготовку: чтобы сделать вырез, пришлось бы обрабатывать по
       CNC-припуску целые стороны фигуры. Требование при этом никуда не делось. */
    eq('обработка рёбер нотча не трогает контур реза и остаётся в требованиях', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('smart');sDraft.w='48';sDraft.h='36';setShapeC('36');
      setShapeCorner('br','single');setShapeExtra('E','4');setShapeExtra('F','4');
      const flatOp=SHAPE_EDGE_OPS.indexOf('Flat Polish'),cncOp=SHAPE_EDGE_OPS.indexOf('CNC Shape Polish');
      shapeGroups().forEach(function(g,i){toggleShapeEdgeOp(i,flatOp,true);});
      const flat=shapeDraftResult().cutting,ids=shapeGroups().map(function(g){return g.id;});
      ['E','F'].forEach(function(id){toggleShapeEdgeOp(ids.indexOf(id),flatOp,false);toggleShapeEdgeOp(ids.indexOf(id),cncOp,true);});
      const r=shapeDraftResult();
      const out={sameCut:Math.abs(r.cutting.width-flat.width)<1e-9&&Math.abs(r.cutting.height-flat.height)<1e-9,
        allowances:r.cutting.allowances,hull:r.cutting.edgeIds,
        req:r.requirements.map(function(q){return q.operation+':'+(q.edgeIds||[]).join('');})};
      sEdit=null;sDraft=null;render();return out;
    }), {sameCut:true,allowances:[.0625,.0625,.0625,.0625],hull:['A','D','C','B'],
      req:['Flat Polish:ADCB','CNC Shape Polish:FE','Hand notch:']});

    /* Владелец 2 сентября 2026: «при нажатии на любой нотч пусть появляется
       сервис notch, от меня будет зависеть только решение hand or cnc». Цену
       считает цех, поэтому в фигуре живёт только выбор способа. Ручной нотч в
       отпечаток ревизии не входит — иначе поле сменило бы отпечаток всем уже
       сохранённым фигурам; выбор CNC ревизию меняет, потому что меняет цену. */
    eq('нотч даёт собственную услугу с выбором Hand / CNC, double считается за два', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('smart');sDraft.w='48';sDraft.h='36';setShapeC('36');
      setShapeCorner('tr','double');setShapeCorner('br','single');
      Object.keys(sDraft.smart.extraEdges).forEach(function(id){setShapeExtra(id,'2');});
      sWorkspaceTab='cutout';render();
      /* Строка одна на угол, без раскрытия: способ виден и меняется сразу. */
      const rows=[...document.querySelectorAll('.shape-notch-row')];
      const before={rows:rows.length,expandable:document.querySelectorAll('.shape-notch-row .shape-mi-card-toggle').length,
        oneLine:rows.every(function(x){return x.getBoundingClientRect().height<=48;}),
        options:[...rows[0].querySelectorAll('select option')].map(function(o){return o.textContent.trim();}),
        services:shapeDerivedServices().rows,badge:shapeCutoutItemCount(),
        fingerprint:shapeDraftResult().fingerprint};
      setShapeNotchMethod('tr','cnc');
      const after={services:shapeDerivedServices().rows,fingerprint:shapeDraftResult().fingerprint,
        req:(shapeDraftResult().requirements||[]).map(function(q){return q.stationClass+' '+q.operation;})};
      const out={rows:before.rows,expandable:before.expandable,oneLine:before.oneLine,options:before.options,
        badge:before.badge,hand:before.services,mixed:after.services,req:after.req,
        revisionChanged:before.fingerprint!==after.fingerprint};
      sEdit=null;sDraft=null;render();return out;
    }), {rows:2,expandable:0,oneLine:true,options:['Hand notch','CNC notch'],badge:2,
      hand:[{label:'Hand notch',qty:3}],mixed:[{label:'CNC notch',qty:2},{label:'Hand notch',qty:1}],
      req:['CNC CNC notch','SERVICE Hand notch'],revisionChanged:true});

    /* Размер стоит на СВОЕЙ линии метки: горизонтальный по её ряду, вертикальный
       по её столбцу. Коридор сбоку у наклонной кромки оставлял засечку висеть в
       пустоте рядом с фигурой — «показывает выше, чем от края». */
    eq('размерные линии начинаются на самой кромке, а не в коридоре у габарита', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('smart');sDraft.w='48';sDraft.h='36';setShapeC('36');
      setShapeSimple('A','out','6');setShapeSimple('A','dir','right');
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'hL',type:'hole',x:9,y:20,diameter:'1/2',hRef:'left',vRef:'top'})];
      addShapeFeature('sandblast');['h','v'].forEach(a=>shapeFabDimToggle(sDraft.features[0].id,a));
      sView='production';sWorkspaceTab='cutout';render();
      const T=shapeDrawnPreviewTransform(shapeDraftResult()),P=shapeManufacturingGeometry().P;
      const toEdge=function(x,y){var best=1e9;for(var i=0;i<P.length;i++){var a=[T.X(P[i][0]),T.Y(P[i][1])],b=[T.X(P[(i+1)%P.length][0]),T.Y(P[(i+1)%P.length][1])];best=Math.min(best,fabPointSegDistance([x,y],a,b));}return best;};
      /* Начало линии на листе: от косой кромки размер — повёрнутой цепочкой (16.12.2026), x1 у неё в своих осях. */
      const starts=[...document.querySelectorAll('#shapeLivePreview .shape-mi-prod-dims')].map(function(gr){
        var l=gr.querySelector('line'),p=l.ownerSVGElement.createSVGPoint();p.x=+l.getAttribute('x1');p.y=+l.getAttribute('y1');
        var q=p.matrixTransform(l.ownerSVGElement.getScreenCTM().inverse().multiply(l.getScreenCTM()));return toEdge(q.x,q.y);});
      const out={lines:starts.length,allOnContour:starts.every(function(d){return d<=1;})};
      sEdit=null;sDraft=null;render();return out;
    }), {lines:4,allOnContour:true});

    /* Владелец: «если я хочу удалить хардвеар, мне нужно открывать аккордеон».
       Удаление живёт в шапке карточки и работает на свёрнутой. */
    eq('метку удаляют из шапки карточки, не раскрывая её', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'a',type:'hinge',edge:'left',distance:4,modelId:'hw-hinge-vienna-180',model:'Vienna 180'})];
      addShapeFeature('stamp');
      sManufacturingSelected=null;sFeatureExpandedId=null;sWorkspaceTab='cutout';render();
      const collapsed={cards:document.querySelectorAll('.shape-mi-card').length,
        expanded:document.querySelectorAll('.shape-mi-card.expanded').length,
        dels:document.querySelectorAll('.shape-mi-card-head .shape-card-del').length};
      /* Штамп добавлен последним и стоит первым (14.12.2026): удаляем петлю — по её карточке. */
      document.querySelector('.shape-mi-card[data-mi-card="a"] .shape-card-del').click();
      const out={collapsed:collapsed,items:shapeManufacturingItems().length,stamps:shapeStampFeatures().length};
      sEdit=null;sDraft=null;render();return out;
    }), {collapsed:{cards:2,expanded:0,dels:2},items:0,stamps:1});

    /* Владелец 2 сентября 2026: «если изменить высоту фигуры с учётом отверстия,
       то метка пусть следует расстоянию, указанному от края». Проверяем и путь
       через невалидное промежуточное состояние: высоту набирают по цифре, и
       «3» между «48» и «36» не должно уводить метку с её места. */
    eq('метка держится за свой край при изменении размера фигуры', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';
      sDraft.manufacturingItems=[
        shapeNormalizeManufacturingItem({id:'h1',type:'hole',x:6,y:22,diameter:'1/2',hRef:'left',vRef:'top'}),
        shapeNormalizeManufacturingItem({id:'g1',type:'hinge',edge:'left',distance:4,modelId:'hw-hinge-vienna-180',model:'Vienna 180'})];
      shapeSetDimRef('g1','e','end');
      addShapeFeature('sandblast');
      const sb=sDraft.features.find(function(f){return f.type==='sandblast';});
      sWorkspaceTab='cutout';render();
      const read=function(){
        const g=shapeManufacturingGeometry();if(!g)return 'invalid';
        const p=shapeManufacturingHolePosition(sDraft.manufacturingItems[0],g),sp=shapeStampPosition(sb,g);
        const defs=shapeManufacturingEdgeDefs(g);
        return {hole:[p.hDistance,p.vDistance],sand:[sp.hDistance,sp.vDistance],
          hinge:+shapeMiShownDistance(sDraft.manufacturingItems[1],defs.left.len).toFixed(4)};
      };
      const before=read();
      setShapeField('h','48');const taller=read();
      setShapeField('h','3');const broken=read();
      setShapeField('h','36');const back=read();
      const y=sDraft.manufacturingItems[0].y;
      sEdit=null;sDraft=null;render();
      return {before:before,taller:taller,broken:broken,back:back,y:y};
    }), {before:{hole:[6,14],sand:[24,18],hinge:32},taller:{hole:[6,14],sand:[24,18],hinge:32},
      broken:'invalid',back:{hole:[6,14],sand:[24,18],hinge:32},y:22});

    /* Ставки владельца 2 сентября 2026: нотч 15 долларов за штуку и рукой, и на
       станке; пескоструй по Net area — 4 за сплошной, 6 за узор. */
    eq('нотч и пескоструй попадают в начисления заказа по ставкам владельца', await t.p.evaluate(() => {
      const sh=newShapeDef('smart');sh.id='qa-notch-price';sh.w='48';sh.h='36';
      sh.smart=ssNormalize(Object.assign({},sh.smart,{C:{len:'36'},corners:{tl:'none',tr:'none',br:'single',bl:'none'},
        extraEdges:{E:{len:'4'},F:{len:'4'}}}));
      sh.features=[shapeNormalizeFeature({id:'sb',type:'sandblast',x:'24',y:'18',coverage:'pattern',side:'front'})];
      DB.shapeDef=[normalizeShapeDef(sh)];
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];m.panes[0].glassProductId='';m.panes[0].thicknessMm=10;
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:768,height16:576,shapeRef:salesShapeRefFrom(DB.shapeDef[0])});soDraft.lines=[line];
      const pick=function(prefix){return salesLineChargeRows(line).filter(function(r){return r.key.indexOf(prefix)===0;})
        .map(function(r){return [r.label,r.basis,r.unit,r.catalogRate];});};
      const sand=pick('FEATURE:sandblast-'),netArea=+(ShapeModule.compute(DB.shapeDef[0]).area/144).toFixed(4);
      const hand=pick('FEATURE:notch-');
      DB.shapeDef[0].smart.notch.br='cnc';
      const cnc=pick('FEATURE:notch-');
      /* Double в углу — два нотча: клиент платит за каждый. */
      DB.shapeDef[0].smart.corners.br='double';DB.shapeDef[0].smart.extraEdges.G={len:'4',out:'0',dir:null};DB.shapeDef[0].smart.extraEdges.H={len:'4',out:'0',dir:null};
      const doubled=pick('FEATURE:notch-');
      /* Cutout получил ставку 10 сентября: прежде строка вставала Rate required.
         Вырез добавляется последним, чтобы не сдвинуть Net area, снятую выше. */
      DB.shapeDef[0].features=(DB.shapeDef[0].features||[]).concat([shapeNormalizeFeature({type:'cutout',width:'4',height:'4',x:'10',y:'10'})]);
      const cutout=pick('FEATURE:cutout');
      /* База пескоструя — именно Net area фигуры, а не её габарит. */
      return {hand:hand,cnc:cnc,doubled:doubled,cutout:cutout,sand:sand,netArea:netArea};
    /* Ставки прайса владельца от 10 сентября: ручной нотч дешевле станочного, и
       оба растут с толщиной. Прежние 15 на любую толщину были временной цифрой. */
    }), {hand:[['Hand notch',1,'pc',15]],cnc:[['CNC notch',1,'pc',20]],doubled:[['CNC notch',2,'pc',20]],
      cutout:[['Cutout',1,'pc',20]],
      sand:[['Sandblast · Pattern · #1',13.6111,'ft²',6]],netArea:13.6111});

    /* Зеркальные позиции заведены 10 сентября 2026: «добавь в раздел
       Fabrication, пусть работают как сандбласт». Главное здесь — РАЗНАЯ БАЗА.
       Подложка ложится на площадь, герметик идёт по кромке и считается по
       периметру. Считать герметик по площади значило бы выставить за узкую
       высокую деталь втрое меньше, чем за неё сделано, — и заметить это можно
       было бы только по жалобе цеха. */
    eq('зеркальные позиции: подложка по площади, герметик по периметру', await t.p.evaluate(() => {
      const sh = newShapeDef('rectangle'); sh.id = 'qa-mirror'; sh.w = '20'; sh.h = '40';
      sh.features = [
        shapeNormalizeFeature({ type: 'mirrorbacker', side: 'back', x: '10', y: '20' }),
        shapeNormalizeFeature({ type: 'mirrorsealant', x: '10', y: '15' })
      ];
      DB.shapeDef = [normalizeShapeDef(sh)];
      soDraft = newSalesOrderDraft();
      const m = soDraft.makeups[0];
      m.unitType = 'single'; m.panes = [salesDefaultPane(0)];
      m.panes[0].glassProductId = ''; m.panes[0].thicknessMm = 6;
      const line = normalizeSalesOrderLine({ makeupId: m.id, qty: 1, width16: 320, height16: 640, shapeRef: salesShapeRefFrom(DB.shapeDef[0]) });
      soDraft.lines = [line];
      return salesLineChargeRows(line)
        .filter(r => r.key.indexOf('FEATURE:mirror') === 0)
        .map(r => [r.label, r.basis, r.unit, r.catalogRate]);
    }), [['Mirror Safety Backer', 5.5556, 'ft²', 4],
         ['Mirror Edge Sealant', 120, 'in', 0.07]]);

    /* Размер подписи правится руками — «я бы хотел увеличивать и уменьшать текст
       мануально», — но остаётся ОФОРМЛЕНИЕМ: ни контур реза, ни machine payload,
       ни цена от него не зависят. Проверяем и границы: множитель зажат, иначе
       случайный ноль или минус сделал бы подпись невидимой. */
    eq('размер подписи метки: множитель, границы и независимость от цены', await t.p.evaluate(() => {
      const base = shapeNormalizeFeature({ type: 'mirrorbacker' });
      const spec = f => shapeSandblastDrawingSpec(f, 400);
      const big = shapeNormalizeFeature({ type: 'mirrorbacker', textScale: 2 });
      return {
        поумолчанию: base.textScale,
        зажатСверху: shapeMarkTextScale({ textScale: 99 }),
        зажатСнизу: shapeMarkTextScale({ textScale: 0 }),
        мусорДаётЕдиницу: shapeMarkTextScale({ textScale: 'нет' }),
        текстРастёт: spec(big).font > spec(base).font,
        рамкаРастётВместе: spec(big).w > spec(base).w,
        подписьСвоя: spec(base).lines.join(' · ')
      };
    }), { поумолчанию: 1, зажатСверху: 3, зажатСнизу: 1, мусорДаётЕдиницу: 1,
          текстРастёт: true, рамкаРастётВместе: true, подписьСвоя: 'MIRROR BACKER · BACK SIDE' });

    /* Штамп получил те же кнопки Text size 11 сентября 2026: хранилище уже было
       общим для всех точечных меток, форма и чертёж — нет. Проверяем оба места
       отрисовки, экранный оверлей и производственный чертёж, растут вместе. */
    eq('размер штампа растёт вместе с множителем в форме и на чертеже', await t.p.evaluate(() => {
      const base = shapeNormalizeFeature({ type: 'stamp', stampType: 'Temp Stamp' });
      const big = shapeNormalizeFeature({ type: 'stamp', stampType: 'Temp Stamp', textScale: 2 });
      return {
        формаПредлагаетКнопки: shapeMarkTextSizeHTML(base, 0).indexOf('shape-mark-text-size') >= 0,
        чертёжРастёт: shapeStampDrawingSpec(big).font > shapeStampDrawingSpec(base).font,
        рамкаРастётВместе: shapeStampDrawingSpec(big).w >= shapeStampDrawingSpec(base).w
      };
    }), { формаПредлагаетКнопки: true, чертёжРастёт: true, рамкаРастётВместе: true });

    /* Прайс уехал из кода в справочник 10 сентября 2026 — «сделай мне мастер-дату
       максимально от тебя не зависящую». Сторожим здесь не цифры, а ДВА свойства,
       на которых держится безопасность переезда.

       Первое: правка ставки доходит до расчёта.

       Второе, менее очевидное и более опасное: КЛЮЧ начисления не зависит ни от
       цены, ни от того, включена ли строка. По ключу сохранённый заказ находит
       свою ручную ставку — ту, где владелец однажды сделал цену ниже. Поехал бы
       ключ — все ручные правки в старых заказах отвязались бы молча, и заметили
       бы это по счёту клиенту, а не здесь. */
    eq('прайс правится в справочнике, ключи начислений не едут', await t.p.evaluate(() => {
      const ctx = salesPricingBandFor(10), tier = arris => arris.tiers.find(x => x.id === '8-10');
      const arris = salesServiceRateRow('roughArris'), cut = salesServiceRateRow('cutout');
      const keptArris = tier(arris).price, keptCut = cut.active;
      const before = salesCatalogRate('roughArris', ctx), beforeKey = salesRateBandKey('roughArris', ctx);
      tier(arris).price = 0.99;
      const after = salesCatalogRate('roughArris', ctx);
      cut.active = false;
      const out = {
        before: before,
        after: after,
        keyStable: salesRateBandKey('roughArris', ctx) === beforeKey,
        /* Выключенная строка — «услуга есть, цены нет», а не ноль. */
        offGivesNull: salesCatalogRate('cutout', ctx),
        offKeepsKey: salesRateBandKey('cutout', ctx),
        flatRate: salesCatalogRate('mirrorSealant', salesPricingBandFor('')),
        flatKey: salesRateBandKey('mirrorSealant', salesPricingBandFor('')),
        /* Отверстия разложены по диаметру отдельными строками справочника. */
        holeSubKey: salesCatalogRate('hole', salesPricingBandFor(15), '4+'),
        unknownIsNull: salesCatalogRate('нетТакого', ctx)
      };
      tier(arris).price = keptArris; cut.active = keptCut;
      return out;
    }), { before: .02, after: .99, keyStable: true, offGivesNull: null, offKeepsKey: '8-10',
          flatRate: .07, flatKey: 'flat', holeSubKey: 25, unknownIsNull: null });

    /* Тело стекла считается ПО СТЁКЛАМ. Правило владельца 10 сентября 2026:
       «каждый лайт изначально создаётся и живёт отдельно», и «отверстие
       применяется к каждому стеклу по отдельности; 6 CL + 6 CL — на рисунке одно
       отверстие, а по факту по отверстию на каждое стекло». Для пакета то же:
       «IGU иногда делают со спайдерами, и там есть отверстия».

       До этой правки тело брало ОДНУ толщину на всю строку. У юнита из разных
       стёкол единой толщины не существует, и петли с отверстиями молча
       оставались без ставки — в счёте Rate required вместо денег. Это не
       возможность, которой не было, а НЕВЕРНЫЙ СЧЁТ, который уже выставлялся.

       Проверяем три случая, потому что ошибиться можно в каждом: одиночное
       стекло не должно удвоиться, пакет из одинаковых стёкол обязан остаться
       ОДНОЙ строкой на две штуки, а пакет из разных — разойтись на две строки со
       своими ставками. */
    eq('тело стекла тарифицируется по каждому физическому стеклу', await t.p.evaluate(() => {
      const build = mm => {
        const sh = newShapeDef('rectangle'); sh.id = 'qa-per-lite'; sh.w = '20'; sh.h = '40';
        sh.manufacturingItems = [
          shapeNormalizeManufacturingItem({ id: 'h1', type: 'hinge', edge: 'right', distance: 5 }),
          shapeNormalizeManufacturingItem({ id: 'h2', type: 'hinge', edge: 'right', distance: 15 })
        ];
        DB.shapeDef = [normalizeShapeDef(sh)];
        soDraft = newSalesOrderDraft();
        const m = soDraft.makeups[0];
        m.unitType = mm.length === 1 ? 'single' : 'double';
        m.panes = mm.map((t, i) => { const p = salesDefaultPane(i); p.glassProductId = ''; p.thicknessMm = t; return p; });
        const line = normalizeSalesOrderLine({ makeupId: m.id, qty: 1, width16: 320, height16: 640, shapeRef: salesShapeRefFrom(DB.shapeDef[0]) });
        soDraft.lines = [line];
        return salesLineChargeRows(line).filter(r => r.key.indexOf('MI:hinge') === 0).map(r => [r.key, r.basis, r.catalogRate]);
      };
      return { single: build([6]), same: build([6, 6]), mixed: build([6, 10]) };
    }), {
      single: [['MI:hinge:6', 2, 10]],
      same: [['MI:hinge:6', 4, 10]],
      mixed: [['MI:hinge:6', 2, 10], ['MI:hinge:8-10', 2, 15]]
    });

    /* Владелец про прежний лист: «что-то слева, что-то справа, что-то по центру,
       нету никакой информации на чертеже». Лист собран по его наброску: сверху
       слева тип и размеры, справа заказчик, посередине чертёж, снизу путь по
       станциям. printSheetPrepare отделён от системного диалога ради этой
       проверки — window.print() не зовём. */
    eq('печатный лист несёт заказ, вес и путь стекла по станциям', await t.p.evaluate(() => {
      /* Стекло с ФАКТИЧЕСКОЙ толщиной: «10 mm» на деле 9.7 mm, и вес считается
         от неё. 50″ × 80″ = 27.78 ft² → 62 kg, а не 64.5 по номиналу. */
      DB.glassProduct=[normalizeGlassProduct({id:'G10',code:'CL10',name:'Clear 10mm',
        thicknessMm:10,actualThicknessMm:9.7,substrate:'clear',coatingFamily:'uncoated'})];
      DB.customer=[{id:'C1',displayName:'Acme Glazing Ltd',legalName:'Acme Glazing Ltd',code:'ACME'}];
      soDraft=newSalesOrderDraft();soDraft.customerId='C1';soDraft.customerPo=soDraft.customerPo||'PO-T';soDraft.businessNumber='SO-1042';soDraft.customerPo='8891';
      /* Одинарное стекло — без камеры, как после salesSetUnitType('single'): вес
         листа — расчёт заказа (этап 7), и камера от двойного Makeup делала
         его Partial. */
      const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];m.cavities=[];
      m.panes[0].glassProductId='G10';m.panes[0].thicknessMm=10;m.panes[0].heatTreatmentId='HT-FT';
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:4,width16:800,height16:1280,mark:'D-2'});
      soDraft.lines=[line];
      tab='configurators';subtab='shape';openShapeNew('rectangle');
      sDraft.w='50';sDraft.h='80';sDraft.thickness='10';
      salesBridge={kind:'shape',lineId:line.id};
      const fp=SHAPE_EDGE_OPS.indexOf('Flat Polish');
      shapeGroups().forEach(function(g,i){toggleShapeEdgeOp(i,fp,true);});
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'g1',type:'hinge',edge:'left',
        distance:33,modelId:'hw-hinge-vienna-180',model:'Vienna 180'})];
      sView='production';render();
      const r=shapeDraftResult(),before=r.fingerprint;
      const dxfBefore=ShapeModule.genericDxf(r),payloadBefore=JSON.stringify(ShapeModule.machinePayload(r));
      const svg=shapeDrawnProductionSvg(r,false,{sheet:true});
      printSheetPrepare(salesShapeSheetHTML(sDraft,r,svg,'PRODUCTION DRAWING'),'');
      const host=document.getElementById('printSheetHost'),drawn=host.querySelector('.sheet-field svg'),originalViewBox=drawn.getAttribute('viewBox').split(/\s+/).map(Number);
      salesSheetFitDrawing(host);
      const html=host.innerHTML,fittedViewBox=drawn.getAttribute('viewBox').split(/\s+/).map(Number);
      const out={
        /* Заказчик слева, PO по центру, номер заказа справа — одной строкой. */
        order:[...host.querySelectorAll('.sheet-id b')].map(function(x){return x.textContent;}),
        /* Имя поля берём из самой модели заказа: лист читал customerPO, а в
           заказе оно customerPo, и PO на бумагу не попадал. */
        poField:Object.keys(normalizeSalesOrder({})).indexOf('customerPo')>=0,
        idAlign:[...host.querySelectorAll('.sheet-id>div')].map(function(x){return x.className;}),
        /* Номер строки и примечание стоят в колонке состава, количество —
           крупным числом под схемой пакета. */
        line:[...host.querySelectorAll('.sheet-who b')].map(function(x){return x.textContent;})[0],
        note:[...host.querySelectorAll('.sheet-who b')].map(function(x){return x.textContent;})[1],
        qty:(host.querySelector('.sheet-qty')||{}).textContent,
        size:(host.querySelector('.sheet-size')||{}).textContent,
        mass:(host.querySelector('.sheet-mass')||{}).textContent,
        stations:[...host.querySelectorAll('.sheet-route .sheet-leg:not(.sheet-merge) b')].map(function(x){return x.textContent;}),
        hinge:[...host.querySelectorAll('.sheet-route .sheet-leg em')].map(function(x){return x.textContent;})
          .filter(function(x){return x.indexOf('HINGE')>=0;})
          .map(function(x){return (x.match(/HINGE[^›]*/)||[''])[0].trim();})[0]||'',
        letters:[...host.querySelectorAll('.shape-edge-letter')].map(function(x){return x.textContent;}),
        /* Полного UUID на листе быть не должно: цеху он не нужен, а место ест. */
        uuidOnSheet:html.indexOf(r.definition.id)>=0,
        /* Cut size печатается ОДИН раз — в станции CUT, а не ещё и в шапке. */
        cutTwice:(html.match(/50 1\/4/g)||[]).length,
        drawingCropped:fittedViewBox[2]<originalViewBox[2]&&fittedViewBox[3]<originalViewBox[3],
        blankCanvasRemoved:!drawn.querySelector(':scope > rect:first-of-type'),
        fingerprintKept:shapeDraftResult().fingerprint===before,
        machineKept:ShapeModule.genericDxf(shapeDraftResult())===dxfBefore&&
          JSON.stringify(ShapeModule.machinePayload(shapeDraftResult()))===payloadBefore};
      printSheetCleanup();soDraft=null;salesBridge=null;sEdit=null;sDraft=null;render();
      return out;
    }), {order:['Acme Glazing Ltd','8891','SO-1042'],poField:true,
      idAlign:['sheet-id-c','sheet-id-p','sheet-id-o'],
      line:'1',note:'D-2',qty:'4 pcs',
      size:'Finished 50″ × 80″',mass:'27.78 sq ft · 63 kg',
      stations:['CUT','POLISH','DRILL','HEAT'],
      /* Сторона названа буквой — слово Left рядом с буквой A было повтором,
         а точка отсчёта названа буквой соседней стороны: её видно на чертеже. */
      hinge:'HINGE Vienna 180',
      letters:[],uuidOnSheet:false,cutTwice:1,drawingCropped:true,blankCanvasRemoved:true,
      fingerprintKept:true,machineKept:true});

    /* Surface treatments are independent of geometry and must survive every
       printable pane/ply position, including drafts and JSON round trips. */
    eq('Frit / Spandrel: all six surfaces, products and heat treatments reach route and section', await t.p.evaluate(() => {
      const failures=[];let cases=0;
      const old=soDraft;
      for(const count of [1,2,3])for(let i=0;i<count;i++)for(const surface of salesPaneSurfaces(i))
      for(const kind of ['frit','spandrel'])for(const product of (kind==='frit'?DB.fritProduct:DB.spandrelProduct))
      for(const ht of ['AN','HS','FT']){
        soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];
        m.unitType=['','single','double','triple'][count];m.panes=Array.from({length:count},(_,j)=>salesDefaultPane(j));
        const pane=m.panes[i];pane.category=kind==='spandrel'?'spandrel':'vision';pane.visionType='frit';
        pane.heatTreatmentId='HT-'+ht;Object.assign(pane[kind],{productId:product.id,surface,color:'White'});
        if(kind==='frit')Object.assign(pane.frit,{pattern:'4 x 4 diamond',dotMm:5,marginW16:0,marginH16:16,marginFrom:'Top right',marking:'TEST'});
        const line=normalizeSalesOrderLine({makeupId:m.id,width16:800,height16:800,qty:1});soDraft.lines=[line];
        const shape=salesLineGeometryShape(line),r=ShapeModule.compute(shape),route=salesPrintRoute(line,soDraft,shape,r);
        const stages=route.lites[i].stations,code=kind==='frit'?'CERP':'PAINT',step=stages.find(s=>s.code===code);
        const text=step?step.items.join(' '):'';
        const host=document.createElement('div');host.innerHTML=salesSheetMakeupHTML(m,shape);
        const drawn=host.querySelectorAll('.mk-pane')[i];
        const ordered=ht==='AN'?!stages.some(s=>s.code==='HEAT'):
          kind==='frit'?stages.indexOf(step)<stages.findIndex(s=>s.code==='HEAT'):stages.indexOf(step)>stages.findIndex(s=>s.code==='HEAT');
        const spec=salesRouteSurfaceTreatments(pane,i)[0].text;
        /* Спандрел с 10 сентября 2026 не печатает на листе ни себя, ни свой
           тип — только цвет и сторону. Имя продукта обязательно по-прежнему
           у фрита: там их несколько и делают они разное. */
        const exact=(kind!=='frit'||spec.includes(product.name))&&spec.includes('White')&&text.includes('#'+surface)&&
          (kind!=='frit'||(text==='Frit · #'+surface&&['4 x 4 diamond','Dot Ø 5 mm','W 0','H 1','Top right','Marking: TEST'].every(s=>spec.includes(s))));
        const noLeak=route.lites.every((l,j)=>j===i||!l.stations.some(s=>s.code===code));
        if(!step||!ordered||!exact||!noLeak||!drawn||!drawn.classList.contains(surface===salesPaneSurfaces(i)[0]?'coat-out':'coat-in'))
          failures.push([count,i,kind,product.id,surface,ht]);
        cases++;
      }
      /* Число случаев выведено из справочников, а не вписано числом: владелец
         заводит спандрелы и фриты сам, и прибитая цифра ломала бы тест на
         каждой его правке — про которую тест ничего сказать не хочет. Он
         сторожит другое: что перебор реально шёл и ни один случай не упал. */
      const positions=1+2+3,surfacesPerLite=2,heats=3;
      const products=(DB.fritProduct||[]).length+(DB.spandrelProduct||[]).length;
      const expected=positions*surfacesPerLite*products*heats;
      soDraft=old;return {ranAll:cases>0&&cases===expected,failures};
    }), {ranAll:true,failures:[]});

    eq('laminated Frit belongs to its ply: outside / into film, independent heat, LAM then IGU', await t.p.evaluate(() => {
      const failures=[];let cases=0;const old=soDraft;
      for(const count of [1,2,3])for(let i=0;i<count;i++)for(const side of ['outer','inner'])
      for(const position of ['outside','in_film'])for(const productId of ['FRIT-CERAMIC','FRIT-DIGITAL']){
        soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType=['','single','double','triple'][count];
        m.panes=Array.from({length:count},(_,j)=>salesDefaultPane(j));
        const pane=m.panes[i];pane.category='laminated';pane.visionType='frit';pane.frit.surface=salesPaneSurfaces(i)[0];
        pane.heatTreatmentId='HT-FT';pane.laminated.outer.heatTreatmentId='HT-AN';pane.laminated.inner.heatTreatmentId='HT-HS';
        Object.assign(pane.laminated[side].frit,{enabled:true,position,productId,color:'Acid Etched',pattern:'4 x 4 square'});
        const line=normalizeSalesOrderLine({makeupId:m.id,width16:800,height16:800,qty:1});soDraft.lines=[line];
        soDraft=normalizeSalesOrder(JSON.parse(JSON.stringify(soDraft)));
        const saved=soDraft.lines[0],makeup=soDraft.makeups[0],shape=salesLineGeometryShape(saved);
        const route=salesPrintRoute(saved,soDraft,shape,ShapeModule.compute(shape));
        const label='Lite '+(i+1)+(side==='outer'?'a':'b'),row=route.lites.find(l=>l.label===label);
        const text=row.stations.filter(s=>s.code==='CERP').map(s=>s.items.join(' ')).join(' ');
        const where=position==='in_film'?'Into film':'#'+salesLaminatedFritOutsideSurface(i,side);
        const host=document.createElement('div');host.innerHTML=salesSheetMakeupHTML(makeup,shape);
        const drawn=[...host.querySelectorAll('.mk-row')].find(x=>x.textContent.startsWith(label+':'));
        const face=(side==='outer')===(position!=='in_film')?'coat-out':'coat-in';
        const rowsOK=route.lites.length===count+1&&route.lites.every(l=>{
          const codes=l.stations.map(s=>s.code),isLam=l.label==='Lite '+(i+1)+'a'||l.label==='Lite '+(i+1)+'b';
          return (codes.includes('LAM')===isLam)&&
            (count===1?codes[codes.length-1]==='LAM':codes[codes.length-1]==='IGU')&&
            (codes.includes('HEAT')===(l.label==='Lite '+(i+1)+'b'))&&
            (codes.includes('CERP')===(l.label===label));
        });
        if(!rowsOK||!text.includes(where)||text!=='Frit · '+where||
          !drawn.textContent.includes(where)||!drawn.querySelector('.mk-pane').classList.contains(face))failures.push([count,i,side,position,productId]);
        cases++;
      }
      soDraft=old;return {cases,failures};
    }), {cases:48,failures:[]});

    eq('Low-E / Reflective surfaces print for Single, Double and Triple; stale coatings do not print', await t.p.evaluate(() => {
      const failures=[];
      for(const count of [1,2,3])for(let i=0;i<count;i++)for(const type of ['lowe','reflective'])for(const sf of salesPaneSurfaces(i)){
        const m=normalizeOrderMakeup({unitType:['','single','double','triple'][count]});
        m.panes[i].visionType=type;m.panes[i].coatingSurface=sf;
        const host=document.createElement('div');host.innerHTML=salesSheetMakeupHTML(m);
        const node=host.querySelectorAll('.mk-pane')[i];
        if(!host.textContent.includes('#'+sf)||!node.classList.contains(sf%2?'coat-out':'coat-in'))failures.push([count,i,type,sf]);
      }
      const pane=salesDefaultPane(0);pane.coatingSurface=1;pane.frit.surface=2;pane.spandrel.surface=1;
      const stale=salesRouteSurfaceTreatments(pane,0).length;
      pane.visionType='frit';pane.frit.surface=null;
      const missing=salesRouteSurfaceTreatments(pane,0)[0];
      pane.category='laminated';pane.laminated.outer.visionType='lowe';pane.coatingSurface=null;
      const unknown=salesRouteSurfaceTreatments(pane,0,'outer')[0];
      return {failures,stale,missing:[missing.surface,missing.face,missing.summary.includes('Surface not selected')],
        unknown:[unknown.surface,unknown.face,unknown.summary.includes('Surface not selected')]};
    }), {failures:[],stale:0,missing:[0,'',true],unknown:[1,'out',false]});

    eq('laminated Low-E ply: surface is chosen on the ply (#N or Into film) and reaches route, sheet, summary, documents and batches', await t.p.evaluate(() => {
      /* Свои стёкла: к этому месту прогона каталог уже изменён другими проверками. */
      DB.glassProduct=DB.glassProduct.filter(x=>!/^GP-QA-LAM/.test(x.id));
      const g=normalizeGlassProduct({id:'GP-QA-LAM-Q272',code:'QA4Q272',name:'QA LoE 272 on 4 mm',manufacturer:'QA Lam',thicknessMm:4,coatingFamily:'lowe',allowedSurfaces:[2,3]}),cl=normalizeGlassProduct({id:'GP-QA-LAM-CL4',code:'QA4CL',name:'QA 4 mm Clear',manufacturer:'QA Lam',thicknessMm:4,coatingFamily:'uncoated'});
      DB.glassProduct.push(g,cl);
      const m=normalizeOrderMakeup({unitType:'double'}),pane=m.panes[1];
      pane.category='laminated';Object.assign(pane.laminated.outer,{manufacturer:g.manufacturer,thicknessMm:g.thicknessMm,visionType:'lowe',glassProductId:g.id});Object.assign(pane.laminated.inner,{manufacturer:cl.manufacturer,thicknessMm:cl.thicknessMm,glassProductId:cl.id});
      pane.coatingSurface=4;const saved=normalizeOrderMakeup(JSON.parse(JSON.stringify(m))),p=saved.panes[1];
      const host=document.createElement('div');host.innerHTML=salesLaminatedPlyFields(p,1,'outer','Outer ply');
      const buttons=[...host.querySelectorAll('[data-lam-coating]')].map(x=>x.textContent+(x.classList.contains('on')?'*':'')+(x.classList.contains('off-catalog')?'!':''));
      const route=salesRouteSurfaceTreatments(p,1,'outer')[0],summary=salesPaneProductSummary(p,1),doc=docMakeupFullLines(saved).join(' ');
      p.laminated.outer.coatingPosition='in_film';const film=salesRouteSurfaceTreatments(p,1,'outer')[0];
      const sheet=document.createElement('div');sheet.innerHTML=salesSheetMakeupHTML(saved);
      return {stale:p.coatingSurface,buttons,route:[route.surface,route.face,route.summary],film:[film.where,film.face],summary:summary.includes('Low-E #3'),doc:doc.includes('coating #3'),
        sheet:sheet.textContent.includes('Into film')&&!sheet.textContent.includes('Surface not selected'),batch:salesCoatingSurfaceOf(p,1,'outer'),inner:salesCoatingSurfaceOf(p,1,'inner')};
    }), {stale:null,buttons:['#3*','Into film!'],route:[3,'out','Low-E · #3'],film:['Into film','in'],summary:true,doc:true,sheet:true,batch:'film',inner:0});

    eq('route retains edge and body services and resolves mapped furnace, frit and painting stations', await t.p.evaluate(() => {
      const s=newShapeDef('rectangle');s.w='50';s.h='50';
      s.manufacturingItems=['hole','hinge','clamp','patch'].map((type,i)=>shapeNormalizeManufacturingItem({id:'item'+i,type,edge:'left',distance:10,diameter:'1',model:'Test model'}));
      s.features=[{type:'hole',diameter:'1/2',x:'3',y:'4'},{type:'hardware',name:'Legacy prep',edgeId:'B',distance:'10'},{type:'cutout'},{type:'radius',radius:'1'},{type:'stamp'}, {type:'sandblast',coverage:'pattern',side:'back'}];
      const all=Object.keys(SALES_ROUTE_EDGE_OP).filter(t=>!shapeIsLamiOnlyOp(t));
      const groups=[{id:'A',length:50,ops:all.map(type=>({type}))}];
      const pane=salesDefaultPane(0);pane.visionType='frit';pane.frit.surface=2;
      const sp=salesDefaultPane(0);sp.category='spandrel';sp.spandrel.surface=1;
      const ops=JSON.parse(JSON.stringify(DB.serviceRate));
      DB.serviceRate.find(x=>x.id==='heat_strengthening').station='CUSTOM-HEAT';
      DB.serviceRate.find(x=>x.id==='ceramic_frit').station='CUSTOM-FRIT';
      DB.serviceRate.find(x=>x.id==='painting').station='CUSTOM-PAINT';
      const row=salesRouteLiteStations(s,{valid:true,cutting:{valid:true,width:50,height:50}},groups,'HS',
        salesRouteSurfaceTreatments(pane,0).concat(salesRouteSurfaceTreatments(sp,0)));
      DB.serviceRate=ops;
      const codes=row.list.map(s=>s.code),text=row.list.flatMap(s=>s.items).join(' ');
      return {edges:all.every(t=>text.includes(t)),body:['HOLE','HINGE','CLAMP','PATCH','INTERNAL CUTOUT','RADIUS CORNER','SANDBLAST','HARDWARE Legacy prep','HOLE Ø 1/2','BACK'].every(t=>text.includes(t)),
        order:codes.indexOf('CUSTOM-FRIT')<codes.indexOf('CUSTOM-HEAT')&&codes.indexOf('CUSTOM-HEAT')<codes.indexOf('CUSTOM-PAINT'),
        furnace:row.list.find(s=>s.code==='CUSTOM-HEAT').items.length,oldFurnace:codes.includes('HEAT')};
    }), {edges:true,body:true,order:true,furnace:2,oldFurnace:false});

    eq('single Frit sheet includes specification, surface, route and pcs; free text is escaped', await t.p.evaluate(() => {
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];
      const pane=m.panes[0];pane.visionType='frit';Object.assign(pane.frit,{surface:2,color:'White',pattern:'2 x 2 square',marking:'<img src=x onerror=alert(1)>'});
      const line=normalizeSalesOrderLine({makeupId:m.id,width16:800,height16:800,qty:1});soDraft.lines=[line];
      const shape=salesLineGeometryShape(line);shape.ownerLineId=line.id;
      const result=ShapeModule.compute(shape),svg=salesFritDecorateSvg(ShapeModule.productionSvg(result,{sheet:true}),shape,result,shapeProductionDrawingFrame(result,{sheet:true}));
      const host=document.createElement('div');host.innerHTML=salesShapeSheetHTML(shape,result,svg,'');
      const out={text:['Frit','White','2 x 2 square','#2','CERP'].every(x=>host.textContent.includes(x)),
        qty:host.querySelector('.sheet-qty').textContent,face:host.querySelector('.mk-pane').classList.contains('coat-in'),
        escaped:host.querySelectorAll('img').length===0&&host.textContent.replace(/\s/g,'').includes('<imgsrc=xonerror=alert(1)>')};
      soDraft=null;return out;
    }), {text:true,qty:'1 pc',face:true,escaped:true});

    eq('route keeps distinct Miter / Bevel parameters and the surface side', await t.p.evaluate(() => {
      const groups=[
        {id:'A',ops:[{type:'Mitering',angle:45,side:'front'}]},
        {id:'B',ops:[{type:'Mitering',angle:22.5,side:'back'}]},
        {id:'C',ops:[{type:'Beveling',width:'1/2',side:'front'}]},
        {id:'D',ops:[{type:'Mitering',angle:45,side:'front'}]}
      ];
      const list=salesRouteLiteStations(null,null,groups,'AN').list,at=c=>(list.find(s=>s.code===c)||{items:[]}).items;
      return {miter:at('MITER'),bevel:at('BEVEL')};
    }), {miter:['A, D · Mitering 45° · Front','B · Mitering 22.5° · Back'],bevel:['C · Beveling · Width 1/2″ · Front']});

    eq('route collapses a perimeter-wide edge operation but keeps partial sides', await t.p.evaluate(() => {
      const all=['E:PV1','E:PV2','E:PV3','E:PV4'].map(id=>({id:id,ops:[{type:'Rough Arris'}]}));
      const mixed=[
        {id:'A',ops:[{type:'Flat Polish'}]},
        {id:'B',ops:[{type:'Flat Polish'}]},
        {id:'C',ops:[{type:'Flat Polish'}]},
        {id:'D',ops:[{type:'Beveling',width:'1/2',side:'front'}]}
      ];
      const items=(groups,c)=>(salesRouteLiteStations(null,null,groups,'AN').list.find(s=>s.code===c)||{items:[]}).items;
      return {all:items(all,'ARRIS'),polish:items(mixed,'POLISH'),bevel:items(mixed,'BEVEL')};
    }), {all:['Rough Arris'],polish:['A, B, C · Flat Polish'],bevel:['D · Beveling · Width 1/2″ · Front']});

    eq('route uses each lite cutting size and its own body services', await t.p.evaluate(() => {
      const old=soDraft;soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];
      m.unitType='double';m.panes=[salesDefaultPane(0),salesDefaultPane(1)];
      const line=normalizeSalesOrderLine({makeupId:m.id,width16:800,height16:800,qty:1});soDraft.lines=[line];
      const shape=salesLineGeometryShape(line),own=normalizeShapeDef(Object.assign(newShapeDef('rectangle'),{w:'30',h:'40',ownerLineId:line.id,
        manufacturingItems:[{id:'own-hole',type:'hole',diameter:'1',hDistance:'5',vDistance:'5'}]}));
      DB.shapeDef.push(own);line.liteShapes={'1':normalizeShapeRef({id:own.id,revision:own.revision})};
      const plan=salesEffectiveCuttingPlan(line,shape,soDraft),route=salesPrintRoute(line,soDraft,shape,ShapeModule.compute(shape));
      const out={cuts:route.lites.map((l,i)=>l.stations.find(s=>s.code==='CUT').items[0]===dimIn16(plan.lites[i].cutW)+' × '+dimIn16(plan.lites[i].cutH)),
        different:plan.lites[0].cutW!==plan.lites[1].cutW,
        holes:route.lites.map(l=>l.stations.some(s=>s.code==='DRILL'&&s.items.some(t=>t.includes('HOLE'))))};
      DB.shapeDef=DB.shapeDef.filter(s=>s.id!==own.id);soDraft=old;return out;
    }), {cuts:[true,true],different:true,holes:[false,true]});

    eq('FT + HST stays in the existing heat dropdown and persists per ply', await t.p.evaluate(() => {
      tab='sales';render();salesOrderNew();const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];
      salesPaneSetHeat(0,'HT-FT-HST');
      const el=document.createElement('div');el.innerHTML=salesHeatField(m.panes[0],0);
      const out={options:[...el.querySelector('select').options].map(x=>x.value),selected:el.querySelector('select').value,
        stored:[m.panes[0].heatTreatmentId,m.panes[0].heatSoak]};
      m.panes[0].category='laminated';salesPaneSetLamPlyHeat(0,'outer','HT-FT-HST');salesPaneSetLamPlyHeat(0,'inner','HT-HS');
      const saved=normalizeSalesOrder(JSON.parse(JSON.stringify(soDraft))),p=saved.makeups[0].panes[0];
      out.plies=[p.laminated.outer.heatTreatmentId,p.laminated.outer.heatSoak,p.laminated.inner.heatTreatmentId,p.laminated.inner.heatSoak];
      out.summary=salesPaneProductSummary(p,0).includes('FT + HST');
      salesPaneSetLamPlyHeat(0,'outer','HT-AN');out.cleared=m.panes[0].laminated.outer.heatSoak;
      out.invalid=normalizeSalesPane({heatTreatmentId:'HT-HS',heatSoak:true},0).heatSoak;
      soDraft=null;return out;
    }), {options:['HT-AN','HT-HS','HT-FT','HT-FT-HST'],selected:'HT-FT-HST',stored:['HT-FT',true],
      plies:['HT-FT',true,'HT-HS',false],summary:true,cleared:false,invalid:false});

    eq('HST is a separate route visit and charge for the selected glass only', await t.p.evaluate(() => {
      soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='double';m.panes=[salesDefaultPane(0),salesDefaultPane(1)];
      const p=m.panes[1];p.category='laminated';salesSetHeatChoice(p.laminated.inner,'HT-FT-HST');
      Object.assign(p.laminated.inner.frit,{enabled:true,position:'outside'});
      const line=normalizeSalesOrderLine({makeupId:m.id,width16:800,height16:800,qty:2});soDraft.lines=[line];
      const s=salesLineGeometryShape(line),r=ShapeModule.compute(s),rows=salesPrintRoute(line,soDraft,s,r).lites;
      const target=rows[2].stations,ops=target.flatMap(s=>s.items);
      const charges=salesLineChargeRows(line).filter(x=>x.key.startsWith('HEATSOAK:'));
      const out={labels:rows.map(x=>x.label),soaks:rows.map(x=>x.stations.filter(s=>s.operation==='heat_soak').length),
        order:ops.indexOf('TEMPERING')<ops.indexOf('HEAT SOAK')&&ops.indexOf('HEAT SOAK')<ops.indexOf(salesRouteStationName('LAM')),
        chargeCount:charges.length,basis:charges[0].basis,rate:charges[0].catalogRate,unit:charges[0].unit,
        glass:rows[2].glass.includes('FT + HST'),drawing:salesSheetPlyText(p.laminated.inner).includes('FT + HST')};
      soDraft=null;return out;
    }), {labels:['Lite 1','Lite 2a','Lite 2b'],soaks:[0,0,1],order:true,chargeCount:1,basis:2500/144,rate:5,unit:'ft²',glass:true,drawing:true});

    eq('Frit first-dot setout uses the four corners and accepts zero margins', await t.p.evaluate(() => {
      const s=Object.assign(newShapeDef('rectangle'),{w:'40',h:'30'}),r=ShapeModule.compute(s);
      const points=['Top right','Top left','Bottom right','Bottom left'].map(marginFrom=>{
        const d=salesFritFirstDot({paneIndex:0,spec:{marginFrom,marginW16:16,marginH16:32}},s,r);return [d.valid,d.x,d.y];
      });
      const zero=salesFritFirstDot({paneIndex:0,spec:{marginFrom:'Top right',marginW16:0,marginH16:0}},s,r);
      const invalid=salesFritFirstDot({paneIndex:0,spec:{marginFrom:'Top right',marginW16:1000,marginH16:0}},s,r);
      return {points,zero:[zero.valid,zero.x,zero.y],outside:invalid.valid};
    }), {points:[[true,39,28],[true,1,28],[true,39,2],[true,1,2]],zero:[true,40,30],outside:false});

    eq('Frit pattern samples preserve spacing, dots are bold and filled (owner 27.11: «точка — более чётко»), Custom never draws a guessed pattern', await t.p.evaluate(() => {
      const p=salesDefaultPane(0);p.visionType='frit';p.frit.surface=2;
      const rows=['2 x 2 square','4 x 4 square','2 x 2 diamond','4 x 4 diamond','Custom — see silk screen sheet'].map(pattern=>{
        p.frit.pattern=pattern;const t=salesRouteSurfaceTreatments(p,0)[0],record={id:'F1',label:'Lite 1',treatment:t,spec:t.spec};
        const el=document.createElement('div');el.innerHTML='<svg>'+salesFritSampleSvg(record,0,0,'').svg+'</svg>';
        const dots=[...el.querySelectorAll('circle')];return {count:dots.length,white:dots.every(c=>c.getAttribute('fill')==='#9aa3aa'),
          outline:dots.every(c=>c.getAttribute('stroke')==='#111'&&+c.getAttribute('stroke-width')>=1),custom:el.textContent.includes('See silk screen sheet')};
      });return rows;
    }), [{count:25,white:true,outline:true,custom:false},{count:9,white:true,outline:true,custom:false},
      {count:41,white:true,outline:true,custom:false},{count:13,white:true,outline:true,custom:false},{count:0,white:true,outline:true,custom:true}]);

    eq('Frit sample sits in the middle of the glass (owner 27.11) and annotations leave geometry and exports intact', await t.p.evaluate(() => {
      tab='sales';salesOrderNew();salesSetUnitType('single');
      soDraft.lines[0].width16=640;soDraft.lines[0].height16=640;
      const m=soDraft.makeups[0];m.panes[0].visionType='frit';m.panes[0].frit.surface=2;
      salesOrderConfigureShape(0);sView='production';render();
      const r=shapeDraftResult(),fp=r.fingerprint,payload=JSON.stringify(ShapeModule.machinePayload(r)),dxf=ShapeModule.genericDxf(r);
      const T=shapeDrawnPreviewTransform(r,{sheet:true}),svg=shapeDrawnProductionSvg(r,false,{sheet:true});
      const el=document.createElement('div');el.innerHTML=svg;
      const sample=el.querySelector('.frit-pattern-sample'),x=+sample.getAttribute('transform').match(/translate\(([^ ]+)/)[1];
      const out={inside:el.querySelector('svg').getAttribute('data-frit-inside')==='true'&&x>T.X(T.b.minX)&&x<T.X(T.b.maxX),samples:el.querySelectorAll('.frit-pattern-sample').length,dots:el.querySelectorAll('.frit-first-dot').length,
        markers:[...el.querySelectorAll('.frit-first-dot')].map(x=>[+x.dataset.x,+x.dataset.y]),
        noDouble:salesFritDecorateSvg(svg,sDraft,r,T)===svg,
        geometry:shapeDraftResult().fingerprint===fp&&JSON.stringify(ShapeModule.machinePayload(shapeDraftResult()))===payload&&ShapeModule.genericDxf(shapeDraftResult())===dxf,
        cutting:!ShapeModule.cuttingSvg(r).includes('frit-pattern-sample')};
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'frit-move-test',type:'hole',x:8,y:8,diameter:'1'})];render();
      sManufacturingPlace={type:'hole',diameter:'1',moveId:'frit-move-test'};
      const live=document.querySelector('#shapeLivePreview>svg'),target=live.querySelector('.frit-pattern-sample');
      const beforeItems=(sDraft.manufacturingItems||[]).length;
      shapePlaceManufacturingFromEvent({clientX:0,clientY:0,target},live);
      out.sampleIgnored=(sDraft.manufacturingItems||[]).length===beforeItems;
      const frame=shapeDrawnPreviewTransform(shapeDraftResult()),pt=live.createSVGPoint();pt.x=frame.X(20);pt.y=frame.Y(20);
      const screen=pt.matrixTransform(live.getScreenCTM());
      shapePlaceManufacturingFromEvent({clientX:screen.x,clientY:screen.y,target:live},live);
      const item=sDraft.manufacturingItems[sDraft.manufacturingItems.length-1];out.placement=[item.x,item.y];
      cancelShapeEdit();return out;
    }), {inside:true,samples:1,dots:1,markers:[[39,39]],noDouble:true,geometry:true,cutting:true,sampleIgnored:true,placement:[20,20]});

    /* Пакет — один лист, но путь у каждого стекла свой: хендоф 9м, каждое стекло
       отдельный объект, сборка пакета — точка слияния. */
    eq('у пакета своя полоса маршрута на каждый лайт и одна станция слияния', await t.p.evaluate(() => {
      DB.glassProduct=[normalizeGlassProduct({id:'G10',code:'CL10',name:'Clear 10mm',thicknessMm:10,actualThicknessMm:9.7}),
        normalizeGlassProduct({id:'G6',code:'CL6',name:'Clear 6mm',thicknessMm:6,actualThicknessMm:5.85})];
      soDraft=newSalesOrderDraft();
      const m=soDraft.makeups[0];m.unitType='double';m.panes=[salesDefaultPane(0),salesDefaultPane(1)];
      m.panes[0].glassProductId='G10';m.panes[0].thicknessMm=10;m.panes[0].heatTreatmentId='HT-FT';
      m.panes[1].glassProductId='G6';m.panes[1].thicknessMm=6;m.panes[1].heatTreatmentId='HT-AN';
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:800,height16:1280});
      soDraft.lines=[line];
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='50';sDraft.h='80';
      salesBridge={kind:'shape',lineId:line.id};
      addShapeFeature('stamp');sView='production';render();
      const route=salesPrintRoute(line,soDraft,sDraft,shapeDraftResult());
      const out={lites:route.lites.length,merge:route.merge,
        labels:route.lites.map(function(l){return l.label;}),
        /* Штамп ставит печь: на отожжённом лайте его быть не может. */
        heat:route.lites.map(function(l){
          var h=l.stations.filter(function(s){return s.code==='HEAT';})[0];
          return h?h.items.length:0;})};
      soDraft=null;salesBridge=null;sEdit=null;sDraft=null;render();return out;
    }), {lites:2,merge:'IGU',labels:['Lite 1','Lite 2'],heat:[2,0]});

    /* Фигура из библиотеки заказа не имеет: поля пустые, лист печатается. */
    eq('лист библиотечной фигуры печатается с пустыми полями заказа', await t.p.evaluate(() => {
      soDraft=null;salesBridge=null;
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='20';sDraft.h='40';
      sView='production';render();
      const r=shapeDraftResult();
      const ok=printSheetPrepare(salesShapeSheetHTML(sDraft,r,shapeDrawnProductionSvg(r,false,{sheet:true}),
        'PRODUCTION DRAWING'),'',salesSheetFitDrawing);
      const host=document.getElementById('printSheetHost');
      const out={prepared:ok,
        idCells:[...host.querySelectorAll('.sheet-id b')].map(function(x){return x.textContent;}),
        cells:host.querySelectorAll('.sheet-who b').length,
        values:[...host.querySelectorAll('.sheet-who b')].map(function(x){return x.textContent;}),
        makeup:host.querySelectorAll('.sheet-mk-rows').length,
        lite:host.querySelectorAll('.sheet-lite-name').length,
        stations:[...host.querySelectorAll('.sheet-route .sheet-leg:not(.sheet-merge) b')].map(function(x){return x.textContent;})};
      printSheetCleanup();sEdit=null;sDraft=null;render();return out;
    }), {prepared:true,idCells:['','',''],cells:2,values:['',''],makeup:0,lite:0,stations:['CUT']});

    /* Раскладка у листа ОДНА на все фигуры: владелец — «для узких низких
       широких эта шапка с заказчиком, мейкапом и чертежами база». Полоса
       сведений сверху во всю ширину, чертёж под ней во всю ширину; от фигуры к
       фигуре не меняется ничего, кроме самого чертежа. */
    eq('лист устроен одинаково у любой фигуры: полоса сверху, чертёж под ней', await t.p.evaluate(async () => {
      const seen={};
      for(const c of [{n:'tall',w:'12',h:'36'},{n:'wide',w:'60',h:'80'}]){
        soDraft=newSalesOrderDraft();
        const m=soDraft.makeups[0];m.unitType='double';
        m.panes=[salesDefaultPane(0),salesDefaultPane(1)];
        const line=normalizeSalesOrderLine({makeupId:m.id,qty:10,
          width16:Math.round(+c.w*16),height16:Math.round(+c.h*16)});
        soDraft.lines=[line];
        tab='configurators';subtab='shape';openShapeNew('rectangle');
        sDraft.w=c.w;sDraft.h=c.h;salesBridge={kind:'shape',lineId:line.id};
        sView='production';render();
        const r=shapeDraftResult();
        printSheetPrepare(salesShapeSheetHTML(sDraft,r,shapeDrawnProductionSvg(r,false,{sheet:true}),
          'PRODUCTION DRAWING'),'',salesSheetFitDrawing);
        const host=document.getElementById('printSheetHost');
        const body=host.querySelector('.sheet-body').getBoundingClientRect();
        const side=host.querySelector('.sheet-side').getBoundingClientRect();
        const field=host.querySelector('.sheet-field').getBoundingClientRect();
        const sheet=host.querySelector('.print-shape-sheet').getBoundingClientRect();
        seen[c.n]={
          /* Полоса стоит первой и занимает всю ширину, чертёж идёт под ней. */
          strip:[Math.round(side.left-body.left),Math.round(side.top-body.top),Math.round(side.width)],
          fieldFull:Math.round(field.width)===Math.round(body.width),
          fieldUnder:Math.round(field.top)>=Math.round(side.bottom),
          /* Порядок в полосе: изделие, числа, состав. */
          order:[...host.querySelectorAll('.sheet-side>div')]
            .sort((a,b)=>a.getBoundingClientRect().left-b.getBoundingClientRect().left)
            .map(x=>x.className),
          /* Количество — третья строка блока изделия. */
          nameLines:[...host.querySelectorAll('.sheet-name>div')].map(x=>x.className),
          /* Маршрут и подвал остаются на листе, ничего не выдавлено. */
          fits:Math.round(sheet.height)<=host.clientHeight};
        printSheetCleanup();
      }
      soDraft=null;salesBridge=null;sEdit=null;sDraft=null;render();
      return {same:JSON.stringify(seen.tall.strip)===JSON.stringify(seen.wide.strip),
        under:seen.tall.fieldUnder&&seen.wide.fieldUnder,
        full:seen.tall.fieldFull&&seen.wide.fieldFull,
        order:seen.tall.order,nameLines:seen.tall.nameLines,
        fits:seen.tall.fits&&seen.wide.fits};
    }), {same:true,under:true,full:true,
      order:['sheet-name','sheet-nums','sheet-mk'],
      nameLines:['sheet-title','sheet-spec','sheet-qty'],fits:true});

    /* Одинарное стекло тоже подписано в маршруте: без подписи слева зияла
       пустая колонка, и строка начиналась с провала. Заодно проверяем, что
       оболочка объявлена светлой — иначе браузер красит РОДНЫЕ чекбоксы и
       списки по системной теме, и в тёмной системе они чернеют. */
    eq('маршрут подписывает и одинарное стекло, оболочка объявлена светлой', await t.p.evaluate(() => {
      soDraft=newSalesOrderDraft();
      const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];m.cavities=[];
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:48*16,height16:36*16});
      soDraft.lines=[line];
      tab='configurators';subtab='shape';openShapeNew('rectangle');
      sDraft.w='48';sDraft.h='36';salesBridge={kind:'shape',lineId:line.id};
      sView='production';render();
      const r=shapeDraftResult();
      printSheetPrepare(salesShapeSheetHTML(sDraft,r,shapeDrawnProductionSvg(r,false,{sheet:true}),
        'PRODUCTION DRAWING'),'',salesSheetFitDrawing);
      const host=document.getElementById('printSheetHost');
      const leg=host.querySelector('.sheet-leg');
      const sheet=host.querySelector('.print-shape-sheet');
      const out={label:leg.querySelector('span')?leg.querySelector('span').textContent:'',
        bare:host.querySelectorAll('.sheet-leg.bare').length,
        scheme:getComputedStyle(document.documentElement).colorScheme,
        /* Штриховки слоёв нарисованы фоном: без exact браузер фоны не печатает,
           и с бумаги пропадали покрытие, распорка и плёнка. */
        printAdjust:getComputedStyle(sheet).printColorAdjust||
          getComputedStyle(sheet).webkitPrintColorAdjust};
      printSheetCleanup();soDraft=null;salesBridge=null;sEdit=null;sDraft=null;render();
      return out;
    }), {label:'Lite 1 · CL6 · AN',bare:0,scheme:'light',printAdjust:'exact'});

    /* Размеры рёбер стояли ВНУТРИ контура: нормаль бралась из соглашения об
       обходе, а не из проверки. Справа они наезжали на угловые подписи и на
       габаритную стрелку. Заодно ребро по оси получает настоящую размерную
       линию, а дюймы набраны крупнее. */
    /* С 14.12.2026 линия со стрелками — и у наклонной стороны (D): стрелок 4, было 3. */
    eq('размеры рёбер стоят снаружи контура, у осевого и у наклонного ребра есть размерная линия', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('raked');
      sDraft.w='48';sDraft.h='36';sDraft.params.leftDrop='0';sDraft.params.rightDrop='16';
      sView='production';render();
      const r=shapeDraftResult();
      const host=document.createElement('div');
      host.innerHTML=shapeDrawnProductionSvg(r,false,{metric:{}});
      document.body.appendChild(host);
      /* Контур в экранных координатах — по нему и судим, снаружи ли подпись. */
      const d=host.querySelector('.shape-metric-contour').getAttribute('d');
      const poly=d.replace(/[MLZ]/g,' ').trim().split(/\s+/).map(Number);
      const P=[];for(let i=0;i<poly.length;i+=2)P.push([poly[i],poly[i+1]]);
      const inside=(p,P)=>{let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){
        const a=P[i],b=P[j];
        if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
      const labels=[...host.querySelectorAll('.shape-metric-length')].map(x=>({
        edge:x.getAttribute('data-edge-id'),
        inside:inside([+x.getAttribute('x'),+x.getAttribute('y')],P)}));
      const out={edges:labels.map(x=>x.edge).sort(),
        anyInside:labels.some(x=>x.inside),
        /* У вертикального ребра C появились стрелки размерной линии. */
        arrows:host.innerHTML.split('marker-start="url(#shapeMetricArrow)"').length-1,
         inchArrows:host.innerHTML.split('marker-start="url(#shapeInchArrow)"').length-1,
         inchSize:host.querySelector('.shape-inch-edge-reference')?.getAttribute('font-size')||null};
      host.remove();sEdit=null;sDraft=null;render();
      return out;
    }), {edges:['C','D'],anyInside:false,arrows:4,inchArrows:0,inchSize:'13.5'});

    eq('дюймовые осевые рёбра получают стрелки, а операция остаётся отдельной меткой', await t.p.evaluate(() => {
      const oldMetric=sMetricDetail;sMetricDetail=false;
      tab='configurators';subtab='shape';openShapeNew('raked');
      sDraft.w='48';sDraft.h='36';sDraft.params.leftDrop='0';sDraft.params.rightDrop='16';
      let r=shapeDraftResult(),groups=shapeEdgeGroups(r.geometry);
      const axis=groups.filter(g=>g.segments.length===1&&((Math.abs(g.segments[0].p2[0]-g.segments[0].p1[0])<1e-7)||(Math.abs(g.segments[0].p2[1]-g.segments[0].p1[1])<1e-7))).map(g=>g.id);
      const angled=groups.map(g=>g.id).find(id=>!axis.includes(id));
      sDraft.edgeOps[axis[0]]=[shapeNormalizeOp({type:'Rough Arris'})];r=shapeDraftResult();
      const make=extra=>{const h=document.createElement('div');h.innerHTML=shapeDrawnProductionSvg(r,false,extra);return h;};
      const screen=make(),printed=make({sheet:true});
      const dim=screen.querySelector('.shape-inch-edge-dimension[data-edge-id="'+axis[0]+'"]');
      const op=screen.querySelector('.shape-edge-operation-label[data-edge-id="'+axis[0]+'"]');
      const out={axis:axis.length>0&&axis.every(id=>!!screen.querySelector('.shape-inch-edge-dimension[data-edge-id="'+id+'"]')),
        angled:!!angled&&!screen.querySelector('.shape-inch-edge-dimension[data-edge-id="'+angled+'"]')&&!!screen.querySelector('.shape-edge-label-outside[data-edge-id="'+angled+'"]'),
        arrows:!!dim&&!!dim.querySelector('line[marker-start="url(#shapeInchArrow)"]'),
        operation:op&&op.textContent,separate:!!dim&&!dim.textContent.includes('RA'),
        printed:axis.every(id=>!!printed.querySelector('.shape-inch-edge-dimension[data-edge-id="'+id+'"]'))};
      sMetricDetail=oldMetric;sEdit=null;sDraft=null;render();return out;
    }), {axis:true,angled:true,arrows:true,operation:'RA',separate:true,printed:true});

    eq('печатный Metric Detail сохраняет компактное дюймовое эхо', await t.p.evaluate(() => {
      const oldMetric=sMetricDetail,oldPrintSheet=printSheet;sMetricDetail=true;
      /* Shape открывается с чистого (17.11.2026): Metric detail включаем после входа. */
      tab='configurators';subtab='shape';openShapeNew('smart');sMetricDetail=true;sDraft.w='48';sDraft.h='36';setShapeC('36');sView='production';render();
      const r=shapeDraftResult(),screen=document.createElement('div'),printed=document.createElement('div');
      screen.innerHTML=shapeDrawnProductionSvg(r,false);printed.innerHTML=shapeDrawnProductionSvg(r,false,{sheet:true});
      const compact=[...printed.querySelectorAll('.shape-inch-compact')],vb=printed.querySelector('svg').getAttribute('viewBox').split(/\s+/).map(Number),captured=[];
      printSheet=function(html){captured.push(html);return true;};shapePrintDrawing();printSheet=oldPrintSheet;
      const viaPrint=document.createElement('div');viaPrint.innerHTML=captured[0]||'';
      const edgeInches=[...printed.querySelectorAll('.shape-inch-edge-reference')],overallInches=[...printed.querySelectorAll('.shape-inch-overall .shape-inch-compact')];
      const out={screen:screen.querySelectorAll('.shape-inch-reference').length>0,
        compact:compact.length>=2&&edgeInches.every(x=>x.getAttribute('font-size')==='13.5')&&overallInches.every(x=>x.getAttribute('font-size')==='15'),
        noSecondChains:printed.querySelectorAll('line[marker-start="url(#shapeInchArrow)"]').length===0,
        coordinates:compact.every(x=>+x.getAttribute('x')>=0&&+x.getAttribute('x')<=vb[2]&&+x.getAttribute('y')>=0&&+x.getAttribute('y')<=vb[3]),
        throughPrint:viaPrint.querySelectorAll('.shape-inch-compact').length>=2};
      sMetricDetail=oldMetric;sEdit=null;sDraft=null;render();return out;
    }), {screen:true,compact:true,noSecondChains:true,coordinates:true,throughPrint:true});

    /* Печатный хост был задан в пикселях под книжный Letter. На бумаге это
       неверно всегда: в книжной он ШИРЕ печатного поля и лист обрезался по
       краю, в альбомной — уже его, и треть страницы пустовала. Размер листа на
       печати задаёт страница, а не константа. Проверяем в обеих ориентациях. */
    eq('лист занимает печатное поле в обеих ориентациях', await t.p.evaluate(() => {
      soDraft=newSalesOrderDraft();
      const m=soDraft.makeups[0];m.unitType='double';
      m.panes=[salesDefaultPane(0),salesDefaultPane(1)];
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:2,width16:26*16,height16:28*16});
      soDraft.lines=[line];
      tab='configurators';subtab='shape';openShapeNew('triangle');
      sDraft.w='26';sDraft.h='28';salesBridge={kind:'shape',lineId:line.id};
      sView='production';render();
      const r=shapeDraftResult();
      printSheetPrepare(salesShapeSheetHTML(sDraft,r,shapeDrawnProductionSvg(r,false,{sheet:true}),
        'PRODUCTION DRAWING'),'',salesSheetFitDrawing);
      return true;
    }) && await (async () => {
      await t.p.emulateMedia({media:'print'});
      const out={};
      for(const [name,size] of [['portrait',{width:748,height:988}],['landscape',{width:988,height:748}]]){
        await t.p.setViewportSize(size);
        out[name]=await t.p.evaluate(() => {
          const h=document.getElementById('printSheetHost');
          const w=Math.round(h.getBoundingClientRect().width);
          const sh=Math.round(h.querySelector('.print-shape-sheet').getBoundingClientRect().height);
          return {fills:w===window.innerWidth,fits:sh<=window.innerHeight};
        });
      }
      await t.p.emulateMedia({media:null});
      await t.p.setViewportSize({width:1280,height:900});
      await t.p.evaluate(() => {
        printSheetCleanup();soDraft=null;salesBridge=null;sEdit=null;sDraft=null;render();
      });
      return out;
    })(), {portrait:{fills:true,fits:true},landscape:{fills:true,fits:true}});

    /* Ламинат — это ДВА стекла и плёнка между ними. Лист считал вес по одной
       панели, и 6 + 6 весил как шестёрка: вдвое меньше настоящего. */
    eq('вес ламината складывается из обоих стёкол и плёнки', await t.p.evaluate(() => {
      DB.glassProduct=[normalizeGlassProduct({id:'G6',code:'CL6',name:'Clear 6mm',
        thicknessMm:6,actualThicknessMm:5.66,substrate:'clear',coatingFamily:'uncoated'})];
      soDraft=newSalesOrderDraft();
      const m=soDraft.makeups[0];m.unitType='single';m.cavities=[];
      const pane=salesDefaultPane(0);pane.category='laminated';
      pane.laminated.outer.glassProductId='G6';pane.laminated.outer.thicknessMm=6;
      pane.laminated.inner.glassProductId='G6';pane.laminated.inner.thicknessMm=6;
      m.panes=[pane];
      /* Плотность плёнки — норма веса, не число в коде (этап 5, часть 3). */
      const fid=pane.laminated.interlayers[0].productId;DB.materialWeightRates=(DB.materialWeightRates||[]).filter(r=>r.key!=='film:'+fid).concat([{key:'film:'+fid,label:'Film',rate:1070,unit:'kg/m³',note:''}]);
      const line=normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:800,height16:1280});
      soDraft.lines=[line];
      tab='configurators';subtab='shape';openShapeNew('rectangle');
      sDraft.w='50';sDraft.h='80';salesBridge={kind:'shape',lineId:line.id};
      sView='production';render();
      const r=shapeDraftResult();
      printSheetPrepare(salesShapeSheetHTML(sDraft,r,shapeDrawnProductionSvg(r,false,{sheet:true}),
        'PRODUCTION DRAWING'),'',salesSheetFitDrawing);
      const host=document.getElementById('printSheetHost');
      /* 27.78 ft² = 2.5806 м². Стекло: 2 × 2.5806 × 0.00566 × 2500 = 73.0 кг.
         Плёнка 0.38 мм при 1070 кг/м³ добавляет килограмм. */
      const out={mass:(host.querySelector('.sheet-mass')||{}).textContent,
        ply:Math.round(glassWeightKg(glassProductById('G6'),27.7778).kg),
        /* Одинарное стекло той же шестёрки весит ровно вдвое меньше. Вес
           листа — расчёт заказа (этап 7 плана v1.16): та же строка с одним
           стеклом. */
        single:(function(){
          const mk=soDraft.makeups[0],keep=mk.panes,p1=salesDefaultPane(0);p1.glassProductId='G6';p1.thicknessMm=6;mk.panes=[p1];
          try{const w=salesSheetWeight(line,soDraft);return w?Math.round(w.kg):null;}finally{mk.panes=keep;}})(),
        /* Пакет и ламинат считают юнитами, а не штуками. */
        qty:(host.querySelector('.sheet-qty')||{}).textContent};
      printSheetCleanup();soDraft=null;salesBridge=null;sEdit=null;sDraft=null;render();
      return out;
    }), {mass:'27.78 sq ft · 74 kg',ply:37,single:37,qty:'1 unit'});

    /* Сквозной номер («вторая петля #2, патч за ней #3») убран: порядок ввода
       читался как номер изделия. */
    eq('у меток нет сквозного номера ни в карточке, ни на чертеже', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sView='production';
      sDraft.manufacturingItems=[
        shapeNormalizeManufacturingItem({id:'a',type:'hinge',edge:'left',distance:32,modelId:'hw-hinge-geneva-90',model:'Geneva 90'}),
        shapeNormalizeManufacturingItem({id:'b',type:'hinge',edge:'left',distance:4,modelId:'hw-hinge-geneva-90',model:'Geneva 90'}),
        shapeNormalizeManufacturingItem({id:'c',type:'patch',edge:'right',distance:34,modelId:'hw-patch-ph20',model:'PH20'}),
        shapeNormalizeManufacturingItem({id:'d',type:'clamp',edge:'bottom',distance:44.25})];
      sWorkspaceTab='cutout';render();
      const out={cards:[...document.querySelectorAll('.shape-mi-card-toggle b')].map(x=>x.textContent),
        labels:[...document.querySelectorAll('.shape-mi-marker>text')].map(x=>x.textContent)};
      sEdit=null;sDraft=null;render();return out;
    /* Карточки — новые сверху (владелец 11.12.2026: «новосозданный айтем — наверху»), метки на чертеже — по-прежнему. */
    }), {cards:['Clamp','Patch · PH20','Hinge · Geneva 90','Hinge · Geneva 90'],
      labels:['GEN90','GEN90','PH20','CLMP']});

    /* Зажим на нижней кромке рисовал ВЕРТИКАЛЬНУЮ цепочку с повёрнутым текстом:
       направление выводилось из ключа оси, а ключ `e` у фурнитуры о направлении
       не говорит ничего. Координата Y при этом вставала вместо X. */
    eq('размер фурнитуры на верхней и нижней кромке идёт горизонтально', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sView='production';
      sDraft.manufacturingItems=[
        shapeNormalizeManufacturingItem({id:'d',type:'clamp',edge:'bottom',distance:44.25}),
        shapeNormalizeManufacturingItem({id:'e',type:'hinge',edge:'left',distance:4})];
      sWorkspaceTab='cutout';render();
      function chain(cls){
        const g=document.querySelector('.shape-mi-marker.'+cls+' .shape-mi-prod-dims');
        const line=g.querySelector('line'),text=g.querySelector('text');
        return {horizontal:Math.abs(+line.getAttribute('y1')-+line.getAttribute('y2'))<0.5,
          rotated:!!(text.getAttribute('transform')||''),text:text.textContent};
      }
      const out={bottom:chain('clamp'),left:chain('hinge')};
      sEdit=null;sDraft=null;render();return out;
    }), {bottom:{horizontal:true,rotated:false,text:'44 1/4'},
      left:{horizontal:false,rotated:true,text:'4'}});

    eq('у фурнитуры навигация как у отверстия: привязка меняет показанное, но не хранимое', await t.p.evaluate(() => {
      const dim=()=>document.querySelector('.shape-mi-prod-dims text').textContent;
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='20';sDraft.h='40';sView='production';
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'m1',type:'patch',edge:'left',distance:6})];
      sWorkspaceTab='cutout';render();
      const start=dim();
      shapeSetDimRef('m1','e','end');
      const fromTop={shown:dim(),stored:sDraft.manufacturingItems[0].distance};
      /* Ввод идёт ОТ ПРИВЯЗКИ, хранится по-прежнему от начала кромки. */
      shapeSetManufacturingDistance('m1','5');
      const typed={stored:sDraft.manufacturingItems[0].distance,shown:dim()};
      const card=document.querySelector('.shape-mi-card small').textContent;
      sEdit=null;sDraft=null;render();
      return {start,fromTop,typed,card};
    }), {start:'6',fromTop:{shown:'34',stored:6},typed:{stored:35,shown:'5'},
      card:'drawing onlyLeft · 5″ from the top corner to the center'});

    /* Владелец: «иногда патч прямо от края и странно указывать 0». Размер
       убирается с листа и возвращается по следу — насовсем он не пропадает. */
    eq('размер убирается с чертежа и возвращается по следу', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='20';sDraft.h='40';sView='production';
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'m1',type:'patch',edge:'left',distance:0})];
      sWorkspaceTab='cutout';render();
      const zero=document.querySelector('.shape-mi-prod-dims text').textContent;
      shapeFabDimToggle('m1','e');
      const hidden={chains:document.querySelectorAll('.shape-mi-prod-dims').length,ghost:document.querySelectorAll('.shape-dim-ghost').length};
      sManufacturingSelected='m1';render();
      const selected={ghost:document.querySelectorAll('.shape-dim-ghost').length};
      /* С 11.12.2026 размер Fabrication — подпись раскладки (как габарит): меню с полем числа, Show на месте Hide. */
      shapeLayoutSelect('m1:e');
      const menu=[...document.querySelectorAll('.shape-layout-menu .shape-dim-btn')].map(x=>x.textContent);
      shapeFabDimToggle('m1','e');
      const back={text:document.querySelector('.shape-mi-prod-dims text').textContent,dims:JSON.parse(JSON.stringify(sDraft.dims||{}))};
      const line=()=>JSON.stringify((sDraft.drawingLayout||{})['m1:e|line']||null);
      shapeFabDimStep('m1','e',2);const moved=line();shapeFabDimStep('m1','e',-2);
      const out={zero,hidden,selected,menu,back,moved,again:line()};
      sEdit=null;sDraft=null;sManufacturingSelected=null;sDimEdit=null;sLayoutEdit=null;render();
      return out;
    /* Кнопки подписаны знаками: словами «closer / further» они перестали
       помещаться, когда цифры размеров выросли до 14 px. «+» — от стекла: у левой кромки влево. */
    }), {zero:'0',hidden:{chains:0,ghost:0},selected:{ghost:1},menu:['−','+','A−','A+','↻','Show','Reset'],
      back:{text:'0',dims:{}},moved:'{"dx":-28}',again:'null'});

    /* Hide / Show и − / + в карточке перерисовывают только чертёж, без render() всего экрана: «+» был двумя перерисовками
       (меню чертежа и render()) — замер 15.12.2026: 104 мс против 48–64 при CPU ×4. Меню на чертеже кнопки карточки не
       открывают. Размер, спрятанный с чертежа, сразу меняет и надпись кнопки в карточке (раньше — только после render()). */
    eq('кнопки размера в карточке — одна перерисовка чертежа; Hide с чертежа меняет надпись в карточке', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='20';sDraft.h='40';sView='production';
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'m1',type:'patch',edge:'left',distance:3})];
      sWorkspaceTab='cutout';sManufacturingSelected='m1';sLayoutEdit=null;render();
      const card=()=>[...document.querySelectorAll('[data-on-click="shapeFabDimToggle"]')].map(b=>b.textContent+(b.classList.contains('off')?' off':'')).join();
      const line=()=>JSON.stringify((sDraft.drawingLayout||{})['m1:e|line']||null);
      const was=renderCount;
      shapeFabDimStep('m1','e',1);const step={line:line(),menu:sLayoutEdit};shapeFabDimStep('m1','e',-1);
      shapeFabDimToggle('m1','e');const hid={card:card(),hidden:shapeFabDimHidden('m1','e')};
      shapeFabDimToggle('m1','e');
      const renders=renderCount-was;
      shapeLayoutSelect('m1:e');shapeLayoutHide('m1:e');const fromDrawing=card();
      shapeLayoutShow('m1:e');const shown=card();
      sEdit=null;sDraft=null;sManufacturingSelected=null;sLayoutEdit=null;render();
      return {step,hid,renders,fromDrawing,shown};
    }), {step:{line:'{"dx":-14}',menu:null},hid:{card:'Show off',hidden:true},renders:0,fromDrawing:'Show off',shown:'Hide'});

    /* Владелец 15.12.2026: «кликнул, выбрал, двинул — и ничего не жду». Клик по числу открывает меню на готовом чертеже,
       без пересборки (shapeLayoutMenuQuick), фокус — в поле числа. Остальные действия мышью пересобирают чертёж не сразу:
       подпись сдвинута, меньше, повёрнута или бледнее уже в первом кадре (shapeLayoutLook), чертёж следом — один раз на
       несколько действий подряд и рисует то же самое. Клик, который браузер шлёт за отпусканием мыши, гасится, как гасила
       его пересборка сразу: метка петли под числом не выбирается. Настоящая мышь (isTrusted) — клик по числу и сдвиг
       подписи; дальше режим включаем руками, как это делает слушатель на window. */
    eq('клик на чертеже: подпись меняется сразу, чертёж следом — один раз на несколько действий', await (async () => {
      const at=await t.p.evaluate(() => {
        tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sView='production';
        sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'a',type:'hinge',edge:'left',distance:30,modelId:'hw-hinge-geneva-37',model:'Geneva 37'})];
        sWorkspaceTab='cutout';sLayoutEdit=null;sManufacturingSelected=null;render();
        window.__up=null;
        window.addEventListener('pointerup',()=>{window.__up={queued:sShapeRefreshQueued,menus:document.querySelectorAll('#shapeLivePreview .shape-dim-menu').length};},{once:true});
        const n=document.querySelector('#shapeLivePreview [data-layout-key="a:e"] text');n.scrollIntoView({block:'center'});
        const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,marker:!!n.closest('[data-on-click="shapeMiSelect"]')};
      });
      await t.p.mouse.click(at.x,at.y);
      const real=await t.p.evaluate(async marker => {
        const frame=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
        await frame();await frame();
        const out={marker,up:window.__up,menus:document.querySelectorAll('#shapeLivePreview .shape-dim-menu').length,edit:sLayoutEdit&&sLayoutEdit.key,
          focus:document.activeElement&&document.activeElement.getAttribute('data-layout-edit'),selected:sManufacturingSelected};
        window.__up=null;
        window.addEventListener('pointerup',()=>{window.__up={queued:sShapeRefreshQueued};},{once:true});
        const r=document.querySelector('#shapeLivePreview [data-layout-key="edge:B"] text').getBoundingClientRect();
        out.at=[r.x+r.width/2,r.y+r.height/2];return out;
      }, at.marker);
      await t.p.mouse.move(real.at[0],real.at[1]);await t.p.mouse.down();await t.p.mouse.move(real.at[0],real.at[1]-40,{steps:6});await t.p.mouse.up();
      delete real.at;
      return t.p.evaluate(async real => {
        const frame=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
        const drag={up:window.__up};
        await frame();await frame();
        drag.moved=!!(sDraft.drawingLayout['edge:B']&&(sDraft.drawingLayout['edge:B'].dx||sDraft.drawingLayout['edge:B'].dy));drag.queued=sShapeRefreshQueued;
        const R=window.refreshShapeEditor;let builds=0;
        window.refreshShapeEditor=function refreshShapeEditor(){if(!sShapeRefreshLater)builds++;return R.apply(this,arguments);};
        const item=k=>document.querySelector('#shapeLivePreview [data-layout-key="'+k+'"]');
        const mouse=f=>{sShapeRefreshLater=true;try{f();}finally{sShapeRefreshLater=false;}};
        mouse(()=>{shapeLayoutScale('feat:a',-1);shapeLayoutScale('feat:a',-1);shapeLayoutTurn('feat:a');});
        const look=item('feat:a').getAttribute('transform'),early=builds;
        await frame();await frame();
        const place={early,builds,same:item('feat:a').getAttribute('transform')===look,rec:JSON.stringify(sDraft.drawingLayout['feat:a'])};
        mouse(()=>shapeLayoutHide('feat:a'));
        const hide={fade:item('feat:a').style.opacity,early:builds};
        await frame();await frame();
        hide.builds=builds;hide.ghost=item('feat:a').classList.contains('shape-dim-ghost');
        window.refreshShapeEditor=R;
        sEdit=null;sDraft=null;sLayoutEdit=null;sManufacturingSelected=null;render();
        return {real,drag,place,hide};
      }, real);
    })(), {real:{marker:true,up:{queued:false,menus:1},menus:1,edit:'a:e',focus:'a:e',selected:null},drag:{up:{queued:true},moved:true,queued:false},
      place:{early:0,builds:1,same:true,rec:'{"scale":0.8,"turn":90}'},hide:{fade:'0.3',early:1,builds:2,ghost:true}});

    /* Меню числа открывают и закрывают на готовом чертеже (shapeLayoutMenuQuick): выбор подписи меняет на нём только класс
       active и само меню, поэтому разметка — та же, что после полной пересборки, у каждой подписи (и у следа скрытой); клик
       мимо закрывает меню без render(). Владелец 15.12.2026: «кликнул, выбрал, двинул — и ничего не жду». */
    eq('меню числа без пересборки чертежа: тот же DOM, что после пересборки, у каждой подписи; клик мимо — без render()', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sDraft=normalizeShapeDef(sDraft);
      const br=shapeDraftGeometry().vertices.find(v=>Math.abs(v.x-48)<1e-9&&Math.abs(v.y)<1e-9);
      sDraft.features=[{id:'r1',type:'radius',vertexId:br.id,radius:'4'},{id:'w1',type:'cutout',x:'26',y:'18',width:'10',height:'10',cornerRadius:'0'}];
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'mi-h',type:'hole',x:3,y:3,diameter:'1/2'}),shapeNormalizeManufacturingItem({id:'mi-g',type:'hinge',edge:'left',distance:10})];
      sDraft=normalizeShapeDef(sDraft);sDraft.drawingLayout={'edge:A':{hide:true}};sWorkspaceTab='cutout';sView='production';sLayoutEdit=null;render();
      const ser=n=>n.nodeType===3?n.nodeValue:n.nodeType!==1?'':'<'+n.nodeName+[...n.attributes].map(a=>a.name+'='+a.value).sort().join(' ')+'>'+[...n.childNodes].map(ser).join('')+'</>';
      const snap=()=>ser(document.getElementById('shapeLivePreview'));
      /* Пересборка «с нуля»: место меню она считает сама, а не берёт закреплённое быстрым путём. */
      const full=()=>{SHAPE_LAYOUT_MENU_AT={};SHAPE_LAYOUT_MENU_SHEET={};refreshShapeEditor();return snap();};
      let quick=0;const diff=[],Q=window.shapeLayoutMenuQuick;
      window.shapeLayoutMenuQuick=function shapeLayoutMenuQuick(k,w){const r=Q(k,w);if(r)quick++;return r;};
      const keys=[...new Set([...document.querySelectorAll('#shapeLivePreview [data-layout-key]')].map(e=>e.getAttribute('data-layout-key')))];
      keys.forEach(k=>{shapeLayoutSelect(k);const a=snap();if(a!==full())diff.push(k);});
      shapeLayoutSelect('edge:B');const before=renderCount;
      document.querySelector('.shape-workspace-toolbar').dispatchEvent(new MouseEvent('click',{bubbles:true}));
      const closed={renders:renderCount-before,edit:sLayoutEdit,menus:document.querySelectorAll('#shapeLivePreview .shape-dim-menu').length,same:snap()===full()};
      window.shapeLayoutMenuQuick=Q;sEdit=null;sDraft=null;sLayoutEdit=null;render();
      return {many:keys.length>=20,quick:quick>=keys.length-4,diff,closed};
    }), {many:true,quick:true,diff:[],closed:{renders:0,edit:null,menus:0,same:true}});

    /* A1 плана 15.12 (заметки 88668, 88669): параллелограмм 60 × 96 15/16, скос 50.80°. Отверстие ниже правой или выше
       левой вертикальной кромки: луч на его уровне упирался в скос, и Right / Left шли от скоса (17 7/16 вместо 23 7/16,
       38 15/16 вместо 41 3/8). Теперь — от вертикальной кромки, продолженной, с выносной от её конца. Где кромка прямо
       напротив — как было. Ввод Left не двигает Bottom (над скосом он меряется до кромки под отверстием) и наоборот. */
    eq('A1: Left / Right отверстия — от вертикальной кромки, продолженной; ввод одного числа не двигает другое', await t.p.evaluate(() => {
      const dxf=['0','SECTION','2','ENTITIES','0','LWPOLYLINE','8','0','90','4','70','1','10','0','20','0','10','60','20','48.9375','10','60','20','96.9375','10','0','20','48','0','ENDSEC','0','EOF'].join('\n');
      tab='configurators';subtab='shape';openShapeNew('smart');
      const pv=shapeParseFusionDxf(dxf).preview;sDraft.w=frac64(pv.width16/16);sDraft.h=frac64(pv.height16/16);
      sDraft.source={kind:'dxf',fileName:'88669.dxf',fileSize:1,uploadedAt:'2026-12-16T00:00:00.000Z',note:'',preview:pv};
      const hole=(id,x,y,h)=>shapeNormalizeManufacturingItem({id,type:'hole',x,y,diameter:'1',hRef:h,vRef:'bottom'});
      sDraft.manufacturingItems=[hole('in',24.875,34.5625,'left'),hole('r',36.5625,44.0625,'right'),hole('l',41.375,50,'left'),hole('k',7.25,20.1875,'left')];
      /* Bottom — по вертикали (↕): тест про Left / Right; «от кромки» — следующий тест. */
      sDraft.dims={};['in','r','l','k'].forEach(id=>{sDraft.dims[id]={v:{by:'v'}};});
      sWorkspaceTab='cutout';sView='production';render();
      const shown=id=>{const p=shapeManufacturingHolePosition(sDraft.manufacturingItems.find(i=>i.id===id));return [p.hDistance,p.vDistance,p.hExt?p.hExt.map(v=>+v.toFixed(4)):null];};
      const refs={in:shown('in'),r:shown('r'),l:shown('l')},ext=document.querySelectorAll('#shapeLivePreview .shape-ref-ext').length;
      shapeSetManufacturingHoleDistance('k','h','34');const left34=shown('k');
      shapeSetManufacturingHoleDistance('k','v','18');const bottom18=shown('k');
      shapeSetManufacturingHoleDistance('k','h','41 3/8');const left41=shown('k');
      sEdit=null;sDraft=null;render();
      return {refs,ext,left34,bottom18,left41};
    }), {refs:{in:[24.875,14.25,null],r:[23.4375,14.25,[60,48.9375]],l:[41.375,16.25,[0,48]]},ext:2,
      left34:[34,14.25,null],bottom18:[34,18,null],left41:[41.375,18,[0,48]]});

    /* Владелец 16.12.2026: «пусть будут все 3 опции — вертикаль, горизонтально, по кромке», «пусть базово будет от кромки».
       88669 — тот же параллелограмм: у отверстия над косой нижней кромкой Bottom 11 1/16 под прямым углом к ней, ↔ 17 1/2,
       ↕ 14 1/4. От прямой левой кромки выбора нет. Ввод числа и «метка держится за край» — по выбранному способу. */
    eq('размер от косой кромки: от кромки по умолчанию, ↔ или ↕ — в меню числа; ввод и метка держатся за выбранное', await t.p.evaluate(() => {
      const dxf=['0','SECTION','2','ENTITIES','0','LWPOLYLINE','8','0','90','4','70','1','10','0','20','0','10','60','20','48.9375','10','60','20','96.9375','10','0','20','48','0','ENDSEC','0','EOF'].join('\n');
      tab='configurators';subtab='shape';openShapeNew('smart');
      const pv=shapeParseFusionDxf(dxf).preview;sDraft.w=frac64(pv.width16/16);sDraft.h=frac64(pv.height16/16);
      sDraft.source={kind:'dxf',fileName:'88669.dxf',fileSize:1,uploadedAt:'2026-12-16T00:00:00.000Z',note:'',preview:pv};
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'in',type:'hole',x:24.875,y:34.5625,diameter:'1',hRef:'left',vRef:'bottom'})];
      sDraft.features=[shapeNormalizeFeature({id:'st',type:'stamp',x:'30',y:'40'})];
      sWorkspaceTab='cutout';sView='production';render();
      const item=()=>sDraft.manufacturingItems[0],shown=()=>{const p=shapeManufacturingHolePosition(item());return [p.hDistance,p.vDistance];};
      const on=k=>{const e=SHAPE_LAYOUT_EDIT[k];return e&&e.extra?e.extra.filter(b=>b[3]).map(b=>b[0]).join(''):null;};
      const turned=()=>!!document.querySelector('#shapeLivePreview [data-mb-dim="in:v"] > g[transform*="rotate"]');
      const sp=shapeStampPosition(sDraft.features[0],shapeManufacturingGeometry());
      const edge={n:shown(),h:on('in:h'),v:on('in:v'),turned:turned(),stamp:[sp.hDistance,sp.vDistance,on('st:v')]};
      shapeSetDimBy('in','h','v');const across={n:shown(),v:on('in:v'),turned:turned()};
      shapeSetDimBy('in','v','v');const up={n:shown(),v:on('in:v')};
      shapeSetDimBy('in','','v');const back={n:shown(),dims:JSON.stringify(sDraft.dims.in||null)};
      shapeSetManufacturingHoleDistance('in','v','12');const typed={n:shown(),grid:[item().x*16%1,item().y*16%1]};
      /* Raked 48 × 36 / 24: Top от косой кромки под прямым углом; стекло выросло до 48 — те же Left 12 и Top 7 3/4. */
      openShapeNew('raked');sDraft.w='48';sDraft.h='36';Object.assign(sDraft.params,{shortHeight:'24',rakeSide:'top',shortSide:'right'});
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'t',type:'hole',x:12,y:25,diameter:'1/2',hRef:'left',vRef:'top'})];
      render();
      const top=()=>{const p=shapeManufacturingHolePosition(sDraft.manufacturingItems[0],shapeManufacturingGeometry());return [p.hDistance,p.vDistance];};
      const raked={before:top()};setShapeField('h','48');raked.taller=top();setShapeField('h','36');raked.back=top();raked.y=sDraft.manufacturingItems[0].y;
      sEdit=null;sDraft=null;render();
      return {edge,across,up,back,typed,raked};
    }), {edge:{n:[24.875,11.0625],h:null,v:'edge',turned:true,stamp:[30,12.0625,'edge']},across:{n:[24.875,17.5],v:'↔',turned:false},
      up:{n:[24.875,14.25],v:'↕'},back:{n:[24.875,11.0625],dims:'null'},typed:{n:[24.875,12],grid:[0,0]},
      raked:{before:[12,7.75],taller:[12,7.75],back:[12,7.75],y:25}});

    /* A4 плана 15.12.2026 (заметки 88639–88641): 2D sketch L 60 × 60 с R2, R3, R2 — в скетче 40 · 44 · 20 · 16 (до угла),
       на чертеже было 38 · 39 · 15 · 14 (прямой участок). Лист меряет до угла, как скетч и цех; в меню числа — corner /
       straight, straight — прямой участок, как было. Та же L без радиусов — те же числа, без кнопок. */
    eq('A4: сторона между радиусами — до угла, как в 2D sketch; corner / straight в меню числа', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('smart');render();shapeSketchOpen();
      const k=ShapeSketch.empty(),Q=[[0,0],[60,0],[60,16],[40,16],[40,60],[0,60]].map(q=>ShapeSketch.addPt(k,q[0],q[1]).id);
      Q.forEach((id,i)=>ShapeSketch.addSide(k,id,Q[(i+1)%Q.length]));k.V=k.V||{};k.V[Q[2]]={r:2};k.V[Q[3]]={r:3};k.V[Q[4]]={r:2};
      const ok=window.confirm;window.confirm=()=>true;shapeSketchWin.app.set(k);document.querySelector("[data-sk='save']").click();window.confirm=ok;
      sWorkspaceTab='design';render();
      const nums=()=>[...document.querySelectorAll('#shapeLivePreview text.shape-metric-length')].map(x=>x.textContent.trim()).filter(x=>!/^R/.test(x)).join(' ');
      const menu=key=>{const e=SHAPE_LAYOUT_EDIT[key];return e&&e.extra?e.extra.map(b=>b[0]+(b[3]?'*':'')).join(' '):null;};
      const corner={nums:nums(),menu:menu('in:litedxf:edge:seg4'),ext:document.querySelectorAll('#shapeLivePreview .shape-sharp-ext').length>0};
      shapeSetEdgeTo('seg4','tangent');const straight={nums:nums(),menu:menu('in:litedxf:edge:seg4'),kept:JSON.stringify(shapeNormalizeDrawingLayout(sDraft.drawingLayout))};
      shapeSetEdgeTo('seg4','');const back={nums:nums(),layout:JSON.stringify(sDraft.drawingLayout)};
      /* Та же L без радиусов: углы настоящие — те же числа, кнопок нет. */
      openShapeNew('smart');render();shapeSketchOpen();
      const k2=ShapeSketch.empty(),Q2=[[0,0],[60,0],[60,16],[40,16],[40,60],[0,60]].map(q=>ShapeSketch.addPt(k2,q[0],q[1]).id);
      Q2.forEach((id,i)=>ShapeSketch.addSide(k2,id,Q2[(i+1)%Q2.length]));
      window.confirm=()=>true;shapeSketchWin.app.set(k2);document.querySelector("[data-sk='save']").click();window.confirm=ok;render();
      const plain={nums:nums(),menu:[...document.querySelectorAll('#shapeLivePreview [data-layout-key]')].map(e=>e.getAttribute('data-layout-key')).filter(x=>SHAPE_LAYOUT_EDIT[x]&&SHAPE_LAYOUT_EDIT[x].sharp).length};
      sEdit=null;sDraft=null;render();
      return {corner,straight,back,plain};
    }), {corner:{nums:'16 20 44 40',menu:'corner* straight',ext:true},
      straight:{nums:'16 15 44 40',menu:'corner straight*',kept:'{"edge:seg4":{"to":"tangent"}}'},back:{nums:'16 20 44 40',layout:'{}'},plain:{nums:'16 20 44 40',menu:0}});

    eq('внутренний вырез получает размеры до центра, как отверстие', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='20';sDraft.h='40';sView='production';
      sDraft.features=[newShapeFeature('cutout',shapeDraftGeometry())];
      const id=sDraft.features[0].id;sWorkspaceTab='cutout';render();
      const first=[...document.querySelectorAll('.shape-cut-dims text')].map(x=>x.textContent);
      const center=document.querySelectorAll('.shape-cut-center').length;
      shapeSetDimRef(id,'v','top');
      const fromTop=[...document.querySelectorAll('.shape-cut-dims text')].map(x=>x.textContent);
      /* Ввод до центра, а в записи по-прежнему нижний левый угол контура. */
      shapeSetDimRef(id,'v','bottom');shapeSetCutoutCenter(0,'v','15');
      const moved={y:sDraft.features[0].y,shown:[...document.querySelectorAll('.shape-cut-dims text')].map(x=>x.textContent)};
      sEdit=null;sDraft=null;render();
      return {first,center,fromTop,moved};
    }), {first:['10','10'],center:1,fromTop:['10','30'],moved:{y:'13',shown:['10','15']}});

    /* Панель управления размером — интерфейс, а не чертёж. Она закрывается
       кликом мимо себя, как любое меню, и не попадает ни в печать, ни в
       скачиваемый SVG: лист получает деталь, а не следы работы оператора. */
    eq('панель размера закрывается кликом мимо и не уходит в печать', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sView='production';
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'a',type:'hinge',edge:'left',distance:30,modelId:'hw-hinge-geneva-37',model:'Geneva 37'})];
      sWorkspaceTab='cutout';sDimEdit=null;render();
      const open=()=>document.querySelectorAll('.shape-dim-menu').length;
      const click=sel=>document.querySelector(sel).dispatchEvent(new MouseEvent('click',{bubbles:true}));
      shapeLayoutSelect('a:e');const onDim=open();
      /* Панель лежит внутри группы метки, у которой свой обработчик клика —
         без остановки всплытия она закрывалась от попадания по своему же фону. */
      click('.shape-dim-menu rect');const inside=open();
      const lineX=()=>JSON.stringify((sDraft.drawingLayout||{})['a:e|line']||null);
      const before=lineX();
      [...document.querySelectorAll('.shape-dim-btn')][1].dispatchEvent(new MouseEvent('click',{bubbles:true}));
      const nudged={menu:open(),moved:lineX()!==before};
      const printSvg=shapeDrawnProductionSvg(shapeDraftResult(),false);
      const inPrint=(printSvg.match(/shape-dim-menu/g)||[]).length;
      click('.shape-workspace-toolbar');const outside=open();
      /* Скрытый размер: след виден на экране, но на лист не уходит. */
      shapeFabDimToggle('a','e');sManufacturingSelected='a';render();
      const ghost={screen:document.querySelectorAll('.shape-dim-ghost').length,
        print:(shapeDrawnProductionSvg(shapeDraftResult(),false).match(/shape-dim-ghost/g)||[]).length};
      shapeFabDimToggle('a','e');
      sEdit=null;sDraft=null;sDimEdit=null;sLayoutEdit=null;sManufacturingSelected=null;render();
      return {onDim,inside,nudged,inPrint,outside,ghost};
    }), {onDim:1,inside:1,nudged:{menu:1,moved:true},inPrint:0,outside:0,ghost:{screen:1,print:0}});

    /* Владелец: «GEN37, VIE180 — названия пусть будут тоже укороченные». Рядом с
       меткой полное имя не помещается, а короткое читается и с бумаги. Вывод —
       заготовка: поле модели его перебивает. */
    eq('на чертеже стоит короткое имя модели, а карточка держит полное', await t.p.evaluate(() => {
      const derived=[['Geneva 37','Geneva'],['Vienna 180','Vienna'],['Vienna 135 / 45','Vienna'],['SCU4',''],['ZenZone','']]
        .map(p=>hwDeriveModelShort(p[0],p[1]));
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sView='production';
      sDraft.manufacturingItems=[
        shapeNormalizeManufacturingItem({id:'a',type:'hinge',edge:'left',distance:30,modelId:'hw-hinge-geneva-37',model:'Geneva 37'}),
        shapeNormalizeManufacturingItem({id:'b',type:'clamp',edge:'bottom',distance:12}),
        shapeNormalizeManufacturingItem({id:'c',type:'hinge',edge:'right',distance:20,model:'My own hinge'})];
      sWorkspaceTab='cutout';render();
      const label=()=>[...document.querySelectorAll('.shape-mi-marker>text')].map(t=>t.textContent);
      const auto=label();
      /* Своё поле в справочнике перебивает вывод. Правку возвращаем: справочник
         живёт дольше теста, и следующий увидел бы чужое короткое имя. */
      hardwareModelById('hw-hinge-geneva-37').short='GNV37';render();
      const overridden=label();
      const cards=[...document.querySelectorAll('.shape-mi-card-toggle b')].map(t=>t.textContent);
      hardwareModelById('hw-hinge-geneva-37').short='';
      sEdit=null;sDraft=null;render();
      return {derived,auto,overridden,cards};
    }), {derived:['GEN37','VIE180','VIE135/45','SCU4','ZENZONE'],
      auto:['GEN37','CLMP','MYOWNHINGE'],
      overridden:['GNV37','CLMP','MYOWNHINGE'],
      cards:['Hinge · My own hinge','Clamp','Hinge · Geneva 37']});

    /* Чертёж печатают на бумаге. Подпись, которую нельзя прочитать, для цеха то
       же самое, что её отсутствие, поэтому у неё есть нижняя граница размера, а
       у соседних подписей — гарантия, что они не наезжают друг на друга.
       Владелец 1 сентября: цифры размеров были мельче подписи отверстия и не
       читались. Теперь у них та же нижняя граница, а верхняя — кегль названия. */
    eq('цифры размеров не мельче подписи отверстия, подписи не затирают друг друга', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sView='production';
      sDraft.manufacturingItems=[
        shapeNormalizeManufacturingItem({id:'a',type:'hinge',edge:'left',distance:30,modelId:'hw-hinge-geneva-37',model:'Geneva 37'}),
        shapeNormalizeManufacturingItem({id:'b',type:'hinge',edge:'left',distance:6,modelId:'hw-hinge-geneva-37',model:'Geneva 37'}),
        shapeNormalizeManufacturingItem({id:'c',type:'patch',edge:'right',distance:33,modelId:'hw-patch-ph20',model:'PH20'}),
        shapeNormalizeManufacturingItem({id:'d',type:'clamp',edge:'bottom',distance:40,modelId:'hw-clamp-scu4',model:'SCU4'}),
        shapeNormalizeManufacturingItem({id:'e',type:'hole',x:8,y:8,diameter:'3/4',hRef:'left',vRef:'bottom'}),
        shapeNormalizeManufacturingItem({id:'f',type:'hole',x:40,y:30,diameter:'1/2',hRef:'right',vRef:'top'})];
      sDraft.features=[newShapeFeature('cutout',shapeDraftGeometry())];
      sWorkspaceTab='cutout';render();
      const svg=document.querySelector('#shapeLivePreview svg');
      /* Экранные рамки: getBBox не учитывает поворот, а подписи у вертикальных
         кромок повёрнуты на −90°, и их неповёрнутые рамки «сталкивались». */
      const boxes=[...svg.querySelectorAll('text')].map(t=>{const b=t.getBoundingClientRect();
        return {txt:t.textContent.trim(),x:b.x,y:b.y,w:b.width,h:b.height,
          mine:!!t.closest('.shape-mi-marker,.shape-mi-prod-dims,.shape-cut-dims')};});
      const hit=(a,b)=>!(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);
      const clash=[];
      for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)
        if(hit(boxes[i],boxes[j])&&(boxes[i].mine||boxes[j].mine))clash.push(boxes[i].txt+' / '+boxes[j].txt);
      const vb=svg.getAttribute('viewBox').split(/\s+/).map(Number);
      const outside=[...svg.querySelectorAll('.shape-mi-marker>text')]
        .filter(t=>{const b=t.getBBox();return b.x<0||b.y<0||b.x+b.width>vb[2]||b.y+b.height>vb[3];}).map(t=>t.textContent);
      const label=parseFloat(getComputedStyle(svg.querySelector('.shape-mi-marker>text')).fontSize);
      const dim=parseFloat(getComputedStyle(svg.querySelector('.shape-mi-prod-dims text')).fontSize);
      /* Цифра размера не мельче подписи отверстия и не крупнее названия метки. */
      const hole=parseFloat(getComputedStyle(svg.querySelector('.shape-mi-marker.hole>text')).fontSize);
      const labels=[...svg.querySelectorAll('.shape-mi-marker>text')].map(t=>t.textContent);
      sEdit=null;sDraft=null;render();
      return {clash,outside,bigLabel:label>=16,dimReadable:dim>=hole&&dim<=label,labels};
    }), {clash:[],outside:[],bigLabel:true,dimReadable:true,
      labels:['GEN37','GEN37','PH20','SCU4','Ø 3/4','Ø 1/2']});

    eq('EN без русского остатка: Cutout и справочник фурнитуры', await t.p.evaluate(() => {
      function cyrillicUi(){
        const out=new Set(),root=document.getElementById('app'),w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
        while(n=w.nextNode()){const p=n.parentElement;if(!p||p.closest('[data-raw]'))continue;const v=n.nodeValue.trim();if(/[А-Яа-яЁё]/.test(v))out.add(v);}
        root.querySelectorAll('[placeholder],[title]').forEach(el=>{if(el.closest('[data-raw]'))return;['placeholder','title'].forEach(a=>{const v=el.getAttribute(a)||'';if(/[А-Яа-яЁё]/.test(v))out.add(a+': '+v);});});
        return [...out];
      }
      tab='configurators';subtab='shape';openShapeNew('rectangle');sDraft.w='20';sDraft.h='40';
      sDraft.manufacturingItems=[
        shapeNormalizeManufacturingItem({id:'m1',type:'patch',edge:'left',distance:6}),
        shapeNormalizeManufacturingItem({id:'m2',type:'hole',x:3,y:8,diameter:'3/4',hRef:'left',vRef:'bottom'})];
      sDraft.features=[newShapeFeature('cutout',shapeDraftGeometry()),newShapeFeature('radius',shapeDraftGeometry())];
      sWorkspaceTab='cutout';sManufacturingSelected='m1';render();
      const editor=cyrillicUi();
      sManufacturingCustomId='m1';render();const custom=cyrillicUi();
      sManufacturingCustomId=null;sEdit=null;sDraft=null;
      tab='masterdata';mdTab='hardware';render();const catalog=cyrillicUi();
      mdHwKindNew();render();const kindForm=cyrillicUi();mdHwKindEdit=null;
      mdHwModelNew();render();const modelForm=cyrillicUi();mdHwModelEdit=null;
      mdTab='materials';render();
      return editor.concat(custom,catalog,kindForm,modelForm);
    }), []);
    await t.c.close();
  }

  /* --- 6. RU / EN -------------------------------------------------- */
  {
    console.log('RU / EN');
    /* Раздел 11 схемы: вместо пяти узких проверок языка — одна сильная.
       Словаря больше нет, переключателя нет, LANG нет: русский в интерфейсе
       стал физически невозможен, и проверять надо ровно это — что человек
       нигде не видит кириллицы. Обход ниже ходит по КАЖДОМУ экрану и по
       подэкранам, которые обход по вкладкам не открывает. */
    const t = await page();
    for (const tab of ['dashboard', 'users', 'customers', 'sales', 'configurators', 'optimization', 'production', 'masterdata']) {
      const left = await t.p.evaluate(tb => {
        tab = tb; subtab = null; render();
        const out = new Set(), w = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
        let n; while (n = w.nextNode()) { const v = n.nodeValue.trim(); if (/[А-Яа-яЁё]/.test(v)) out.add(v); }
        return [...out];
      }, tab);
      eq('EN без русского остатка: ' + tab, left, []);
    }
    /* Шапка и меню живут ВНЕ #app, и обход выше их не видел: кнопки «Экспорт
       JSON» / «Импорт JSON» простояли по-русски до 13 сентября 2026. Проверяем
       всю страницу: текст, подсказки (title, placeholder, aria-label) и
       заголовок вкладки. */
    for (const tab of ['dashboard', 'users', 'customers', 'sales', 'configurators', 'optimization', 'production', 'masterdata']) {
      const left = await t.p.evaluate(tb => {
        tab = tb; subtab = null; render();
        const cyr = /[А-Яа-яЁё]/, out = new Set(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let n; while (n = w.nextNode()) { const el = n.parentElement; if (!el || el.closest('script,style')) continue; const v = n.nodeValue.trim(); if (cyr.test(v)) out.add(v); }
        document.querySelectorAll('[title],[placeholder],[aria-label]').forEach(el => ['title', 'placeholder', 'aria-label'].forEach(a => {
          const v = el.getAttribute(a); if (v && cyr.test(v)) out.add(a + ': ' + v); }));
        if (cyr.test(document.title)) out.add('title: ' + document.title);
        return [...out];
      }, tab);
      eq('EN без русского остатка на всей странице: ' + tab, left, []);
    }
    /* Заводские данные — тоже интерфейс: примечание стекла видно в форме его
       правки, и обход экранов значения полей не читает. Законное исключение одно —
       русская колонка `name` двуязычной таблицы станций (читается nameEn || name). */
    eq('в заводских данных нет русского текста, кроме русской колонки станций', await t.p.evaluate(() => {
      const cyr = /[А-Яа-яЁё]/, out = new Set();
      const walk = (v, path) => {
        if (typeof v === 'string') { if (cyr.test(v) && path !== 'station[].name') out.add(path + ': ' + v.slice(0, 40)); }
        else if (Array.isArray(v)) v.forEach(x => walk(x, path + '[]'));
        else if (v && typeof v === 'object') Object.keys(v).forEach(k => walk(v[k], path + '.' + k));
      };
      Object.keys(DEFAULT).forEach(k => walk(DEFAULT[k], k));
      return [...out];
    }), []);
    /* Общий обход выше заходит на КАЖДУЮ вкладку с subtab=null — а mdCatKind
       (Catalogues) и station-форма живут переменными модуля, которые null не
       трогает. 11 сентября 2026 ровно тут утекла живая русская строка: форма
       Works и форма станции были написаны заново и не прошли через ни один
       автоматический прогон, пока их не проверили руками. Держим каждую такую
       подвкладку отдельной строкой обхода. */
    const cyrillicOn = setup => t.p.evaluate(fn => {
      eval(fn); render();
      const out = new Set(), w = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
      let n; while (n = w.nextNode()) { const v = n.nodeValue.trim(); if (/[А-Яа-яЁё]/.test(v)) out.add(v); }
      return [...out];
    }, setup);
    for (const [label, setup] of [
      ['Catalogues → Works list', "tab='masterdata';mdTab='works';mdCatKind='serviceRate';mdCatEdit=null;"],
      ['Catalogues → Works form', "tab='masterdata';mdTab='catalogues';mdCatKind='serviceRate';mdCatNew();"],
      ['Catalogues → Spandrel colours form', "tab='masterdata';mdTab='works';mdCatKind='spandrelColour';mdCatNew();"],
      ['Catalogues → Stock items list', "tab='masterdata';mdTab='materials';mdMatSwitch('stock','stockItem');mdCatEdit=null;"],
      ['Catalogues → Stock items form', "tab='masterdata';mdTab='materials';mdMatSwitch('stock','stockItem');mdCatNew();"],
      /* Экран Master Data перестроен 11 сентября 2026: восемь вкладок стали
         пятью, а девять справочников — категориями. Общий обход заходит на
         вкладку по умолчанию, поэтому каждая категория держится здесь своей
         строкой — иначе повторилась бы утечка, найденная руками. */
      ['Materials → Glass', "tab='masterdata';mdTab='materials';mdMatSwitch('glass','glassProduct');"],
      ['Materials → Supply points', "tab='masterdata';mdTab='materials';mdMatSwitch('glass','glassSheet');"],
      ['Materials → IGU spacers', "tab='masterdata';mdTab='materials';mdMatSwitch('igu','spacerVariant');"],
      ['Materials → IGU gas', "tab='masterdata';mdTab='materials';mdMatSwitch('igu','gasProduct');"],
      ['Materials → Lamination', "tab='masterdata';mdTab='materials';mdMatSwitch('lamination','interlayerProduct');"],
      ['Works → frit', "tab='masterdata';mdTab='works';mdCatKind='fritProduct';mdCatEdit=null;"],
      ['Works → frit form', "tab='masterdata';mdTab='works';mdCatKind='fritProduct';mdCatEditRow('FRIT-DIGITAL');"],
      ['Works → surcharge form', "tab='masterdata';mdTab='works';mdCatKind='serviceRate';mdCatEditRow('triple');"],
      ['Works → heat treatment', "tab='masterdata';mdTab='works';mdCatKind='heatTreatment';mdCatEdit=null;"],
      ['Hardware', "tab='masterdata';mdTab='hardware';"],
      ['Master Data → Stations form', "tab='masterdata';mdTab='stations';stEdit='new';"],
      ['Master Data → Setup', "tab='masterdata';mdTab='setup';"],
      ['Inventory → Sheet sizes', "tab='inventory';invView='sizes';"],
      ['Inventory → Consumables', "tab='inventory';invView='consumables';"],
      ['Production → Terminals form', "tab='production';subtab='terminals';tmEdit='new';"],
      ['Sales order → stock & extra items', "tab='sales';subtab=null;render();salesOrderNew();"]
    ]) eq('EN без русского остатка: ' + label, await cyrillicOn(setup), []);
    eq('Sales Services pricing modals EN без русского остатка', await t.p.evaluate(() => {
      function cyrillicUi(){const out=new Set(),root=document.getElementById('app'),w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const p=n.parentElement;if(!p||p.closest('[data-raw]'))continue;const v=n.nodeValue.trim();if(/[А-Яа-яЁё]/.test(v))out.add(v);}return [...out];}
      const sh=newShapeDef('rectangle');sh.id='qa-price-en';sh.w='20';sh.h='40';sh.edgeOps.A=[shapeNormalizeOp({type:'Mitering',angle:45,side:'front'})];sh.manufacturingItems=[shapeNormalizeManufacturingItem({id:'qa-en-h',type:'hinge',edge:'left',distance:5})];DB.shapeDef=[normalizeShapeDef(sh)];soDraft=newSalesOrderDraft();const m=soDraft.makeups[0];m.unitType='single';m.panes=[salesDefaultPane(0)];m.panes[0].glassProductId='';m.panes[0].thicknessMm=10;soDraft.lines=[normalizeSalesOrderLine({makeupId:m.id,qty:1,width16:320,height16:640,shapeRef:salesShapeRefFrom(DB.shapeDef[0])})];soEdit='new';tab='sales';subtab='orders';salesOpenOrderServices();const orderLeft=cyrillicUi();salesCloseServices();salesOpenLineServices(soDraft.lines[0].id);const lineLeft=cyrillicUi();salesCloseServices();soEdit=null;soDraft=null;render();return orderLeft.concat(lineLeft);
    }), []);
    eq('Production Shape editor EN без русского остатка', await t.p.evaluate(() => {
      function cyrillicUi(){
        const out=new Set(),root=document.getElementById('app'),w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
        while(n=w.nextNode()){const p=n.parentElement;if(!p||p.closest('[data-raw]'))continue;const v=n.nodeValue.trim();if(/[А-Яа-яЁё]/.test(v))out.add(v);}
        root.querySelectorAll('[placeholder],[title]').forEach(el=>{if(el.closest('[data-raw]'))return;['placeholder','title'].forEach(a=>{const v=el.getAttribute(a)||'';if(/[А-Яа-яЁё]/.test(v))out.add(a+': '+v);});});
        return [...out];
      }
      tab='configurators';subtab='shape';openShapeNew('smart');
      sDraft.smart.corners.tl='single';const S=shapeDraftLine();ssSyncExtra(S);sDraft.smart=S.shape.smart;sEdgeworkOpen=true;sFeaturesOpen=true;sWorkspaceTab='designer';
      sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'qa-hole',type:'hole',x:.5,y:.5,diameter:'3/4',hRef:'left',vRef:'bottom'}),shapeNormalizeManufacturingItem({id:'qa-clamp',type:'clamp',edge:'right',distance:.5}),shapeNormalizeManufacturingItem({id:'qa-hinge',type:'hinge',edge:'bottom',distance:.5})];sManufacturingSelected='qa-hole';render();
      const left=cyrillicUi();
      /* Локти — отдельный проход. Под матрицей рёбер у них своя строка-подсказка,
         и пока проверялось только выключенное состояние, её перевод никто не смотрел. */
      sDraft.smart.elbowsOn=true;render();const withElbows=cyrillicUi();
      sWorkspaceTab='cutout';render();const cutout=cyrillicUi();
      sEdit=null;sDraft=null;sEdgeworkOpen=false;sFeaturesOpen=false;sManufacturingSelected=null;render();return left.concat(withElbows,cutout);
    }), []);
    eq('Production Shape DXF editor EN без русского остатка', await t.p.evaluate(() => {
      function cyrillicUi(){
        const out=new Set(),root=document.getElementById('app'),w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
        while(n=w.nextNode()){const p=n.parentElement;if(!p||p.closest('[data-raw]'))continue;const v=n.nodeValue.trim();if(/[А-Яа-яЁё]/.test(v))out.add(v);}
        root.querySelectorAll('[placeholder],[title]').forEach(el=>{if(el.closest('[data-raw]'))return;['placeholder','title'].forEach(a=>{const v=el.getAttribute(a)||'';if(/[А-Яа-яЁё]/.test(v))out.add(a+': '+v);});});
        return [...out];
      }
      tab='configurators';subtab='shape';openShapeNew('rect');
      sDraft.source={kind:'dxf',fileName:'Пользовательский файл.dxf',fileSize:2048,uploadedAt:'2026-08-24T12:00:00.000Z',note:'Примечание владельца',preview:{units:'in',points:[[0,0],[12,0],[12,24],[0,24]],width16:192,height16:384}};
      sDraft.w='12';sDraft.h='24';sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'dx-hole',type:'hole',x:3,y:5,diameter:'1/2',hRef:'left',vRef:'bottom'}),shapeNormalizeManufacturingItem({id:'dx-hinge',type:'hinge',edge:'top',distance:4})];sManufacturingSelected='dx-hinge';sSourceOpen=true;sWorkspaceTab='designer';render();const designer=cyrillicUi();sWorkspaceTab='cutout';render();const cutout=cyrillicUi();sEdit=null;sDraft=null;sManufacturingSelected=null;sSourceOpen=false;render();return designer.concat(cutout);
    }), []);
    eq('Customers: общего поиска нет — фильтры колонок и кнопка периода, как в Sales', await t.p.evaluate(() => {
      tab='customers';subtab=null;render();return {search:!!document.getElementById('customerSearch'),date:(document.querySelector('[data-created-range]')||{}).textContent};
    }), {search:false,date:'Created: All time▾'});
    /* Ошибки импорта больше не переводятся на лету: они написаны по-английски
       в самом источнике. Словарь для них удалён вместе с ветками tx(). */
    eq('ошибки импорта базы (клиенты) приходят уже по-английски', await t.p.evaluate(() => {
      const out={};
      try{validateCustomersPayload({customer:[{contacts:1}]});}catch(e){out.contacts=e.message;}
      return out;
    }), {
      contacts:'Customer 1: contacts must be an array.'
    });
    eq('данные пользователя не переводятся', await t.p.evaluate(() => {
      DB.user.push({ name: 'Закалка', role: 'Цех', workPosition: '', skills: [] });
      tab = 'users'; subtab = 'production'; render();
      return [...document.querySelectorAll('tbody tr td b')].map(e => e.textContent).pop();
    }), 'Закалка');
    await t.c.close();

    /* Имя станции живёт в данных двумя колонками. Русского интерфейса нет —
       читается английская; вторая остаётся, её заполнял пользователь. */
    const seeded=JSON.stringify({user:[{name:'Alex',role:'Цех',station:'CUT',skills:[]}]});
    const u = await page(seeded);
    eq('имя станции берётся из колонки nameEn, а не из словаря', await u.p.evaluate(() => {
      localStorage.setItem('glass_farm_signin_side','production');const box=document.createElement('div');box.innerHTML=signinView();
      localStorage.removeItem('glass_farm_signin_side');return box.querySelector('[data-signin-station="CUT"]').textContent.trim();
    }), 'CUTCutting');
    await u.c.close();
  }

  /* --- 7. мобильная оболочка --------------------------------------- */
  {
    console.log('mobile');
    const t=await page(undefined,{width:390,height:844});
    eq('редактор раскладки внутри Shape не расширяет viewport', await t.p.evaluate(() => {
      tab='configurators';subtab='shape';openShapeNew('rect');sDraft.w='48';sDraft.h='36';setShapeMuntinEnabled(true);return document.documentElement.scrollWidth<=window.innerWidth;
    }), true);
    await t.c.close();
  }

  await require('./storage-records.js')({page,eq,ok}); await require('./storage-cold.js')({page,eq,ok}); await require('./archive.js')({page,eq,ok}); await require('./archive-groups.js')({page,eq,ok}); await require('./order-cancel.js')({page,eq,ok}); await require('./money-fixes.js')({page,eq,ok}); await require('./shop-fixes.js')({page,eq,ok}); await require('./report-fixes.js')({page,eq,ok}); await require('./drawing-fixes.js')({page,eq,ok}); await require('./audit-497.js')({page,eq,ok}); await require('./read-scope.js')({page,eq,ok}); await require('./sales-save-one.js')({page,eq,ok}); await require('./narrow-write.js')({page,eq,ok}); await require('./save-job.js')({page,eq,ok}); await require('./base-start.js')({page,eq,ok}); await require('./line-metrics.js')({page,eq,ok}); await require('./line-measure.js')({page,eq,ok}); await require('./measure-refresh.js')({page,eq,ok}); await require('./order-totals.js')({page,eq,ok}); await require('./order-cost.js')({page,eq,ok}); await require('./muntin-labels.js')({page,eq,ok}); await require('./hardware-cutouts.js')({page,eq,ok}); await require('./tables-12-12.js')({page,eq,ok}); await require('./order-keeps.js')({page,eq,ok}); await require('./fabrication-audit.js')({page,eq,ok}); await require('./dxf-arcs.js')({page,eq,ok}); await require('./fabrication-refs.js')({page,eq,ok}); await require('./ref-pick.js')({page,eq,ok}); await require('./fabrication-drawing.js')({page,eq,ok}); await require('./report-margin.js')({page,eq,ok}); await require('./sales-speed.js')({page,eq,ok}); await require('./shop-load.js')({page,eq,ok}); await require('./shape-cut-billing.js')({page,eq,ok}); await require('./documents.js')({page,eq,ok}); await require('./invoice.js')({page,eq,ok}); await require('./review-polish.js')({page,eq,ok}); await require('./customer-search.js')({page,eq,ok}); await require('./order-contact.js')({page,eq,ok}); await require('./order-emails.js')({page,eq,ok}); await require('./order-progress.js')({page,eq,ok}); await require('./mail-bridge.js')({page,eq,ok}); await require('./mail-templates.js')({page,eq,ok}); await require('./gmail-extension.js')({page,eq,ok}); await require('./order-draft.js')({page,eq,ok}); await require('./copy-order.js')({page,eq,ok}); await require('./station-polish.js')({page,eq,ok}); await require('./supply-points.js')({page,eq,ok}); await require('./customers.js')({page,eq,ok}); await require('./finance.js')({page,eq,ok}); await require('./finance-ledger.js')({page,eq,ok}); await require('./finance-allocate.js')({page,eq,ok}); await require('./fin-journal.js')({page,eq,ok}); await require('./sections-api.js')({page,eq,ok});
 await require('./sharp-tip.js')({page,eq,ok}); await require('./found-works.js')({page,eq,ok}); await require('./shape-money.js')({page,eq,ok}); await require('./finance-visual.js')({page,eq,ok}); await require('./tables-like-sales.js')({page,eq,ok}); await require('./commissions.js')({page,eq,ok}); await require('./purchasing.js')({page,eq,ok}); await require('./purchase-orders.js')({page,eq,ok}); await require('./purchasing-receiving.js')({page,eq,ok}); await require('./purchasing-invoices.js')({page,eq,ok}); await require('./purchasing-catalog.js')({page,eq,ok}); await require('./purchasing-audit.js')({page,eq,ok}); await require('./purchasing-held.js')({page,eq,ok}); await require('./lifecycle.js')({page,eq,ok}); await require('./quotes.js')({page,eq,ok}); await require('./number-input.js')({page,eq,ok}); await require('./sales-list.js')({page,eq,ok}); await require('./col-widths.js')({page,eq,ok}); await require('./makeup-range.js')({page,eq,ok}); await require('./big-order.js')({page,eq,ok}); await require('./motion.js')({page,eq,ok}); await require('./order-weight.js')({page,eq,ok}); await require('./optimization.js')({page,eq,ok}); await require('./shipping.js')({page,eq,ok}); await require('./forms.js')({page,eq,ok}); await require('./forms-editor.js')({page,eq,ok}); await require('./order-forms.js')({page,eq,ok}); await require('./shipping-loading.js')({page,eq,ok}); await require('./shipping-walk-fixes.js')({page,eq,ok}); await require('./shipping-lookup.js')({page,eq,ok}); await require('./shipping-delivery.js')({page,eq,ok}); await require('./shipping-skids.js')({page,eq,ok}); await require('./shipping-restack.js')({page,eq,ok}); await require('./unit-cancel.js')({page,eq,ok}); await require('./cancel-order-batch.js')({page,eq,ok}); await require('./audit-office.js')({page,eq,ok}); await require('./new-line-prices.js')({page,eq,ok}); await require('./cut-audit.js')({page,eq,ok}); await require('./pattern.js')({page,eq,ok}); await require('./pattern-cut.js')({page,eq,ok}); await require('./lite-own.js')({page,eq,ok}); await require('./mark-surface.js')({page,eq,ok}); await require('./lite-follow.js')({page,eq,ok}); await require('./cut-window.js')({page,eq,ok}); await require('./sales-compact.js')({page,eq,ok}); await require('./glass-batches.js')({page,eq,ok}); await require('./glass-no-cut.js')({page,eq,ok}); await require('./ncr-reasons.js')({page,eq,ok}); await require('./ncr-records.js')({page,eq,ok}); await require('./recut.js')({page,eq,ok}); await require('./money.js')({page,eq,ok}); await require('./skip.js')({page,eq,ok}); await require('./production-unbatch.js')({page,eq,ok}); await require('./order-delete.js')({page,eq,ok}); await require('./stickers.js')({page,eq,ok}); await require('./sticker-free-layout.js')({page,eq,ok}); await require('./cut-layout.js')({page,eq,ok}); await require('./sheet-usage.js')({page,eq,ok}); await require('./inventory.js')({page,eq,ok}); await require('./inventory-offcuts.js')({page,eq,ok}); await require('./consumables.js')({page,eq,ok}); await require('./stock-items.js')({page,eq,ok}); await require('./inventory-hints.js')({page,eq,ok}); await require('./cut-offset.js')({page,eq,ok}); await require('./opt-stock-sheets.js')({page,eq,ok}); await require('./inventory-audit.js')({page,eq,ok}); await require('./sim-inventory.js')({page,eq,ok}); await require('./sales-cut-estimate.js')({page,eq,ok}); await require('./docs.js')({eq,ok}); await require('./station.js')({page,eq,ok}); await require('./carriers.js')({page,eq,ok}); await require('./dollies-skids.js')({page,eq,ok}); await require('./floor.js')({page,eq,ok}); await require('./machines.js')({page,eq,ok}); await require('./floor-live.js')({page,eq,ok}); await require('./floor-3d.js')({page,eq,ok}); await require('./station-help.js')({page,eq,ok}); await require('./dollies-count.js')({page,eq,ok}); await require('./carrier-sheet.js')({page,eq,ok}); await require('./carrier-form.js')({page,eq,ok}); await require('./station-wrong-way.js')({page,eq,ok}); await require('./igu-ready.js')({page,eq,ok}); await require('./units.js')({page,eq,ok}); await require('./cut-batch.js')({page,eq,ok}); await require('./station-drawings.js')({page,eq,ok}); await require('./station-queue.js')({page,eq,ok}); await require('./reports.js')({page,eq,ok}); await require('./report-engine.js')({page,eq,ok}); await require('./late-rule.js')({page,eq,ok}); await require('./report-builder.js')({page,eq,ok}); await require('./md-stations.js')({page,eq,ok}); await require('./md-works.js')({page,eq,ok}); await require('./route-repeat.js')({page,eq,ok}); await require('./lami-edges.js')({page,eq,ok}); await require('./lami-ply-recut.js')({page,eq,ok}); await require('./lami-plies.js')({page,eq,ok}); await require('./coated-side.js')({page,eq,ok}); await require('./clean-cut.js')({page,eq,ok}); await require('./cutout-hardware.js')({page,eq,ok}); await require('./audit-fixes.js')({page,eq,ok}); await require('./audit-2026-10-05.js')({page,eq,ok}); await require('./audit-2026-10-19.js')({page,eq,ok}); await require('./audit-2026-11-08.js')({page,eq,ok}); await require('./audit-2026-11-09.js')({page,eq,ok}); await require('./cloud-guards.js')({page,eq,ok}); await require('./csp.js')({page,eq,ok}); await require('./actions.js')({page,eq,ok}); await require('./order-log.js')({page,eq,ok}); await require('./md-foundation.js')({page,eq,ok}); await require('./price-lists.js')({page,eq,ok}); await require('./sale-units.js')({page,eq,ok}); await require('./md-card.js')({page,eq,ok}); await require('./md-catalog.js')({page,eq,ok}); await require('./glass-short-name.js')({page,eq,ok}); await require('./office-walk-fixes.js')({page,eq,ok}); await require('./users-commands.js')({page,eq,ok}); await require('./cloud.js')({page,eq,ok}); await require('./cloud-access.js')({page,eq,ok}); await require('./cloud-sync.js')({page,eq,ok}); await require('./shop-sync.js')({page,eq,ok}); await require('./server-secrets.js')({page,eq,ok}); await require('./server-order-prices.js')({page,eq,ok}); await require('./no-price-pc.js')({page,eq,ok}); await require('./same-minute.js')({page,eq,ok}); await require('./office-fixes.js')({page,eq,ok}); await require('./server-fixes.js')({page,eq,ok}); await require('./small-fixes.js')({page,eq,ok}); await require('./small-fixes-2026-12-25.js')({page,eq,ok}); await require('./drawing-layout.js')({page,eq,ok}); await require('./step-unit.js')({page,eq,ok}); await require('./drawing-print.js')({page,eq,ok}); await require('./drawing-form.js')({page,eq,ok}); await require('./extra-services.js')({page,eq,ok}); await require('./frit-setout.js')({page,eq,ok}); await require('./edgework-open-shape.js')({page,eq,ok}); await require('./dxf-import.js')({page,eq,ok}); await require('./dxf-drawing.js')({page,eq,ok}); await require('./drawing-slope.js')({page,eq,ok}); await require('./shape-sketch.js')({page,eq,ok}); await require('./lay-edge.js')({page,eq,ok}); await require('./sketch-holes.js')({page,eq,ok}); await require('./design-tokens.js')({page,eq,ok}); await require('./shipping-audit.js')({page,eq,ok}); await require('./batched-line-qty.js')({page,eq,ok}); await require('./screen-fixes.js')({page,eq,ok}); await require('./table-freeze.js')({page,eq,ok}); await require('./sim-walk-fixes.js')({page,eq,ok}); await require('./owner-2026-11-08.js')({page,eq,ok}); await require('./owner-2026-11-17.js')({page,eq,ok}); await require('./owner-2026-11-17-sales.js')({page,eq,ok}); await require('./owner-2026-11-26.js')({page,eq,ok}); await require('./owner-2026-12-01.js')({page,eq,ok}); await require('./owner-2026-11-27.js')({page,eq,ok}); await require('./putson-miter.js')({page,eq,ok}); await require('./charge-codes.js')({page,eq,ok}); await require('./excel-production.js')({page,eq,ok}); await require('./mobile.js')({page,eq,ok}); await require('./scan-decode.js')({page,eq,ok}); await require('./pilot-orders.js')({eq});
  await b.close();
  eq('команды с областью записи ничего не меняют вне неё', outsideScope.slice(0, 8), []);
  eq('таблицы денег, склада и Shipping во всех тестах пишет только свой раздел (Outside section)', [...new Set(outsideSection)].slice(0, 8), []);
  eq('CSP: во всех тестах ни одного запрета браузера (build/build.js)', [...new Set(cspViolations)].slice(0, 8), []);
  eq('итоги заказов из памяти Finance совпадают с расчётом заново', staleTotals.slice(0, 8), []);
  eq('F5 своей базы и Ready без перебора стёкол дают то же, что проход целиком', staleFast.slice(0, 8), []);
  eq('количества работ, записанные в строке при Save, совпадают с расчётом по фигуре', staleMeasure.slice(0, 8), []);
  eq('цена, площадь и отпечаток строки из памяти до записи совпадают с расчётом заново', staleLine.slice(0, 8), []);
  eq('цены, посчитанные Save в фоне заранее, совпадают с расчётом при записи', staleBook.slice(0, 8), []);
  /* Счёт проверок в README — настоящий: его знает только этот прогон.
     «провер», а не «проверк»: в тексте бывает и «проверки», и «проверок». */
  try{
    const rp=path.join(__dirname,'..','README.md'),txt=fs.readFileSync(rp,'utf8');
    const said=+((txt.match(/(\d+)\s+провер/)||[])[1]||0),real=pass+fail+1;
    if(said!==real){fail++;console.log(`FAIL README: ${said} проверок, на деле ${real}`);}
    else pass++;
  }catch(e){fail++;console.log('FAIL README: '+e.message);}
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
