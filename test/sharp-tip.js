/* Острый угол режут как в Perfect Cut (владелец и оптимизатор, 22.12.2026): припуск со всех сторон, стороны — до пересечения, кончик не
   срезан. Размеры реза — из файла, который Perfect Cut сделал по пяти фрамугам, 10 мм, припуск 1/8″. */
module.exports=async function({page,eq}){
 console.log('sharp-tip');const t=await page();
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  window.stShape=(P,op)=>{const s=newShapeDef('custom');s.thickness='10';s.polygon=P.map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));const d=normalizeShapeDef(s);
   ShapeModule.compute(d).geometry.edges.forEach((e,i)=>{const x=Array.isArray(op)?op[i]:op;if(x)d.edgeOps[e.id]=[shapeNormalizeOp({type:x})];});return normalizeShapeDef(d);};
  window.stCut=d=>{const r=ShapeModule.compute(d),P=r.valid&&r.cutting.points;return P?[0,1].map(k=>+(Math.max(...P.map(q=>q[k]))-Math.min(...P.map(q=>q[k]))).toFixed(2)):r.reason||r.errors[0];};
 });
 eq('острый угол: рез как у Perfect Cut до сотой — 96 × 12, 72 × 12, 60 × 12, 36 × 24 с полировкой; острее 3° — отказ словами; без обработки — готовый размер',await t.p.evaluate(()=>{
  const go=(w,h,op)=>stCut(stShape([[0,0],[w,0],[0,h]],op===undefined?'Flat Polish':op));
  return {pc:[go(96,12),go(72,12),go(60,12),go(36,24)],mirror:stCut(stShape([[0,12],[0,0],[96,12]],'Flat Polish')),sharp:go(120,3),plain:go(120,3,null)};
 }),{pc:[[98.13,12.27],[73.64,12.27],[61.39,12.28],[36.54,24.36]],mirror:[98.13,12.27],sharp:'Corner 2 is too sharp to cut.',plain:[120,3]});
 eq('почти прямой угол с разным припуском — предел прежний: шип на полметра не режут',await t.p.evaluate(()=>[shapeOffsetVariable([[0,0],[40,0],[80,.5],[80,20],[0,20]],[.5,0,0,0,0]).valid,shapeOffsetVariable([[0,0],[40,0],[80,8],[80,30],[0,30]],[.125,0,0,0,0]).valid]),[false,true]);
 eq('заказ: у острой фрамуги есть цена — площадь по режущему прямоугольнику, полировка по контуру',await t.p.evaluate(()=>{
  oqReset();const id=oqOrder(oqCustomer({legalName:'Sharp Co'}));salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(0,1);const l=soDraft.lines[0],d=stShape([[0,0],[96,0],[0,12]],'Flat Polish');
  Object.assign(l,{width16:96*16,height16:12*16,qty:1});d.id='ST-1';d.ownerLineId=l.id;d.status='approved';DB.shapeDef.push(normalizeShapeDef(d));l.shapeRef=salesShapeRefFrom(DB.shapeDef[DB.shapeDef.length-1]);touch();
  const a=salesLineAreas(l,soDraft),polish=salesLineChargeRows(l).filter(r=>/polish/i.test(r.label)).map(r=>r.basis);return {area:a.valid&&a.rounded>8,polish:polish.length>0&&polish.every(x=>x===205||x===410)};
 }),{area:true,polish:true});
 eq('sharp-tip: без ошибок страницы',t.errs,[]);await t.c.close();
};
