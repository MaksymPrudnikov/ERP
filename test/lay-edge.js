/* Orientation: фигура ложится на кромку (владелец 17.12.2026, рейлинг: «для резки и чертежа мою фигуру нужно расположить
   так… бордеров меньше»; «когда кладу фигуру ничего не должно поехать»; «в 2д просто добавь опцию отверстия, каждое
   выставляется отдельно… размеры прячутся, только диаметр показываем»).
   Поворот жёсткий: для каждой кромки расстояние от каждого отверстия до каждого угла стекла и все расстояния между углами
   контура — те же до 1/256″. */
module.exports=async function({page,eq}){
 console.log('lay on edge');const t=await page(undefined,{width:1500,height:950}),p=t.p;
 await p.evaluate(()=>{
  window.leA=[[0,0],[7.2,19.2],[33.6,33.6],[26.4,14.4]];
  window.leMk=()=>{cancelShapeEdit();tab='configurators';openShapeNew('rectangle');const d=sDraft;
   d.source={kind:'dxf',fileName:'rail.dxf',fileSize:1000,uploadedAt:'2026-12-17T12:00:00.000Z',note:'',preview:{units:'in',points:leA.map(q=>q.slice()),width16:538,height16:538}};
   d.manufacturingItems=[{id:'mi-a',type:'hole',x:10,y:12,diameter:'1/2',fromFile:true},{id:'mi-b',type:'hole',x:20,y:22,diameter:'1/2'},{id:'mi-c',type:'hole',x:14,y:18,diameter:'3/4',count:2,spacing:2,axis:'horizontal'}];
   d.dims={'mi-b':{h:{hide:true}}};sDraft=normalizeShapeDef(d);return sDraft;};
  const holes=d=>d.manufacturingItems.filter(o=>o.type==='hole').flatMap(o=>shapeHoleCenters(o));
  window.leSig=d=>{const P=d.source.preview.points;return holes(d).map(c=>P.map(q=>Math.hypot(q[0]-c[0],q[1]-c[1])));};
  window.leCont=d=>{const P=d.source.preview.points,o=[];P.forEach((a,i)=>P.slice(i+1).forEach(b=>o.push(Math.hypot(a[0]-b[0],a[1]-b[1]))));return o;};
  window.leDiff=(a,b)=>{let m=a.length===b.length?0:1e9;a.forEach((x,i)=>{const y=b[i];if(Array.isArray(x))x.forEach((v,k)=>m=Math.max(m,Math.abs(v-y[k])));else m=Math.max(m,Math.abs(x-y));});return m;};
  window.leArea=d=>{const r=ShapeModule.compute(d),f=r&&r.productionCutting&&r.productionCutting.footprint;return f?f.width*f.height:0;};
 });

 eq('каждая кромка на X: отверстия и контур на тех же местах стекла (до 1/256″), размер стекла по кромке, отсчёт от кромок',await p.evaluate(()=>{
  const base=leMk(),s0=leSig(base),c0=leCont(base),out={};
  [0,1,2,3].forEach(e=>{const d=leMk(),r=shapeLaySet(d,'edge',e),n=normalizeShapeDef(JSON.parse(JSON.stringify(d)));
   out[e]={ok:r.ok,still:leDiff(leSig(n),s0)<=1/256&&leDiff(leCont(n),c0)<=1/256,size:n.w+' × '+n.h,
    flat:n.source.preview.points.some((q,i,P)=>{const b=P[(i+1)%P.length];return Math.abs(q[1])<1e-9&&Math.abs(b[1])<1e-9;}),
    refs:n.manufacturingItems.every(o=>/^e\d$/.test(o.hRef)&&/^e\d$/.test(o.vRef)),singles:n.manufacturingItems.length+' '+n.manufacturingItems.every(o=>!(o.count>1)&&!o.row)};});
  return out;
 }),{0:{ok:true,still:true,size:'43 1/4 × 19 11/16',flat:true,refs:true,singles:'4 true'},1:{ok:true,still:true,size:'45 9/16 × 13 7/16',flat:true,refs:true,singles:'4 true'},
   2:{ok:true,still:true,size:'43 1/4 × 19 11/16',flat:true,refs:true,singles:'4 true'},3:{ok:true,still:true,size:'45 9/16 × 13 7/16',flat:true,refs:true,singles:'4 true'}});

 eq('Auto — длинная кромка, рез меньше всех; As drawn возвращает контур и отверстия; скрытый размер остаётся скрытым',await p.evaluate(()=>{
  const d0=leMk(),a0=leArea(d0),s0=leSig(d0),P0=d0.source.preview.points.map(q=>q.slice());
  const d=leMk();shapeLaySet(d,'auto',0);const aA=leArea(d),lay=d.source.lay.mode+' '+(d.source.lay.edge%2);
  const short=leMk();shapeLaySet(short,'edge',0);const aS=leArea(short);
  shapeLaySet(d,'drawn',0);const back=leDiff(d.source.preview.points,P0)<=1/256&&leDiff(leSig(d),s0)<=1/256;
  return {lay,order:aA<aS&&aS<a0,back,hidden:shapeDimHidden(d,'mi-b','h')&&!shapeDimHidden(d,'mi-b','v')};
 }),{lay:'auto 1',order:true,back:true,hidden:true});

 eq('прямоугольник Auto не крутит; модификатор — фигура остаётся как есть, причина в сообщении',await p.evaluate(()=>{
  cancelShapeEdit();openShapeNew('rectangle');const r=sDraft;
  r.source={kind:'dxf',fileName:'r.dxf',fileSize:1,uploadedAt:'2026-12-17T12:00:00.000Z',note:'',preview:{units:'in',points:[[0,0],[48,0],[48,30],[0,30]],width16:768,height16:480}};sDraft=normalizeShapeDef(r);
  const rr=shapeLaySet(sDraft,'auto',0),rect=rr.ok&&!rr.changed&&sDraft.source.preview.points[1][0]===48;
  const d=leMk();d.features=[{type:'cutout',id:'f1'}];const P=d.source.preview.points.map(q=>q.slice()),x=shapeLaySet(d,'auto',0);
  return {rect,refused:!x.ok&&/can’t turn/.test(x.msg),same:leDiff(d.source.preview.points,P)===0,noLay:!d.source.lay};
 }),{rect:true,refused:true,same:true,noLay:true});

 eq('Hole в 2D sketch: отверстие вне стекла не ставится; ложится на кромку, отверстия на месте, на листе только Ø, размеры чертежа на углах повёрнутого стекла; повторный Save — то же',await p.evaluate(()=>{
  const said=[];window.alert=m=>said.push(m);cancelShapeEdit();tab='configurators';openShapeNew('rectangle');
  const SK=ShapeSketch,S=SK.empty(),A=leA.map(q=>[q[0]+5,q[1]+3]),ids=A.map(q=>SK.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%4]));
  S.H=[{id:'h90',x:15,y:15,d:.5},{id:'h91',x:20,y:20,d:.5},{id:'h92',x:100,y:100,d:.5}];
  shapeSketchSave(SK.clone(S));const L=sDraft.source.lay,H=sDraft.manufacturingItems.filter(o=>o.type==='hole');
  const at=H.map(o=>shapeLayUnmap(L,[o.x,o.y]).map(v=>Math.round(v*256)/256).join(',')).sort();
  const dimsHidden=H.every(o=>shapeDimHidden(sDraft,o.id,'h')&&shapeDimHidden(sDraft,o.id,'v'));
  const P=sDraft.source.preview.points,N=shapeProdDxfDrawExtra().lite.notes,notes=N.length>0&&N.every(n=>[n.p,n.q].every(z=>P.some(q=>Math.hypot(q[0]-z[0],q[1]-z[1])<1/256)));
  shapeSketchSave(SK.clone(S));const H2=sDraft.manufacturingItems.filter(o=>o.type==='hole').map(o=>o.id+' '+o.x+' '+o.y).sort(),H1=H.map(o=>o.id+' '+o.x+' '+o.y).sort();
  return {outside:said.some(m=>/1 hole is outside/.test(m)),mode:L.mode,size:sDraft.w+' × '+sDraft.h,at,file:H.every(o=>o.fromFile&&/^mi-sk-/.test(o.id)),dimsHidden,notes,again:H2.join()===H1.join()};
 }),{outside:true,mode:'auto',size:'45 9/16 × 13 7/16',at:['10,12','15,17'],file:true,dimsHidden:true,notes:true,again:true});
};
