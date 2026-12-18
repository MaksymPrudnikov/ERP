/* ============================================================
   erp/views/shape-ref-pick-ui · отсчёт отверстия от кромки или угла, выбранных на чертеже (Pick)
   Владелец 17.12.2026, чертёж цеха #3: «есть вариант чтобы измерять от края фигуры тоже», про макет «Pick на
   чертеже» — «4 великолепная идея», «Да, делай». Кнопка Pick у Horizontal / Vertical reference; тап по кромке или углу
   стекла записывает отсчёт: 'eN' — кромка от угла N к N+1, 'cN' — угол N. Углы — без радиусов (g.V), у DXF — точки контура.
   Само отверстие не двигается, меняются только числа. Рез, DXF и цена не меняются.
   Контур поменяли (Save 2D sketch, точка Custom, вырез в углу Smart) — номера переводятся за своей кромкой и своим углом; кромки или угла больше
   нет — отсчёт от Left / Bottom, место то же, с сообщением (shapeRefPickMark до правки, shapeRefPickFollow после).
   IN : sDraft, shapeManufacturingGeometry, shapeDraftGeometry, shapeRefSlanted, shapeAt, shapeSetDimBy, shapeManufacturingItems
   OUT: sRefPick, shapeRefIsPick, shapeRefPickLive, shapeRefPickDim, shapeRefPickLabel, shapeRefPickMark, shapeRefPickFollow, shapeRefPickLost, shapeRefPickSay,
        shapeRefPickHTML, shapeRefPickFromEvent, shapeRefPickOverlaySvg
   ============================================================ */
let sRefPick=null;
function shapeRefIsPick(ref){return typeof ref==='string'&&/^[ec]\d+$/.test(ref);}
function shapeRefPickPts(g){return g&&g.V&&g.V.length>=3?g.V:(g&&g.P)||[];}
/* +1 — контур против часовой: внутренность стекла слева от направления кромки. */
function shapeRefPickOrient(Q){
  var s=0;for(var i=0,n=Q.length;i<n;i++){var a=Q[i],b=Q[(i+1)%n];s+=a[0]*b[1]-b[0]*a[1];}
  return s<0?-1:1;
}
function shapeRefPickTarget(g,ref){
  var Q=shapeRefPickPts(g),i=+String(ref).slice(1);
  if(!shapeRefIsPick(ref)||!(i>=0&&i<Q.length))return null;
  return ref[0]==='c'?{kind:'c',i:i,c:Q[i],Q:Q}:{kind:'e',i:i,seg:[Q[i],Q[(i+1)%Q.length]],Q:Q};
}
/* Кромка вдоль оси размера не даёт числа (от нижней кромки не меряют по горизонтали). */
function shapeRefPickFits(t,axis){
  if(!t)return false;if(t.kind==='c')return true;
  var dx=Math.abs(t.seg[1][0]-t.seg[0][0]),dy=Math.abs(t.seg[1][1]-t.seg[0][1]);
  return shapeRefSlanted(t.seg)||(axis==='h'?dy>dx:dx>dy);
}
/* Отсчёт, который у фигуры есть: выбранной кромки нет или она не даёт числа по этой оси — Left / Bottom. */
function shapeRefPickLive(g,axis,ref){return shapeRefIsPick(ref)&&!shapeRefPickFits(shapeRefPickTarget(g,ref),axis)?shapeRefMeasure(axis,'center'):ref;}
/* Как shapeRefDim, только от выбранной кромки или угла. d — плюс внутрь стекла; side — сторона, куда смотрит размер
   на чертеже. null — такого отсчёта у этой фигуры нет: тогда меряется от Left / Bottom. */
function shapeRefPickDim(g,axis,ref,by,p){
  var t=shapeRefPickTarget(g,ref);if(!shapeRefPickFits(t,axis))return null;
  var k=axis==='h'?0:1,lo=axis==='h'?'left':'bottom',hi=axis==='h'?'right':'top',into;
  if(t.kind==='c'){
    var c=t.c,n=t.Q.length,pa=t.Q[(t.i+n-1)%n],pb=t.Q[(t.i+1)%n];
    var la=Math.hypot(pa[0]-c[0],pa[1]-c[1])||1,lb=Math.hypot(pb[0]-c[0],pb[1]-c[1])||1;
    var w=(pa[k]-c[k])/la+(pb[k]-c[k])/lb;
    if(Math.abs(w)<1e-6){var b=g.b||fabEdgeBounds(t.Q);w=(axis==='h'?(b.minX+b.maxX):(b.minY+b.maxY))/2-c[k];}
    into=w<0?-1:1;
    return {d:into*(p[k]-c[k]),foot:k?[p[0],c[1]]:[c[0],p[1]],ext:c.slice(),mode:axis,slant:false,side:into>0?lo:hi};
  }
  var a=t.seg[0],e=t.seg[1],dx=e[0]-a[0],dy=e[1]-a[1],o=shapeRefPickOrient(t.Q),nk=o*(k?dx:-dy);
  into=nk<0?-1:1;
  var cross=o*(dx*(p[1]-a[1])-dy*(p[0]-a[0])),sg=cross<0?-1:1;
  if(shapeRefSlanted(t.seg)){
    var mode=by==='h'||by==='v'?by:'n';
    var u=mode==='n'?((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy):mode==='h'?(p[1]-a[1])/dy:(p[0]-a[0])/dx;
    var foot=[a[0]+u*dx,a[1]+u*dy];
    return {d:sg*Math.hypot(p[0]-foot[0],p[1]-foot[1]),foot:foot,ext:u<0?a.slice():u>1?e.slice():null,mode:mode,slant:true,side:into>0?lo:hi};
  }
  var line=k?(a[1]+e[1])/2:(a[0]+e[0])/2,s=k?(p[0]-a[0])/(dx||1e-30):(p[1]-a[1])/(dy||1e-30);
  return {d:into*(p[k]-line),foot:k?[p[0],line]:[line,p[1]],ext:s<0?a.slice():s>1?e.slice():null,mode:axis,slant:false,side:into>0?lo:hi};
}
/* Подпись отсчёта: «Left slant», «Right edge», «Corner ↙ bottom-left». */
function shapeRefPickLabel(ref,g){
  g=g||shapeManufacturingGeometry();var t=g&&shapeRefPickTarget(g,ref);if(!t)return 'Picked';
  var b=g.b||fabEdgeBounds(t.Q),cx=(b.minX+b.maxX)/2,cy=(b.minY+b.maxY)/2;
  if(t.kind==='c'){
    var l=t.c[0]<=cx,lo=t.c[1]<=cy;
    return 'Corner '+(lo?(l?'↙':'↘'):(l?'↖':'↗'))+' '+(lo?'bottom':'top')+'-'+(l?'left':'right');
  }
  var a=t.seg[0],e=t.seg[1],dx=e[0]-a[0],dy=e[1]-a[1],o=shapeRefPickOrient(t.Q),nx=-o*-dy,ny=-o*dx;
  var side=Math.abs(nx)>=Math.abs(ny)?(nx<0?'Left':'Right'):(ny<0?'Bottom':'Top');
  return side+(shapeRefSlanted(t.seg)?' slant':' edge');
}

/* ---------- Контур поменяли ---------- */
/* Имена кромок и углов по номерам: e[N] и c[N]. У 2D sketch — линии чертежа (source.keys), угол — пара соседних линий, точка на
   дуге — её место на этой дуге; у Custom — точки, между которыми идёт кромка; у Smart и готовых форм — буква кромки (та же, что в
   Edge processing), угол — пара соседних букв. Имя то же — кромка та же. */
function shapeRefPickNames(){
  var e=[],c=[];
  if(shapeIsDxfSource(sDraft)){
    var S=sDraft.source,seg=S.preview.segments||[],K=S.keys||[],n=(S.preview.points||[]).length;
    if(K.length!==seg.length)return {e:e,c:c};
    seg.forEach(function(s,k){
      var end=k+1<seg.length?seg[k+1].at:n,m=end-s.at,prev=K[(k+K.length-1)%K.length];
      for(var j=0;j<m;j++){var on=K[k]+'#'+j+'/'+m;e[s.at+j]=on;c[s.at+j]=j?on:[prev,K[k]].sort().join('|');}
    });
    return {e:e,c:c};
  }
  var V=shapeDraftGeometry().vertices||[],n=V.length;
  if(sDraft.type==='custom')V.forEach(function(v,i){c[i]=String(v.id);e[i]=v.id+'>'+V[(i+1)%n].id;});
  else{e=shapeVertexEdgeKeys(V);c=e.map(function(k,i){return [e[(i+n-1)%n],k].sort().join('|');});}
  return {e:e,c:c};
}
/* До правки контура: у каждого отверстия — имена его выбранных кромок и углов. */
function shapeRefPickMark(){
  var names=shapeRefPickNames(),out={};
  shapeManufacturingItems().forEach(function(o){
    if(o.type==='hole')['hRef','vRef'].forEach(function(k){if(shapeRefIsPick(o[k]))(out[o.id]=out[o.id]||{})[k]={kind:o[k][0],name:names[o[k][0]][+o[k].slice(1)]||''};});
  });
  return out;
}
/* После правки: те же кромки под новыми номерами. Возвращает, сколько отсчётов ушло на Left / Bottom. */
function shapeRefPickFollow(mark){
  var names=shapeRefPickNames(),g=shapeManufacturingGeometry(),lost=0;
  shapeManufacturingItems().forEach(function(o){
    var was=mark[o.id];if(!was)return;
    Object.keys(was).forEach(function(k){
      var i=was[k].name?names[was[k].kind].indexOf(was[k].name):-1,axis=k==='hRef'?'h':'v',ref=i<0?'':was[k].kind+i;
      if(ref&&g&&shapeRefPickLive(g,axis,ref)!==ref)ref='';
      if(!ref)lost++;
      o[k]=ref||shapeRefMeasure(axis,'center');
    });
  });
  return lost;
}
function shapeRefPickLost(n){return n===1?'1 hole size was measured from a removed edge or corner. It now goes from Left or Bottom.':n+' hole sizes were measured from removed edges or corners. They now go from Left or Bottom.';}
/* То же, когда размеры набирают: окно посреди числа съело бы следующую цифру — ждём 0,7 с тишины (каждая правка откладывает). */
var sRefPickLost=0,sRefPickTimer=0;
function shapeRefPickSay(n){
  sRefPickLost+=n;if(!sRefPickLost)return;
  clearTimeout(sRefPickTimer);sRefPickTimer=setTimeout(function(){var k=sRefPickLost;sRefPickLost=0;alert(shapeRefPickLost(k));},700);
}

/* ---------- Карточка ---------- */
function shapeRefPickStart(id,axis){
  if(sRefPick&&sRefPick.id===id&&sRefPick.axis===axis)sRefPick=null;
  else{sRefPick={id:id,axis:axis};sManufacturingPlace=null;sManufacturingSelected=id;}
  render();
}
/* Кнопка Pick и под ней, у косой кромки, — как мерить: 90° к кромке, ↔ или ↕ (тот же выбор, что в меню числа, #577). */
function shapeRefPickHTML(id,axis,pos){
  var on=!!(sRefPick&&sRefPick.id===id&&sRefPick.axis===axis),by=pos&&pos[axis+'By'];
  var chips=by==null?'':`<span class='shape-ref-by'>${[['','90° to edge'],['h','↔'],['v','↕']].map(function(o){
    return `<button type='button' class='sm${by===o[0]?' on':''}' ${onAct('click',shapeSetDimBy,id,o[0],axis)}>${o[1]}</button>`;}).join('')}</span>`;
  return `<span class='shape-ref-pick'><button type='button' class='sm${on?' on':''}' ${onAct('click',shapeRefPickStart,id,axis)}>${on?'Cancel':'Pick'}</button>${on?`<small>Tap an edge or a corner of the glass</small>`:''}</span>${chips}`;
}

/* ---------- Чертёж ---------- */
function shapeRefPickTransform(){
  var external=shapeIsDxfSource(sDraft);
  return external?(typeof shapeProdDxfTransform==='function'?shapeProdDxfTransform():shapeDxfPreviewTransform(sDraft.source)):shapeDrawnPreviewTransform(shapeDraftResult());
}
/* Ближний угол, потом ближняя кромка — в пределах tol единиц чертежа от тапа. */
function shapeRefPickHit(g,T,pt,tol){
  var Q=shapeRefPickPts(g),best=null,n=Q.length;
  for(var i=0;i<n;i++){var s=shapeAt(T,Q[i]),d=Math.hypot(s[0]-pt[0],s[1]-pt[1]);if(d<=tol&&(!best||d<best.d))best={ref:'c'+i,d:d};}
  if(best)return best.ref;
  for(var j=0;j<n;j++){
    var a=shapeAt(T,Q[j]),b=shapeAt(T,Q[(j+1)%n]),vx=b[0]-a[0],vy=b[1]-a[1],L=vx*vx+vy*vy||1e-30;
    var u=Math.max(0,Math.min(1,((pt[0]-a[0])*vx+(pt[1]-a[1])*vy)/L)),dd=Math.hypot(a[0]+u*vx-pt[0],a[1]+u*vy-pt[1]);
    if(dd<=tol&&(!best||dd<best.d))best={ref:'e'+j,d:dd};
  }
  return best&&best.ref;
}
function shapeRefPickFromEvent(ev,svg){
  var pick=sRefPick,item=pick&&shapeManufacturingItems().find(function(x){return x.id===pick.id;});
  if(!item||item.type!=='hole'){sRefPick=null;render();return;}
  var g=shapeManufacturingGeometry(),T=shapeRefPickTransform(),M=svg.getScreenCTM();if(!g||!T||!M)return;
  var pt=svg.createSVGPoint();pt.x=ev.clientX;pt.y=ev.clientY;pt=pt.matrixTransform(M.inverse());
  var vb=svg.viewBox&&svg.viewBox.baseVal,tol=Math.max(8,.03*Math.max(vb&&vb.width||0,vb&&vb.height||0));
  var ref=shapeRefPickHit(g,T,[pt.x,pt.y],tol);if(!ref)return;
  if(!shapeRefPickFits(shapeRefPickTarget(g,ref),pick.axis)){
    alert(pick.axis==='h'?'This edge runs across. Pick a side edge, a slant or a corner.':'This edge runs up and down. Pick a bottom or top edge, a slant or a corner.');
    return;
  }
  if(pick.axis==='h')item.hRef=ref;else item.vRef=ref;
  sRefPick=null;render();
}
/* Подсветка кромок и углов, пока идёт выбор. */
function shapeRefPickOverlaySvg(T){
  var g=shapeManufacturingGeometry();if(!sRefPick||!g||!T)return '';
  var Q=shapeRefPickPts(g),n=Q.length,out='';
  for(var j=0;j<n;j++){var a=shapeAt(T,Q[j]),b=shapeAt(T,Q[(j+1)%n]);out+=`<line class='shape-ref-pick-edge' x1='${a[0]}' y1='${a[1]}' x2='${b[0]}' y2='${b[1]}'/>`;}
  if(n<=60)for(var i=0;i<n;i++){var c=shapeAt(T,Q[i]);out+=`<circle class='shape-ref-pick-corner' cx='${c[0]}' cy='${c[1]}' r='5'/>`;}
  return `<g class='shape-ref-pick-layer'>${out}</g>`;
}
