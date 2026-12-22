/* Деньги: случайные заказы через Save (одно стекло, IGU, тройной, ламинат, цена руками, коды сборов, налог) — свой расчёт стекла,
   строки = Subtotal, Sales = Finance = Invoice = Products · sold. Потом цены Data ×2 и F5: суммы сохранённых заказов те же. */
module.exports=async({p,f5,fixture,seed,steps})=>{
await fixture();
await p.evaluate(()=>{window.confirm=()=>true;window.alert=t=>{(window.al=window.al||[]).push(String(t).slice(0,160));};
 window.mk=function(N,seed){let s=seed;const rnd=()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648;},ri=(a,b)=>a+Math.floor(rnd()*(b-a+1)),pick=a=>a[ri(0,a.length-1)];
  oqReset();DB.priceList=[];const g6=glassProductByCode('6CLEAR'),g10=glassProductByCode('10FLOATGLASS')||g6;g6.salePriceTempered=5.85;g6.salePriceAnnealed=4.2;g10.salePriceTempered=9.05;g10.salePriceAnnealed=7.13;
  g6.minAreaFt2=4;g10.minAreaFt2=null;const film=mdById('interlayerProduct','INT-EVA-CL');if(film)film.salePrice=2.37;
  [['roughArris',0.013],['flatPolish',0.073],['cncShapePolish',0.28],['heat_soak',3.95],['lamiPolish',0.281],['triple',8]].forEach(([id,v])=>{const w=DB.serviceRate.find(r=>r.id===id);if(w&&w.tiers){w.tiers.forEach(t=>{t.price=v;});w.active=true;}});
  const su=JSON.parse(JSON.stringify(orderSetup()));su.charges=[{id:'pst',name:'PST',kind:'percent',value:7,enabled:false,code:'',com:false},{id:'crate',name:'Crating',kind:'fixed',value:33.33,enabled:false,code:'',com:true}];DB.orderSetup=su;normalizeOrderSetup();
  const cust=[oqCustomer({legalName:'Fuzz A'}),oqCustomer({legalName:'Fuzz B',paymentMode:'cash'})],ids=[],fails=[];
  for(let i=0;i<N;i++){try{tab='sales';salesOrderNew('order');const type=pick(['single','single','double','triple','lam']);salesSetUnitType(type==='lam'?'single':type);soDraft.lines=[];const m=soDraft.makeups[0];
   if(type==='lam'){const pn=salesDefaultPane(0);pn.category='laminated';['outer','inner'].forEach(k=>Object.assign(pn.laminated[k],{glassProductId:g6.id,thicknessMm:6,heatTreatmentId:'HT-FT',priceOverride:null}));(pn.laminated.interlayers||[]).forEach(f=>{f.productId='INT-EVA-CL';f.priceOverride=null;});m.panes=[pn];}
   else m.panes.forEach(p=>{const g=type==='single'?pick([g6,g10]):g6;Object.assign(p,{glassProductId:g.id,thicknessMm:g.thicknessMm,heatTreatmentId:pick(['HT-FT','HT-AN']),priceOverride:rnd()<.1?ri(1,2000)/100:null,heatSoak:false});});
   (m.cavities||[]).forEach(c=>{c.priceOverride=ri(0,900)/100;});
   const n=ri(1,6);for(let k=0;k<n;k++){const l=normalizeSalesOrderLine({makeupId:m.id,width16:ri(6*16,90*16),height16:ri(6*16,110*16),qty:pick([1,1,2,3,7,50])});if(rnd()<.12)l.priceManual=ri(0,99999)/100;soDraft.lines.push(l);salesEnsureLineShape(l);
    if(rnd()<.25)l.extraServices=[normalizeSalesExtraService({name:'One-off',unit:pick(['pc','ft²','in']),qty:ri(1,30),...(rnd()<.5?{on:pick([[],['hst'],['hst','card'],['energy','hst','pst','card']])}:{})})];
    if(l.extraServices)salesLineChargeRows(l).forEach(r=>{if(salesExtraIdOfKey(r.key))salesEnsureChargePricing(l,r).orderRate=ri(1,999)/100;});}
   salesApplyCustomerDefaults(pick(cust).id);soDraft.customerPo='PO-'+i;const c=normalizeSalesOrderCharges(soDraft.orderCharges);c.energy.enabled=rnd()<.6;c.hst.enabled=rnd()<.7;c.card.enabled=rnd()<.3;if(rnd()<.3){c.delivery.enabled=true;c.delivery.amount=ri(1,20000)/100;}if(rnd()<.2){c.skidDeposit.enabled=true;c.skidDeposit.amount=75;}
   c.extra.forEach(x=>{x.enabled=rnd()<.4;});soDraft.orderCharges=c;
   if(rnd()<.3)soDraft.adjustments=normalizeSalesAdjustments([{label:'Disc',amount:-ri(1,3000)/100,...(rnd()<.5?{on:pick([[],['hst']])}:{})}]);
   if(!salesOrderSave()){fails.push([i,type,(document.getElementById('e_sales_order')||{}).textContent]);soDraft=null;soEdit=null;continue;}ids.push(soDraft.id);soDraft=null;soEdit=null;}catch(e){fails.push([i,String(e.stack).slice(0,200)]);soDraft=null;soEdit=null;}}
  return {ids,fails:fails.slice(0,5),nf:fails.length};};
 window.chk=function(ids){const r2=v=>Math.round(+(v*100).toFixed(6))/100,bad=[],say=(k,o,x)=>{if(bad.length<25)bad.push(k+' '+o.businessNumber+' '+JSON.stringify(x));};let cnt=0;const by={};repSoldFacts().forEach(x=>{by[x.orderId]=(by[x.orderId]||0)+(x.amount||0);});
  ids.forEach(id=>{const o=salesRecord(id),t=salesOrderCommercialTotals(o);cnt++;let s=0;
   o.lines.forEach((l,i)=>{const p=salesLineCommercialPrice(l,o),W=Math.ceil(l.width16/16),H=Math.ceil(l.height16/16),area=Math.ceil(+(W*H/14.4).toFixed(6))/10,m=salesMakeupById(o,l.makeupId);if(!p.complete)return say('incomplete',o,[i,p.missingMaterials,p.missingServices]);s+=p.exact;
    if(p.areas.rounded!==area)say('area',o,[W,H,area,p.areas.rounded]);
    if(!p.manual){let mat=0;m.panes.forEach(q=>{if(q.category==='laminated'){mat+=(5.85*2)*Math.max(4,area)+Math.max(4,area)*2.37*(p.materialRows.find(r=>r.table==='interlayerProduct')||{layers:1}).layers;return;}const g=glassProductById(q.glassProductId),min=g.code==='6CLEAR'?4:0,pr=q.priceOverride!=null?q.priceOverride:o.priceBook?p.materialRows.find(r=>r.pane===m.panes.indexOf(q)).price:0;mat+=pr*Math.max(area,min);});(m.cavities||[]).forEach(c=>{mat+=c.priceOverride*area;});
     window.__m=(window.__m||0)+1;if(Math.abs(mat-p.materials)>0.006)say('mat',o,[i,+mat.toFixed(3),p.materials,area,p.materialRows.map(r=>[r.label,r.price,r.qty,r.amount])]);
     const e=p.chargeRows.filter(r=>/^EDGE/.test(r.key));e.forEach(r=>{if(r.basis%(2*(W+H))!==0)say('edge',o,[r.key,r.basis,2*(W+H)]);});}});
   (o.adjustments||[]).forEach(a=>{s+=a.amount;});if(!t.complete)return;
   if(Math.abs(s-t.subtotal)>0.00501)say('sub',o,[s,t.subtotal]);
   const list=salesListValue(salesListInfo(o),'total'),fin=finOrderBalance(o).total,inv=docBuildModel('invoice',o,Object.assign(docDefaultOptions('invoice'),{groupTotals:true}));
   if(list!==r2(t.grand)||(fin!==r2(t.grand)))say('list/fin',o,[list,fin,t.grand]);
   const num=x=>+String(x).replace('−','-').replace(/[$,]/g,'');const rows=inv.end&&inv.end.rows||[];const sub=rows.findIndex(r=>r.label==='Subtotal');
   if(sub>=0){const a=r2(rows.slice(0,sub).reduce((n,r)=>n+num(r.value),0));if(a!==num(rows[sub].value))say('invparts',o,[a,rows.slice(0,sub+1)]);const b=r2(rows.slice(sub).reduce((n,r)=>n+num(r.value),0));if(b!==t.grand||num(inv.end.grand.value)!==t.grand)say('invsum',o,[b,t.grand,inv.end.grand]);}else say('invshape',o,Object.keys(inv.end||{}));
   if(Math.abs(r2(by[id]||0)-r2(t.grand-t.hst))>0.001)say('sold',o,[r2(by[id]||0),r2(t.grand-t.hst)]);});
  return {cnt,mat:window.__m,tot:ids.map(id=>finOrderTotals(salesRecord(id)).grand),bad};};});
const a=await p.evaluate(([n,s])=>mk(n,s),[steps||150,seed]),c1=await p.evaluate(ids=>chk(ids),a.ids),bad=a.fails.map(x=>'not saved '+JSON.stringify(x)).concat(c1.bad);
const c2=await p.evaluate(ids=>{DB.glassProduct.forEach(g=>{['salePriceTempered','salePriceAnnealed'].forEach(k=>{if(g[k])g[k]*=2;});g.minAreaFt2=9;});DB.serviceRate.forEach(w=>(w.tiers||[]).forEach(t=>{if(t.price)t.price*=2;}));DB.interlayerProduct.forEach(f=>{if(f.salePrice)f.salePrice*=2;});DB.orderSetup.hstRate=15;DB.orderSetup.energyRate=20;touch();return ids.map(id=>salesOrderCommercialTotals(salesRecord(id)).grand);},a.ids);
c1.tot.forEach((v,i)=>{if(v!==c2[i])bad.push('Data prices changed a saved order: '+v+' → '+c2[i]);});
await p.evaluate(()=>storageFlush());await f5();
const c3=await p.evaluate(ids=>{window.confirm=()=>true;const t0=ids.map(id=>salesOrderCommercialTotals(salesRecord(id)).grand),t1=ids.slice(0,60).map(id=>{tab='sales';salesOrderEdit(id);salesDraftSet('notes','x');const ok=salesOrderSave();soDraft=null;soEdit=null;return [ok,salesOrderCommercialTotals(salesRecord(id)).grand];});return {t0,t1};},a.ids);
c1.tot.forEach((v,i)=>{if(v!==c3.t0[i])bad.push('F5 changed the total: '+v+' → '+c3.t0[i]);});
c3.t1.forEach((x,i)=>{if(!x[0]||x[1]!==c1.tot[i])bad.push('Save of a note changed the total: '+c1.tot[i]+' → '+x[1]);});
bad.slice(0,20).forEach(x=>console.log('### '+x));return {bad:bad.length,text:a.ids.length+' orders'};
};
