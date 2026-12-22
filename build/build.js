#!/usr/bin/env node
/* =====================================================================
   build/build.js
   Собирает ДВЕ версии системы из одних и тех же исходников:

     src/index.html      — по модулям: правишь модуль в src/, жмёшь F5,
                           пересобирать не нужно;
     dist/GLASS_ERP.html — один самодостаточный файл: открывается двойным
                           кликом без сервера.

   Обе берут разметку шапки из src/shell.html и порядок модулей из
   build/manifest.json, поэтому разойтись они не могут. Раньше шапка жила
   в трёх копиях, и добавленный в одну из них элемент не попадал ни в одну
   рабочую версию — такая ошибка теперь невозможна.

   node build/build.js         обе версии (так делает CI на main)
   node build/build.js --web   только src/index.html — так работают в ветке

   Порядок подключения задан в build/manifest.json.
   Руками не редактируют ни src/index.html, ни dist/GLASS_ERP.html.
   ===================================================================== */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const M = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8'));
const normalizeNewlines = text => String(text).replace(/\r\n?/g, '\n');
const readRaw = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

/* В манифесте путь записан от корня проекта, а src/index.html лежит внутри
   src/ — ему нужен путь без этого префикса. */
const fromSrc = f => f.replace(/^src\//, '');

/* Общая часть обеих версий: содержимое модулей, разметка шапки и один
   fingerprint на обе сборки.

   Git may check files out with LF or CRLF depending on the workstation.
   Canonicalize every source before both hashing and assembly so the same
   repository tree produces byte-identical output on macOS, Windows and CI. */
function sources(loader) {
  loader = loader || readRaw;
  const read = p => normalizeNewlines(loader(p));
  const css = M.styles.map(f => `/* ---- ${f} ---- */\n${read(f)}`).join('\n');
  const js  = M.scripts.map(f => `/* ==== ${f} ==== */\n${read(f)}`).join('\n');
  const shell = read('src/shell.html').replace(/^<body>\s*/, '').replace(/<\/body>[\s\S]*$/, '').trim();
  const buildFingerprint = crypto.createHash('sha256')
    .update(css + '\n' + js + '\n' + shell)
    .digest('hex')
    .slice(0, 12);

  /* Версия документации — номер, который растёт с каждой правкой поведения: по нему старая вкладка на другом компьютере
     узнаёт, что вышла новая (erp/cloud-sync, cloudVersionCheck). 5.412 → 50412. */
  const ver = /Версия (\d+)\.(\d+)/.exec(read('docs/GLASS_ERP_HANDOFF.md'));
  if (!ver) throw new Error('docs/GLASS_ERP_HANDOFF.md: нет строки «Версия N.NNN»');
  const appVersion = +ver[1] * 1e4 + +ver[2];

  /* Метка сборки одна на обе версии: разные значения в шапках означают, что
     открыты разные сборки, и это видно сразу, без сверки файлов. */
  const stamp = `/* Метка сборки: видно, та ли версия файла открыта. Это fingerprint исходников,
   а не текущее время, поэтому повторная сборка остаётся воспроизводимой.
   ERP_VERSION — версия документации числом. */
var ERP_BUILD='${buildFingerprint}',ERP_VERSION=${appVersion};`;

  return { css, js, shell, buildFingerprint, stamp };
}

/* ---- Политика содержимого (CSP, план «до 10», этап 3, 09.11.2026) ----
   Браузер запускает и грузит только своё: код и стили ERP, данные из
   базы (data:, blob:). Ходить по сети страница может только на сервер
   Supabase и в Google Maps (километры рейса, по кнопке): чужой скрипт,
   попавший в страницу, не отправит базу на свой адрес ни запросом, ни
   картинкой, ни формой, и не подгрузит код со стороны. eval запрещён.
   Встроенный код запрещён тоже (без 'unsafe-inline' в script-src, задание
   «CSP без inline», 14.11.2026): обработчиков onclick в разметке нет
   (действия — core/actions.js), а единственный свой встроенный <script>
   браузер узнаёт по хешу — сборка считает sha256 его текста и кладёт
   'sha256-…' в script-src (cspWithScript). В dist это весь код, в
   src/index.html — метка сборки. Текст из базы, попавший на экран без esc,
   кодом не станет. Стили: 'unsafe-inline' в style-src остаётся
   (style="…" в разметке). GitHub Pages не даёт заголовков — политика в
   <meta>. Проверка — test/csp.js; нарушения ловит каждый тест. */
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://maps.googleapis.com https://maps.gstatic.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://maps.gstatic.com https://maps.googleapis.com",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co https://maps.googleapis.com",
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'"
].join('; ');
/* Политика страницы со встроенным скриптом body: его хеш — в script-src.
   Браузер хеширует текст между <script> и </script> как есть, поэтому в
   страницу кладут ровно ту же строку body. */
function cspWithScript(body) {
  const hash = "'sha256-" + crypto.createHash('sha256').update(body, 'utf8').digest('base64') + "'";
  return CSP.replace("script-src 'self'", "script-src 'self' " + hash);
}
const cspMeta = body => `<meta http-equiv="Content-Security-Policy" content="${cspWithScript(body)}">`;

/* ---- Standalone: стили и модули внутри одного файла ---- */
function renderHtml(loader) {
  const { css, js, shell, stamp } = sources(loader), body = `\n${stamp}\n${js}\n`;
  return `<!DOCTYPE html>
<!--
  ${M.title}
  СБОРКА — не редактировать руками. Детерминированно собрано из src/ через build/build.js.
  Правки вносить в отдельные модули src/**, затем: node build/build.js
  Состав сборки: ${M.scripts.length} модулей, ${M.styles.length} стиля.
-->
<html lang="en">
<head>
<meta charset="utf-8">
${cspMeta(body)}
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${M.title}</title>
<style>
${css}
</style>
</head>
<body>
${shell}
<script>${body}</script>
</body>
</html>
`;
}

/* ---- Web: те же стили и модули отдельными файлами ---- */
function renderWeb(loader) {
  const { shell, stamp } = sources(loader), body = `\n${stamp}\n`;
  return `<!DOCTYPE html>
<!--
  ${M.title} — версия по модулям.
  СБОРКА — не редактировать руками. Генерируется из build/manifest.json и
  src/shell.html через build/build.js.

  Правишь код модуля — достаточно F5, пересобирать не нужно. Пересборка нужна
  только при смене состава модулей (build/manifest.json) или правке шапки
  (src/shell.html). Работает и с сервера, и при открытии с диска (file://).
  Состав: ${M.scripts.length} модулей, ${M.styles.length} стиля.
-->
<html lang="en">
<head>
<meta charset="utf-8">
${cspMeta(body)}
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${M.title} — modules</title>
${M.styles.map(f => `<link rel="stylesheet" href="${fromSrc(f)}">`).join('\n')}
</head>
<body>
${shell}
<script>${body}</script>
${M.scripts.map(f => `<script src="${fromSrc(f)}"></script>`).join('\n')}
</body>
</html>
`;
}

/* --web не трогает dist/GLASS_ERP.html. Так работают в feature-ветке:
   собранный standalone туда попадать не должен — его пересобирает CI после
   слияния в main, а две разные версии полуторамегабайтного файла не слить. */
function build(options) {
  const onlyWeb = !!(options && options.onlyWeb);
  const { buildFingerprint } = sources();

  const web = renderWeb();
  fs.writeFileSync(path.join(ROOT, 'src/index.html'), web);
  console.log(`src/index.html     — по модулям · ${M.scripts.length} модулей · build ${buildFingerprint}`);

  let html = null;
  if (onlyWeb) {
    console.log('dist/GLASS_ERP.html — пропущен (--web): в ветке собранный файл не обновляют');
  } else {
    html = renderHtml();
    fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'dist/GLASS_ERP.html'), html);
    console.log(`dist/GLASS_ERP.html — ${(html.length / 1024).toFixed(1)} KB · ${M.scripts.length} модулей · build ${buildFingerprint}`);
  }
  return html;
}

if (require.main === module) build({ onlyWeb: process.argv.includes('--web') });

module.exports = { build, normalizeNewlines, renderHtml, renderWeb, CSP, cspWithScript };
