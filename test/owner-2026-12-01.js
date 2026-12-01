/* Правки владельца 01.12.2026 (утренний проход): мм с запятой тысяч в Paste
   Excel Rows; свой разовый размер листа и «No sheet size» в Cut preview;
   раскрой — меньше ft² раньше меньше листов; лента листов батча не прыгает;
   заказ без стекла — раздел Items, Quantity со штуками позиций, без Area; вес
   позиции из строки Measurements «Weight»; поле Pri не растягивается, когда
   ширины колонок списка стёкол запомнены. */
module.exports=async function({page,eq}){
 console.log('owner 2026-12-01');
 const t=await page(undefined,{width:1500,height:1000});await require('./optimization-fixture')(t.p);
 const run=fn=>t.p.evaluate(fn).catch(e=>({error:String(e.message).split('\n')[0]}));
 await run(()=>{
  window.o1Wait=async()=>{await new Promise(r=>setTimeout(r,60));await cutBuildDone();await new Promise(r=>setTimeout(r,30));};
  window.o1Door=(id,weight,unit)=>{DB.stockItem=(DB.stockItem||[]).filter(s=>s.id!==id);
   DB.stockItem.push({id,type:'stock',name:'QA Door '+id.slice(-1),code:'',thicknessMm:0,salePrice:80,availability:'stock',supplier:'',leadTimeDays:0,subcategory:'door',sellsAsOwnLine:true,active:true,
    measures:[{name:'Width',value:24,unit:'in'},{name:'Height',value:72,unit:'in'}].concat(weight==null?[]:[{name:'Weight',value:weight,unit:unit||'kg'}])});};
 });

 eq('Paste в мм: «1,042» и «1.042» — 1042 мм (тысячи), «915,5» и «1,042.5» — дробь; текст через пробелы с «1,042» не режется по запятой',await run(()=>{
  tab='sales';salesOrderNew('order');salesExcelOpen();salesExcelSetUnit('mm');
  soExcelRows=[{mu:'',set:'',qty:'4',width:'1,042',height:'2,512',mark:'CW102'},{mu:'',set:'',qty:'4',width:'1.042',height:'872',mark:'CW102'},
   {mu:'',set:'',qty:'1',width:'1,042.5',height:'915,5',mark:'A'}];render();
  salesExcelApply();const lines=soDraft.lines.map(l=>[l.width16/16,l.height16/16,l.mark]);
  salesExcelOpen();salesExcelClearGrid();salesExcelPasteText('4 1,042 2,512 CW102\n2 1,021 1,829 CW103',0);
  const pasted=soExcelRows.filter(r=>!salesExcelRowIsBlank(r)).map(r=>[r.qty,r.width,r.height,r.mark]);
  salesExcelClose();soDraft=null;soEdit=null;
  return {lines,pasted};
 }),{lines:[[41,98.875,'CW102'],[41,34.3125,'CW102'],[41.0625,36.0625,'A']],pasted:[['4','1,042','2,512','CW102'],['2','1,021','1,829','CW103']]});

 eq('Cut preview: свой размер в собранной прикидке — сброс без вопроса, метка this preview, в базу не пишется; стекло без размера — поле и Add and build',await run(async()=>{
  oqReset();DB.sheetBreak=[];DB.glassSheet=[];DB.cutting=cutSettingsDefault();cutEstClose();
  DB.glassSheet.push(normalizeGlassSheet({productCode:'6CLEAR',supplier:'Vitro',sheetWIn:130,sheetHIn:96,availability:'stock'}));
  const id=oqOrder(oqCustomer());soDraft=null;soEdit=null;tab='sales';salesShow.orders=true;salesStatusFilter='';salesListSel=new Set([id]);render();
  const before=JSON.stringify({c:DB.cutting,s:DB.glassSheet});
  salesCutEstimateOpenSelected();await o1Wait();
  const built=!!cutEst.plan&&!cutEst.plan.reset,row=!!document.querySelector('.cut-stock-add');
  let asked=0;const oc=window.confirm;window.confirm=()=>{asked++;return true;};
  document.getElementById('cutRunSizeW').value='144';document.getElementById('cutRunSizeH').value='100';document.querySelector('[data-cut-size-new]').click();
  const reset=!!cutEst.plan.reset,own=document.querySelector('[data-cut-stock="144x100"] .pill');
  document.querySelector('[data-cut-run]').click();await o1Wait();
  const rebuilt=!cutEst.plan.reset,same=JSON.stringify({c:DB.cutting,s:DB.glassSheet})===before;
  /* Стекло без размеров: ни поставки, ни склада, ни размера цеха. */
  cutEstClose();DB.glassSheet=[];salesCutEstimateOpenSelected();await o1Wait();
  const need=document.querySelector('[data-cut-need]'),field=!!document.getElementById('cutNeedW');
  document.getElementById('cutNeedW').value='130';document.getElementById('cutNeedH').value='96';document.querySelector('[data-cut-need-add]').click();await o1Wait();
  const g=cutEst.plan.groups[0];window.confirm=oc;
  const out={built,row,asked,reset,pill:own?own.textContent:'',rebuilt,same,needShown:!!need,field,
   laid:!cutEst.plan.reset&&g.sheets.length>0&&g.sheets.every(s=>cutSheetKey(s.size||g.sheet)==='130x96'),noShop:cutShopSizes().length===0&&DB.glassSheet.length===0};
  cutEstClose();return out;
 }),{built:true,row:true,asked:0,reset:true,pill:'this preview',rebuilt:true,same:true,needShown:true,field:true,laid:true,noShop:true});

 eq('раскрой: меньше ft² листов важнее меньшего числа листов (смесь размеров); при равных ft² — меньше листов',await run(()=>{
  const g=(sizes)=>({glass:'6CLEAR',mm:6,sheet:sizes[0],params:null,pick:null,unplaced:[],sheets:sizes.map((z,i)=>({no:i+1,size:z,pieces:[],stock:[],offcuts:[]}))});
  const big={key:'144x100',w:144,h:100},mid={key:'96x72',w:96,h:72};
  /* 2 × 144 × 100 = 200 ft², 3 × 96 × 72 = 144 ft²: три листа, но меньше ft² — лучше. */
  const twoBig=g([big,big]),threeMid=g([mid,mid,mid]),fourHalf=g([{key:'72x100',w:72,h:100},{key:'72x100',w:72,h:100},{key:'72x100',w:72,h:100},{key:'72x100',w:72,h:100}]);
  return {lessFt2Wins:cutScoreLess(cutScore(threeMid),cutScore(twoBig)),sameFt2FewerSheets:cutScoreLess(cutScore(twoBig),cutScore(fourHalf))};
 }),{lessFt2Wins:true,sameFt2FewerSheets:true});

 eq('лента листов батча: щелчок по листу и раскрытие группы ленту не двигают; стрелка к листу за краем — лента подвигается ровно до него',await run(async()=>{
  oqReset();DB.sheetBreak=[];DB.glassSheet=[];DB.cutting=cutSettingsDefault();
  DB.glassSheet.push(normalizeGlassSheet({productCode:'6CLEAR',supplier:'Vitro',sheetWIn:144,sheetHIn:100,availability:'stock'}));
  const id=oqOrder(oqCustomer());salesOrderEdit(id);const m=soDraft.makeups[0];m.unitType='single';m.panes=[m.panes[0]];m.cavities=[];
  const mix=[];for(let i=0;i<34;i++)mix.push([22+(i*7)%41+(i%4)/4,28+(i*13)%63+(i%3)/8,3]);
  soDraft.lines=mix.concat([[41.4375,124.875,16],[41,98.875,12]]).map(([w,h,q],i)=>{const l=normalizeSalesOrderLine({makeupId:m.id,width16:Math.round(w*16),height16:Math.round(h*16),qty:q,mark:'M'+i});salesEnsureLineShape(l);return l;});
  soDraft.lines.forEach(l=>salesLineChargeRows(l).forEach(r=>{salesEnsureChargePricing(l,r).orderRate=0.013;}));
  if(!salesOrderSave())throw new Error('order not saved');soDraft=null;soEdit=null;oqThrough(id,'verified');
  glassBatchAssign(glassBatchRows([salesRecord(id)]),{});const b=DB.glassBatch[0];cutPlanRun(b.number);
  tab='optimization';glassBatchOpen(b.number);glassBatchDetailTab='optimization';cutUi={batch:'',glass:'',sheet:1,sel:'',drag:''};render();
  document.querySelector('[data-tab-optimization]').click();
  const st=()=>document.querySelector('[data-cut-strip]'),inside=el=>{const a=st().getBoundingClientRect(),r=el.getBoundingClientRect();return r.left>=a.left-1&&r.right<=a.right+1;};
  const wide=st().scrollWidth>st().clientWidth+200;
  st().scrollLeft=Math.round((st().scrollWidth-st().clientWidth)/2);const x0=st().scrollLeft;
  const tab1=[...st().querySelectorAll('[data-cut-tab]')].find(inside);tab1.click();
  const clickStays=Math.abs(st().scrollLeft-x0)<1&&cutUi.sheet===+tab1.dataset.cutTab;
  const any=st().querySelector('[data-cut-range]');let toggleStays=null;
  if(any){const a=st().getBoundingClientRect(),r=any.getBoundingClientRect();st().scrollLeft+=r.left-a.left-(a.width-r.width)/2;}
  const tog=[...st().querySelectorAll('[data-cut-range]')].find(inside);
  if(tog){const x1=st().scrollLeft,key=tog.dataset.cutRange;tog.click();toggleStays=Math.abs(st().scrollLeft-x1)<1&&document.querySelector('[data-cut-range="'+key+'"]').getAttribute('aria-expanded')==='true';}
  st().scrollLeft=0;const g=cutPlanFor(b.number).groups[0];cutUiEdge(g.glass,true);
  const last=st().querySelector('[data-cut-tab="'+g.sheets[g.sheets.length-1].no+'"]');
  return {wide,clickStays,toggleStays,lastVisible:!!last&&inside(last)};
 }),{wide:true,clickStays:true,toggleStays:true,lastVisible:true});

 eq('бланки: заказ только с дверью — раздел Items, Quantity = штуки, Area нет, вес двери; со стеклом — Additional items и Area',await run(()=>{
  o1Door('STK-QA-O1A',45,'kg');
  tab='sales';subtab=null;salesOrderNew();salesOrderRemoveLine(0);salesExtraItemAdd('stockItem','STK-QA-O1A',2);render();
  const doc=docBuildModel('proforma',soDraft,{totalsTop:true,weightLb:false}),strip=(doc.strip||[]).map(x=>x.label+' '+x.value);
  const w=salesOrderWeight(soDraft);
  salesOrderNew();salesExtraItemAdd('stockItem','STK-QA-O1A',1);
  const mixed=docBuildModel('proforma',soDraft,{totalsTop:true,weightLb:false});
  const out={title:doc.extra&&doc.extra.title,strip:strip.filter(s=>/^(Quantity|Weight|Area)/.test(s)),kg:w.kg,complete:w.complete,
   mixedTitle:mixed.extra&&mixed.extra.title,mixedArea:(mixed.strip||[]).some(x=>x.label==='Area')};
  soDraft=null;soEdit=null;DB.stockItem=DB.stockItem.filter(s=>s.id!=='STK-QA-O1A');return out;
 }),{title:'Items',strip:['Quantity 2','Weight 90 kg'],kg:90,complete:true,mixedTitle:'Additional items',mixedArea:true});

 eq('вес позиции: Weight в lb переводится в kg; позиция без Weight — вес неполный, «… weight not included» и Open к карточке; Weight не идёт в имя из замеров',await run(()=>{
  o1Door('STK-QA-O1B',100,'lb');o1Door('STK-QA-O1C',null);
  tab='sales';subtab=null;salesOrderNew();salesOrderRemoveLine(0);salesExtraItemAdd('stockItem','STK-QA-O1B',1);
  const lb=Math.round(salesOrderWeight(soDraft).kg*100)/100;
  salesExtraItemAdd('stockItem','STK-QA-O1C',1);const w=salesOrderWeight(soDraft);
  const out={lb,partial:w.partial,complete:w.complete,missing:salesWeightMissingText(w),go:w.gaps[0]&&w.gaps[0].go,
   name:stockMeasureText({measures:[{name:'Width',value:24,unit:'in'},{name:'Height',value:72,unit:'in'},{name:'Weight',value:45,unit:'kg'}]}),
   preset:STOCK_MEASURE_PRESET.door.map(x=>x.join(' '))};
  soDraft=null;soEdit=null;DB.stockItem=DB.stockItem.filter(s=>!/^STK-QA-O1/.test(s.id));return out;
 }),{lb:45.36,partial:true,complete:false,missing:'QA Door C weight not included',go:{t:'stockItem',id:'STK-QA-O1C'},name:'24 × 72″',
  preset:['Width in','Height in','Thickness mm','Weight kg']});
 eq('Pri в списке стёкол: колонка шире (ширины запомнены, cw-fixed) — поле остаётся на две цифры; приоритет вписывается',await run(async()=>{
  oqReset();DB.sheetBreak=[];DB.cutting=cutSettingsDefault();cutEstClose();
  DB.glassSheet=[normalizeGlassSheet({productCode:'6CLEAR',supplier:'Vitro',sheetWIn:130,sheetHIn:96,availability:'stock'})];
  const id=oqOrder(oqCustomer());soDraft=null;soEdit=null;tab='sales';salesShow.orders=true;salesStatusFilter='';salesListSel=new Set([id]);render();
  salesCutEstimateOpenSelected();await o1Wait();cutPlanReset(cutUi.batch);render();
  const t=document.querySelector('.cut-list'),w=cwSnapshot(t),pk=cwKeys(t).find(th=>th.dataset.cwKey==='pri');w.pri=110;cwApply(t,t.dataset.cwTable,w);
  const i=document.querySelector('[data-cut-priority]'),width=Math.round(i.getBoundingClientRect().width),fixed=t.classList.contains('cw-fixed');
  i.value='7';i.dispatchEvent(new Event('change',{bubbles:true}));
  const pri=(cutPiecesOf(cutUi.batch,(cutPlanFor(cutUi.batch)||{}).settings||{}).find(x=>x.priority)||{}).priority||0;
  cutEstClose();return {key:!!pk,fixed,narrow:width<=40,pri};
 }),{key:true,fixed:true,narrow:true,pri:7});
};
