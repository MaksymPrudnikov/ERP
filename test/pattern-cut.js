/* Раскрой узорного стекла (владелец, 22.12.2026: «он не запрещать должен, а ложить как правило, а если есть возможность, то при
   необходимости давать управлять»; «базово пусть кладёт высоту стёкол по ширине листа»; «правка массовая, а не по одному стеклу»). */
module.exports=async function({page,eq}){
 console.log('pattern cut');const t=await page(undefined,{width:1500,height:950}),p=t.p;await require('./optimization-fixture')(p);
 await p.evaluate(()=>{
  window.said=[];window.alert=m=>said.push(String(m));window.confirm=()=>true;const s=glassProductByCode('6CLEAR');
  DB.glassProduct.push(normalizeGlassProduct(Object.assign(JSON.parse(JSON.stringify(s)),{id:'GP-REED',code:'6REED',name:'Reeded',shortName:'6REED',substrate:'patterned',pattern:'long',salePriceTempered:14.5,salePriceAnnealed:12})));
  /* Заказ: 24 × 72 ↕ ×12, 30 × 36 ↔ ×10, 18 × 60 ↕ ×8; лист 130 × 96. */
  window.pcBatch=(code,opt)=>{oqReset();opt=opt||{};DB.cutPlan=[];DB.stockOffcut=(opt.stock||[]).map((x,i)=>Object.assign({id:'S-90'+i,glass:code,mm:6,status:'stock',batch:'B-X',sheet:1,at:'2026-12-01T10:00:00Z'},x));
   DB.glassSheet=(DB.glassSheet||[]).filter(x=>x.productCode!==code).concat([{id:'GS-'+code,productCode:code,supplier:'T',sheetWIn:130,sheetHIn:96,availability:'stock'}]);
   const g=glassProductByCode(code),c=oqCustomer({legalName:'Pattern Ltd',code:'PC-1'});tab='sales';salesOrderNew('order');salesSetUnitType('single');Object.assign(soDraft.makeups[0].panes[0],{glassProductId:g.id,thicknessMm:6,heatTreatmentId:'HT-AN',priceOverride:null});
   soDraft.lines=(opt.lines||[[24,72,12],[30,36,10,'h'],[18,60,8]]).map(([w,h,q,d],k)=>normalizeSalesOrderLine(Object.assign({makeupId:soDraft.makeups[0].id,width16:w*16,height16:h*16,qty:q,mark:'L'+k},d?{pattern:{0:d}}:{})));
   soDraft.lines.forEach(l=>{salesEnsureLineShape(l);salesLineChargeRows(l).forEach(r=>{salesEnsureChargePricing(l,r).orderRate=.01;});});
   salesApplyCustomerDefaults(c.id);soDraft.customerPo='PC';if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);window.pcOrder=soDraft.id;salesDraftDrop();oqThrough(pcOrder,'verified');
   glassBatchAssign(glassBatchRows([salesRecord(pcOrder)]),{});return window.pcNo=DB.glassBatch[DB.glassBatch.length-1].number;};
  window.pcBuild=no=>{const it=cutPlanSteps(no);let r=it.next();while(!r.done)r=it.next();if(r.value.error)throw new Error(r.value.error);return cutPlanFor(no);};
  /* {размер: [вдоль рисунка, поперёк]} по листам. */
  window.pcSee=no=>{const plan=cutPlanFor(no),src=new Map(cutPiecesOf(no,plan.settings||{}).map(x=>[x.piece,x])),out={};plan.groups.forEach(g=>g.sheets.forEach(s=>s.pieces.forEach(q=>{const x=src.get(q.piece),odd=cutPieceTurn(q)%2,k=x.w+'×'+x.h;
   if(Math.abs(q.w-(odd?x.h:x.w))>.07||Math.abs(q.h-(odd?x.w:x.h))>.07)throw new Error('size '+q.piece);out[k]=out[k]||[0,0];const alongX=(x.dir===0)===!odd;out[k][alongX?0:1]++;})));return Object.fromEntries(Object.entries(out).sort());};
 });
 const all={'18×60':[8,0],'24×72':[12,0],'30×36':[10,0]};

 eq('Build кладёт рисунок вдоль 130: ↕ — высотой вдоль листа, ↔ — шириной; ничего поперёк, лист режется',await p.evaluate(()=>{pcBuild(pcBatch('6REED'));const g=cutPlanFor(pcNo).groups[0];return [pcSee(pcNo),g.unplaced.length,cutGroupCutQuality(g).bad,cutPlanStale(pcNo)];}),[all,0,0,false]);
 eq('Data «вдоль короткой» — всё наоборот; без рисунка — как обычное стекло',await p.evaluate(()=>{
  const g=glassProductById('GP-REED');g.pattern='short';pcBuild(pcBatch('6REED'));const a=pcSee(pcNo);delete g.pattern;pcBatch('6REED');const plain=cutPiecesOf(pcNo,{}).every(x=>!('lay' in x)&&!('dir' in x));g.pattern='long';return [a,plain];}),
  [{'18×60':[0,8],'24×72':[0,12],'30×36':[0,10]},true]);
 eq('Follow pattern снят — раскладка как у обычного стекла того же размера',await p.evaluate(()=>{
  const lay=()=>cutPlanFor(pcNo).groups[0].sheets.map(s=>s.pieces.map(q=>[q.x,q.y,q.w,q.h,cutPieceTurn(q)].join()).sort().join(' ')).join('|');pcBatch('6CLEAR');pcBuild(pcNo);const plain=lay();
  pcBatch('6REED');cutPlanReset(pcNo);cutSetParam(pcNo,'6REED','follow',false);pcBuild(pcNo);const off=lay();
return [off===plain];}),[true]);
 eq('R поворачивает одно стекло поперёк — без отказа: жёлтая стрелка в списке, Maver и Disai лист отдают',await p.evaluate(()=>{
  pcBatch('6REED',{lines:[[24,72,1],[30,36,1,'h']]});const plan=pcBuild(pcNo),g=plan.groups[0],s=g.sheets[0],big=s.pieces.find(q=>cutPiecesOf(pcNo,{}).find(x=>x.piece===q.piece).h===72),r=cutPieceRotate(pcNo,big.piece),src=cutPiecesOf(pcNo,{}).find(x=>x.piece===big.piece),at=cutFind(cutPlanFor(pcNo),big.piece);
  const file=m=>{const t=cutTrialSheet(pcNo,'6REED',1,m),d=m==='maver'?cutTrialMaver(t):cutTrialDisai(t);return d.error||d.data.length>200;};
  return [r.error||'',cutIsAcross(src,at.piece),/cut-dir warn/.test(cutPieceRow(src,at,false,true)),file('maver'),file('disai')];}),['',true,true,true,true]);
 eq('Rotate all — все стёкла этого размера поперёк, остальные на месте; ещё раз — обратно',await p.evaluate(()=>{
  pcBuild(pcBatch('6REED'));const id=cutPiecesOf(pcNo,{}).find(x=>x.h===60).piece,ids=cutSameSize(pcNo,id),out=[ids.length,cutAcrossSet(pcNo,ids).ok,cutPlanStale(pcNo)];pcBuild(pcNo);out.push(pcSee(pcNo));cutAcrossSet(pcNo,cutSameSize(pcNo,id));pcBuild(pcNo);out.push(pcSee(pcNo));return out;}),
  [8,true,true,{...all,'18×60':[0,8]},all]);
 eq('лист под замком Rotate all не трогает',await p.evaluate(()=>{
  const plan=pcBuild(pcBatch('6REED')),src=new Map(cutPiecesOf(pcNo,{}).map(x=>[x.piece,x])),s=plan.groups[0].sheets.find(x=>x.pieces.some(q=>src.get(q.piece).h===72)),n=s.pieces.filter(q=>src.get(q.piece).h===72).length;cutSheetLock(pcNo,'6REED',s.no);
  const id=[...src.values()].find(x=>x.h===72&&!s.pieces.some(q=>q.piece===x.piece)).piece;return cutSameSize(pcNo,id).length===12-n&&n>0;}),true);
 eq('Re-pack держит положение: узорное не поворачивается, повёрнутое руками — тоже',await p.evaluate(()=>{
  pcBatch('6REED',{lines:[[24,40,3],[30,36,2,'h']]});pcBuild(pcNo);const s=cutPlanFor(pcNo).groups[0].sheets[0],id=s.pieces[0].piece;cutPieceRotate(pcNo,id);const turn=()=>JSON.stringify(cutPlanFor(pcNo).groups[0].sheets[0].pieces.map(q=>[q.piece,cutPieceTurn(q)%2]).sort()),a=turn();
  const r=cutSheetRepack(pcNo,'6REED',s.no);pcSee(pcNo);return [r.error||'',turn()===a];}),['',true]);
 eq('снятое стекло возвращается на лист по рисунку; нет места вдоль — так и сказано',await p.evaluate(()=>{
  pcBatch('6REED',{lines:[[24,72,1],[90,50,1]]});pcBuild(pcNo);const all=cutPiecesOf(pcNo,{}),id=all.find(x=>x.h===72).piece,at=()=>cutFind(cutPlanFor(pcNo),id);const no=at().sheet.no,at0=Object.assign({},at().piece);cutPieceTake(pcNo,id);const a=cutPieceAuto(pcNo,id,no),t=cutPieceTurn(at().piece)%2;
  cutPieceTake(pcNo,id);const b=cutPiecePlace(pcNo,id,no,at0.x,at0.y),turn=at()?cutPieceTurn(at().piece)%2:-1;
  /* Лист занят так, что вдоль рисунка места нет, а поперёк нашлось бы. */
  pcBatch('6REED',{lines:[[24,72,1],[60,128,1]]});pcBuild(pcNo);const x=cutPiecesOf(pcNo,{}).find(q=>q.h===72).piece,big=cutFind(cutPlanFor(pcNo),cutPiecesOf(pcNo,{}).find(q=>q.h===128).piece);let c={error:''};if(big){cutPieceTake(pcNo,x);const g=cutPlanFor(pcNo).groups[0];big.sheet.pieces.push(Object.assign({},big.piece,{piece:'BLOCK',x:cutRound(big.piece.x+40),y:big.piece.y+big.piece.h,w:60,h:big.sheet.size.h-big.piece.h-2}));c=cutPieceAuto(pcNo,x,big.sheet.no);}
  return [a.error||'',t,b.error||'',turn,c.error];}),['',1,'',1,'No room along the pattern on this sheet.']);
 eq('больше листа вдоль рисунка — стекло без листа, Rotate all его кладёт',await p.evaluate(()=>{
  pcBatch('6REED',{lines:[[110,40,2]]});pcBuild(pcNo);const g=()=>cutPlanFor(pcNo).groups[0],a=[g().unplaced.map(x=>x.reason),g().sheets.length],id=cutPiecesOf(pcNo,{})[0].piece;cutAcrossSet(pcNo,cutSameSize(pcNo,id));pcBuild(pcNo);return a.concat([g().unplaced.length,g().sheets.length]);}),
  [['Larger than the sheet','Larger than the sheet'],0,0,1]);
 eq('кусок S- узорного лежит, как в своём листе; обычного — длинной стороной по X',await p.evaluate(()=>{
  const cut=code=>{pcBatch(code,{lines:[[18,36,1]],stock:[{w:20,h:60}]});return cutStockPieces(code,6,pcNo).map(x=>x.w+'×'+x.h);},plain=cut('6CLEAR'),keep=cut('6REED');
  pcBatch('6REED',{lines:[[18,36,1],[36,18,1]],stock:[{w:40,h:20}]});const pick=[{key:'S-900',off:false},{key:'130x96',off:true}],s=cutStockFor('6REED',{sizes:pick},6,pcNo);return [plain,keep,s.map(x=>x.key+' '+x.w+'×'+x.h)];}),
  [['60×20'],['20×60'],['S-900 40×20']]);
 eq('Cut preview из Sales кладёт так же',await p.evaluate(()=>{
  pcBatch('6REED');cutEstOpen([pcOrder]);const list=cutPiecesOf(CUT_EST,{}),lay=[...new Set(list.map(x=>x.w+'×'+x.h+' '+x.dir+' '+x.lay))].sort();return [list.length,lay];}),[30,['18×60 90 1','24×72 90 1','30×36 0 0']]);
 /* Аудит 28.12.2026, А3: повёрнутая деталь ложилась в сток своим размером, и следующая — поперёк рисунка. */
 eq('отменённое узорное стекло в сток — размером, как лежало на листе; деталь с рисунком поперёк на него не ложится, вдоль — ложится',await p.evaluate(()=>{
  const go=line=>{const plan=pcBuild(pcBatch('6REED',{lines:[[24,72,1]]})),q=plan.groups[0].sheets[0].pieces[0],o=salesRecord(pcOrder);stationMove('CUT',stationCheck('CUT',q.piece),{name:'QA'},{});unitCancel(o.id,o.lines[0].id,1,'Test',{glass:'stock'});
   const s=cutStockPieces('6REED',6,'B-new')[0],keep=JSON.parse(JSON.stringify(DB.stockOffcut)),kept=[Math.round(s.w),Math.round(s.h)];const no=pcBatch('6REED',{lines:[line]});DB.stockOffcut=keep;touch();cutPlanReset(no);cutSetStock(no,'6REED',s.id,'off',false);cutSetStock(no,'6REED','130x96','off',true);const g=pcBuild(no).groups[0];return [kept,g.unplaced.length];};
  return [go([50,16,1]),go([16,50,1])];}),[[[72,24],1],[[72,24],0]]);
 eq('узорное стекло на раскрое: без ошибок страницы',t.errs,[]);await t.c.close();
};
