/* Новая строка в сохранённом заказе — вся по ценам заказа (аудит 22.12.2026, №35; владелец: «По ценам заказа»). */
module.exports=async function({page,eq}){
 console.log('new line prices');const t=await page(undefined,{width:1400,height:900}),p=t.p;await require('./optimization-fixture')(p);
 const r=await p.evaluate(()=>{
  window.alert=()=>{};window.confirm=()=>true;oqReset();const g=glassProductByCode('6CLEAR');g.salePriceTempered=5.85;
  DB.serviceRate.forEach(w=>(w.tiers||[]).forEach(x=>{if(!(x.price>0))x.price=.05;}));touch();
  const c=oqCustomer({legalName:'Price Ltd',code:'NL-1'}),grand=id=>salesOrderCommercialTotals(salesRecord(id)).grand;
  const make=po=>{tab='sales';salesOrderNew('order');salesSetUnitType('single');const m=soDraft.makeups[0];Object.assign(m.panes[0],{glassProductId:g.id,thicknessMm:6,heatTreatmentId:'HT-FT',priceOverride:null});m.edgework='Flat Polish';soDraft.lines=[];add(1);salesApplyCustomerDefaults(c.id);soDraft.customerPo=po;if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);const id=soDraft.id;salesDraftDrop();return id;};
  const add=(n,op)=>{for(let i=0;i<n;i++){const l=normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,width16:480,height16:640,qty:2});soDraft.lines.push(l);const s=salesEnsureLineShape(l);if(op){const d=JSON.parse(JSON.stringify(s));op(d);salesPutLineShape(l,s,d);touch();render();}}};
  const hole=d=>{d.manufacturingItems=[shapeNormalizeManufacturingItem({type:'hole',x:6,y:6,diameter:'1'})];};
  const more=(id,op)=>{salesOrderEdit(id);add(1,op);if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);salesDraftDrop();return grand(id);};
  const a=make('A'),b=make('B'),e=make('C'),one=grand(a),want=more(b),withHole=more(e,hole);
  const rate=(id,k)=>{const o=salesRecord(id),l=o.lines[o.lines.length-1],row=salesLineChargeRows(l,o).find(x=>x.key.startsWith(k));return row?salesChargePricingState(l,row,o).catalogRate:null;};
  const edge0=rate(b,'EDGE'),hole0=rate(e,'MI:hole');
  /* Сторож количеств сверяет и ставку Data, а здесь она меняется после Save нарочно: записанная строка от Data не зависит (20.10.2026). */
  window.GF_SCOPE_CHECK=false;
  g.salePriceTempered*=2;DB.serviceRate.forEach(w=>(w.tiers||[]).forEach(x=>{x.price*=2;}));touch();
  const out={works:edge0>0&&hole0>0,still:grand(a)===one,line:more(a)===want,edge:rate(a,'EDGE')===edge0};
  /* Отверстия в заказе не было — цена сегодняшняя; кромка той же строки — по заказу. */
  const a2=more(a,hole);out.newWork=[rate(a,'MI:hole')===hole0*2,rate(a,'EDGE')===edge0,a2>want];
  /* Update prices — всё на сегодня, и соседняя строка тоже. */
  salesOrderEdit(a);salesUpdatePrices();salesOrderSave();salesDraftDrop();out.update=[rate(a,'EDGE')===edge0*2,more(a)>a2];
  /* Новый заказ и копия — сегодняшние цены. */
  out.fresh=grand(make('D'))>one;return out;});
 eq('№35: строка добавлена после смены цен — сумма как до смены; работы, которой не было, — сегодняшняя; Update prices — всё на сегодня',r,{works:true,still:true,line:true,edge:true,newWork:[true,true,true],update:[true,true],fresh:true});
};
