/* Сканирование камерой (владелец 30.11.2026): QR — встроенный jsQR, штрихкод Code 128 —
   свой разбор (erp/production/scan-decode). Сторож: файл jsQR тот самый, что в пакете npm
   1.4.0, и в нём нет сети, eval, хранилища и обращений к странице; коды, которые печатает
   сама ERP (qr.js, barcode.js), читаются с картинки — повёрнутой, размытой, с шумом, вверх
   ногами; чужой текст (разметка, кавычки, длинный) не проходит. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');

module.exports = async function ({ page, eq }) {
  console.log('scan-decode');
  const ROOT = path.resolve(__dirname, '..');
  const src = fs.readFileSync(path.join(ROOT, 'src/vendor/jsqr.js'), 'utf8'), body = src.slice(src.indexOf('*/\n') + 3);
  eq('jsQR: файл без правок — SHA-256 как у dist/jsQR.js пакета jsqr@1.4.0 (npm, sha512-dxLob7q…)',
    crypto.createHash('sha256').update(body).digest('hex'), 'bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859');
  eq('jsQR: только счёт пикселей — нет сети, eval, хранилища, страницы и воркеров',
    body.match(/\b(fetch|XMLHttpRequest|eval|Function|import|document|localStorage|sessionStorage|indexedDB|WebSocket|postMessage|importScripts|navigator|Worker|setTimeout|setInterval)\s*[.(]/g) || [], []);

  const t = await page();
  const r = await t.p.evaluate(() => {
    /* Картинка кода: белое поле, код по центру, поворот, размытие, шум. */
    const shot = (draw, w, h, opt) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.fillStyle = '#e8e8e4'; x.fillRect(0, 0, w, h);
      x.save(); x.translate(w / 2, h / 2); x.rotate((opt.turn || 0) * Math.PI / 180); if (opt.blur) x.filter = 'blur(' + opt.blur + 'px)';
      draw(x); x.restore();
      const img = x.getImageData(0, 0, w, h), d = img.data;
      let seed = 3; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      for (let i = 0; i < d.length; i += 4) { const n = (rnd() - .5) * (opt.noise || 0); d[i] += n; d[i + 1] += n; d[i + 2] += n; }
      return img;
    };
    const qr = (text, opt) => shot(x => {
      const m = qrMatrix(text), k = opt.k || 6, s = (m.length + 8) * k;
      x.fillStyle = '#fff'; x.fillRect(-s / 2, -s / 2, s, s); x.fillStyle = '#111';
      m.forEach((row, i) => row.forEach((on, j) => { if (on) x.fillRect(-s / 2 + (j + 4) * k, -s / 2 + (i + 4) * k, k, k); }));
    }, 640, 480, opt);
    const bar = (text, opt) => shot(x => {
      const mods = barcode128Modules(text), k = opt.px || 3, total = mods.reduce((a, b) => a + b, 0) * k;
      x.fillStyle = '#fafafa'; x.fillRect(-total / 2 - 40, -50, total + 80, 100); x.fillStyle = '#111';
      if (opt.flip) x.scale(-1, 1);
      let cx = -total / 2; mods.forEach((w, i) => { if (i % 2 === 0) x.fillRect(cx, -40, w * k, 80); cx += w * k; });
    }, 720, 360, opt);
    const codes = ['G-0000326', 'S-0001042', 'PS-0019', 'SK-0007', 'B-0054', 'U-0000017', '76022'];
    return {
      qr: codes.map(t => [scanDecodeImage(qr(t, {})), scanDecodeImage(qr(t, { k: 8, turn: 12, blur: .8, noise: 40 }))]).flat().filter((t, i) => t !== codes[i >> 1]).length,
      bar: codes.map(t => [scanDecodeImage(bar(t, {})), scanDecodeImage(bar(t, { px: 2.5, blur: .7, noise: 40 })), scanDecodeImage(bar(t, { turn: 90, px: 3 })), scanDecodeImage(bar(t, { turn: 180, px: 3, noise: 30 }))]).flat().filter((t, i) => t !== codes[i >> 2]).length,
      empty: scanDecodeImage(shot(() => {}, 320, 240, { noise: 80 })),
      clean: ['<img src=x onerror=alert(1)>', '"x"', "a'b", 'a&b', 'x'.repeat(65), 'G-0000326\n', ' S-0001042 ', 'Ж-1'].map(scanCleanText)
    };
  });
  eq('QR, напечатанный ERP (qr.js), читается с картинки: ровно и повёрнутый, размытый, с шумом — 14 из 14', r.qr, 0);
  eq('штрихкод Code 128 стикера (barcode.js) читается: ровно, 2,5 точки на модуль с размытием и шумом, поперёк кадра, вверх ногами — 28 из 28', r.bar, 0);
  eq('пустой кадр с шумом — кода нет', r.empty, '');
  eq('чужой текст кода не проходит: разметка, кавычки, &, длиннее 64, не латиница; пробелы по краям срезаются',
    r.clean, ['', '', '', '', '', 'G-0000326', 'S-0001042', '']);
  eq('без ошибок страницы', t.errs, []);
  await t.c.close();
};
