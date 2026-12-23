/* Лист чертежа на конструкторе форм (Data → Company & print → Forms →
   Drawing; вариант A владельца, 06.11.2026): шапка и низ — блоками, вид
   чертежа — бумага, единицы (дюймы 1/16, десятичные, мм с десятыми, вторые
   единицы серым), размер, кегли, цвет и толщина элементов. По умолчанию
   лист — прежняя разметка; одна настройка — везде, где печатается чертёж. */
module.exports=async function({page,eq}){
 console.log('drawing-form');const t=await page();await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  window.dfOrder=()=>{oqReset();DB.formTemplate={};const c=oqCustomer({legalName:'Lakeside Glass'}),id=oqOrder(c);salesDraftDrop();return salesRecord(id);};
  window.dfSheet=(o,i)=>salesLineDrawing(o.lines[i||0],null,null,o).html;
  window.dfDoc=h=>{const d=document.createElement('div');d.innerHTML=h;return d;};
  window.dfSave=(style,edit)=>{const t=drawFormDefault();Object.assign(t.style,style||{});if(edit)edit(t);DB.formTemplate=Object.assign({},DB.formTemplate,{drawing:formClean(t,drawFormDefault())});};
  window.dfOpen=()=>{formsUi=null;navGo('masterdata');mdSection='print';mdSetTab('forms');formsSetForm('drawing');};
 });
 eq('Drawing form: by default the header and footer are the old lines — Customer, PO, Order Number; empty tag, date · 1 / 1; no look classes',await t.p.evaluate(()=>{
  const o=dfOrder(),h=dfSheet(o),d=dfDoc(h),root=d.querySelector('.print-shape-sheet');
  return {head:d.querySelector('.sheet-id').outerHTML,foot:d.querySelector('.sheet-foot').innerHTML.replace(/\d{4}-\d{2}-\d{2}/,'DATE'),root:[root.className,root.getAttribute('style')],
   svg:d.querySelector('.sheet-field svg').innerHTML.includes('shape-alt-units'),finished:d.querySelector('.sheet-size').textContent};
 }),{head:'<div class="sheet-id"><div class="sheet-id-c"><span>Customer:</span><b>Lakeside Glass</b></div><div class="sheet-id-p"><span>PO:</span><b>PO-QA</b></div><div class="sheet-id-o"><span>Order Number:</span><b>'+await t.p.evaluate(()=>DB.salesOrder[0].businessNumber)+'</b></div></div>',
  foot:'<span><!--sheet-tag--></span><span>DATE · 1 / 1</span>',root:['print-shape-sheet',null],svg:false,finished:'Finished 37″ × 71″'});
 eq('Drawing form: the batch glass tag goes where the Glass tag block is; Free and Show if work in the header',await t.p.evaluate(()=>{
  const o=dfOrder(),tag=dfDoc(salesSheetFoot(dfSheet(o),'B7 · 1/2')).querySelector('.sheet-foot').innerHTML;
  dfSave({},t=>{t.parts.head.blocks.push({id:'n',type:'text',text:'Rush {order}',place:'free',x:225.51,y:20,size:9});t.parts.head.blocks.push({id:'s',type:'field',field:'note',prefix:'Note:',place:'right',show:{when:'filled',field:'note',value:''}});
   t.parts.foot.blocks=t.parts.foot.blocks.filter(b=>b.id!=='date');t.parts.foot.blocks[0].place='right';});
  const d=dfDoc(salesSheetFoot(dfSheet(o),'B7 · 1/2')),free=d.querySelector('.sheet-free');
  return {tag:tag.replace(/\d{4}-\d{2}-\d{2}/,'DATE'),free:[free.textContent,free.getAttribute('style'),free.querySelector('b').getAttribute('style')],note:d.querySelector('.sheet-id-o').children.length,foot:d.querySelector('.sheet-foot').innerHTML};
 }),{tag:'<span class="sheet-tag">B7 · 1/2</span><span>DATE · 1 / 1</span>',free:['Rush '+await t.p.evaluate(()=>DB.salesOrder[0].businessNumber),'position:absolute;left:200pt;top:20pt','font-size:9pt;font-weight:400'],note:2,foot:'<span></span><span class="sheet-tag">B7 · 1/2</span>'});
 eq('Drawing form: units — mm with tenths, decimal inches, mm + inches (inches small gray); Finished follows; the editor on screen stays 1/16',await t.p.evaluate(()=>{
  const o=dfOrder(),nums=h=>[...dfDoc(h).querySelectorAll('.sheet-field svg text')].map(e=>e.textContent).filter(s=>/\d/.test(s)).sort();
  dfSave({units:'mm'});const mm={nums:nums(dfSheet(o)),fin:dfDoc(dfSheet(o)).querySelector('.sheet-size').textContent};
  dfSave({units:'in'});const dec=nums(dfSheet(o));
  dfSave({units:'mm',alt:'in16'});const h=dfSheet(o),alt=dfDoc(h).querySelector('.shape-alt-units');
  return {mm,dec,both:[[...dfDoc(h).querySelectorAll('.shape-alt-units')].map(a=>a.parentNode.textContent).sort(),alt.getAttribute('font-size'),dfDoc(h).querySelector('.sheet-size').textContent],screen:[shapeDrawingDim(30.25),shapeAnnDim(3.25),DIM_PRINT]};
 }),{mm:{nums:['1803.4','1803.4','939.8','939.8'],fin:'Finished 939.8 mm × 1803.4 mm'},dec:['37.00','37.00','71.00','71.00'],
  both:[['1803.4(71″)','1803.4(71″)','939.8(37″)','939.8(37″)'],'80%','Finished 939.8 mm (37″) × 1803.4 mm (71″)'],screen:['30 1/4','3-1/4',null]});
 eq('Drawing form: look — colors, line widths and service label size only for what was changed; size, no white under numbers, landscape paper',await t.p.evaluate(()=>{
  const o=dfOrder();dfSave({edge:'#b42318',line:'#2563eb',edgeW:3,size:75,bg:false,paper:'landscape',text:'red;}x',serviceSize:20});
  printSheetPrepare([dfSheet(o)],'',salesSheetFitDrawing);const host=document.getElementById('printSheetHost'),root=host.querySelector('.print-shape-sheet');
  const cs=el=>getComputedStyle(el),edge=host.querySelector('.shape-edge'),dim=[...host.querySelectorAll('.sheet-field svg line')].find(l=>!l.classList.contains('shape-edge'));
  const out={cls:root.className,style:root.getAttribute('style'),edge:[cs(edge).stroke,cs(edge).strokeWidth],dim:cs(dim).stroke,page:host.querySelector('style').textContent,
   bg:[...host.querySelectorAll('.shape-ann-bg')].every(r=>cs(r).display==='none')};
  printSheetCleanup();DB.formTemplate={};printSheetPrepare([dfSheet(o)],'',salesSheetFitDrawing);out.portrait=document.querySelector('#printSheetHost style').textContent;printSheetCleanup();
  return out;
 }),{cls:'print-shape-sheet dw-land dw-nobg dw-w-edge dw-fs-ftext',style:'--dw-size:75%;--dw-edge:#b42318;--dw-edge-w:3px;--dw-line:#2563eb;--dw-ftext-fs:20px',edge:['rgb(180, 35, 24)','3px'],dim:'rgb(37, 99, 235)',
  page:'@media print{@page{size:landscape}}',bg:true,portrait:'@media print{@page{size:portrait}}'});
 eq('Drawing form: a saved template is cleaned — unknown units and bad colors fall back to now',await t.p.evaluate(()=>{
  const t=formClean({parts:{},style:{units:'feet',edge:'url(x)',size:'big',paper:'sideways',dimSize:999}},drawFormDefault()),s=drawStyle(t);
  return [s.units,s.edge,s.size,s.paper,s.dimSize];
 }),['in16','',100,'portrait',40]);
 eq('Drawing form: Data → Forms → Drawing — parts, the live drawing of an order line; Units changes the sheet; Save — stations print the same',await t.p.evaluate(()=>{
  const o=dfOrder();dfOpen();const s=formsState();
  const parts=[...document.querySelectorAll('[data-forms-part]')].map(b=>b.querySelector('span').textContent),add=[...document.querySelectorAll('[data-forms-add]')].map(b=>b.textContent);
  const live=!!document.querySelector('[data-forms-stage] .print-shape-sheet .sheet-field svg'),hits=[...document.querySelectorAll('[data-forms-stage] [data-forms-hit]')].map(e=>e.dataset.formsHit);
  document.querySelector('[data-forms-part-hit="drawing"]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
  const panel=document.querySelector('[data-forms-settings]').textContent.includes('Part · Drawing');
  const u=document.querySelector('[data-draw-units]');u.value='mm';u.dispatchEvent(new Event('change'));
  const liveMm=[...document.querySelectorAll('[data-forms-stage] .sheet-field svg text')].some(e=>e.textContent==='939.8'),dirty=!!document.querySelector('[data-forms-dirty]');
  document.querySelector('[data-forms-save]').click();
  const printed=[...dfDoc(dfSheet(o)).querySelectorAll('.sheet-field svg text')].some(e=>e.textContent==='939.8');
  return {parts,add,live,hits,panel,liveMm,dirty,saved:DB.formTemplate.drawing.style.units,printed,sample:s.sample.startsWith(o.id+'|')};
 }),{parts:['Header','Info','Drawing','Route','Footer'],add:['+ Text','+ Field','+ Picture'],live:true,hits:['head|customer','head|po','head|order','foot|tag','foot|date'],panel:true,liveMm:true,dirty:true,saved:'mm',printed:true,sample:true});
 eq('Drawing form: two blocks — Print style with S / M / L tables (empty S and L follow M, every cell editable, the gear takes them) and Default for new drawings; Colors — All black; the ruler and guides on the sheet',await t.p.evaluate(()=>{
  dfOrder();dfOpen();formsSelect('drawing','');const btn=(sel,txt)=>[...document.querySelectorAll(sel+' button')].find(b=>b.textContent===txt);
  const cell=k=>document.querySelector(`[data-draw-cell="${k}"]`),put=(k,v)=>{const e=cell(k);e.value=v;e.dispatchEvent(new Event('change'));};
  const st=()=>drawStyle(formsDraft().tpl),blocks=[...document.querySelectorAll('[data-draw-block]')].map(e=>e.dataset.drawBlock);
  const first=['dimSizeS','dimSize','dimSizeL','edgeWS','edgeW','edgeWL'].map(k=>cell(k).value),steps=!!document.querySelector('[data-draw-lines],[data-draw-step]');
  put('dimSize','20');const follow=cell('dimSizeS').value;
  put('edgeWL','3');put('dimSizeS','13');
  const gear=[drawStyle(formsDraft().tpl,{lineScale:1.4}).edgeW,drawStyle(formsDraft().tpl,{textScale:.8}).dimSize,drawStyle(formsDraft().tpl,{textScale:1.25}).dimSize,drawStyle(formsDraft().tpl,{lineScale:.7}).edgeW];
  put('dimSizeS','');const back=[cell('dimSizeS').value,st().dimSizeS];put('dimSize','');const mBack=st().dimSize;
  const newBlock=!!document.querySelector('[data-draw-block="new"] [data-draw-units]')&&!!document.querySelector('[data-draw-block="new"] [data-draw-bold]');
  btn('[data-draw-colors]','All black').click();const black=[st().edge,st().text,st().altColor];
  put('edgeWL','');
  const sheet=document.querySelector('[data-forms-stage] .print-shape-sheet');
  return {blocks,first,steps,follow,gear,back,mBack,newBlock,black,cls:sheet.className,ruler:!!document.querySelector('.fm-dsheet .fm-ruler.x')&&!!document.querySelector('.fm-dsheet [data-forms-ruler="y"]'),
   margins:document.querySelectorAll('.fm-dsheet [data-forms-margin]').length,example:document.querySelector('[data-draw-example]').textContent};
 }),{blocks:['print','new'],first:['14.4','18','22.5','1.3','1.9','2.7'],steps:false,follow:'16',gear:[3,13,25,1.3],back:['16',0],mBack:18,newBlock:true,black:['#000000','#000000',''],cls:'print-shape-sheet',ruler:true,margins:0,example:'Example: 33 1/4'});
 eq('Drawing form: blocks that overlap — marked on the sheet with a note, Save still works; Layer — To back puts the block under the drawing, To front over everything',await t.p.evaluate(async()=>{
  dfOrder();dfOpen();formsEdit(t=>{t.parts.head.blocks.push({id:'over',type:'text',text:'OVERLAPPING NOTE',place:'free',x:30,y:0,size:12,bold:true});});
  await new Promise(r=>setTimeout(r,50));
  const note=document.querySelector('[data-draw-overlap]'),marked=[...document.querySelectorAll('[data-forms-overlap]')].map(e=>e.dataset.formsHit).sort(),save=!document.querySelector('[data-forms-save]').disabled;
  formsSelect('head','over');document.querySelector('[data-draw-layer="toBack"]').click();const back=[formsDraft().tpl.parts.head.blocks.find(b=>b.id==='over').z,/isolation:isolate/.test(document.querySelector('[data-forms-stage] .print-shape-sheet').getAttribute('style')||''),/z-index:-1/.test(document.querySelector('[data-forms-hit="head|over"]').getAttribute('style'))];
  document.querySelector('[data-draw-layer="toFront"]').click();const front=formsDraft().tpl.parts.head.blocks.find(b=>b.id==='over').z;
  document.querySelector('[data-draw-layer="back"]').click();const none=formsDraft().tpl.parts.head.blocks.find(b=>b.id==='over').z;
  return {note:!!note&&note.textContent.includes('Save works'),marked,save,back,front,none:none==null};
 }),{note:true,marked:['head|customer','head|over'],save:true,back:[-1,true,true],front:1,none:true});
 eq('Drawing form: company details and prices as fields — top or bottom of the sheet; the company fields are one set with one name in every form, an old name is renamed; prices are the line cells (Unit Price, Line Total), as on the Invoice',await t.p.evaluate(()=>{
  const o=dfOrder();DB.company=Object.assign({},DB.company,{legalName:'Infinity Glass',address1:'200 Shop Rd',city:'Vaughan',province:'ON',postalCode:'L4K 2Z9',phone:'905-555-0100',email:'office@example.com',website:''});
  dfSave({},t=>{t.parts.foot.blocks.push({id:'co',type:'field',field:'companyLine',place:'center'});t.parts.head.blocks.push({id:'pr',type:'field',field:'linePrice',prefix:'Line total:',place:'right'});});
  const d=dfDoc(dfSheet(o)),p=(salesLineCommercialPrice(o.lines[0],o)),inv=(docBuildModel('invoice',o,docDefaultOptions('invoice'))).items[0].amount;
  return {foot:d.querySelector('.sheet-foot').children[1].textContent,price:[d.querySelector('.sheet-id-o').children[1].textContent===('Line total:'+docMoney(p.line)),docMoney(p.line)===inv],has:!!p.line,
   fields:drawFormFields().filter(f=>f.g==='Prices'||f.g==='Company').map(f=>f.k),saved:DB.formTemplate.drawing.parts.foot.blocks.find(b=>b.id==='co').field,
   same:['packingSlip','invoice','purchaseOrder','tripSheet','carrierSheet'].map(k=>formsDef(k).fields().filter(f=>f.g==='Company'&&!['company.terms','company.footer'].includes(f.k)).map(f=>f.k).join()===formCompanyFields().map(f=>f.k).join())};
 }),{foot:'Infinity Glass · 200 Shop Rd, Vaughan, ON L4K 2Z9 · 905-555-0100 · office@example.com',price:[true,true],has:true,
  fields:['unitPrice','linePrice','materialsPrice','company.name','company.lines','company.logo','company.line','company.address','company.phone','company.email','company.website','company.hst'],saved:'company.line',same:[true,true,true,true,true]});
 eq('Drawing form: + Picture puts the company logo from Data → Company (its height on the sheet); Due date prints in the chosen date format',await t.p.evaluate(()=>{
  const o=dfOrder();o.dueDate='2026-11-20';
  const c=document.createElement('canvas');c.width=40;c.height=20;c.getContext('2d').fillRect(0,0,40,20);DB.company=Object.assign({},DB.company,{logo:c.toDataURL('image/jpeg',.8)});
  dfOpen();formsSelect('foot','');document.querySelector('[data-forms-add="image"]').click();const b=formsFind(formsDraft().tpl,formsUi.sel);
  formsEdit(t=>{t.parts.head.blocks.push({id:'due',type:'field',field:'dueDate',prefix:'Due:',format:'mdy',place:'right'});});
  const img=document.querySelector('[data-forms-stage] .sheet-foot img');document.querySelector('[data-forms-save]').click();
  const d=dfDoc(dfSheet(o));
  return {block:[b.type,b.field,b.h],live:!!img,printed:!!d.querySelector('.sheet-foot img[src^="data:image/jpeg"]'),h:d.querySelector('.sheet-foot img').style.height,due:d.querySelector('.sheet-id-o').children[1].textContent};
 }),{block:['image','company.logo',28],live:true,printed:true,h:'28pt',due:'Due:Nov 20, 2026'});
 eq('Drawing form: Info and Route — ticks hide sq ft · kg, NOTE and the route; the panel opens from the sheet; History shows a version on the drawing',await t.p.evaluate(async()=>{
  const o=dfOrder();dfSave({showMass:false,showNote:false,showRoute:false});printSheetPrepare([dfSheet(o)],'',salesSheetFitDrawing);
  const h=document.getElementById('printSheetHost'),vis=sel=>[...h.querySelectorAll(sel)].map(e=>getComputedStyle(e).display!=='none');
  const out={cls:h.querySelector('.print-shape-sheet').className,mass:vis('.sheet-mass'),route:vis('.sheet-route'),who:vis('.sheet-who>*'),size:vis('.sheet-size')};printSheetCleanup();
  DB.formTemplate={};dfOpen();document.querySelector('[data-forms-part-hit="info"]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
  out.panel=[...document.querySelectorAll('[data-draw-show]')].map(e=>e.dataset.drawShow);
  const tick=document.querySelector('[data-draw-show="showQty"]');tick.checked=false;tick.dispatchEvent(new Event('change'));out.qty=drawStyle(formsDraft().tpl).showQty;
  document.querySelector('[data-forms-save]').click();formsVersionsOpen();await new Promise(r=>setTimeout(r,30));out.history=!!document.querySelector('[data-forms-versions] .fm-vdraw .print-shape-sheet.dw-no-qty');formsVersionsClose();
  return out;
 }),{cls:'print-shape-sheet dw-no-mass dw-no-note dw-no-route',mass:[false],route:[false],who:[true,true,false,false],size:[true],
  panel:['showQty','showFinished','showMass','showLine','showNote','showScheme'],qty:false,history:true});
 eq('Drawing form: Info and Route move as a whole — Info under the drawing, Route under the header',await t.p.evaluate(()=>{
  const o=dfOrder();dfSave({infoPlace:'bottom',routePlace:'top'});printSheetPrepare([dfSheet(o)],'',salesSheetFitDrawing);
  const h=document.getElementById('printSheetHost'),y=s=>h.querySelector(s).getBoundingClientRect().top,out={cls:h.querySelector('.print-shape-sheet').className,
   order:['.sheet-id','.sheet-route','.sheet-field','.sheet-side','.sheet-foot'].map(s=>[s,y(s)]).sort((a,b)=>a[1]-b[1]).map(x=>x[0])};printSheetCleanup();
  DB.formTemplate={};dfOpen();formsSelect('route','');out.panel=[...document.querySelectorAll('[data-draw-place="route"] button')].map(b=>b.textContent);return out;
 }),{cls:'print-shape-sheet dw-info-bottom dw-route-top',order:['.sheet-id','.sheet-route','.sheet-field','.sheet-side','.sheet-foot'],panel:['Top (under header)','Bottom']});
 eq('Drawing form: an archived order keeps the drawing look of its archive day — Drawing and Company change, its sheet does not; back in work — today\'s look',await t.p.evaluate(async()=>{
  window.alert=()=>{};const o=dfOrder(),id=o.id;DB.company=Object.assign({},DB.company,{legalName:'Old Glass Co'});
  dfSave({},t=>{t.parts.foot.blocks.push({id:'co',type:'field',field:'company',place:'center'});});
  storageCommand(()=>{const x=salesRecord(id);x.status='done';x.statusDates=Object.assign({},x.statusDates,{done:'2026-01-10T12:00:00.000Z'});});
  const x=salesRecord(id),total=finOrderTotals(x).grand;finPersist(()=>finSaveReceiptRecord({customerId:x.customerId,date:'2026-01-15',method:'cash',reference:'',note:'',amount:total,allocations:[{orderId:id,amount:total}],currency:'CAD'},'','',true));
  await storageFlush();const run=archiveRun('2026-06-01');await storageFlush();
  const key=(archiveIndex.get(id)||{}).drawing,stored=!!(key&&DB.drawingFrozen[key]);
  dfSave({units:'mm',paper:'landscape'},t=>{t.parts.foot.blocks.push({id:'co',type:'field',field:'company',place:'center'});});DB.company=Object.assign({},DB.company,{legalName:'New Glass Co'});
  const look=()=>{const h=salesLineDrawing(soDraft.lines[0]).html,d=dfDoc(h);
   return {mm:[...d.querySelectorAll('.sheet-field svg text')].some(e=>e.textContent==='939.8'),land:/dw-land/.test(d.querySelector('.print-shape-sheet').className),co:d.querySelector('.sheet-foot').children[1].textContent};};
  await archiveOpen(id);const archived=look();salesOrderClose();archiveVisitEnd();
  await archiveReturn(id);await storageFlush();salesOrderEdit(id);const back=look();salesDraftDrop();
  return {run:run.ok!==false,key:/^D[0-9a-f]{16}$/.test(key||''),stored,archived,back};
 }),{run:true,key:true,stored:true,archived:{mm:false,land:false,co:'Old Glass Co'},back:{mm:true,land:true,co:'New Glass Co'}});
 /* План правок 15.12, D2: шестерёнка в редакторе фигуры вместо иконки мм. В ней единицы на экране (Show in) и вид печатного
    листа этого чертежа поверх Data: хранится в фигуре только поменянное, отпечаток ревизии тот же, Reset — снова как в Data. */
 eq('D2: шестерёнка — переключатели без «As Data»; Units mm у этого чертежа печатает мм при Data в дюймах; L ×1,25, Thick ×1,4; в фигуре только поменянное; Reset',await t.p.evaluate(()=>{
  DB.formTemplate={};cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.w='37';sDraft.h='71';sDraft.thickness='6';sDraft=normalizeShapeDef(sDraft);render();
  const nums=()=>{const r=shapeDraftResult();return [...dfDoc(salesShapeSheetHTML(sDraft,r,shapeSheetSvg(r,false),'PRODUCTION DRAWING')).querySelectorAll('.sheet-field svg text')].map(e=>e.textContent).filter(x=>/\d/.test(x)).sort();};
  const fp0=shapeFingerprint(normalizeShapeDef(sDraft)),before=nums(),gear=document.querySelector('.shape-view-tabs .shape-draw-gear'),hidden0=document.querySelector('[data-draw-panel]').hidden;
  gear.click();const panel=document.querySelector('[data-draw-panel]'),inside=[...panel.querySelectorAll('[data-shape-units] button')].map(b=>b.textContent+(b.classList.contains('on')?'*':'')).join(' | ');
  const pick=(k,label)=>[...document.querySelectorAll('[data-draw-pick="'+k+'"] button')].find(x=>x.textContent===label).click();
  const asData=document.querySelector('[data-draw-pick="units"] button.on').textContent,words=/As Data/.test(document.querySelector('[data-draw-panel]').textContent);
  pick('units','mm');pick('textScale','M');
  const own=JSON.parse(JSON.stringify(normalizeShapeDef(sDraft).drawingStyle)),mm=nums(),fp1=shapeFingerprint(normalizeShapeDef(sDraft));
  pick('textScale','L');const big=drawStyle(undefined,normalizeShapeDef(sDraft).drawingStyle).dimSize,ownL=normalizeShapeDef(sDraft).drawingStyle.textScale;
  pick('textScale','M');pick('lineScale','Thick');const thick=drawStyle(undefined,normalizeShapeDef(sDraft).drawingStyle).edgeW;pick('lineScale','Normal');
  render();const lit=document.querySelector('.shape-draw-gear').classList.contains('own');
  shapeDrawStyleReset();const back=nums(),gone=normalizeShapeDef(sDraft).drawingStyle===undefined;
  sDrawSetOpen=false;cancelShapeEdit();
  return {hidden0,inside,asData,words,own,big,ownL,thick,before,mm,sameFp:fp0===fp1,lit,back:back.join()===before.join(),gone};
 }),{hidden0:true,inside:'in* | mm | in + mm',asData:'in',words:false,own:{units:'mm'},big:22.5,ownL:1.25,thick:2.7,before:['37','37','71','71'],mm:['1803.4','1803.4','939.8','939.8'],sameFp:true,lit:true,back:true,gone:true});
 /* D2, рисунок D2_шестерёнка_9 (согласован 16.12): Custom — число в ячейке, ▲▼ шагом 1 px у текста и 0,1 px у линий;
    By kind — S / M / L / Custom у каждого вида; свой вид стоит поверх общей строки, она тогда без выбора и с «—». */
 eq('D2: Custom со стрелками и By kind — числа на листе, общая строка с «—», S / M / L всей строки снимают свои виды',await t.p.evaluate(()=>{
  DB.formTemplate={};cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.w='37';sDraft.h='71';sDraft.thickness='6';sDraft=normalizeShapeDef(sDraft);render();
  shapeDrawSetToggle();
  const q=s=>document.querySelector(s),st=()=>drawStyle(undefined,normalizeShapeDef(sDraft).drawingStyle),
   seg=k=>[...document.querySelectorAll('[data-draw-pick="'+k+'"]>*')].map(b=>b.querySelector('input')?'['+b.querySelector('input').value+']':b.classList.contains('on')?'*'+b.textContent+'*':b.textContent).join(' '),
   cell=k=>[...document.querySelectorAll('[data-draw-pick="'+k+'"]>button')].pop();
  cell('textScale').click();const on=seg('textScale');
  q('[data-draw-custom="textScale"] button[title="Up"]').click();q('[data-draw-custom="textScale"] button[title="Up"]').click();const up=[st().dimSize,seg('textScale')];
  [...document.querySelectorAll('[data-draw-pick="textScale"] button')].find(b=>b.textContent==='M').click();const kinds0=!!q('[data-draw-kinds]');
  q('.shape-draw-kind-toggle').click();cell('dimSize').click();
  const inp=q('[data-draw-custom="dimSize"] input');inp.value='24';inp.dispatchEvent(new Event('change',{bubbles:true}));
  const kind=[st().dimSize,st().noteSize,seg('textScale'),seg('dimSize'),JSON.stringify(normalizeShapeDef(sDraft).drawingStyle)];
  cell('lineScale').click();q('[data-draw-custom="lineScale"] button[title="Down"]').click();const thin=[st().lineW,st().edgeW];
  [...document.querySelectorAll('[data-draw-pick="textScale"] button')].find(b=>b.textContent==='L').click();const all=[st().dimSize,JSON.stringify(normalizeShapeDef(sDraft).drawingStyle)];
  shapeDrawStyleReset();sDrawSetOpen=false;cancelShapeEdit();
  return {on,up,kinds0,kind,thin,all};
 }),{on:'S M L [18]',up:[20,'S M L [20]'],kinds0:false,kind:[24,16,'S M L —','S M L [24]','{"dimSize":24}'],thin:[.9,1.7],all:[22.5,'{"textScale":1.25,"lineScale":0.9}']});
 eq('D2/D1: Bold — Data и шестерёнка (класс dw-thin на листе); размеры сервисов на экране мельче габарита и не жирные',await t.p.evaluate(()=>{
  DB.formTemplate={};cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.w='37';sDraft.h='71';sDraft.thickness='6';
  sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'mi-h',type:'hole',x:5,y:6,diameter:'1/2'})];sDraft=normalizeShapeDef(sDraft);sWorkspaceTab='cutout';render();
  const root=()=>{const r=shapeDraftResult();return dfDoc(salesShapeSheetHTML(sDraft,r,shapeSheetSvg(r,false),'PRODUCTION DRAWING')).querySelector('.print-shape-sheet').className;};
  const svg=document.querySelector('#shapeLivePreview svg'),cs=sel=>{const e=svg.querySelector(sel);const c=getComputedStyle(e);return [parseFloat(c.fontSize),c.fontWeight];};
  const dims=[cs('.shape-mi-prod-dims text')];
  const plain=root();dfSave({bold:false});const dataThin=root();
  shapeDrawSetToggle();[...document.querySelectorAll('[data-draw-pick="bold"] button')].find(x=>x.textContent==='Bold').click();const ownBold=root();
  sDrawSetOpen=false;cancelShapeEdit();DB.formTemplate={};
  return {plain,dataThin,ownBold,hole:dims[0]};
 }),{plain:'print-shape-sheet',dataThin:'print-shape-sheet dw-thin',ownBold:'print-shape-sheet',hole:[14,'400']});
 eq('Drawing form browser errors',t.errs,[]);await t.c.close();
};
