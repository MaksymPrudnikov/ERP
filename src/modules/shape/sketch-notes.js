/* =====================================================================
   shape/sketch-notes
   Размеры и углы, поставленные в 2D sketch руками, на чертеже цеха.
   IN : чертёж (shape/sketch-engine, shape/sketch-source, размеры отверстий — shape/sketch-holes), рамка листа F с
        планом мест (shape/slope-outs), подписи (shape/annotate)
   OUT: shapeSketchNotes, shapeSketchHoleOff, shapeSketchAngleKeys, shapeSketchNotePlan,
        shapeSketchNoteOut, shapeSketchNotesSvg

   Длины сторон, уходы, радиусы и габарит лист ставит сам. Здесь то, чего у
   него нет: размер между двумя точками, прямой ↕ ↔ размер косой стороны и
   включённые углы. Подпись двигается и скрывается, как остальные.
   Размер, поставленный инструментом Size (D), остаётся на листе всегда, даже если
   то же число лист поставил бы сам (владелец, 04.12.2026: «добавил размер, который
   меня интересует, — хочу, чтобы он остался»): тогда прячется число листа — hide,
   ключ его подписи (габарит или длина стороны), второй раз число не стоит.
   Размер Size, поставленный или сдвинутый в окне (sketch.L), стоит на листе там же: линия на
   том же отступе от фигуры, число на том же сдвиге вдоль неё (владелец, 04.12.2026: «да, туда
   же»). Закрыло бы там другое число или линию — место ищется, как у остальных.
   Размеры отверстия, поставленные в окне (D), стоят на листе там же (владелец 18.12.2026: «не
   показывает мною построенных размеров»). Справочные не идут; отверстие без размеров — только Ø. Отверстие сдвинули или
   удалили в карточке — размеров из окна у него нет, стоят обычные размеры положения (shapeSketchHoleOff).
   ===================================================================== */
/* [{id, k:'dx'|'dy'|'dist', p, q, hide?, at?, hole?, from?}] — точки в координатах контура фигуры; at {k, o, t} — место
   из окна 2D sketch: вид размера в окне, отступ линии и сдвиг числа, дюймы. hole — размер отверстия (p — центр),
   from [A, B] — отрезок, от которого идёт его выносная: сторона или точка (shapeHoleFoot). def — фигура: размеры
   отверстия идут, только пока оно стоит там, где в окне. */
function shapeSketchNotes(sketch,def){
  var loop=sketch&&ShapeSketch.loop(sketch),made=loop&&shapeSketchEdges(sketch);if(!made)return [];
  var all=[],on={},ends={};made.forEach(function(e){all=all.concat(e.pts);});
  var b=fabEdgeBounds(all),W=b.maxX-b.minX,H=b.maxY-b.minY,at=function(id){var p=ShapeSketch.pt(sketch,id);return [p.x-b.minX,p.y-b.minY];},seen={},straight=[],out=[];
  /* Кромка листа — segN по порядку кромок контура (shape/sketch-source). */
  var seg=function(eid){var k=made.findIndex(function(m){return m.key===eid;});return k<0?'':'seg'+(k+1);};
  loop.forEach(function(o){
    on[o.from]=on[o.to]=true;if(o.e.t!=='line')return;
    var a=at(o.from),c=at(o.to),axis=shapeNearAxisOf(a,c,Math.max(W,H)),sg=seg(o.e.id)||true;
    ends[o.from+o.to]=ends[o.to+o.from]=sg;if(axis&&!(sketch.V||{})[o.from]&&!(sketch.V||{})[o.to])straight.push({a:a,b:c,axis:axis,seg:sg});
  });
  /* mine — поставлен инструментом Size: остаётся, а повтор листа прячется. spot — его место в окне. slant — косая сторона
     (лист сам ставит её от края до края): её число вдоль кромки убрано совсем, кружка «+» у него нет. */
  var add=function(k,p,q,mine,spot,slant){
    if(!on[p]||!on[q]||p===q)return;
    var a=at(p),c=at(q),dx=Math.abs(a[0]-c[0]),dy=Math.abs(a[1]-c[1]),v=k==='dx'?dx:k==='dy'?dy:Math.hypot(dx,dy),id=k+':'+[p,q].sort().join(':'),hide='';
    if(v<1/32||seen[id])return;
    /* Это число на листе уже стоит: габарит или сторона. */
    var run=k!=='dist'&&straight.filter(function(s){var i=k==='dx'?0:1;return s.axis===(i?'v':'h')&&Math.abs(Math.min(s.a[i],s.b[i])-Math.min(a[i],c[i]))<1/128&&Math.abs(Math.max(s.a[i],s.b[i])-Math.max(a[i],c[i]))<1/128;})[0];
    if(k==='dx'&&Math.abs(v-W)<1/128||k==='dist'&&dy<1/128&&Math.abs(v-W)<1/128)hide='overall:width';
    else if(k==='dy'&&Math.abs(v-H)<1/128||k==='dist'&&dx<1/128&&Math.abs(v-H)<1/128)hide='overall:height';
    else if(ends[p+q]&&(k==='dist'||shapeNearAxisOf(a,c,Math.max(W,H))))hide=ends[p+q]===true?'-':'edge:'+ends[p+q];
    else if(run)hide=run.seg===true?'-':'edge:'+run.seg;
    if(hide&&!mine)return;
    seen[id]=true;out.push(Object.assign({id:id,k:k==='dist'&&dx<1/128?'dy':k==='dist'&&dy<1/128?'dx':k,p:a,q:c},hide&&hide!=='-'?{hide:hide}:null,spot?{at:spot}:null,slant?{slant:true}:null));
  };
  /* Место размера в окне: ключ — как у подписи окна (dkey в view/shape-sketch-ui). */
  var placed=function(d){var m=(sketch.L||{})[[d.k,d.e||'',d.f||'',d.p||'',d.q||'',d.w||''].join('|')];return m&&m.d&&(+m.o||+m.t)?{k:d.k,o:+m.o||0,t:+m.t||0}:null;};
  (sketch.D||[]).forEach(function(d){
    if(d.hid)return;
    if(d.k==='dist'||d.k==='dx'||d.k==='dy')add(d.k,d.p,d.q,true,placed(d));
    else if(d.k==='run'){var e=ShapeSketch.side(sketch,d.e);if(e&&!e.c)add(d.ax==='v'?'dy':'dx',e.a,e.b);}
  });
  /* Справочные размеры ставит только Size: и длина прямой стороны тоже. */
  (sketch.R||[]).forEach(function(d){
    if(d.hid)return;var e=d.e&&ShapeSketch.side(sketch,d.e);
    if(d.k==='dist'||d.k==='dx'||d.k==='dy')add(d.k,d.p,d.q,true,placed(d));
    else if(d.k==='run'&&e&&!e.c)add(d.ax==='v'?'dy':'dx',e.a,e.b,true);
    else if(d.k==='len'&&e&&e.t==='line'&&!e.c)add('dist',e.a,e.b,true);
  });
  /* Косая прямая сторона — размером от края до края, как в окне чертежа (владелец, 04.12.2026: «22 13/16 нет отображения от
     края до края»). Сторона со скруглённым или срезанным углом — числом, как была: её кромка короче точек чертежа. */
  loop.forEach(function(o){
    if(o.e.t!=='line'||(sketch.V||{})[o.from]||(sketch.V||{})[o.to])return;
    if(!shapeNearAxisOf(at(o.from),at(o.to),Math.max(W,H)))add('dist',o.from,o.to,true,null,true);
  });
  var xy=function(P){return [P.x-b.minX,P.y-b.minY];};
  (sketch.H||[]).forEach(function(h){if(!fabPointInPoly([h.x,h.y],all)||def&&shapeSketchHoleOff(def,'mi-sk-'+h.id))return;shapeHoleDims(h).forEach(function(d,k){
    var E=shapeHoleDimEnds(sketch,d,h);if(!E||Math.hypot(E.b.x-E.a.x,E.b.y-E.a.y)<1/32)return;
    var m=(sketch.L||{})[['hd',h.id,d.t+':'+(d.r||'c'),'','',d.w+(d.a||'')].join('|')];
    out.push(Object.assign({id:'hole:'+h.id+':'+k,k:'dist',p:xy(E.a),q:xy(E.b),hole:true,from:E.s.map(xy)},m&&(+m.o||+m.t)?{at:{k:'dist',o:+m.o||0,t:+m.t||0}}:null));});});
  return out;
}
/* Отверстие h чертежа стоит в фигуре там же, где в окне (до 1/256″): его не сдвинули и не удалили в карточке. */
const SHAPE_SKETCH_CORNER=new WeakMap();
function shapeSketchHoleThere(def,h){
  var s=def.source.sketch,o=SHAPE_SKETCH_CORNER.get(s),id='mi-sk-'+h.id,it=(def.manufacturingItems||[]).filter(function(x){return x.id===id;})[0];if(!it)return false;
  /* Начало координат фигуры — нижний левый угол габарита чертежа: у одного чертежа считается один раз. */
  if(!o){var all=[];(shapeSketchEdges(s)||[]).forEach(function(e){all=all.concat(e.pts);});if(!all.length)return false;var b=fabEdgeBounds(all);o=[b.minX,b.minY];SHAPE_SKETCH_CORNER.set(s,o);}
  var p=shapeLayMap(def.source.lay||shapeLayIdentity(),[h.x-o[0],h.y-o[1]]);
  return Math.hypot(it.x-p[0],it.y-p[1])<=1/256;
}
/* Размеры из окна у отверстия id (mi-sk-…) больше не верны: сдвинули его или отверстие, от которого его мерили. Тогда на листе
   стоят обычные размеры положения: «спрятано», поставленное чертежом (sDraft.dims), не действует; Hide из меню — действует. */
function shapeSketchHoleOff(def,id){
  if(!/^mi-sk-/.test(id)||!shapeIsSketch(def))return false;
  var s=def.source.sketch,h=shapeHoleById(s,String(id).slice(6));if(!h)return false;
  return !shapeSketchHoleThere(def,h)||shapeHoleDims(h).some(function(d){var r=d.t==='h'&&shapeHoleById(s,d.r);return !!r&&!shapeSketchHoleThere(def,r);});
}
/* Углы, включённые на чертеже: пары кромок «seg2~seg3» для раскладки листа. */
function shapeSketchAngleKeys(sketch,keys){
  var loop=sketch&&ShapeSketch.loop(sketch),A=sketch&&sketch.A||{},out=[];if(!loop)return out;
  loop.forEach(function(o,i){
    var prev=loop[(i-1+loop.length)%loop.length],typed=(sketch.D||[]).some(function(d){return d.k==='ang'&&d.w===o.from;}),on=A[o.from]==null?typed:!!A[o.from];
    if(!on||(sketch.V||{})[o.from]||o.e===prev.e)return;
    var all=function(id){return (keys||[]).map(function(k,j){return k===id||k.indexOf(id+'.')===0?j+1:0;}).filter(Boolean);},x=all(prev.e.id),y=all(o.e.id),n=(keys||[]).length;
    x.some(function(i1){return y.some(function(i2){if(i2!==i1%n+1)return false;out.push('seg'+i1+'~seg'+i2);return true;});});
  });
  return out;
}

/* Место каждого размера на листе: линия и число не задевают того, что уже
   стоит. План — F.plan.note[id]. */
function shapeSketchNotePlan(notes,F,mm){
  F.plan.note=F.plan.note||{};
  var box=shapeBoxPx(F),lines=F.lines,hits=function(p,q,r){return shapeSlopeSegHit(p,q,r);},
      /* hole — размер отверстия: круги, в которых он начинается и кончается, ему не помеха. */
      block=function(p,q,hole){return F.blocks.filter(function(x){return hits(p,q,x)&&!(hole&&!x.own&&!x.mark&&[p,q].some(function(z){return z[0]>=x.x&&z[0]<=x.x+x.w&&z[1]>=x.y&&z[1]<=x.y+x.h;}));}).length;},
      /* Линия вплотную к чужой линии того же направления читается как одна. */
      along=function(p,q){
        var ux=q[0]-p[0],uy=q[1]-p[1],L=Math.hypot(ux,uy)||1;ux/=L;uy/=L;
        return lines.filter(function(l){
          var vx=l.q[0]-l.p[0],vy=l.q[1]-l.p[1],K=Math.hypot(vx,vy)||1;if(Math.abs(ux*vy-uy*vx)/K>.05)return false;
          var t=[l.p,l.q].map(function(z){return (z[0]-p[0])*ux+(z[1]-p[1])*uy;}),d=Math.abs((l.p[0]-p[0])*uy-(l.p[1]-p[1])*ux);
          return d<(l.dim?22:16)&&Math.min(L,Math.max(t[0],t[1]))-Math.max(0,Math.min(t[0],t[1]))>6;
        }).length;
      },
      cross=function(p,q){return lines.filter(function(l){return l.glass&&hits(l.p,l.q,{x:Math.min(p[0],q[0])-.5,y:Math.min(p[1],q[1])-.5,w:Math.abs(p[0]-q[0])+1,h:Math.abs(p[1]-q[1])+1});}).length;};
  var glass=lines.filter(function(l){return l.glass;}).map(function(l){return l.p;}),
      /* Прямые между точками проводятся все сразу: число одной не стоит на другой. */
      direct=notes.filter(function(n){return n.k==='dist'&&!n.at;}).map(function(n){
        var a=shapeAt(F,n.p),b=shapeAt(F,n.q),free=!along(a,b),line={p:a,q:b,dim:true,own:n.id};
        if(free)F.lines=lines=lines.concat([line]);
        return free?n.id:'';
      });
  notes.forEach(function(n){
    var a=shapeAt(F,n.p),b=shapeAt(F,n.q),text=shapeSketchNoteText(n,mm),size=mm?14.5:SHAPE_DIM_FONT,w=text.length*size*.58+4,best=null,
        /* Число, которое вверх ногами читается иначе (6 и 9), у вертикального размера стоит прямо: место под ним — по ширине. */
        up=n.k==='dy'&&shapeTurnsInto(text),
        take=function(c){if(!best||c.cost<best.cost)best=c;},
        /* Место дороже или равно найденному не выиграет (выигрывает первое самое дешёвое): его не проверяем. Цена места
           = основа ряда + сдвиги + штрафы; штрафы не отрицательны, поэтому «основа + сдвиги» — нижняя граница. Выбор
           тот же, что при полном переборе, а проверок в десятки раз меньше (аудит 04.12.2026: тысячи мест на размер). */
        lost=function(low){return best&&low>=best.cost;};
    /* Место из окна 2D sketch — если там свободно; иначе подбор. */
    best=shapeSketchNoteAt(n,F,a,b,w,size,glass,block,up);
    if(!best&&n.k==='dist'){
      var L=Math.hypot(b[0]-a[0],b[1]-a[1])||1,ux=(b[0]-a[0])/L,uy=(b[1]-a[1])/L,nx=-uy,ny=ux,ang=Math.atan2(uy,ux);
      if(ang>Math.PI/2)ang-=Math.PI;if(ang<=-Math.PI/2)ang+=Math.PI;
      (direct.indexOf(n.id)>=0||L<24?[0]:(n.hole?[0]:[]).concat([24,-24,44,-44,68,-68])).forEach(function(off){
        if(lost(Math.abs(off)*1.2))return;
        var p=[a[0]+nx*off,a[1]+ny*off],q=[b[0]+nx*off,b[1]+ny*off],base=Math.abs(off)*1.2+(off||n.hole&&direct.indexOf(n.id)<0?block(p,q,n.hole)*30+along(p,q)*60+cross(p,q)*(n.hole?40:3)+(fabPointInPoly([(p[0]+q[0])/2,(p[1]+q[1])/2],glass)?25:0):0);
        /* У размера отверстия, где число не помещается, оно встаёт за концом линии (tail). */
        [.5,.4,.6,.3,.7,.2,.8].concat(n.hole?[1+(w/2+12)/L,-(w/2+12)/L]:[]).forEach(function(t,ti){[1,-1].forEach(function(s,si){
          if(lost(base+ti*2+si))return;
          var c=[p[0]+(q[0]-p[0])*t+nx*s*13,p[1]+(q[1]-p[1])*t+ny*s*13],m=Math.max(2,Math.round(w/11)),boxes=[],i;
          for(i=0;i<m;i++){var k=-w/2+w*(i+.5)/m;boxes.push({x:c[0]+Math.cos(ang)*k-7,y:c[1]+Math.sin(ang)*k-7,w:14,h:14});}
          var bad=boxes.filter(function(x){return !shapeSlopeClear(F,x,n.id);}).length;
          take({cost:base+ti*2+si+bad*80,p:p,q:q,x:c[0],y:c[1],rot:ang*180/Math.PI,boxes:boxes,w:w,tail:t>1?1:t<0?-1:0});
        });});
      });
    }else if(!best){
      var h=n.k==='dx',c=h?1:0,k=h?0:1,lo=h?box.top:box.left,hi=h?box.bottom:box.right,mid=(a[k]+b[k])/2,span=Math.abs(a[k]-b[k]),levels=[a[c],b[c]],v;
      for(v=lo-78;v<=hi+78;v+=6)levels.push(v);
      /* Свободный ряд уже стоящего размера. */
      lines.forEach(function(l){if(l.dim&&Math.abs(l.p[c]-l.q[c])<.5)levels.push(l.p[c]);});
      levels.forEach(function(pos){
        var put=function(x,y){return h?[x,y]:[y,x];},p=put(a[k],pos),q=put(b[k],pos),reach=Math.abs(pos-a[c])+Math.abs(pos-b[c]);
        if(lost((reach-Math.abs(a[c]-b[c]))*.12+(pos>lo&&pos<hi?6:0)))return;
        /* Через стекло, поперёк его кромок, размер не идёт, если есть место снаружи (владелец, 04.12.2026: 49 3/8 лёг поперёк фигуры). */
        var base=(reach-Math.abs(a[c]-b[c]))*.12+(block(p,q)+block(a,p)+block(b,q))*30+along(p,q)*60+cross(p,q)*40+(pos>lo&&pos<hi?6:0)+(fabPointInPoly([(p[0]+q[0])/2,(p[1]+q[1])/2],glass)?30:0)+(Math.abs(pos-a[c])>3?cross(a,put(a[k],pos+(a[c]>pos?4:-4)))*2:0);
        var slide=[0],d;for(d=8;d<=Math.max(0,(span-w)/2);d+=8)slide.push(d,-d);
        if(span<w+14)slide=[0,(span+w)/2+12,-(span+w)/2-12];
        slide.forEach(function(d,di){[-1,1].forEach(function(s,si){
          if(lost(base+Math.min(di,8)*.5+(span<w+14&&!di?6:0)+si*1.5))return;
          var x=mid+d,y=pos+s*(13+(up?Math.max(0,w/2-8):0)),r=h?{x:x-w/2,y:y-8,w:w,h:16}:up?{x:y-w/2,y:x-8,w:w,h:16}:{x:y-8,y:x-w/2,w:16,h:w},out=r.x<6||r.y<6||r.x+r.w>F.vw-6||r.y+r.h>F.vh-6;
          take({cost:base+Math.min(di,8)*.5+(span<w+14&&!di?6:0)+si*1.5+(shapeSlopeClear(F,r)?0:400)+(out?600:0),p:p,q:q,x:h?x:y,y:h?y:x,rot:h?0:-90,boxes:[r],w:w,tail:span<w+14&&di?Math.sign(d):0});
        });});
      });
    }
    best.a=a;best.b=b;best.text=text;best.size=size;F.plan.note[n.id]=best;
    F.blocks=F.blocks.concat(best.boxes);
    if(n.from)F.lines=lines=lines.concat([{p:shapeHoleFoot(n.from.map(function(z){return shapeAt(F,z);}),best.q),q:best.q,foot:true}]);
    if(direct.indexOf(n.id)<0)F.lines=lines=lines.concat([{p:best.p,q:best.q,dim:true}],n.k==='dist'?[]:[{p:a,q:best.p,foot:true},{p:b,q:best.q,foot:true}]);
  });
}
/* Место размера, поставленного в окне 2D sketch (n.at): так же, как его рисует окно (view/shape-sketch-ui, dimLine) —
   ↔ под фигурой, ↕ справа от неё, между точками — от фигуры наружу (через стекло — по самим точкам); линия на 78 точек
   от основы плюс отступ из окна, число на 13 точек от линии и сдвинуто вдоль неё. Дюймы окна — в точки листа (F.sc).
   null — места нет: число или линия задели бы стоящее или вышли бы за лист. */
function shapeSketchNoteAt(n,F,a,b,w,size,glass,block,up){
  var at=n.at;if(!at||!(F.sc>0))return null;
  var box=shapeBoxPx(F),o=at.o*F.sc,t=at.t*F.sc,A,B,nx,ny;
  if(at.k==='dx'){A=[a[0],box.bottom];B=[b[0],box.bottom];nx=0;ny=1;}
  else if(at.k==='dy'){A=[box.right,a[1]];B=[box.right,b[1]];nx=1;ny=0;}
  else{
    var cx=0,cy=0;glass.forEach(function(g){cx+=g[0]/glass.length;cy+=g[1]/glass.length;});
    var L0=Math.hypot(b[0]-a[0],b[1]-a[1])||1;nx=-(b[1]-a[1])/L0;ny=(b[0]-a[0])/L0;
    if(!n.hole&&((a[0]+b[0])/2-cx)*nx+((a[1]+b[1])/2-cy)*ny<0){nx=-nx;ny=-ny;}
    A=a;B=b;
  }
  var dia=n.hole||at.k==='dist'&&fabPointInPoly([(a[0]+b[0])/2,(a[1]+b[1])/2],glass),off=(dia?0:78)+o,sg=off<0?-1:1;
  var p=[A[0]+nx*off,A[1]+ny*off],q=[B[0]+nx*off,B[1]+ny*off],L=Math.hypot(q[0]-p[0],q[1]-p[1])||1,ux=(q[0]-p[0])/L,uy=(q[1]-p[1])/L;
  var x=(p[0]+q[0])/2+nx*(13+(up?Math.max(0,w/2-8):0))*sg+ux*t,y=(p[1]+q[1])/2+ny*13*sg+uy*t,tail=Math.abs(t)>L/2?(t*(at.k==='dy'?uy:ux)>0?1:-1):0,c,boxes;
  if(n.k==='dx')c={rot:0,boxes:[{x:x-w/2,y:y-8,w:w,h:16}]};
  else if(n.k==='dy')c={rot:-90,boxes:[up?{x:x-w/2,y:y-8,w:w,h:16}:{x:x-8,y:y-w/2,w:16,h:w}]};
  else{
    var ang=Math.atan2(uy,ux);if(ang>Math.PI/2)ang-=Math.PI;if(ang<=-Math.PI/2)ang+=Math.PI;
    var m=Math.max(2,Math.round(w/11)),i;boxes=[];
    for(i=0;i<m;i++){var k=-w/2+w*(i+.5)/m;boxes.push({x:x+Math.cos(ang)*k-7,y:y+Math.sin(ang)*k-7,w:14,h:14});}
    c={rot:ang*180/Math.PI,boxes:boxes};tail=n.hole&&Math.abs(t)>L/2?(t>0?1:-1):0;
  }
  if(block(p,q,n.hole)||c.boxes.some(function(r){return r.x<6||r.y<6||r.x+r.w>F.vw-6||r.y+r.h>F.vh-6||!shapeSlopeClear(F,r,n.k==='dist'?n.id:null);}))return null;
  return {cost:0,p:p,q:q,x:x,y:y,rot:c.rot,boxes:c.boxes,w:w,tail:tail};
}
function shapeSketchNoteText(n,mm){
  var dx=Math.abs(n.p[0]-n.q[0]),dy=Math.abs(n.p[1]-n.q[1]),v=n.k==='dx'?dx:n.k==='dy'?dy:Math.hypot(dx,dy);
  return mm?shapeMmText(v):shapeDrawingDim(v);
}
/* Нормаль наружу у размера между точками: туда, куда линия уже отведена от точек, а у линии по самим точкам — от середины фигуры. */
function shapeSketchNoteOut(s,F){
  var vx=s.p[0]-s.a[0],vy=s.p[1]-s.a[1],d=Math.hypot(vx,vy);if(d>=.5)return [vx/d,vy/d];
  var L=Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1])||1,nx=-(s.b[1]-s.a[1])/L,ny=(s.b[0]-s.a[0])/L,box=shapeBoxPx(F),
      cx=(box.left+box.right)/2-(s.a[0]+s.b[0])/2,cy=(box.top+box.bottom)/2-(s.a[1]+s.b[1])/2;
  return cx*nx+cy*ny>0?[-nx,-ny]:[nx,ny];
}
function shapeSketchNotesSvg(notes,F,mo,mm){
  var kp=(mo&&mo.keyPrefix)||'',c=mm?'#111827':'#101828',mark=mm?'shapeMetricArrow':'shpArr',out='';
  (notes||[]).forEach(function(n){
    var s=F.plan&&F.plan.note&&F.plan.note[n.id];if(!s)return;
    var key=kp+'note:'+n.id,f=function(v){return Math.round(v*10)/10;},text=shapeAnnText(f(s.x),f(s.y+s.size*.35),s.text,{size:s.size,weight:mm?600:700}),
        label=s.rot&&!shapeUpright(s.text,s.rot,0,0)?'<g transform="rotate('+f(s.rot)+' '+f(s.x)+' '+f(s.y)+')">'+text+'</g>':text,from=[(s.p[0]+s.q[0])/2,(s.p[1]+s.q[1])/2],hid=shapeAnnDimHidden(mo,key);
    if(hid){out+=shapeAnnItem(mo,hid,label,s.x,s.y);return;}
    var line='<line class="shape-sketch-note" x1="'+f(s.p[0])+'" y1="'+f(s.p[1])+'" x2="'+f(s.q[0])+'" y2="'+f(s.q[1])+'" stroke="'+c+'" stroke-width="1" marker-start="url(#'+mark+')" marker-end="url(#'+mark+')"/>';
    /* Размер между точками: линия с числом двигается поперёк себя (B1, shapeAnnSlantLine). */
    if(n.k==='dist'){
      var ln=function(v,w){
        if(s.tail){var tl=Math.hypot(w[0]-v[0],w[1]-v[1])||1,te=s.tail>0?w:v,tx=(w[0]-v[0])/tl*s.tail*(s.w+16),ty=(w[1]-v[1])/tl*s.tail*(s.w+16);}
        return (s.tail?'<line x1="'+f(te[0])+'" y1="'+f(te[1])+'" x2="'+f(te[0]+tx)+'" y2="'+f(te[1]+ty)+'" stroke="'+c+'" stroke-width="1"/>':'')+'<line class="shape-sketch-note" x1="'+f(v[0])+'" y1="'+f(v[1])+'" x2="'+f(w[0])+'" y2="'+f(w[1])+'" stroke="'+c+'" stroke-width="1" marker-start="url(#'+mark+')" marker-end="url(#'+mark+')"/>';};
      var no=shapeSketchNoteOut(s,F),sl=shapeAnnSlantLine(mo,key,s.a,s.b,no,Math.hypot(s.p[0]-s.a[0],s.p[1]-s.a[1]),ln,shapeAnnItem(mo,key,label,s.x,s.y,{from:from}),{gap:0,over:0,color:'#667085',width:.8,one:!!n.from});
      /* У размера отверстия вторая выносная — от стороны или точки, до линии там, где она стоит сейчас. */
      if(n.from){var e1=[s.b[0]+no[0]*sl.off,s.b[1]+no[1]*sl.off],e0=shapeHoleFoot(n.from.map(function(z){return shapeAt(F,z);}),e1);
        if(Math.hypot(e1[0]-e0[0],e1[1]-e0[1])>2&&!shapeHoleOnEdge((F.lines||[]).filter(function(l){return l.glass;}).map(function(l){return [l.p,l.q];}),e0,e1))out+='<line class="shape-dim-foot" x1="'+f(e0[0])+'" y1="'+f(e0[1])+'" x2="'+f(e1[0])+'" y2="'+f(e1[1])+'" stroke="#667085" stroke-width=".8"/>';}
      out+=sl.svg;return;
    }
    var h=n.k==='dx',k=h?0:1,tail='';
    /* Короткий размер: число за концом — линия тянется под него. */
    if(s.tail){var end=s.tail>0?Math.max(s.p[k],s.q[k]):Math.min(s.p[k],s.q[k]),to=end+s.tail*(s.w+12);tail=h?'<line x1="'+f(end)+'" y1="'+f(s.p[1])+'" x2="'+f(to)+'" y2="'+f(s.p[1])+'" stroke="'+c+'" stroke-width="1"/>':'<line x1="'+f(s.p[0])+'" y1="'+f(end)+'" x2="'+f(s.p[0])+'" y2="'+f(to)+'" stroke="'+c+'" stroke-width="1"/>';}
    out+=shapeAnnLineItem(mo,key,line+tail+shapeAnnItem(mo,key,label,s.x,s.y,{from:from,axis:'dim'}),s.p[k],s.q[k],s.p[1-k],h?'h':'v',null,{pts:[s.a,s.b],over:5,color:'#667085',width:.8});
  });
  return out?'<g class="shape-sketch-notes">'+out+'</g>':'';
}
