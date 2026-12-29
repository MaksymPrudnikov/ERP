/* Окно фигуры и стол режут одно и то же (аудит 28.12.2026, рез №1–№4). Владелец: «для 10мм стекла базовый сервис полировка если не задать
   другого, а полировка добавляет 1/8 на сторону». Стол это знал, а вкладка Cutting Shape, файл Cutting DXF и лист печати — нет: 40 вместо
   40 1/4. И стекло со своей формой: едет за общей вместе с отверстиями и полировкой или остаётся, и Save говорит об этом. */
module.exports = async function ({ page, eq }) {
  console.log('cut window'); const t = await page();
  await require('./optimization-fixture')(t.p);
  await t.p.evaluate(() => {
    window.cwOpen = (type, codes, edge) => {
      cancelShapeEdit(); oqReset(); salesLitesLeft = new Set(); salesLinesResized = new Set(); const id = oqOrder(oqCustomer({ legalName: 'Cut Co' })); salesOrderEdit(id); soDraft.lines = soDraft.lines.slice(0, 1); salesSetUnitType(type);
      const l = soDraft.lines[0], m = salesMakeupById(soDraft, l.makeupId); l.qty = 1;
      m.panes.forEach((q, i) => { const g = glassProductByCode(codes[i] || '6CLEAR'); Object.assign(q, { glassProductId: g.id, thicknessMm: g.thicknessMm, edgework: edge && edge[i] || '' }); }); m.panes = m.panes.map((q, i) => normalizeSalesPane(q, i));
      salesOrderConfigureShape(0); return l;
    };
    window.cwPoly = V => { setShapeType('custom'); sDraft.polygon = V.map((q, i) => ({ id: 'PV' + (i + 1), x: String(q[0]), y: String(q[1]) })); sDraft = normalizeShapeDef(sDraft); };
    window.cwSketch = V => { const s = ShapeSketch.empty(), ids = V.map(q => ShapeSketch.addPt(s, q[0], q[1]).id); ids.forEach((q, i) => ShapeSketch.addSide(s, q, ids[(i + 1) % ids.length], null)); shapeSketchOpen(); shapeSketchWin.app.set(s); document.querySelector("[data-sk='save']").click(); shapeLaySet(sDraft, 'drawn', 0); render(); };
    /* Что видит человек: Cut size в окне, контур файла Cutting DXF, рез на листе печати; и что режет стол. */
    window.cwSee = () => {
      sView = 'cutting'; render(); const f = v => dimIn16(v), out = {}, box = document.getElementById('shapeLiveDerived').innerText.replace(/\s+/g, ' ');
      out.window = (/Cut size (\S+(?: \d+\/\d+)?″? × \S+(?: \d+\/\d+″)?)/i.exec(box) || [])[1]; let file = ''; const keep = window.shapeDownload; window.shapeDownload = x => { file = x; };
      if (shapeIsDxfSource(sDraft)) shapeProdDownloadDxf('dxf'); else downloadShapeArtifact('dxf'); window.shapeDownload = keep;
      const L = file.split('\n').map(x => x.trim()), X = [], Y = []; for (let i = 0; i < L.length - 1; i += 2) { if (L[i] === '10' || L[i] === '11') X.push(+L[i + 1]); if (L[i] === '20' || L[i] === '21') Y.push(+L[i + 1]); }
      out.file = f(Math.max(...X) - Math.min(...X)) + ' × ' + f(Math.max(...Y) - Math.min(...Y));
      const l = shapeBridgeLine(), i = salesBridge.liteIndex, pl = salesEffectiveCuttingPlan(l, salesLineGeometryShape(l), soDraft), x = i == null ? pl : pl.lites[i];
      return Object.assign(out, { auto: [...document.querySelectorAll('.shape-allow-row input')].map(e => e.placeholder).filter((v, i, a) => a.indexOf(v) === i).join() }, { table: x && x.cutW ? f(x.cutW) + ' × ' + f(x.cutH) : pl.reason });
    };
    window.cwSame = o => [o.window === o.table, o.file === o.table, o.table, o.auto];
  });
  const V = [[0, 0], [40, 0], [40, 60], [0, 50]];
  eq('10 и 12 мм без ручной обработки: окно, Cutting DXF и стол — один размер, полировка в припуске', await t.p.evaluate(V => {
    const out = {}; for (const [n, code] of [['10', '10CLEAR'], ['12', '12CLEAR']]) for (const k of ['custom', 'sketch']) { cwOpen('single', [code]); (k === 'custom' ? cwPoly : cwSketch)(V); saveShape(true); salesOrderConfigureShape(0); out[n + ' ' + k] = cwSame(cwSee()); } return out; }, V),
  { '10 custom': [true, true, '40 1/4″ × 60 5/16″', '1/8″'], '10 sketch': [true, true, '40 1/4″ × 60 5/16″', '1/8″'], '12 custom': [true, true, '40 3/8″ × 60 7/16″', '3/16″'], '12 sketch': [true, true, '40 3/8″ × 60 7/16″', '3/16″'] });
  eq('6 мм, пакет 10 + 6 и 10 мм с Arris на стекле — без припуска, как и было', await t.p.evaluate(V => [['single', ['6CLEAR']], ['double', ['10CLEAR', '6CLEAR']], ['single', ['10CLEAR'], ['arris']]].map(a => { cwOpen(...a); cwPoly(V); saveShape(true); salesOrderConfigureShape(0); return cwSame(cwSee()); }), V),
    Array(3).fill([true, true, '40″ × 60″', '0″']));
  eq('полировка одного стекла пакета: окно показывает рез самого большого, своя форма — своего стекла', await t.p.evaluate(V => {
    cwOpen('double', ['10CLEAR', '6CLEAR'], ['polish', '']); cwPoly(V); saveShape(true); salesOrderConfigureShape(0); const shared = cwSame(cwSee()); cancelShapeEdit();
    const l = soDraft.lines[0]; salesOpenLiteShape(l.id, 1); const two = cwSame(cwSee()); saveShape(true); salesOpenLiteShape(l.id, 0); const one = cwSame(cwSee()); saveShape(true); return { shared, two, one }; }, V),
  { shared: [true, true, '40 1/4″ × 60 5/16″', '1/8″'], two: [true, true, '40″ × 60″', '0″'], one: [true, true, '40 1/4″ × 60 5/16″', '1/8″'] });
  eq('припуск руками сильнее базового, пустое поле — снова базовый; фигура вне заказа — по самой фигуре', await t.p.evaluate(V => {
    cwOpen('single', ['10CLEAR']); cwPoly(V); setShapeEdgeAllowanceAll('1/2'); const hand = cwSee(); resetShapeEdgeAllowances(); const back = cwSee(); saveShape(true); const kept = Object.keys(salesLineGeometryShape(soDraft.lines[0]).edgeAllowances || {}).length;
    salesDraftDrop(false); tab = 'configurators'; openShapeNew('rectangle'); sDraft.w = '40'; sDraft.h = '60'; sDraft.thickness = '10'; sView = 'cutting'; render(); const alone = (/Cut size (\S+ × \S+)/i.exec(document.getElementById('shapeLiveDerived').innerText.replace(/\s+/g, ' ')) || [])[1]; cancelShapeEdit(); return [hand.window, back.window, kept, alone]; }, V),
  ['41″ × 61 1/8″', '40 1/4″ × 60 5/16″', 0, '40″ × 60″']);
  eq('лист CUTTING SHAPE: на чертеже и в строке ROUTE один размер', await t.p.evaluate(V => {
    cwOpen('single', ['10CLEAR']); cwPoly(V); sView = 'cutting'; render(); let html = ''; const keep = window.printSheet; window.printSheet = h => { html = Array.isArray(h) ? h.join('') : h; return true; }; shapePrintDrawing(); window.printSheet = keep;
    const b = document.createElement('div'); b.innerHTML = html; const say = [...b.querySelectorAll('.sheet-field text')].map(x => x.textContent).join(' | '); return [/40 1\/4/.test(say), /60 5\/16/.test(say), /40 1\/4″ × 60 5\/16/.test((b.querySelector('.sheet-route') || {}).textContent)]; }, V), [true, true, true]);

  /* --- №1: своя форма едет за общей --- */
  await t.p.evaluate(() => {
    window.cwOwn = V => {
      const l = cwOpen('double', ['6CLEAR', '6CLEAR']); cwSketch(V); saveShape(true); salesOpenLiteShape(l.id, 0);
      const E = ShapeModule.dxfEdges(sDraft), right = E.find(e => Math.abs(e.p1[0] - 60) < 1e-6 && Math.abs(e.p2[0] - 60) < 1e-6); sDraft.edgeOps = { [right.id]: [shapeNormalizeOp({ type: 'Flat Polish' })] };
      sDraft.manufacturingItems = [shapeNormalizeManufacturingItem({ type: 'hole', x: 56, y: 5, diameter: '1', hRef: 'right', vRef: 'bottom' })]; saveShape(true); return l;
    };
    window.cwAt = () => { const s = salesLineLiteShape(soDraft.lines[0], 0), P = s.source.preview.points, h = s.manufacturingItems.find(o => o.type === 'hole'), E = ShapeModule.dxfEdges(s), f = x => +x.toFixed(2);
      return { corners: P.map(p => f(Math.hypot(p[0] - h.x, p[1] - h.y))).sort((a, b) => a - b).slice(0, 4), polish: Object.keys(s.edgeOps).filter(k => s.edgeOps[k].length).map(k => { const e = E.find(x => x.id === k); return e && f(e.length); }) }; };
  });
  const T = [[0, 0], [60, 0], [60, 40], [20, 40]];
  eq('№1: общую фигуру положили на другую кромку — отверстие и полировка своего стекла повернулись с ним', await t.p.evaluate(T => { cwOwn(T); const was = cwAt(); salesOrderConfigureShape(0); shapeLaySet(sDraft, 'edge', 3); saveShape(true); const s = salesLineLiteShape(soDraft.lines[0], 0), u = salesLineGeometryShape(soDraft.lines[0]);
    return [JSON.stringify(cwAt()) === JSON.stringify(was), was.polish, s.w === u.w && s.h === u.h, salesLiteSizeWarnings(soDraft)]; }, T), [true, [40], true, []]);
  eq('№1: на общей фигуре скруглили угол, а у своего стекла свои работы — оно остаётся как было, Save говорит', await t.p.evaluate(T => { cwOwn(T); const was = cwAt(); salesOrderConfigureShape(0); shapeSketchOpen(); const z = ShapeSketch.clone(shapeNormalizeSource(sDraft.source).sketch); z.V[z.P[2].id] = { t: 'r', v: 3, r: 3 }; shapeSketchWin.app.set(z); document.querySelector("[data-sk='save']").click(); saveShape(true);
    return [JSON.stringify(cwAt()) === JSON.stringify(was), salesLiteSizeWarnings(soDraft)]; }, T), [true, ['Line 1 · Lite 1 keeps its own shape 60″ × 40″; the unit shape changed. Open it and check.']]);
  eq('№1: своё стекло работами не отличается — новый контур вместе с новыми отверстиями и полировкой общей', await t.p.evaluate(T => {
    const l = cwOpen('double', ['6CLEAR', '6CLEAR']); cwSketch(T); sDraft.manufacturingItems = [shapeNormalizeManufacturingItem({ type: 'hole', x: 56, y: 5, diameter: '1', hRef: 'right', vRef: 'bottom' })]; const E = ShapeModule.dxfEdges(sDraft); sDraft.edgeOps = { [E[1].id]: [shapeNormalizeOp({ type: 'Flat Polish' })] }; saveShape(true); salesOpenLiteShape(l.id, 0); saveShape(true);
    salesOrderConfigureShape(0); shapeSketchOpen(); const z = ShapeSketch.clone(shapeNormalizeSource(sDraft.source).sketch); z.V[z.P[0].id] = { t: 'r', v: 3, r: 3 }; shapeSketchWin.app.set(z); document.querySelector("[data-sk='save']").click(); saveShape(true);
    const u = salesLineGeometryShape(l), s = salesLineLiteShape(l, 0), key = x => JSON.stringify([x.edgeOps, x.manufacturingItems, x.source.preview.points]); return [key(u) === key(s), Object.keys(s.edgeOps).length, salesLiteSizeWarnings(soDraft)]; }, T), [true, 1, []]);

  /* --- №3, №4: Mirror и отступ у своей формы --- */
  eq('№3: Mirror у стекла со своей формой виден и снимается; окно своей формы говорит о нём', await t.p.evaluate(V => {
    const l = cwOpen('double', ['6CLEAR', '6CLEAR']); cwPoly(V); setShapeLiteMirror(1, true); saveShape(true); salesOpenLiteShape(l.id, 1); sWorkspaceTab = 'designer'; render(); const note = /cut as a mirror image/i.test(document.getElementById('shapeEditorRoot').innerText); saveShape(true);
    salesOrderConfigureShape(0); sLiteSplitOpen = true; sWorkspaceTab = 'designer'; render(); const card = document.querySelectorAll('.shape-lite-card')[1], box = card.querySelector('.shape-lite-mirror input'), seen = [/Mirror/.test(card.innerText), !!box && box.checked]; if (box) box.click(); saveShape(true);
    return [note, seen, salesEffectiveCuttingPlan(l, salesLineGeometryShape(l), soDraft).lites[1].mirrored]; }, V), [true, [true, true], false]);
  eq('№4: у стекла был отступ — Own shape сначала говорит, что отступ не переносится', await t.p.evaluate(V => {
    const l = cwOpen('double', ['6CLEAR', '6CLEAR']); cwPoly(V); for (let i = 0; i < 4; i++) setShapeLiteInsetFor(1, i, '2'); saveShape(true); const said = [], keep = window.confirm;
    window.confirm = m => { said.push(m); return false; }; salesOpenLiteShape(l.id, 1); const no = !!salesLineLiteShape(l, 1); window.confirm = m => { said.push(m); return true; }; salesOpenLiteShape(l.id, 1); const yes = !!salesLineLiteShape(l, 1); window.confirm = keep; cancelShapeEdit(); return [said[0], said.length, no, yes]; }, V),
  ['Lite 2 is smaller: it has an inset. Own shape starts from the full unit size 40″ × 60″ — make it smaller yourself. Continue?', 2, false, true]);
  eq('cut window: без ошибок страницы', t.errs, []); await t.c.close();
};
