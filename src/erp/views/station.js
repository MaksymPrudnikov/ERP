/* =====================================================================
   view/station  ·  station-1.0
   Экран станции цеха: вход рабочего, скан за сканом, карточка стекла,
   лист раскроя, журнал с Undo. Плюс экран офиса «где стёкла ждут».
   IN : #station=CUT в адресе · DB.stationScan (erp/shopfloor/scan)
   OUT: html
   Правило: скан не останавливает работу. Поле всегда в фокусе, карточка
   меняется без кнопок, ошибки — цветом и звуком, окон нет. Владелец,
   29 сентября 2026: «нужно, чтобы нон-стоп не прерывалось, только в редких
   случаях выскакивало окно».

   Экран открывается своей ссылкой (…/GLASS_ERP.html#station=CUT) и рисует
   только себя, без меню и шапки ERP: на станциях слабые ПК, может быть,
   планшеты. Кто работает — хранится в этом браузере (компьютер стоит у
   станции), а не в базе: это свойство рабочего места, а не данных.
   ===================================================================== */
let stationCode='';
let stationLast=null;      // последний скан: {check, rec, data, place, at}
let stationNote='';        // короткая строка под карточкой: «Sheet 3 done»
let stationSheetView=null; // какой лист показан: {batch, glass, no}
let stationMenu=null;      // меню стекла на листе: {piece, x, y}
let stationLoginNo='',stationLoginStep='no'; // вход: личный номер, затем PIN
let stationPin='',stationPinError='';
let stationTab='scan';      // scan | queue | board | dollies
/* Телефон (владелец 30.11.2026: «на телефоне только сканирование, всё остальное — в
   меню»): шапка — код, рабочий, связь и ☰; вкладки и кнопки — в меню снизу. */
let stationPhoneMenu=false;
function stationPhoneMenuToggle(){stationPhoneMenu=!stationPhoneMenu;render();}
/* Выбрали пункт меню — меню закрывается, пункт делает своё. Тап мимо — только закрыть. */
document.addEventListener('click',e=>{
 if(!stationPhoneMenu||!e.target||!e.target.closest)return;
 if(typeof mobilePhone==='function'&&!mobilePhone()){stationPhoneMenu=false;return;}
 const top=e.target.closest('.st-top');
 if(!top){e.preventDefault();e.stopPropagation();stationPhoneMenu=false;render();return;}
 if(e.target.closest('button,label,input')&&!e.target.closest('.st-menu-btn'))stationPhoneMenu=false;
},true);
let stationIncoming='';    // долли, которая привезла стекло на эту станцию: её стопка справа
let stationQuestions=[];   // пропущенная станция: вопрос ждёт ответа, работа не стоит
let stationParkPending=[]; // IGU: вынутые из машины стёкла ждут скана долли, на которую их положили
let stationDrawer=null;    // окно по нажатию рабочего: {kind:'recut',piece} | {kind:'sheet',batch,glass,no}
const STATION_SESSION_KEY='glass_erp_station_session_v1';
/* Стикер юнита печатается сам, когда на IGU отсканированы все лайты:
   владелец, 29.09.2026 — «как только он отсканировал лайты, у человека на
   силиконе напечатается стикер U». Принтер стоит у силикона и подключён к
   компьютеру IGU; Chrome запущен с --kiosk-printing — печать без окна, скан
   не останавливается. Включается на этом компьютере один раз. */
const STATION_AUTOPRINT_KEY='glass_erp_station_autoprint_v1';
/* Станок этого экрана (часть M, владелец 20.11.2026: «у каждого станка свой
   экран»): выбирают один раз на этом компьютере, помнится по станции. Нет
   выбора — скан идёт как прежде, без пометки; в шапке жёлтая подсказка. */
const STATION_MACHINE_KEY='glass_erp_station_machine_v1';
function stationMachines(){const s=stationRow();return s&&Array.isArray(s.machines)?s.machines:[];}
function stationMachineHere(){
 const list=stationMachines();if(!list.length)return '';
 let m={};try{m=JSON.parse(localStorage.getItem(STATION_MACHINE_KEY)||'{}')||{};}catch(e){}
 return list.includes(m[stationCode])?m[stationCode]:'';
}
function stationMachineSet(v){
 let m={};try{m=JSON.parse(localStorage.getItem(STATION_MACHINE_KEY)||'{}')||{};}catch(e){}
 if(v)m[stationCode]=v;else delete m[stationCode];
 try{localStorage.setItem(STATION_MACHINE_KEY,JSON.stringify(m));}catch(e){}
 stationNote=v?'This screen is '+stationCode+' · '+v:'No machine for this screen';render();
}
function stationMachineChip(){
 const list=stationMachines();if(!list.length)return '';
 const cur=stationMachineHere();
 return '<label class="st-chip st-machine'+(cur?'':' warn')+'" data-station-machine title="Which machine this screen stands at"><span class="st-chip-word">Machine</span><select aria-label="Machine" '+onAct('change',stationMachineSet,EL_VALUE)+'><option value="">'+(cur?'—':'Not set')+'</option>'+list.map(c=>'<option'+(c===cur?' selected':'')+'>'+esc(c)+'</option>').join('')+'</select></label>';
}
/* HELP (часть C, 20.11.2026): вызов в офис; открыт — «Help · 4 min» и Resolved.
   На Queue и Board в шапке ещё поле скана — места нет: кнопка HELP только на
   Scan, открытый вызов — короткой плашкой «Help 4′ ✓». */
function stationHelpChip(){
 const c=typeof stationCallOpen==='function'?stationCallOpen(stationCode):null,narrow=stationTab==='queue'||stationTab==='board';
 if(c)return narrow?'<div class="st-chip st-help on" data-station-help-open>Help '+stationCallMinutes(c)+'′<button type="button" data-station-resolved aria-label="Resolved" title="Resolved" '+onAct('click',stationResolvedSave)+'>✓</button></div>'
  :'<div class="st-chip st-help on" data-station-help-open>Help · '+stationCallMinutes(c)+' min<button type="button" data-station-resolved '+onAct('click',stationResolvedSave)+'>Resolved</button></div>';
 return narrow?'':'<button type="button" class="st-btn st-help" data-station-help '+onAct('click',stationHelpCreate)+' title="Call the office">HELP</button>';
}
/* Имена на …Create / …Save: кнопки база запирает на время записи (storageLockButtons). */
function stationHelpCreate(){const who=stationWho();if(!who)return;const out=stationHelpCommand(stationCode,who,stationMachineHere());stationNote=out.ok?'Help called — the office sees it':out.error;render();}
function stationResolvedSave(){const who=stationWho();if(!who)return;const out=stationResolveCommand(stationCode,who);stationNote=out.ok?'Help resolved':out.error;render();}
function stationMergeCodes(){return typeof salesRouteStationOf==='function'?[salesRouteStationOf('igu_assembly','IGU'),salesRouteStationOf('lamination','LAM')]:['IGU','LAM'];}
function stationAutoPrintOn(){try{return !!(JSON.parse(localStorage.getItem(STATION_AUTOPRINT_KEY)||'{}')||{})[stationCode];}catch(e){return false;}}
function stationAutoPrintToggle(){
 let m={};try{m=JSON.parse(localStorage.getItem(STATION_AUTOPRINT_KEY)||'{}')||{};}catch(e){}
 m[stationCode]=!m[stationCode];try{localStorage.setItem(STATION_AUTOPRINT_KEY,JSON.stringify(m));}catch(e){}
 stationNote=m[stationCode]?'Unit stickers print by themselves':'Unit stickers: press the button';render();
}
/* Скан закрыл юнит — стикер юнита к силикону. */
function stationUnitDone(recs){
 const done=(recs||[]).find(r=>r&&r.unit&&r.asm&&r.station===stationCode);if(!done)return null;
 if(stationLast)stationLast.unitDone=done.unit;
 if(stationAutoPrintOn()){if(stationLast)stationLast.printRequested=true;setTimeout(()=>stationPrintUnit(done.piece),60);}
 return done;
}
/* #station=CUT — экран станции; #station=CUT&batch=B-0001 — сразу этот батч. */
function stationHash(){const m=/^#station=([A-Za-z0-9_-]{1,40})(?:&batch=([A-Za-z0-9_-]{1,20}))?$/.exec(location.hash||'');return m?{code:m[1].toUpperCase(),batch:m[2]||''}:null;}
(function(){const h=stationHash();if(h){stationCode=h.code;tab='station';if(h.batch)stationSheetView={batch:h.batch,glass:'',no:0};}})();
window.addEventListener('hashchange',function(){
 const h=stationHash();
 /* Другая станция в той же вкладке — без строки и стопки прежней. */
 if(h){stationCode=h.code;tab='station';stationLast=null;stationNote='';stationIncoming='';stationHereOpen='';stationDrawer=null;stationSheetView=h.batch?{batch:h.batch,glass:'',no:0}:null;render();}
 else if(tab==='station'){tab='production';render();}
});
function stationOpen(code,batch){
 const url=location.href.split('#')[0]+'#station='+encodeURIComponent(code)+(batch?'&batch='+encodeURIComponent(batch):'');
 const w=window.open(url,'_blank');if(!w)location.hash='station='+code;
}
function stationExit(){stationCode='';tab='production';subtab='orders';history.replaceState(null,'',location.href.split('#')[0]);render();}
function stationRow(){return (DB.station||[]).find(s=>s.code===stationCode)||null;}
function stationName(code){const s=(DB.station||[]).find(x=>x.code===code);return s?sfName(s):code;}

/* --------------------------- Кто работает --------------------------- */
/* Вход — свой у каждой станции этого браузера: один человек может отвечать
   за две станции сразу (владелец, 3 октября 2026) — две вкладки, два входа,
   Switch выходит только с этой станции. Прежняя запись {station,userId}
   читается как вход одной станции. */
function stationSessions(){
 try{const m=JSON.parse(localStorage.getItem(STATION_SESSION_KEY)||'null');if(!m||typeof m!=='object'||Array.isArray(m))return {};return typeof m.station==='string'?{[m.station]:m}:m;}catch(e){return {};}
}
function stationSessionsSave(m){try{localStorage.setItem(STATION_SESSION_KEY,JSON.stringify(m));return true;}catch(e){return false;}}
function stationSession(){const s=stationSessions()[stationCode];return s&&typeof s==='object'?s:null;}
/* PIN сняли или сменили в Users — вход на станции кончается сразу, как и в
   офисе: сеанс помнит версию PIN (secretKey, erp/access), при которой открыт. */
function stationWho(){
 const s=stationSession();if(!s)return null;
 const u=(DB.user||[]).find(x=>x.viewProfileId===s.userId&&userHasPin(x)&&s.key===secretKey(x.pin));
 return u?{id:u.viewProfileId,name:u.name}:null;
}
/* На какую тару рабочий сейчас кладёт стекло — свойство рабочего места, как
   и вход: живёт в сессии этого браузера. */
/* Тару обнулили после того, как её здесь выбрали (другая вкладка, офис), —
   выбор устарел: следующее стекло ждёт тару, а не ложится на новую загрузку
   (план v1.16, P3-R4). */
function stationPutOn(){
 const s=stationSession(),c=s&&s.putOn&&typeof carrierFind==='function'?carrierFind(s.putOn):null;
 const stale=c&&c.emptiedAt&&!(s.putOnAt&&s.putOnAt>=c.emptiedAt);
 if(c&&c.active&&!stale&&(s.putOnMode==null||s.putOnMode===stationPutsOnHere())){if(s.putOnMode==null)stationSetPutOn(c.code);return c.code;}
 if(s&&s.putOn)stationSetPutOn('');return '';
}
function stationSetPutOn(code){const m=stationSessions(),s=m[stationCode];if(!s||typeof s!=='object')return;s.putOn=code||'';s.putOnMode=stationPutsOnHere();s.putOnAt=new Date().toISOString();stationSessionsSave(m);}
function stationClearPutOn(){stationSetPutOn('');stationNote='Not putting on a dolly';render();}
function stationLogin(id){
 const u=(DB.user||[]).find(x=>x.viewProfileId===id);if(!u)return false;
 const m=stationSessions();m[stationCode]={userId:id,key:secretKey(u.pin),at:new Date().toISOString()};if(!stationSessionsSave(m))return false;
 if(typeof authLog==='function')authLog('Sign in','Station '+stationCode,u);
 stationLoginNo='';stationLoginStep='no';stationPin='';stationPinError='';render();return true;
}
/* Вход на станции: личный номер + PIN, имён на экране нет — «один
   пользователь может работать на разных станциях» (владелец, 2 октября 2026).
   Номер — в Users. Ошибка не говорит, что неверно — номер или PIN. */
function stationLoginKey(k){
 /* Enter по привычке после PIN не стирает «Wrong number or PIN». */
 if(k!=='ok')stationPinError='';
 if(stationLoginStep==='no'){
  if(k==='back')stationLoginNo=stationLoginNo.slice(0,-1);
  else if(/^\d$/.test(k)&&stationLoginNo.length<4)stationLoginNo+=k;
  else if(k==='ok'&&stationLoginNo){stationLoginStep='pin';stationPin='';}
 }else{
  if(k==='back'){if(stationPin)stationPin=stationPin.slice(0,-1);else stationLoginStep='no';}
  else if(/^\d$/.test(k)&&stationPin.length<4)stationPin+=k;
  if(stationPin.length===4){
   const u=(DB.user||[]).find(x=>x.no===+stationLoginNo);
   if(userPinCheck(u,stationPin))return stationLogin(u.viewProfileId);
   stationPinError=u&&!userHasPin(u)?'No PIN yet — ask the office':u&&secretLocked(u.pin)?'This computer needs Production access':'Wrong number or PIN';
   stationLoginNo='';stationLoginStep='no';stationPin='';stationBeep('error');
  }
 }
 render();
}
function stationSwitch(){const who=stationWho(),m=stationSessions();delete m[stationCode];stationSessionsSave(m);if(who&&typeof authLog==='function')authLog('Sign out','Station '+stationCode,{viewProfileId:who.id,name:who.name});stationIncoming='';stationQuestions=[];stationParkPending=[];stationHereOpen='';stationLast=null;stationNote='';stationMenu=null;stationDrawer=null;stationTab='scan';render();}
function stationInitials(name){return String(name||'?').split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase();}

/* ------------------------------ Звук ------------------------------- */
/* Разный звук на разный исход: рабочий понимает, не глядя на экран. */
let stationAudio=null;
function stationAudioReady(){stationAudio=stationAudio||new (window.AudioContext||window.webkitAudioContext)();}
function stationBeep(kind){
 try{
  stationAudioReady();if(stationAudio.state==='suspended')stationAudio.resume();
  const tones={ok:[[880,.07]],info:[[880,.07]],twice:[[660,.06],[660,.06]],error:[[220,.35]],sheet:[[660,.08],[990,.14]],warn:[[523,.1],[392,.18]],urgent:[[880,.07],[1320,.12]]}[kind]||[[880,.07]];
  let t=stationAudio.currentTime+.01;
  tones.forEach(([f,d])=>{const o=stationAudio.createOscillator(),g=stationAudio.createGain();o.type=kind==='error'?'square':'sine';o.frequency.value=f;g.gain.value=.12;o.connect(g);g.connect(stationAudio.destination);o.start(t);o.stop(t+d);t+=d+.05;});
 }catch(e){}
}

/* ------------------------------- Скан ------------------------------- */
function stationSubmit(raw){return stationBulk(()=>stationSubmitNow(raw));}
function stationSubmitNow(raw){
 const who=stationWho();if(!who)return false;
 /* Вкладка Dollies: скан тары только выбирает её (view/station-dollies). */
 if(stationTab==='dollies'){const r=stationDollyScan(raw);if(r)return r;}
 /* Станция отгрузки грузит рейс по своим правилам (station-shipping). */
 if(stationIsShip())return stationShipSubmit(raw,who);
 const check=stationCheck(stationCode,raw);if(!check)return false;
 /* Окно тары с выбранными стёклами: скан тары — «перенести сюда». */
 if(check.kind==='carrier'&&stationDrawer&&stationDrawer.kind==='dolly'&&stationDrawer.a)return stationDollyMove(check.code)?'moved':'carrier';
 if(check.kind==='carrier'&&stationDrawer&&stationDrawer.kind==='skid'&&stationDrawer.sel.size)return stationSkidMove(check.code)?'moved':'carrier';
 /* Лист «From IGU» с выбранным: перенос не закончен — скан не проходит,
    экран говорит, где выбрано (владелец, 8.10.2026: «если что-то выделено,
    оно блокирует скан… надо сейчас исправить, просто указав, где проблема»).
    Иначе забытое выделение съедало скан скида «кладу на». */
 if(!stationDrawer&&stationIsReady()&&stationIguSel.size){const note=stationIguBlockNote();if(note){stationNote=note;stationBeep('error');render();return 'blocked';}}
 /* Скан не ждёт окна: следующий стикер закрывает открытое окно. */
 stationDrawer=null;stationTab='scan';
 if(check.kind==='carrier'&&stationWarnTare(check.code))return stationWarnMove(check.code);
 if(check.kind==='carrier'){stationEmptyAsk='';stationCarrierScan(check.code);render();return 'carrier';}
 if(!stationTakeOff(check))return 'saveError';
 /* Готовый юнит отсканирован ещё раз при выбранном скиде — переложили. Юнит
    на Hold тоже: отложить его на другой скид — это и есть SET ASIDE, иначе
    его скид не уедет (аудит проделанной работы). */
 if((check.kind==='already'||check.kind==='held'&&check.here)&&stationIsReady()){const moved=stationRestack(check,who);if(moved){render();return moved;}}
 if(check.kind==='skipped'&&!stationQuestions.some(q=>q.code===check.code))stationQuestions.push({code:check.code,at:new Date().toISOString()});
 const out=STATION_RECORDED.includes(check.kind)?stationMove(stationCode,check,who,{manual:/^(\d+|U-?\d{1,6})$/i.test(String(raw).trim()),on:stationPutOn()||stationStaysOn(check),machine:stationMachineHere()}):null;
 if(out&&!out.ok){stationSaveError(check.code,out.error);return 'saveError';}
 const rec=out?out.value.rec:null,mates=out?out.value.mates:[];
 stationLooseAdd([rec].concat(mates));
 stationShow(check,rec);if(mates.length&&stationLast)stationLast.mates=mates;
 stationUnitDone([rec].concat(mates));
 render();
 return check.kind;
}
function stationSaveError(code,error){
 const check=stationCheck(stationCode,code)||{code};check.kind='saveError';
 stationShow(check,null);stationNote=error;render();return false;
}
function stationShow(check,rec){
 stationMenu=null;stationNote='';
 const g=check.g||null;let data=null;
 if(g&&g.c&&!g.c.missing){try{data=stkGlassData('production',g.o,g.l,g.c,g.unit,{batch:g.entry?g.entry.batch.number:''});}catch(e){data=null;}}
 const place=g?stationPlace(g):null;
 stationLast={check,rec,data,place,at:rec?rec.at:new Date().toISOString()};
 const foreign=stationReadyForeign(g,rec);if(foreign)stationLast.foreign=foreign;
 const wrong=foreign?null:stationWrongWay(g,rec);if(wrong)stationLast.wrong=wrong;
 /* Лист: показываем лист отсканированного стекла; закрылся — следующий.
    Только на CUT: на ARRIS и дальше лист давно дорезан, и каждый скан
    писал бы «Sheet 3 done» со звуком листа. */
 const cutting=stationCode===stationCutCode();
 const kind=check.kind;let sound=kind==='ok'||kind==='hold'?(check.stock?'info':stationUrgency(g&&g.o)===2?'urgent':'ok'):kind==='already'?'twice':'error';
 if(kind==='hold'||kind==='held'||kind==='cancelled'&&!check.takes)sound='error';
 if(kind==='cancelled'&&check.takes)sound='twice';
 if(kind==='skipped')sound='twice';
 if(cutting&&g&&g.entry&&rec){
  const at=stationSheetFind(g.entry.batch.number,g.id);
  if(at){
   stationSheetView={batch:g.entry.batch.number,glass:at.group.glass,no:at.sheet.no};
   if(stationSheetDone(at.sheet)){
    const next=stationSheetNext(g.entry.batch.number,at.group,at.sheet);
    const nb=next?null:stationSheetAuto();
    stationNote='Sheet '+at.sheet.no+' done'+(next?' → sheet '+next.sheet.no+(next.group.glass!==at.group.glass?' · glass change → '+next.group.glass:''):' · batch '+g.entry.batch.number+' cut'+(nb?' → batch '+nb.batch:''));
    if(next)stationSheetView={batch:g.entry.batch.number,glass:next.group.glass,no:next.sheet.no};else if(nb)stationSheetView=nb;
    sound='sheet';
   }
  }
 }else if(cutting&&g&&g.entry&&!stationSheetView){const at=stationSheetFind(g.entry.batch.number,g.id);if(at)stationSheetView={batch:g.entry.batch.number,glass:at.group.glass,no:at.sheet.no};}
 if(foreign)sound='error';else if(wrong)sound='warn';
 stationBeep(sound);
}
function stationUndoClick(id){
 const who=stationWho();if(!who)return;
 const r=stationUndo(id,who);
 stationNote=r.error||'Scan undone';
 /* Карточка погрузки после Undo устарела в любом случае: скид снова не погружен. */
 if(!r.error&&stationLast&&(stationLast.rec&&stationLast.rec.id===id||/^ship/.test(stationLast.check.kind)))stationLast=null;
 stationBeep(r.error?'error':'twice');render();
}

/* ------------------------------- Лист -------------------------------- */
function stationSheetFind(batch,piece){
 const plan=typeof cutPlanFor==='function'?cutPlanFor(batch):null;
 if(!plan||!Array.isArray(plan.groups))return null;
 const f=cutFind(plan,piece);return f?{plan,group:f.group,sheet:f.sheet}:null;
}
function stationBrokenSet(){const s=new Set();(DB.stationScan||[]).forEach(x=>{if(x.broken&&!x.undoneAt)s.add(x.piece);});return s;}
function stationCutSet(){const s=new Set();(DB.glassBatch||[]).forEach(b=>b.items.forEach(i=>{if(!i.releasedAt&&i.cutStartedAt)s.add(i.piece);}));return s;}
function stationSheetDone(sheet,cut){cut=cut||stationCutSet();return (sheet.pieces||[]).length>0&&sheet.pieces.every(p=>cut.has(p.piece));}
/* Следующий по порядку раскроя лист, где есть что резать: сначала листы
   этого стекла после текущего, потом остальные стёкла батча, потом
   пропущенные раньше. */
function stationSheetNext(batch,group,sheet){
 const plan=cutPlanFor(batch);if(!plan)return null;const cut=stationCutSet(),all=[];
 plan.groups.forEach(g=>g.sheets.forEach(s=>all.push({group:g,sheet:s})));
 const at=all.findIndex(x=>x.group===group&&x.sheet===sheet),order=all.slice(at+1).concat(all.slice(0,Math.max(0,at)));
 return order.find(x=>!stationSheetDone(x.sheet,cut))||null;
}
function stationSheetPick(batch,glass,no){stationSheetView={batch,glass,no};stationMenu=null;stationDrawer=null;stationTab='scan';render();}
/* Какой лист на столе, пока ничего не сканировали. Владелец, 29.09.2026:
   «пробовал открыть батч — не получилось». Резчик открывает экран — на нём
   уже первый неразрезанный лист первого батча в очереди офиса (▲▼ в
   Batches); другой батч и другое стекло выбираются над листом. */
function stationSheetFirst(batch,glass){
 const plan=typeof cutPlanFor==='function'?cutPlanFor(batch):null;if(!plan||!Array.isArray(plan.groups))return null;
 const cut=stationCutSet(),all=[];plan.groups.forEach(g=>{if(!glass||g.glass===glass)g.sheets.forEach(s=>all.push({group:g,sheet:s}));});
 const x=all.find(a=>!stationSheetDone(a.sheet,cut))||all[0];return x?{batch,glass:x.group.glass,no:x.sheet.no,done:stationSheetDone(x.sheet,cut)}:null;
}
function stationSheetAuto(){
 const q=typeof glassBatchCutQueue==='function'?glassBatchCutQueue():[],stops=glassStopMap();
 /* Батч, который офис ещё не пересобрал после отмены / Hold, сам не открываем. */
 for(const b of q){if(glassBatchStale(b,stops))continue;const v=stationSheetFirst(b.number);if(v&&!v.done)return {batch:v.batch,glass:v.glass,no:v.no};}
 return q.length?{batch:q[0].number,glass:'',no:0}:null;
}
function stationBatchOpen(number,glass){
 if(!glassBatchFind(number))return false;
 const v=stationSheetFirst(number,glass);
 stationSheetView=v?{batch:v.batch,glass:v.glass,no:v.no}:{batch:number,glass:'',no:0};stationMenu=null;stationDrawer=null;stationTab='scan';render();return true;
}
/* Весь батч разом: владелец, 29.09.2026 — оператор «сам открывает и
   визуально оценивает, что ему предстоит резать». Все листы по стёклам,
   нажатие на лист — он на столе. */
function stationBatchView(number){if(!glassBatchFind(number))return false;stationMenu=null;stationDrawer={kind:'batch',batch:number};render();return true;}
function stationBatchHTML(){
 const b=glassBatchFind(stationDrawer.batch);if(!b)return '';
 const plan=cutPlanFor(b.number),cut=stationCutSet(),broken=stationBrokenSet(),pieces=plan?cutPieces(b,plan.settings||{}):[],live=b.items.filter(i=>!i.releasedAt),done=live.filter(i=>i.cutStartedAt).length,stale=glassBatchStale(b);
 const orders=[...new Set(live.map(i=>b.parts[i.part]&&b.parts[i.part].orderId))].map(salesRecord).filter(Boolean),urg=Math.max(0,...orders.map(stationUrgency)),due=orders.map(o=>o.dueDate).filter(Boolean).sort()[0]||'';
 const groups=(plan&&plan.groups||[]).map(g=>{
  const left=g.sheets.filter(s=>!stationSheetDone(s,cut)).length;
  return '<div class="st-bgroup"><div class="st-bgh"><b data-raw>'+esc(glassCodeLabel(g.glass))+'</b><span class="mut">'+g.sheets.length+' sheet'+(g.sheets.length===1?'':'s')+' · '+(left?left+' left':'all cut')+'</span></div><div class="st-bsheets">'+
   g.sheets.map(sh=>{const k=sh.pieces.filter(p=>cut.has(p.piece)).length,sz=sh.size||g.sheet||{},stock=/^S-/.test(String(sz.key||''));
    return '<button type="button" class="st-bsheet'+(stationSheetDone(sh,cut)?' done':'')+'" data-batch-sheet="'+esc(g.glass)+':'+sh.no+'" '+onAct('click',stationSheetPick,String(b.number??''),String(g.glass??''),sh.no)+'>'+stationSheetSVG(g,sh,pieces,cut,'',true,broken,stale&&stale.gone)+
     '<span class="st-bsheet-t"><b>Sheet '+sh.no+'</b><span>'+sh.pieces.length+' glass'+(k?' · '+k+' cut':'')+'</span>'+(stock?'<span class="pill warn">Offcut '+esc(sz.key)+'</span>':'<span class="mut">'+esc(frac16(sz.w)+' × '+frac16(sz.h))+'</span>')+'</span></button>';}).join('')+'</div></div>';
 }).join('');
 const miss=(plan&&Array.isArray(plan.missing)?plan.missing:[]).map(gl=>'<div class="st-bgroup"><div class="st-bgh"><b data-raw>'+esc(gl)+'</b><span class="pill warn">no cutting plan</span></div></div>').join('');
 return '<div class="st-dim" '+onAct('click',stationCloseDrawer)+'></div><div class="st-drawer st-drawer-wide" role="dialog" aria-label="Batch" data-station-batch-view="'+esc(b.number)+'">'+
  '<h2>Batch <b class="mono st-bnum">'+esc(b.number)+'</b>'+(urg===2?'<span class="pill bad">Critical</span>':urg===1?'<span class="pill warn">Rush</span>':'')+'</h2>'+
  '<div class="mut">'+done+' of '+live.length+' glass cut · '+orders.length+' order'+(orders.length===1?'':'s')+(due?' · due '+esc(salesListShortDay(due)):'')+'</div>'+stationStaleHTML(stale)+
  (plan?groups+miss:'<div class="st-noplan"><b>No cutting plan yet</b><div class="mut">Make it in Optimization → Batches</div></div>')+
  '<div class="st-drawer-foot"><span class="mut">Tap a sheet to put it on the table</span><button type="button" class="b" '+onAct('click',stationCloseDrawer)+'>Close</button><button type="button" class="b st-yes" data-batch-cut-open '+onAct('click',stationBatchOpen,String(b.number??''))+'>Cut this batch</button></div></div>';
}
/* Над листом: батч (очередь офиса) и стёкла батча — каждое своей кнопкой. */
function stationBatchBar(v,plan){
 const q=glassBatchCutQueue(),cur=glassBatchFind(v.batch),list=q.slice(),stops=glassStopMap();if(cur&&!list.includes(cur))list.unshift(cur);
 /* Порядок офиса — только совет: резчик берёт батч по стеклу, которое стоит
    у стола (владелец, 29.09.2026), бросает начатый и возвращается к нему. */
 /* Срочность видна в списке: перерезка Critical-заказа иначе стоит за 30
    листами другого батча, и резчик о ней не знает (проход 7.10.2026). */
 const opt=b=>{const live=b.items.filter(i=>!i.releasedAt),cut=live.filter(i=>i.cutStartedAt).length,glass=[...new Set(live.map(i=>{const pt=b.parts[i.part];return pt&&pt.snapshot?pt.snapshot.glass:'';}).filter(Boolean))];
  const urg=Math.max(0,...[...new Set(live.map(i=>b.parts[i.part]&&b.parts[i.part].orderId))].map(salesRecord).filter(Boolean).map(stationUrgency));
  return '<option value="'+esc(b.number)+'"'+(b===cur?' selected':'')+' data-urgency="'+urg+'">'+esc(b.number)+(urg===2?' · CRITICAL':urg===1?' · RUSH':'')+(glass.length?' · '+esc(glass.map(glassCodeLabel).join(', ')):'')+' · '+cut+' / '+live.length+' cut'+(cut&&cut<live.length?' · started':'')+(glassBatchStale(b,stops)?' · ⚠ changed — wait':'')+'</option>';};
 const cutSet=stationCutSet();
 const miss=plan&&Array.isArray(plan.missing)?plan.missing:[];
 const groups=plan&&plan.groups.length+miss.length>1?plan.groups.map(g=>{const left=g.sheets.filter(s=>!stationSheetDone(s,cutSet)).length;
  return '<button type="button" class="st-gbtn'+(g.glass===v.glass?' on':'')+(left?'':' done')+'" data-station-glass="'+esc(g.glass)+'" '+onAct('click',stationBatchOpen,String(v.batch??''),String(g.glass??''))+'><b data-raw>'+esc(glassCodeLabel(g.glass))+'</b><span>'+(left?left+' of '+g.sheets.length+' left':'✓')+'</span></button>';}).join('')+
  miss.map(gl=>'<span class="st-gbtn st-gmiss" data-station-glass-missing="'+esc(gl)+'"><b data-raw>'+esc(gl)+'</b><span>no cutting plan</span></span>').join(''):'';
 return '<div class="st-batchbar"><label>Batch <select data-station-batch '+onAct('change',stationBatchOpen,EL_VALUE)+'>'+list.map(opt).join('')+'</select></label><button type="button" class="st-gbtn st-gview" data-station-batch-view-open '+onAct('click',stationBatchView,String(v.batch??''))+'><b>All sheets</b><span>view the batch</span></button>'+groups+'</div>';
}
function stationSheetSVG(group,sheet,pieces,cut,nowId,still,broken,gone){
 /* CUT and Optimization share contours, rotation, holes, trim and offcuts.
    Station mode adds only scan state and click-to-open on each glass. */
 return cutSheetSVG(group,sheet,still?320:700,pieces,{station:true,stationMini:!!still,stationCut:cut,stationNow:nowId,stationBroken:broken,gone});
}
/* Офис ещё не пересобрал раскрой после отмены / Hold units (glassBatchStale):
   резчик этот батч не берёт (владелец, 6.10.2026). */
function stationStaleHTML(stale){return stale?'<div class="st-stale" data-station-stale><b>Don’t cut — batch changed</b><span>'+esc(stale.text)+' · wait for the office</span></div>':'';}
function stationSheetClick(ev){
 const g=ev.target.closest&&ev.target.closest('[data-station-piece]');
 if(!g){stationMenu=null;render();return;}
 const host=document.querySelector('.st-sheet-card'),box=host?host.getBoundingClientRect():{left:0,top:0};
 stationMenu={piece:g.getAttribute('data-station-piece'),x:ev.clientX-box.left,y:ev.clientY-box.top};render();
}
/* Стикер не читается — стекло отмечают на листе. Запись та же, с пометкой
   manual: потом видно, как часто стикеры не читаются. */
function stationMark(piece){
 const who=stationWho();if(!who)return;
 if(stationIsShip())return stationShipSubmit(piece,who,true);
 const check=stationCheck(stationCode,piece);if(!check)return;
 const out=STATION_RECORDED.includes(check.kind)?stationMove(stationCode,check,who,{manual:true,on:stationPutOn(),machine:stationMachineHere()}):null;
 if(out&&!out.ok){stationSaveError(check.code,out.error);return false;}
 const rec=out?out.value.rec:null,mates=out?out.value.mates:[];
 stationLooseAdd([rec].concat(mates));
 stationShow(check,rec);if(mates.length&&stationLast)stationLast.mates=mates;stationUnitDone([rec].concat(mates));render();

}
function stationPeek(piece){
 const check=stationCheck(stationCode,piece);if(!check)return;
 stationMenu=null;const g=check.g;let data=null;
 if(g&&g.c&&!g.c.missing){try{data=stkGlassData('production',g.o,g.l,g.c,g.unit,{batch:g.entry?g.entry.batch.number:''});}catch(e){}}
 stationLast={check:Object.assign({},check,{kind:'peek'}),rec:null,data,place:g?stationPlace(g):null,at:new Date().toISOString()};render();
}
function stationSheetEnsure(){
 if(stationSheetView&&!glassBatchFind(stationSheetView.batch))stationSheetView=null;
 if(stationSheetView&&!stationSheetView.glass){const f=stationSheetFirst(stationSheetView.batch);if(f)stationSheetView={batch:f.batch,glass:f.glass,no:f.no};}
 if(!stationSheetView)stationSheetView=stationSheetAuto();
}
function stationSheetCard(){
 stationSheetEnsure();
 const v=stationSheetView;
 if(!v)return '<div class="card st-sheet-card st-empty" data-station-nobatch><div><b>Nothing to cut</b><div class="mut">Batches come here in the office order (Optimization → Batches)</div></div></div>';
 const plan=cutPlanFor(v.batch),group=plan&&plan.groups.find(g=>g.glass===v.glass),sheet=group&&group.sheets.find(s=>s.no===v.no);
 if(!sheet)return '<div class="card st-sheet-card">'+stationBatchBar(v,plan)+'<div class="st-noplan" data-station-noplan><b>'+esc(v.batch)+' has no cutting plan</b><div class="mut">Make it in Optimization → Batches. Scanning stickers works without it.</div></div></div>';
 const cut=stationCutSet(),broken=stationBrokenSet(),pieces=cutPieces(glassBatchFind(v.batch),plan.settings||{}),nowId=stationLast&&stationLast.check&&stationLast.check.code,size=sheet.size||{},stale=glassBatchStale(glassBatchFind(v.batch));
 const n=sheet.pieces.filter(p=>cut.has(p.piece)).length;
 const tiles=group.sheets.map(s=>{const done=stationSheetDone(s,cut),k=s.pieces.filter(p=>cut.has(p.piece)).length;
  return '<button type="button" class="st-tile'+(done?' done':'')+(s===sheet?' now':'')+'" '+onAct('click',stationSheetPick,String(v.batch??''),String(group.glass??''),s.no)+'><b>'+s.no+'</b><span>'+(done?'✓':k?k+'/'+s.pieces.length:s.pieces.length)+'</span></button>';}).join('');
 const menu=stationMenu&&sheet.pieces.some(p=>p.piece===stationMenu.piece)?stationMenuHTML():'';
 const breaks=(DB.sheetBreak||[]).filter(x=>!x.undoneAt&&x.batch===v.batch&&x.glass===group.glass&&x.sheet===sheet.no).length;
 return '<div class="card st-sheet-card">'+stationBatchBar(v,plan)+stationStaleHTML(stale)+'<div class="st-sec"><h3>Sheet '+sheet.no+' of '+group.sheets.length+'</h3><span class="pill" data-raw>'+esc(glassCodeLabel(group.glass))+' · '+esc(frac16(size.w)+' × '+frac16(size.h))+'</span>'+(breaks?'<span class="pill bad" data-sheet-breaks>broke '+breaks+'×</span>':'')+'<span class="sp"></span><span class="pill '+(n===sheet.pieces.length?'ok':'')+'">'+n+' / '+sheet.pieces.length+' cut</span><button type="button" class="b sm st-sheetbrk st-sheetprint" data-station-print '+onAct('click',stationOpenPrint)+'>'+ico('printer')+'Print</button><button type="button" class="b sm st-sheetbrk" '+onAct('click',stationOpenSheetBreak)+'>Sheet broke</button></div>'+
  stationSheetSVG(group,sheet,pieces,cut,nowId,false,broken,stale&&stale.gone)+'<div class="st-tiles">'+tiles+'</div>'+menu+'</div>';
}
function stationMenuHTML(){
 const m=stationMenu,cut=stationCutSet().has(m.piece),x=Math.max(8,m.x-90),y=m.y+12;
 return '<div class="st-menu" style="left:'+x+'px;top:'+y+'px"><div class="st-menu-h mono">'+esc(m.piece)+'</div>'+
  (cut?'':'<button type="button" '+onAct('click',stationMark,String(m.piece??''))+'>✓ Mark cut</button>')+
  (stationBrokenSet().has(m.piece)?'':'<button type="button" class="st-menu-red" '+onAct('click',stationOpenRecut,String(m.piece??''))+'>✕ Broken — recut</button>')+
  '<button type="button" '+onAct('click',stationPrintSticker,String(m.piece??''))+'>Reprint sticker</button>'+
  '<button type="button" '+onAct('click',stationPeek,String(m.piece??''))+'>Details</button></div>';
}

/* ------------------------------ Карточка ----------------------------- */
function stationRouteChips(route,place){
 if(!route||!route.length)return '';
 return '<div class="st-route">'+route.map((c,i)=>{const done=place&&i<=place.far,next=place&&i===place.far+1;
  return '<span class="st-rc'+(done?' done':next?' next':'')+'">'+(done?'✓ ':'')+esc(c)+'</span>';}).join('<span class="st-ra">›</span>')+'</div>';
}
function stationTime(iso){const d=new Date(iso);return Number.isNaN(d.getTime())?'':d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}
function stationCard(){
 const L=stationLast;
 if(!L)return '<div class="st-res st-idle"><div class="mut">Ready for the first scan</div></div>';
 if(/^carrier/.test(L.check.kind))return stationCarrierCard(L);
 if(/^ship/.test(L.check.kind))return stationShipCard(L);
 const c=L.check,d=L.data,g=c.g,o=g&&g.o,urg=stationUrgency(o),place=L.place;
 const verb=stationCode===stationCutCode()?'Cut':'Done';
 const who=c.here?stationTime(c.here.at)+' · '+(c.here.by||'—'):'';
 const waitName=place&&place.waiting?stationName(place.waiting):'';
 const K={
  ok:{cls:c.stock?'st-info':'st-ok',head:'✓ '+verb+(c.stock?' · no batch — stock cut':'')},
  hold:{cls:'st-red',head:'✓ '+verb+(c.unit?' · unit on hold':' · order on hold')},
  held:{cls:'st-red',head:c.unit?'✕ Unit on hold':'✕ Order on hold'},
  already:{cls:'st-amber',head:'Already '+(verb==='Cut'?'cut':'done')+' · '+who},
  passed:{cls:'st-red',head:'✕ Not for '+stationCode},
  skipped:{cls:'st-amber',head:(c.missed||[]).join(', ')+' not scanned'},
  skippedNo:{cls:'st-red',head:'✕ '+(c.missed||[]).join(', ')+' not done'},
  route:{cls:'st-red',head:'✕ '+stationCode+' is not in its route'},
  cancelled:{cls:c.takes?'st-amber':'st-red',head:c.takes?'Unit cancelled · customer takes':c.off?'✕ Unit cancelled · off '+c.off:c.unit?'✕ Unit cancelled':'✕ Order cancelled'},
  unit:{cls:'st-red',head:c.open?'✕ Unit not assembled':'✕ Unit number'},
  saveError:{cls:'st-red',head:'Not saved — scan again'},
  unknown:{cls:'st-red',head:'✕ Unknown code'},
  broken:{cls:'st-red',head:'✕ Broken · '+(place&&place.broken?'Recut '+esc(String(place.broken.recut).replace(/^R/,''))+' · '+esc(place.broken.reason||''):'')},
  recut:{cls:'st-red',head:'✕ '+(c.whole?'Unit broken':'Broken')+' · Recut '+esc(String(c.ref||'').replace(/^R/,''))+' created'},
  peek:{cls:'st-info',head:'Details'}
 }[c.kind]||{cls:'st-red',head:c.kind};
 if(c.kind==='ok'&&urg===2||L.foreign)K.cls='st-red';else if(L.wrong)K.cls='st-amber';
 /* Большой блок слева — главное действие рабочего. */
 let big;
 if(c.kind==='hold'||c.kind==='held')big='<div class="st-big st-red"><small>'+(c.unit?'HOLD':'ON HOLD')+'</small><b>SET ASIDE</b><span>'+esc(c.reason||'Order on hold')+'</span></div>';
 else if(c.kind==='skipped')big='<div class="st-big st-ask"><small>CHECK THE GLASS</small><b>'+esc(stationAskWord(c.missed))+'</b><span>'+esc((c.missed||[]).join(', ')+' not scanned')+'</span></div>';
 else if(['passed','skippedNo','route'].includes(c.kind))big='<div class="st-big st-red"><small>WAITING AT</small><b>'+esc(place&&place.waiting||'—')+'</b><span>'+(place&&place.waiting?'Take it to '+esc(place.waiting):'Shipped')+'</span></div>';
 else if(c.kind==='cancelled'&&c.takes)big='<div class="st-big st-ask"><small>CUSTOMER TAKES</small><b>SHIP IT</b><span>Cancelled · next packing slip</span></div>';
 else if(c.kind==='cancelled')big='<div class="st-big st-red"><small>'+(c.unit?'UNIT':'ORDER')+'</small><b>STOP</b><span>'+(c.off?'Off '+esc(c.off)+' — set aside':'Cancelled — set aside')+'</span></div>';
 else if(c.kind==='unit')big='<div class="st-big st-red"><small>UNIT</small><b>'+esc(c.code)+'</b><span>'+(c.open?'Not assembled at '+esc(c.open)+' yet':'Scan the glass sticker')+'</span></div>';
 else if(c.kind==='recut')big='<div class="st-big st-red"><small>'+(c.whole?'NEW UNIT':'NEW GLASS')+'</small><b class="st-big-code">'+esc((c.newIds||[]).join(', ')||'—')+'</b><span>'+(c.whole?'All its glass — next batch':'Waits for the next batch')+'</span></div>';
 else if(place&&place.assembling&&['ok','hold','already','peek'].includes(c.kind))big='<div class="st-big"><small>UNIT</small><b>IN</b><span>Waiting for its pair</span></div>';
 else if(c.kind==='broken')big='<div class="st-big st-red"><small>BROKEN</small><b>RECUT</b><span>Glass left the route</span></div>';
 else if(c.kind==='saveError')big='<div class="st-big st-red"><small>NOT SAVED</small><b>RETRY</b><span>Scan this sticker again</span></div>';
 else if(c.kind==='unknown')big='<div class="st-big st-red"><small>NOT FOUND</small><b class="st-big-code">'+esc(c.code)+'</b><span>Check the sticker</span></div>';
 else if(place&&place.shipped)big='<div class="st-big"><small>ROUTE</small><b>DONE</b><span>Shipped</span></div>';
 else big='<div class="st-big'+(urg===2&&c.kind==='ok'?' st-red':'')+'"><small>NEXT</small><b>'+esc(place&&place.waiting||'—')+'</b><span>'+(urg===2&&c.kind==='ok'?'Set aside or take it now':esc(waitName))+'</span></div>';
 const bar=o&&urg&&!['unknown','unit'].includes(c.kind)?'<div class="st-urg'+(urg===2?'':' st-rush')+'">'+(urg===2?'CRITICAL':'RUSH')+'<span>· order '+esc(o.businessNumber||'')+(d&&d.due?' · due '+esc(d.due):'')+'</span></div>':'';
 const size=d?(stationCode===stationCutCode()?d.cut||d.finished:d.finished):null;
 const lineTxt=d?'Line '+d.line+' · '+(d.recut?esc(d.recut):d.unit+' of '+d.of)+(d.lites>1?' · Lite '+esc(d.lite):''):'';
 const info=g?'<div class="st-gid mono">'+esc(c.code)+'</div><div class="st-kv">'+
  '<span class="k">Order</span><span><b>'+esc(o.businessNumber||'')+'</b> · <span data-raw>'+esc(salesCustomerDisplay(o.customerId))+'</span></span>'+
  (d?'<span class="k">Line</span><span>'+lineTxt+'</span>':'')+
  (d?'<span class="k">Glass</span><span><b data-raw>'+esc(d.glass.code||d.glass.name)+'</b>'+(d.glass.heat?' · '+esc(d.glass.heat):'')+'</span>':'')+
  (d&&d.cut&&d.finished&&(d.cut.w!==d.finished.w||d.cut.h!==d.finished.h)&&stationCode!==stationCutCode()?'<span class="k">Cut size</span><span>'+esc(frac16(d.cut.w)+' × '+frac16(d.cut.h))+'</span>':'')+
  (size?'<span class="k">'+(stationCode===stationCutCode()?'Cut size':'Finished size')+'</span><span><b>'+esc(frac16(size.w)+' × '+frac16(size.h))+'</b>'+(d.shape?' · Shape':'')+'</span>':'')+
  (d&&d.due?'<span class="k">Due</span><span>'+esc(d.due)+'</span>':'')+
  (L.rec&&L.rec.on?'<span class="k">On</span><span><b class="st-on">'+esc(L.rec.on)+'</b></span>':'')+stationReadyKv(g)+
  '</div>'+(c.kind==='skipped'?stationWorksHTML(c):'')+stationParkHTML(c)+stationUnitHTML(L)+stationRouteChips(place&&place.route,place)+
  (d&&d.route&&d.route.services&&d.route.services.length?'<div class="st-svc">'+d.route.services.filter(s=>s.station===stationCode&&(s.step==null||s.step===(L.rec&&Number.isInteger(L.rec.step)?L.rec.step:stationRouteStep(place.route,stationCode,place.far)))).map(s=>'<span>'+esc(s.text)+'</span>').join('')+'</div>':''):'<div class="st-gid mono">'+esc(c.code)+'</div>';
 /* Действия по нажатию рабочего: Undo своего скана, Recut разбитого,
    стикер (не читается или стекло режут из остатка). */
 const canRecut=g&&!['broken','recut','cancelled','unit','unknown'].includes(c.kind)&&typeof recutCanOpen==='function'&&recutCanOpen(g.o);
 const stickerFor=c.kind==='recut'?(c.newIds||[])[0]:g?c.code:'';
 /* Юнит собран — его стикер можно перепечатать на любой станции. */
 const unitNo=g&&c.kind!=='recut'?stationUnitNo(g):0,unitBtn=unitNo&&!(L.check&&stationUnitMerge(g.o,g.l)===stationCode)?'<button type="button" class="b" data-station-unit-reprint '+onAct('click',stationPrintUnit,String(c.code??''))+'>Unit sticker</button>':'';
 if(c.kind==='skipped')return '<div class="st-res st-amber" data-station-result="skipped"><div class="st-res-h">'+esc(K.head)+'<span>'+esc(stationTime(L.at))+'</span></div><div class="st-res-b">'+big+'<div class="st-info">'+info+'</div></div>'+
  '<div class="st-acts"><button type="button" class="b st-yes" data-station-yes '+onAct('click',stationAnswer,String(c.code??''),true)+'>✓ Yes, done</button><button type="button" class="b st-red-b" data-station-no '+onAct('click',stationAnswer,String(c.code??''),false)+'>✕ No — back to '+esc((c.missed||[])[0]||'')+'</button></div></div>';
 const thumb=g&&d?(stationDrawThumb(g,d)||(!d.shape&&c.kind!=='recut'?stationGlassPreview(g,size):'')):'',drawBtn=g&&(g.l.shapeRef||stationDrawRecut(g.o,g.l,g.unit))&&c.kind!=='recut'?'<button type="button" class="b" data-station-drawing '+onAct('click',stationDrawOpen,String(g.o.id??''),String(g.l.id??''),String((String(g.unit))??''))+'>Drawing</button>':'';
 const acts=(L.rec||canRecut||stickerFor||drawBtn)?'<div class="st-acts">'+(L.rec?'<button type="button" class="b" '+onAct('click',stationUndoClick,String(L.rec.id??''))+'>Undo</button>':'')+
  (L.rec&&L.rec.on?'<button type="button" class="b" data-station-off '+onAct('click',stationScanOffClick,String(L.rec.id??''))+'>Not on '+esc(L.rec.on)+'</button>':'')+
  (canRecut?'<button type="button" class="b st-red-b" data-station-recut '+onAct('click',stationOpenRecut,String(c.code??''))+'>Recut</button>':'')+
  (stickerFor?'<button type="button" class="b" data-station-sticker '+onAct('click',stationPrintSticker,String(stickerFor??''))+'>'+(c.kind==='recut'?'Print new sticker':'Sticker')+'</button>':'')+unitBtn+drawBtn+'</div>':'';
 return '<div class="st-res '+K.cls+'" data-station-result="'+esc(c.kind)+'">'+(bar||'<div class="st-res-h">'+esc(K.head)+'<span>'+esc(stationTime(L.at))+'</span></div>')+
  (bar&&c.kind!=='ok'?'<div class="st-res-h">'+esc(K.head)+'<span>'+esc(stationTime(L.at))+'</span></div>':'')+stationForeignBar(L)+stationWrongBar(L)+stationQueueBar(g)+stationAskBar(L)+
  '<div class="st-res-b">'+(thumb?'<div class="st-left">'+big+thumb+'</div>':big)+'<div class="st-info">'+info+'</div></div>'+acts+'</div>';
}

/* ------------------------------ Журнал ------------------------------ */
function stationJournal(){
 /* С конца журнала: восемь последних сканов станции и последний скан каждого
    из этих стёкол (у него Undo) — без перебора сканов всего года. */
 const all=DB.stationScan||[],rows=[];
 for(let i=all.length-1;i>=0&&rows.length<8;i--){const s=all[i];if(s.station===stationCode&&!s.undoneAt)rows.push(s);}
 if(!rows.length)return '';
 const index=stationPieceIndex(),batches=stationBatchIndex();
 const want=new Set(rows.map(s=>s.piece)),lastOf=new Map();
 for(let i=all.length-1;i>=0&&lastOf.size<want.size;i--){const s=all[i];if(!s.undoneAt&&want.has(s.piece)&&!lastOf.has(s.piece))lastOf.set(s.piece,s);}
 const body=rows.map(s=>{
  const g=stationGlass(s.piece,index,batches),snap=g&&g.entry&&g.entry.part?g.entry.part.snapshot:null,place=g?stationPlace(g):null;
  return '<tr'+(g&&stationUrgency(g.o)===2?' class="st-hot"':'')+'><td class="mut">'+esc(stationTime(s.at))+'</td><td class="mono"><b>'+esc(s.piece)+'</b>'+(s.manual?' <span class="st-man" title="Marked by hand">hand</span>':'')+(s.confirmedAt?' <span class="st-man" title="Not scanned here — confirmed at '+esc(s.confirmedAt)+'">at '+esc(s.confirmedAt)+'</span>':'')+'</td>'+
   '<td>'+esc(g?g.o.businessNumber||'':'')+'</td><td>'+esc(g&&snap?'Line '+snap.line:'')+'</td>'+
   '<td class="st-to">'+(s.broken?'<span class="st-brk">✕ Recut '+esc(String(s.recut).replace(/^R/,''))+'</span>':s.park?'<span class="st-parkj">Out · waits for a pair</span>':place&&place.waiting?'→ '+esc(place.waiting):place&&place.shipped?'✓':'')+'</td><td>'+(s.on?'<b class="st-on">'+esc(s.on)+'</b>':'<span class="mut">—</span>')+'</td><td class="mut" data-raw>'+esc(s.by)+'</td>'+
   '<td style="text-align:right">'+(!s.broken&&!s.park&&lastOf.get(s.piece)===s?'<button type="button" class="b sm" '+onAct('click',stationUndoClick,String(s.id??''))+'>Undo</button>':'')+'</td></tr>';
 }).join('');
 return '<div class="card st-journal"><div class="st-sec"><h3>Last scans</h3></div><table><thead><tr><th>Time</th><th>Glass</th><th>Order</th><th>Line</th><th>Next</th><th>On</th><th>By</th><th></th></tr></thead><tbody>'+body+'</tbody></table></div>';
}

/* ------------------------------ Экран -------------------------------- */
function stationBatchChip(){
 const b=stationCode===stationCutCode()&&stationSheetView?glassBatchFind(stationSheetView.batch):null;if(!b)return '';
 const live=b.items.filter(i=>!i.releasedAt),cut=live.filter(i=>i.cutStartedAt).length;
 return '<div class="st-chip" title="'+cut+' / '+live.length+' cut"><span class="st-chip-word">Batch </span><b class="mono">'+esc(b.number)+'</b><span class="st-chip-more"> · <b>'+cut+'</b> / '+live.length+' cut</span></div>';
}
function stationTop(who){
 const s=stationRow();
 const tabs=who?'<div class="st-tabs"><button type="button" class="'+(stationTab==='scan'?'on':'')+'" '+onAct('click',stationTabGo,'scan')+'>Scan</button><button type="button" class="'+(stationTab==='queue'?'on':'')+'" data-station-tab="queue" '+onAct('click',stationTabGo,'queue')+'>Queue</button><button type="button" class="'+(stationTab==='board'?'on':'')+'" data-station-tab="board" '+onAct('click',stationTabGo,'board')+'>Board</button><button type="button" class="'+(stationTab==='dollies'?'on':'')+'" data-station-tab="dollies" '+onAct('click',stationTabGo,'dollies')+'>Dollies</button></div>'+
  (stationTab==='queue'||stationTab==='board'?'<label class="st-topscan">'+ico('scan')+'<input id="stationScanField" data-station-scan autocomplete="off" spellcheck="false" placeholder="Scan barcode…" '+onAct('keydown',stationKey,EVENT,EL)+'></label>'+stationCamButton():''):'';
 return '<div class="st-top'+(stationPhoneMenu&&who?' st-menu-open':'')+'"><div class="st-code">'+esc(stationCode)+'</div><div class="st-name">'+(s?sfLabel(s):'Unknown station')+'</div>'+tabs+'<span class="sp"></span>'+
  (who&&stationMergeCodes().includes(stationCode)?'<button type="button" class="st-chip st-autoprint'+(stationAutoPrintOn()?' on':'')+'" data-station-autoprint '+onAct('click',stationAutoPrintToggle)+' title="Unit sticker when the last lite is scanned">Unit stickers <b>'+(stationAutoPrintOn()?'Auto':'By button')+'</b></button>':'')+
  (who&&stationQuestions.length?'<button type="button" class="st-chip st-ask-chip" data-station-questions '+onAct('click',stationShowQuestion)+'>'+stationQuestions.length+' to answer</button>':'')+
  (who&&stationLoose().length?'<button type="button" class="st-chip st-loose-chip" data-station-loose '+onAct('click',stationDollyOpen,'','out')+' title="Scanned without a '+stationTareWord()+'">No '+stationTareWord()+' · <b>'+stationLoose().length+'</b></button>':'')+
  (who&&stationPutOn()?'<div class="st-chip st-puton" data-station-puton title="Putting on"><span class="st-chip-more">Putting on </span><b>'+esc(stationPutOn())+'</b><button type="button" title="Stop putting on this dolly" '+onAct('click',stationClearPutOn)+'>✕</button></div>':'')+
  (who?stationTripChip():'')+
  (who?stationMachineChip():'')+
  (who?stationHelpChip(who):'')+
  (who?'<button type="button" class="st-btn" data-station-drawings '+onAct('click',stationDrawPick)+'>Drawings</button>':'')+
  (who?stationBatchChip()+'<div class="st-chip"><span class="st-av">'+esc(stationInitials(who.name))+'</span><b data-raw>'+esc(who.name)+'</b></div><button type="button" class="st-btn" '+onAct('click',stationSwitch)+'>Switch</button>':'')+
  stationSyncChip()+stationThemeButton()+'<button type="button" class="st-btn st-exit" '+onAct('click',stationExit)+' title="Back to ERP">ERP</button>'+
  (who?'<button type="button" class="st-btn st-menu-btn" aria-label="Menu" aria-expanded="'+stationPhoneMenu+'" '+onAct('click',stationPhoneMenuToggle)+'>'+(stationPhoneMenu?'✕':'☰')+'</button>':'')+'</div>';
}
/* Связь с сервером на станции (аудит 24.11.2026, К2): подвал ERP здесь
   скрыт, а рабочий должен видеть, что сканы уходят. Обновляет afterRender. */
function stationSyncChip(){
 const s=typeof cloudSync!=='undefined'?cloudSync:null;if(!s||!s.on)return '';
 const n=s.out.length+(s.loaded?0:s.parked||0);
 const text=s.newBase?'Server: new database':s.oldTab?'New version':!cloudConfig().session?'Sign in'+(n?' · '+n:''):s.offline?'Offline · '+n:s.down?s.down+(n?' · '+n:''):s.error?'Server error':n?n+' waiting':'Synced';
 const bad=s.newBase||s.oldTab||!cloudConfig().session||s.offline||!!s.down||!!s.error;
 return '<div class="st-chip st-sync'+(bad?' bad':n?' wait':'')+'" data-station-sync title="'+esc(cloudSyncText())+'">'+esc(text)+'</div>';
}
/* Тема на станции: бокового меню с логотипом GF здесь нет, а сменить тему
   нужно (владелец, 6 октября 2026: «тему сменить нельзя»). Тот же выбор
   браузера, что в офисе; на кнопке — тема, в которую переключит. */
function stationThemeButton(){
 const dark=document.documentElement.getAttribute('data-theme')==='dark';
 return '<button type="button" class="st-btn" data-station-theme '+onAct('click',stationThemeToggle)+' title="Light / dark">'+(dark?'Light':'Dark')+'</button>';
}
function stationLoginView(){
 const pin=stationLoginStep==='pin',hi=typeof signinGreeting==='function'?signinGreeting():'Hello';
 const shown=pin?'<div class="st-dots'+(stationPinError?' bad':'')+'">'+[0,1,2,3].map(i=>'<i class="'+(i<stationPin.length?'f':'')+'"></i>').join('')+'</div>'
  :'<div class="st-login-no'+(stationLoginNo?'':' blank')+'" data-station-login-no>'+(stationLoginNo?esc(stationLoginNo):'· ·')+'</div>';
 const keys=['1','2','3','4','5','6','7','8','9','back','0','ok'].map(k=>'<button type="button"'+(k==='ok'?' class="st-key-ok"'+(pin||!stationLoginNo?' disabled':''):'')+' data-station-key="'+k+'" '+onAct('click',stationLoginKey,String(k))+'>'+(k==='back'?'⌫':k==='ok'?'→':k)+'</button>').join('');
 return '<div class="st-login card"><div class="st-login-hi">'+esc(hi)+(typeof signinClock==='function'?' · <span data-signin-clock>'+esc(signinClock())+'</span>':'')+'</div><h2>'+(pin?'PIN':'Your number')+'</h2>'+shown+
  '<div class="st-pin-err" role="alert">'+esc(stationPinError)+'</div><div class="st-keys">'+keys+'</div></div>';
}
function viewStation(){
 const s=stationRow();
 /* Звук готовится сразу: первый скан не ждёт его (X-02, 0,3 с на слабом ПК). */
 if(!stationAudio)setTimeout(()=>{try{stationAudioReady();}catch(e){}},0);
 if(!s){
  return stationTop(null)+'<div class="st-body st-one"><div class="card"><h2>Choose a station</h2><div class="st-names">'+(DB.station||[]).map(x=>'<button type="button" class="st-name-btn" '+onAct('click',stationGoTo,String(x.code??''))+'><b>'+esc(x.code)+'</b> '+sfLabel(x)+'</button>').join('')+'</div></div></div>';
 }
 const who=stationWho();
 if(!who)return stationTop(null)+'<div class="st-body st-one">'+stationLoginView()+'</div>';
 setTimeout(stationFocus,0);
 if(stationCode===stationCutCode())stationSheetEnsure();
 const drawer=stationDrawer?(stationDrawer.kind==='recut'?stationRecutHTML():stationDrawer.kind==='batch'?stationBatchHTML():stationDrawer.kind==='draw'?stationDrawHTML():stationDrawer.kind==='print'?stationPrintHTML():stationDrawer.kind==='dolly'?stationDollyHTML():stationDrawer.kind==='skid'?stationSkidHTML():stationSheetBreakHTML()):'';
 if(stationTab==='queue')return stationTop(who)+(stationCode===stationCutCode()?stationQueueView():stationFlowView())+drawer;
 /* Board (view/station-board) считается только здесь, когда вкладка открыта. */
 if(stationTab==='board')return stationTop(who)+stationBoardView(who)+drawer;
 if(stationTab==='dollies')return stationTop(who)+stationDolliesView()+drawer;
 return stationTop(who)+'<div class="st-body"><div class="st-col">'+
  '<label class="st-scan"><span class="st-scan-ico">'+ico('scan')+'</span><span class="st-scan-lab"><b>SCAN BARCODE</b><input id="stationScanField" data-station-scan autocomplete="off" spellcheck="false" placeholder="Glass sticker or number" '+onAct('keydown',stationKey,EVENT,EL)+'></span><span class="st-ready"><i></i>Ready</span></label>'+stationCamButton()+
  stationCard()+(stationNote?'<div class="st-note">'+esc(stationNote)+'</div>':'')+(stationIsShip()?stationShipJournal():stationJournal())+
  '</div><div class="st-col">'+(stationCode===stationCutCode()?stationSheetCard()+stationLoadedCard():(stationIsShip()?stationTripsCard():'')+stationIguCard()+stationPairsCard()+stationHereCard()+stationLoadedCard())+'</div></div>'+drawer;
}
/* ------------------------ Ждёт здесь: по долли ------------------------ */
/* Владелец, 6 октября 2026: «что каким батчем на какой долли — непонятно,
   какой-то беспредел». Справа не простыня стёкол, а тара, что привезла
   стекло сюда: код, сколько, из каких батчей; нажатие — её стопка сверху
   вниз. Стекло без тары — своей строкой «No dolly». Номер в стопке —
   порядок укладки: 1 положили первым, оно внизу. Одинаковые стёкла подряд —
   одной строкой «#30–21». Номера стёкол человеку ничего не говорят
   (владелец, 29.09.2026) — их читает сканер. После IGU — юнитами. */
let stationHereOpen='';     // строка стекла, открытая нажатием: «стикер не читается»
const STATION_NO_DOLLY='-'; // stationIncoming для стекла без тары; '~' — всё свёрнуто
function stationHereItems(){
 const list=stationWaiting().get(stationCode)||[],asmOf=new Map();
 (DB.stationScan||[]).forEach(s=>{if(!s.undoneAt&&s.asm&&s.unit)asmOf.set(s.piece,s.asm);});
 return list.map(x=>{
  const g=x.g,asm=asmOf.get(x.id),route=stationRouteOf(g).codes,mu=stationUnitMerge(g.o,g.l),unit=!!asm&&!!mu&&route.indexOf(stationCode,x.place.far+1)>route.indexOf(mu);
  /* Стекло Recut со своим чертежом — отдельной строкой: другой размер. */
  return {id:x.id,g,unit,asm,on:x.last&&x.last.on||'',at:x.last?x.last.at:'',batch:g.entry?g.entry.batch.number:'',k:g.o.id+'|'+g.l.id+'|'+(unit?'unit|'+stationUnitTag(g.o,g.l,g.unit):(g.c?g.c.key+'|'+stationDrawingKey(g.o,g.l,g.unit):''))};
 });
}
/* Сколько: стёкол — или юнитов, когда всё собрано (после IGU). */
function stationHereCount(list){const u=list.length&&list.every(x=>x.unit)?new Set(list.map(x=>x.asm)).size:0;return u?stationPlural(u,'unit','units'):stationPlural(list.length,'glass','glass');}
function stationBatchMix(list){
 const m=new Map();list.forEach(x=>m.set(x.batch,(m.get(x.batch)||0)+1));
 return [...m].sort((a,b)=>(a[0]?0:1)-(b[0]?0:1)||a[0].localeCompare(b[0])).map(([b,n])=>'<span class="st-bm'+(b?'':' none')+'"><b>'+esc(b||'no batch')+'</b> '+n+'</span>').join('');
}
/* Откуда стекло здесь: тара (срочная первой, потом кто раньше), в конце —
   без тары. other — стекло на той же таре для других станций. */
function stationHereSources(){
 const by=new Map();stationHereItems().forEach(x=>{if(!by.has(x.on))by.set(x.on,[]);by.get(x.on).push(x);});
 const all=typeof carrierContents==='function'&&[...by.keys()].some(Boolean)?carrierContents():new Map();
 return [...by].map(([code,list])=>({code,list,urg:Math.max(0,...list.map(x=>stationUrgency(x.g.o))),since:list.map(x=>x.at).filter(Boolean).sort()[0]||'',
  other:code?(all.get(code)||[]).filter(x=>x.place.waiting!==stationCode).length:0}))
  .sort((a,b)=>(a.code?0:1)-(b.code?0:1)||b.urg-a.urg||String(a.since).localeCompare(String(b.since)));
}
/* Строки открытой тары: стопка сверху вниз, одинаковые подряд — одной
   строкой. Без тары — по позиции, срочное и батч первыми. */
function stationHereRows(s){
 const row=(key,list,pos)=>{const x=list[0];return {key,g:x.g,unit:x.unit,list,ids:list.map(y=>y.id),pos,li:(x.g.o.lines||[]).indexOf(x.g.l)+1,n:x.unit?new Set(list.map(y=>y.asm)).size:list.length};};
 if(s.code){
  const top=s.list.slice().sort((a,b)=>String(a.at).localeCompare(String(b.at))||a.id.localeCompare(b.id)).map((x,i)=>Object.assign({pos:i+1},x)).reverse(),runs=[];
  top.forEach(x=>{const r=runs[runs.length-1];if(r&&r[0].k===x.k)r.push(x);else runs.push([x]);});
  return runs.map(r=>row(s.code+'#'+r[r.length-1].pos,r,[r[0].pos,r[r.length-1].pos]));
 }
 const m=new Map();s.list.forEach(x=>{if(!m.has(x.k))m.set(x.k,[]);m.get(x.k).push(x);});
 return [...m].map(([k,list])=>row(STATION_NO_DOLLY+k,list,null)).sort((a,b)=>stationUrgency(b.g.o)-stationUrgency(a.g.o)||String(a.list[0].batch||'~').localeCompare(String(b.list[0].batch||'~'))||
  String(a.g.o.dueDate||'9').localeCompare(String(b.g.o.dueDate||'9'))||String(a.g.o.businessNumber).localeCompare(String(b.g.o.businessNumber))||a.li-b.li);
}
function stationHereRowFind(key){for(const s of stationHereSources()){const r=stationHereRows(s).find(x=>x.key===key);if(r)return r;}return null;}
/* Стекло строки, которое можно отметить здесь: ждёт и ещё не отсканировано;
   в стопке — верхнее. */
function stationHerePick(key){
 const r=stationHereRowFind(key);if(!r)return '';
 return r.ids.find(id=>{const c=stationCheck(stationCode,id);return c&&STATION_RECORDED.includes(c.kind);})||'';
}
/* Стикер не читается и номера не разобрать: стёкла одной позиции и одного
   лайта одинаковые — отмечается любое из ждущих здесь; после IGU — юнит. */
function stationHereMark(key){const id=stationHerePick(key);stationHereOpen='';if(!id){stationNote='Nothing to mark here';render();return false;}stationMark(id);return id;}
function stationHerePrint(key){
 const r=stationHereRowFind(key),id=stationHerePick(key);stationHereOpen='';if(!id){stationNote='Nothing to print';render();return false;}
 const out=r&&r.unit?stationPrintUnit(id):stationPrintSticker(id);render();return out;
}
/* Открыта тара, которую выбрали (нажатием или сканом «приехала»); одна
   тара — открыта сама. */
function stationHereOpenSrc(srcs){
 if(stationIncoming==='~')return null;
 return srcs.find(s=>(s.code||STATION_NO_DOLLY)===stationIncoming)||(srcs.length===1?srcs[0]:null);
}
function stationHereSrc(id){const open=stationHereOpenSrc(stationHereSources());stationIncoming=open&&(open.code||STATION_NO_DOLLY)===id?'~':id;stationHereOpen='';render();}
function stationHereSrcRow(s,open){
 const u=s.urg;
 return '<div class="st-dl st-src'+(open?' open':'')+(u===2?' hot':'')+'" '+(s.code?'data-station-incoming="'+esc(s.code)+'"':'data-station-nodolly')+' '+onAct('click',stationHereSrc,String((s.code||STATION_NO_DOLLY)??''))+'>'+
  '<span class="st-dchip'+(s.code?(/^S/.test(s.code)?' skid':''):' none')+'">'+esc(s.code||'No '+stationTareWord())+'</span>'+
  '<span class="st-src-t"><b>'+stationHereCount(s.list)+'</b>'+(u===2?'<span class="pill bad">Critical</span>':u===1?'<span class="pill warn">Rush</span>':'')+'<span class="st-bmix">'+stationBatchMix(s.list)+'</span>'+(s.other?'<span class="mut">+'+s.other+' for other stations</span>':'')+'</span>'+
  '<span class="mut st-src-r">'+(s.since?esc(stationTime(s.since))+' ':'')+(open?'▾':'▸')+'</span></div>';
}
const STATION_HERE_MAX=60;
function stationHereTable(s){
 const all=stationHereRows(s),rows=all.slice(0,STATION_HERE_MAX),stack=!!s.code;
 const body=rows.map(r=>{
  const o=r.g.o,l=r.g.l,urg=stationUrgency(o),open=stationHereOpen===r.key,comps=glassBatchComponents(o,l).filter(c=>!c.missing);
  const glass=r.unit?'Unit · '+comps.map(c=>glassCodeLabel(c.glass)).join(' / '):(r.g.c?(comps.length>1?'Lite '+r.g.c.lite+' · ':'')+glassCodeLabel(r.g.c.glass):'');
  const batches=[...new Set(r.list.map(x=>x.batch).filter(Boolean))].join(', '),cols=stack?7:6;
  return '<tr class="st-here-row'+(urg===2?' st-hot':'')+(open?' open':'')+'" data-station-here="'+esc(r.key)+'" '+onAct('click',stationHereToggle,String(r.key??''))+'>'+
   (stack?'<td class="mut st-pos">#'+(r.pos[0]===r.pos[1]?r.pos[0]:r.pos[0]+'–'+r.pos[1])+'</td>':'')+
   '<td><b>'+esc(o.businessNumber||'')+'</b>'+(urg?' <span class="pill '+(urg===2?'bad':'warn')+'">'+(urg===2?'Critical':'Rush')+'</span>':'')+'</td><td>Line '+r.li+' · <b>'+esc(frac16(stationGeo(r.g).width16/16)+' × '+frac16(stationGeo(r.g).height16/16))+'</b></td><td data-raw>'+esc(glass)+'</td>'+
   '<td class="mono st-bcell">'+esc(batches||'—')+'</td><td class="n"><b>'+r.n+'</b></td><td class="mut">'+esc(o.dueDate?salesListShortDay(o.dueDate):'')+'</td></tr>'+
   (open?'<tr class="st-here-acts"><td colspan="'+cols+'"><span class="mut">Sticker unreadable?</span><button type="button" class="b" data-station-here-mark '+onAct('click',stationHereMark,String(r.key??''))+'>✓ Mark 1 '+(r.unit?'unit':'glass')+' done</button><button type="button" class="b" data-station-here-print '+onAct('click',stationHerePrint,String(r.key??''))+'>Print a new '+(r.unit?'unit ':'')+'sticker</button>'+(l.shapeRef||stationDrawRecut(o,l,r.g.unit)?'<button type="button" class="b" data-station-here-drawing '+onAct('click',stationDrawOpen,String(o.id??''),String(l.id??''),String((String(r.g.unit))??''))+'>Drawing</button>':'')+'</td></tr>':'');
 }).join('');
 return '<table class="st-here-t" '+(stack?'data-station-stack="'+esc(s.code)+'"':'data-station-nodolly-list')+'><thead><tr>'+(stack?'<th>#</th>':'')+'<th>Order</th><th>Line</th><th>Glass</th><th>Batch</th><th class="n">Pcs</th><th>Due</th></tr></thead><tbody>'+body+'</tbody></table>'+
  (all.length>rows.length?'<div class="mut st-more">+'+(all.length-rows.length)+' more rows</div>':'');
}
function stationHereCard(){
 const srcs=stationHereSources(),open=stationHereOpenSrc(srcs),total=srcs.reduce((n,s)=>n+s.list.length,0);
 /* Отсканированная «приехала» тара опустела — сказать, а не молча пропасть. */
 const done=stationIncoming&&!['~',STATION_NO_DOLLY].includes(stationIncoming)&&!srcs.some(s=>s.code===stationIncoming)&&typeof carrierFind==='function'&&carrierFind(stationIncoming)?
  '<div class="st-dl st-src done" data-station-stack-done="'+esc(stationIncoming)+'"><span class="st-dchip">'+esc(stationIncoming)+'</span><span class="mut">Nothing left for '+esc(stationCode)+' on it</span><span class="pill ok">done</span></div>':'';
 return '<div class="card st-here"><div class="st-sec"><h3>Waiting here</h3><span class="pill info">'+total+' glass</span><span class="sp"></span><span class="mut">'+(srcs.length>1?'tap a '+stationTareWord():'tap a row — no sticker')+'</span></div>'+done+
  (srcs.length?srcs.map(s=>stationHereSrcRow(s,s===open)+(s===open?stationHereTable(s)+'<div class="st-fix"><button type="button" class="b sm" data-station-fix="'+esc(s.code||STATION_NO_DOLLY)+'" '+onAct('click',stationDollyOpen,String(s.code??''),'here')+'>'+(s.code?'Move glass to another '+stationTareWord():'Put on a '+stationTareWord())+'</button></div>':'')).join(''):'<div class="empty">Nothing waiting</div>')+'</div>';
}
function stationTabGo(k){stationTab=k;stationMenu=null;render();}
function stationThemeToggle(){toggleTheme();render();}
function stationGoTo(code){location.hash='station='+code;}
function stationHereToggle(key){stationHereOpen=stationHereOpen===key?'':key;render();}
function stationKey(ev,el){
 if(ev.key!=='Enter'&&!(ev.key==='Tab'&&el.value.trim()))return;
 ev.preventDefault();const v=el.value;el.value='';if(v.trim())(typeof storageWhenWriter==='function'?storageWhenWriter:f=>f())(()=>stationSubmit(v));
}
/* Камера телефона (erp/production/scan-camera): читает подряд, каждый код — как
   ввод сканера; в окне камеры — куда стекло дальше. */
function stationCamButton(){return typeof scanCamCan==='function'&&scanCamCan()?'<button type="button" class="st-cam" data-station-cam aria-label="Scan with camera" '+onAct('click',stationCamOpen)+'>'+ico('camera')+'<span>Scan with camera</span></button>':'';}
function stationCamOpen(){
 scanCamOpen(code=>{
  (typeof storageWhenWriter==='function'?storageWhenWriter:f=>f())(()=>stationSubmit(code));
  /* Итог скана — в то же окно камеры: закрыли и открыли новое — старый итог туда не пишется. */
  const cam=scanCam;
  setTimeout(()=>{if(scanCam!==cam)return;const big=document.querySelector('.st-big'),b=big&&big.querySelector('b');scanCamNote(code+(b?' → '+b.textContent:''),!!big&&big.classList.contains('st-red'));},250);
 },{keep:true,title:stationCode+' · point at the sticker',alive:()=>tab==='station'&&!!stationWho(),onType:()=>{const el=document.querySelector('[data-station-scan]');if(el)el.focus();}});
}
function stationFocus(){
 /* Открыта камера — поле не трогаем: на телефоне фокус поднимал клавиатуру поверх видео. */
 if(tab!=='station'||stationMenu||typeof scanCam!=='undefined'&&scanCam)return;
 const act=document.activeElement;if(act&&(act.tagName==='SELECT'||act.hasAttribute&&act.hasAttribute('data-station-keep')))return;
 const el=document.querySelector('[data-station-scan]');
 if(el&&document.activeElement!==el)el.focus();
}
/* Сканер печатает, даже если фокус ушёл: нажатие вне полей ввода
   отправляется в поле скана. У поля есть id: вкладка, забирающая запись,
   перерисовывает экран посреди скана и сохраняет набранное только в полях с
   id — без него первый скан после смены вкладки уходил обрывком «unknown»
   (аудит U01, 20.10.2026). Enter ждёт права записи, как в поле. */
document.addEventListener('keydown',function(e){
 if(tab!=='station')return;
 const t=e.target;if(t&&/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))return;
 if(!stationWho()&&stationRow()&&(/^\d$/.test(e.key)||e.key==='Backspace'||e.key==='Enter')){stationLoginKey(e.key==='Backspace'?'back':e.key==='Enter'?'ok':e.key);e.preventDefault();return;}
 const el=document.querySelector('[data-station-scan]');if(!el||document.activeElement===el)return;
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.key.length===1){stationMenu=null;el.focus();el.value+=e.key;e.preventDefault();}
 else if(e.key==='Enter'&&el.value.trim()){e.preventDefault();const v=el.value;el.value='';(typeof storageWhenWriter==='function'?storageWhenWriter:f=>f())(()=>stationSubmit(v));}
});
document.addEventListener('focusout',function(){if(tab==='station')setTimeout(stationFocus,150);});

/* ------------------------- Recut со станции ------------------------- */
/* Окно открывает сам рабочий: разбилось стекло. Причины — справочник NCR:
   свои для станции и общие. Одно нажатие — Recut в заказе, новое стекло в
   очереди Optimization, разбитое выходит из маршрута (erp/shopfloor/scan). */
function stationOpenRecut(piece){stationMenu=null;stationDrawer={kind:'recut',piece};render();}
function stationCloseDrawer(){stationDrawer=null;render();}
function stationRecutCreate(reasonId){
 const who=stationWho(),d=stationDrawer;if(!who||!d||d.kind!=='recut')return false;
 const check=stationCheck(stationCode,d.piece);
 const r=stationBreak(stationCode,check,who,reasonId,{asm:d.asm});
 if(r.error){d.error=r.error;stationBeep('error');render();return false;}
 stationDrawer=null;stationMenu=null;
 let data=null;try{data=stkGlassData('production',check.g.o,check.g.l,check.g.c,check.g.unit,{batch:check.g.entry?check.g.entry.batch.number:''});}catch(e){}
 const parked=(r.parked||[]).map(p=>p.piece);stationParkPending=(r.parked||[]).map(p=>p.id);
 stationLast={check:Object.assign({},check,{kind:'recut',ref:r.ref,newIds:r.whole?r.allNew:r.newIds,whole:r.whole,parked}),rec:null,data,place:stationPlace(check.g),at:new Date().toISOString()};
 stationNote='';stationBeep('error');render();return r;
}
function stationRecutHTML(){
 const d=stationDrawer,check=stationCheck(stationCode,d.piece),g=check&&check.g;
 const all=typeof ncrReasonsFor==='function'?ncrReasonsFor(stationCode,{activeOnly:true}):[];
 const own=all.filter(r=>r.where===stationCode),common=all.filter(r=>r.where!==stationCode);
 const btn=r=>'<button type="button" class="st-reason" data-recut-reason="'+esc(r.id)+'" '+onAct('click',stationRecutCreate,String(r.id??''))+'>'+raw(r.name)+'</button>';
 const line=g?(g.o.lines||[]).indexOf(g.l)+1:0;
 return '<div class="st-dim" '+onAct('click',stationCloseDrawer)+'></div><div class="st-drawer" role="dialog" aria-label="Recut">'+
  '<h2><span class="st-flag">RECUT</span><span class="mono">'+esc(d.piece)+'</span></h2>'+
  (g?'<div class="st-dinfo"><span class="k">Order</span><span><b>'+esc(g.o.businessNumber||'')+'</b> · <span data-raw>'+esc(salesCustomerDisplay(g.o.customerId))+'</span></span><span class="k">Line</span><span>Line '+line+' · <b>'+esc(frac16(stationGeo(g).width16/16)+' × '+frac16(stationGeo(g).height16/16))+'</b></span><span class="k">Glass</span><span><b data-raw>'+esc(g.c?glassCodeLabel(g.c.glass):'')+'</b></span></div>':'')+
  stationRecutPlanHTML(g)+
  (own.length?'<div class="st-rgroup">'+esc(stationCode)+'</div><div class="st-reasons">'+own.map(btn).join('')+'</div>':'')+
  '<div class="st-rgroup">Any station</div><div class="st-reasons">'+common.map(btn).join('')+'</div>'+
  (d.error?'<div class="st-pin-err">'+esc(d.error)+'</div>':'')+
  '<div class="st-drawer-foot"><span class="mut">New glass → next batch</span><button type="button" class="b" '+onAct('click',stationCloseDrawer)+'>Cancel</button></div></div>';
}
/* Что сделает Recut: после IGU — весь юнит; на IGU — остальные лайты сборки
   выйдут из машины и подождут новое стекло. */
function stationRecutPlanHTML(g){
 if(!g||!g.c||g.c.missing)return '';
 const plan=stationBreakPlan(g,stationCode,stationDrawer&&stationDrawer.asm),lite=id=>{const x=stationGlass(id);return x&&x.c?'Lite '+esc(x.c.lite)+' · <b data-raw>'+esc(glassCodeLabel(x.c.glass))+'</b>':esc(id);};
 if(plan.whole)return '<div class="st-rnote" data-recut-whole>Whole unit <b class="mono">'+esc(typeof unitIdAt==='function'?unitIdAt(g.o.id,g.l.id,plan.asm.unit):'')+'</b> — all '+plan.pieces.length+' glass are made again</div>';
 if(plan.out.length)return '<div class="st-rnote" data-recut-out>'+plan.out.map(lite).join(', ')+' comes out of the machine and waits for the new glass on a dolly</div>';
 return '';
}
/* Стикер одного стекла — тем же шаблоном Production, что из батча. */
function stationPrintSticker(id){
 stationMenu=null;
 const g=stationGlass(id);if(!g||!g.c||typeof stkPrint!=='function'){stationNote='No sticker for '+id;render();return false;}
 return stkPrint(stkPages([{type:'production',o:g.o,l:g.l,c:g.c,unit:g.unit}],stkPrefSize()));
}

/* ---------------------------- Sheet broke ---------------------------- */
function stationOpenSheetBreak(){const v=stationSheetView;if(!v)return;stationMenu=null;stationDrawer={kind:'sheet',batch:v.batch,glass:v.glass,no:v.no};render();}
function stationSheetBreakSave(){
 const d=stationDrawer,who=stationWho();if(!d||d.kind!=='sheet'||!who)return false;
 const r=stationSheetBreak(d.batch,d.glass,d.no,who);
 stationDrawer=null;stationNote=r.error||'Sheet '+d.no+' broke — cut it again on a new sheet';stationBeep(r.error?'error':'twice');render();return !r.error;
}
function stationSheetBreakHTML(){
 const d=stationDrawer;
 return '<div class="st-dim" '+onAct('click',stationCloseDrawer)+'></div><div class="st-drawer st-drawer-sm" role="dialog" aria-label="Sheet broke">'+
  '<h2>Sheet '+d.no+' broke</h2><p class="st-dtext">Cut the same layout again on a new sheet. Stickers stay the same.</p>'+
  '<div class="st-drawer-foot"><button type="button" class="b st-red-b" data-sheet-break-save '+onAct('click',stationSheetBreakSave)+'>Record broken sheet</button><button type="button" class="b" '+onAct('click',stationCloseDrawer)+'>Cancel</button></div></div>';
}

/* ------------------------------- Queue ------------------------------- */
/* Что резать дальше и какие листы нести к столу. Порядок батчей — офис
   (Optimization → Batches ▲▼); лист закрыт — когда всё его стекло
   порезано. */
function stationQueueData(){
 const cut=stationCutSet(),bring=new Map(),cards=[],stops=glassStopMap();
 glassBatchCutQueue().forEach(b=>{
  const plan=typeof cutPlanFor==='function'?cutPlanFor(b.number):null,live=b.items.filter(i=>!i.releasedAt);
  const orders=[...new Set(live.map(i=>b.parts[i.part].orderId))].map(salesRecord).filter(Boolean);
  const groups=[];
  (plan&&plan.groups||[]).forEach(g=>{
   const bySize=new Map();
   g.sheets.forEach(sh=>{
    const size=sh.size||g.sheet||{},stock=/^S-/.test(String(size.key||'')),label=stock?String(size.key):frac16(size.w)+' × '+frac16(size.h);
    const r=bySize.get(label)||{glass:g.glass,label,stock,total:0,done:0,pcs:0,pcut:0};r.total++;if(stationSheetDone(sh,cut))r.done++;r.pcs+=sh.pieces.length;r.pcut+=sh.pieces.filter(p=>cut.has(p.piece)).length;bySize.set(label,r);
   });
   bySize.forEach(r=>{groups.push(r);if(r.total>r.done){const k=r.glass+'|'+r.label,x=bring.get(k)||{glass:r.glass,label:r.label,stock:r.stock,n:0,batches:[]};x.n+=r.total-r.done;if(!x.batches.includes(b.number))x.batches.push(b.number);bring.set(k,x);}});
  });
  cards.push({b,live:live.length,left:live.filter(i=>!i.cutStartedAt).length,orders:orders.length,due:orders.map(o=>o.dueDate).filter(Boolean).sort()[0]||'',
   urg:Math.max(0,...orders.map(stationUrgency)),groups,plan:!!plan,stale:glassBatchStale(b,stops)});
 });
 const recuts=[];
 (DB.recut||[]).forEach(r=>{
  const o=salesRecord(r.orderId);if(!o||['cancelled','closed'].includes(o.status))return;
  const active=glassBatchActive(r.orderId),l=(o.lines||[]).find(x=>x.id===r.lineId);
  const n=recutSlots(r).filter(x=>!active.has(x.key+'|'+x.unit)).length;
  if(n)recuts.push({o,r,l,n});
 });
 return {cards,bring:[...bring.values()],recuts};
}
function stationQueueView(){
 const q=stationQueueData();
 /* Полосы «Suggested order» больше нет (владелец, 2 октября 2026): цветные
    плашки обрезали подписи и повторяли список ниже. Порядок офиса — это
    нумерация карточек; над ними одна строка: сколько батчей и листов. */
 const n=q.cards.length,left=q.cards.reduce((t,c)=>t+c.groups.reduce((m,g)=>m+Math.max(0,g.total-g.done),0),0);
 const head=n?'<div class="st-qhead" data-queue-head><h3>Batches</h3><span class="mut">office order — cut any one · '+n+' batch'+(n===1?'':'es')+(left?' · '+left+' sheet'+(left===1?'':'s')+' left':'')+'</span></div>':'<div class="card"><div class="empty">Nothing to cut</div></div>';
 const onTable=stationSheetView&&stationSheetView.batch;
 const cards=q.cards.map((c,i)=>'<div class="st-qcard'+(c.b.number===onTable?' now':'')+'" data-queue-batch="'+esc(c.b.number)+'"><div class="st-qh"><span class="st-qn">'+(i+1)+'</span><b class="mono">'+esc(c.b.number)+'</b>'+(c.b.number===onTable?'<span class="pill ok">On the table</span>':'')+
  (c.stale?'<span class="pill bad" data-queue-stale title="'+esc(c.stale.text)+'">Changed — wait</span>':'')+(c.urg===2?'<span class="pill bad">Critical</span>':c.urg===1?'<span class="pill warn">Rush</span>':'')+'<span class="mut">'+c.left+' of '+c.live+' to cut · '+c.orders+' order'+(c.orders===1?'':'s')+'</span><span class="sp"></span>'+(c.due?'<span class="pill">Due '+esc(salesListShortDay(c.due))+'</span>':'')+'<button type="button" class="b sm" data-queue-view="'+esc(c.b.number)+'" '+onAct('click',stationBatchView,String(c.b.number??''))+'>View</button><button type="button" class="b sm" data-queue-open="'+esc(c.b.number)+'" '+onAct('click',stationBatchOpen,String(c.b.number??''))+'>Cut this batch</button></div>'+
  (c.plan?c.groups.map(g=>'<div class="st-qg"><b data-raw>'+esc(glassCodeLabel(g.glass))+'</b><span>'+(g.stock?'<span class="pill warn">Stock offcut '+esc(g.label)+'</span>':esc(g.label))+'</span><span class="st-qbar"><i style="width:'+Math.round((g.pcs?g.pcut/g.pcs:g.done/g.total)*100)+'%"></i></span><span class="n"><b>'+(g.total-g.done)+'</b> of '+g.total+' sheet'+(g.total===1?'':'s')+' left</span></div>').join(''):'<div class="mut st-qnoplan">No cutting plan yet — the office builds it in Optimize</div>')+'</div>').join('');
 const bring=q.bring.length?'<table><thead><tr><th>Glass</th><th>Sheet</th><th>For</th><th class="n">Sheets</th></tr></thead><tbody>'+q.bring.map(x=>'<tr><td><b data-raw>'+esc(glassCodeLabel(x.glass))+'</b></td><td>'+(x.stock?'<span class="pill warn">'+esc(x.label)+'</span>':esc(x.label))+'</td><td class="mono">'+esc(x.batches.join(', '))+'</td><td class="n st-qbig">'+x.n+'</td></tr>').join('')+'</tbody></table>':'<div class="empty">Nothing to bring</div>';
 let after='';
 const v=stationSheetView,plan=v&&cutPlanFor(v.batch),group=plan&&plan.groups.find(g=>g.glass===v.glass),sheet=group&&group.sheets.find(s=>s.no===v.no);
 if(sheet){const next=stationSheetNext(v.batch,group,sheet);after=next?'Sheet '+next.sheet.no+' · <b data-raw>'+esc(next.group.glass)+'</b> · '+next.sheet.pieces.length+' glass'+(next.group.glass!==group.glass?'<div class="st-qchange">Glass change → <b data-raw>'+esc(next.group.glass)+'</b></div>':''):'Batch '+esc(v.batch)+' — last sheet';}
 const recuts=q.recuts.length?'<table><tbody>'+q.recuts.map(x=>'<tr><td><b>'+esc(x.o.businessNumber||'')+'</b></td><td>Line '+x.r.line+(x.l?' · '+esc(frac16(recutLine(x.r,x.l).width16/16)+' × '+frac16(recutLine(x.r,x.l).height16/16)):'')+'</td><td data-raw>'+esc(x.r.lite)+'</td><td class="mut">'+esc(x.r.where)+' · '+raw(x.r.reason)+'</td><td class="n"><b>'+x.n+'</b></td></tr>').join('')+'</tbody></table>':'';
 return '<div class="st-body st-queue"><div class="st-col">'+head+cards+
  (recuts?'<div class="card"><div class="st-sec"><span class="st-flag">RECUT</span><h3>Waiting for a batch</h3></div>'+recuts+'</div>':'')+'</div>'+
  '<div class="st-col"><div class="card"><div class="st-sec"><h3>Bring to the table</h3></div>'+bring+'</div>'+(after?'<div class="card"><div class="st-sec"><h3>After this sheet</h3></div><div class="st-qafter">'+after+'</div></div>':'')+'</div></div>';
}
document.addEventListener('keydown',function(e){if(tab==='station'&&stationDrawer&&e.key==='Escape'){stationDrawer=null;render();}});

/* ---------------------------- Долли и скиды ---------------------------- */
/* Скан тары. Привезла стекло на эту станцию — это «приехала»: справа её
   стопка сверху вниз (последнее положенное — сверху). Пустая или со стеклом
   для других станций — на неё кладут: дальше каждое стекло ложится на неё,
   пока не отсканируют другую тару. Решает человек, система записывает. */
function stationCarrierScan(code){
 const c=typeof carrierFind==='function'?carrierFind(code):null,now=new Date().toISOString();stationMenu=null;stationNote='';
 if(!c||!c.active){stationLast={check:{kind:'carrierBad',code},rec:null,data:null,place:null,at:now};stationBeep('error');return 'bad';}
 /* Скид, который числился у клиента, отсканирован в цеху — вернулся. */
 const back=stationSkidBack(c.code);
 /* Только что вынули стекло из машины (пара ушла в Recut) — долли для него. */
 if(stationParkPending.length){
  const recs=(DB.stationScan||[]).filter(s=>stationParkPending.includes(s.id)&&!s.undoneAt);stationParkPending=[];
  if(recs.length){const saved=storageCommand(()=>{recs.forEach(s=>{s.on=c.code;});},{stationScan:recs.map(s=>s.id)});if(!saved.ok){stationParkPending=recs.map(s=>s.id);stationNote=saved.error;stationBeep('error');return 'saveError';}stationLast={check:{kind:'carrierPark',code:c.code,count:recs.length},rec:null,data:null,place:null,at:now};stationBeep('ok');return 'park';}
 }
 const on=carrierContents().get(c.code)||[],here=on.filter(x=>x.place.waiting===stationCode);
 /* Привезла стекло сюда — его же и кладут обратно (владелец, 7.10.2026:
    «скан пришедшей долли = кладу на неё же»: сверловка снимает дверь с
    DA-2 и кладёт на DA-2). Только тара того вида, что кладут здесь: на
    IGU получают на долли, а отдают на скидах. На станции готовности так
    было и раньше: стекло со скида не снимают. */
 if(here.length){
  const t=carrierType(c.code),mine=!!t&&sfPutsTakes(stationPutsOnHere(),t.kind);
  const took=mine?(stationSetPutOn(c.code),stationLooseTake(c.code)):0;
  stationIncoming=c.code;stationLast={check:{kind:'carrierIn',code:c.code,count:here.length,took,back},rec:null,data:null,place:null,at:now};stationBeep('info');return 'in';
 }
 stationSetPutOn(c.code);const took=stationLooseTake(c.code);
 stationLast={check:{kind:'carrierPut',code:c.code,count:on.length+took,took,back,since:on.length&&typeof carrierSince==='function'?carrierSince(on):''},rec:null,data:null,place:null,at:now};stationBeep('ok');return 'put';
}
function stationCarrierCard(L){
 const c=L.check,t=typeof carrierType==='function'?carrierType(c.code):null,time='<span>'+esc(stationTime(L.at))+'</span>';
 if(c.kind==='carrierPark')return '<div class="st-res st-ok" data-station-result="carrierPark"><div class="st-res-h">✓ On '+esc(c.code)+' · waits for a pair'+time+'</div><div class="st-res-b"><div class="st-big st-dark"><small>SET ASIDE ON</small><b>'+esc(c.code)+'</b><span>'+esc(t?t.label:'')+'</span></div><div class="st-info"><div class="st-gid">'+c.count+' glass waits for Recut</div><div class="mut">When the new glass comes, the screen says where its pair is</div></div></div></div>';
 if(c.kind==='carrierBad')return '<div class="st-res st-red" data-station-result="carrierBad"><div class="st-res-h">✕ Unknown dolly or skid'+time+'</div><div class="st-res-b"><div class="st-big st-red"><small>NOT FOUND</small><b class="st-big-code">'+esc(c.code)+'</b><span>New one? Register it</span></div><div class="st-info"><div class="st-gid mono">'+esc(c.code)+'</div><div class="mut">Dollies tab → Register new</div></div></div></div>';
 if(c.kind==='carrierIn')return '<div class="st-res st-info" data-station-result="carrierIn"><div class="st-res-h">'+esc(c.code)+' arrived · '+c.count+' glass for '+esc(stationCode)+(c.took?' · took '+c.took+' glass':'')+stationBackText(c)+time+'</div><div class="st-res-b"><div class="st-big st-dark"><small>STACK</small><b>'+esc(c.code)+'</b><span>'+esc(t?t.label:'')+'</span></div><div class="st-info"><div class="st-gid">Scan the glass from the top</div><div class="mut">'+(stationPutOn()===c.code?'Glass stays on '+esc(c.code):'The stack is on the right, top first')+'</div>'+stationSkidSummary(c.code)+'</div></div>'+stationSkidEmptyButton(c)+'</div>';
 if(c.kind==='carrierMoved')return '<div class="st-res st-ok" data-station-result="carrierMoved"><div class="st-res-h">✓ Moved '+stationMovedWhat(c)+' · '+esc(c.from||'no '+stationTareWord())+' → '+esc(c.code)+time+'</div><div class="st-res-b"><div class="st-big st-dark"><small>NOW ON</small><b>'+esc(c.code)+'</b><span>'+esc(t?t.label:'')+'</span></div><div class="st-info"><div class="st-gid">'+stationMovedWhat(c)+' moved</div><div class="mut">From '+esc(c.from||'no '+stationTareWord())+(c.puton?' · next glass goes on '+esc(c.code):'')+'</div></div></div><div class="st-acts"><button type="button" class="b" data-dolly-undo '+onAct('click',stationDollyUndo)+'>Undo move</button></div></div>';
 if(c.kind==='carrierEmptied')return stationEmptiedCard(L);
 if(c.took)return '<div class="st-res st-ok" data-station-result="carrierTook"><div class="st-res-h">Putting on '+esc(c.code)+' · took '+c.took+' glass'+stationBackText(c)+time+'</div><div class="st-res-b"><div class="st-big st-dark"><small>PUT ON</small><b>'+esc(c.code)+'</b><span>'+esc(t?t.label:'')+'</span></div><div class="st-info"><div class="st-gid">'+c.took+' glass without a '+stationTareWord()+' — on '+esc(c.code)+' now</div><div class="mut">Next glass goes on '+esc(c.code)+'</div></div></div></div>';
 return '<div class="st-res st-ok" data-station-result="carrierPut"><div class="st-res-h">Putting on '+esc(c.code)+stationBackText(c)+time+'</div><div class="st-res-b"><div class="st-big st-dark"><small>PUT ON</small><b>'+esc(c.code)+'</b><span>'+esc(t?t.label:'')+'</span></div><div class="st-info"><div class="st-gid">Next glass goes on '+esc(c.code)+'</div><div class="mut">'+(c.count?'On it now: '+c.count+' glass'+(c.since?' · since '+esc(c.since):''):'Empty')+' · another dolly — scan it</div>'+stationSkidSummary(c.code)+'</div></div>'+stationSkidEmptyButton(c)+'</div>';
}
function stationScanOffClick(id){const saved=stationScanOff(id);stationNote=saved?'By hand — not on a dolly':storageCommandError||'Nothing to change';if(stationLast&&stationLast.rec&&stationLast.rec.id===id)stationLast.rec=(DB.stationScan||[]).find(s=>s.id===id)||null;render();}
function stationNextLabel(x){
 const svc=(stationRouteOf(x.g).services||[]).find(s=>s.station===x.place.waiting&&(s.step==null||s.step===x.place.far+1));
 return x.place.waiting+(svc?' · '+svc.text:'');
}
/* Сколько на таре: после сборки — юнитами («SL-1 · 33 units», а не
   «66 glass»), как в «Waiting here». */
function stationTareCount(list){
 /* Сборка стекла — один проход по сканам на отрисовку (erp/read-scope), а не на каждую тару. */
 const asmOf=readMemo('stationAsmOf',[DB.stationScan],()=>{const m=new Map();(DB.stationScan||[]).forEach(s=>{if(!s.undoneAt&&s.asm&&s.unit)m.set(s.piece,s.asm);});return m;});
 return stationHereCount(list.map(x=>{const mu=stationUnitMerge(x.g.o,x.g.l),r=x.place.route||[];return {unit:!!mu&&asmOf.has(x.id)&&r.indexOf(mu)>-1&&r.indexOf(mu)<=x.place.far,asm:asmOf.get(x.id)};}));
}
/* Тара, которую загрузили здесь: сколько на ней, из каких батчей и куда
   едет; та, на которую кладут сейчас, — первой и отмечена. Тара, что
   привезла стекло сюда, — в «Waiting here». */
function stationLoadedCard(){
 if(typeof carrierContents!=='function'||!(DB.carrier||[]).length)return '';
 const put=stationPutOn(),rows=[],loose=stationPutsOnHere()==='none'?[]:stationLooseOut();
 carrierContents(stationCode).forEach((list,code)=>{const mine=list.filter(x=>x.scan.station===stationCode);if(mine.length)rows.push({code,list:mine,since:mine.map(x=>x.scan.at).sort()[0]||''});});
 if(put&&!rows.some(r=>r.code===put))rows.push({code:put,list:[],since:''});
 if(!rows.length&&!loose.length)return '';
 rows.sort((a,b)=>(b.code===put)-(a.code===put)||String(a.since).localeCompare(String(b.since)));
 const next=list=>{const m=new Map();list.forEach(x=>{const k=stationNextLabel(x);m.set(k,(m.get(k)||0)+1);});return [...m].map(([k,n])=>'→ '+esc(k)+' '+n).join(' · ');};
 const batchOf=list=>list.map(x=>({batch:x.g.entry?x.g.entry.batch.number:''}));
 const kind=rows.length&&rows.every(r=>/^S/.test(r.code))||!rows.length&&stationTareWord()==='skid'?'Skids':'Dollies';
 return '<div class="card" data-station-loaded-card><div class="st-sec"><h3>'+kind+' at '+esc(stationCode)+'</h3><span class="sp"></span><span class="mut">another one: scan it</span></div>'+
  rows.map(r=>'<div class="st-dl'+(r.code===put?' now':'')+'" data-station-loaded="'+esc(r.code)+'" '+onAct('click',stationDollyOpen,String(r.code??''))+'><span class="st-dchip'+(/^S/.test(r.code)?' skid':'')+'">'+esc(r.code)+'</span>'+
   '<span class="st-src-t"><b>'+(r.list.length?stationTareCount(r.list):'Empty')+'</b>'+(r.list.length?'<span class="st-bmix">'+stationBatchMix(batchOf(r.list))+'</span><span class="mut">'+next(r.list)+'</span>':'')+'</span>'+
   '<span class="mut st-src-r">'+(r.code===put?'<span class="pill ok">putting on</span>':esc(stationTime(r.since)))+'</span></div>').join('')+
  /* Отсканировано здесь без тары и ушло дальше — видно и исправляется. */
  (loose.length?'<div class="st-dl" data-station-loaded="'+STATION_NO_DOLLY+'" '+onAct('click',stationDollyOpen,'','out')+'><span class="st-dchip none">No '+stationTareWord()+'</span><span class="st-src-t"><b>'+stationPlural(loose.length,'glass','glass')+'</b><span class="st-bmix">'+stationBatchMix(batchOf(loose))+'</span><span class="mut">'+next(loose)+'</span></span><span class="mut st-src-r">fix ›</span></div>':'')+'</div>';
}

/* -------------------- Сначала тара: «Which dolly?» -------------------- */
/* Владелец, 6 октября 2026: скан без тары засчитывается, экран ждёт тару;
   следующая тара, на которую кладут, забирает всё, что отсканировали без
   неё. Опция станции — Master Data → Stations, «Puts on». SHIPR — всегда
   скид, SHIP — без тары (грузит скиды). Какие сканы ждут тару — в сессии станции, как «кладу на»:
   переживают перезагрузку и уходят со сменой. */
function stationPutsOnHere(){return typeof sfPutsOn==='function'?sfPutsOn(stationRow()):'none';}
function stationTareWord(){const p=stationPutsOnHere();return p==='skid'?'skid':p==='both'?'dolly or skid':'dolly';}
function stationLooseIds(){const s=stationSession();return s&&Array.isArray(s.loose)?s.loose:[];}
function stationLooseSave(ids){const m=stationSessions(),s=m[stationCode];if(!s||typeof s!=='object')return;s.loose=ids;stationSessionsSave(m);}
/* Сканы, всё ещё ждущие тару: не отменены, последние у своего стекла, тары нет. */
/* С конца журнала: такие сканы свежие, весь журнал на каждом скане не
   перебирается (задание «База», скан подряд). */
function stationLoose(){
 const ids=new Set(stationLooseIds());if(!ids.size)return [];
 const scans=DB.stationScan||[],last=new Map(),out=[];let left=ids.size;
 for(let i=scans.length-1;i>=0&&left>0;i--){
  const s=scans[i];if(!s.undoneAt&&!last.has(s.piece))last.set(s.piece,s);
  if(ids.has(s.id)){left--;if(!s.undoneAt&&!s.on&&!s.broken&&last.get(s.piece)===s)out.push(s);}
 }
 return out.reverse();
}
/* Скан записан без тары — запомнить, если стекло ушло со станции. На IGU
   лайт в машине, пока юнит не закрыт: тара ему не нужна. */
function stationLooseAdd(recs){
 if(stationPutsOnHere()==='none'||stationPutOn())return;
 /* Последний лайт закрыл сборку: тару теперь ждут все её компоненты,
    включая первый скан, который до этого ещё был в машине. */
 const closed=new Set((recs||[]).filter(r=>r&&r.asm&&(r.unit||r.joined)).map(r=>r.asm)),all=(recs||[]).concat((DB.stationScan||[]).filter(s=>!s.undoneAt&&s.station===stationCode&&closed.has(s.asm)));
 const add=all.filter(r=>r&&!r.on&&!r.park).filter(r=>{const g=stationGlass(r.piece);if(!g)return false;const p=stationPlace(g);return !p.assembling&&p.waiting!==stationCode;}).map(r=>r.id);
 if(add.length)stationLooseSave([...new Set(stationLoose().map(s=>s.id).concat(add))]);
}
/* Следующая тара «кладу на» забирает всё, что ждало её. */
function stationLooseTake(code){
 const loose=stationLoose();if(!loose.length)return 0;
 const saved=storageCommand(()=>{loose.forEach(s=>{s.on=code;});return true;},{stationScan:loose.map(s=>s.id)});
 if(!saved.ok){stationNote=saved.error;return 0;}
 stationLooseSave([]);return loose.length;
}
function stationAskBar(L){
 const loose=stationLoose();if(!L.rec||!loose.some(s=>s.id===L.rec.id))return '';
 const w=stationTareWord();
 return '<div class="st-askbar" data-station-ask-dolly>WHICH '+w.toUpperCase()+'?<span>Scan it · '+loose.length+' glass without a '+w+'</span></div>';
}
/* SHIPR: юнит приехал с IGU на скиде и с него не снимается — без выбранного
   скида скан оставляет его на том же скиде, а не «без тары». */
function stationStaysOn(check){
 if(!stationIsReady()||!check||!check.code)return '';
 const last=(DB.stationScan||[]).filter(s=>s.piece===check.code&&!s.undoneAt).pop();
 return last&&/^S[LA]-/.test(last.on||'')&&carrierFind(last.on)&&carrierFind(last.on).active?last.on:'';
}

/* ---------------------- Стекло едет не туда ---------------------- */
/* Владелец, 7 октября 2026: «все должны обращать внимание, что стекло
   двигается не туда» — и на ARRIS, и на мойке перед закалкой, и на CUT
   (резчики держат долли на ARRIS и на POLISH отдельно). На таре уже
   стекло на другую станцию, а это — нет: жёлтым и звуком, скан записан,
   работа не стоит. Исправить — сразу скан нужной тары (это стекло
   переедет, на неё и кладут дальше) или ✓ «оставить». Стекло, что
   привезли сюда и ещё не сделали, не считается. Клиенты на скиде IGU —
   не повод (владелец: «на IGU можно мешать»), там все едут на SHIPR. */
function stationWrongWay(g,rec){
 if(!g||!rec||!rec.on||stationPutsOnHere()==='none'||typeof carrierContents!=='function')return null;
 const mine=stationPlace(g);if(!mine||mine.assembling||!mine.waiting)return null;
 const act=rec.actionId||rec.id;
 const others=(carrierContents().get(rec.on)||[]).filter(x=>(x.scan.actionId||x.scan.id)!==act&&x.place.waiting&&x.place.waiting!==stationCode&&!x.place.assembling);
 if(!others.length||others.some(x=>x.place.waiting===mine.waiting))return null;
 return {on:rec.on,to:[...new Set(others.map(x=>x.place.waiting))],mine:mine.waiting};
}
function stationWrongBar(L){
 const w=L.wrong;if(!w)return '';
 return '<div class="st-askbar st-wrong" data-station-wrong>'+esc(w.on)+' → '+esc(w.to.join(', '))+'<span>This glass → '+esc(w.mine)+' · scan its '+stationTareWord()+'</span>'+stationWarnKeepBtn(w.on)+'</div>';
}
function stationWarnKeepBtn(code){return '<button type="button" class="b sm" data-station-warn-keep '+onAct('click',stationWarnKeep)+'>✓ Keep on '+esc(code)+'</button>';}
/* Скан тары сразу после предупреждения — «вот куда»: тара того же вида,
   что кладут здесь (на SHIPR — скид). */
function stationWarnTare(code){
 const L=stationLast,w=L&&(L.wrong||L.foreign),t=typeof carrierType==='function'?carrierType(code):null;
 return !!w&&!!t&&sfPutsTakes(stationPutsOnHere(),t.kind);
}
/* Стёкла предупреждённого скана: юнит — все его лайты одним действием. */
function stationWarnPieces(L){
 const id=L.rec?L.rec.id:L.check&&L.check.recId,rec=(DB.stationScan||[]).find(s=>s.id===id);if(!rec)return [];
 const act=rec.actionId||rec.id;return (DB.stationScan||[]).filter(s=>!s.undoneAt&&(s.actionId||s.id)===act).map(s=>s.piece);
}
function stationWarnMove(code){
 const L=stationLast,w=L.wrong||L.foreign,from=w.on||w.skid,to=carrierCode(code);
 /* Та же тара — «так и оставить», дальше обычный скан тары (её карточка). */
 if(to===from){L.wrong=null;L.foreign=null;stationCarrierScan(code);render();return 'carrier';}
 const pieces=stationWarnPieces(L),reserved=(DB.shipment||[]).some(s=>shippingActive(s)&&s.items.some(i=>i.pieces.some(p=>pieces.includes(p))));
 if(stationIsReady()&&reserved){
  const before=stationPutOn();stationSetPutOn(to);
  const result=stationRestack(stationCheck(stationCode,pieces[0]),stationWho());
  if(result&&result!=='saveError'){render();return result;}
  stationSetPutOn(before);if(result){render();return result;}
 }
 const r=carrierMove(pieces,to,stationWho());
 if(r.error){stationNote=r.error;stationBeep('error');render();return 'saveError';}
 stationSetPutOn(r.to);
 stationLast={check:{kind:'carrierMoved',code:r.to,from,count:r.was.length,puton:true},move:r,rec:null,data:null,place:null,at:new Date().toISOString()};
 stationBeep('ok');render();return 'moved';
}
function stationWarnKeep(){
 const L=stationLast,w=L&&(L.wrong||L.foreign);if(!w)return false;
 L.wrong=null;L.foreign=null;stationNote='Left on '+(w.on||w.skid);render();return true;
}

/* ------------------- Окно тары: исправить, на чём стекло ------------------- */
/* Номер — порядок укладки (1 положили первым). Нажать первое и последнее
   стекло — диапазон; дальше скан тары или её номер — стёкла переезжают.
   Без тары: scope 'out' — отсканировано здесь и ушло дальше без тары,
   'here' — пришло сюда без тары. */
function stationLooseOut(){
 const last=new Map(),scans=new Map(),out=[];
 (DB.stationScan||[]).forEach(s=>{if(s.undoneAt)return;last.set(s.piece,s);if(!scans.has(s.piece))scans.set(s.piece,[]);scans.get(s.piece).push(s);});
 const index=stationPieceIndex(),batches=stationBatchIndex();
 last.forEach((s,piece)=>{
  if(s.station!==stationCode||s.on||s.broken||s.park)return;
  const g=stationGlass(piece,index,batches);if(!g||unitPieceCancelled(g))return;
  const place=stationPlace(g,scans.get(piece));if(place.broken||place.shipped||place.assembling||place.waiting===stationCode)return;
  out.push({id:piece,g,place,scan:s});
 });
 return out;
}
function stationDollyList(d){
 const asc=(a,b)=>String(a.scan.at).localeCompare(String(b.scan.at))||String(a.scan.id).localeCompare(String(b.scan.id));
 if(d.code)return (typeof carrierContents==='function'?carrierContents().get(d.code)||[]:[]).slice().sort(asc);
 if(d.scope==='here')return (stationWaiting().get(stationCode)||[]).filter(x=>x.last&&!x.last.on).map(x=>({id:x.id,g:x.g,place:x.place,scan:x.last})).sort(asc);
 return stationLooseOut().sort(asc);
}
function stationDollyOpen(code,scope){if(code&&!scope&&/^S[LA]-/.test(code))return stationSkidOpen(code);stationMenu=null;stationDrawer={kind:'dolly',code:code||'',scope:scope||'',a:0,b:0,error:''};render();}
function stationDollyTap(pos){const d=stationDrawer;if(!d||d.kind!=='dolly')return;if(!d.a||d.b){d.a=pos;d.b=0;}else d.b=pos;d.error='';render();}
function stationDollyRange(d){return d.a?[Math.min(d.a,d.b||d.a),Math.max(d.a,d.b||d.a)]:[0,0];}
/* Enter в поле «куда» — то же, что кнопка Move. */
function stationDollyMoveKey(ev,to){if(ev.key==='Enter'){ev.preventDefault();stationDollyMove(to);}}
function stationDollyMoveTo(){stationDollyMove(document.querySelector('[data-dolly-to]').value);}
function stationDollyMove(to){
 const d=stationDrawer,who=stationWho();if(!d||d.kind!=='dolly'||!d.a||!who)return false;
 const code=typeof carrierCode==='function'?carrierCode(to):'';
 if(!code){d.error='Scan the dolly or type its number';render();return false;}
 if(code===d.code){d.error='Already on '+code;stationBeep('error');render();return false;}
 const [lo,hi]=stationDollyRange(d),pieces=stationDollyList(d).slice(lo-1,hi).map(x=>x.id);
 const r=carrierMove(pieces,code,who);
 if(r.error){d.error=r.error;stationBeep('error');render();return false;}
 stationDrawer=null;
 /* Перенесли с той, на которую клали (или забытое без тары), — значит,
    грузят уже новую: следующие стёкла туда же (проход 7.10.2026: после
    переноса на DL-2 экран продолжал класть на DL-1). */
 const puton=d.code?d.code===stationPutOn():d.scope==='out'&&!stationPutOn()&&stationPutsOnHere()!=='none';
 if(puton)stationSetPutOn(r.to);
 stationLast={check:{kind:'carrierMoved',code:r.to,from:d.code,count:r.was.length,puton},move:r,rec:null,data:null,place:null,at:new Date().toISOString()};
 stationBeep('ok');render();return r;
}
function stationDollyUndo(){
 const L=stationLast;if(!L||!L.move)return false;
 const r=carrierMoveUndo(L.move),bad=r&&r.error;
 if(!bad&&L.check.puton&&stationPutOn()===L.check.code)stationSetPutOn(L.check.from||'');
 stationNote=bad?r.error:'Move undone';if(!bad)stationLast=null;stationBeep(bad?'error':'twice');render();return !bad;
}
function stationDollyHTML(){
 const d=stationDrawer,list=stationDollyList(d),[lo,hi]=stationDollyRange(d),n=list.length,count=d.a?Math.max(0,Math.min(hi,n)-lo+1):0;
 const rows=list.map((x,i)=>({x,pos:i+1})).reverse().map(({x,pos})=>{
  const o=x.g.o,l=x.g.l,comps=glassBatchComponents(o,l).filter(c=>!c.missing),on=d.a&&pos>=lo&&pos<=hi;
  const glass=x.g.c?(comps.length>1?'Lite '+x.g.c.lite+' · ':'')+glassCodeLabel(x.g.c.glass):'';
  return '<tr class="st-mv-row'+(on?' on':'')+'" data-dolly-pos="'+pos+'" '+onAct('click',stationDollyTap,pos)+'><td class="st-pos">#'+pos+'</td><td><b>'+esc(o.businessNumber||'')+'</b></td><td>Line '+((o.lines||[]).indexOf(l)+1)+' · <b>'+esc(frac16(stationGeo(x.g).width16/16)+' × '+frac16(stationGeo(x.g).height16/16))+'</b></td>'+
   '<td data-raw>'+esc(glass)+'</td><td class="mono st-bcell">'+esc(x.g.entry?x.g.entry.batch.number:'—')+'</td><td>'+(x.place&&x.place.waiting?'→ '+esc(x.place.waiting):'')+'</td><td class="mut">'+esc(x.scan.station)+' '+esc(stationTime(x.scan.at))+'</td></tr>';
 }).join('');
 const title=d.code||'No '+stationTareWord();
 return '<div class="st-dim" '+onAct('click',stationCloseDrawer)+'></div><div class="st-drawer st-drawer-wide" role="dialog" aria-label="Dolly" data-station-dolly="'+esc(d.code||STATION_NO_DOLLY)+'">'+
  '<h2><span class="st-dchip'+(d.code?(/^S/.test(d.code)?' skid':''):' none')+'">'+esc(title)+'</span>'+stationPlural(n,'glass','glass')+'</h2>'+
  '<div class="mut">#1 went on first. Tap the first and the last glass to move.</div>'+
  (n?'<table class="st-mv"><thead><tr><th>#</th><th>Order</th><th>Line</th><th>Glass</th><th>Batch</th><th>Next</th><th>Scanned</th></tr></thead><tbody>'+rows+'</tbody></table>':'<div class="empty">Nothing on it</div>')+
  (d.error?'<div class="st-pin-err" role="alert">'+esc(d.error)+'</div>':'')+
  '<div class="st-drawer-foot">'+(d.code&&n&&!count&&typeof carrierPrintButton==='function'?carrierPrintButton(d.code):'')+(count?'<span data-dolly-sel><b>'+count+' glass</b> #'+lo+(hi>lo?'–'+hi:'')+' →</span><input class="st-mv-to" data-station-keep data-dolly-to placeholder="DL-4" '+onAct('keydown',stationDollyMoveKey,EVENT,EL_VALUE)+'><button type="button" class="b st-yes" data-dolly-move '+onAct('click',stationDollyMoveTo)+'>Move</button>':'<span class="mut">Select glass to move</span>')+
  (d.code&&n&&!count?stationEmptyButton(d.code):'')+'<button type="button" class="b" '+onAct('click',stationCloseDrawer)+'>Close</button></div></div>';
}

/* --------------------- Пропущенная станция: вопрос --------------------- */
function stationAskWord(missed){const m=(missed||[])[0];return ({EDGE:'EDGES DONE?',ARRIS:'ARRIS DONE?',POLISH:'POLISHED?',BEVEL:'BEVELED?',MITER:'MITERED?',DRILL:'HOLES DONE?',CNC:'CNC WORK DONE?',CERP:'PAINT DONE?',HEAT:'TEMPERED?',SAND:'SANDBLASTED?',PAINT:'PAINTED?',LAM:'LAMINATED?',IGU:'ASSEMBLED?'})[m]||(m?m+' DONE?':'DONE?');}
function stationWorksHTML(c){
 const w=stationSkippedWorks(c);
 return '<div class="st-works">'+(w.length?w.map(x=>'<div><i>'+esc(x.station)+'</i>'+esc(x.text)+'</div>').join(''):(c.missed||[]).map(m=>'<div><i>'+esc(m)+'</i>'+esc(stationName(m))+'</div>').join(''))+'</div>';
}
function stationAnswer(code,yes){
 const who=stationWho();if(!who)return false;
 stationQuestions=stationQuestions.filter(q=>q.code!==code);
 if(yes&&stationIsShip()){
  const r=stationShipConfirm(code,who);if(!r.ok){stationNote=r.error;render();return false;}
  stationShipSubmit(code,who);stationNote=r.value.confirmed.join(', ')+' confirmed here';render();return true;
 }
 if(yes){
  const r=stationConfirmSkipped(stationCode,code,who,{on:stationPutOn()});
  if(r.error){stationNote=r.error;render();return false;}
  stationLooseAdd([r.rec].concat(r.mates));
  stationShow(r.check,r.rec);if(stationLast){stationLast.confirmed=r.confirmed;if(r.mates.length)stationLast.mates=r.mates;}stationUnitDone([r.rec].concat(r.mates));
  stationNote=r.confirmed.join(', ')+' confirmed here';render();return true;
 }
 const check=stationCheck(stationCode,code);
 stationLast={check:Object.assign({},check,{kind:'skippedNo'}),rec:null,data:stationLast&&stationLast.check&&stationLast.check.code===code?stationLast.data:null,place:check.g?stationPlace(check.g):null,at:new Date().toISOString()};
 stationBeep('error');render();return false;
}
/* Вопрос не держит работу: рабочий сканирует дальше — вопрос ждёт в плашке. */
function stationShowQuestion(){
 while(stationQuestions.length){
  const q=stationQuestions[0],check=stationCheck(stationCode,q.code);
  if(check&&check.kind==='skipped'){stationMenu=null;stationShow(check,null);render();return true;}
  stationQuestions.shift();
 }
 render();return false;
}
/* На IGU — сборка юнита: что в ней уже есть и где взять недостающее; после
   IGU — сколько стёкол ушло одним сканом. */
function stationUnitHTML(L){
 const c=L.check,g=c.g;let out='';
 if(L.mates&&L.mates.length)out+='<div class="st-unitnote">Unit moved: '+(L.mates.length+1)+' glass'+(c.unitCode?' · '+esc(c.unitCode):'')+'</div>';
 const st=g&&['ok','hold','already','peek'].includes(c.kind)?stationUnitStatus(g,stationCode):null;
 if(st&&st.lites.length>1){
  const miss=x=>!st.complete&&!x.here?' <button type="button" class="b sm st-red-b" data-station-pair-recut="'+esc(x.key)+'" '+onAct('click',stationRecutMissing,String(st.asm??''),String(x.key??''))+' title="The pair is bad at the light — do not scan it">Recut</button>':'';
  const row=x=>'<span class="st-unit-st">'+(x.here?'<span class="ok">✓ in</span>':x.parked?'<span class="take">on <b>'+esc(x.parked)+'</b> — take it</span>':x.waitingHere?'<span class="wait">'+x.waitingHere+' waiting here</span>':'<span class="wait">not here yet</span>')+miss(x)+'</span>';
  out+='<div class="st-unit'+(st.complete?' done':'')+'" data-station-unit="'+esc(st.unit)+'"><div class="st-unit-h"><b>'+(st.complete?'Unit complete'+(L.printRequested&&L.unitDone===st.n?' · print requested':''):'Unit · waiting for its pair')+'</b><span class="mono">'+esc(st.unit)+'</span></div>'+
   st.lites.map(x=>'<div class="st-unit-r"><span>Lite '+esc(x.lite)+' · <b data-raw>'+esc(glassCodeLabel(x.glass))+'</b></span>'+row(x)+'</div>').join('')+
   (st.complete?'<button type="button" class="b" data-station-unit-sticker '+onAct('click',stationPrintUnit,String(c.code??''))+'>'+(L.printRequested&&L.unitDone===st.n?'Reprint unit sticker':'Print unit sticker')+'</button>':'')+'</div>';
 }
 return out;
}
function stationUnitNo(g){const mu=g?stationUnitMerge(g.o,g.l):'',a=mu?stationAsmOf(g,mu):null;return a&&a.unit&&!a.broken?a.unit:0;}
function stationPrintUnit(code){
 code=stationCodeOf(code);let g=stationGlass(code);
 if(!g){
  const u=glassLookup(code),o=u&&u.kind==='unit'&&salesRecord(u.orderId),l=o&&(o.lines||[]).find(x=>x.id===u.lineId),mu=l&&stationUnitMerge(o,l);
  const a=mu&&stationAsms(o,l,mu).find(x=>x.unit===u.unit&&!x.broken);
  if(a)g=stationGlass([...a.lites.values()][0]);
 }
 const mu=g?stationUnitMerge(g.o,g.l):'',a=mu?stationAsmOf(g,mu):null;
 if(!a||!a.unit||a.broken||typeof stkPrint!=='function')return false;
 /* stkUnitData выбирает геометрию всей сборки для автоматической и повторной печати. */
 return stkPrint(stkPages([{type:'unit',o:g.o,l:g.l,unit:a.unit,from:g.unit}],stkPrefSize()));
}
/* Пару забраковали у света — её не сканируют (скан закрыл бы юнит и
   напечатал стикер), а жмут Recut у недостающего лайта. */
function stationRecutMissing(asm,key){
 const a=(DB.stationScan||[]).find(s=>s.asm===asm&&!s.undoneAt),g=a?stationGlass(a.piece):null;if(!g)return false;
 const index=stationPieceIndex(),mates=(DB.stationScan||[]).filter(s=>s.asm===asm&&!s.undoneAt).map(s=>index.get(s.piece)).filter(Boolean);
 const piece=stationPairCandidate(g.o,g.l,key,stationCode,mates);
 if(!piece){stationNote='No glass of this lite left to recut';render();return false;}
 stationMenu=null;stationDrawer={kind:'recut',piece,asm};render();return true;
}
/* Recut на IGU: остальные лайты сборки вынули из машины — положить на долли. */
function stationParkHTML(c){
 if(c.kind!=='recut'||!c.parked||!c.parked.length)return '';
 const list=c.parked.map(id=>{const g=stationGlass(id);return g&&g.c?'Lite '+esc(g.c.lite)+' · <b data-raw>'+esc(glassCodeLabel(g.c.glass))+'</b>':esc(id);}).join(', ');
 const on=(DB.stationScan||[]).filter(s=>s.park&&!s.undoneAt&&c.parked.includes(s.piece)).map(s=>s.on).filter(Boolean);
 return '<div class="st-park" data-station-park>Out of the machine: '+list+(on.length?' · on <b>'+esc(on[0])+'</b>':' · <b>scan the dolly it waits on</b>')+'</div>';
}
/* Стёкла, вынутые из сборки: ждут пару из Recut. Новое стекло приедет —
   скан покажет, на какой долли его пара. */
function stationPairsCard(){
 const list=stationParked((h,s)=>s.station===stationCode);if(!list.length)return '';
 const rows=list.map(x=>{
  const g=stationGlass(x.id);if(!g)return '';
  const r=(DB.recut||[]).find(y=>y.orderId===g.o.id&&'R'+y.no===x.rec.recut),need=r?glassBatchComponents(g.o,g.l).filter(c=>(r.keys||[]).includes(c.key)):[];
  const fresh=r?(r.keys||[]).flatMap(k=>{const p=(DB.glassPiece||[]).find(q=>q.key===k);return p&&p.extra&&p.extra[x.rec.recut]?p.extra[x.rec.recut].filter(Boolean):[];}):[];
  const f=fresh[0]?stationGlass(fresh[0]):null,fp=f?stationPlace(f):null,where=!f?'':!f.entry&&!stationScansFor(f.id).length&&glassComponentCut(f.c)?'To batch':fp&&fp.waiting?'at '+fp.waiting:'';
  return '<tr'+(stationUrgency(g.o)===2?' class="st-hot"':'')+'><td><b>'+esc(g.o.businessNumber||'')+'</b></td><td>Line '+((g.o.lines||[]).indexOf(g.l)+1)+' · <b>'+esc(frac16(stationGeo(g).width16/16)+' × '+frac16(stationGeo(g).height16/16))+'</b></td><td data-raw>Lite '+esc(g.c.lite)+' · '+esc(g.c.glass)+'</td><td>'+(x.rec.on?'<b class="st-on">'+esc(x.rec.on)+'</b>':'<span class="mut">—</span>')+'</td>'+
   '<td class="mut">'+(need.length?'needs '+need.map(c=>esc(glassCodeLabel(c.glass))).join(', '):'')+(r?' · Recut '+r.no+(where?' '+esc(where):''):'')+'</td></tr>';
 }).join('');
 return '<div class="card" data-station-pairs><div class="st-sec"><h3>Waiting for a pair</h3><span class="pill warn">'+list.length+'</span></div><table><thead><tr><th>Order</th><th>Line</th><th>Glass</th><th>On</th><th>Pair</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
}
