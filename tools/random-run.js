#!/usr/bin/env node
/* =====================================================================
   Случайные прогоны: цех, синхронизация, деньги, Finance.

   Зачем. Аудит 22.12.2026: 3214 тестов были зелёными, а 13 срочных ошибок жили. Большую часть нашли случайные действия с проверкой
   правил после каждого. Раз в месяц и перед большим PR — запустить все; нашёлся шаг — тот же seed повторит его.

   Запуск:  node tools/random-run.js                        все четыре, ~2 минуты
            node tools/random-run.js shop money             только эти: shop · sync · money · finance
            --seed N       другая случайность (по умолчанию — день года)
            --steps N      сколько шагов (заказов, команд)
            --base <файл>  база для shop; по умолчанию — самая новая ~/.glass-erp-walk/sim/*.json до 40 МБ.
                           Нет — сделать: node tools/sim-shop.js --small --name small
            --verbose      каждый шаг shop
   Ответ: ✓ или ✗ на каждый прогон и следы нарушений (###); есть ✗ — код выхода 1. Базы и выход в Git не класть.
   ===================================================================== */
const path=require('path'),fs=require('fs'),os=require('os'),{pathToFileURL}=require('url'),{chromium}=require('playwright');
const ROOT=path.join(__dirname,'..'),ALL=['shop','sync','money','finance'],args=process.argv.slice(2);
if(args.includes('--help')){console.log(fs.readFileSync(__filename,'utf8').split('*/')[0].split('\n').slice(2).join('\n'));process.exit(0);}
const opt=k=>{const i=args.indexOf('--'+k);return i<0?'':args[i+1]||'';},now=new Date(),seed=+opt('seed')||Math.ceil((now-new Date(now.getFullYear(),0,1))/864e5),steps=+opt('steps')||0;
const names=args.filter((a,i)=>!a.startsWith('--')&&!['--seed','--steps','--base'].includes(args[i-1])),runs=names.length?names:ALL,wrong=runs.filter(r=>!ALL.includes(r));
if(wrong.length){console.error('Нет такого прогона: '+wrong.join(', ')+'. Есть: '+ALL.join(', '));process.exit(2);}
function newestBase(){
 const dir=path.join(os.homedir(),'.glass-erp-walk/sim');if(!fs.existsSync(dir))return '';
 return fs.readdirSync(dir).filter(f=>/\.json$/.test(f)&&!/-(truth|check|people|sizes|guide)\.json$/.test(f)).map(f=>path.join(dir,f)).filter(f=>fs.statSync(f).size<40e6).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs)[0]||'';
}
(async()=>{
 const base=opt('base')||(runs.includes('shop')?newestBase():'');
 if(runs.includes('shop')&&!base){console.error('Нет базы для shop: node tools/sim-shop.js --small --name small');process.exit(2);}
 const b=await chromium.launch(),errs=[];let bad=0;
 const page=async()=>{
  const c=await b.newContext({viewport:{width:1500,height:900},timezoneId:'America/Toronto',locale:'en-CA'});c.setDefaultTimeout(180000);
  await c.route(u=>/^https?:$/.test(u.protocol),r=>r.abort());await c.addInitScript(()=>{window.GF_NO_SIGNIN=true;window.GF_NO_ARCHIVE=true;});
  const p=await c.newPage();p.on('pageerror',e=>errs.push(String(e.stack||e.message).slice(0,400)));p.on('dialog',d=>d.accept().catch(()=>{}));
  await p.goto(pathToFileURL(path.join(ROOT,'src/index.html')).href);await p.evaluate(()=>window.storageReady);return {c,p};
 };
 for(const name of runs){
  const t=Date.now(),e0=errs.length,one=name==='sync'?null:await page(),p=one&&one.p,f5=async()=>{await p.reload();await p.evaluate(()=>window.storageReady);};
  let r;try{r=await require('./random/'+name)({page,p,errs,f5,seed,steps,base,verbose:args.includes('--verbose'),fixture:()=>require('../test/optimization-fixture')(p),
   importBase:async f=>{await p.evaluate(async v=>storageSeed(prepareImportedState(JSON.parse(v))),fs.readFileSync(f,'utf8'));await f5();if(!await p.evaluate(()=>(DB.salesOrder||[]).length))throw new Error('Empty base: '+f);}});}
  catch(e){r={bad:1,text:'ERROR '+String(e.stack).slice(0,900)};}
  const more=[...new Set(errs.slice(e0))];if(name!=='shop'&&more.length){r.bad+=more.length;more.slice(0,5).forEach(x=>console.log('### page error: '+x));}
  if(one)await one.c.close();bad+=r.bad;console.log((r.bad?'✗ ':'✓ ')+name+' · seed '+seed+' · '+(r.bad?r.bad+' violations · ':'')+r.text.slice(0,500)+' · '+Math.round((Date.now()-t)/1000)+' s');
 }
 await b.close();process.exit(bad?1:0);
})();
