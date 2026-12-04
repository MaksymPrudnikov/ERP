/* Документы: версия и счёт проверок не должны расходиться молча. Дважды за
   21 сентября 2026 скрипт правки документов разрезал строку версии пополам —
   проверки этого не видели, документы они не читают. */
const fs=require('fs'),path=require('path');
module.exports=async function({eq}){
 console.log('docs');
 const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
 const hand=read('docs/GLASS_ERP_HANDOFF.md'),map=read('КАРТА-ПРОЕКТА.md');
 const guide=read('docs/ДЛЯ_ЧАТГПТ.md'),readme=read('README.md');
 const vHand=(hand.match(/^Версия ([0-9]+\.[0-9]+) · /m)||[])[1]||'';
 const vMap=(map.match(/Текущая версия \*\*([0-9]+\.[0-9]+)\*\*/)||[])[1]||'';
 const vGuide=(guide.match(/`docs\/GLASS_ERP_HANDOFF\.md` \(v([0-9]+\.[0-9]+)\)/)||[])[1]||'';
 const vReadme=(readme.match(/^Документация v([0-9]+\.[0-9]+) · /m)||[])[1]||'';
 /* Строка версии целая: заканчивается точкой, не обрывком. */
 const line=(hand.match(/^Версия [^\n]*/m)||[''])[0];
 eq('документы: версии хендоффа, карты, инструкции и README совпадают',
  {hand:vHand,map:vMap,guide:vGuide,readme:vReadme,whole:/\.$/.test(line.trim()),long:line.length>40},
  {hand:vHand,map:vHand,guide:vHand,readme:vHand,whole:true,long:true});
 /* Ссылки на файлы репозитория из живых документов не должны висеть. */
 /* Хендофф — оглавление и файлы разделов docs/handoff/ (владелец, 04.12.2026: «если нужно разбить — давай разобьём, но правильно»). */
 const handDir=path.join(root,'docs/handoff'),handFiles=fs.readdirSync(handDir).filter(f=>f.endsWith('.md')).sort();
 const live=['README.md','КАРТА-ПРОЕКТА.md','docs/GLASS_ERP_HANDOFF.md','docs/ДЛЯ_ЧАТГПТ.md'].concat(handFiles.map(f=>'docs/handoff/'+f));
 const dead=[];
 live.forEach(f=>{const s=read(f);
  (s.match(/`(docs\/[^`\s]+\.md|docs\/[a-z-]+\/)`/g)||[]).forEach(m=>{
   const p=m.replace(/`/g,'').replace(/\/$/,'');
   /* Шаблон вида docs/ЗАДАЧА_*.md или docs/journal/<ГГГГ-ММ>.md — не ссылка, а описание группы. */
   if(!/[*<]/.test(p)&&!fs.existsSync(path.join(root,p)))dead.push(f+' → '+p);});});
 eq('документы: живые документы не ссылаются на удалённые файлы',dead,[]);
 /* Хендофф — «как устроено сейчас», журнал по датам — docs/journal/ (этап 7
    плана «до 10», 12.11.2026). С 04.12.2026 хендофф — оглавление
    docs/GLASS_ERP_HANDOFF.md («Общее» и ссылки) и файл на каждый раздел
    таблицы «Разделы» карты: docs/handoff/<раздел>.md с заголовком «# <Раздел>».
    Раздел своей задачи читают целиком — каждый файл короткий. Вырос — значит
    в него снова пишут историю (её место — журнал месяца) или код (шапки модулей). */
 {const rows=((map.split('## Разделы: как устроено сейчас')[1]||'').split('\n## ')[0].match(/^\| [^|\-][^|]*\|/gm)||[])
   .map(r=>r.slice(1,-1).trim()).filter(n=>n!=='Раздел');
  const heads=handFiles.map(f=>(read('docs/handoff/'+f).match(/^# (.+)$/m)||[])[1]);
  const all=['docs/GLASS_ERP_HANDOFF.md'].concat(handFiles.map(f=>'docs/handoff/'+f));
  eq('хендофф: файл docs/handoff/ на каждую строку «Разделы» карты, оглавление ссылается на каждый, каждый файл не больше 20 КБ (история — в docs/journal/)',
   {missing:rows.filter(n=>!heads.includes(n)),extra:heads.filter(n=>!rows.includes(n)),rows:rows.length>10,unlinked:handFiles.filter(f=>!hand.includes('(handoff/'+f+')')),big:all.filter(f=>Buffer.byteLength(read(f))>20*1024)},
   {missing:[],extra:[],rows:true,unlinked:[],big:[]});}
 /* Файл журнала в 469 КБ GitHub показывает сырым текстом, в 348 КБ — с разметкой
    (октябрь 2026 весил 817 КБ, 15.11.2026). Подходит к пределу — делить месяц по
    датам на части (docs/journal/README.md, «Размер файла»). */
 {const dir=path.join(root,'docs/journal');
  eq('журнал: каждый файл docs/journal/ не больше 350 КБ — иначе GitHub не показывает разметку',
   fs.readdirSync(dir).filter(f=>f.endsWith('.md')&&fs.statSync(path.join(dir,f)).size>350*1024),[]);}
 /* Руководство Reports: приложение «все поля и показатели» — то же, что в
    коде (tools/manual-fields.js --write). Владелец, 03.11.2026: «руководство с
    объяснениями — тогда сам сможешь проверять, если что-то дублируется». */
 /* Карта проекта: все модули manifest с первой фразой шапки (tools/module-map.js
    --write). Владелец, 09.11.2026: карта, документация, мануалы — чёткие; список
    вёлся руками и отстал на 60 модулей из 205. */
 {const mm=require('../tools/module-map.js');
  eq('КАРТА-ПРОЕКТА: «Все модули» совпадают с manifest и шапками файлов (node tools/module-map.js --write)',mm.current()===mm.table(),true);
  /* Шапка каждого модуля — «что делает (по-русски) / IN / OUT» (этап 7 плана
     «до 10», 12.11.2026): код понятен любой ИИ и человеку с первой строки.
     Исключения и причины — HEADER_SKIP в tools/module-map.js. */
  eq('шапки модулей: «что делает / IN / OUT» у всех, кроме HEADER_SKIP (node tools/module-map.js)',mm.headerProblems(),[]);}
 /* Встроенных обработчиков (onclick="…" в разметке) нет (задание «CSP без inline»,
    14.11.2026): в script-src нет 'unsafe-inline', и такой обработчик браузер не
    выполнит — кнопка молча перестала бы работать. Писать через onAct (core/actions). */
 eq('встроенные обработчики: ни одного on<событие>= в модулях и shell — писать через onAct (node tools/csp-handlers.js)',require('../tools/csp-handlers.js').inlineProblems(),[]);
 const mf=require('../tools/manual-fields.js'),want=mf.appendix();
 /* Сборщик PDF руководства (tools/manual-pdf.js): разделы по README, Markdown → HTML. */
 const mp=require('../tools/manual-pdf.js'),h=mp.md('# A\n\n| x | y |\n|---|---|\n| `1` | **2** |\n\n- one\n- two').html;
 eq('руководство: PDF собирается из разделов README — заголовки, таблицы, списки',{ru:mp.sections('ru'),en:mp.sections('en'),table:/<table>.*<code>1<\/code>.*<b>2<\/b>/s.test(h),list:/<ul><li>one<\/li><li>two<\/li><\/ul>/.test(h),head:/<h1 id="s\d+">A<\/h1>/.test(h)},
  {ru:['lists','sales','gmail','optimization','production','shipping','finance','purchasing','inventory','customers','reports','agents','masterdata','forms','users','overview'],en:['lists','sales','gmail','optimization','production','shipping','finance','purchasing','inventory','customers','reports','agents','masterdata','forms','users','overview'],table:true,list:true,head:true});
 eq('руководство Reports: поля и показатели в обоих языках — как в коде',mf.FILES.map(f=>[f,mf.current(f)===want]),mf.FILES.map(f=>[f,true]));
};
