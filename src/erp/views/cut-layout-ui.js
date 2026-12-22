/* =====================================================================
   views/cut-layout-ui  ·  cut-2.0
   Master Data → Cutting (параметры реза) и вкладка Optimization у батча:
   список стёкол, лист с подписями, потери, правки мышкой, печать.
   IN : DB.cutting, DB.cutPlan, открытый батч
   OUT: экран и печать; раскладку считает erp/production/cut-layout

   Владелец, 17 сентября 2026: функции как в Perfect Cut, вид наш —
   «приятно, логично, минималистично, эффективно». Поэтому: слева стёкла,
   справа лист, сверху цифры потерь и параметры прогона; действия — у
   выбранной детали, а не кнопками в каждой строке.
   ===================================================================== */
let cutNotice='',cutInfo=null,cutMdNotice='',cutRepackNotice='',cutUi={batch:'',glass:'',sheet:1,sel:'',drag:'',sort:null};
/* ------------------------- Master Data → Cutting ------------------------- */
function cutMdSet(mm,field,value){
 const s=cutSettings(),row=s.rows.find(r=>r.mm===+mm);if(!row)return;
 const v=cutIn(value,null);if(v==null)return render();
 row[field]=v;normalizeCutting();touch();render();
}
function cutMdSetting(field,value){
 const s=cutSettings();
 if(field==='rotate')s.rotate=!!value;else s[field]=cutIn(value,s[field]);
 normalizeCutting();touch();render();
}
function cutMdSheetTrim(key,field,value){cutSheetTrimSet(key,field,value);render();}
/* Сброс к таблице цеха не трогает размеры листов: это не параметры реза, а
   то, что лежит на складе. */
function cutMdReset(){const sizes=cutSettings().sizes||[];DB.cutting=Object.assign(cutSettingsDefault(),{sizes});normalizeCutting();touch();render();}
function cutUiGoSizes(){navGo('inventory');if(tab==='inventory')invGo('sizes');}
function viewMdCutting(){
 const s=cutSettings();
 const cell=(row,field)=>`<td class="n"><input type="text" data-cut-${field}="${row.mm}" value="${esc(frac16(row[field]))}" aria-label="${field} ${row.mm} mm" ${onAct('change',cutMdSet,row.mm,String(field),EL_VALUE)}><small>${esc(frac16(row[field+'Min']))}</small></td>`;
 const rows=s.rows.map(r=>`<tr data-cut-row="${r.mm}"><td><b>${r.mm} mm</b></td>${cell(r,'trim')}${cell(r,'border')}<td class="n"><input type="text" data-cut-minDist="${r.mm}" value="${esc(frac16(r.minDist))}" aria-label="min distance ${r.mm} mm" ${onAct('change',cutMdSet,r.mm,'minDist',EL_VALUE)}></td></tr>`).join('');
 return `<div class="cut-md" data-cut-md>
  <div class="cut-md-head"><div><h3>Cutting parameters</h3><p class="mut">Trim — bottom, left. Border — top, right.</p></div>
   <button type="button" data-cut-reset ${onAct('click',cutMdReset)}>Reset to shop table</button></div>
  <div class="sales-table-wrap">${slFromTable('mdCutParams',`<table class="ncr-table cut-table"><thead><tr><th>Thickness</th><th class="n">Trim</th><th class="n">Border</th><th class="n">Min distance</th></tr></thead><tbody>${rows}</tbody></table>`)}</div>
  ${(function(){const sizes=cutSheetSizes();
   const edge=(x,own,f,label)=>`<td class="n"><input type="text" data-cut-${f.toLowerCase()}="${esc(x.key)}" value="${own[f]==null?'':esc(frac16(own[f]))}" placeholder="—" aria-label="${label} ${esc(x.key)}" ${onAct('change',cutMdSheetTrim,String(x.key??''),String(f),EL_VALUE)}></td>`;
   const whose=x=>[x.shop?'All glass':'',x.codes.slice(0,4).join(', ')+(x.codes.length>4?' +'+(x.codes.length-4):'')].filter(Boolean).join(' · ');
   return `<h4 class="cut-md-sub">Sheet sizes</h4><p class="mut">Sizes from supply and Inventory.</p>
   <div class="sales-table-wrap">${slFromTable('mdCutSheets',`<table class="ncr-table cut-table" data-cut-sheet-table><thead><tr><th>Sheet</th><th>Glass</th><th class="n">Trim X <small>bottom</small></th><th class="n">Trim Y <small>left</small></th><th class="n">Border X <small>top</small></th><th class="n">Border Y <small>right</small></th></tr></thead><tbody>${sizes.map(x=>{const own=cutSheetTrim(x.key)||{};
    return `<tr data-cut-sheet-row="${esc(x.key)}"><td><b>${esc(frac16(x.w))} × ${esc(frac16(x.h))}″</b></td><td class="mut">${esc(whose(x))}</td>
     ${edge(x,own,'trimX','Trim X')}${edge(x,own,'trimY','Trim Y')}${edge(x,own,'borderX','Border X')}${edge(x,own,'borderY','Border Y')}
     </tr>`;}).join('')||'<tr><td colspan="6" class="mut" data-cut-sheets-empty>No sheet sizes yet — add them in Inventory → Sheet sizes.</td></tr>'}</tbody></table>`)}</div>
   <div class="cut-size-add" data-cut-size-add><button type="button" ${onAct('click',cutUiGoSizes)}>Sheet sizes in Inventory →</button></div>`;})()}
  <div class="cut-md-foot">
   <label><span class="ncr-label">MIN OFFCUT W</span><input type="text" data-cut-offcut-w value="${esc(frac16(s.minOffcutW))}" ${onAct('change',cutMdSetting,'minOffcutW',EL_VALUE)}></label>
   <label><span class="ncr-label">MIN OFFCUT H</span><input type="text" data-cut-offcut-h value="${esc(frac16(s.minOffcutH))}" ${onAct('change',cutMdSetting,'minOffcutH',EL_VALUE)}></label>
   <label><span class="ncr-label">OR FT²</span><input type="text" data-cut-offcut-ft2 value="${esc(frac16(s.minOffcutFt2))}" ${onAct('change',cutMdSetting,'minOffcutFt2',EL_VALUE)}></label>
   <label class="chk"><input type="checkbox" data-cut-rotate ${s.rotate?'checked':''} ${onAct('change',cutMdSetting,'rotate',EL_CHECKED)}> Rotate pieces on the sheet</label>
  </div></div>`;
}
/* --------------------------- Батч → Optimization -------------------------- */
function cutUiState(number){
 if(cutUi.batch!==number){cutUi={batch:number,glass:'',sheet:1,sel:'',drag:''};}
 const plan=cutPlanFor(number);
 if(plan&&plan.groups.length){
  if(!plan.groups.some(g=>g.glass===cutUi.glass))cutUi.glass=plan.groups[0].glass;
  const g=plan.groups.find(x=>x.glass===cutUi.glass);
  if(g&&!g.sheets.some(s=>s.no===cutUi.sheet))cutUi.sheet=g.sheets.length?g.sheets[0].no:1;
 }
 return cutUi;
}
/* Build идёт по кусочкам: между кусками экран успевает нарисовать полоску
   хода; Cancel останавливает, и раскрой остаётся каким был — в базу пишется
   только в конце. Пока идёт Build, экран раскроя закрыт. */
let cutBusy=null,cutWhat=null;
function cutBuildDone(){return cutBusy?cutBusy.promise:Promise.resolve(null);}
/* Долгий счёт кусками: между кусками экран рисует полоску. reads — счёт базу не меняет (What if): у каждого куска свои указатели,
   склад листов не пересчитывается на каждой прикидке. */
function cutUiSteps(number,it,label,done,reads){
 if(cutBusy)return cutBusy.promise;
 const job={batch:number,pct:0,stop:false,label};
 job.promise=new Promise(resolve=>{
  const finish=r=>{cutBusy=null;done(r);render();resolve(r);};
  const tick=()=>{
   if(job.stop)return finish({cancelled:true});
   const t0=Date.now();let r;
   const part=()=>{do{r=it.next();if(!r.done)job.pct=r.value;}while(!r.done&&Date.now()-t0<40);};
   try{if(reads)readScope(part);else part();}
   catch(e){return finish({error:e&&e.message||label+' failed.'});}
   if(r.done)return finish(r.value);
   cutUiProgress();setTimeout(tick,0);
  };
  /* Сначала экран с полоской, потом счёт. */
  setTimeout(tick,30);
 });
 cutBusy=job;cutNotice='';render();
 return job.promise;
}
function cutUiBuild(number){
 if(cutEstIs(number)&&typeof cutEstBuild==='function')return cutEstBuild();
 cutInfo=null;cutWhat=null;cutPicks().clear();
 return cutUiSteps(number,cutPlanSteps(number),'Building',r=>{
  cutNotice=r&&r.error||'';
  if(r&&r.plan&&cutUi.batch===number){cutUi.sheet=1;cutUi.sel='';}
 });
}
/* «А что если»: несколько прикидок подряд, ничего не меняется — только цифры. */
function cutUiWhatIf(number){
 cutWhat=null;
 return cutUiSteps(number,cutWhatIfSteps(number),'What if',r=>{
  cutNotice=r&&r.error||'';cutWhat=r&&r.rows?{batch:number,rows:r.rows}:null;
 },true);
}
function cutUiWhatClose(){cutWhat=null;render();}
/* Принять прикидку: сброс с новыми параметрами и сразу Build. */
function cutUiWhatUse(number,key,label){
 const row=cutWhat&&cutWhat.rows.find(x=>x.key===key);
 if(!confirm('Reset the optimization and build with «'+(label||key)+'»?'))return;
 const r=cutWhatIfApply(number,key);if(r.error){cutNotice=r.error;render();return;}
 cutUiBuild(number);
}
function cutUiProgress(){
 const job=cutBusy;if(!job)return;
 const pct=Math.min(99,Math.round(job.pct*100)),bar=document.querySelector('[data-cut-progress]'),txt=document.querySelector('[data-cut-progress-pct]');
 if(bar){bar.setAttribute('aria-valuenow',pct);const i=bar.querySelector('i');if(i)i.style.width=pct+'%';}
 if(txt)txt.textContent=job.label+' · '+pct+'%';
}
function cutUiCancel(){if(cutBusy)cutBusy.stop=true;}
/* Выгрузка открытого листа на стол. Владелец, 26 сентября 2026: одиночный
   файл он не качает никогда — только выбор Maver или Disai, и пара файлов
   ложится в папку. Слова «Trial» и окна-предупреждения нет: с файлами
   работает он сам и знает, когда выгрузка перестанет быть пробной. */
function cutUiTrialMenu(e){
 e.preventDefault();e.stopPropagation();cutUiMenuClose();
 const rows=['<div class="cut-menu-head">Sheet '+(+cutUi.sheet||1)+'</div>'],act=cutMenuAct(rows);
 act('Maver','',()=>cutUiTrialSave('maver'),'data-cut-trial-maver');
 act('Disai','',()=>cutUiTrialSave('disai'),'data-cut-trial-disai');
 const r=e.currentTarget.getBoundingClientRect();cutUiMenuShow(rows,r.left,r.bottom+4);
}
function cutUiTrialFail(machine,error){cutNotice=(machine==='disai'?'Disai':'Maver')+': '+error;render();}
function cutUiTrialDone(){if(cutNotice){cutNotice='';render();}}
function cutUiTrialFiles(machine){
 const p=cutTrialSheet(cutUi.batch,cutUi.glass,cutUi.sheet,machine);
 if(p.error)return p;
 let files;
 if(machine==='maver'){
  const iso=cutTrialMaver(p),bmp=cutTrialMaverBmp(p);
  if(iso.error||bmp.error)return {error:iso.error||bmp.error};
  files=[iso,bmp];
 }else{
  const dst=cutTrialDisai(p),sum=cutTrialDisaiSum(p);
  if(dst.error||sum.error)return {error:dst.error||sum.error};
  files=[dst,sum];
 }
 return {p,files};
}
/* Имя стола в конце папки (владелец, 24.09.2026: «папки»). Disai — папка
   проекта `.prjx` с тем же именем, что у файлов внутри. */
function cutUiTrialFolderName(p,machine){
 if(machine==='disai')return cutTrialDisaiBase(p)+'.prjx';
 const safe=v=>String(v||'unknown').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').replace(/\s+/g,'-').replace(/^-+|-+$/g,'').slice(0,60)||'unknown';
 return safe(p.batch)+'_'+safe(glassCodeLabel(p.sheet.glass))+'_'+cutTrialDate()+'_MAVER';
}
/* Браузер без выбора папки получает оба файла обычной загрузкой. */
function cutUiTrialDownload(machine,files){
 try{
  files.forEach(file=>{
   const url=URL.createObjectURL(new Blob([file.data],{type:file.mime})),a=document.createElement('a');
   a.href=url;a.download=file.name;
   document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  });
  cutUiTrialDone();
 }catch(e){cutUiTrialFail(machine,'files not created'+(e&&e.message?' ('+e.message+')':'')+'.');}
}
async function cutUiTrialSave(machine){
 const prepared=cutUiTrialFiles(machine);
 if(prepared.error){cutUiTrialFail(machine,prepared.error);return;}
 const {p,files}=prepared,folderName=cutUiTrialFolderName(p,machine);
 if(typeof window.showDirectoryPicker!=='function'){cutUiTrialDownload(machine,files);return;}
 try{
  const root=await window.showDirectoryPicker({id:'cut-machine',mode:'readwrite'});
  const dir=await root.getDirectoryHandle(folderName,{create:true});
  const existing=[];
  for(const file of files){
   try{await dir.getFileHandle(file.name);existing.push(file.name);}
   catch(e){if(e.name!=='NotFoundError')throw e;}
  }
  if(existing.length){cutUiTrialFail(machine,folderName+' already exists — nothing overwritten.');return;}
  for(const file of files){
   const handle=await dir.getFileHandle(file.name,{create:true}),writer=await handle.createWritable();
   try{await writer.write(file.data);await writer.close();}
   catch(e){await writer.abort().catch(()=>{});throw e;}
  }
  cutUiTrialDone();
 }catch(e){
  if(e.name==='AbortError')return;
  cutUiTrialFail(machine,'save failed'+(e&&e.message?' ('+e.message+')':'')+'. Check '+folderName+'.');
 }
}
/* Reset — листов раскладки больше нет, параметры открыты. Заблокированные
   листы остаются. */
function cutUiReset(number){
 const plan=cutPlanFor(number);if(!plan||plan.reset||cutBusy)return;
 const pre=cutResetPreview(number);
 const kept=plan.groups.reduce((n,g)=>n+g.sheets.filter(x=>x.locked).length,0);
 if(!confirm((pre.cut?pre.cut+' of '+pre.of+' glass in '+number+' already cut. ':'')+'Reset the optimization? Sheets are cleared'+(kept?', '+kept+' locked sheet'+(kept>1?'s stay':' stays'):'')+'.'+(pre.cancel.length?' Stock '+pre.cancel.join(', ')+' goes back to waste.':'')+(pre.keep.length?' Stock '+pre.keep.join(', ')+' stays (sheet cut).':'')))return;
 const r=cutPlanReset(number);cutNotice=r.error||'';cutInfo=null;cutWhat=null;cutUi.sheet=1;cutUi.sel='';render();
}
/* Размер листа прямо с экрана оптимизации: уходит в размеры цеха (Master
   Data → Cutting). Из блока «No sheet size» — сразу Build; из таблицы
   SHEETS — в параметры сброшенного раскроя. */
/* Свой размер листа — только этого батча и этого стекла (cutAddBatchSize);
   у «No sheet size» — каждому стеклу батча без размера. В Cut preview — так
   же, но размер живёт только в окне прикидки: базового размера на все стёкла
   у владельца нет (01.12.2026), листы — из поставки, склада и разовые. */
function cutUiAddSize(number,wId,hId,build,glass){
 const w=document.getElementById(wId),h=document.getElementById(hId);
 const plan=cutPlanFor(number),built=plan&&!plan.reset,est=cutEstIs(number);
 if(build&&built&&!est&&!confirm('Reset the optimization and build again?'+cutResetWarn(number)))return;
 /* Cut preview ничего не хранит: свой размер в собранной прикидке сбрасывает
    её сам, без вопроса — дальше галочки и Build (владелец 01.12.2026). */
 if(built&&(build||est))cutPlanReset(number);
 const b=est?{number,estimate:true}:glassBatchFind(number),list=glass?[glass]:b?cutNeedList(b,cutPlanFor(number)):[];
 let r={error:'No glass without a sheet size.'};
 for(const g of list){r=cutAddBatchSize(number,g,w?w.value:'',h?h.value:'');if(r.error)break;}
 if(r.error){cutNotice=r.error;render();return;}
 if(build)return cutUiBuild(number);
 cutNotice='';render();
}
function cutUiBatchSizeDrop(glass,key){cutUiRun(()=>cutRemoveBatchSize(cutUi.batch,glass,key));}
/* Стёкла батча, для которых не нашлось ни одного размера листа. */
function cutNeedList(b,plan,pieces){
 const pick=g=>plan&&plan.sheetPick&&plan.sheetPick[g]||null;
 return [...new Set((pieces||cutPiecesOf(b.number,plan&&plan.settings||{})).filter(p=>!p.off).map(p=>p.glass))].filter(g=>!cutStockFor(g,pick(g),undefined,b.number).length).sort();
}
function cutNeedSizes(b,plan,pieces){
 const need=cutNeedList(b,plan,pieces);
 if(!need.length)return '';
 return `<div class="cut-need" data-cut-need><span><b>No sheet size</b> · ${esc(need.join(', '))}</span>
  <input type="text" id="cutNeedW" placeholder="length" aria-label="Sheet length, in"> × <input type="text" id="cutNeedH" placeholder="width" aria-label="Sheet width, in">
  <button type="button" class="pri" data-cut-need-add ${onAct('click',cutUiAddSize,String(b.number??''),'cutNeedW','cutNeedH',true)}>Add and build</button></div>`;
}
/* Прикидка из Sales — только просмотр: стекло не выбирается и не двигается. */
function cutUiPreview(){return cutEstIs(cutUi.batch);}
/* Выделение строк списка, как в Perfect Cut (владелец, 4 октября 2026):
   Shift+клик — диапазон в показанном порядке (сортировка по Customer /
   Order ставит строки заказчика подряд), Cmd/Ctrl+клик — строка в выделение
   или из него. Выделенным приоритет ставится разом. Простой клик — одно
   стекло, как раньше. */
function cutPicks(){return cutUi.picks||(cutUi.picks=new Set());}
/* Порядок для Shift+клик — как строки стоят на экране (фильтр и сортировка движка Sales). */
function cutListOrder(){return [...document.querySelectorAll('[data-cut-list-results] tr[data-cut-list]')].map(tr=>tr.getAttribute('data-cut-list'));}
function cutUiPick(pieceId,e){
 if(cutUiPreview())return;
 const picks=cutPicks();
 if(e&&(e.shiftKey||e.metaKey||e.ctrlKey)){
  const list=cutListOrder(),a=list.indexOf(cutUi.anchor||cutUi.sel),b=list.indexOf(pieceId);
  if(!picks.size&&cutUi.sel)picks.add(cutUi.sel);
  if(e.shiftKey&&a>=0&&b>=0){if(!(e.metaKey||e.ctrlKey))picks.clear();list.slice(Math.min(a,b),Math.max(a,b)+1).forEach(id=>picks.add(id));}
  else{if(picks.has(pieceId))picks.delete(pieceId);else picks.add(pieceId);cutUi.anchor=pieceId;}
  cutUiPicksPaint();return;
 }
 picks.clear();cutUi.anchor=pieceId;
 const side=document.querySelector('.cut-side-scroll'),scroll=side&&side.scrollTop;
 cutUi.sel=cutUi.sel===pieceId?'':pieceId;
 const at=cutUi.sel&&cutFind(cutPlanFor(cutUi.batch)||{groups:[]},cutUi.sel);
 if(at){cutUi.glass=at.group.glass;cutUi.sheet=at.sheet.no;}
 const x=cutUiStripAt();render();
 const next=document.querySelector('.cut-side-scroll');if(next&&scroll!=null)next.scrollTop=scroll;
 if(at)cutUiStripShow(x);
}
function cutUiSheet(glass,no){cutUi.glass=glass;cutUi.sheet=+no;cutRepackNotice='';const x=cutUiStripAt();render();cutUiStripShow(x);}
/* Лента листов после перерисовки стоит, где стояла: render() пересоздаёт её с
   нуля, и раньше выбранный лист уезжал к правому краю (владелец 01.12.2026:
   «не должен скакать, выбрал и выбрал»). Двигается, только если выбранный
   лист за краем ленты (стрелки, первый/последний), и только сама лента —
   страница на месте. Раскрыть или свернуть группу — лента не двигается
   совсем (stay). */
function cutUiStripAt(){const st=document.querySelector('[data-cut-strip]');return st?st.scrollLeft:null;}
function cutUiStripShow(x,stay){
 const st=document.querySelector('[data-cut-strip]');if(!st)return;
 if(x!=null)st.scrollLeft=x;
 const on=!stay&&st.querySelector('.on');if(!on)return;
 const a=st.getBoundingClientRect(),b=on.getBoundingClientRect();
 if(b.left<a.left)st.scrollLeft-=a.left-b.left;else if(b.right>a.right)st.scrollLeft+=b.right-a.right;
}
function cutUiStep(glass,delta){
 const plan=cutPlanFor(cutUi.batch),g=plan&&plan.groups.find(x=>x.glass===glass);if(!g)return;
 const i=g.sheets.findIndex(x=>x.no===cutUi.sheet),next=g.sheets[Math.min(g.sheets.length-1,Math.max(0,i+delta))];
 if(next)cutUiSheet(glass,next.no);
}
function cutUiEdge(glass,last){
 const plan=cutPlanFor(cutUi.batch),g=plan&&plan.groups.find(x=>x.glass===glass);if(!g||!g.sheets.length)return;
 cutUiSheet(glass,g.sheets[last?g.sheets.length-1:0].no);
}
function cutUiRange(glass,first,last){
 const key=glass+'|'+first+'-'+last,open=cutUi.expanded||{};
 open[key]=!open[key];cutUi.expanded=open;const x=cutUiStripAt();render();cutUiStripShow(x,true);
}
function cutUiSizeGroup(glass){
 const plan=cutPlanFor(cutUi.batch),g=plan&&plan.groups.find(x=>x.glass===glass),selected=g&&g.sheets.find(s=>s.no===cutUi.sheet);
 const r=cutSheetSizeGroup(cutUi.batch,glass);cutNotice=r.error||'';
 if(r.ok&&selected)cutUi.sheet=selected.no;
 const x=cutUiStripAt();render();cutUiStripShow(x);
}
function cutUiSizeMove(glass,key,direction){
 const plan=cutPlanFor(cutUi.batch),g=plan&&plan.groups.find(x=>x.glass===glass),selected=g&&g.sheets.find(s=>s.no===cutUi.sheet);
 const r=cutSheetSizeMove(cutUi.batch,glass,key,direction);cutNotice=r.error||'';
 if(r.ok&&selected)cutUi.sheet=selected.no;
 const x=cutUiStripAt();render();cutUiStripShow(x);
}
function cutUiRun(fn){const r=fn();cutNotice=r&&r.error||'';cutInfo=null;render();}
/* Лист не режем — стёкла в новый батч. Решает человек, поэтому спрашиваем. */
function cutUiMoveSheet(glass,no,target){
 const at=cutSheetAt(cutUi.batch,glass,no);if(!at)return;
 if(!confirm('Move the '+at.s.pieces.length+' glass of sheet '+no+' to '+(target||'a new batch')+'? This sheet will not be cut in '+cutUi.batch+'.'))return;
 const r=cutMoveSheet(cutUi.batch,glass,no,target||'');cutNotice=r.error||'';
 cutInfo=r.ok?{text:'Sheet '+no+' · '+r.pieces+' glass → '+r.number+(r.added?' · sheet '+r.sheet:''),batch:r.number}:null;
 if(r.ok){cutUi.sheet=1;cutUi.sel='';}render();
}
/* Куда перенести лист: новый батч или открытый батч с тем же стеклом. */
function cutMoveItems(act,glass,no){
 act('Move sheet → new batch','',()=>cutUiMoveSheet(glass,no,''),'data-cut-menu="move-new"');
 cutMoveTargets(cutUi.batch,glass).slice(0,8).forEach(t=>act('Move sheet → '+t.number+' · '+t.pieces+' glass','',()=>cutUiMoveSheet(glass,no,t.number),'data-cut-menu-move="'+esc(t.number)+'"'));
}
function cutUiMoveMenu(e,glass,no){
 e.preventDefault();e.stopPropagation();cutUiMenuClose();
 const rows=[],act=cutMenuAct(rows);cutMoveItems(act,glass,no);
 const r=e.currentTarget.getBoundingClientRect();cutUiMenuShow(rows,r.left,r.bottom+4);
}
/* Стёкла с полки «Not on a sheet» — в To batch или в другой батч. */
function cutUiLooseDone(r,text,batch){
 cutNotice=r.error||'';cutInfo=r.ok?{text,batch}:null;
 if(r.ok){cutPicks().clear();cutUi.sel='';}render();
}
function cutUiLooseBack(ids){
 if(!confirm('Send '+ids.length+' glass back to To batch?'))return;
 const r=cutLooseBack(cutUi.batch,ids);cutUiLooseDone(r,r.pieces+' glass → To batch','');
}
function cutUiLooseMove(ids,target){
 if(!confirm('Move '+ids.length+' glass to '+(target||'a new batch')+'?'))return;
 const r=cutLooseMove(cutUi.batch,ids,target);cutUiLooseDone(r,r.pieces+' glass → '+r.number,r.number);
}
function cutUiSheetDelete(glass,no){
 const at=cutSheetAt(cutUi.batch,glass,no);if(!at)return;
 const n=at.s.pieces.length,st=(at.s.stock||[]).map(x=>x.id);
 if(!confirm('Delete sheet '+no+'?'+(n?' Its '+n+' glass go to "Not on a sheet".':'')+(st.length?' Stock '+st.join(', ')+' goes back to waste.':'')))return;
 cutUi.sel='';cutUiRun(()=>cutSheetDelete(cutUi.batch,glass,no));
 const g=(cutPlanFor(cutUi.batch)||{groups:[]}).groups.find(x=>x.glass===glass);
 if(g){cutUi.sheet=Math.max(1,Math.min(+no,g.sheets.length));render();}
}
function cutUiSheetAdd(glass,no,key){
 const r=cutSheetAdd(cutUi.batch,glass,no,key);cutNotice=r.error||'';cutInfo=null;
 if(r.ok){cutUi.glass=glass;cutUi.sheet=r.sheet;cutUi.sel='';}
 render();
}
/* + Sheet ▾: какой пустой лист добавить — размеры таблицы Sheets и отмеченные
   куски S-, которых ещё нет на листах; From stock… открывает блок кусков. */
function cutUiSheetAddMenu(e,glass,no){
 e.preventDefault();e.stopPropagation();cutUiMenuClose();
 const plan=cutPlanFor(cutUi.batch),g=plan&&plan.groups.find(x=>x.glass===glass);if(!g)return;
 const rows=[],act=cutMenuAct(rows),used=k=>g.sheets.filter(s=>cutSheetKey(s.size||g.sheet)===k).length;
 const list=cutStockFor(glass,plan.sheetPick&&plan.sheetPick[glass],g.mm,cutUi.batch).filter(r=>!r.stock||!used(r.key));
 rows.push('<div class="cut-menu-head">Add an empty sheet</div>');
 list.forEach(r=>{const z=cutSizeOf(r),real=r.inset?{w:r.w+2*r.inset,h:r.h+2*r.inset}:z,left=r.limit?r.limit-used(r.key):null;
  if(left!=null&&left<=0)return;
  act((r.stock?r.key+' · ':'')+frac16(cutRound(real.w))+' × '+frac16(cutRound(real.h))+(r.base?' · '+r.key.split('#')[1]:'')+(left!=null&&!r.stock?' · '+left+' left':''),'',()=>cutUiSheetAdd(glass,no,r.key),'data-cut-sheet-add-key="'+esc(r.key)+'"');});
 if(!list.length)rows.push('<div class="cut-menu-sub">Tick a sheet in Sheets</div>');
 const rack=cutStockPieces(glass,g.mm,cutUi.batch).filter(r=>!list.some(x=>x.key===r.key)&&!used(r.key));
 if(rack.length)act('From stock… · '+rack.length,'',()=>{cutUi.rackOpen=true;render();const el=document.querySelector('[data-cut-rack]');if(el)el.scrollIntoView({block:'center'});},'data-cut-sheet-add-rack');
 const r=e.currentTarget.getBoundingClientRect();cutUiMenuShow(rows,r.left,r.bottom+4);
}
/* Build the rest: готовые листы стоят, стёкла без листа — на отмеченные
   размеры и куски S- (владелец, 18.11.2026). */
function cutUiBuildRest(number){
 cutInfo=null;cutWhat=null;
 const before=(cutPlanFor(number)||{groups:[]}).groups.find(g=>g.glass===cutUi.glass),n=before?before.sheets.length:0;
 return cutUiSteps(number,cutPlanRestSteps(number),'Building the rest',r=>{
  cutNotice=r&&r.error||'';
  const g=r&&r.plan&&r.plan.groups.find(x=>x.glass===cutUi.glass);
  if(g&&cutUi.batch===number&&g.sheets.length>n){cutUi.sheet=n+1;cutUi.sel='';}
 });
}
/* Rebuild sheets: снять листы с ушедшим стеклом и сразу собрать их заново (cutPlanDropGone). */
function cutUiRebuild(number){
 const r=cutPlanDropGone(number);cutUi.sheet=1;cutUi.sel='';
 if(r.error||!r.left){cutNotice=r.error||'';render();return;}
 return cutUiBuildRest(number);
}
/* Блок «Offcuts on the rack»: открыт / поиск / только подходящие / все. */
function cutUiRack(field,value){cutUi['rack'+field]=value;render();}
/* Размеры блоков экрана раскроя перетаскиванием (владелец, 18.11.2026:
   «ширины и высоты блоков: блок со стёклами в очереди, блок оффката и нового
   стока»): ширина и высота списка стёкол, высота таблицы остатков и блока
   кусков со стеллажа. Свои у этого браузера, как ширины колонок; двойной
   клик по ручке — как было. */
/* sheet — высота листа (было 42vh: «лист оптимизации занимает так мало места
   по сравнению с отведённой ему шириной», владелец, 18.11.2026). */
const CUT_SIZE_KEY='glass_erp_cut_sizes_v1',CUT_SIZE_LIM={side:[280,1400],sideH:[240,4000],off:[100,3000],rack:[100,3000],sheet:[200,3000]};
function cutSizes(){try{const v=JSON.parse(localStorage.getItem(CUT_SIZE_KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch(e){return {};}}
function cutSize(k){const v=+cutSizes()[k],lim=CUT_SIZE_LIM[k];return lim&&Number.isFinite(v)&&v>0?Math.max(lim[0],Math.min(lim[1],Math.round(v))):0;}
function cutSizeSave(k,v){const s=cutSizes();if(v)s[k]=Math.round(v);else delete s[k];try{localStorage.setItem(CUT_SIZE_KEY,JSON.stringify(s));}catch(e){}}
/* Стиль блока по сохранённому размеру: то же и при перетаскивании, без перерисовки. */
function cutSizeStyle(k,v){
 v=v==null?cutSize(k):v;if(!v)return '';
 return k==='side'?`--cut-cols:${v}px minmax(0,1fr)`:k==='sideH'?`height:${v}px;align-self:start`:k==='sheet'?`--cut-sheet-h:${v}px`:`max-height:${v}px`;
}
function cutSizeEl(k){return document.querySelector(k==='side'?'.cut-grid':k==='sideH'?'.cut-side':k==='off'?'.cut-offcuts-scroll':k==='sheet'?'.cut-paper':'[data-cut-rack-scroll]');}
function cutGrip(k){return `<div class="cut-grip cut-grip-${k==='side'?'x':'y'}" data-cut-grip="${k}" title="Drag to resize · double-click for the default" ${onAct('pointerdown',cutUiGripDown,EVENT,k)} ${onAct('dblclick',cutUiGripReset,k)}></div>`;}
function cutUiGripDown(e,k){
 const el=cutSizeEl(k),box=k==='side'?document.querySelector('.cut-side'):k==='sheet'?el&&el.querySelector('.cut-svg'):el;if(!el||!box||e.button)return;e.preventDefault();
 const x=k==='side',r=box.getBoundingClientRect(),start=x?e.clientX:e.clientY,from=x?r.width:r.height,[lo,hi]=CUT_SIZE_LIM[k],grip=e.currentTarget;
 let now=from;
 const move=ev=>{now=Math.max(lo,Math.min(hi,from+(x?ev.clientX:ev.clientY)-start));
  if(k==='side')el.style.setProperty('--cut-cols',now+'px minmax(0,1fr)');else if(k==='sheet')el.style.setProperty('--cut-sheet-h',now+'px');else if(k==='sideH'){el.style.height=now+'px';el.style.alignSelf='start';}else el.style.maxHeight=now+'px';};
 const up=()=>{['pointermove','pointerup','pointercancel'].forEach((t,i)=>grip.removeEventListener(t,i?up:move));grip.classList.remove('on');if(Math.abs(now-from)>=1)cutSizeSave(k,now);};
 try{grip.setPointerCapture(e.pointerId);}catch(err){}
 grip.classList.add('on');grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',up);grip.addEventListener('pointercancel',up);
}
function cutUiGripReset(k){cutSizeSave(k,0);render();}
/* Сортировка кусков кликом по заголовку: тот же — в обратную сторону;
   Size и ft² начинают с крупных, Stock и From — по порядку. */
function cutUiRackSort(by){
 const now=cutUi.rackSort||{by:'size',dir:-1};
 cutUi.rackSort=now.by===by?{by,dir:-now.dir}:{by,dir:by==='size'||by==='ft2'?-1:1};render();
}
/* Лист на весь экран: меню и шапки прячутся, пока открыт раскрой. Отдельная
   вкладка опаснее: данные в одном хранилище браузера, две вкладки затёрли бы
   правки друг друга. */
let cutFull=true;
function cutUiFull(on){cutFull=typeof on==='boolean'?on:!cutFull;document.body.classList.toggle('cut-full',cutFull);render();}
/* Второй лист того же размера — для оверсайза, без Trim и Border. */
/* Убрать размер листа совсем — размеры цеха копятся от опечаток, и убирать их
   приходилось в Master Data. Владелец, 21 сентября 2026: «удалить эту
   вакханалию невозможно». Размер из поставок стекла не трогаем — он придёт
   обратно, и размер, на котором уже лежат листы, тоже. */
function cutUiSizeDrop(key){
 if(!confirm('Delete the sheet size '+key+' everywhere?'))return;
 const r=cutShopSizeRemove(key);
 if(r.error){cutNotice=r.error;render();return;}
 const d=cutPlanEditable(cutUi.batch);if(!d.error)cutPlanRedraft(cutUi.batch);
 cutNotice=d.error||'';render();
}
function cutUiSameSize(glass,key){cutUiRun(()=>cutAddSameSize(cutUi.batch,glass,key));}
function cutUiSameSizeRemove(glass,key){cutUiRun(()=>cutRemoveSameSize(cutUi.batch,glass,key));}
/* Стекло больше листа: тот же лист без Trim и Border — сброс, строка
   размера и Build одним нажатием. */
function cutUiOverSize(glass,key){
 const n=cutUi.batch,plan=cutPlanFor(n);
 if(plan&&!plan.reset){if(!confirm('Reset the optimization and build again with this sheet?'+cutResetWarn(n)))return;cutPlanReset(n);}
 const r=cutAddSameSize(n,glass,key);if(r.error){cutNotice=r.error;render();return;}
 cutUiBuild(n);
}
function cutUiOpenBatch(number){cutInfo=null;glassBatchOpen(number);glassBatchDetailTab='optimization';render();}
function cutUiRotate(step){cutUiRun(()=>cutPieceRotate(cutUi.batch,cutUi.sel,step));}
/* Узорное стекло: все такие же — поперёк или обратно, непорезанные листы раскладываются заново. */
function cutUiAcross(ids){
 const number=cutUi.batch,plan=cutPlanFor(number),warn=plan&&!plan.reset&&!cutEstIs(number)?cutResetWarn(number):'';
 if(warn&&!confirm('Rotate and lay the sheets again?'+warn))return;
 const r=cutAcrossSet(number,ids);if(r.error){cutNotice=r.error;return render();}
 return cutUiBuild(number);
}
function cutUiTake(){cutUiRun(()=>cutPieceTake(cutUi.batch,cutUi.sel));}
function cutUiLock(){cutUiRun(()=>cutPieceLock(cutUi.batch,cutUi.sel));}
/* Склад листов и параметры — только в сброшенном раскрое; Build — кнопкой. */
function cutUiStock(glass,key,field,value){cutUiRun(()=>cutSetStock(cutUi.batch,glass,key,field,value));}
function cutUiParam(glass,field,value){cutUiRun(()=>cutSetParam(cutUi.batch,glass,field,value));}
function cutUiResetParams(glass){cutUiRun(()=>cutResetParams(cutUi.batch,glass));}
function cutUiSheetLock(){cutUiRun(()=>cutSheetLock(cutUi.batch,cutUi.glass,cutUi.sheet));}
/* Клик по линии реза — перевернуть её; кнопка на листе — сложить лист заново
   сквозными резами. */
function cutUiFlipCut(glass,no,key){cutUiRun(()=>cutFlipCut(cutUi.batch,glass,no,key));}
function cutUiRepack(glass,no){
 const r=cutSheetRepack(cutUi.batch,glass,no);
 cutNotice=r.error||'';cutRepackNotice=r.error||'';cutInfo=null;render();
}
/* В сток: номер S-… и запись. Стикер не печатается сразу — он идёт вместе со
   стикерами листа (печать «By sheet»); перепечатать — кнопкой в таблице. */
function cutUiStockDone(r){cutNotice=r&&(r.error||r.warn)||'';render();}
function cutUiStockTake(glass,no,i){cutUi.glass=glass;cutUi.sheet=+no;cutUiStockDone(cutStockTake(cutUi.batch,glass,no,i));}
function cutUiStockSplit(glass,no,i,axis,inputId){
 const el=document.getElementById(inputId);
 cutUi.glass=glass;cutUi.sheet=+no;cutUiStockDone(cutStockSplit(cutUi.batch,glass,no,i,axis,el?el.value:''));
}
/* Split одним резом: видно, какой кусок уйдёт в сток — вписанная сторона ×
   вторая сторона остатка целиком. */
function cutSplitForm(glass,no,i,o,pre,menu){
 const btn=(axis,id)=>menu?'':`<button type="button" data-cut-split-${axis} ${onAct('click',cutUiStockSplit,String(glass??''),no,i,String(axis),String(id))}>Cut</button>`;
 const L=pre+'L',W=pre+'W';
 return {L,W,html:`<span class="cut-split-row"><input type="text" id="${L}" placeholder="length" aria-label="Length to stock, in" ${onAct('keydown',cutUiStockSplitKey,EVENT,String(glass??''),no,i,'length',String(L))}> × ${esc(frac16(o.h))}″ ${btn('length',L)}</span>
  <span class="cut-split-row">${esc(frac16(o.w))}″ × <input type="text" id="${W}" placeholder="width" aria-label="Width to stock, in" ${onAct('keydown',cutUiStockSplitKey,EVENT,String(glass??''),no,i,'width',String(W))}> ${btn('width',W)}</span>`};
}
function cutUiStockCancel(id){if(!confirm('Put '+id+' back to waste?'))return;cutUiRun(()=>cutStockCancel(cutUi.batch,id));}
function cutUiPrintDrawing(id){const b=glassBatchFind(cutUi.batch);if(b)batchDrawingsPrint(b.number,stkBatchJobs(b,[id],'sheet'));}
/* Enter в поле Split — то же, что кнопка Cut рядом. */
function cutUiStockSplitKey(ev,glass,no,i,axis,inputId){if(ev.key==='Enter')cutUiStockSplit(glass,no,i,axis,inputId);}
/* Enter в поле меню — нажать кнопку меню (Cut, Set). */
function cutUiEnterClick(ev,sel){if(ev.key==='Enter')document.querySelector(sel).click();}
function cutUiStockUse(glass,key,checked){cutUiStock(glass,key,'off',!checked);}
function cutUiStockPrint(ids){if(ids.length&&typeof stkPrintStock==='function')stkPrintStock(ids);}
/* Приоритеты ставят пачкой по многу стёкол, а каждая правка перерисовывает
   экран: список уезжал в начало и поле теряло фокус. Владелец, 21 сентября
   2026: «после смены одного приоритета всё скачет». Поэтому запоминаем место
   прокрутки и поле, и возвращаемся туда же — можно идти вниз по списку. */
function cutUiKeepSpot(fn){
 const el=document.activeElement;
 const row=el&&el.closest&&el.closest('[data-cut-list]'),id=row&&row.dataset.cutList;
 const same=el&&el.matches&&el.matches('[data-cut-priority]');
 const box=document.querySelector('.cut-side-scroll'),top=box?box.scrollTop:0;
 fn();
 const back=document.querySelector('.cut-side-scroll');if(back)back.scrollTop=top;
 if(id&&same){const q=document.querySelector('[data-cut-list="'+id+'"] [data-cut-priority]');
  if(q){q.focus();if(q.select)q.select();}}
}
function cutUiSet(pieceId,field,value){cutUiKeepSpot(()=>cutUiRun(()=>cutSetting(cutUi.batch,pieceId,field,value)));}
/* Выделение перекрашивается без перерисовки экрана: в батче на 240 листов
   экран рисуется ~1,5 с. */
function cutUiPicksPaint(){
 const picks=cutPicks();document.querySelectorAll('[data-cut-list]').forEach(tr=>tr.classList.toggle('pick',picks.has(tr.dataset.cutList)));
 const bar=document.querySelector('[data-cut-bulk]');if(bar){bar.hidden=picks.size<2||!!(cutListCtx&&cutListCtx.lock);const n=bar.querySelector('[data-cut-bulk-n]');if(n)n.textContent=picks.size+' selected';}
}
function cutUiPicksClear(){const picks=cutPicks();if(!picks.size)return false;picks.clear();cutUiPicksPaint();return true;}
/* Приоритет в строке выделения — всем выделенным; вне выделения — одному. */
function cutUiSetOn(pieceId,checked){cutUiSet(pieceId,'off',!checked);}
/* Shift+клик по строке выбирает диапазон — без выделения текста. */
function cutUiShiftDown(ev){if(ev.shiftKey)ev.preventDefault();}
function cutUiPrioInput(pieceId,value){cutUiPrio(pieceId,value||0);}
function cutUiPrioPicks(value){cutUiPrioIds([...cutPicks()],value||0);}
function cutUiPrioIds(ids,value){if(ids.length)cutUiKeepSpot(()=>cutUiRun(()=>cutSettingMany(cutUi.batch,ids,'priority',value)));}
function cutUiPrio(pieceId,value){const picks=cutPicks();cutUiPrioIds(picks.size>1&&picks.has(pieceId)?[...picks]:[pieceId],value);}
/* Поля Pri — текст с цифровой клавиатурой, не number: у узкого числового поля
   щелчок попадал на стрелку и менял число на 1, а колесо мыши над полем в
   фокусе меняло его при прокрутке списка — и уходило всем выделенным
   (проверка 4 октября 2026). Не число 0–10 — «нет приоритета» (cutPriority).
   Ctrl+V в Pri — сразу, как в Perfect Cut: ввёл 10, Ctrl+C, выделил, Ctrl+V.
   Без pieceId — полоса «N selected». */
function cutUiPrioPaste(e,pieceId){
 const raw=String((e.clipboardData||window.clipboardData).getData('text')||'').trim();
 if(raw!==''&&!/^\d{1,2}$/.test(raw))return;
 e.preventDefault();if(pieceId)cutUiPrio(pieceId,raw);else cutUiPrioIds([...cutPicks()],raw);
}
/* Сортировка списка стёкол: по клику на заголовок, второй клик — наоборот.
   «Нельзя отфильтровать или отсортировать столбики» (владелец, 21 сентября). */
function cutUiSort(by){
 const now=cutUi.sort&&cutUi.sort.by===by?cutUi.sort:null;
 cutUi.sort=now&&now.dir>0?{by,dir:-1}:now?null:{by,dir:1};
 render();
}
function cutSortPieces(list,at){
 const s=cutUi.sort;if(!s)return list;
 const place=p=>{const a=at(p.piece);return a?a.sheet.no*1000+a.index:1e9;};
 const key={piece:p=>p.piece,size:p=>p.w*p.h,order:p=>p.order+' '+p.line,
  customer:p=>p.customer||'',pri:p=>cutPrioRank(p.priority),sheet:place}[s.by];
 if(!key)return list;
 return list.slice().sort((a,b)=>{const x=key(a),y=key(b);
  const d=typeof x==='string'?x.localeCompare(y):x-y;
  return (d||a.piece.localeCompare(b.piece))*s.dir;});
}
function cutUiDragStart(e,pieceId){
 if(cutUiPreview()){e.preventDefault();return;}
 cutUi.drag=pieceId;cutUi.sel=pieceId;cutUi.dropBox=null;
 /* Размер детали — один раз на весь перенос, а не на каждое движение мыши. */
 const plan=cutPlanFor(cutUi.batch),at=plan&&cutFind(plan,pieceId),src=plan&&cutPiecesOf(cutUi.batch,plan.settings||{}).find(p=>p.piece===pieceId);
 cutUi.dragDim=at?{w:at.piece.w,h:at.piece.h,shape:!!at.piece.shape}:src?(cutFollows(src,cutGroupParams(plan.groups.find(g=>g.glass===src.glass&&g.mm===src.mm)||{mm:src.mm,sheet:{w:0,h:0}}))&&src.lay?{w:src.h,h:src.w,shape:!!src.shape}:{w:src.w,h:src.h,shape:!!src.shape}):null;
 try{e.dataTransfer.setData('text/plain',pieceId);e.dataTransfer.effectAllowed='move';}catch(x){}
}
/* ------------------------------ Мышь на листе ------------------------------
   Владелец, 18 сентября 2026: «интерфейс не сильно подстроен на работу с
   мышкой». Нужно: заблокировать лайаут и стекло, повернуть стекло левой
   кнопкой, вынести стекло с листа и занести обратно. Поэтому:
   - стекло тащится прямо по листу; тень показывает, куда ляжет (синяя —
     можно, красная — занято), и липнет к линиям листа и к соседям;
   - бросить стекло на вкладку листа — перенос на тот лист, в список — снять;
   - клик по стеклу выбирает (и по подписи тоже), двойной клик или ⟲ —
     поворот; клик по пустому месту снимает выбор;
   - правая кнопка — меню; клавиши R, Delete, L, Esc;
   - наведение подсвечивает стекло и на листе, и в списке. */
let cutDrag=null,cutClick={id:'',t:0};
/* Экранная точка → дюймы: X от нуля, Y от верха листа (yTop) и высота листа. */
function cutUiSvgInches(svg,cx,cy){
 const m=svg&&svg.getScreenCTM&&svg.getScreenCTM();if(!m)return null;
 const pt=svg.createSVGPoint();pt.x=cx;pt.y=cy;const u=pt.matrixTransform(m.inverse()),S=+svg.dataset.cutScale||1;
 return {x:u.x/S,yTop:u.y/S,sh:+svg.dataset.cutSh||0};
}
function cutUiCtx(glass,no){
 const plan=cutPlanFor(cutUi.batch),g=plan&&plan.groups.find(x=>x.glass===glass),sheet=g&&g.sheets.find(x=>x.no===+no);
 if(!sheet)return null;
 const params=cutGroupParams(g,sheet.size);
 return {plan,g,sheet,params,u:cutUsable(sheet.size||g.sheet,params)};
}
/* Угол детали липнет к линиям листа и краям соседей ближе 1 1/2″ — точно,
   у стекла из DXF край не на сетке; вдали от них — сетка 1/16″. */
function cutUiSnap(ctx,id,x,y,w,h){
 const tol=1.5,xs=[ctx.u.x0,ctx.u.x1-w],ys=[ctx.u.y0,ctx.u.y1-h];
 ctx.sheet.pieces.forEach(q=>{if(q.piece!==id){xs.push(q.x+q.w,q.x-w,q.x);ys.push(q.y+q.h,q.y-h,q.y);}});
 const near=(v,list)=>{let best=null,d=tol;list.forEach(t=>{if(Math.abs(t-v)<=d){d=Math.abs(t-v);best=t;}});return best===null?cutGrid16(v):cutRound(best);};
 return {x:near(x,xs),y:near(y,ys)};
}
function cutUiGhost(svg,box,ok){
 let r=svg&&svg.querySelector('[data-cut-ghost]');
 if(!box){if(r)r.remove();return;}
 if(!r){r=document.createElementNS('http://www.w3.org/2000/svg','rect');r.setAttribute('data-cut-ghost','');r.setAttribute('pointer-events','none');svg.appendChild(r);}
 const S=+svg.dataset.cutScale,sh=+svg.dataset.cutSh;
 r.setAttribute('x',(box.x*S).toFixed(1));r.setAttribute('y',((sh-box.y-box.h)*S).toFixed(1));
 r.setAttribute('width',(box.w*S).toFixed(1));r.setAttribute('height',(box.h*S).toFixed(1));
 r.setAttribute('fill',ok?'rgba(31,111,159,.16)':'rgba(217,45,32,.16)');r.setAttribute('stroke',ok?'#1f6f9f':'#d92d20');r.setAttribute('stroke-width','1.5');
 r.setAttribute('data-ok',ok?'1':'0');
}
/* Куда бросят: вкладка листа или список стёкол — подсветить. */
function cutUiHot(el){
 document.querySelectorAll('.cut-hot').forEach(x=>x.classList.remove('cut-hot'));
 const t=el&&el.closest&&(el.closest('[data-cut-tab]')||el.closest('.cut-side'));if(t)t.classList.add('cut-hot');
}
function cutUiHover(id){
 document.querySelectorAll('.cut-hl').forEach(x=>x.classList.remove('cut-hl'));
 if(!id)return;
 document.querySelectorAll('[data-cut-piece="'+CSS.escape(id)+'"],[data-cut-list="'+CSS.escape(id)+'"]').forEach(x=>x.classList.add('cut-hl'));
}
function cutUiOver(e){const g=e.target&&e.target.closest&&e.target.closest('[data-cut-piece]');if(!cutDrag)cutUiHover(g?g.dataset.cutPiece:'');}
function cutUiRevealSelected(){
 const side=document.querySelector('.cut-side-scroll'),row=cutUi.sel&&document.querySelector('[data-cut-list="'+CSS.escape(cutUi.sel)+'"]');
 if(!side||!row)return;
 row.classList.add('cut-hl');
 const box=side.getBoundingClientRect(),place=row.getBoundingClientRect();
 if(place.top<box.top+18||place.bottom>box.bottom-12)side.scrollTop+=place.top-box.top-18;
}
function cutUiDown(e,glass,no){
 if(e.button!==0||cutUiPreview())return;
 cutUiMenuClose();
 const svg=e.currentTarget.querySelector('svg');if(!svg)return;
 const t=e.target,rot=t.closest&&t.closest('[data-cut-rot-handle]');
 if(rot){e.preventDefault();cutUi.sel=rot.dataset.cutRotHandle;cutUiRotate();return;}
 /* Линия реза: клик переворачивает её по горизонтали или вертикали. */
 const cl=t.closest&&t.closest('[data-cut-line]');
 if(cl){e.preventDefault();cutUi.glass=glass;cutUi.sheet=+no;cutUiFlipCut(glass,+no,cl.dataset.cutLine);return;}
 const g=t.closest&&t.closest('[data-cut-piece]'),id=g?g.dataset.cutPiece:'',pt=cutUiSvgInches(svg,e.clientX,e.clientY);if(!pt)return;
 const d={id,glass,no:+no,svg,sx:e.clientX,sy:e.clientY,moving:false};
 if(id){
  e.preventDefault();
  const ctx=cutUiCtx(glass,no),p=ctx&&ctx.sheet.pieces.find(x=>x.piece===id);
  if(p){d.ctx=ctx;d.p=p;d.dx=pt.x-p.x;d.dy=(pt.sh-pt.yTop)-p.y;}
 }
 cutDrag=d;
 window.addEventListener('pointermove',cutUiMove);
 window.addEventListener('pointerup',cutUiUp);
}
function cutUiMove(e){
 const d=cutDrag;if(!d||!d.p||d.ctx.sheet.locked||d.p.locked)return;
 if(!d.moving&&Math.hypot(e.clientX-d.sx,e.clientY-d.sy)<5)return;
 if(!d.moving){
  d.moving=true;document.body.classList.add('cut-dragging');
  const el=d.svg.querySelector('[data-cut-piece="'+CSS.escape(d.id)+'"]');if(el)el.classList.add('cut-drag-src');
 }
 const over=document.elementFromPoint(e.clientX,e.clientY);
 if(!(over&&(over===d.svg||d.svg.contains(over)))){cutUiGhost(d.svg,null);d.box=null;cutUiHot(over);return;}
 cutUiHot(null);
 const pt=cutUiSvgInches(d.svg,e.clientX,e.clientY);if(!pt)return;
 const s=cutUiSnap(d.ctx,d.id,pt.x-d.dx,(pt.sh-pt.yTop)-d.dy,d.p.w,d.p.h),box={x:s.x,y:s.y,w:d.p.w,h:d.p.h};
 d.box=box;d.ok=!cutRoom(d.ctx.g,d.ctx.sheet,box,d.ctx.params,d.id,d.p);cutUiGhost(d.svg,box,d.ok);
}
function cutUiUp(e){
 window.removeEventListener('pointermove',cutUiMove);window.removeEventListener('pointerup',cutUiUp);
 const d=cutDrag;cutDrag=null;document.body.classList.remove('cut-dragging');if(!d)return;
 if(d.moving){
  cutUiGhost(d.svg,null);cutUiHot(null);
  const over=document.elementFromPoint(e.clientX,e.clientY),tab=over&&over.closest&&over.closest('[data-cut-tab]'),side=over&&over.closest&&over.closest('.cut-side');
  cutUi.sel=d.id;
  if(tab){const to=+tab.dataset.cutTab;cutUi.sheet=to;return cutUiRun(()=>cutPieceAuto(cutUi.batch,d.id,to));}
  if(side)return cutUiRun(()=>cutPieceTake(cutUi.batch,d.id));
  if(d.box)return cutUiRun(()=>cutPiecePlace(cutUi.batch,d.id,d.no,d.box.x,d.box.y));
  return render();
 }
 /* Клик: по стеклу — выбрать, второй клик по нему же — повернуть; по пустому
    месту — снять выбор. Двойной клик ловим сами: после первого клика экран
    перерисован, и браузерный dblclick не доходит. */
 if(d.id){
  const now=Date.now(),twice=cutClick.id===d.id&&now-cutClick.t<450;
  cutClick=twice?{id:'',t:0}:{id:d.id,t:now};
  cutUi.sel=d.id;cutUi.glass=d.glass;cutUi.sheet=d.no;
  if(twice)return cutUiRotate();
  render();cutUiRevealSelected();return;
 }
 if(cutUi.sel){cutUi.sel='';render();}
}
/* Бросок из списка: тень под курсором, деталь центром к курсору. */
function cutUiDragOver(e,glass,no){
 e.preventDefault();
 const dim=cutUi.drag&&cutUi.dragDim,svg=e.currentTarget.querySelector('svg'),ctx=dim&&cutUiCtx(glass,no);
 if(!ctx||!svg)return;
 const pt=cutUiSvgInches(svg,e.clientX,e.clientY);if(!pt)return;
 const s=cutUiSnap(ctx,cutUi.drag,pt.x-dim.w/2,(pt.sh-pt.yTop)-dim.h/2,dim.w,dim.h),box={x:s.x,y:s.y,w:dim.w,h:dim.h};
 const ok=!cutRoom(ctx.g,ctx.sheet,box,ctx.params,cutUi.drag,dim);
 cutUi.dropBox=box;cutUiGhost(svg,box,ok);
}
function cutUiDragLeave(e){if(!e.currentTarget.contains(e.relatedTarget))cutUiGhost(e.currentTarget.querySelector('svg'),null);}
function cutUiDrop(e,glass,no){
 e.preventDefault();const id=cutUi.drag,box=cutUi.dropBox;cutUi.drag='';cutUi.dropBox=null;
 cutUiGhost(e.currentTarget.querySelector('svg'),null);if(!id)return;
 cutUi.sel=id;cutUi.glass=glass;cutUi.sheet=+no;
 cutUiRun(()=>box?cutPiecePlace(cutUi.batch,id,no,box.x,box.y):cutPieceAuto(cutUi.batch,id,no));
}
/* Правая кнопка: меню стекла, остатка или листа. */
let cutMenuActs=[];
function cutUiMenuClose(){const m=document.getElementById('cutMenu');if(m){m.remove();cutMenuActs=[];return true;}return false;}
function cutUiMenuDo(i){const fn=cutMenuActs[i];if(fn)fn();cutUiMenuClose();}
function cutMenuAct(rows){return (label,key,fn,attr)=>{cutMenuActs.push(fn);rows.push(`<button type="button" ${attr||''} ${onAct('click',cutUiMenuDo,cutMenuActs.length-1)}><span>${esc(label)}</span>${key?`<kbd>${key}</kbd>`:''}</button>`);};}
function cutUiMenuShow(rows,x,y){
 const m=document.createElement('div');m.id='cutMenu';m.className='cut-menu';m.setAttribute('role','menu');m.innerHTML=rows.join('');
 document.body.appendChild(m);
 const w=m.offsetWidth,h=m.offsetHeight;
 m.style.left=Math.max(4,Math.min(x,window.innerWidth-w-4))+'px';m.style.top=Math.max(4,Math.min(y,window.innerHeight-h-4))+'px';
}
function cutUiMenu(e,glass,no){
 e.preventDefault();cutUiMenuClose();if(cutUiPreview())return;
 const ctx=cutUiCtx(glass,no);if(!ctx)return;
 const t=e.target,g=t.closest&&t.closest('[data-cut-piece]'),off=t.closest&&t.closest('[data-cut-offcut]'),stk=t.closest&&t.closest('[data-cut-stock]');
 const rows=[],act=cutMenuAct(rows);
 cutUi.glass=glass;cutUi.sheet=+no;
 if(g){
  const id=g.dataset.cutPiece,p=ctx.sheet.pieces.find(x=>x.piece===id);
  /* Выбор переходит на это стекло — полоса действий и подсветка про него же. */
  if(cutUi.sel!==id){cutUi.sel=id;render();}
  rows.push(`<div class="cut-menu-head">${esc(id)}${p?' · '+esc(frac16(p.w))+' × '+esc(frac16(p.h))+'″':''}</div>`);
  act('Rotate 90°','R',()=>cutUiRotate(),'data-cut-menu="rotate"');
  const same=cutSameSize(cutUi.batch,id),like=same.length?(cutPieceTurn(p)%2?[p.h,p.w]:[p.w,p.h]):null;
  if(same.length>1)act('Rotate all '+frac16(like[0])+' × '+frac16(like[1])+' · ×'+same.length,'',()=>cutUiAcross(same),'data-cut-menu="rotate-all"');
  if(p&&p.shape)act('Rotate 180°','⇧R',()=>cutUiRotate(2),'data-cut-menu="rotate-180"');
  act('Take off the sheet','Del',()=>cutUiTake(),'data-cut-menu="take"');
  act(p&&p.locked?'Unlock glass':'Lock glass','L',()=>cutUiLock(),'data-cut-menu="lock"');
  /* Перепечатка одного стекла — без окна (владелец, 4 октября 2026). */
  act('Print sticker','',()=>stkPrintPieces(cutUi.batch,[id]),'data-cut-menu="print-sticker"');
  act('Print drawing','',()=>cutUiPrintDrawing(id),'data-cut-menu="print-drawing"');
  const others=ctx.g.sheets.filter(x=>x.no!==ctx.sheet.no&&!x.locked);
  if(others.length){
   rows.push('<div class="cut-menu-sub">Move to sheet</div><div class="cut-menu-sheets">');
   others.forEach(x=>act(String(x.no),'',()=>{cutUi.sheet=x.no;cutUiRun(()=>cutPieceAuto(cutUi.batch,id,x.no));},'data-cut-menu-sheet="'+x.no+'"'));
   rows.push('</div>');
  }
 }else if(stk){
  const id=stk.dataset.cutStock,x=(ctx.sheet.stock||[]).find(q=>q.id===id);
  rows.push(`<div class="cut-menu-head">${esc(id)}${x?' · '+esc(frac16(x.w))+' × '+esc(frac16(x.h))+'″':''}</div>`);
  act('Print sticker','',()=>cutUiStockPrint([id]),'data-cut-menu="stock-print"');
  act('Back to waste','',()=>cutUiStockCancel(id),'data-cut-menu="stock-cancel"');
 }else if(off){
  /* Подсказка: взять целиком или отрезать нужный размер (Split). */
  const i=+off.dataset.cutOffcut,o=(ctx.sheet.offcuts||[])[i];
  if(o){
   rows.push(`<div class="cut-menu-head">Offcut ${esc(frac16(o.w))} × ${esc(frac16(o.h))}″</div>`);
   act('To stock','',()=>cutUiStockTake(glass,no,i),'data-cut-menu="stock"');
   /* Один рез: по длине — кусок длиной N на всю ширину остатка; по ширине —
      на всю длину. */
   rows.push(`<div class="cut-menu-sub">Split · one cut to stock</div><div class="cut-menu-split"><input type="text" id="cutSplitL" placeholder="length" aria-label="Length to stock, in" ${onAct('keydown',cutUiEnterClick,EVENT,'[data-cut-menu=split-length]')}> × ${esc(frac16(o.h))}″`);
   act('Cut','',()=>cutUiStockSplit(glass,no,i,'length','cutSplitL'),'data-cut-menu="split-length"');
   rows.push(`</div><div class="cut-menu-split">${esc(frac16(o.w))}″ × <input type="text" id="cutSplitW" placeholder="width" aria-label="Width to stock, in" ${onAct('keydown',cutUiEnterClick,EVENT,'[data-cut-menu=split-width]')}>`);
   act('Cut','',()=>cutUiStockSplit(glass,no,i,'width','cutSplitW'),'data-cut-menu="split-width"');
   rows.push('</div>');
  }
 }
 act(ctx.sheet.locked?'Unlock sheet':'Lock sheet','',()=>cutUiSheetLock(),'data-cut-menu="sheet-lock"');
 if(!g&&!off&&!stk){
  if(ctx.sheet.pieces.length)cutMoveItems(act,glass,no);
  act('Delete sheet','',()=>cutUiSheetDelete(glass,no),'data-cut-menu="sheet-delete"');
 }
 cutUiMenuShow(rows,e.clientX,e.clientY);
}
/* Правая кнопка по строке списка: приоритет заказу, заказчику или
   выделенным — число и Enter. Собранный раскрой закрыт: Reset → приоритет →
   Build (владелец, 4 октября 2026). */
function cutUiListMenu(e,pieceId){
 e.preventDefault();cutUiMenuClose();if(cutUiPreview()||!cutListCtx)return;
 const all=[cutListCtx.waiting,cutListCtx.onSheet,cutListCtx.off].flat(),p=all.find(x=>x.piece===pieceId);if(!p)return;
 const lock=cutListCtx.lock,picks=cutPicks(),cust=x=>(salesRecord(x.orderId)||{}).customerId||x.customer;
 const rows=[],act=cutMenuAct(rows),keys=[];
 /* Полка собранного раскроя: выделенные стёкла без листа — в To batch или в
    другой батч (владелец, 19.10.2026). До Build без листа всё стекло — там
    правый клик только про приоритет. */
 const shelf=new Set(cutListCtx.waiting.map(x=>x.piece));
 if(shelf.has(pieceId)&&lock&&!cutBusy){
  const ids=(picks.size>1&&picks.has(pieceId)?[...picks]:[pieceId]).filter(id=>shelf.has(id));
  const glass=[...new Set(cutListCtx.waiting.filter(x=>ids.includes(x.piece)).map(x=>x.glass))];
  rows.push(`<div class="cut-menu-head" data-cut-menu-shelf>${ids.length} glass · not on a sheet</div>`);
  act('Back to To batch','',()=>cutUiLooseBack(ids),'data-cut-menu="loose-back"');
  rows.push('<div class="cut-menu-sub">Move to batch</div>');
  act('New batch','',()=>cutUiLooseMove(ids,''),'data-cut-menu="loose-new"');
  if(glass.length===1)cutMoveTargets(cutUi.batch,glass[0]).slice(0,8).forEach(t=>act(t.number+' · '+t.pieces+' glass','',()=>cutUiLooseMove(ids,t.number),'data-cut-menu-loose="'+esc(t.number)+'"'));
 }
 rows.push(`<div class="cut-menu-head">${esc(p.piece)} · ${esc(p.order)} / ${p.line}</div>`);
 const group=(key,label,ids)=>{keys.push(key);
  rows.push(`<div class="cut-menu-sub">${esc(label)} · ${ids.length} glass</div><div class="cut-menu-split"><input type="text" inputmode="numeric" maxlength="2" id="cutPri-${key}" placeholder="1–10" aria-label="Priority, 10 is the most urgent" ${lock?'disabled':''} ${onAct('keydown',cutUiEnterClick,EVENT,'[data-cut-menu=pri-'+key+']')}>`);
  act('Set','',()=>cutUiPrioIds(ids,(document.getElementById('cutPri-'+key)||{}).value||0),`data-cut-menu="pri-${key}" ${lock?'disabled':''}`);rows.push('</div>');};
 if(picks.size>1&&picks.has(pieceId))group('sel','Selected',[...picks]);
 group('order','Order '+p.order,all.filter(x=>x.orderId===p.orderId).map(x=>x.piece));
 group('customer',p.customer||'Customer',all.filter(x=>cust(x)===cust(p)).map(x=>x.piece));
 if(lock)rows.push('<div class="cut-menu-sub" data-cut-menu-locked>Reset first</div>');
 cutUiMenuShow(rows,e.clientX,e.clientY);
 const first=!lock&&document.getElementById('cutPri-'+keys[0]);if(first)first.focus();
}
/* Клавиши — пока открыт раскрой и курсор не в поле ввода. */
function cutUiKey(e){
 if(cutBusy||cutUiPreview())return;
 const t=e.target,tag=t&&t.tagName||'';
 /* Esc закрывает меню и из его поля (туда сразу встаёт курсор) и снимает
    выделение строк из поля Pri — после ввода фокус остаётся в нём. */
 if(e.key==='Escape'){
  if(cutUiMenuClose())return;
  if(t&&t.matches&&t.matches('[data-cut-priority],[data-cut-bulk-pri]')&&cutUiPicksClear()){t.blur();return;}
 }
 if(/^(INPUT|SELECT|TEXTAREA)$/.test(tag)||t&&t.isContentEditable)return;
 /* Выделение строк живёт и до Build, когда листа на экране ещё нет. */
 if(e.key==='Escape'&&document.querySelector('[data-cut-list]')&&cutUiPicksClear())return;
 if(!document.querySelector('[data-cut-sheet]'))return;
 if(e.key==='Escape'){if(cutUi.sel){cutUi.sel='';render();return;}if(cutFull)cutUiFull(false);return;}
 if(!cutUi.sel||e.metaKey||e.ctrlKey||e.altKey)return;
 const k=String(e.key||'').toLowerCase();
 if(k==='r'){e.preventDefault();cutUiRotate(e.shiftKey?2:1);}
 else if(k==='delete'||k==='backspace'){e.preventDefault();cutUiTake();}
 else if(k==='l'){e.preventDefault();cutUiLock();}
}
if(typeof document!=='undefined'&&!window.cutUiKeysOn){
 window.cutUiKeysOn=true;
 document.addEventListener('keydown',cutUiKey);
 document.addEventListener('pointerdown',e=>{const m=document.getElementById('cutMenu');if(m&&!m.contains(e.target))cutUiMenuClose();},true);
 /* Закрываем по колесу, а не по scroll: прокрутка страницы доходит на
    следующем кадре и закрыла бы только что открытое меню. */
 window.addEventListener('wheel',()=>cutUiMenuClose(),{passive:true,capture:true});
 window.addEventListener('resize',()=>cutUiMenuClose());
}
function cutUiTabDrop(e,glass,sheetNo){
 e.preventDefault();const id=cutUi.drag;cutUi.drag='';if(!id||cutUiPreview())return;
 cutUi.glass=glass;cutUi.sheet=+sheetNo;cutUiRun(()=>cutPieceAuto(cutUi.batch,id,sheetNo));
}
function cutUiDropList(e){
 e.preventDefault();const id=cutUi.drag;cutUi.drag='';
 if(id&&!cutUiPreview())cutUiRun(()=>cutPieceTake(cutUi.batch,id));
}
/* ------------------------------- Схема листа ------------------------------ */
/* Лист лёжа, ноль слева внизу: X вправо по длинной стороне, Y вверх.
   Отступы от краёв — четыре сплошные оранжевые линии через весь лист, как
   идёт рез: Trim X снизу, Trim Y слева, Border X сверху, Border Y справа.
   Детали за них не заходят. Пунктиров нет: «делай прямым вектором — в
   будущем для раскроя на машине, чтобы она считала линии правильно»
   (владелец, 18 сентября 2026). Линии рисуются поверх деталей, чтобы их было
   видно и там, где детали к ним прилегают. Полезный остаток — зелёный: этот
   кусок уходит на сток. */
/* Поле слева и снизу под подписи осей. 34 — чтобы влезала высота с дробью
   («96 1/4″»): у кусков со стеллажа размеры всегда дробные. */
const CUT_SVG_PAD=34;
/* С какой площади пустое место подписывают размером. Владелец, 21 сентября
   2026: «может больше 4 сквер фит, я честно не знаю, я не хочу засорять
   экран». Мельче — размер по наведению мыши. */
const CUT_FREE_LABEL_FT2=4;
/* Подпись в прямоугольнике w × h с центром cx, cy: одна строка, две строки,
   мельче — или поперёк, если кусок узкий и высокий. Ширина текста — по
   средней ширине знака Helvetica. */
/* Центр тяжести контура — туда идёт подпись формы. Вырожденный контур
   (площадь ноль) отдаёт первую точку: подпись всё равно не влезет. */
function cutPolyMid(pts){
 let a=0,cx=0,cy=0;
 for(let i=0;i<pts.length;i++){
  const p=pts[i],q=pts[(i+1)%pts.length],f=p[0]*q[1]-q[0]*p[1];
  a+=f;cx+=(p[0]+q[0])*f;cy+=(p[1]+q[1])*f;
 }
 return Math.abs(a)<1e-9?[pts[0][0],pts[0][1]]:[cx/(3*a),cy/(3*a)];
}
/* Поле у края стекла под подписи размеров (cutAxisText): слева и снизу,
   для центрированной подписи — с обеих сторон. */
const CUT_LABEL_EDGE=12;
function cutFitLabel(cx,cy,w,h,lines,color){
 const tw=(t,f)=>String(t).length*f*0.56,pad=6;
 const draw=(rows,f,rot)=>{const lh=f*1.15,y0=-(rows.length-1)*lh/2+f*0.35;
  return '<g transform="translate('+cx.toFixed(1)+' '+cy.toFixed(1)+')'+(rot?' rotate(-90)':'')+'" pointer-events="none">'+rows.map((t,i)=>'<text x="0" y="'+(y0+i*lh).toFixed(1)+'" text-anchor="middle" font-size="'+f+'" fill="'+color+'">'+esc(t)+'</text>').join('')+'</g>';};
 for(const rot of [false,true]){
  const W=(rot?h:w)-pad,H=(rot?w:h)-4;
  for(const f of [10,9,8,7]){
   const one=lines.join(' · ');
   if(tw(one,f)<=W&&f*1.2<=H)return draw([one],f,rot);
   if(Math.max(...lines.map(t=>tw(t,f)))<=W&&lines.length*f*1.15+2<=H)return draw(lines,f,rot);
  }
 }
 return '';
}
/* Размеры по направлению, как на столе: X вдоль нижней стороны, Y вдоль
   левой. Номер остаётся в центре. Для небольших деталей размер ужимается
   только по своей оси; полная подпись всегда есть в title и панели выбора. */
function cutAxisText(value,x,y,space,vertical){
 if(space<15)return '';
 const f=space<34?7:space<50?8:9,need=String(value).length*f*0.56,fit=Math.max(12,space-7);
 return '<text x="0" y="0" data-cut-axis="'+(vertical?'y':'x')+'" text-anchor="middle" font-size="'+f+'" fill="#475467"'+(need>fit?' textLength="'+fit.toFixed(1)+'" lengthAdjust="spacingAndGlyphs"':'')+' transform="translate('+x.toFixed(1)+' '+y.toFixed(1)+')'+(vertical?' rotate(-90)':'')+'">'+esc(value)+'</text>';
}
function cutSheetSVG(group,sheet,px,pieces,opts){
 opts=opts||{};
 const station=!!opts.station,stationCut=opts.stationCut||new Set(),stationBroken=opts.stationBroken||new Set();
 /* gone — стекло, которого в батче больше нет (отмена, Hold units, снято):
    раскрой устарел, на листе оно красное (glassBatchStale). */
 const gone=opts.gone||null;
 const size=sheet.size||group.sheet,S=px/Math.max(size.w,size.h),W=size.w*S,H=size.h*S,by=new Map((pieces||[]).map(p=>[p.piece,p]));
 const pr=typeof cutGroupParams==='function'?cutGroupParams(group,size):{},u=cutUsable(size,pr),actualTrimY=cutEffectiveTrimY(sheet,pr),actualTrimX=cutEffectiveTrimX(sheet,pr),outside=p=>p.x<u.x0-1e-6||p.y<u.y0-1e-6||p.x+p.w>u.x1+1e-6||p.y+p.h>u.y1+1e-6,edged=u.x0>0||u.y0>0||u.x1<size.w||u.y1<size.h;
 const fy=(y,h)=>(size.h-y-h)*S,pad=CUT_SVG_PAD;
 /* На экране лист тянется на всю ширину колонки; в печати — свой размер. */
 /* Ширину листа на экране ограничивает высота окна: --cut-ar — отношение
    сторон рисунка, по нему CSS считает ширину. Рамка элемента совпадает с
    рисунком, иначе мышь считала бы дюймы неверно. */
 const ar=((W+pad)/(H+pad)).toFixed(3);
 const out=['<svg viewBox="'+(-pad)+' 0 '+(W+pad).toFixed(1)+' '+(H+pad).toFixed(1)+'" '+(opts.ids?'style="--cut-ar:'+ar+'" ':'width="'+(W+pad).toFixed(0)+'" height="'+(H+pad).toFixed(0)+'" ')+'class="cut-svg'+(station?' '+(opts.stationMini?'st-sheet-mini':'st-sheet-svg'):'')+'" data-cut-scale="'+S+'" data-cut-sh="'+size.h+'" font-family="Helvetica, Arial, sans-serif"'+(station&&!opts.stationMini?' '+onAct('click',stationSheetClick,EVENT)+'':'')+'>',
  /* Блик стекла — мягкая диагональ вместо штриховки Perfect Cut. */
  '<defs><linearGradient id="cutGlassSheen" x1="0" y1="0" x2="1" y2="1"><stop class="cut-g1" offset="0"/><stop class="cut-g2" offset="45%"/><stop class="cut-g3" offset="100%"/></linearGradient></defs>',
  '<rect class="'+(edged?'cut-sheet-band':'cut-sheet-free')+'" width="'+W.toFixed(1)+'" height="'+H.toFixed(1)+'"/>'];
 if(edged)out.push('<rect class="cut-sheet-free" x="'+(actualTrimY*S).toFixed(1)+'" y="'+fy(actualTrimX,u.y1-actualTrimX).toFixed(1)+'" width="'+((u.x1-actualTrimY)*S).toFixed(1)+'" height="'+((u.y1-actualTrimX)*S).toFixed(1)+'"/>');
 /* Остатки: подсказка серым — это отход, пока его не взяли; забуканный в сток
    кусок — зелёный с номером S-…. Правая кнопка по ним — To stock, Split. */
 /* Подпись куска влезает в кусок: одна строка, иначе две, иначе мельче,
    а у узкого высокого куска — вдоль длинной стороны. Раньше строка
    «S-0000001 · 29 1/16 × 45 1/4″» вылезала за кусок и её обрезало. */
 const labels=[];
 const block=(o,cls,attr,lines,color)=>{const oy=fy(o.y,o.h);
  out.push('<g '+attr+'><rect class="'+cls+'" x="'+(o.x*S).toFixed(1)+'" y="'+oy.toFixed(1)+'" width="'+(o.w*S).toFixed(1)+'" height="'+(o.h*S).toFixed(1)+'"/></g>');
  labels.push(cutFitLabel((o.x+o.w/2)*S,oy+o.h*S/2,o.w*S,o.h*S,lines,color));};
 /* Линии показывают физический рез, а свободное место — только поле между
    Trim/Border, иначе подписи пустоты перекрывают полезные остатки. */
 const cuts=typeof cutSheetCuts==='function'?cutSheetCuts(sheet,size,pr,sheet.flip):{lines:[],stuck:[],free:[]};
 const visibleFree=typeof cutFreeLeaves==='function'?cutFreeLeaves(sheet,size,pr):cuts.free||[];
 (sheet.offcuts||[]).forEach((o,i)=>block(o,'cut-off','data-cut-offcut="'+i+'"',['Offcut',frac16(o.w)+' × '+frac16(o.h)+'″'],'#98a2b3'));
 /* Остальное пустое место. Владелец, 21 сентября 2026: «вижу, где пустое
    пространство, но не знаю размеры — вдруг я бы мог туда добавить… не хочу
    засорять экран, может больше 4 сквер фит». Поэтому подпись — только у
    кусков от CUT_FREE_LABEL_FT2, а размер мелких виден по наведению мыши.
    Прямоугольник прозрачный: он ловит наведение и не спорит с линиями реза,
    которые и так очерчивают каждый кусок. */
 visibleFree.forEach(r=>{
  const o={x:cutRound(r.x0),y:cutRound(r.y0),w:cutRound(r.x1-r.x0),h:cutRound(r.y1-r.y0)};
  if(!(o.w>1e-6&&o.h>1e-6))return;
  if((sheet.offcuts||[]).some(q=>Math.abs(q.x-o.x)<1e-6&&Math.abs(q.y-o.y)<1e-6&&Math.abs(q.w-o.w)<1e-6&&Math.abs(q.h-o.h)<1e-6))return;
  const ft2=cutFt2(cutArea(o.w,o.h)),oy=fy(o.y,o.h),txt=frac16(o.w)+' × '+frac16(o.h)+'″';
  out.push('<rect class="cut-free" data-cut-free x="'+(o.x*S).toFixed(1)+'" y="'+oy.toFixed(1)+'" width="'+(o.w*S).toFixed(1)+'" height="'+(o.h*S).toFixed(1)+'"><title>Free · '+esc(txt+' · '+ft2+' ft²')+'</title></rect>');
  if(ft2>=CUT_FREE_LABEL_FT2)labels.push(cutFitLabel((o.x+o.w/2)*S,oy+o.h*S/2,o.w*S,o.h*S,[txt,ft2+' ft²'],'#98a2b3'));
 });
 (sheet.stock||[]).forEach(o=>block(o,'cut-stk','data-cut-stock="'+esc(o.id)+'"',[o.id,frac16(o.w)+' × '+frac16(o.h)+'″'],'#067647'));
 sheet.pieces.forEach((p,i)=>{
  const x=p.x*S,y=fy(p.y,p.h),w=p.w*S,h=p.h*S,src=by.get(p.piece)||{},sel=opts.sel===p.piece;
  const stationState=station?(stationBroken.has(p.piece)?'broken':p.piece===opts.stationNow?'now':stationCut.has(p.piece)?'cut':'wait'):'';
  const stop=gone&&gone.get(p.piece)||'';
  /* Стекло — группа: прямоугольник и подписи ловят мышь вместе. */
  out.push(opts.ids?'<g data-cut-piece="'+esc(p.piece)+'" class="cut-pc'+(sel?' sel':'')+(p.locked?' locked':'')+(stop?' gone':'')+'"'+(stop?' data-cut-gone':'')+'>':station?'<g class="cut-pc st-pc '+stationState+(stop?' gone':'')+'" data-station-piece="'+esc(p.piece)+'" data-station-state="'+stationState+'"'+(stop?' data-cut-gone':'')+'>':stop?'<g class="cut-pc gone" data-cut-gone>':'<g>');
  /* Форма: стол вырезает прямоугольную заготовку, а потом режет по контуру.
     Заготовка — серым, как пустое место: то, что внутри неё уйдёт в отход.
     `turn` — 0/90/180/270° против часовой; старый boolean rot читается как
     0/90°. Контур, отверстия и cutout проходят одно преобразование. */
  const quarter=cutPieceTurn(p),odd=quarter%2===1;
  const fit=src.pts&&src.pts.length>2&&Math.abs((odd?src.h:src.w)-p.w)<1e-6&&Math.abs((odd?src.w:src.h)-p.h)<1e-6;
  const at=q=>{let sx=q[0],sy=q[1];
   if(quarter===1){sx=p.w-q[1];sy=q[0];}
   else if(quarter===2){sx=p.w-q[0];sy=p.h-q[1];}
   else if(quarter===3){sx=q[1];sy=p.h-q[0];}
   return [(p.x+sx)*S,(size.h-(p.y+sy))*S];};
  const poly=list=>list.map(at).map(q=>q[0].toFixed(1)+','+q[1].toFixed(1)).join(' ');
  if(fit){
   out.push('<rect class="cut-blank" x="'+x.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+h.toFixed(1)+'"/>');
   out.push('<polygon class="cut-glass" points="'+poly(src.pts)+'"'+(outside(p)?' data-cut-out':'')+'/>');
   (src.holes||[]).forEach(o=>{const c=at([o.x,o.y]);out.push('<circle class="cut-hole" cx="'+c[0].toFixed(1)+'" cy="'+c[1].toFixed(1)+'" r="'+Math.max(1,o.d*S/2).toFixed(1)+'"/>');});
   (src.cutouts||[]).forEach(c=>out.push('<polygon class="cut-hole" points="'+poly(c)+'"/>'));
  }else out.push('<rect class="cut-glass" rx="1.5" x="'+x.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+h.toFixed(1)+'"'+(outside(p)?' data-cut-out':'')+'/>');
  /* Подпись формы — в центр тяжести контура: середина заготовки у трапеции
     попадает в отход над скосом. */
  const mid=fit?cutPolyMid(src.pts.map(at)):[x+w/2,y+h/2];
  /* Полная подпись — клиент, заказ, номер, размер; у узкого высокого стекла
     она идёт вдоль длинной стороны, как у Perfect Cut. Раньше строка
     «1 · 20 1/4 × 100 1/4″» на узком стекле налезала на соседей. */
  const gid=typeof glassPieceValid==='function'&&glassPieceValid(p.piece)?p.piece:'';
  const size16=frac16(p.w)+' × '+frac16(p.h)+'″',turnLabel=!(h>52&&w>84)&&w>52&&h>84;
  out.push('<title>'+esc([p.piece,src.order?src.order+' / '+src.line:'',size16,station?(stationState==='cut'?'Cut':stationState==='now'?'Just scanned':stationState==='broken'?'Sheet broke':'Waiting'):null,stop||null].filter(Boolean).join(' · '))+'</title>');
  if(h>52&&w>84||turnLabel){
   const lines=[[src.customer||'',9,'#475467'],[(src.order?src.order+' / '+src.line:''),10,'#101828'],[String(src.no||i+1),15,'#101828']];
   /* Glass ID — мелко под номером, если строка помещается между подписями
      размеров; не помещается — стекло остаётся с номером, как раньше. */
   const room=(turnLabel?w:h)-2*CUT_LABEL_EDGE,across=(turnLabel?h:w)-2*CUT_LABEL_EDGE;
   if(gid&&lines.reduce((a,l)=>a+l[1]*1.25,0)+8*1.25<=room&&gid.length*8*0.56<=across)lines.push([gid,8,'#475467']);
   if(stop)lines.push([stop.toUpperCase(),10,'#b42318']);
   const total=lines.reduce((a,l)=>a+l[1]*1.25,0);let ty2=-total/2;
   out.push('<g transform="translate('+mid[0].toFixed(1)+' '+mid[1].toFixed(1)+')'+(turnLabel?' rotate(-90)':'')+'">');
   lines.forEach(l=>{ty2+=l[1]*1.15;if(l[0])out.push('<text x="0" y="'+ty2.toFixed(1)+'" text-anchor="middle" font-size="'+l[1]+'" fill="'+l[2]+'">'+esc(l[0])+'</text>');});
   out.push('</g>');
  }else out.push((gid&&cutFitLabel(mid[0],mid[1],w-2*CUT_LABEL_EDGE,h-2*CUT_LABEL_EDGE,[String(src.no||i+1),gid],'#101828'))||cutFitLabel(mid[0],mid[1],w,h,[String(src.no||i+1)],'#101828'));
  out.push(cutAxisText(frac16(p.w)+'″',x+w/2,y+h-4,w,false));
  out.push(cutAxisText(frac16(p.h)+'″',x+8,y+h/2,h,true));
  if(p.locked&&w>20&&h>20)out.push('<text x="'+(x+w-4).toFixed(1)+'" y="'+(y+11).toFixed(1)+'" text-anchor="end" font-size="9" fill="#93370d">lock</text>');
  out.push('</g>');
  /* У выбранного стекла — кнопка поворота в углу, левой кнопкой мыши. */
  if(sel&&opts.ids&&!p.locked&&w>30&&h>30)out.push('<g data-cut-rot-handle="'+esc(p.piece)+'" class="cut-rot"><title>Rotate (R)</title><circle cx="'+(x+w-11).toFixed(1)+'" cy="'+(y+11).toFixed(1)+'" r="8" fill="#1f6f9f"/><text x="'+(x+w-11).toFixed(1)+'" y="'+(y+15).toFixed(1)+'" text-anchor="middle" font-size="11" fill="#ffffff">⟲</text></g>');
 });
 out.push(labels.join(''));
 /* Резы стола: ступень 1 — через всё поле, дальше мельче. По линии можно
    кликнуть и перевернуть её (cutFlipCut). */
 cuts.lines.forEach(c=>{
  /* Первый рез идёт через весь лист — лезвие не останавливается на поле;
     дальше резы живут внутри своей полосы. */
  const full=c.level===1;
  const a=c.axis==='x'?[c.at*S,full?0:fy(c.y1,0),c.at*S,full?H:fy(c.y0,0)]:[full?0:c.x0*S,fy(c.at,0),full?W:c.x1*S,fy(c.at,0)];
  const seg=(cls,extra)=>'<line class="'+cls+'" x1="'+a[0].toFixed(1)+'" y1="'+a[1].toFixed(1)+'" x2="'+a[2].toFixed(1)+'" y2="'+a[3].toFixed(1)+'"'+(extra||'')+'/>';
  /* Каждый рез идёт сквозь свою область. Его направление можно поменять
     кликом, а у внутренних линий зона клика уже, чтобы не мешать стеклу. */
  const pick=!!opts.ids;
  out.push('<g class="cut-cut cut-cut'+Math.min(c.level,3)+'"'+(pick?' data-cut-line="'+esc(c.key)+'"><title>Cut direction · click to turn</title>':'>')
   +(pick?seg(full?'cut-cut-hit':'cut-cut-hit cut-cut-hit-inner'):'')+seg('cut-cut-line')+'</g>');
 });
 /* Область, которую сквозными резами не взять: обводим и говорим в шапке. */
 (cuts.stuck||[]).forEach(r=>out.push('<rect class="cut-stuck" data-cut-stuck x="'+(r.x0*S).toFixed(1)+'" y="'+fy(r.y1,0).toFixed(1)+'" width="'+((r.x1-r.x0)*S).toFixed(1)+'" height="'+((r.y1-r.y0)*S).toFixed(1)+'"/>'));
 const line=(edge,x1,y1,x2,y2)=>out.push('<line x1="'+x1.toFixed(1)+'" y1="'+y1.toFixed(1)+'" x2="'+x2.toFixed(1)+'" y2="'+y2.toFixed(1)+'" stroke="#f79009" stroke-width="1.2" pointer-events="none" data-cut-edge="'+edge+'"><title>'+edge.replace(/^(trim|border)/,m=>m[0].toUpperCase()+m.slice(1)+' ')+' '+esc(frac16(edge==='trimY'?actualTrimY:edge==='trimX'?actualTrimX:pr[edge]))+'″'+(edge==='trimY'&&actualTrimY>u.x0+1e-6?' (minimum '+esc(frac16(u.x0))+'″)':edge==='trimX'&&actualTrimX>u.y0+1e-6?' (minimum '+esc(frac16(u.y0))+'″)':'')+'</title></line>');
 if(actualTrimX>0)line('trimX',0,H-actualTrimX*S,W,H-actualTrimX*S);
 if(actualTrimY>0)line('trimY',actualTrimY*S,0,actualTrimY*S,H);
 if(u.y1<size.h)line('borderX',0,H-u.y1*S,W,H-u.y1*S);
 if(u.x1<size.w)line('borderY',u.x1*S,0,u.x1*S,H);
 /* Ноль и оси: откуда считаются X и Y. */
 out.push('<text x="-4" y="'+(H+11).toFixed(1)+'" text-anchor="end" font-size="10" font-weight="700" fill="#101828">0</text>',
  '<text x="'+(W-2).toFixed(1)+'" y="'+(H+11).toFixed(1)+'" text-anchor="end" font-size="10" fill="#475467">X '+esc(frac16(size.w))+'″ →</text>',
  '<text x="-4" y="10" text-anchor="end" font-size="10" fill="#475467">Y</text>',
  '<text x="-4" y="22" text-anchor="end" font-size="9" fill="#475467">'+esc(frac16(size.h))+'″</text>');
 return out.join('')+'</svg>';
}
/* --------------------------------- Печать -------------------------------- */
function cutPrintHost(){let h=document.getElementById('cutPrintHost');if(!h){h=document.createElement('div');h.id='cutPrintHost';document.body.appendChild(h);}return h;}
function cutPrintCleanup(){document.body.classList.remove('cut-printing');const h=document.getElementById('cutPrintHost');if(h)h.innerHTML='';}
/* Владелец, 26 сентября 2026: печатают редко, но на Letter; 27 сентября:
   «зачем два листа», «зачем текст вне листа — на листе и так есть все
   данные». Лист стекла — одна страница: строка заголовка (батч, лист, стекло,
   размер, увеличенный Trim Y) и схема во всю страницу. Ориентация общая на
   батч — та, где самый мелкий лист выходит крупнее. Подписи стёкол по размеру
   куска сами переходят в полный вид. */
const CUT_PRINT_MARGIN_MM=12,CUT_PRINT_HEAD_PX=30;
function cutPrintBox(landscape){const m=CUT_PRINT_MARGIN_MM/25.4;return {w:((landscape?11:8.5)-2*m)*96,h:((landscape?8.5:11)-2*m)*96-8};}
function cutPrintFit(size,landscape){const box=cutPrintBox(landscape);return Math.min((box.w-CUT_SVG_PAD)/size.w,(box.h-CUT_PRINT_HEAD_PX-CUT_SVG_PAD)/size.h);}
function cutPrintPlan(sizes){
 const worst=landscape=>Math.min(...sizes.map(z=>cutPrintFit(z,landscape))),landscape=worst(true)>=worst(false);
 return {landscape,scales:sizes.map(z=>cutPrintFit(z,landscape))};
}
/* sheetNos — только эти листы (окно печати батча); без него — все. Лист —
   «стекло:номер» (stkSheetKey): номера свои у каждого стекла; голый номер —
   этот номер у каждого стекла. */
function cutPrintLayouts(number,sheetNos){
 const plan=cutPlanFor(number);if(!plan)return false;
 const pieces=cutPiecesOf(number,plan.settings||{}),pages=[],only=sheetNos?new Set(sheetNos.map(String)):null;
 /* По бумаге тоже режут: устаревший раскрой печатается с предупреждением,
    отменённое и остановленное — красным (как на CUT). */
 const changed=cutEstIs(number)?null:glassBatchStale(glassBatchFind(number));
 const list=plan.groups.flatMap(g=>g.sheets.filter(s=>!only||only.has(String(s.no))||only.has(g.glass+':'+s.no)).map(s=>({g,s,size:s.size||g.sheet})));
 const layout=cutPrintPlan(list.map(x=>x.size)),landscape=layout.landscape;
 list.forEach(({g,s,size},k)=>{
  const autoTrim=cutAutoTrimInfo(g,s);
  pages.push(`<div class="cut-print-page"><h3>Batch ${esc(number)} · Sheet ${s.no} · ${esc(glassCodeLabel(g.glass))} ${g.mm} mm · ${esc(frac16(size.w))} × ${esc(frac16(size.h))}″${autoTrim?autoTrim.edges.map(e=>' · '+e.label+' '+esc(frac16(e.minimum))+'″ → '+esc(frac16(e.actual))+'″').join(''):''}${changed?` · <span class="cut-print-stale" data-print-stale>Changed — don’t cut · ${esc(changed.text)}</span>`:''}</h3>
   <div class="cut-print-sheet">${cutSheetSVG(g,s,Math.floor(Math.max(size.w,size.h)*layout.scales[k]),pieces,{gone:changed&&changed.gone})}</div></div>`);
 });
 if(!pages.length)return false;
 if(typeof printOthersCleanup==='function')printOthersCleanup();
 let st=document.getElementById('cutPageStyle');if(!st){st=document.createElement('style');st.id='cutPageStyle';document.head.appendChild(st);}
 st.textContent='@page cutsheet{size:'+(landscape?'11in 8.5in':'8.5in 11in')+';margin:'+CUT_PRINT_MARGIN_MM+'mm}';
 cutPrintHost().innerHTML=pages.join('');
 document.body.classList.add('cut-printing');
 window.addEventListener('afterprint',cutPrintCleanup,{once:true});setTimeout(cutPrintCleanup,60000);
 try{window.print();}catch(e){cutPrintCleanup();return false;}
 return true;
}
/* --------------------------------- Экран --------------------------------- */
/* Цифры раскроя — одна иерархия: одна главная цифра на уровень (Used %),
   остальное мелко одной строкой. Весь батч — в строке кнопок, этот лист — в
   шапке листа. «Цифры над оптимизацией сделай корректнее — они выглядят как
   хаос» (владелец, 18 сентября 2026): было две карточки по 4–9 цифр, Scrap и
   Net почти всегда одинаковые, процент листа повторялся в шапке. */
function cutNum(v,d){return numText(+v||0,d,d);}
/* Плитка: крупное значение сверху, подпись мелко снизу. Все цифры на месте —
   «количество данных было нормально, отображение некрасивое, друг на друге»
   (владелец, 18 сентября 2026). */
/* Все плитки одного размера; различие только цветом: использование — зелёное,
   отход — красный («не нужно играть с высотой шрифтов» — владелец). */
function cutTile(label,value,kind,main){return `<div class="cut-tile${kind?' cut-'+kind:''}"${main?' data-cut-used-pct':''}><b>${value}</b><small>${label}</small></div>`;}
function cutSumTotal(plan,group,sheet){
 const upto=group&&sheet?group.sheets.filter(x=>x.no<=sheet.no):[],s=upto.length?cutTotals([Object.assign({},group,{sheets:upto})]):plan.stats;
 const n=upto.length?upto.reduce((a,x)=>a+(x.stock||[]).length,0):plan.groups.reduce((a,g)=>a+g.sheets.reduce((b,x)=>b+(x.stock||[]).length,0),0);
 const total=upto.length?group.sheets.reduce((a,x)=>a+x.pieces.length,0)+(group.unplaced||[]).length:s.total;
 const label=upto.length?'Sheets 1–'+sheet.no:'All sheets';
 return `<div class="cut-tiles" data-cut-total><span class="cut-tiles-cap">${label}</span>
  ${cutTile('Used %',cutNum(s.usedPct,1)+'%','use',1)}${cutTile('Used',cutNum(s.used,1)+' ft²','use')}${cutTile('Scrap',cutNum(s.gross,1)+' ft²','waste')}${cutTile('Net',cutNum(s.net,1)+' ft²','waste')}${cutTile('Net %',cutNum(s.netPct,1)+'%','waste')}
  <span class="cut-tiles-gap"></span>${cutTile('Sheets',s.sheets)}${cutTile('Pieces',s.placed+' / '+total)}${cutTile('To stock',n?n+' · '+cutNum(s.keep,1)+' ft²':'0')}</div>`;
}
function cutSumSheet(group,sheet){
 const z=sheet.size||group.sheet,area=cutArea(z.w,z.h),id=/^S-/.test(z.key||'')?z.key:'';
 return `<span class="cut-sheet-size">${id?`<span class="pill ok">${esc(id)}</span> `:''}${esc(frac16(z.w))} × ${esc(frac16(z.h))}″ · ${sheet.pieces.length} glass${(sheet.stock||[]).length?' · stock '+sheet.stock.length:''}</span>
  <div class="cut-tiles cut-tiles-sheet" data-cut-current>${cutTile('Used %',cutNum(cutPct(sheet.used,area),1)+'%','use',1)}${cutTile('Used',cutNum(sheet.used,1)+' ft²','use')}${cutTile('Scrap',cutNum(sheet.gross,1)+' ft²','waste')}${cutTile('Net',cutNum(sheet.net,1)+' ft²','waste')}</div>`;
}
/* Куда рисунок у готового стекла — стрелкой у размера; лежит поперёк — жёлтой. На листе рисунка нет (владелец, 22.12.2026). */
function cutDirMark(p,placed){const x=cutIsAcross(p,placed);return ` <span class="cut-dir${x?' warn':''}" title="${x?'Across the pattern':'Pattern direction'}">${salesPatternArrow(p.dir)}</span>`;}
function cutPieceRow(p,at,sel,lock){
 const place=at?at.sheet.no+' · '+(at.index+1):'—',view=cutUiPreview(),pick=cutPicks().has(p.piece);
 return `<tr data-cut-list="${esc(p.piece)}" class="${sel?'on':''}${pick?' pick':''}${p.off?' off':''}"${view?'':` draggable="true" ${onAct('dragstart',cutUiDragStart,EVENT,String(p.piece??''))} ${onAct('mousedown',cutUiShiftDown,EVENT)} ${onAct('click',cutUiPick,String(p.piece??''),EVENT)} ${onAct('contextmenu',cutUiListMenu,EVENT,String(p.piece??''))}`} ${onAct('mouseenter',cutUiHover,String(p.piece??''))} ${onAct('mouseleave',cutUiHover,'')}>
  <td><input type="checkbox" data-cut-on ${p.off?'':'checked'} ${lock?'disabled':''} aria-label="Cut ${esc(p.piece)}" ${onAct('click',actStop,EVENT)} ${onAct('change',cutUiSetOn,String(p.piece??''),EL_CHECKED)}></td>
  <td class="gb-piece">${esc(p.piece)}</td><td class="nowrap">${esc(frac16(p.w))} × ${esc(frac16(p.h))}″${p.lay==null?'':cutDirMark(p,at&&at.piece)}${p.shape?' <span class="pill">shape</span>':''}</td>
  <td>${view?`${esc(p.order)} / ${p.line}`:`<button type="button" class="gb-link" data-cut-open="${esc(p.orderId)}" title="Open the order and its shape" ${onActStop('click',optimizationOpenOrder,String(p.orderId??''))}>${esc(p.order)} / ${p.line}</button>`}${p.mark?' · '+esc(p.mark):''}</td><td>${esc(p.customer)}</td>
  <td class="n"><input type="text" inputmode="numeric" maxlength="2" data-cut-priority value="${p.priority||''}" placeholder="—" ${lock?'disabled title="Reset first"':''} aria-label="Priority, 10 is the most urgent" ${onAct('click',actStop,EVENT)} ${onAct('change',cutUiPrioInput,String(p.piece??''),EL_VALUE)} ${onAct('paste',cutUiPrioPaste,EVENT,String(p.piece??''))}></td>
  <td class="n">${place}</td></tr>`;
}
let cutListCtx=null;
/* Список стёкол — на движке Sales (владелец, 18.11.2026: «фильтровать
   видимость или делать быстрый поиск как в Sales»): поле в заголовке, ▾ с
   галочками, ⚙ Columns, ширина и перенос колонок. Строки — те же
   (cutPieceRow): перетаскивание на лист, Shift+клик, Pri. Фильтр и
   сортировка общие у трёх полок (один scope cutList). */
function cutListColumns(ctx){
 const place=p=>{const a=ctx.at.get(p.piece);return a?a.sheet.no+' · '+(a.index+1):'';};
 /* Cut size — целиком: «143 15/16 × 95 15/16″» ~108 px текста; место — у Glass ID и Order. */
 return [{k:'piece',label:ctx.est?'Glass':'Glass ID',type:'text',td:1,w:72,v:p=>p.piece},
  {k:'size',label:'Cut size',type:'text',td:2,w:ctx.dir?146:124,minW:ctx.dir?146:124,v:p=>frac16(p.w)+' × '+frac16(p.h)+(p.shape?' shape':'')},
  {k:'order',label:'Order',type:'text',td:3,w:76,v:p=>p.order+' / '+p.line+(p.mark?' · '+p.mark:'')},
  {k:'customer',label:'Customer',type:'text',td:4,w:40,v:p=>p.customer||''},
  {k:'pri',label:'Pri',type:'number',td:5,w:46,v:p=>p.priority||''},
  {k:'sheet',label:'Sheet',type:'text',td:6,w:48,v:place}];
}
function cutListHTML(ctx){
 const max=cutUi.listLimit||200;
 const groups=[['Not on a sheet',ctx.waiting],['On sheets',ctx.onSheet],['Not cutting',ctx.off]];
 let shown=0,total=0,found=0;
 const body=groups.map(([label,list])=>{
  total+=list.length;
  if(!list.length)return '';
  let hits=list.length,pinned=false;const room=Math.max(0,max-shown);
  const table=slTable('cutList',{list,id:p=>p.piece,columns:()=>cutListColumns(ctx),rowHTML:p=>cutPieceRow(p,ctx.at.get(p.piece)||null,ctx.sel===p.piece,ctx.lock),
   firstTd:0,lead:28,acts:8,fill:'customer',cls:'cut-list',limit:room,pin:ctx.sel,found:r=>{hits=r.length;pinned=!!ctx.sel&&r.some(i=>i.o.id===ctx.sel);},
   noun:r=>r.length+' glass',empty:'Nothing matches the filters.'});
  shown+=Math.min(hits,room);found+=hits;
  /* Лимит 200 исчерпан выше — у полки только заголовок (стёкла — по Show 200 more),
     а не «Nothing matches the filters»: фильтр тут ни при чём. */
  const rows=hits&&!room&&!pinned?'':table;
  return `<div class="cut-list-head"${label==='Not on a sheet'?' data-cut-waiting':''}${label==='Not cutting'?' data-cut-off':''}>${label} · ${hits<list.length?hits+' of ':''}${list.length}</div>${rows}`;
 }).join('');
 total=found;
 /* Полоса выделения — в конце списка, прижата к низу окна списка: видна при
    любой прокрутке (сверху закреплены шапки групп и таблицы). */
 const n=cutPicks().size;
 const bulk=cutUiPreview()?'':`<div class="cut-bulk" data-cut-bulk ${n>1&&!ctx.lock?'':'hidden'}><b data-cut-bulk-n>${n} selected</b><label>Priority <input type="text" inputmode="numeric" maxlength="2" data-cut-bulk-pri placeholder="—" ${ctx.lock?'disabled title="Reset first"':''} aria-label="Priority for selected, 10 is the most urgent" ${onAct('change',cutUiPrioPicks,EL_VALUE)} ${onAct('paste',cutUiPrioPaste,EVENT,'')}></label><button type="button" class="cut-bulk-x" data-cut-bulk-clear aria-label="Clear selection" title="Clear selection" ${onAct('click',cutUiPicksClear)}>×</button></div>`;
 return `<div class="cut-list-found" data-cut-list-found>${total>shown?`Showing ${shown} of ${total}`:`${total} glass`}</div>${body}${total>shown?'<button type="button" class="cut-list-more" data-cut-list-more '+onAct('click',cutUiShowMore)+'>Show 200 more</button>':''}${bulk}`;
}
function cutUiShowMore(){
 const side=document.querySelector('.cut-side-scroll'),top=side&&side.scrollTop;
 cutUi.listLimit=(cutUi.listLimit||200)+200;render();
 const next=document.querySelector('.cut-side-scroll');if(next&&top!=null)next.scrollTop=top;
}
/* Прикидки «а что если»: только цифры, ничего не меняется. Use — сброс с
   этими параметрами и Build. */
function cutWhatTable(number,busy){
 if(busy||!cutWhat||cutWhat.batch!==number)return '';
 const sign=v=>v<-1e-9?`<b class="cut-win">−${cutNum(-v,1)} ft²</b>`:v>1e-9?`<span class="mut">+${cutNum(v,1)} ft²</span>`:'<span class="mut">—</span>';
 const estimated=cutWhat.rows.some(r=>r.estimated),rows=cutWhat.rows.map(r=>`<tr class="${r.now?'on':r.sub?'cut-what-sub':''}" data-cut-what-row="${esc(r.key||'now')}"><td>${r.sub?'<span class="mut">└ </span>':''}${esc(r.label)}</td><td class="n">${r.estimated?'≈':''}${r.sheets}</td><td class="n">${r.estimated?'≈':''}${cutNum(r.area,0)}</td><td class="n">${r.estimated?'≈':''}${cutNum(r.used,1)}%</td><td class="n">${r.now?'<span class="mut">now</span>':sign(r.delta)}</td>
  <td>${r.now?'':`<button type="button" class="gb-link" data-cut-what-use="${esc(r.key)}" ${onAct('click',cutUiWhatUse,String(number??''),String(r.key??''),String(r.label??''))}>Use</button>`}</td></tr>`).join('');
 return `<div class="cut-what" data-cut-what><div class="cut-what-head"><b>What if</b><span class="mut">${estimated?'≈ Fast estimate on large batches; Use runs the full Build':'Numbers only — nothing is changed'}</span><span class="sp"></span>
  <button type="button" class="gb-link" data-cut-what-close ${onAct('click',cutUiWhatClose)}>Close</button></div>
 <table class="sl-table"><thead><tr><th>Option</th><th class="n">Sheets</th><th class="n">ft²</th><th class="n">Used</th><th class="n">Difference</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
/* Одинаковый рисунок — те же физические координаты, размеры, повороты и
   контуры. ID заказов различаются и не мешают свернуть повторяющиеся листы. */
function cutUiPattern(sheet,group,source){
 const z=sheet.size||group.sheet;
 const pieces=sheet.pieces.map(p=>{
  const src=source.get(p.piece)||{};
  return [p.x,p.y,p.w,p.h,cutPieceTurn(p),!!p.shape,+p.pad||0,!!p.locked,
   p.shape?[src.pts||[],src.holes||[],src.cutouts||[]]:null];
 }).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]);
 return JSON.stringify([z.w,z.h,!!sheet.locked,sheet.flip||[],sheet.stock||[],pieces]);
}
function cutUiPatternRuns(group,pieces){
 const source=new Map(pieces.map(p=>[p.piece,p])),out=[];
 for(const sheet of group.sheets){
  const signature=cutUiPattern(sheet,group,source),last=out[out.length-1];
  if(last&&last.signature===signature&&last.last.no+1===sheet.no)last.last=sheet;
  else out.push({first:sheet,last:sheet,signature});
 }
 return out;
}
/* Склад листов в раскрое (Inventory PR 3, владелец 14.10.2026): у размера —
   сколько свободно, после Build — «need 5 · free 2», красным при нехватке.
   Только подсказка: Build, Qty и укладку не меняет. Стекло, которое ещё ни
   разу не пересчитывали, — «not counted» серым: его число не правдивое. */
function cutUiSheetHint(hints,x,built){
 const z=invSize(x.w,x.h),h=z&&hints.get(z.w+'x'+z.h)||{need:0,free:0,counted:false},need=built&&h.need;
 /* Число всегда; «not counted» — лежит по движениям, пересчётом не проверено (17.11.2026). */
 const text=(need?'need '+h.need+' · ':'')+'free '+h.free+(h.counted?'':' · not counted'),short=h.counted&&(need?h.need>h.free:h.free<0);
 return `<div class="cut-size-free${short?' short':''}${h.counted?'':' mut'}" data-cut-free="${esc(z?z.w+'x'+z.h:'')}">${esc(text)}</div>`;
}
/* Строка Short над листом — по всем стёклам собранного раскроя. */
function cutUiShortHTML(number,plan){
 if(typeof invBatchSheetHints!=='function'||!accessCan('inventory'))return '';
 const rows=plan.groups.flatMap(g=>[...invBatchSheetHints(number,g.glass).entries()].filter(([k,h])=>h.counted&&h.need>h.free).map(([k,h])=>{const [w,hh]=k.split('x');return g.glass+' '+frac16(+w)+' × '+frac16(+hh)+' — need '+h.need+', free '+h.free;}));
 return rows.length?`<div class="ncr-warning" data-cut-short>Short: ${esc(rows.join('; '))}</div>`:'';
}
function cutUiSizeQueue(group){
 if(!group||!group.sheets.length)return '';
 const sizes=new Map();group.sheets.forEach(s=>{const z=s.size||group.sheet,k=cutSizeId(z),row=sizes.get(k)||{key:k,size:z,nos:[]};row.nos.push(s.no);sizes.set(k,row);});
 const order=cutSizeOrder(group),blocked=group.sheets.some(s=>s.locked||(s.stock||[]).length);
 const contiguous=[...sizes.values()].every(row=>row.nos[row.nos.length-1]-row.nos[0]+1===row.nos.length);
 const range=row=>{const runs=[];row.nos.forEach(n=>{const last=runs[runs.length-1];if(last&&last[1]+1===n)last[1]=n;else runs.push([n,n]);});return runs.map(([a,b])=>a===b?String(a):a+'–'+b).join(', ');};
 return `<div class="cut-size-queue" data-cut-size-queue><span class="cut-size-queue-title">Cutting order</span>${order.map((k,i)=>{
  const row=sizes.get(k);if(!row)return '';
  return `<div class="cut-size-block${row.nos.includes(cutUi.sheet)?' on':''}" data-cut-size-block="${esc(k)}"><button type="button" class="cut-size-jump" data-cut-size-jump="${esc(k)}" ${onAct('click',cutUiSheet,String(group.glass??''),row.nos[0])}><b>${esc(frac16(row.size.w))} × ${esc(frac16(row.size.h))}″</b><small>${row.nos.length} sheets · ${range(row)}</small></button><button type="button" class="cut-size-order-btn" data-cut-size-earlier="${esc(k)}" title="Move size earlier" aria-label="Move ${esc(k)} earlier" ${blocked||i===0?'disabled':''} ${onAct('click',cutUiSizeMove,String(group.glass??''),String(k??''),-1)}>↑</button><button type="button" class="cut-size-order-btn" data-cut-size-later="${esc(k)}" title="Move size later" aria-label="Move ${esc(k)} later" ${blocked||i===order.length-1?'disabled':''} ${onAct('click',cutUiSizeMove,String(group.glass??''),String(k??''),1)}>↓</button></div>`;
 }).join('')}${contiguous?'':`<button type="button" class="cut-size-group" data-cut-size-group ${blocked?'disabled title="Unlock sheets and release stock first"':''} ${onAct('click',cutUiSizeGroup,String(group.glass??''))}>Group sizes</button>`}</div>`;
}
/* Одни и те же данные нужны и шапке батча, и рабочей области. Шапка живёт
   снаружи карточки раскроя, поэтому состояние собирается общей функцией. */
function cutLayoutState(b){
 const s=cutUiState(b.number),stored=cutPlanFor(b.number),built=!!(stored&&!stored.reset);
 const plan=built||stored&&!cutPlanStale(b.number)?stored:cutPlanDraft(b.number);
 const stale=built&&cutPlanStale(b.number),busy=!!(cutBusy&&cutBusy.batch===b.number),lock=built||!!cutBusy;
 const pieces=cutPiecesOf(b.number,plan.settings||{}),laid=plan.groups.some(g=>g.sheets.length),live=pieces.filter(p=>!p.off).length;
 const group=plan.groups.find(g=>g.glass===s.glass)||plan.groups[0];
 const sheet=group&&(group.sheets.find(x=>x.no===s.sheet)||group.sheets[0]);
 return {s,stored,built,plan,stale,busy,lock,pieces,laid,live,group,sheet};
}
/* Настройки Trim X и Trim Y — минимум; на конкретном листе первый нижний
   или левый рез может уйти дальше. Система это решила — значит, говорит:
   «если система приняла решение, то пусть скажет» (владелец, 5 октября 2026).
   extra — наибольшая прибавка, для короткой метки на вкладке листа. */
function cutAutoTrimInfo(group,sheet){
 if(!group||!sheet||!sheet.pieces.length)return null;
 const params=cutGroupParams(group,sheet.size||group.sheet);
 const edges=[{edge:'trimX',label:'Trim X',side:'Bottom',actual:cutEffectiveTrimX(sheet,params)},{edge:'trimY',label:'Trim Y',side:'Left',actual:cutEffectiveTrimY(sheet,params)}]
  .map(e=>Object.assign(e,{minimum:+params[e.edge]||0})).filter(e=>e.actual>e.minimum+1e-6).map(e=>Object.assign(e,{extra:cutRound(e.actual-e.minimum)}));
 return edges.length?{edges,extra:Math.max(...edges.map(e=>e.extra))}:null;
}
/* Используем широкое пустое место справа от названия батча. Здесь два уровня
   результата: накопительно Sheets 1–N и открытый лист. Все кнопки обоих
   уровней тоже наверху, поэтому карточка начинается сразу со списка и листа. */
function cutLayoutHeader(b,status){
 const v=cutLayoutState(b),{built,plan,busy,lock,laid,live,group,sheet}=v,pct=busy?Math.min(99,Math.round(cutBusy.pct*100)):0,est=!!b.estimate;
 const buildActs=busy?`<div class="cut-progress" data-cut-progress role="progressbar" aria-label="${esc(cutBusy.label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><span class="cut-progress-pct" data-cut-progress-pct>${esc(cutBusy.label)} · ${pct}%</span><button type="button" data-cut-cancel ${onAct('click',cutUiCancel)}>Cancel</button>`
  :`<button type="button" class="pri" data-cut-run ${lock?`disabled title="${built?'Reset first':'Building'}"`:''} ${onAct('click',cutUiBuild,String(b.number??''))}>Build</button>`;
 const whatActs=built&&!busy?`<button type="button" class="cut-icon-btn" data-cut-whatif title="What if" aria-label="What if" ${onAct('click',cutUiWhatIf,String(b.number??''))}>${ico('whatif')}</button><button type="button" class="cut-icon-btn" data-cut-reset-plan title="Reset layout" aria-label="Reset layout" ${onAct('click',cutUiReset,String(b.number??''))}>${ico('reset')}</button>`:'';
 const trialAct=built&&!busy&&!est&&sheet&&sheet.pieces.length?`<button type="button" class="cut-icon-btn" data-cut-trial-open title="Export to machine" aria-label="Export to machine" aria-haspopup="menu" ${onAct('click',cutUiTrialMenu,EVENT)}>${ico('download')}</button>`:'';
 const statusBadge=`<span class="gb-status ${status==='Awaiting cutting'?'wait':status==='Cutting started'?'cut':status==='Cutting complete'?'done':'off'}" data-batch-status>${esc(status)}</span>`;
 const total=laid?cutSumTotal(plan,group,sheet):`<div class="cut-head-unbuilt"><b data-cut-stats>Not built</b><span class="mut">${live} glass</span></div>`;
 const sheetCuts=sheet&&typeof cutSheetCutsFor==='function'?cutSheetCutsFor(group,sheet):null,autoTrim=cutAutoTrimInfo(group,sheet);
 const extras=sheet?`${autoTrim?autoTrim.edges.map(e=>`<span class="cut-auto-trim" data-cut-auto-trim="${esc(frac16(e.extra))}" data-cut-auto-trim-edge="${e.edge}" title="${e.side} ${e.label} increased on this sheet">${e.label} ${esc(frac16(e.minimum))}″ → ${esc(frac16(e.actual))}″ <b>+${esc(frac16(e.extra))}″</b></span>`).join(''):''}
  ${sheetCuts&&!sheetCuts.ok?`<span class="pill bad" data-cut-not-cuttable>Not cuttable</span>${est?'':`<button type="button" data-cut-repack ${onAct('click',cutUiRepack,String(group.glass??''),sheet.no)}>Re-pack sheet</button>`}`:''}`:'';
 const sheetActs=sheet&&!est?`<div class="cut-page-sheet-actions">${sheet.pieces.length?`<button type="button" data-cut-move-sheet ${onAct('click',cutUiMoveMenu,EVENT,String(group.glass??''),sheet.no)}>Move to batch ▾</button>`:''}
   <button type="button" class="cut-icon-btn dl" data-cut-sheet-delete title="Delete sheet" aria-label="Delete sheet" ${onAct('click',cutUiSheetDelete,String(group.glass??''),sheet.no)}>−</button><button type="button" data-cut-sheet-add aria-haspopup="menu" title="Add empty sheet" ${onAct('click',cutUiSheetAddMenu,EVENT,String(group.glass??''),sheet.no)}>+ Sheet ▾</button>
   <button type="button" class="cut-icon-btn${sheet.locked?' on':''}" data-cut-sheet-lock title="${sheet.locked?'Unlock sheet':'Lock sheet'}" aria-label="${sheet.locked?'Unlock sheet':'Lock sheet'}" ${onAct('click',cutUiSheetLock)}>${ico(sheet.locked?'unlock':'lock')}</button></div>`:'';
 const problem=sheetCuts&&!sheetCuts.ok?`<div class="cut-page-problem" data-cut-problem>${esc(cutRepackNotice||cutCutIssue(sheetCuts))}</div>`:'';
 const sheetState=sheet?`<div class="cut-page-sheet" data-cut-page-sheet><div class="cut-page-sheet-summary"><b>Sheet ${sheet.no}</b>${cutSumSheet(group,sheet)}
  ${extras}</div>
  ${sheetActs}</div>${problem}`:'';
 const fullLabel=cutFull?'Exit full screen':'Full screen';
 const pageActs=`<div class="cut-page-actions">
  <div class="cut-page-tools">${est?'':`<button type="button" class="cut-icon-btn" data-cut-print title="Print" aria-label="Print stickers, drawings, layouts" ${busy?'disabled':''} ${onAct('click',stkOpenForBatch,String(b.number??''))}>${ico('printer')}</button>`}${trialAct}${whatActs}</div>
  <div class="cut-page-primary">${buildActs}${plan.groups.length?`<button type="button" class="cut-icon-btn" data-cut-full title="${fullLabel}" aria-label="${fullLabel}" ${onAct('click',cutUiFull)}>${ico(cutFull?'collapse':'expand')}</button>`:''}${statusBadge}</div></div>`;
 /* Собранный раскрой: две строки — «Sheets 1–N» и «Sheet N» — одна невидимая
    таблица: Used % под Used %, Used под Used, Scrap под Scrap… (владелец,
    18.11.2026: «выровнять по строкам как таблично, но без видимой таблицы»).
    Подписи — в первой строке, во второй только числа. */
 if(laid&&sheet)return `<div class="cut-page-summary cut-head-grid" data-cut-page-summary>${cutHeadRows(plan,group,sheet,pageActs,extras,sheetActs||'<span></span>')}${problem}</div>`;
 return `<div class="cut-page-summary" data-cut-page-summary><div class="cut-page-total">${total}${pageActs}</div>${sheetState}</div>`;
}
/* Строки шапки: подпись, восемь колонок цифр, место для пометок листа, кнопки. */
function cutHeadRows(plan,group,sheet,pageActs,extras,sheetActs){
 const upto=group.sheets.filter(x=>x.no<=sheet.no),s=cutTotals([Object.assign({},group,{sheets:upto})]);
 const n=upto.reduce((a,x)=>a+(x.stock||[]).length,0),total=group.sheets.reduce((a,x)=>a+x.pieces.length,0)+(group.unplaced||[]).length;
 const z=sheet.size||group.sheet,area=cutArea(z.w,z.h),id=/^S-/.test(z.key||'')?z.key:'',sn=(sheet.stock||[]).length,keep=(sheet.stock||[]).reduce((a,x)=>a+cutArea(x.w,x.h),0);
 const val=(v,kind,main,label)=>`<div class="cut-tile${kind?' cut-'+kind:''}"${main?' data-cut-used-pct':''}><b>${v}</b>${label?`<small class="cut-narrow-label">${label}</small>`:''}</div>`;
 const head=[['Used %',cutNum(s.usedPct,1)+'%','use',1],['Used',cutNum(s.used,1)+' ft²','use'],['Scrap',cutNum(s.gross,1)+' ft²','waste'],['Net',cutNum(s.net,1)+' ft²','waste'],['Net %',cutNum(s.netPct,1)+'%','waste'],
  ['Sheets',s.sheets],['Pieces',s.placed+' / '+total],['To stock',n?n+' · '+cutNum(s.keep,1)+' ft²':'0']];
 const cur=[[cutNum(cutPct(sheet.used,area),1)+'%','use',1],[cutNum(sheet.used,1)+' ft²','use'],[cutNum(sheet.gross,1)+' ft²','waste'],[cutNum(sheet.net,1)+' ft²','waste'],[cutNum(cutPct(sheet.net,area),1)+'%','waste'],
  ['',''],[sheet.pieces.length+' pcs',''],[sn?sn+' · '+cutNum(cutFt2(keep),1)+' ft²':'0','']];
 /* Подписи — отдельной строкой заголовков над колонками (владелец, 18.11.2026:
    «Used, Scrap, Net — колонкой, а не доп. текстом в строчку»). */
 return `<div class="cut-hrow cut-hhead" data-cut-head-labels><span class="cut-hpad"></span><span></span>${head.map(([l])=>`<small class="cut-hlabel">${l}</small>`).join('')}<span></span><span></span></div>
  <div class="cut-hrow" data-cut-total><span class="cut-hpad"></span><span class="cut-tiles-cap">Sheets 1–${sheet.no}</span>${head.map(([l,v,k,m])=>val(v,k,m,l)).join('')}<span class="cut-hgap"></span>${pageActs}</div>
  <div class="cut-hrow" data-cut-page-sheet><span class="cut-hpad"></span><span class="cut-hcap"><b>Sheet ${sheet.no}</b> <span class="cut-sheet-size">${id?`<span class="pill ok">${esc(id)}</span> `:''}${esc(frac16(z.w))} × ${esc(frac16(z.h))}″</span></span><div class="cut-hrow" data-cut-current>${cur.map(([v,k,m])=>val(v,k,m)).join('')}</div><span class="cut-hgap cut-page-sheet-summary">${extras}</span>${sheetActs}</div>`;
}
function viewCutLayout(b){
 /* Собранный раскрой — параметры закрыты, правится только раскладка;
    сброшенный (и раскроя ещё нет) — черновик по текущим стёклам батча:
    сначала параметры, потом Build. */
 const {s,stored,built,plan,stale,busy,lock,pieces,laid,live,group,sheet}=cutLayoutState(b),est=!!b.estimate;
 /* Отмена / Hold units после раскроя: какие стёкла ушли — в предупреждение и красным на лист. */
 const changed=est||!built?null:glassBatchStale(b);
 /* Про пустой размер листа говорит жёлтый блок с полями — красная строка
    над ним повторяла бы то же самое. */
 const need=cutNeedSizes(b,plan,pieces),own=cutNotice&&!(need&&/^No sheet size/.test(cutNotice));
 const info=cutInfo?`<div class="cut-info" data-cut-info>${esc(cutInfo.text)}${cutInfo.batch?`<button type="button" class="gb-link" data-cut-open-batch ${onAct('click',cutUiOpenBatch,String(cutInfo.batch??''))}>Open ${esc(cutInfo.batch)}</button>`:''}</div>`:'';
 const notice=(own?`<div class="ncr-error" role="alert" data-cut-error>${esc(cutNotice)}</div>`:stale||changed?`<div class="ncr-warning${changed?' cut-stale-stop':''}" data-cut-stale>⚠ ${est?'Orders or quotes changed':'Batch changed'} after the layout${changed?' · '+esc(changed.text):''} — ${changed?`<button type="button" class="pri sm" data-cut-rebuild ${onAct('click',cutUiRebuild,String(b.number))}>Rebuild sheets</button> or Reset, then Build.`:'Reset, then Build.'}${changed?`<span class="gb-stale-list" data-cut-stale-list>${esc(glassBatchGoneRows(b,changed).slice(0,6).map(r=>r[0]).join('; ')+(changed.gone.size>6?'; +'+(changed.gone.size-6)+' more':''))}</span>`:''}</div>`:'')+info+cutWhatTable(b.number,busy);
 const short=!est&&built?cutUiShortHTML(b.number,plan):'';
 if(!plan.groups.length)return `${notice}${need}<p class="mut cut-empty">${est?'Nothing to lay out: tick an order or quote with glass.':'Build lays this batch on sheets: one glass, orders mixed, rectangles cut edge to edge. Sheet sizes: glass supply rows and Master Data → Cutting.'}</p>`;
 const at=id=>cutFind(plan,id);
 const placed=new Set(),locations=new Map();plan.groups.forEach(g=>g.sheets.forEach(x=>x.pieces.forEach((p,i)=>{placed.add(p.piece);locations.set(p.piece,{group:g,sheet:x,piece:p,index:i});})));
 /* В прикидке из Sales бывает несколько типов стекла сразу; список слева —
    только того, что выбран кнопками над листом (владелец, 2 октября 2026:
    «как я могу выбрать тип стекла»). У батча список прежний. */
 const listed=est&&group?pieces.filter(p=>p.glass===group.glass&&p.mm===group.mm):pieces;
 const waiting=listed.filter(p=>!p.off&&!placed.has(p.piece)),onSheet=listed.filter(p=>placed.has(p.piece)),off=listed.filter(p=>p.off);
 const rows=list=>cutSortPieces(list,at).map(p=>cutPieceRow(p,at(p.piece),s.sel===p.piece,lock)).join('');
 const sortMark=by=>s.sort&&s.sort.by===by?(s.sort.dir>0?' ▲':' ▼'):'';
 const sortTh=(by,label,cls)=>`<th${cls?' class="'+cls+'"':''}><button type="button" class="gb-link cut-sort${s.sort&&s.sort.by===by?' on':''}" data-cut-sort="${by}" ${onAct('click',cutUiSort,String(by))}>${label}${sortMark(by)}</button></th>`;
 const listTable=body=>`<table class="sl-table cut-list"><thead><tr><th></th>${sortTh('piece',est?'Glass':'Glass ID')}${sortTh('size','Cut size')}${sortTh('order','Order')}${sortTh('customer','Customer')}${sortTh('pri','Pri','n')}${sortTh('sheet','Sheet','n')}</tr></thead><tbody>${body}</tbody></table>`;
 cutListCtx={dir:listed.some(p=>p.lay!=null),batch:b.number,waiting,onSheet,off,at:locations,sel:s.sel,lock,est,table:listTable,sort:list=>cutSortPieces(list,at)};
 const selAt=s.sel?at(s.sel):null,selSrc=pieces.find(p=>p.piece===s.sel);
 const actions=selSrc?`<div class="cut-actions" data-cut-actions><b>${esc(selSrc.piece)}</b><span class="mut">${esc(frac16(selSrc.w))} × ${esc(frac16(selSrc.h))}″ · ${esc(selSrc.order)} / ${selSrc.line}</span><span class="sp"></span>
  <button type="button" data-cut-rotate ${selAt?'':'disabled'} ${onAct('click',cutUiRotate)}>Rotate 90°</button>
  ${selSrc.shape?`<button type="button" data-cut-rotate-180 ${selAt?'':'disabled'} ${onAct('click',cutUiRotate,2)}>Rotate 180°</button>`:''}
  <button type="button" data-cut-take ${selAt?'':'disabled'} ${onAct('click',cutUiTake)}>Take off</button>
  <button type="button" class="${selAt&&selAt.piece.locked?'on':''}" data-cut-lock ${selAt?'':'disabled'} ${onAct('click',cutUiLock)}>${selAt&&selAt.piece.locked?'Unlock':'Lock'}</button></div>`:'';
 /* Одинаковые соседние схемы сворачиваются только в навигации: каждый лист,
    его номер и печать остаются отдельными. Перенос на диапазон требует
    раскрытия — иначе неясно, на какой именно лист класть деталь. */
 const tab=x=>{const z=x.size||group.sheet,trim=cutAutoTrimInfo(group,x);return `<button type="button" class="${x.no===sheet.no?'on':''}" data-cut-tab="${x.no}" ${onAct('dragover',actPrevent,EVENT)} ${onAct('drop',cutUiTabDrop,EVENT,String(group.glass??''),x.no)} ${onAct('click',cutUiSheet,String(group.glass??''),x.no)}><b>${x.no}${x.locked?' 🔒':''}</b><small>${x.pieces.length} pcs · ${cutPct(x.used,cutArea(z.w,z.h))}%${(x.stock||[]).length?' · S'+x.stock.length:''}</small>${trim?`<small class="cut-tab-trim" data-cut-tab-trim="${esc(frac16(trim.extra))}">Trim +${esc(frac16(trim.extra))}″</small>`:''}</button>`;};
 const runs=group&&group.sheets.length?cutUiPatternRuns(group,pieces):[];
 const tabs=runs.map(run=>{
  const a=run.first.no,b=run.last.no;if(a===b)return tab(run.first);
  const key=group.glass+'|'+a+'-'+b,expanded=!!(s.expanded||{})[key],size=run.first.size||group.sheet;
  const rangeTrim=cutAutoTrimInfo(group,run.first);
  const toggle=`<button type="button" class="cut-repeat-toggle${!expanded&&sheet.no>=a&&sheet.no<=b?' on':''}" data-cut-range="${a}-${b}" aria-expanded="${expanded}" title="${expanded?'Collapse':'Expand'} identical sheets ${a}–${b}" ${onAct('click',cutUiRange,String(group.glass??''),a,b)}><b>${a}–${b} <span>${expanded?'▴':'▾'}</span></b><small>${b-a+1} identical · ${esc(frac16(size.w))} × ${esc(frac16(size.h))}″</small>${rangeTrim?`<small class="cut-tab-trim" data-cut-range-trim="${esc(frac16(rangeTrim.extra))}">Trim +${esc(frac16(rangeTrim.extra))}″</small>`:''}</button>`;
  return toggle+(expanded?group.sheets.slice(a-1,b).map(tab).join(''):'');
 }).join('');
 const queue=est?'':cutUiSizeQueue(group);
 const strip=!group||!group.sheets.length?'':`<div class="cut-strip-wrap"><div class="cut-strip-nav"><button type="button" class="cut-strip-step" data-cut-first ${sheet.no<=group.sheets[0].no?'disabled':''} ${onAct('click',cutUiEdge,String(group.glass??''),false)} title="First sheet" aria-label="First sheet">${ico('first')}</button><button type="button" class="cut-strip-step" data-cut-prev ${sheet.no<=group.sheets[0].no?'disabled':''} ${onAct('click',cutUiStep,String(group.glass??''),-1)} title="Previous sheet" aria-label="Previous sheet">${ico('previous')}</button></div>
  <div class="cut-strip" data-cut-strip>${tabs}</div>
  <div class="cut-strip-nav"><button type="button" class="cut-strip-step" data-cut-next ${sheet.no>=group.sheets[group.sheets.length-1].no?'disabled':''} ${onAct('click',cutUiStep,String(group.glass??''),1)} title="Next sheet" aria-label="Next sheet">${ico('next')}</button><button type="button" class="cut-strip-step" data-cut-last ${sheet.no>=group.sheets[group.sheets.length-1].no?'disabled':''} ${onAct('click',cutUiEdge,String(group.glass??''),true)} title="Last sheet" aria-label="Last sheet">${ico('last')}</button></div><span class="mut cut-strip-count">${sheet.no} / ${group.sheets.length}</span></div>`;
 const glasses=plan.groups.length>1?`<div class="stk-seg cut-glass">${plan.groups.map(g=>`<button type="button" class="${g.glass===group.glass?'on':''}" data-cut-glass="${esc(g.glass)}" ${onAct('click',cutUiSheet,String(g.glass??''),1)}>${esc(glassCodeLabel(g.glass))} · ${g.mm} mm${est?' · '+pieces.filter(p=>!p.off&&p.glass===g.glass&&p.mm===g.mm).length+' pcs':''}</button>`).join('')}</div>`:'';
 /* Все переменные правятся здесь же: склад листов прогона и параметры реза.
    Master Data остаётся значением по умолчанию. */
 const pick=group&&plan.sheetPick&&plan.sheetPick[group.glass]||{},stock=group?cutStockFor(group.glass,pick,group.mm,b.number):[];
 const allSizes=group?cutSheetOptions(group.glass):[];
 const dis=lock?'disabled':'';
 /* Минимальный остаток не двигает стёкла — его можно менять и в собранном. */
 const num=(label,field,value,ph)=>`<label>${label} <input type="text" data-cut-param="${field}" value="${esc(value)}" ${ph?'placeholder="'+ph+'"':''} ${cutBusy||built&&!/^minOffcut/.test(field)?'disabled':''} ${onAct('change',cutUiParam,String(group.glass??''),String(field),EL_VALUE)}></label>`;
 /* У каждого размера свои Trim и Border — прямо в строке размера. */
 /* Строки склада: размеры стекла и строки «+ same size» этого прогона. У
    каждой — сколько листов ушло, Used % и отход по листам этого размера:
    «мне нужно видеть % использования и мусора по каждому из добавленных
    типов» (владелец, 18 сентября 2026). Какие размеры брать и сколько
    каждого, решает укладчик: галочка — размер можно брать, Qty — сколько
    листов есть. Кнопки use first больше нет. */
 const variants=(pick.sizes||[]).filter(x=>x&&x.base&&+x.w>0&&+x.h>0).map(x=>({key:x.key,base:x.base,w:+x.w,h:+x.h,supplier:''}));
 /* Куски со стеллажа: отмеченные — в таблице под полоской From stock, каждый
    штучный; остальные — в свёрнутом блоке Offcuts on the rack (владелец,
    18.11.2026: «список очень длинный, чтобы добавить новый размер листа,
    нужно скролить в самый низ»). Укладчик возьмёт кусок, только если так
    уйдёт меньше ft². */
 const fromStock=group&&!est?cutStockPieces(group.glass,group.mm,b.number):[];
 const picked=fromStock.filter(x=>stock.some(r=>r.key===x.key)),rack=fromStock.filter(x=>!picked.includes(x));
 const stockHints=group&&!est&&typeof invBatchSheetHints==='function'&&accessCan('inventory')?invBatchSheetHints(b.number,group.glass):null;
 /* Свои размеры этого батча (cutAddBatchSize): после размеров стекла, до кусков. */
 const ownSizes=(pick.sizes||[]).filter(x=>x&&x.own&&+x.w>0&&+x.h>0).map(x=>({key:x.key,w:+x.w,h:+x.h,supplier:'',own:true}));
 const rowsAll=allSizes.map(x=>Object.assign({},x,{key:cutSheetKey(x)})).concat(ownSizes).flatMap(x=>[x].concat(variants.filter(v=>v.base===x.key)));
 /* Собранный раскрой: строку без листов можно отметить и поправить — для
    Build the rest; строка, на которой лежат листы, — только после Reset. */
 const rowDis=key=>cutBusy||built&&(est||!cutStockRowFree(plan,group.glass,key))?'disabled':'';
 /* Панель листов — вариант C владельца (17.11.2026): одна ровная таблица,
    колонка In stock, подсказок на экране нет — порядок работы в руководстве
    (docs/manual/optimization.*). */
 const stockRow=x=>{const key=x.key,row=stock.find(r=>r.key===key),on=!!row,mine=group.sheets.filter(sh=>cutSheetKey(sh.size||group.sheet)===key),used=mine.length,dis=rowDis(key);
  const pr=cutGroupParams(group,{key,w:x.w,h:x.h}),area=mine.reduce((a,sh)=>a+cutArea(x.w,x.h),0),u=mine.reduce((a,sh)=>a+sh.used,0),net=mine.reduce((a,sh)=>a+sh.net,0);
  const nums=used?`<b>${used}</b> · ${cutPct(u,area)}% used · ${cutPct(net,area)}% waste · ${cutFt2(net)} ft²`:'<span class="mut">—</span>';
  /* Склад листов (erp/inventory): сколько лежит и сколько возьмёт этот раскрой. */
  const inv=x.stock?'<span class="mut">1 piece</span>':x.base?'':stockHints?cutUiSheetHint(stockHints,x,built):'<span class="mut">—</span>';
  /* Offset: лист в раскрое меньше со всех краёв (стол Maver), склад — настоящий размер. */
  const set=(pick.sizes||[]).find(r=>r&&r.key===key),inset=set&&+set.inset>0?+set.inset:0;
  const laid=inset?`<div class="cut-size-laid" data-cut-laid="${esc(key)}">laid as ${esc(frac16(cutRound(x.w-2*inset)))} × ${esc(frac16(cutRound(x.h-2*inset)))}″</div>`:'';
  const edge=(f,label)=>`<td><input type="text" data-cut-edge-${f.toLowerCase()} value="${esc(frac16(pr[f]))}" ${dis} aria-label="${label} ${esc(key)}" ${onAct('change',cutUiStock,String(group.glass??''),String(key??''),String(f),EL_VALUE)}></td>`;
  const qty=x.stock?'<span class="mut">1</span>':`<input type="number" min="0" step="1" data-cut-qty value="${row&&row.limit?row.limit:''}" placeholder="all" ${dis} aria-label="Sheets available ${esc(key)}" ${onAct('change',cutUiStock,String(group.glass??''),String(key??''),'limit',EL_VALUE)}>`;
  const acts=x.stock?'':x.base?`<button type="button" class="gb-link dl" data-cut-same-remove="${esc(key)}" ${lock?'disabled':''} aria-label="Remove ${esc(key)}" ${onAct('click',cutUiSameSizeRemove,String(group.glass??''),String(key??''))}>×</button>`
   :`<button type="button" class="gb-link" data-cut-same="${esc(key)}" ${lock?'disabled':''} ${onAct('click',cutUiSameSize,String(group.glass??''),String(key??''))}>+ same size</button>`
    +(x.own&&!used&&!cutBusy&&!(est&&built)?`<button type="button" class="gb-link dl" data-cut-batch-size-drop="${esc(key)}" ${dis} aria-label="Remove ${esc(key)}" ${onAct('click',cutUiBatchSizeDrop,String(group.glass??''),String(key??''))}>×</button>`
     :x.shop&&!used&&!lock&&!est?`<button type="button" class="gb-link dl" data-cut-size-drop="${esc(key)}" ${dis} aria-label="Delete ${esc(key)} everywhere" ${onAct('click',cutUiSizeDrop,String(key??''))}>×</button>`:'');
  return `<tr class="cut-stock-row${on?'':' off'}" data-cut-stock="${esc(key)}">
   <td><input type="checkbox" data-cut-use aria-label="Use ${esc(key)}" ${on?'checked':''} ${dis} ${onAct('change',cutUiStockUse,String(group.glass??''),String(key??''),EL_CHECKED)}></td>
   <td class="cut-size-name">${x.stock?`<span class="pill ok">${esc(x.id)}</span> `:''}<b>${esc(frac16(x.w))} × ${esc(frac16(x.h))}</b>${x.base?' <span class="mut">· '+esc(key.split('#')[1])+'</span>':''}${x.own?' <span class="pill info">'+(est?'this preview':'this batch')+'</span>':''}${laid}</td>
   <td class="cut-size-instock" data-cut-instock="${esc(key)}">${inv}</td>
   <td>${qty}</td>
   <td><input type="text" data-cut-inset value="${inset?esc(frac16(inset)):''}" placeholder="0" ${dis} aria-label="Offset ${esc(key)}" ${onAct('change',cutUiStock,String(group.glass??''),String(key??''),'inset',EL_VALUE)}></td>
   ${edge('trimX','Trim X')}${edge('trimY','Trim Y')}${edge('borderX','Border X')}${edge('borderY','Border Y')}${edge('minDist','Min dist')}
   <td class="cut-size-nums" data-cut-size-nums="${esc(key)}">${nums}</td>
   <td class="cut-size-acts">${acts}</td></tr>`;};
 const stockRows=rowsAll.map(stockRow).join('');
 const pickedRows=picked.length?`<tr class="cut-stock-band" data-cut-stock-band><td colspan="12">From stock · ${picked.length} in this cut</td></tr>`+picked.map(stockRow).join(''):'';
 /* Блок кусков: свёрнут; галочка «fits not-placed glass» (есть стёкла без
    листа) — только куски, куда войдёт хоть одно из них; поиск — по размеру
    или номеру S-. Владелец, 18.11.2026: «10 видимых, остальные скролятся;
    сортировка важна не от номера, а от размера, и мне нужно кликать» —
    видно 10 строк, остальные прокруткой; клик по заголовку сортирует,
    по умолчанию Size, крупные сверху. */
 const homeless=group&&!est?waiting.filter(p=>p.glass===group.glass&&p.mm===group.mm):[],fitP=group?Object.assign({},group.params,{follow:!(group.pick&&group.pick.follow===false)}):null;
 const fitsAny=x=>homeless.some(p=>cutFitsIn(p,x.w,x.h,fitP));
 const rackFit=homeless.length>0&&s.rackFit!==false,rackQ=String(s.rackQ||'').trim().toLowerCase();
 const rackText=x=>(x.id+' '+frac16(x.w)+' × '+frac16(x.h)+' '+frac16(x.w)+' x '+frac16(x.h)).toLowerCase();
 const rackFrom=id=>{const r=(DB.stockOffcut||[]).find(o=>o&&o.id===id);return r?r.batch+(r.sheet?' · sheet '+r.sheet:''):'';};
 const rs=s.rackSort||{by:'size',dir:-1},rackKey={id:x=>x.id,size:x=>[x.w,x.h],ft2:x=>x.w*x.h,from:x=>rackFrom(x.id)}[rs.by]||(x=>[x.w,x.h]);
 const rackCmp=(a,c)=>{const A=rackKey(a),C=rackKey(c);const d=Array.isArray(A)?A[0]-C[0]||A[1]-C[1]:typeof A==='number'?A-C:String(A).localeCompare(String(C),undefined,{numeric:true});return d*rs.dir||a.id.localeCompare(c.id);};
 const rackShown=rack.filter(x=>(!rackFit||fitsAny(x))&&(!rackQ||rackText(x).includes(rackQ))).sort(rackCmp);
 const rackTh=(by,label,cls)=>`<th${cls?' class="'+cls+'"':''}><button type="button" class="gb-link cut-sort${rs.by===by?' on':''}" data-cut-rack-sort="${by}" ${onAct('click',cutUiRackSort,String(by))}>${label}${rs.by===by?(rs.dir>0?' ▲':' ▼'):''}</button></th>`;
 const rackBlock=!rack.length?'':`<div class="cut-rack" data-cut-rack>
  <div class="cut-rack-head"><button type="button" class="gb-link cut-rack-toggle" data-cut-rack-toggle aria-expanded="${!!s.rackOpen}" ${onAct('click',cutUiRack,'Open',!s.rackOpen)}><b>${s.rackOpen?'▴':'▾'} Offcuts on the rack · ${rack.length}</b></button>
   ${s.rackOpen?`<span class="sp"></span><input type="text" data-cut-rack-q value="${esc(s.rackQ||'')}" placeholder="size or S-…" aria-label="Find offcut" ${onAct('change',cutUiRack,'Q',EL_VALUE)}>
   ${homeless.length?`<label class="chk"><input type="checkbox" data-cut-rack-fit ${rackFit?'checked':''} ${onAct('change',cutUiRack,'Fit',EL_CHECKED)}> fits not-placed glass</label>`:''}`:''}</div>
  ${s.rackOpen?`<div class="cut-rack-scroll" data-cut-rack-scroll style="${cutSizeStyle('rack')}"><table class="cut-stock cut-rack-list"><thead><tr><th></th>${rackTh('id','Stock')}${rackTh('size','Size')}${rackTh('ft2','ft²','n')}${rackTh('from','From')}</tr></thead><tbody>${rackShown.map(x=>`<tr data-cut-rack-row="${esc(x.key)}"><td><input type="checkbox" data-cut-use aria-label="Use ${esc(x.key)}" ${rowDis(x.key)} ${onAct('change',cutUiStockUse,String(group.glass??''),String(x.key??''),EL_CHECKED)}></td>
   <td><span class="pill ok">${esc(x.id)}</span></td><td class="cut-size-name"><b>${esc(frac16(x.w))} × ${esc(frac16(x.h))}</b></td><td class="n">${cutFt2(cutArea(x.w,x.h))}</td><td class="mut">${esc(rackFrom(x.id))}</td></tr>`).join('')
   ||'<tr><td colspan="5" class="mut">Nothing fits</td></tr>'}</tbody></table></div>${cutGrip('rack')}`:''}</div>`;
 const params=group?`<div class="cut-params" data-cut-params>
  <h4 class="cut-params-head">Sheets · ${esc(glassCodeLabel(group.glass))}</h4>
  <div class="cut-stock-wrap"><table class="cut-stock"><thead><tr><th></th><th>Sheet, in</th><th>In stock</th><th>Qty</th><th>Offset</th><th>Trim X</th><th>Trim Y</th><th>Border X</th><th>Border Y</th><th>Min dist</th><th>This batch</th><th></th></tr></thead><tbody>
${stockRows}
   ${cutBusy||built&&!est&&!homeless.length?'':`<tr class="cut-stock-add"><td></td><td colspan="11"><input type="text" id="cutRunSizeW" placeholder="length" aria-label="Sheet length, in"> × <input type="text" id="cutRunSizeH" placeholder="width" aria-label="Sheet width, in">
    <button type="button" class="gb-link" data-cut-size-new ${onAct('click',cutUiAddSize,String(b.number??''),'cutRunSizeW','cutRunSizeH',false,String(group.glass??''))}>+ Add sheet size</button></td></tr>`}
${pickedRows}
</tbody></table></div>${rackBlock}
  <div class="cut-knobs">
   <b class="cut-knobs-head">Leftover kept if</b>${num('W','minOffcutW',frac16(group.params.minOffcutW))}${num('× H','minOffcutH',frac16(group.params.minOffcutH))}<span class="mut">in or</span>${num('','minOffcutFt2',frac16(group.params.minOffcutFt2))}<span class="mut">ft²</span>
   ${pieces.some(p=>p.glass===group.glass&&p.lay!=null)?`<label class="chk"><input type="checkbox" data-cut-follow ${fitP.follow?'checked':''} ${dis} ${onAct('change',cutUiParam,String(group.glass??''),'follow',EL_CHECKED)}> Follow pattern</label>`:`<label class="chk"><input type="checkbox" data-cut-rot ${group.params.rotate?'checked':''} ${dis} ${onAct('change',cutUiParam,String(group.glass??''),'rotate',EL_CHECKED)}> Rotate glass</label>`}
   <span class="sp"></span>${lock?'':`<button type="button" class="gb-link" data-cut-reset-params ${onAct('click',cutUiResetParams,String(group.glass??''))}>Reset to Master Data</button>`}
   ${built?'<span class="mut" data-cut-locked>Reset to change</span>':''}</div></div>`:'';
 /* Остатки внизу: подсказки (в сток — кнопкой или Split) и то, что уже в
    стоке, с номером и стикером. Не взятое — отход. */
 const hints=plan.groups.flatMap(g=>g.sheets.flatMap(x=>(x.offcuts||[]).map((o,i)=>({g,x,o,i}))));
 const booked=plan.groups.flatMap(g=>g.sheets.flatMap(x=>(x.stock||[]).map(o=>({g,x,o}))));
 const sizeOf=o=>esc(frac16(o.w))+' × '+esc(frac16(o.h))+'″';
 const hintRowsOf=({g,x,o,i})=>`<tr data-cut-hint-row="${x.no}-${i}"><td><button type="button" class="gb-link" ${onAct('click',cutUiSheet,String(g.glass??''),x.no)}>Sheet ${x.no}</button></td><td>${esc(g.glass)} · ${g.mm} mm</td><td><b>${sizeOf(o)}</b></td><td class="n">${cutFt2(cutArea(o.w,o.h))}</td><td class="mut">Waste</td>
  <td class="cut-offcut-acts"><button type="button" data-cut-stock-take ${onAct('click',cutUiStockTake,String(g.glass??''),x.no,i)}>To stock</button>
   <span class="mut">or split:</span>${cutSplitForm(g.glass,x.no,i,o,'cutSp'+x.no+'_'+i,false).html}</td></tr>`;
 const bookRowsOf=({g,x,o})=>`<tr data-cut-stock-row="${esc(o.id)}"><td><button type="button" class="gb-link" ${onAct('click',cutUiSheet,String(g.glass??''),x.no)}>Sheet ${x.no}</button></td><td>${esc(g.glass)} · ${g.mm} mm</td><td><b>${sizeOf(o)}</b></td><td class="n">${cutFt2(cutArea(o.w,o.h))}</td><td><span class="pill ok">${esc(o.id)}</span></td>
  <td class="cut-offcut-acts"><button type="button" data-cut-stock-print ${onAct('click',cutUiStockPrint,[String(o.id??'')])}>Print sticker</button><button type="button" class="gb-link" data-cut-stock-cancel ${onAct('click',cutUiStockCancel,String(o.id??''))}>Back to waste</button></td></tr>`;
 /* Крупные сверху; видно первые пять, остальное — прокруткой. */
 const offRows=booked.map(x=>({a:x.o.w*x.o.h,html:bookRowsOf(x)})).concat(hints.map(x=>({a:x.o.w*x.o.h,html:hintRowsOf(x)}))).sort((a,c)=>c.a-a.a).map(x=>x.html).join('');
 const stockList=hints.length||booked.length?`<div class="cut-orders" data-cut-offcuts><div class="cut-offcuts-head"><h4>Offcuts · ${booked.length} in stock · ${hints.length} possible</h4><span class="mut">Not taken — waste · stock stickers print with the sheet</span></div>
  <div class="cut-offcuts-scroll" style="${cutSizeStyle('off')}"><table class="sl-table"><thead><tr><th>Sheet</th><th>Glass</th><th>Size</th><th class="n">ft²</th><th>Stock</th><th></th></tr></thead><tbody>${offRows}</tbody></table></div>${cutGrip('off')}</div>`:'';
 const orders=(plan.orders||[]).length?`<div class="cut-orders" data-cut-orders><h4>${est?'Waste by order / quote':'Waste by order'}</h4><table class="sl-table"><thead><tr><th>Order</th><th>Customer</th><th class="n">Pcs</th><th class="n">Glass ft²</th><th class="n">Net scrap ft²</th><th class="n">%</th></tr></thead><tbody>${plan.orders.map(o=>`<tr><td>${esc(o.order)}</td><td>${esc(o.customer)}</td><td class="n">${o.pieces}</td><td class="n">${o.used}</td><td class="n">${o.net}</td><td class="n">${o.pct}%</td></tr>`).join('')}</tbody></table></div>`:'';
 /* Оверсайз: стекло не влезает между линиями ни на один лист — сразу
    предложить тот же лист без Trim и Border. */
 const overIds=new Set((group&&group.unplaced||[]).filter(x=>x.reason==='Larger than the sheet').map(x=>x.piece)),overList=pieces.filter(p=>overIds.has(p.piece));
 let over='';
 if(overList.length){
  const big=overList.slice().sort((a,c)=>c.w*c.h-a.w*a.h)[0];
  const fitIn=x=>cutFitsIn(big,x.w,x.h,fitP);
  const size=allSizes.slice().sort((a,c)=>a.w*a.h-c.w*c.h).find(fitIn);
  over=`<div class="cut-need" data-cut-over><span><b>${overList.length} glass larger than the sheet${fitP.follow&&big.lay!=null?' along the pattern':''}</b> · ${overList.slice(0,4).map(p=>esc(frac16(p.w))+' × '+esc(frac16(p.h))+'″').join(', ')}${overList.length>4?' …':''}</span>
   ${size?`<button type="button" class="pri" data-cut-over-add ${onAct('click',cutUiOverSize,String(group.glass??''),String((cutSheetKey(size))??''))}>+ ${esc(frac16(size.w))} × ${esc(frac16(size.h))}″ without Trim and Border</button>`:'<span class="mut">Larger than any sheet size.</span>'}</div>`;
 }
 /* Стёкла без листа в собранном раскрое — Build the rest: готовые листы
    стоят, остаток — на отмеченные размеры и куски S- (владелец, 18.11.2026).
    Сама не запускается: полка Not on a sheet без автоматики (19.10). */
 const restBar=built&&!est&&!busy&&!stale&&waiting.length?`<div class="cut-need cut-rest" data-cut-rest><span><b>${waiting.length} glass not on a sheet</b> · ${waiting.slice(0,3).map(p=>esc(frac16(p.w))+' × '+esc(frac16(p.h))).join(', ')}${waiting.length>3?' …':''}</span>
  <span class="mut">Tick sheets or offcuts below</span><button type="button" class="pri" data-cut-build-rest ${onAct('click',cutUiBuildRest,String(b.number??''))}>Build the rest</button></div>`:'';
 /* Порядок экрана по макету владельца (18 сентября 2026): слева список стёкол
    со своей прокруткой, высотой с правую часть; справа — цифры, лист, лента
    листов и сразу под ней склад листов и параметры; внизу остатки. */
 if(document.body)document.body.classList.toggle('cut-full',cutFull);
 return `${notice}${short}${need}${over}${restBar}
 <div class="cut-grid${busy?' cut-busy':''}" style="${cutSizeStyle('side')}">
  <div class="cut-side" style="${cutSizeStyle('sideH')}" ${onAct('dragover',actPrevent,EVENT)} ${onAct('drop',cutUiDropList,EVENT)}>${cutGrip('side')}${cutGrip('sideH')}<div class="cut-side-scroll">
   <div data-cut-list-results>${cutListHTML(cutListCtx)}</div>
  </div></div>
  <div class="cut-sheet-pane">
   ${glasses}${queue}
   ${sheet?`<div class="cut-paper" data-cut-sheet="${sheet.no}" style="${cutSizeStyle('sheet')}"${est?'':` ${onAct('dragover',cutUiDragOver,EVENT,String(group.glass??''),sheet.no)} ${onAct('dragleave',cutUiDragLeave,EVENT)} ${onAct('drop',cutUiDrop,EVENT,String(group.glass??''),sheet.no)} ${onAct('pointerdown',cutUiDown,EVENT,String(group.glass??''),sheet.no)} ${onAct('contextmenu',cutUiMenu,EVENT,String(group.glass??''),sheet.no)} ${onAct('pointerover',cutUiOver,EVENT)} ${onAct('pointerleave',cutUiHover,'')}`}>${cutSheetSVG(group,sheet,520,pieces,{sel:s.sel,ids:true,gone:changed&&changed.gone})}</div>`
   /* Листов нет — пустой лист первого размера с линиями Trim и Border:
      правка отступов видна сразу, до Build. */
   :`<div class="cut-paper cut-paper-empty" data-cut-empty style="${cutSizeStyle('sheet')}">${cutSheetSVG(group,{no:0,size:group.sheet,pieces:[],stock:[],offcuts:[]},520,[],{ids:true})}<div class="cut-empty-cap"><b>${waiting.length} glass</b><span>${busy?'Building…':'Press Build'}</span></div></div>`}
   ${cutGrip('sheet')}${strip}${actions}
   ${params}
  </div>
 </div>${busy?'':(est?'':stockList)+orders}`;
}
