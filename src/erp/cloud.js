/* ============================================================================
   Подключение к серверу Supabase: адрес, ключ, вход человека, вызовы RPC (этап 4 «Базы»; сервер — tools/supabase/schema.sql).
   IN : адрес проекта Supabase, publishable-ключ, вход человека (почта, пароль)
   OUT: cloudConfig, cloudConnect, cloudSignOut, cloudRpc, cloudState
   Адрес, ключ и сессия живут на этом устройстве (localStorage), не в базе ERP
   и не в Git: репозиторий публичный. Пароль не хранится нигде — только
   токены входа. Записи на сервер и обратно — erp/cloud-sync.js.
   ============================================================================ */
const CLOUD_KEY='glazing_system_v1-cloud';
let cloudState={busy:false,error:'',me:null};
function cloudConfig(){try{const c=JSON.parse(localStorage.getItem(CLOUD_KEY)||'null');return c&&typeof c==='object'?c:{};}catch(e){return {};}}
function cloudConfigSave(c){try{localStorage.setItem(CLOUD_KEY,JSON.stringify(c));}catch(e){}}
/* Ссылку на панель проекта (supabase.com/dashboard/project/<ref>) владелец
   прислал вместо адреса — принимаем и её. */
function cloudUrl(v){
 const s=String(v||'').trim().replace(/\/+$/,''),m=s.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
 return m?'https://'+m[1].toLowerCase()+'.supabase.co':s;
}
/* Запрос без ответа кончается сам (аудит 24.11.2026, С1): один зависший
   запрос держал синхронизацию до F5, а статус писал «N waiting». */
let CLOUD_FETCH_MS=60000;
async function cloudFetch(path,body,token,method){
 const c=cloudConfig();
 if(!/^https:\/\//.test(c.url||'')||!c.key)throw new Error('Set the server and key first.');
 /* Ключ — ASCII; лишний символ при копировании ломает заголовок запроса. */
 if(/[^\x21-\x7e]/.test(c.key))throw new Error('The key has extra characters. Copy it again.');
 const stop=typeof AbortController==='function'?new AbortController():null;let timer=null;
 const late=new Promise((_,no)=>{timer=setTimeout(()=>{if(stop)stop.abort();no(new Error('timeout'));},CLOUD_FETCH_MS);});
 let r,j=null;
 try{
  try{r=await Promise.race([fetch(c.url+path,{method:method||'POST',headers:{'Content-Type':'application/json',apikey:c.key,Authorization:'Bearer '+(token||c.key)},body:JSON.stringify(body||{}),signal:stop?stop.signal:undefined}),late]);}
  catch(e){throw new Error('No connection to the server.');}
  try{j=await Promise.race([r.json(),late]);}catch(e){if(e&&e.message==='timeout')throw new Error('No connection to the server.');}
 }finally{clearTimeout(timer);}
 /* Сервер старше ERP: нет функции, которую ждёт эта версия (08.11.2026 —
    erp_apply с grp) — нужен свежий schema.sql в SQL Editor. */
 if(!r.ok&&j&&j.code==='PGRST202')throw new Error('Server update needed: run schema.sql.');
 /* Код Postgres и HTTP — чтобы отличить «сервер полон» от «данные не подходят» (cloudErrorKind). */
 if(!r.ok)throw Object.assign(new Error(String(j&&(j.message||j.msg||j.error_description||j.error)||'Server error '+r.status)),{code:j&&j.code||'',status:r.status});
 return j;
}
function cloudSessionSave(tok){
 const c=cloudConfig();
 c.session={access:tok.access_token,refresh:tok.refresh_token,exp:Date.now()+(+tok.expires_in||3600)*1000,email:tok.user&&tok.user.email||''};
 cloudConfigSave(c);
}
/* Токен живёт час: за минуту до конца — новый по refresh. */
async function cloudToken(){
 const s=cloudConfig().session;
 if(!s||!s.access)throw new Error('Not signed in to the server.');
 if(Date.now()<s.exp-60e3)return s.access;
 const tok=await cloudFetch('/auth/v1/token?grant_type=refresh_token',{refresh_token:s.refresh}),now=cloudConfig().session;
 /* Пока ждали ответа, вошёл другой человек — его вход не затирать. */
 if(now&&now.refresh!==s.refresh)return cloudToken();
 cloudSessionSave(tok);
 return cloudConfig().session.access;
}
async function cloudRpc(fn,args){return cloudFetch('/rest/v1/rpc/'+fn,args||{},await cloudToken());}
/* Уже вошли тем же входом и пароль не введён — Connect только проверяет
   связь (раньше стирал вход: «нажал Connect ещё раз — выкинуло»). Вход
   меняется только удачным входом; другой сервер или ключ — старый вход
   снят. */
async function cloudConnect(url,key,email,password){
 const c=cloudConfig(),u=cloudUrl(url),k=String(key||'').trim(),em=String(email||'').trim();
 const same=!!c.session&&c.url===u&&c.key===k&&(!em||em===c.session.email);
 if(same&&!password){await cloudCheck();return !cloudState.error;}
 if(c.session&&!same&&c.url===u&&c.key===k&&typeof cloudSendBefore==='function')await cloudSendBefore();
 c.url=u;c.key=k;if(!same)delete c.session;cloudConfigSave(c);
 cloudState={busy:true,error:'',me:null};render();
 try{
  if(!email||!password)throw new Error('Email and password are required.');
  cloudSessionSave(await cloudFetch('/auth/v1/token?grant_type=password',{email:String(email).trim(),password}));
  cloudState.me=await cloudRpc('erp_whoami');
  if(typeof cloudSync!=='undefined'){cloudSync.loaded=false;cloudSoon();}
 }catch(e){cloudState.error=e.message;}
 cloudState.busy=false;render();
 return !cloudState.error;
}
async function cloudCheck(){
 cloudState={busy:true,error:'',me:null};render();
 try{cloudState.me=await cloudRpc('erp_whoami');}catch(e){cloudState.error=e.message;}
 cloudState.busy=false;render();
}
/* Вход в ERP входом сервера (erp/signin, владелец 24.10.2026: «перенести
   на первый экран входа подключение к базе»): почта и пароль проверяет
   сервер; не участник цеха — вход не принят и сеанс снят. */
async function cloudLogin(email,password){
 const c=cloudConfig(),prev=c.session;
 const tok=await cloudFetch('/auth/v1/token?grant_type=password',{email,password});
 if(prev&&prev.email!==email&&typeof cloudSendBefore==='function')await cloudSendBefore();
 cloudSessionSave(tok);
 try{cloudState={busy:false,error:'',me:await cloudRpc('erp_whoami')};}
 catch(e){const n=cloudConfig();if(prev)n.session=prev;else delete n.session;cloudConfigSave(n);throw e;}
 if(!prev||prev.email!==email){if(typeof cloudSync!=='undefined'){cloudSync.loaded=false;cloudSoon();}cloudAccess.asked=false;}
}
/* Свой пароль на сервере: сначала проверка старого входом. */
async function cloudPasswordChange(email,current,next){
 await cloudFetch('/auth/v1/token?grant_type=password',{email,password:current});
 await cloudFetch('/auth/v1/user',{password:next},await cloudToken(),'PUT');
}
/* Новый вход на сервере из Users (Save с паролем): работает, если в
   Supabase выключено подтверждение почты. Ответ: new — создан этим паролем; exists — вход с этой почтой уже был, пароль у него прежний;
   error — не создан (error — почему). Раньше «уже был» возвращалось как удача (аудит 28.12.2026, Б1). */
async function cloudSignup(email,password){
 try{
  const r=await cloudFetch('/auth/v1/signup',{email,password}),u=r&&(r.user||r);
  /* С подтверждением почты Supabase на занятый адрес отвечает «удачей» без личностей входа. */
  return {state:u&&Array.isArray(u.identities)&&!u.identities.length?'exists':'new',error:''};
 }catch(e){return /already|registered|exists/i.test(e.message)?{state:'exists',error:''}:{state:'error',error:e.message};}
}
/* Выход закрывает вход и на сервере (/auth/v1/logout): раньше токен жил до
   конца срока (аудит 24.11.2026, Н7). Ответа не ждём — без связи выход тот же. */
function cloudSignOut(){
 const c=cloudConfig(),s=c.session;delete c.session;cloudConfigSave(c);cloudState={busy:false,error:'',me:null};
 if(s&&s.access)cloudFetch('/auth/v1/logout',{},s.access).catch(()=>{});
 render();
}
