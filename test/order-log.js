/* Журнал заказа и вход: офис — пароль от 8 символов, станция — номер и PIN
   (владелец, 2–3 октября 2026); доступ — галочки разделов в Users, Users
   делится на Office и Production. Журнал: кто создал,
   изменил, напечатал, отправил в батч, выдал. Окно — правой кнопкой на
   заказе → Activity log. Выход — Sign out или все вкладки закрыты; F5 не
   выходит. Станция входит своим PIN. */
module.exports=async function({page,eq,ok}){
 console.log('order activity log');
 const t=await page(undefined,undefined,{signin:true});
 const started=p=>p.waitForFunction(()=>typeof storageStarting!=='undefined'&&!storageStarting&&!signinChecking);
 await started(t.p);
 await require('./optimization-fixture')(t.p);

 /* Первый пароль ставят только в Users (владелец, 3 октября 2026). Пока его
    нет ни у кого с разделом Users, входа нет — иначе поставить пароль некому. */
 eq('пароля нет ни у кого с Users — входа нет, Users так и говорит; пароль Sales вход не включает, пароль Owner — включает',await t.p.evaluate(async()=>{
  const gate0=!!document.querySelector('.signin');tab='users';subtab='office';render();const off=!!document.querySelector('[data-signin-off]');
  const set=async(n,pw)=>{userEditOpen(DB.user.findIndex(u=>u.name===n));uDraft.newPassword=pw;await saveUser();return !!document.querySelector('.signin');};
  const sales=await set('Demo Sales','glass-farm-1'),owner=await set('Demo Owner','owner-pass-1');tab='dashboard';render();
  return {gate0,off,sales,owner};
 }),{gate0:false,off:true,sales:false,owner:true});
 eq('офис без входа — только экран «Who is working?» с названием компании; в списке только люди с офисом и паролем',await t.p.evaluate(async()=>{
  const gate=!!document.querySelector('.signin')&&document.body.classList.contains('signin-mode'),names=document.querySelectorAll('[data-signin-user]').length;
  DB.user.push({name:'Shop Worker',role:'Shop',station:'CUT',skills:[],pin:'5555'});normalizeUsers();touch();render();
  const office=[...document.querySelectorAll('[data-signin-user]')].map(x=>x.querySelector('b').textContent);
  return {gate,names,office,nav:getComputedStyle(document.getElementById('side')).display,wide:document.querySelector('.signin-card').getBoundingClientRect().width>400,brand:document.querySelector('[data-signin-brand] b').textContent,panes:document.querySelectorAll('.signin-glass i').length,types:[...new Set([...document.querySelectorAll('.signin-glass i')].map(i=>i.className||'clear'))].length,clock:/^\d{2}:\d{2}$/.test(document.querySelector('[data-signin-clock]').textContent)};
 }),{gate:true,names:2,office:['Demo Owner','Demo Sales'],nav:'none',wide:true,brand:'Infinity Glass Group Inc',panes:6,types:5,clock:true});

 await t.p.click('[data-signin-user]:has-text("Demo Sales")');
 const passErr=async a=>{await t.p.fill('#signinPass',a);await t.p.click('[data-signin-form] button[type=submit]');return t.p.evaluate(()=>({err:(document.querySelector('.signin-err')||{}).textContent,user:signinUser()&&signinUser().name}));};
 eq('пароль хранится отпечатком с солью, самого пароля в базе нет',await t.p.evaluate(async()=>{const u=DB.user.find(x=>x.name==='Demo Sales');await storageFlush();const text=(await storageIdbReadAll()).records.map(r=>r.data).join('\n');
  return {hash:/^[0-9a-f]{64}$/.test(u.password.hash),salt:/^[0-9a-f]{32}$/.test(u.password.salt)&&u.password.algo==='sha256-salt',plain:text.includes('glass-farm-1'),check:userPasswordCheck(u,'glass-farm-1'),wrong:userPasswordCheck(u,'glass-farm-2')};}),
  {hash:true,salt:true,plain:false,check:true,wrong:false});
 eq('неверный пароль — «Wrong password», лимита нет; верный — вход',{form:await t.p.evaluate(()=>document.querySelector('[data-signin-form]').dataset.signinForm),wrong1:await passErr('nope-nope'),wrong2:await passErr('still-wrong'),ok:await passErr('glass-farm-1')},
  {form:'enter',wrong1:{err:'Wrong password',user:null},wrong2:{err:'Wrong password',user:null},ok:{err:undefined,user:'Demo Sales'}});
 eq('верный пароль — внизу меню инициалы и имя',await t.p.evaluate(()=>({user:signinUser()&&signinUser().name,who:document.querySelector('[data-signin-who]').textContent.trim(),title:document.querySelector('[data-signin-who]').title,gate:!!document.querySelector('.signin'),grid:getComputedStyle(document.querySelector('.shell')).gridTemplateColumns.split(' ').length})),{user:'Demo Sales',who:'DSDemo',title:'Demo Sales',gate:false,grid:2});

 /* Свой пароль меняет сам офис (владелец, 3 октября 2026); PIN станции — нет, его даёт офис. */
 eq('своё имя внизу меню → окно: Change password — неверный старый, короткий, разные не проходят; верный — новый пароль работает',await t.p.evaluate(async()=>{
  document.querySelector('[data-signin-who]').click();const open=!!document.querySelector('[data-signin-me]');
  const tryIt=async(a,b,c)=>{document.getElementById('meOld').value=a;document.getElementById('meNew').value=b;document.getElementById('meNew2').value=c;await signinMeSave();return signinMe?document.querySelector('[data-signin-me] .signin-err').textContent:'closed';};
  const out={open,pin:!!document.querySelector('[data-signin-me] input[inputmode=numeric]'),wrong:await tryIt('nope-nope','new-pass-99','new-pass-99'),short:await tryIt('glass-farm-1','short','short'),differ:await tryIt('glass-farm-1','new-pass-99','new-pass-98'),ok:await tryIt('glass-farm-1','new-pass-99','new-pass-99')};
  const u=signinUser();out.now=!!u&&userPasswordCheck(u,'new-pass-99')&&!userPasswordCheck(u,'glass-farm-1');out.back=(await usersChangeOwnPassword('new-pass-99','glass-farm-1')).ok&&!!signinUser();render();return out;
 }),{open:true,pin:false,wrong:'Wrong password',short:'At least 8 characters',differ:'Passwords differ',ok:'closed',now:true,back:true});

 eq('глазик: пароль скрыт по умолчанию, нажатие показывает и прячет, набранное остаётся',await t.p.evaluate(async()=>{
  signinMeOpen();const types=[...document.querySelectorAll('[data-signin-me] input')].map(i=>i.type);
  const i=document.getElementById('meNew');i.value='abc-12345';const b=i.nextElementSibling;b.click();const shown=[i.type,b.getAttribute('aria-label')];
  b.click();const hidden=[i.type,b.getAttribute('aria-label')];const kept=i.value;signinMeClose();
  return {types,shown,hidden,kept,again:document.getElementById('signinPass')===null};
 }),{types:['password','password','password'],shown:['text','Hide'],hidden:['password','Show'],kept:'abc-12345',again:true});

 /* Доступ — галочки разделов (владелец, 3 октября 2026: «видит / не видит»). */
 eq('Demo Sales видит только свои разделы: меню, переход и блоки Overview',await t.p.evaluate(async()=>{
  const nav=[...document.querySelectorAll('#side .nav-item:not(.nav-user):not(.nav-more)>span:last-child')].map(x=>x.textContent);
  navGo('finance');const go=tab;tab='users';render();const forced=tab;navGo('dashboard');
  /* Overview с 9 октября 2026 — блоки «что сейчас», каждый по галочке своего раздела. */
  const blocks=['orders','shop','ship','quality'].filter(k=>document.querySelector('[data-dash-'+k+']'));tab='sales';render();
  return {nav,go,forced,blocks};
 }),{nav:['Sales','Optimize','Production','Shipping','Customers','Overview'],go:'dashboard',forced:'sales',blocks:['orders','shop','ship','quality']});
 eq('браузер не показывает вопрос (отказ за миг) — экран говорит; настоящий ответ человека — молча',await t.p.evaluate(()=>{
  const was=document.getElementById('confirmBlocked');if(was)was.remove();
  const slow=confirmWatch(()=>{const t=performance.now();while(performance.now()-t<30);return false;});slow('q');const quiet=!document.getElementById('confirmBlocked');
  const r=confirmWatch(()=>false)('q'),el=document.getElementById('confirmBlocked'),text=el&&el.textContent;if(el)el.remove();return {r,quiet,shown:/Open Glass Farm in Chrome/.test(text||'')};
 }),{r:false,quiet:true,shown:true});
 eq('Export / Import JSON — только у администратора (Users): кнопок нет, вызов ничего не делает',await t.p.evaluate(async()=>{
  const shown=[...document.querySelectorAll('[data-admin]')].filter(b=>getComputedStyle(b).display!=='none').length;
  const keep=storageDownload;let saved=0;storageDownload=()=>{saved++;};await doExport();storageDownload=keep;
  const ask=window.confirm;let asked=0;window.confirm=()=>{asked++;return true;};const cleared=await storageClear();window.confirm=ask;
  return {shown,saved,cleared,asked};
 }),{shown:0,saved:0,cleared:false,asked:0});
 eq('добавили раздел Users — меню показывает его сразу',await t.p.evaluate(async()=>{
  const me=signinUser();me.access=USER_SECTIONS.filter(k=>k==='users'||me.access.includes(k));touch();navGo('users');
  return {tab,nav:!![...document.querySelectorAll('#side .nav-item>span')].find(x=>x.textContent==='Users')};
 }),{tab:'users',nav:true});

 eq('с разделом Users — Export / Import и Clear только в Users → Cloud, в нижней строке их нет',await t.p.evaluate(()=>{const foot=document.querySelectorAll('.app-foot button[data-admin]').length;tab='users';render();document.querySelector('[data-users-side="cloud"]').click();return {foot,here:[...document.querySelectorAll('[data-users-data] button')].map(b=>b.textContent)};}),{foot:0,here:['Export JSON','Import JSON','Clear database']});
 eq('Users: две вкладки — Office и Production; мастер цеха с обоими входами в обеих',await t.p.evaluate(async()=>{
  DB.user.push({name:'Shift Lead',access:['production'],pin:'1357'});normalizeUsers();
  const names=side=>{subtab=side;render();return [...document.querySelectorAll('[data-user-row] b')].map(b=>b.textContent);};
  const tabs=[...document.querySelectorAll('[data-users-side]')].map(b=>b.textContent.replace(/\s+/g,' ').trim());
  const out={office:names('office'),production:names('production'),tabs:(subtab='office',render(),[...document.querySelectorAll('[data-users-side]')].map(b=>b.textContent.replace(/\s+/g,' ').trim()))};
  return out;
 }),{office:['Demo Sales','Demo Accounting','Demo Owner','Shift Lead'],production:['Shop Worker','Shift Lead'],tabs:['Office 4','Production 2','Sign-in log 1','Cloud']});
 eq('Add user на вкладке — с её входом; Office без галочек и пароль короче 8 не сохраняются',await t.p.evaluate(async()=>{
  subtab='production';userEditOpen('new');const prod=[uDraft.onOffice,uDraft.onStation];uEdit=null;
  subtab='office';userEditOpen('new');const office=[uDraft.onOffice,uDraft.onStation];
  uDraft.name='Clerk';await saveUser();const none=document.getElementById('e_user').textContent;
  userSetSections(true);await saveUser();const nopw=document.getElementById('e_user').textContent;
  uDraft.newPassword='short';await saveUser();const short=document.getElementById('e_user').textContent;
  uDraft.newPassword='clerk-pass-1';await saveUser();const u=DB.user.find(x=>x.name==='Clerk');
  const ok=u.access.length===USER_SECTIONS.length&&userPasswordCheck(u,'clerk-pass-1')&&!JSON.stringify(u).includes('clerk-pass-1');
  DB.user=DB.user.filter(x=>x!==u);touch();render();return {prod,office,none,nopw,short,ok};
 }),{prod:[false,true],office:[true,false],none:'Office: tick at least one section',nopw:'Password: at least 8 characters',short:'Password: at least 8 characters',ok:true});
 eq('Users: пароль меняют здесь, пустое поле — прежний; снять офис — пароль уходит',await t.p.evaluate(async()=>{
  const i=DB.user.findIndex(u=>u.name==='Demo Accounting');
  userEditOpen(i);uDraft.newPassword='accounting-1';await saveUser();const set=userPasswordCheck(DB.user[i],'accounting-1');
  userEditOpen(i);await saveUser();userEditOpen(i);uDraft.newPassword='accounting-2';await saveUser();const reset=userPasswordCheck(DB.user[i],'accounting-2')&&!userPasswordCheck(DB.user[i],'accounting-1');
  userEditOpen(i);uDraft.onOffice=false;uDraft.onStation=true;uDraft.newPin='8642';await saveUser();
  const moved={access:DB.user[i].access,hash:!!DB.user[i].password,pin:userPinCheck(DB.user[i],'8642')};
  DB.user[i].access=['sales','finance','customers','dashboard'];delete DB.user[i].pin;touch();render();return {set,reset,moved};
 }),{set:true,reset:true,moved:{access:[],hash:false,pin:true}});
 eq('Users не запирается: последнему с разделом Users его не снять и не удалить',await t.p.evaluate(async()=>{
  const keep=JSON.stringify(DB.user);DB.user.forEach(u=>{if(u.name!=='Demo Sales')u.access=u.access.filter(k=>k!=='users');});
  const i=DB.user.findIndex(u=>u.name==='Demo Sales');userEditOpen(i);userToggleSection('users',false);await saveUser();const save=document.getElementById('e_user').textContent;
  uEdit=null;uDraft=null;const msgs=[],al=window.alert;window.alert=m=>msgs.push(m);await delUser(i,'office');window.alert=al;
  const still=DB.user[i].access.includes('users');
  DB.user=JSON.parse(keep);DB.user.forEach(u=>u.access=u.access.filter(k=>k!=='users'));normalizeUsers();
  const healed=DB.user.filter(u=>u.access.includes('users')).map(u=>u.name);
  DB.user=JSON.parse(keep);touch();render();return {save,del:msgs[0],still,healed};
 }),{save:'Someone must keep Users',del:'Someone must keep Users',still:true,healed:['Demo Sales']});
 eq('форма открыта, удалили строку выше — Save пишет в того, кого правили',await t.p.evaluate(async()=>{
  DB.user.unshift({name:'Temp Row',pin:'2580'});normalizeUsers();subtab='production';render();const ok=window.confirm;window.confirm=()=>true;
  const owner=DB.user.find(u=>u.name==='Demo Owner');userEditOpen(DB.user.indexOf(owner));uDraft.name='Demo Owner 2';
  await delUser(0,'production');window.confirm=ok;await saveUser();
  const names=DB.user.map(u=>u.name);owner.name='Demo Owner';subtab='office';touch();render();return names;
 }),['Demo Sales','Demo Accounting','Demo Owner 2','Shop Worker','Shift Lead']);
 eq('× на вкладке снимает только этот вход; другого нет — человек удаляется',await t.p.evaluate(async()=>{
  const ok=window.confirm;window.confirm=()=>true;
  const lead=()=>DB.user.find(u=>u.name==='Shift Lead');await delUser(DB.user.indexOf(lead()),'production');const a={pin:!!lead().pin,access:lead().access};
  await delUser(DB.user.indexOf(lead()),'office');const gone=!lead();window.confirm=ok;subtab='office';render();return {a,gone};
 }),{a:{pin:false,access:['production']},gone:true});
 eq('снятые галочки офиса убирают человека из «Who is working?»',await t.p.evaluate(async()=>{
  const u=DB.user.find(x=>x.name==='Demo Accounting');userPasswordSet(u,'acc-pass-12');const before=signinOfficeUsers().map(x=>x.name);
  const keep=u.access;u.access=[];const after=signinOfficeUsers().map(x=>x.name);u.access=keep;delete u.password;return {before,after};
 }),{before:['Demo Accounting','Demo Owner','Demo Sales'],after:['Demo Owner','Demo Sales']});

 eq('Users: колонка No. — на вкладке Production; номер новому — сам; чужой номер не сохраняется',await t.p.evaluate(async()=>{
  tab='users';subtab='production';userEditOpen('new');uDraft.name='New Cutter';uDraft.newPin='1111';await saveUser();
  const made=DB.user.find(u=>u.name==='New Cutter'),head=[...document.querySelectorAll('thead th')].map(th=>th.textContent)[1];
  userEditOpen('new');uDraft.name='Dup';uDraft.newPin='2222';uDraft.no=String(made.no);await saveUser();
  const err=document.getElementById('e_user').textContent;uEdit=null;uDraft=null;DB.user=DB.user.filter(u=>u!==made);touch();tab='sales';render();
  return {head,auto:made.no>0,err:err==='No. '+userNoText(made)+' belongs to New Cutter'};
 }),{head:'No.',auto:true,err:true});

 eq('создан → изменён → Verified → Batched B-… → Unbatched → Picked up; всё на вошедшего',await t.p.evaluate(async()=>{
  oqReset();DB.orderEvent=[];const id=oqOrder(oqCustomer());
  soDraft.lines[1].qty=3;soDraft.dueDate='2026-10-30';salesOrderSave();salesDraftDrop();
  salesSetRecordStatus(id,'verified');glassBatchAssign(glassBatchRows([salesRecord(id)]),{});
  const batch=salesRecord(id).batchNo;
  glassBatchRelease(glassBatchEntries(id).filter(x=>!x.item.releasedAt).map(x=>({batch:x.batch,item:x.item})),{confirmed:true});
  salesSetRecordStatus(id,'verified');glassBatchAssign(glassBatchRows([salesRecord(id)]),{});
  oqReady(id);oqFulfill(id,'pickup');
  const rows=orderLogFor(id);
  return {what:rows.map(r=>r.what+(r.what==='Batched'||r.what==='Unbatched'?(r.note===batch||r.note===salesRecord(id).batchNo?' B':' ?'):'')),edited:rows[1].note,who:[...new Set(rows.map(r=>r.by))]};
 }),{what:['Created','Edited','Verified','Batched B','Unbatched B','Verified','Batched B','Ready','Packing slip created','Packing slip shipped','Shipped','Packing slip picked up','Picked up'],edited:'due date, line 2',who:['Demo Sales']});

 eq('Hold заказа и строки, Cancel / Restore — отдельными строками',await t.p.evaluate(async()=>{
  oqReset();DB.orderEvent=[];const id=oqOrder(oqCustomer());salesDraftDrop();
  salesHoldApply([id],'Waiting for customer');salesReleaseHold([id]);
  /* Отменяет только Finance (владелец 13.11.2026). */
  const ac=window.accessCan;window.accessCan=()=>true;try{salesSetRecordStatus(id,'cancelled');}finally{window.accessCan=ac;}salesRestoreOrder(id);
  return orderLogFor(id).map(r=>r.what+(r.note?' · '+r.note:''));
 }),['Created','On Hold · Waiting for customer','Hold released','Cancelled','Restored · New']);

 eq('печать документа, чертежей и стикеров, письмо — в журнале',await t.p.evaluate(async()=>{
  oqReset();DB.orderEvent=[];const id=oqOrder(oqCustomer());salesDraftDrop();soDraft=null;soEdit=null;
  const keepPrint=window.print,keepOpen=window.open,keepDl=docDownload;window.print=()=>{};window.open=()=>({});docDownload=()=>{};
  salesOrderEdit(id);docOpen('workOrder');docPrint();docEmail();
  docState=null;soDraft=null;soEdit=null;
  stkOpenForOrder(id);stkDialogPrint();
  await new Promise(r=>setTimeout(r,50));
  window.print=keepPrint;window.open=keepOpen;docDownload=keepDl;
  return orderLogFor(id).map(r=>r.what+(r.note?' · '+r.note:''));
 }),['Created','Printed · Work order','Emailed · Work order','Printed · Stickers · 6']);

 /* Деньги вносит только человек с галочкой Finance (этап 5, 12.11.2026). */
 eq('оплата из Finance видна в журнале заказа и записана на вошедшего (с галочкой Finance)',await t.p.evaluate(async()=>{
  oqReset();DB.orderEvent=[];DB.receipt=[];DB.financeEvent=[];const id=oqOrder(oqCustomer());salesDraftDrop();
  const me=signinUser(),keep=me.access;me.access=keep.concat('finance');
  const o=salesRecord(id);try{finPersist(()=>finSaveReceiptRecord({customerId:o.customerId,date:'2026-10-02',method:'cash',amount:100,allocations:[{orderId:id,amount:100}]},null,'',false));}finally{me.access=keep;}
  const r=orderLogFor(id).find(x=>x.what==='Payment received');return r&&{by:r.by,amount:/\$100\.00/.test(r.note)};
 }),{by:'Demo Sales',amount:true});

 eq('правая кнопка → Activity log: окно с когда / кто / что; Esc закрывает',await t.p.evaluate(async()=>{
  oqReset();DB.orderEvent=[];const id=oqOrder(oqCustomer());salesDraftDrop();soDraft=null;soEdit=null;tab='sales';render();
  document.querySelector(`[data-order-row="${id}"]`).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:200,clientY:200}));
  const item=document.querySelector('.sl-ctx [data-menu="log"]');const label=item&&item.textContent;item.click();
  const dialog=document.querySelector('[data-order-log]'),head=[...dialog.querySelectorAll('th')].map(x=>x.textContent).filter(Boolean),rows=dialog.querySelectorAll('[data-order-log-row]').length;
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
  return {label,head,rows,closed:!document.querySelector('[data-order-log]')};
 }),{label:'Activity log',head:['When','Who','What'],rows:1,closed:true});

 eq('заказ до журнала — строка Created без имени; импорт базы не пишет событий',await t.p.evaluate(async()=>{
  oqReset();const id=oqOrder(oqCustomer());salesDraftDrop();DB.orderEvent=[];touch();
  const old=orderLogFor(id).map(r=>[r.what,r.by,r.note]);
  const n=DB.orderEvent.length;await storageImportState(JSON.parse(JSON.stringify(storageExportEnvelope())));
  return {old,added:DB.orderEvent.length-n};
 }),{old:[['Created','','before the log']],added:0});

 eq('на экране станции «кто» — рабочий и станция',await t.p.evaluate(async()=>{
  const u=DB.user.find(x=>x.name==='Demo Owner'),keep=[tab,stationCode];userPinSet(u,'9999');
  tab='station';stationCode='CUT';stationLogin(u.viewProfileId);const a=orderLogActor();tab=keep[0];stationCode=keep[1];localStorage.removeItem(STATION_SESSION_KEY);delete u.pin;touch();render();
  return a.by;
 }),'Demo Owner · CUT');

 await t.p.evaluate(()=>storageFlush());
 await t.p.reload();await t.p.evaluate(()=>window.storageReady);await started(t.p);
 eq('F5 не выходит',await t.p.evaluate(()=>signinUser()&&signinUser().name),'Demo Sales');
 const p2=await t.c.newPage();await p2.goto(t.p.url());await started(p2);
 eq('новая вкладка при открытой — уже со входом',await p2.evaluate(()=>signinUser()&&signinUser().name),'Demo Sales');
 await p2.evaluate(()=>signinOut());await t.p.waitForTimeout(150);
 eq('Sign out в одной вкладке — экран входа в обеих',await t.p.evaluate(()=>!!document.querySelector('.signin')),true);
 eq('человек без пароля в «Who is working?» не виден — придумать пароль при входе нельзя',await p2.evaluate(()=>({names:[...document.querySelectorAll('[data-signin-user] b')].map(b=>b.textContent),create:!!document.getElementById('signinPass2')})),{names:['Demo Owner','Demo Sales'],create:false});
 await p2.evaluate(async()=>{const u=DB.user.find(x=>x.name==='Demo Owner');signinChoose(u.viewProfileId);});
 await p2.fill('#signinPass','owner-pass-1');
 /* Вошёл другой человек (до этого — Demo Sales): вкладка открывается заново. */
 await Promise.all([p2.waitForEvent('load'),p2.click('[data-signin-form] button[type=submit]')]);await started(p2);
 eq('пароль из Users — вошёл',await p2.evaluate(()=>signinUser()&&signinUser().name),'Demo Owner');
 await t.p.close();await p2.close();
 const p3=await t.c.newPage();await p3.goto(t.p.url());await started(p3);
 eq('все вкладки закрыты — снова «Who is working?»',await p3.evaluate(()=>({user:signinUser(),gate:!!document.querySelector('.signin')})),{user:null,gate:true});
 await p3.click('[data-signin-side="production"]');
 eq('Production — только станции, имён нет',await p3.evaluate(()=>({names:document.querySelectorAll('[data-signin-user]').length,cut:!!document.querySelector('[data-signin-station="CUT"]'),side:localStorage.getItem('glass_farm_signin_side')})),{names:0,cut:true,side:'production'});
 await p3.click('[data-signin-station="CUT"]');await p3.waitForFunction(()=>tab==='station');
 eq('станция: имён нет — личный номер и PIN; без PIN и неверный — ошибка; номер из Users',await p3.evaluate(async()=>{
  const names=document.querySelectorAll('.st-name-btn,[data-signin-user]').length,press=k=>stationLoginKey(k),type=v=>String(v).split('').forEach(press);
  const u=DB.user.find(x=>x.name==='Shop Worker'),office=DB.user.find(x=>x.name==='Demo Owner');
  type(office.no);press('ok');type('1234');const nopin=document.querySelector('.st-pin-err').textContent;
  type(u.no);press('ok');type('1111');const wrong=document.querySelector('.st-pin-err').textContent;
  type(u.no);press('ok');type('5555');
  return {names,nopin,wrong,who:stationWho()&&stationWho().name,unique:new Set(DB.user.map(x=>x.no)).size===DB.user.length};
 }),{names:0,nopin:'No PIN yet — ask the office',wrong:'Wrong number or PIN',who:'Shop Worker',unique:true});
 await p3.click('.st-exit');await p3.waitForFunction(()=>tab!=='station');
 eq('кнопка ERP на станции без офисного входа — снова выбор, браузер помнит Production',await p3.evaluate(()=>({gate:!!document.querySelector('.signin'),side:(document.querySelector('.signin-side .on')||{}).textContent})),{gate:true,side:'Production'});
 await p3.goto(t.p.url().split('#')[0]+'#station=CUT');await p3.reload();await p3.evaluate(()=>window.storageReady);await started(p3);
 eq('экран станции офисного входа не просит',await p3.evaluate(()=>({tab,gate:!!document.querySelector('.signin')})),{tab:'station',gate:false});
 eq('без ошибок страницы',t.errs,[]);
 await t.c.close();
};
