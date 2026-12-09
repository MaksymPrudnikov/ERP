/* =====================================================================
   shape/hw-cutout · вырезы фурнитуры по числам: что вырезать и чертёж как на листе CRL
   Модель петли, клеммы или патча хранит вид выреза и его числа (владелец, 09.12.2026:
   «как в Smart glass» — шаблон с размерами; рез при этом не меняется). Здесь — только
   геометрия и рисунок: из чисел — контур выреза в своих осях (u — вдоль кромки, v —
   внутрь стекла) и картинка с размерами, как на листе производителя.
   IN : вырез {type, числа в дюймах}; для рисунка — размер картинки, подсвеченное поле,
        упрощённый вид (плитка библиотеки)
   OUT: shapeHwCutNormalize (вырез или null), shapeHwCutFields (поля вида по порядку),
        shapeHwCutShapes (фигуры «убрать стекло»), shapeHwCutSvgOnGlass (контур на
        чертеже по своей точке кромки), shapeHwCutPictureSvg (картинка с размерами)
   Решения владельца: числа — как на листе CRL (глубина, длина, Ø отверстий, от кромки
   до центров, между центрами), непонятных смещений нет; в плитке — упрощённо; поле,
   где курсор, подсвечено на картинке; угол выреза — Square / Radius / Holes (у
   углового — Relief hole); патч PH20 — верхний угол.
   ===================================================================== */
var SHAPE_HW_CUT_TYPES=['notch','corner','slot','holes','patch'];
var SHAPE_HW_CUT_NAMES={notch:'Edge notch',corner:'Corner notch',slot:'Slot from edge',holes:'Holes from edge',patch:'Patch notch'};
/* Поля вида: [ключ, подпись]. Угол паза выбирают кнопками, он не число. */
function shapeHwCutFields(cut){
  var t=cut&&cut.type;
  if(t==='notch')return [['depth','Depth'],['length','Length']].concat(cut.corners==='holes'?[['hole','Hole Ø'],['toCentre','Edge to hole centre'],['centres','Hole centres']]:cut.corners==='radius'?[['r','Radius']]:[]);
  if(t==='corner')return [['along','Along edge'],['up','Up the side']].concat(cut.corners==='hole'?[['hole','Relief hole Ø'],['over','Hole past lines']]:cut.corners==='radius'?[['r','Radius']]:[]);
  if(t==='slot')return [['opening','Opening at edge'],['hole','End Ø'],['toCentre','Edge to centre']];
  if(t==='holes')return [['hole','Hole Ø'],['toCentre','Edge to hole centre']].concat(cut.count===2?[['centres','Hole centres']]:[]);
  if(t==='patch')return [['depth','Depth'],['flat','Flat'],['r1','Curve R 1'],['r2','Curve R 2'],['hole','Hole Ø'],['holeAlong','Hole along'],['holeIn','Hole in']];
  return [];
}
function shapeHwNum(v){var n=+v;return isFinite(n)&&n>0?Math.round(n*1024)/1024:0;}
/* Вырез из данных: вид известен и все его числа больше нуля, иначе null (модель — только имя). */
function shapeHwCutNormalize(raw){
  if(!raw||typeof raw!=='object'||SHAPE_HW_CUT_TYPES.indexOf(raw.type)<0)return null;
  var out={type:raw.type};
  if(raw.type==='notch')out.corners=['square','radius','holes'].indexOf(raw.corners)>=0?raw.corners:'holes';
  if(raw.type==='corner')out.corners=['square','radius','hole'].indexOf(raw.corners)>=0?raw.corners:'hole';
  if(raw.type==='holes')out.count=+raw.count===2?2:1;
  var ok=true;
  shapeHwCutFields(out).forEach(function(f){var n=shapeHwNum(raw[f[0]]);if(!n&&!(f[0]==='over'&&+raw.over===0))ok=false;out[f[0]]=n;});
  return ok?out:null;
}
/* Патч: полка flat на глубине depth, затем две дуги (r1 у полки, r2 у кромки) касаются друг друга; длина вдоль кромки
   выходит из них сама. */
function shapeHwPatchGeo(c){
  var C1=[c.flat,c.depth-c.r1],dy=c.r1+c.r2-c.depth,L=c.flat+Math.sqrt(Math.max(0,(c.r1+c.r2)*(c.r1+c.r2)-dy*dy)),C2=[L,c.r2],k=c.r1/(c.r1+c.r2),T=[C1[0]+(C2[0]-C1[0])*k,C1[1]+(C2[1]-C1[1])*k];
  var arc=function(C,r,a0,a1){var out=[];for(var i=0;i<=24;i++){var a=a0+(a1-a0)*i/24;out.push([C[0]+r*Math.cos(a),C[1]+r*Math.sin(a)]);}return out;};
  return {length:L,curve:arc(C1,c.r1,Math.PI/2,Math.atan2(T[1]-C1[1],T[0]-C1[0])).concat(arc(C2,c.r2,Math.atan2(T[1]-C2[1],T[0]-C2[0]),-Math.PI/2).slice(1))};
}
/* Угловые виды стоят в углу (u от угла вдоль кромки), остальные — серединой на точке кромки. */
function shapeHwCutAtCorner(c){return !!c&&(c.type==='corner'||c.type==='patch');}
/* Фигуры «убрать стекло» в своих осях: poly — многоугольник, circle — круг. Объединение рисуется обводкой. */
function shapeHwCutShapes(c){
  var B=4,out=[];if(!c)return out;
  if(c.type==='notch'){
    var h=c.length/2,D=c.depth;
    if(c.corners==='radius'){var r=Math.min(c.r,h,D),pts=[[-h,-B],[-h,D-r]],k;for(k=1;k<=8;k++){var a=Math.PI-k*Math.PI/16;pts.push([-h+r+r*Math.cos(a),D-r+r*Math.sin(a)]);}for(k=0;k<=8;k++){var b=Math.PI/2-k*Math.PI/16;pts.push([h-r+r*Math.cos(b),D-r+r*Math.sin(b)]);}pts.push([h,-B]);out.push({k:'poly',pts:pts});}
    else out.push({k:'poly',pts:[[-h,-B],[-h,D],[h,D],[h,-B]]});
    if(c.corners==='holes')[-c.centres/2,c.centres/2].forEach(function(u){out.push({k:'circle',u:u,v:c.toCentre,r:c.hole/2});});
  }else if(c.type==='corner'){
    var A=c.along,U=c.up;
    if(c.corners==='radius'){var rr=Math.min(c.r,A,U),cp=[[-B,-B],[-B,U]];for(var j=0;j<=8;j++){var t=Math.PI/2-j*Math.PI/16;cp.push([A-rr+rr*Math.cos(t),U-rr+rr*Math.sin(t)]);}cp.push([A,-B]);out.push({k:'poly',pts:cp});}
    else out.push({k:'poly',pts:[[-B,-B],[-B,U],[A,U],[A,-B]]});
    if(c.corners==='hole')out.push({k:'circle',u:A+(c.over||0)-c.hole/2,v:U+(c.over||0)-c.hole/2,r:c.hole/2});
  }else if(c.type==='slot'){
    var o=Math.max(c.opening,c.hole),rs=c.hole/2,tan=function(s){var P=[s*o/2,0],dx=P[0],dy=P[1]-c.toCentre,L=Math.hypot(dx,dy),a=Math.atan2(dy,dx),b=Math.acos(Math.min(1,rs/L)),t1=[rs*Math.cos(a+b),c.toCentre+rs*Math.sin(a+b)],t2=[rs*Math.cos(a-b),c.toCentre+rs*Math.sin(a-b)];return s<0?(t1[0]<t2[0]?t1:t2):(t1[0]>t2[0]?t1:t2);};
    out.push({k:'poly',pts:[[-o/2,-B],[-o/2,0],tan(-1),tan(1),[o/2,0],[o/2,-B]]},{k:'circle',u:0,v:c.toCentre,r:rs});
  }else if(c.type==='holes'){
    (c.count===2?[-c.centres/2,c.centres/2]:[0]).forEach(function(u){out.push({k:'circle',u:u,v:c.toCentre,r:c.hole/2,hole:true});});
  }else if(c.type==='patch'){
    var g=shapeHwPatchGeo(c);out.push({k:'poly',pts:[[-B,-B],[-B,c.depth]].concat(g.curve,[[g.length,-B]])},{k:'circle',u:c.holeAlong,v:c.holeIn,r:c.hole/2,hole:true});
  }
  return out;
}
var SHAPE_HW_SVG_ID=0;
/* Объединение фигур: сначала все жирной обводкой, поверх те же — белым; остаётся контур. Обрезано по стеклу (v ≥ 0). */
function shapeHwUnionSvg(shapes,P,sc,sw,ink,corner){
  var id='hwc'+(++SHAPE_HW_SVG_ID),f=function(n){return Math.round(n*10)/10;},pt=function(q){var p=P(q[0],q[1]);return f(p[0])+','+f(p[1]);};
  var clip=(corner?[[0,0],[40,0],[40,40],[0,40]]:[[-40,0],[40,0],[40,40],[-40,40]]).map(pt).join(' ');
  /* Цвет — в style: стили метки чертежа (.shape-mi-marker circle …) иначе перекрасили бы оба прохода. */
  var sh=function(s,fill,stroke){var st=' style="fill:'+fill+';'+(stroke?'stroke:'+ink+';stroke-width:'+(sw*2):'stroke:none')+'"';
    if(s.k==='poly')return '<polygon points="'+s.pts.map(pt).join(' ')+'"'+st+'/>';
    var c=P(s.u,s.v);return '<circle cx="'+f(c[0])+'" cy="'+f(c[1])+'" r="'+f(s.r*sc)+'"'+st+'/>';};
  return '<defs><clipPath id="'+id+'"><polygon points="'+clip+'"/></clipPath></defs><g class="shape-hw-cut" clip-path="url(#'+id+')">'+shapes.map(function(s){return sh(s,ink,true);}).join('')+shapes.map(function(s){return sh(s,'#fff',false);}).join('')+'</g>';
}
/* Контур выреза на чертеже: o = {x, y} — точка кромки в px, (tx, ty) — вдоль кромки, (nx, ny) — внутрь стекла, sc — px на дюйм. */
function shapeHwCutSvgOnGlass(c,o){
  if(!c)return '';var P=function(u,v){return [o.x+o.tx*u*o.sc+o.nx*v*o.sc,o.y+o.ty*u*o.sc+o.ny*v*o.sc];};
  return shapeHwUnionSvg(shapeHwCutShapes(c),P,o.sc,o.sw||1.1,o.ink||'#101828',shapeHwCutAtCorner(c));
}
/* Картинка выреза с размерами, как на листе производителя. Кромка — слева (у углового — сверху, угол слева).
   opt = {w, h, hl — ключ подсвеченного поля, simple — только два главных размера}. */
function shapeHwCutPictureSvg(c,opt){
  opt=opt||{};var W=opt.w||380,H=opt.h||340,RED='#d92d20',HL='#0e9384',INK='#101828',GL='#eaf2f7',id='hwp'+(++SHAPE_HW_SVG_ID),fr=typeof frac64==='function'?frac64:function(v){return String(v);},fr16=function(v){return fr(Math.round(v*16)/16);};
  if(!c)return '<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'"><text x="'+W/2+'" y="'+H/2+'" text-anchor="middle" font-size="24" fill="#d0d5dd">—</text></svg>';
  var corner=shapeHwCutAtCorner(c),pg=c.type==='patch'?shapeHwPatchGeo(c):null;
  /* Протяжённость выреза: вдоль кромки (span) и внутрь (deep). */
  var span=c.type==='notch'?c.length:c.type==='corner'?c.along:c.type==='slot'?Math.max(c.opening,c.hole):c.type==='holes'?(c.count===2?c.centres:0)+c.hole:pg.length;
  var deep=c.type==='notch'?Math.max(c.depth,c.corners==='holes'?c.toCentre+c.hole/2:0):c.type==='corner'?c.up:c.type==='slot'?c.toCentre+c.hole/2:c.type==='holes'?c.toCentre+c.hole/2:Math.max(c.depth,c.holeIn+c.hole/2);
  var sc,P,x0,y0;
  /* Поля под размеры: в плитке узкие, на большой картинке — под две цепочки слева и подписи. */
  var sm=!!opt.simple;
  if(corner){x0=sm?36:62;y0=sm?30:62;sc=Math.min((W-x0-12)/(span*1.2),(H-y0-10)/(deep*1.55));P=function(u,v){return [x0+u*sc,y0+v*sc];};}
  else{x0=sm?34:Math.round(108*Math.max(1,Math.min(1.8,W/400)));y0=H/2+(sm?2:8);sc=Math.min((W-x0-(sm?12:46))/(deep*1.3),(H-(sm?34:70))/(span*1.3+(sm?.2:.6)));P=function(u,v){return [x0+v*sc,y0-u*sc];};}
  /* Большая картинка (лист шаблона) — крупнее числа и отступы размеров. */
  var K=sm?1:Math.max(1,Math.min(1.8,W/400)),f=function(n){return Math.round(n*10)/10;},on=function(q){return opt.hl===q;};
  var mk=function(col,n){return '<marker id="'+id+n+'" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto-start-reverse"><path d="M0,0 L7,3.5 L0,7 Z" fill="'+col+'"/></marker>';};
  var lbl=function(q,x,y,s,rot){var hl=on(q),fs=(hl?17:14)*K;return '<text x="'+f(x)+'" y="'+f(y)+'" text-anchor="middle" font-size="'+fs+'" font-weight="700" fill="'+(hl?HL:RED)+'"'+(hl?' stroke="#ccfbef" stroke-width="7" paint-order="stroke"':'')+(rot?' transform="rotate(-90 '+f(x)+' '+f(y)+')"':'')+'>'+s+'</text>';};
  /* Размер между точками a и b (в своих осях), линия сдвинута на off px поперёк; выносные — пунктиром от самих точек. */
  var dim=function(k,a,b,off,label,ext){
    var A=P(a[0],a[1]),B=P(b[0],b[1]),dx=B[0]-A[0],dy=B[1]-A[1],L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L,ax=A[0]+nx*off,ay=A[1]+ny*off,bx=B[0]+nx*off,by=B[1]+ny*off,hl=on(k),col=hl?HL:RED,s='';
    if(ext)s+='<line x1="'+f(A[0])+'" y1="'+f(A[1])+'" x2="'+f(ax+nx*5*Math.sign(off||1))+'" y2="'+f(ay+ny*5*Math.sign(off||1))+'" stroke="#98a2b3" stroke-width=".8" stroke-dasharray="4 3"/><line x1="'+f(B[0])+'" y1="'+f(B[1])+'" x2="'+f(bx+nx*5*Math.sign(off||1))+'" y2="'+f(by+ny*5*Math.sign(off||1))+'" stroke="#98a2b3" stroke-width=".8" stroke-dasharray="4 3"/>';
    s+='<line x1="'+f(ax)+'" y1="'+f(ay)+'" x2="'+f(bx)+'" y2="'+f(by)+'" stroke="'+col+'" stroke-width="'+(hl?2.4:1)+'" marker-start="url(#'+id+(hl?'h':'a')+')" marker-end="url(#'+id+(hl?'h':'a')+')"/>';
    var vert=Math.abs(dy)>Math.abs(dx),mx=(ax+bx)/2,my=(ay+by)/2,so=Math.sign(off||-1);
    return s+(vert?lbl(k,mx+so*10,my,label,true):lbl(k,mx,my+(so<0?-7:17),label));
  };
  var note=function(k,at,label,to){var A=P(at[0],at[1]),hl=on(k),col=hl?HL:RED,s='';if(to){var Tp=P(to[0],to[1]);s='<line x1="'+f(A[0])+'" y1="'+f(A[1])+'" x2="'+f(Tp[0])+'" y2="'+f(Tp[1])+'" stroke="'+col+'" stroke-width="'+(hl?2:1)+'"/>';}
    return s+'<text x="'+f(A[0]+3)+'" y="'+f(A[1]-4)+'" font-size="'+(hl?17:14)*K+'" font-weight="700" fill="'+col+'"'+(hl?' stroke="#ccfbef" stroke-width="7" paint-order="stroke"':'')+'>'+label+'</text>';};
  var cross=function(u,v){var C=P(u,v);return '<path d="M '+f(C[0]-6)+' '+f(C[1])+' H '+f(C[0]+6)+' M '+f(C[0])+' '+f(C[1]-6)+' V '+f(C[1]+6)+'" stroke="'+INK+'" stroke-width=".8"/>';};
  var glass,edges,ds='';
  if(corner){
    var Wu=(W-x0-8)/sc,Hv=(H-y0-8)/sc;glass=[[0,0],[Wu,0],[Wu,Hv],[0,Hv]];
    var endU=c.type==='corner'?c.along:pg.length,endV=c.type==='corner'?c.up:c.depth;
    edges=[[endU,0,Wu,0],[0,endV,0,Hv]];
    ds+=dim(c.type==='corner'?'along':'length',[0,0],[endU,0],-(sm?14:24),c.type==='patch'?fr16(endU):fr(endU))+dim(c.type==='corner'?'up':'depth',[0,0],[0,endV],sm?14:24,fr(endV));
    if(!opt.simple){
      if(c.type==='corner'&&c.corners==='radius')ds+=note('r',[c.along+.1,c.up+.35],'R '+fr(c.r));
      if(c.type==='corner'&&c.corners==='hole')ds+=note(on('over')?'over':'hole',[c.along+.25,c.up+.6],'Ø '+fr(c.hole),[c.along+(c.over||0)-c.hole/2,c.up+(c.over||0)-c.hole/2]);
      if(c.type==='patch')ds+=dim('flat',[0,c.depth],[c.flat,c.depth],14,fr(c.flat))+note('r1',[c.flat+.3,c.depth+.55],'R '+fr(c.r1))+note('r2',[pg.length-2.1,.3],'R '+fr(c.r2))+
        cross(c.holeAlong,c.holeIn)+note('hole',[c.holeAlong+c.hole/2+.12,c.holeIn+c.hole/2+.45],'Ø '+fr(c.hole))+
        dim('holeAlong',[0,c.holeIn+c.hole/2+.9],[c.holeAlong,c.holeIn+c.hole/2+.9],0,fr(c.holeAlong))+'<line x1="'+f(P(c.holeAlong,c.holeIn)[0])+'" y1="'+f(P(c.holeAlong,c.holeIn)[1])+'" x2="'+f(P(c.holeAlong,c.holeIn+c.hole/2+.95)[0])+'" y2="'+f(P(c.holeAlong,c.holeIn+c.hole/2+.95)[1])+'" stroke="#98a2b3" stroke-width=".8" stroke-dasharray="4 3"/>'+
        dim('holeIn',[c.holeAlong+c.hole/2+.7,0],[c.holeAlong+c.hole/2+.7,c.holeIn],0,fr(c.holeIn));
    }
  }else{
    var Hu=(y0-8)/sc,Wv=(W-x0-8)/sc;glass=[[-Hu,0],[Hu,0],[Hu,Wv],[-Hu,Wv]];
    var half=span/2;
    edges=c.type==='holes'?[[-Hu,0,Hu,0]]:[[-Hu,0,-half,0],[half,0,Hu,0]];
    if(c.type==='notch'){
      ds+=dim('depth',[half,0],[half,c.depth],-(opt.simple?12:52*K),fr(c.depth),!opt.simple)+dim('length',[-half,0],[half,0],-(opt.simple?14:58*K),fr(c.length));
      /* От кромки до центров — над пазом, под глубиной, как на листе CRL; к нему — пунктир от центра отверстия. */
      if(!opt.simple&&c.corners==='holes')ds+=dim('toCentre',[half,0],[half,c.toCentre],-26*K,fr(c.toCentre))+(function(){var C0=P(c.centres/2,c.toCentre),T0=P(half,c.toCentre),y=T0[1]-26*K-5;return '<line x1="'+f(C0[0])+'" y1="'+f(C0[1])+'" x2="'+f(C0[0])+'" y2="'+f(y)+'" stroke="#98a2b3" stroke-width=".8" stroke-dasharray="4 3"/>';})()+dim('centres',[-c.centres/2,c.toCentre],[c.centres/2,c.toCentre],-(c.toCentre*sc+30*K),fr(c.centres),true)+note('hole',[c.centres/2+c.hole*.9,c.toCentre+c.hole*.95],'Ø '+fr(c.hole),[c.centres/2+c.hole*.35,c.toCentre+c.hole*.35])+cross(-c.centres/2,c.toCentre)+cross(c.centres/2,c.toCentre);
      if(!opt.simple&&c.corners==='radius')ds+=note('r',[half+.15,c.depth+.3],'R '+fr(c.r));
    }else if(c.type==='slot'){
      ds+=dim('opening',[-c.opening/2,0],[c.opening/2,0],-(opt.simple?14:34),fr(c.opening))+dim('toCentre',[c.hole/2+.05,0],[c.hole/2+.05,c.toCentre],-(opt.simple?18:40),fr(c.toCentre),!opt.simple)+cross(0,c.toCentre);
      if(!opt.simple)ds+=note('hole',[c.hole*.9,c.toCentre+c.hole*.8],'Ø '+fr(c.hole),[c.hole*.35,c.toCentre+c.hole*.35]);
    }else if(c.type==='holes'){
      var us=c.count===2?[-c.centres/2,c.centres/2]:[0];
      ds+=us.map(function(u){return cross(u,c.toCentre);}).join('')+dim('toCentre',[us[us.length-1],0],[us[us.length-1],c.toCentre],-(c.hole/2*sc+22),fr(c.toCentre),true);
      if(c.count===2)ds+=dim('centres',[-c.centres/2,c.toCentre],[c.centres/2,c.toCentre],-(c.toCentre*sc+(opt.simple?14:30)),fr(c.centres),true);
      if(!opt.simple)ds+=note('hole',[us[0]+c.hole*.9,c.toCentre-c.hole*.95],'Ø '+fr(c.hole),[us[0]+c.hole*.35,c.toCentre-c.hole*.35]);
    }
  }
  var pt=function(q){var p=P(q[0],q[1]);return f(p[0])+','+f(p[1]);};
  var edgeSvg=edges.map(function(e){var a=P(e[0],e[1]),b=P(e[2],e[3]);return '<line x1="'+f(a[0])+'" y1="'+f(a[1])+'" x2="'+f(b[0])+'" y2="'+f(b[1])+'" stroke="'+INK+'" stroke-width="1.6"/>';}).join('');
  var label=corner?'<text x="'+(x0+4)+'" y="'+(y0-40)+'" font-size="11" fill="#667085">'+(c.type==='patch'?'Top edge':'Edge')+'</text>':'<text x="'+(x0-6)+'" y="16" font-size="11" fill="#667085" text-anchor="end">Edge</text>';
  return '<svg class="shape-hw-picture" viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" font-family="Arial"><defs>'+mk(RED,'a')+mk(HL,'h')+'</defs><polygon points="'+glass.map(pt).join(' ')+'" fill="'+GL+'"/>'+
    shapeHwUnionSvg(shapeHwCutShapes(c),P,sc,1.6,INK,corner)+edgeSvg+ds+(opt.simple?'':label)+'</svg>';
}
