/* =====================================================================
   view/shape-sketch-ui
   Окно 2D sketch: холст и таблица сторон, все размеры связаны, скос виден
   с Slopes ×20.
   IN : движок ShapeSketch (shape/sketch-engine), root — узел окна,
        opts {sketch, title, onSave(sketch), onCancel(changed)}
   OUT: shapeSketchMount(root, opts) — рисует окно и вешает обработчики,
        возвращает {sketch(), set(), cancel(), close()}; shapeSketchPatch(узел, html);
        shapeSketchWarmSoon() — значки окна ищутся заранее, пока браузер свободен

   Решения владельца (02–03.12.2026): вид D; подсказок нет; кнопки Step/Notch
   нет (вырез = Rectangle и Trim); D — как во Fusion; размер при малом уходе —
   прямо, от точки до точки; отвес — снаружи стекла, уход — в конце скоса, без
   стрелки, когда скос виден; угол — только по его выбору; число в таблице,
   серое в скобках, вычислено. Контур выреза под фурнитуру не чертят: её
   ставят потом, на кромку, в Fabrication.
   Линия: первая точка — сразу окно размера, угла и скоса; мышь даёт только
   направление (03.12.2026: «никто не тянет линию 56 1/8»).
   Чертёж ничего не знает о базе: сохраняет его view/shape-sketch.
   Кнопку мыши держат ~90 мс: узлы под ней не пересоздаются (shapeSketchPatch). За
   мышью идёт только слой paintOv — иначе без видеокарты кадр стоит 80 мс (03.12.2026).
   Единицы (04.12.2026, «да, всё в выбранных»): все числа окна — в выбранных, мм до десятой.
   Как во Fusion там, где он удобнее (владелец 18.12.2026; окно линии со скосом — наше, не трогать):
   размер отверстия — инструментом D (отверстие → сторона, угол, середина или отверстие → место числа),
   лишний — справочный; середина прямой — △ и условие mid; Radius / Chamfer — видно до щелчка, прошлое
   число; Offset стороны контура — сразу весь контур. Отверстие можно поставить и на пустом листе.
   ===================================================================== */
function shapeSketchFrame(title){
 return `<div class='sk-pane' data-sk='L'>
  <div class='sk-row sk-head'><h1>${esc(title)}</h1><span class='sk-row'><span class='stk-seg sk-units' data-sk='units' title='Units'><button type='button' data-sk='u-in'>in</button><button type='button' data-sk='u-mm'>mm</button></span><button type='button' class='sk-btn' data-sk='clr'>Clear</button><button type='button' class='sk-btn' data-sk='cancel'>Cancel</button><button type='button' class='sk-btn pri' data-sk='save'>Save</button></span></div>
  <div><div class='sk-row sk-head'><b>Sides</b><span class='sk-row'><span class='mut'>(grey) calculated · <span class='opnk'>~ not set</span></span><button type='button' class='lnk' data-sk='all'>Select all</button></span></div><div class='sk-scroll'><table data-sk='tbl'></table></div></div>
  <div data-sk='extra'></div>
  <div data-sk='holes'></div>
 </div>
 <div class='sk-pane' data-sk='R'>
  <div class='tb' data-sk='tb'></div>
  <div data-sk='cv'><svg data-sk='svg'></svg><svg data-sk='ov'></svg><div data-sk='sb' hidden></div></div><div data-sk='keys' hidden></div>
  <div class='st'><span data-sk='st' class='sk-row'></span><span data-sk='xy'></span><label class='sw'><input type='checkbox' data-sk='ex20'> Slopes ×20</label><button type='button' class='sk-btn' data-sk='kb' title='Keys · ?'>Keys</button></div>
 </div>`;
}
/* Новая разметка ложится в старую: узел, который не изменился, остаётся тем же.
   Между «нажал» и «отпустил» кнопка не пропадает, а на экране перерисовывается
   только изменившееся. Поле, в котором печатают, не трогаем. */
function shapeSketchPatch(to,html){
 if(to._html===html&&!to.querySelector('input'))return;to._html=html;
 var from=to.cloneNode(false);from.innerHTML=html;shapeSketchSync(to,from);
 to.querySelectorAll('input').forEach(function(i){
  if(i===document.activeElement&&i._was!=null&&i.value!==i._was)return;
  if(i.value!==i.defaultValue)i.value=i.defaultValue;i._was=i.value;
 });
}
function shapeSketchSync(to,from){
 var a=to.firstChild,b=from.firstChild,next;
 while(b){
  next=b.nextSibling;
  if(!a||a.nodeName!==b.nodeName)to.insertBefore(b,a);
  else{
   if(a.nodeType!==1){if(a.nodeValue!==b.nodeValue)a.nodeValue=b.nodeValue;}
   else if(!a.isEqualNode(b)){
    Array.prototype.slice.call(b.attributes).forEach(function(t){if(a.getAttribute(t.name)!==t.value)a.setAttribute(t.name,t.value);});
    Array.prototype.slice.call(a.attributes).forEach(function(t){if(!b.hasAttribute(t.name))a.removeAttribute(t.name);});
    shapeSketchSync(a,b);
   }
   a=a.nextSibling;
  }
  b=next;
 }
 while(a){next=a.nextSibling;to.removeChild(a);a=next;}
}
/* Значки окна (⟋ ↕ ↔ ⇄ → ← ↑ ↓) рисует системный шрифт: первый раз браузер ищет его 0,1 с на слабом ПК, и это стояло
   сразу после открытия окна (аудит 04.12.2026). Ищем заранее, пока окно Shape ждёт выбора, — раз за жизнь страницы. */
var shapeSketchGlyphsReady=false,shapeSketchPopSize={};
function shapeSketchWarmGlyphs(){
 if(shapeSketchGlyphsReady||!document.body)return;shapeSketchGlyphsReady=true;
 var w=document.createElement('span');w.textContent='⟋↕↔⇄→←↑↓';w.style.cssText='position:fixed;visibility:hidden;font:13px/1.35 var(--font)';document.body.appendChild(w);w.offsetWidth;w.remove();
}
function shapeSketchWarmSoon(){if(!shapeSketchGlyphsReady)(window.requestIdleCallback||function(f){setTimeout(f,300);})(shapeSketchWarmGlyphs);}
function shapeSketchMount(root,opts){
 root.innerHTML=shapeSketchFrame(opts.title||'2D Sketch');
 var SK=ShapeSketch,$=function(i){return root.querySelector('[data-sk="'+i+'"]');},S=SK.clone(opts.sketch),hist=[],fut=[],tool='line',sel={},view={s:6,x:140,y:480},ex20=false,draw=null,hover=null,pop=null,labels=[],dimPick=[],drag=null,mouse=null,box=null,space=false,dimSegs=[],G=null,vis={},disp={},DS=null,lastTool='line',moved=false;
 var I={eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',sel:'<path d="M5 3l6 16 2.3-6.2L19 11z"/>',line:'<path d="M5 19L19 5"/><circle cx="5" cy="19" r="1.8"/><circle cx="19" cy="5" r="1.8"/>',arc:'<path d="M4 17A11 11 0 0 1 20 17"/><circle cx="4" cy="17" r="1.8"/><circle cx="20" cy="17" r="1.8"/>',spl:'<path d="M4 17c4-14 8 6 16-10"/><circle cx="4" cy="17" r="1.8"/><circle cx="20" cy="7" r="1.8"/><circle cx="11.5" cy="11.5" r="1.6"/>',rect:'<path d="M4 6h16v12H4z"/>',off:'<path d="M4 20V6h14"/><path d="M9 20V11h9" stroke-dasharray="3 2.4"/>',trim:'<path d="M4 4l16 16M20 4L4 20" opacity=".35"/><circle cx="6" cy="18" r="2.6"/><circle cx="18" cy="18" r="2.6"/><path d="M8 16L17 4M16 16L7 4"/>',ext:'<path d="M3 12h8"/><path d="M11 12h7" stroke-dasharray="2.5 2.5"/><path d="M16 9l3 3-3 3"/><path d="M21 4v16"/>',par:'<path d="M4 18L14 4M10 20L20 6"/>',split:'<path d="M3 12h6M15 12h6"/><circle cx="12" cy="12" r="3"/>',rad:'<path d="M5 20V11a6 6 0 0 1 6-6h9"/>',cham:'<path d="M5 20V11l6-6h9"/>',hole:'<circle cx="12" cy="12" r="5"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>',dim:'<path d="M4 6v12M20 6v12M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3"/>',mir:'<path d="M12 3v18M9 7L4 17h5zM15 7l5 10h-5z"/>',un:'<path d="M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10"/>',re:'<path d="M15 7l5 5-5 5M20 12H10a5 5 0 0 0 0 10"/>',fit:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',del:'<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',open:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>'};
 /* id, name, key, hint */
 var TOOLS=[['sel','Select','V'],0,['line','Line','L'],['arc','Arc','A'],['spl','Spline','S'],['rect','Rectangle','R'],0,['off','Offset','O'],['par','Parallel','P'],['trim','Trim','T'],['ext','Extend','E'],['split','Break','B'],['rad','Radius','F'],['cham','Chamfer','C'],['hole','Hole',''],['mir!','Mirror','M'],0,['dim','Size','D'],['lock!','Lock','K'],['del!','Delete','⌫'],0,['un!','Undo',''],['re!','Redo',''],['fit!','Fit','Z']];
 var WHAT={sel:'pick, move, join',line:'straight side',arc:'curved side',spl:'wavy edge by points',rect:'width × height',off:'parallel line at a distance',trim:'cut off a piece',ext:'run to the next line',par:'same direction',split:'make a kink in a side',rad:'round a corner',cham:'cut a corner',hole:'tap a point or where two lines cross, tap a hole to change or remove it','mir!':'flip left / right',dim:'add a size','lock!':'keeps place and size','del!':'what is selected','fit!':'whole figure'};
 var KEYS=[['V','Select'],['L','Line'],['A','Arc'],['S','Spline'],['R','Rectangle'],['O','Offset'],['P','Parallel'],['T','Trim'],['E','Extend'],['B','Break'],['F','Radius'],['C','Chamfer'],['M','Mirror'],['D','Size'],['K','Lock / unlock'],['J','Join selected'],['X','Helper line'],['H','Straight: level, plumb'],['Delete','Delete selected'],['Ctrl A','Select all'],['Ctrl Z','Undo'],['Ctrl Y','Redo'],['Esc','Stop, clear'],['Enter','Last tool again'],['Z','Fit'],['Shift','No snap'],['Arrows','Out direction'],['Right click','Menu'],['Space drag','Pan'],['Wheel','Zoom'],['?','Keys']];
 function svgI(k){return '<svg viewBox="0 0 24 24">'+I[k]+'</svg>';}
 function esc(t){return String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');}
 function push(){hist.push(JSON.stringify(S));if(hist.length>200)hist.shift();fut=[];}
 function back(){S=JSON.parse(hist.pop());}
 function undo(){dimStop();if(hist.length)swap(hist,fut);}
 function redo(){dimStop();if(fut.length)swap(fut,hist);}
 function swap(from,to){var none=!S.E.length;to.push(JSON.stringify(S));S=JSON.parse(from.pop());if(none&&(S.E.length||(S.H||[]).length))tool='sel';reset();}
 function reset(){draw=null;sel={};selHole=null;dimPick=[];dimHole=null;drag=null;closePop();render();}
 function toast(t){var o=$('toast');if(o)o.remove();o=document.createElement('div');o.dataset.sk='toast';o.textContent=t;$('R').appendChild(o);setTimeout(function(){if(o.parentNode)o.remove();},3200);}
 function selIds(){return Object.keys(sel);}
 /* the message stands at the field */
 function complain(i,t){var o=$('msg');if(o)o.remove();if(!i){toast(t);return false;}i.classList.add('bad');var r=i.getBoundingClientRect();o=document.createElement('div');o.dataset.sk='msg';o.textContent=t;root.appendChild(o);o.style.left=r.left+'px';o.style.top=(r.bottom+3)+'px';var off=function(){if(o.parentNode)o.remove();i.classList.remove('bad');i.removeEventListener('input',off);i.removeEventListener('blur',off);};i.addEventListener('input',off);i.addEventListener('blur',off);setTimeout(off,4000);return false;}
 /* first field of a window that is not a size */
 function badField(el,zero){var l=[].slice.call(el.querySelectorAll('input')).filter(function(i){var f=i.dataset.sk==='q-ang'?SK.parse:parseU;return i.value.trim()!==''&&(isNaN(f(i.value))||(!zero&&Math.abs(f(i.value))<1/64));})[0];if(!l)return false;complain(l,'Not a size');l.focus();l.select();return true;}
 function only(id){sel={};selHole=null;if(id)sel[id]=1;}
 function side(id){return SK.side(S,id);}
 function pt(id){return SK.pt(S,id);}
 /* ---- screen ---- */
 function buildDisp(){
  disp={};S.P.forEach(function(p){disp[p.id]=[p.x,p.y];});
  if(ex20&&S.P.length){
   /* each wall is compared with its own plumb / level line; the deviation is drawn larger, sizes stay true */
   var gx={},gy={};S.P.forEach(function(p){gx[p.id]=p.id;gy[p.id]=p.id;});
   var root=function(g,i){while(g[i]!==i)i=g[i];return i;},ons=S.D.filter(function(d){return d.k==='on';});
   S.E.forEach(function(e){if(e.t!=='line')return;var a=pt(e.a),b=pt(e.b),dx=Math.abs(b.x-a.x),dy=Math.abs(b.y-a.y),g=dx<dy*.04?gx:dy<dx*.04?gy:null;if(!g)return;g[root(g,e.a)]=root(g,e.b);});
   var bx={},by={};S.P.forEach(function(p){var r=root(gx,p.id);if(!bx[r]||p.y<bx[r].y)bx[r]=p;r=root(gy,p.id);if(!by[r]||p.x<by[r].x)by[r]=p;});
   var mx=0,size=1;S.P.forEach(function(p){mx=Math.max(mx,Math.abs(p.x-bx[root(gx,p.id)].x),Math.abs(p.y-by[root(gy,p.id)].y));size=Math.max(size,Math.abs(p.x-S.P[0].x),Math.abs(p.y-S.P[0].y));});
   var k=Math.max(1,Math.min(20,mx>1e-6?size*.09/mx:20));
   S.P.forEach(function(p){var X=bx[root(gx,p.id)].x,Y=by[root(gy,p.id)].y;disp[p.id]=[X+(p.x-X)*k,Y+(p.y-Y)*k];});
   for(var n=0;n<2;n++)ons.forEach(function(d){var e=side(d.e);if(!e||e.t!=='line')return;var p=pt(d.p),t=SK.project(S,e,p.x,p.y).t,a=disp[e.a],b=disp[e.b];disp[d.p]=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];});
  }
  DS=Object.assign({},S,{P:S.P.map(function(p){return {id:p.id,x:disp[p.id][0],y:disp[p.id][1]};})});
 }
 function X(x){return view.x+x*view.s;}function Y(y){return view.y-y*view.s;}
 function sp(id){var d=disp[id];return [X(d[0]),Y(d[1])];}
 function scr(P){return P.map(function(q){return [X(q[0]),Y(q[1])];});}
 function pathD(P){return 'M'+P.map(function(q){return q[0].toFixed(2)+' '+q[1].toFixed(2);}).join('L');}
 function world(m){return {x:(m[0]-view.x)/view.s,y:(view.y-m[1])/view.s};}
 /* on the move everything goes exactly with the mouse; a sixteenth is taken when the button says so */
 var smooth=false;
 /* Единицы окна (владелец, 04.12.2026: «как с фишкой Excel — переключатель в углу; в итоге даст инчи, но чертёж строится в
    мм»): в мм вводят и видят мм, до десятой; фигура хранит дюймы точно, без шага 1/16. Углы — всегда градусы. */
 function mmOn(){return S.u==='mm';}
 function plainNum(t){return /^[-+]?\s*\d*[.,]?\d+\.?$/.test(String(t==null?'':t).trim());}
 /* the window's own marks around a number — arrow of an out, brackets of a calculated size, ~ — do not make it inches
    (audit 04.12.2026: «5 →» and «(900)» in mm were read as 5″ and 900″) */
 function bare(t){return String(t==null?'':t).replace(/[()~→←↑↓]/g,'').trim();}
 function parseU(t){var b=bare(t);return SK.parse(mmOn()&&plainNum(b)?b+'mm':t);}
 function mmText(v){var x=Math.round(v*254)/10;return String(x===0?0:x);}
 function fracU(v){return mmOn()?mmText(v):SK.frac(v);}
 /* every number of the window is in the units chosen, a set one too (owner, 04.12.2026: «да, всё в выбранных»); mm to a tenth */
 function numU(v,set){return mmOn()?mmText(v):SK.num(v,set);}
 function unitMark(){return mmOn()?' mm':'″';}
 function nice(v){return smooth?v:mmOn()?Math.round(v*25.4)/25.4:Math.round(v*16)/16;}
 var cvSize=null;
 function area(){return cvSize||(cvSize=$('cv').getBoundingClientRect());}
 function fit(){var r=area();buildDisp();var pts=Object.keys(disp).map(function(k){return disp[k];});S.E.forEach(function(e){if(e.t!=='line')SK.sidePts(DS,e,e.a,24).forEach(function(p){pts.push(p);});});
  if(pts.length<2){view={s:Math.min(r.width,r.height)/60,x:r.width*.28,y:r.height*.72};return;}
  var x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;pts.forEach(function(p){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1]);});
  var w=Math.max(x1-x0,1),h=Math.max(y1-y0,1),s=Math.min((r.width-Math.min(290,r.width*.45))/w,(r.height-230)/h);s=Math.max(.3,Math.min(s,60));view.s=s;view.x=(r.width-w*s)/2-x0*s;view.y=(r.height+h*s)/2+y0*s;}
 function fitIf(force){buildDisp();var r=area(),Q=S.P.map(function(p){return sp(p.id);});S.E.forEach(function(e){if(e.t!=='line')Q=Q.concat(scr(SK.sidePts(DS,e,e.a,24)));});var o=force||Q.some(function(q){return q[0]<70||q[1]<70||q[0]>r.width-70||q[1]>r.height-60;});if(o)fit();}
 /* ---- values ---- */
 function dimOf(d){return SK.find(S,d);}
 /* set = '', given by the others = 'ref', not set yet = 'opn' */
 var KC={},KB=null;
 function kindOf(d){var x=dkey(d);if(KC[x]==null)KC[x]=dimOf(d)?'':SK.open(S,d,KB=KB||SK.basis(S))?'opn':'ref';return KC[x];}
 function wrapT(t,k){return k==='opn'?'~'+t:k?'('+t+')':t;}
 function numT(d){if(d.k==='ang')return SK.measure(S,d).toFixed(2)+'°';var x=dimOf(d),v=Math.abs(SK.measure(S,d));return numU(v,!!x);}
 function endOf(e,ax){var a=pt(e.a),b=pt(e.b);return ax==='h'?(b.x>=a.x?'right':'left'):(b.y>=a.y?'top':'bottom');}
 /* slope in degrees, from level */
 function incOf(e){var t=SK.measure(S,{k:'inc',e:e.id})%180;return t>90?180-t:t;}
 function incTo(e,v){var t=SK.measure(S,{k:'inc',e:e.id})*Math.PI/180,r=v*Math.PI/180;return ((Math.atan2((Math.sin(t)<-1e-9?-1:1)*Math.sin(r),(Math.cos(t)<-1e-9?-1:1)*Math.cos(r))*180/Math.PI)%360+360)%360;}
 function slanted(e){var v=outVal(e);if(v.drv)return false;return !!dimOf({k:'inc',e:e.id})||Math.abs(v.v)>.12*SK.measure(S,{k:'len',e:e.id});}
 function parseInc(t){var m=String(t).trim().match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/);if(m)return Math.atan2(+m[1],+m[2])*180/Math.PI;return SK.parse(String(t).replace(/deg|slope/gi,''));}
 /* does a degree sign, or 7:12, say it is a slope */
 function isInc(t){return /[°:]|deg/i.test(t);}
 function sideName(o){if(o.e.t==='arc')return 'Arc';if(o.e.t==='spl')return 'Spline';if(o.li<0)return 'Line';var a=pt(o.from),b=pt(o.to),dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy)||1,x=dy/l,y=-dx/l;return x>.94?'Right':x<-.94?'Left':y>.94?'Top':y<-.94?'Bottom':'Slope';}
 /* the gap of an out on the screen: the dashed line through the outer end, the number at the other one */
 function outGap(e,q,nx,ny){
  var a=sp(e.a),b=sp(e.b),h=q.ax==='h',c=h?1:0,sd=(h?ny:nx)<0?-1:1,outer=sd*(b[c]-a[c])>0?b:a,far=outer===a?b:a,gap=Math.abs(far[c]-outer[c]),num=outNum(q.v,q.drv),text=gap>=4?num:outText(q.v,q.ax,q.drv);
  return {ref:outer[c],near:outer,far:far,side:sd,gap:gap,text:text,fits:gap>=(h?30:(text.length+(q.drv?0:2))*8.6+14)};
 }
 /* an out as it was set; one that is not — in sixteenths */
 function outNum(v,set){v=Math.abs(v);var t=numU(v,set);return t==='0'?numU(v,true):t;}
 function outText(v,ax,set){if(Math.abs(v)<1/64)return ax==='h'?'level':'plumb';return outNum(v,set)+(ax==='h'?(v>0?' ↑':' ↓'):(v>0?' →':' ←'));}
 /* Out is read the way the side was drawn: where its tip goes */
 function outVal(e){var ax=SK.axis(S,e),v=SK.measure(S,{k:'out',e:e.id,ax:ax});return {ax:ax,v:v,drv:S.D.some(function(d){return d.k==='out'&&d.e===e.id;})};}
 /* what the size of a side measures: along the line, or straight up / across */
 function lenKey(e){return e.m?{k:'run',e:e.id,ax:e.m}:{k:'len',e:e.id};}
 function modes(e){var a=pt(e.a),b=pt(e.b),dx=Math.abs(b.x-a.x),dy=Math.abs(b.y-a.y),out=[''];if(e.a===e.b)return out;if(dy>.12*Math.max(dx,dy))out.push('v');if(dx>.12*Math.max(dx,dy))out.push('h');return out;}
 var MD={'':'⟋','v':'↕','h':'↔'},MN={'':'Along the line','v':'Straight ↕','h':'Straight ↔'};
 function setMode(e,m){push();var k0=lenKey(e),was=dimOf(k0);if(m)e.m=m;else delete e.m;var k1=lenKey(e);S.R=(S.R||[]).filter(function(d){return !SK.same(d,k1);});if(was&&!SK.same(k0,k1)){removeDim(k0);if(!dimOf(k1)&&!SK.conflict(S,k1).length)S.D.push(Object.assign({id:'d'+(S.n++),v:SK.measure(S,k1)},k1));}render();}
 /* the angle between two sides that do not meet: from where they would meet, to the material */
 function lineAng(a,b){
  var e=side(a),f=side(b),p=pt(e.a),q=pt(e.b),r=pt(f.a),s=pt(f.b),ux=q.x-p.x,uy=q.y-p.y,vx=s.x-r.x,vy=s.y-r.y,x=ux*vy-uy*vx,l=Math.hypot(ux,uy)*Math.hypot(vx,vy);if(!l||Math.abs(x/l)<Math.sin(5*Math.PI/180))return null;
  var t=((r.x-p.x)*vy-(r.y-p.y)*vx)/x,ix=p.x+ux*t,iy=p.y+uy*t,k={k:'ang',e:a,f:b,w:''};if(((p.x+q.x)/2-ix)*ux+((p.y+q.y)/2-iy)*uy<0)k.re=1;if(((r.x+s.x)/2-ix)*vx+((r.y+s.y)/2-iy)*vy<0)k.rf=1;
  if(SK.measure(S,k)>180){var z={k:'ang',e:b,f:a,w:''};if(k.rf)z.re=1;if(k.re)z.rf=1;k=z;}return k;
 }
 function isRef(d){return (S.R||[]).some(function(r){return SK.same(r,d);});}
 function showRef(d){var k=Object.assign({},d);delete k.v;delete k.id;if(isRef(k)||dimOf(k))return render();push();S.R=(S.R||[]).concat([k]);render();}
 function hideRef(d){push();S.R=(S.R||[]).filter(function(r){return !SK.same(r,d);});render();}
 /* one pass over the screen asks the engine once */
 var pass=null;
 function once(k,f){return pass?pass[k]||(pass[k]=f()):f();}
 function graph(){return once('g',function(){return SK.graph(S);});}
 function state(){return once('s',function(){return SK.state(S);});}
 function rows(){return once('r',rowsNow);}
 function rowsNow(){
  var g=graph(),L=g.loop,out=[],seen={};
  (L||[]).forEach(function(o,i){if(!seen[o.e.id]){seen[o.e.id]=1;out.push({e:o.e,from:o.from,to:o.to,li:i,L:L});}});
  S.E.forEach(function(e){if(!seen[e.id]&&!e.c)out.push({e:e,from:e.a,to:e.b,li:-1,L:L,extra:!!L});});
  S.E.forEach(function(e){if(e.c)out.push({e:e,from:e.a,to:e.b,li:-1,L:L,helper:true});});return out;}
 function numOf(id){var i=rows().findIndex(function(o){return o.e.id===id;});return i<0?'':i+1;}
 function mkCorner(e,f,w,v,de,df){
  if(e.t!=='line'||f.t!=='line')return null;
  var d={k:'ang',e:e.id,f:f.id,w:w},re=Math.cos(SK.dir(S,e,w)-de)<0,rf=Math.cos(SK.dir(S,f,w)-df)<0;if(re)d.re=1;if(rf)d.rf=1;
  var rev={k:'ang',e:f.id,f:e.id,w:w};if(rf)rev.re=1;if(re)rev.rf=1;
  var drv=SK.find(S,d),drvR=SK.find(S,rev);return {v:v,key:drv?d:drvR?rev:d,drv:!!(drv||drvR),e:e,f:f,w:w};
 }
 function cornerL(L,i){var o=L[i],pv=L[(i-1+L.length)%L.length];if(o.e===pv.e)return null;return mkCorner(o.e,pv.e,o.from,SK.cornerAngle(S,L,i),SK.segDir(S,o),SK.segDir(S,pv,true));}
 function cornerOpen(e,w){var es=SK.at(S,w).filter(function(x){return !x.c;});if(es.length!==2)return null;var f=es[0]===e?es[1]:es[0];if(f===e)return null;var de=SK.dir(S,e,w),df=SK.dir(S,f,w),v=((df-de)*180/Math.PI%360+360)%360;if(v>180)v=360-v;return mkCorner(e,f,w,v,de,df);}
 function corner(o){return o.helper?null:o.li>=0?cornerL(o.L,o.li):o.L?null:cornerOpen(o.e,o.from);}
 /* an angle stands on the drawing only when it was asked for: S.A[corner] = 1 / 0; a typed one shows until hidden */
 function angOn(c){var v=(S.A||{})[c.w];return v==null?!!c.drv:!!v;}
 function cornerAt(w){var L=SK.loop(S),k=L?L.findIndex(function(o){return o.from===w;}):-1;if(S.V[w])return null;if(k>=0)return cornerL(L,k);var es=SK.at(S,w).filter(function(x){return !x.c;});return es.length===2?cornerOpen(es[0],w):null;}
 function setAng(ws,on){var cs=ws.map(cornerAt).filter(Boolean);if(!cs.length)return toast('Straight corner only');if(on==null)on=!cs.every(angOn);push();S.A=S.A||{};cs.forEach(function(c){S.A[c.w]=on?1:0;});render();}
 function setCorner(c,v){var m=SK.measure(S,c.key),same=Math.abs(m-c.v)<1e-6;return apply(c.key,same?v:360-v);}
 /* ---- set a size with conflict question ---- */
 function nameDim(d){var n=function(id){var i=numOf(id);return i?'Side '+i:'';};
  if(d.k==='len')return n(d.e)+' · length '+fracU(d.v);if(d.k==='run')return n(d.e)+(d.ax==='v'?' · height ':' · width ')+fracU(d.v);if(d.k==='inc')return n(d.e)+' · slope '+incOf(side(d.e)).toFixed(2)+'°';if(d.k==='ov')return n(d.f)+' · to its top '+fracU(Math.abs(d.v));if(d.hid&&(d.k==='dx'||d.k==='dy'))return d.k==='dy'?'Two ends level':'Two ends plumb';if(d.k==='out')return n(d.e)+' · out '+outText(SK.measure(S,d),d.ax,true);if(d.k==='ang')return n(d.e)+' / '+n(d.f)+' · angle '+Math.min(d.v,360-d.v).toFixed(2)+'°';
  if(d.k==='rise')return n(d.e)+' · rise '+fracU(d.v);if(d.k==='rad')return n(d.e)+' · radius '+fracU(d.v);if(d.k==='par')return n(d.e)+' ∥ '+n(d.f).toLowerCase();if(d.k==='on')return n(d.e)+' · point on it';if(d.k==='pl'||d.k==='pm')return n(d.e)+' · offset '+fracU(Math.abs(d.v));return 'Size '+fracU(Math.abs(d.v));}
 function ask(title,list,yes,no,ref){
  var ord=rows().map(function(o){return o.e.id;}),seen={};list=list.filter(function(d){if(!d.g)return true;if(seen[d.g])return false;return seen[d.g]=1;});
  list.sort(function(a,b){return ord.indexOf(a.e)-ord.indexOf(b.e);});
  closePop();var el=document.createElement('div');el.className='pop ask';el.style.left='50%';el.style.top='60px';el.style.transform='translateX(-50%)';el.style.maxHeight='80%';el.style.overflow='auto';
  el.innerHTML='<b>'+title+'</b><div class="mut">Which one becomes calculated?</div>'+list.map(function(c,i){return '<button class="sk-btn" data-i="'+i+'">'+esc(nameDim(c))+'</button>';}).join('')+(ref?'<button class="sk-btn" data-i="r">Show it as ('+ref.t+')</button>':'')+'<button class="sk-btn" data-i="x">Cancel</button>';
  el.addEventListener('click',function(ev){var b=ev.target.closest('button');if(!b)return;closePop();if(b.dataset.i==='x')return no();if(b.dataset.i==='r'){no();return ref.go();}yes(list[+b.dataset.i]);});$('cv').appendChild(el);pop=el;
 }
 function removeDim(c){S.D=S.D.filter(function(q){return c.g?q.g!==c.g:!SK.same(q,c);});}
 function noFit(){var lk=S.E.some(function(e){return e.lock;});return lk?'Does not fit: a locked side holds it':'Does not close with the other sizes';}
 /* a size may not flatten the figure */
 function flat(){var f=SK.facts(S);return (f&&f.area<.0015)||S.E.some(function(e){if(e.a===e.b)return false;var a=pt(e.a),b=pt(e.b);return Math.hypot(a.x-b.x,a.y-b.y)<1/64;});}
 function apply(d,v){
  var was=flat(),had=!!SK.loop(S);if(d.k==='out'&&Math.abs(v)>=SK.measure(S,{k:'len',e:d.e})-1e-6&&dimOf({k:'len',e:d.e})){toast('Out is longer than the side');return false;}
  push();var r=SK.set(S,d,v);
  if(r.ok&&!was&&(flat()||(had&&!SK.loop(S)))){back();toast('Does not fit');render();return false;}
  if(r.ok){S.R=(S.R||[]).filter(function(q){return !SK.same(q,d);});fitIf();render();return true;}
  if(r.fail||r.same){back();if(r.fail)toast(noFit());render();return !!r.same;}
  var tries=0,step=function(c){removeDim(c);var q=SK.set(S,d,v);if(q.conflict&&tries++<6)return ask('Still fixed by other sizes.',q.conflict,step,cancel);if(!q.ok||(!was&&flat())){back();toast(noFit());}fitIf();render();},cancel=function(){back();render();};
  ask('Already fixed by other sizes.',r.conflict,step,cancel,['run','dist','dx','dy','pl','ov'].indexOf(d.k)>=0&&!isRef(d)?{t:fracU(Math.abs(SK.measure(S,d))),go:function(){showRef(d);}}:null);return false;
 }
 /* several constraints in a row (join, touch), each may ask */
 function chain(list,done,title){
  var i=0,go=function(){
   while(i<list.length){var c=list[i],r=SK.set(S,c.d,0);
    if(r.ok||r.same){if(c.keep)SK.put(S,c.d);i++;continue;}
    if(r.fail){back();toast(noFit());render();return;}
    ask(title,r.conflict,function(x){removeDim(x);go();},function(){back();render();});render();return;}
   done();SK.tidy(S);fitIf();render();};
  go();
 }
 /* ---- parallel ---- */
 function parOf(a,b){return S.D.filter(function(d){return d.k==='par'&&((d.e===a&&d.f===b)||(d.e===b&&d.f===a));})[0];}
 function parsOf(a){return S.D.filter(function(d){return d.k==='par'&&(d.e===a||d.f===a);});}
 /* line a turns, line b stays; the old slope of a gives way, its length only if nothing else helps */
 function doPar(a,b){
  var e=side(a),f=side(b);if(!e||!f||a===b)return;if(e.t!=='line'||f.t!=='line')return toast('Straight lines only');
  if(parOf(a,b))return toast('Already parallel');if([e.a,e.b].some(function(p){return p===f.a||p===f.b;}))return toast('These lines meet');
  if(e.lock&&!f.lock){var z=a;a=b;b=z;f=side(b);}
  var d={k:'par',e:b,f:a},was=flat(),had=!!SK.loop(S),hold=!f.lock,q,
   go=function(){if(hold)side(b).lock=true;var r=SK.set(S,d,0);if(hold)delete side(b).lock;if(r.ok&&!was&&(flat()||(had&&!SK.loop(S)))){back();push();r={fail:1};}return r;},
   end=function(list){S.R=(S.R||[]).filter(function(x){return x.e!==a||list.indexOf(x.k)<0;});fitIf();render();return true;};
  push();
  var sets=[['out','inc'],['out','inc','run']];
  for(var i=0;i<2;i++){var gone=S.D.filter(function(x){return x.e===a&&sets[i].indexOf(x.k)>=0;});S.D=S.D.filter(function(x){return gone.indexOf(x)<0;});q=go();
   if(q.ok){var nm=gone.filter(function(x){return Math.abs(x.v)>1e-9||x.k!=='out';}).map(function(x){return {out:'Out',inc:'Slope',run:x.ax==='v'?'Height':'Width'}[x.k];});if(nm.length)toast(nm.join(', ')+' is calculated now');return end(sets[i]);}
   back();push();}
  q=go();var tries=0,cancel=function(){back();render();},step=function(c){removeDim(c);var r=go();if(r.conflict&&tries++<6)return ask('Still fixed by other sizes.',r.conflict,step,cancel);if(!r.ok){back();toast(noFit());}fitIf();render();};
  if(q.ok)return end([]);
  if(q.conflict&&q.conflict.length){ask('Already fixed by other sizes.',q.conflict,step,cancel);return false;}
  back();toast(noFit());render();return false;
 }
 /* H: a curve becomes a straight line, a line becomes level or plumb, whichever is nearer */
 function straight(ids,ax){
  var L=ids.map(side).filter(Boolean),C=L.filter(function(e){return e.t!=='line';});if(!L.length)return toast('Select a side');if(L.some(function(e){return e.lock;}))return toast('Locked');if(C.some(function(e){return e.a===e.b;}))return toast('Closed spline');
  push();
  if(C.length){C.forEach(function(e){var v=e.via||[];e.t='line';delete e.h;delete e.via;delete e.sa;delete e.sb;S.D=S.D.filter(function(d){return !((d.k==='rise'||d.k==='rad')&&d.e===e.id);});v.forEach(function(p){if(!SK.uses(S,p).length)SK.dropPt(S,p);});});SK.solve(S);fitIf();return render();}
  var was=flat(),had=!!SK.loop(S),D=L.map(function(e){var x=ax||SK.axis(S,e);S.D=S.D.filter(function(d){return !(d.e===e.id&&(d.k==='inc'||(d.k==='out'&&d.ax!==x)));});S.R=(S.R||[]).filter(function(d){return !(d.e===e.id&&(d.k==='inc'||d.k==='out'));});return {d:{k:'out',e:e.id,ax:x}};});
  chain(D,function(){if(!was&&(flat()||(had&&!SK.loop(S)))){back();toast('Does not fit');}},'Already fixed by other sizes.');
 }
 function unPar(a,b){var d=parOf(a,b);if(!d)return;push();S.D=S.D.filter(function(q){return q!==d;});render();}
 function canMove(id,free){return !!(free||SK.state(S).free)[id]&&!SK.lockedPts(S)[id]&&S.P[0].id!==id;}
 /* p goes to q and they become one point; hist already holds the state before */
 function joinPts(p,q){if(p===q)return render();
  if(!canMove(p)&&canMove(q)){var z=p;p=q;q=z;}
  var Q=pt(q);if(canMove(p)){var o={};o[p]=[Q.x,Q.y];SK.drag(S,o);}
  chain([{d:{k:'dx',p:p,q:q}},{d:{k:'dy',p:p,q:q}}],function(){S.D=S.D.filter(function(d){return !((d.k==='dx'||d.k==='dy')&&d.p===p&&d.q===q&&d.v===0);});SK.merge(S,p,q);},'These points are held apart.');}
 function touchPt(p,eid){if(dimOf({k:'on',e:eid,p:p}))return render();chain([{d:{k:'on',e:eid,p:p},keep:1}],function(){},'This point is held off the line.');}
 /* two lines run to their crossing */
 function joinSides(a,b){
  var e=side(a),f=side(b);if(e.t!=='line'||f.t!=='line')return toast('Straight lines only');
  if([e.a,e.b].some(function(p){return p===f.a||p===f.b;}))return toast('Already joined');
  var p=pt(e.a),q=pt(e.b),r=pt(f.a),s=pt(f.b),d=(q.x-p.x)*(s.y-r.y)-(q.y-p.y)*(s.x-r.x);if(Math.abs(d)<1e-6)return toast('Parallel lines');
  var t=((r.x-p.x)*(s.y-r.y)-(r.y-p.y)*(s.x-r.x))/d,x=p.x+(q.x-p.x)*t,y=p.y+(q.y-p.y)*t,near=function(g){var A=pt(g.a),B=pt(g.b);return Math.hypot(A.x-x,A.y-y)<Math.hypot(B.x-x,B.y-y)?g.a:g.b;},i=near(e),j=near(f),o={};
  push();o[i]=[x,y];o[j]=[x,y];var lens=S.D.filter(function(k){return k.k==='len'&&(k.e===a||k.e===b);});if(!SK.drag(S,o)||Math.hypot(pt(i).x-x,pt(i).y-y)>1e-4){S.D=S.D.filter(function(k){return lens.indexOf(k)<0;});if(SK.drag(S,o)&&lens.length)toast('Length is calculated now');}
  joinPts(i,j);
 }
 function closePop(){var o=$('msg');if(o)o.remove();if(pop){var p=pop;pop=null;if(p._off)p._off();p.remove();}}
 function drop(d){push();removeDim(d);render();}
 /* ---- table ---- */
 var editing=false;
 function cell(i,k,t,ref,dis){return '<td><input data-sk="c-'+i+'-'+k+'" data-i="'+i+'" data-k="'+k+'" class="'+(ref||'')+'" value="'+esc(t)+'" autocomplete="off"'+(dis?' disabled':'')+'></td>';}
 function curveLen(e){var P=SK.sidePts(S,e,e.a,80),l=0;for(var i=1;i<P.length;i++)l+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);return l;}
 function table(){
  var R=rows(),h='<colgroup><col style="width:26px"><col class="c1"><col class="c2"><col><col class="c3"><col style="width:52px"></colgroup><tr><th></th><th>Side</th><th>Length</th><th>Out / slope</th><th>Angle</th><th></th></tr>',grp='';
  R.forEach(function(o,i){var e=o.e,g=o.helper?'Helper lines':o.extra?'Not in the outline':'';if(g&&g!==grp)h+='<tr class="grp"><td colspan="6">'+g+'</td></tr>';grp=g;
   var a=pt(e.a),b=pt(e.b),dx=b.x-a.x,dy=b.y-a.y,pcs=o.L?o.L.filter(function(x){return x.e===e;}):[],cut=pcs.length&&pcs.some(function(x){return Math.abs(x.t1-x.t0)<.9999;})&&e.t==='line'?pcs.map(function(x){return numU(SK.measure(S,{k:'dist',p:x.from,q:x.to}));}):null,lk=e.lock,c=corner(o);
   h+='<tr class="'+(sel[e.id]?'sel':'')+'" data-e="'+e.id+'"><td><span class="n">'+(i+1)+'</span></td><td class="nm">'+sideName(o)+'</td>';
   if(e.t==='spl')h+='<td class="mut">('+fracU(curveLen(e))+')</td><td class="mut" colspan="2">'+((e.via||[]).length+(e.a===e.b?1:2))+' points</td>';
   else{var vp=hasOffset(e)&&o.li>=0?{k:'dist',p:o.from,q:o.to}:null,lk0=lenKey(e),lkd=lk?'':kindOf(lk0),t=vp?fracU(SK.measure(S,vp)):numT(lk0);h+=vp?'<td class="mut" style="padding-left:12px">('+t+')</td>':cell(i,'len',wrapT(t,lkd),lkd,lk).replace(/^<td>(.*)<\/td>$/,function(z,q){var ml=modes(e);return ml.length>1&&(e.m||ml.length>2||Math.abs(SK.measure(S,{k:'len',e:e.id})-SK.measure(S,{k:'run',e:e.id,ax:ml[1]}))>1/64)?'<td class="md">'+q+'<button class="mb" tabindex="-1" data-m="'+e.id+'" title="'+MN[e.m||'']+'">'+MD[e.m||'']+'</button></td>':z;}).replace(/<\/td>$/,cut&&!vp?'<small title="'+esc(cut.join(' + '))+'">'+(cut.length>1?cut.length+' pieces':'cut to '+cut[0])+'</small></td>':'</td>').replace(/^<td>/,'<td class="td2">');
    if(e.t==='arc'){var kr={k:'rise',e:e.id},kR={k:'rad',e:e.id},k1=lk?'':kindOf(kr),k2=lk?'':kindOf(kR);h+=cell(i,'rise',wrapT('rise '+numT(kr),k1),k1,lk)+cell(i,'rad',wrapT('R '+numT(kR),k2),k2,lk);}
    else{var q=outVal(e),sl=slanted(e),ko=lk?'':kindOf(sl?{k:'inc',e:e.id}:{k:'out',e:e.id,ax:q.ax}),ot=sl?incOf(e).toFixed(2)+'°':outText(q.v,q.ax,q.drv)+(Math.abs(q.v)<1/64?'':' '+endOf(e,q.ax)),oc=cell(i,'out',wrapT(ot,ko),ko,lk),ka=c?(c.drv?'':kindOf(c.key)):'';if(!lk&&!sl&&q.drv&&Math.abs(q.v)>=1/64)oc=oc.replace('<td>','<td class="md">').replace('</td>','<button class="mb" tabindex="-1" data-flip="'+e.id+'" title="Other way">⇄</button></td>');h+=oc+(c?cell(i,'ang',wrapT(c.v.toFixed(2)+'°',ka),ka):'<td></td>');}}
   h+='<td style="white-space:nowrap"><button class="ic '+(lk?'on':'')+'" data-lock="'+e.id+'" title="'+(lk?'Unlock':'Lock')+'">'+svgI(lk?'lock':'open')+'</button><button class="ic x" data-x="'+e.id+'" title="Delete">'+svgI('x')+'</button></td></tr>';});
  shapeSketchPatch($('tbl'),R.length?h:'<tr><td class="mut" style="border:0">No sides yet</td></tr>');$('all').hidden=!R.length;

  var cs=Object.keys(S.V);shapeSketchPatch($('extra'),cs.length?'<b>Corners</b>'+cs.map(function(k){var f=S.V[k],t=f.r?'R '+numU(f.r,1):'';if(f.c1)t=legText(k);return '<div class="sk-row" style="margin-top:4px"><span>'+(f.r?'Radius':'Chamfer')+' <b>'+t+'</b> <span class="mut">'+cornerName(k)+'</span></span><button class="ic x" data-v="'+k+'" title="Delete">'+svgI('x')+'</button></div>';}).join(''):'');
 }
 /* the two sides of a corner, the more level one first */
 function legs(pid){var L=SK.loop(S),k=L?L.findIndex(function(o){return o.from===pid;}):-1,es=k>=0?[L[(k-1+L.length)%L.length].e,L[k].e]:SK.at(S,pid).filter(function(e){return !e.c;}),ax=es.map(function(e){return SK.axis(S,e);});if(es.length!==2||ax[0]===ax[1])return {es:es,nm:es.map(function(e){return 'Side '+numOf(e.id);}),sg:es.map(function(e){return 'side '+numOf(e.id)+' ';})};var w=ax[0]==='h'?es:[es[1],es[0]];return {es:w,nm:['Width ↔','Height ↕'],sg:['↔ ','↕ ']};}
 function legVal(pid,e){var f=S.V[pid]||{};if(!f.c1)return 0;if(f.e1)return f.e1===e.id?f.c1:f.c2;var L=SK.loop(S),k=L?L.findIndex(function(o){return o.from===pid;}):-1;return k>=0&&L[k].e===e?f.c2:f.c1;}
 function legText(pid){var g=legs(pid);if(g.es.length!==2||!g.es[0]||!g.es[1]){var v=S.V[pid];return numU(v.c1,1)+' × '+numU(v.c2,1);}return g.es.map(function(e,i){return g.sg[i]+numU(legVal(pid,e),1);}).join(' ');}
 function cornerName(pid){var R=rows(),es=legs(pid).es;return es.map(function(e){var o=R.filter(function(q){return q.e===e;})[0];return o?sideName(o):'';}).join(' / ');}
 function commitCell(inp){
  var o=rows()[+inp.dataset.i],k=inp.dataset.k,t=inp.value.trim();if(!o||inp.value===inp._was)return true;
  var key=k==='ang'?null:k==='len'?lenKey(o.e):{k:k,e:o.e.id},c=k==='ang'?corner(o):null;
  if(t===''){if(k==='ang'){if(c&&c.drv)drop(c.key);}else if(SK.find(S,key))drop(key);render();return true;}
  if(k==='out'){
   if(/^[~(]*(0|level|plumb)[°)]*$/i.test(t.trim())){straight([o.e.id],/level/i.test(t)?'h':/plumb/i.test(t)?'v':null);return true;}
   if(isInc(t)||(slanted(o.e)&&!/[→←↑↓]|level|plumb/i.test(t))){var iv=parseInc(t.replace(/[~()]/g,''));if(!(iv>=0&&iv<=90))return complain(inp,'0 – 90°');if(dimOf({k:'out',e:o.e.id})&&iv>0){push();removeDim({k:'out',e:o.e.id});var ir=SK.set(S,{k:'inc',e:o.e.id},incTo(o.e,iv));if(!ir.ok){back();toast(noFit());}fitIf();render();return !!ir.ok;}return apply({k:'inc',e:o.e.id},incTo(o.e,iv));}
   var q=outVal(o.e),vert=q.ax==='v',tl=t.toLowerCase(),en=vert?/top/.test(tl)?'top':/bottom|btm/.test(tl)?'bottom':'':/right/.test(tl)?'right':/left/.test(tl)?'left':'',dr=/[→↑]/.test(t)||(vert?/right/.test(tl):/\bup/.test(tl))?1:/[←↓]/.test(t)||(vert?/left/.test(tl):/down/.test(tl))?-1:0,tt=tl.replace(/top|bottom|btm|right|left|up|down|out|in\b|[~()]/g,'').trim(),v=/level|plumb/.test(tl)?0:parseU(tt);
   if(isNaN(v))return complain(inp,'Not a size');
   if(dr)v=dr*Math.abs(v);else if(tt[0]==='+')v=Math.abs(v);else if(tt[0]==='-')v=-Math.abs(v);else if(q.v<-1e-9)v=-v;
   if(en&&en!==endOf(o.e,q.ax)){push();SK.turn(S,o.e.id);hist.pop();}
   if(dimOf({k:'inc',e:o.e.id}))removeDim({k:'inc',e:o.e.id});
   return apply({k:'out',e:o.e.id,ax:q.ax},v);}
  var v2=(k==='ang'?SK.parse:parseU)(t.replace(/^[~(]*\s*(rise|r)?\s*/i,''));if(isNaN(v2)||v2<1/64)return complain(inp,'Not a size');
  if(k==='ang')return setCorner(c,v2);return apply(key,v2);
 }
 $('tbl').addEventListener('focusin',function(ev){var i=ev.target.closest('input');if(!i)return;editing=true;i._was=i.value;only(rows()[+i.dataset.i].e.id);root.querySelectorAll('[data-sk="tbl"] tr').forEach(function(r){r.classList.toggle('sel',!!sel[r.dataset.e]);});i.select();paint();selbar();});
 $('tbl').addEventListener('keydown',function(ev){var i=ev.target.closest('input');if(!i)return;if(ev.key==='Escape'){i.value=i._was;i.blur();return;}
  var ar={ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→'}[ev.key];if(ar&&i.dataset.k==='out'){var oq=outVal(rows()[+i.dataset.i].e),num=parseU(i.value);if((oq.ax==='h')===(ar==='↑'||ar==='↓')&&num){ev.preventDefault();i.value=fracU(Math.abs(num))+' '+ar;}return;}
  if(ev.key==='Enter'||ev.key==='Tab'){ev.preventDefault();var all=[].slice.call($('tbl').querySelectorAll('input:not(:disabled)')),ix=all.indexOf(i),nx=all[ix+(ev.shiftKey?-1:1)],nid=nx&&nx.dataset.sk;var ok=commitCell(i);if(!ok&&$('msg'))return i.select();editing=false;i._was=i.value;table();if(ok&&nid&&$(nid)&&!pop)$(nid).focus();}});
 /* the first click takes the whole value */
 $('tbl').addEventListener('mouseup',function(ev){var i=ev.target.closest('input');if(!i||i.disabled||i._hit||i.value!==i._was)return;i._hit=1;ev.preventDefault();i.select();});
 $('tbl').addEventListener('focusout',function(ev){var i=ev.target.closest('input');if(!i||!editing)return;i._hit=0;editing=false;if(i.value!==i._was)commitCell(i);setTimeout(function(){if(!editing)render();},0);});
 $('tbl').addEventListener('click',function(ev){
  var b=ev.target.closest('[data-x]');if(b)return delIds([b.dataset.x]);
  b=ev.target.closest('[data-m]');if(b){var me=side(b.dataset.m);if(me.lock)return toast('Locked');var ml=modes(me);return setMode(me,ml[(ml.indexOf(me.m||'')+1)%ml.length]);}
  b=ev.target.closest('[data-flip]');if(b){var fe=side(b.dataset.flip),fq=outVal(fe);return apply({k:'out',e:fe.id,ax:fq.ax},-fq.v);}
  b=ev.target.closest('[data-lock]');if(b)return lock([b.dataset.lock]);
  if(ev.target.closest('input'))return;var r=ev.target.closest('tr[data-e]');if(!r)return;var id=r.dataset.e;if(ev.shiftKey||ev.metaKey||ev.ctrlKey){if(sel[id])delete sel[id];else sel[id]=1;}else only(id);render();});
 $('extra').addEventListener('click',function(ev){var b=ev.target.closest('[data-v]');if(b){push();delete S.V[b.dataset.v];render();}});
 $('all').addEventListener('click',selAll);
 function selAll(){sel={};S.E.forEach(function(e){sel[e.id]=1;});(S.H||[]).forEach(function(h){sel[h.id]=1;});tool='sel';draw=null;closePop();render();}
 function lock(ids){ids=ids.filter(side);if(!ids.length)return toast('Select a side');var on=ids.some(function(i){return !side(i).lock;});push();ids.forEach(function(i){var e=side(i);if(on)e.lock=true;else delete e.lock;});render();}
 function helper(ids){ids=ids.filter(side);if(!ids.length)return;var on=ids.some(function(i){return !side(i).c;});push();ids.forEach(function(i){var e=side(i);if(on)e.c=1;else delete e.c;});render();}
 function delIds(ids){
  if(!ids.length)return toast('Nothing selected');
  var lk=ids.filter(function(i){var e=side(i);return e&&e.lock;}),lp=SK.lockedPts(S);ids=ids.filter(function(i){return lk.indexOf(i)<0&&!(pt(i)&&lp[i]);});if(!ids.length)return toast('Locked');if(lk.length)toast('Locked sides stay');
  push();ids.forEach(function(i){if(side(i))SK.dropSide(S,i);});ids.forEach(function(i){if(pt(i))SK.dropPt(S,i);});
  /* отверстие выбирают, как линию (рамка, Select all), и оно уходит само по себе; на пустом листе — тоже (18.12.2026) */
  ids.forEach(function(i){var h=shapeHoleById(S,i);if(h)holeGone(h);});cornerTidy();
  sel={};closePop();render();}
 /* скругление и срез живут на точке угла: ушла сторона — уходят и они, новая линия придёт без них (владелец 18.12.2026: «магический радиус») */
 function cornerTidy(){Object.keys(S.V||{}).forEach(function(p){if(!pt(p)||SK.at(S,p).filter(function(e){return !e.c;}).length!==2)delete S.V[p];});}
 /* ---- bar for what is selected ---- */
 function selbar(){
  var ids=selIds().filter(function(i){return side(i)||pt(i);}),b=$('sb');if(!ids.length||draw||tool!=='sel'){b.hidden=true;return;}
  var es=ids.filter(side),ps=ids.filter(pt),h='',btn=function(k,t,c){return '<button data-k="'+k+'" class="'+(c||'')+'">'+t+'</button>';};
  if(ps.length===1&&!es.length&&S.P[0].id!==ps[0]){['dx','dy'].forEach(function(k){var d={k:k,p:S.P[0].id,q:ps[0]},x=dimOf(d),kk=kindOf(d),vv=SK.measure(S,d),t=(vv<0?'-':'')+numU(Math.abs(vv),!!x);h+='<span class="mut">'+(k==='dx'?'X':'Y')+'</span><input data-sk="sb-'+k+'" data-d="'+k+'" class="'+kk+'" value="'+wrapT(t,kk)+'" autocomplete="off">';});}
  else h+='<span class="mut">'+ids.length+' selected</span>';
  if((ps.length===2&&!es.length)||(ps.length===1&&es.length===1)||(es.length===2&&!ps.length))h+=btn('join','Join');
  if(es.length===2&&!ps.length&&es.every(function(i){return side(i).t==='line';}))h+=btn('par',parOf(es[0],es[1])?'Parallel ✓':'Parallel');
  if(ps.length===1&&!es.length){var sm=SK.at(S,ps[0]).filter(function(e){return e.t==='spl'&&e.a!==e.b;})[0];if(sm&&SK.at(S,ps[0]).length>1)h+=btn('smooth',(sm.a===ps[0]?sm.sa:sm.sb)?'Smooth ✓':'Smooth');}
  if(es.length){h+=btn('lock',es.every(function(i){return side(i).lock;})?'Unlock':'Lock')+btn('helper',es.every(function(i){return side(i).c;})?'Outline':'Helper');}
  h+=btn('del','Delete','del');shapeSketchPatch(b,h);b.hidden=false;
 }
 function doJoin(){var ids=selIds(),es=ids.filter(side),ps=ids.filter(pt);if(ps.length===2&&!es.length){push();sel={};joinPts(ps[0],ps[1]);}else if(ps.length===1&&es.length===1){push();sel={};touchPt(ps[0],es[0]);}else if(es.length===2&&!ps.length){joinSides(es[0],es[1]);}else toast('Select two lines or two points');}
 $('sb').addEventListener('click',function(ev){var b=ev.target.closest('[data-k]');if(!b)return;var k=b.dataset.k,ids=selIds();if(k==='del')delIds(ids);else if(k==='lock')lock(ids);else if(k==='helper')helper(ids);else if(k==='join')doJoin();else if(k==='par'){if(parOf(ids[0],ids[1]))unPar(ids[0],ids[1]);else doPar(ids[0],ids[1]);}else if(k==='smooth'){push();SK.at(S,ids[0]).forEach(function(e){if(e.t==='spl'){var f=e.a===ids[0]?'sa':'sb';if(e[f])delete e[f];else e[f]=true;}});SK.solve(S);render();}});
 $('sb').addEventListener('keydown',function(ev){ev.stopPropagation();var i=ev.target.closest('input');if(!i)return;if(ev.key==='Escape'){sel={};render();}if(ev.key!=='Enter'&&ev.key!=='Tab')return;ev.preventDefault();var p=selIds()[0],d={k:i.dataset.d,p:S.P[0].id,q:p},t=i.value.trim(),nid=i.dataset.sk==='sb-dx'?'sb-dy':'sb-dx';if(t==='')drop(d);else if(t!==i.defaultValue){var v=parseU(t);if(isNaN(v))return complain(i,'Not a size');apply(d,v);}selbar();if(!pop&&$(nid)){$(nid).focus();$(nid).select();}});
 $('sb').addEventListener('focusout',function(){setTimeout(selbar,0);});
 $('sb').addEventListener('focusin',function(ev){if(ev.target.select){ev.target._was=ev.target.value;ev.target.select();}});
 /* ---- drawing ---- */
 function dkey(d){return [d.k+(d.k==='run'?d.ax:''),d.e||'',d.f||'',d.p||'',d.q||'',d.w||''].join('|');}
 function place(k){return (S.L&&S.L[k])||{};}
 function arrow(a,b){var d=Math.atan2(b[1]-a[1],b[0]-a[0]),l=9;return '<path d="M'+(a[0]+l*Math.cos(d-.4))+' '+(a[1]+l*Math.sin(d-.4))+'L'+a[0]+' '+a[1]+'L'+(a[0]+l*Math.cos(d+.4))+' '+(a[1]+l*Math.sin(d+.4))+'" fill="none" stroke="var(--text-3)"/>';}
 function pip(p,P){var c=false;for(var i=0,j=P.length-1;i<P.length;j=i++)if((P[i][1]>p[1])!==(P[j][1]>p[1])&&p[0]<(P[j][0]-P[i][0])*(p[1]-P[i][1])/(P[j][1]-P[i][1])+P[i][0])c=!c;return c;}
 /* out of level or plumb by less than its length can show: '', h or v */
 function nearAx(e){if(!e||e.t!=='line')return '';var a=pt(e.a),b=pt(e.b),x=Math.abs(b.x-a.x),y=Math.abs(b.y-a.y);if(Math.min(x,y)<1e-6||Math.hypot(x,y)-Math.max(x,y)>1/32)return '';return x>y?'h':'v';}
 function hasOffset(e){return S.D.some(function(d){return d.g&&(d.k==='pl')&&(d.p===e.a||d.p===e.b);});}
 var paths={},dots={},lineDots=null;
 /* dry: only where the labels stand */
 function paint(dry){
  var r=area(),W=r.width,H=r.height,g='',i,later=[],bubs=[],used={dx:[],dy:[]};labels=[];dimSegs=[];paths={};dots={};lineDots=null;buildDisp();G=graph();
  var step=[1,5,10,25,50].filter(function(v){return v*view.s>=26;})[0]||100,ox=view.x,oy=view.y,v;
  for(v=Math.ceil(-ox/view.s/step)*step;X(v)<W;v+=step)g+='<path d="M'+X(v).toFixed(1)+' 0V'+H+'" stroke="var(--line-soft)"/>';
  for(v=Math.ceil((oy-H)/view.s/step)*step;Y(v)>0;v+=step)g+='<path d="M0 '+Y(v).toFixed(1)+'H'+W+'" stroke="var(--line-soft)"/>';
  g+='<path d="M0 '+oy+'H'+W+'" stroke="var(--ax)" stroke-opacity=".35"/><path d="M'+ox+' 0V'+H+'" stroke="var(--ay)" stroke-opacity=".4"/>';
  var st=state(),R=rows(),L=G.loop,OL=L||SK.outer(S,G),out=null,cx=0,cy=0,lockP=SK.lockedPts(S);
  S.P.forEach(function(p){var q=sp(p.id);cx+=q[0]/S.P.length;cy+=q[1]/S.P.length;});
  if(L){var DC=SK.contour(DS);out=DC?scr(DC.pts):null;}else if(OL){out=[];OL.forEach(function(o){out=out.concat(scr(SK.segPts(DS,o,32)).slice(0,-1));});}
  if(out&&out.length)g+='<path d="'+pathD(out)+'Z" fill="var(--accent-soft)" fill-opacity="'+(L?.8:.35)+'" stroke="none"/>';
  /* sides, piece by piece */
  vis={};var live=function(s){return G.live.some(function(x){return x.e===s.e&&Math.abs(Math.min(x.t0,x.t1)-Math.min(s.t0,s.t1))<1e-9;});};
  function inMain(s){var m=(s.t0+s.t1)/2;return L.some(function(o){return o.e===s.e&&m>Math.min(o.t0,o.t1)&&m<Math.max(o.t0,o.t1);});}
  function lpart(e){return L?L.filter(function(o){return o.e===e;}):[];}
  S.E.forEach(function(e){
   var on=sel[e.id]||dimPick.indexOf(e.id)>=0,fr=!e.lock&&(st.free[e.a]||st.free[e.b]||st.free[e.id]||(e.via||[]).some(function(i){return st.free[i];})),col=on?'var(--accent)':e.lock?'var(--lock)':fr?'var(--warn)':'var(--text)',wd=on?4:2,go=hasOffset(e);
   if(e.c){paths[e.id]=pathD(scr(SK.sidePts(DS,e,e.a,40)));g+='<path d="'+paths[e.id]+'" fill="none" stroke="'+(on?'var(--accent)':e.lock?'var(--lock)':'var(--text-3)')+'" stroke-width="'+(on?2.6:1.3)+'" stroke-dasharray="9 5"/>';vis[e.a]=vis[e.b]=1;(e.via||[]).forEach(function(q){vis[q]=1;});return;}
   (e.via||[]).forEach(function(q){vis[q]=1;});
   SK.segs(S,e).forEach(function(s){
    if(s.off){if(!go||tool==='trim')g+='<path d="'+pathD(scr(SK.segPts(DS,s,32)))+'" fill="none" stroke="var(--text-3)" stroke-width="1.2" stroke-dasharray="4 4" stroke-opacity=".8"/>';return;}
    if(L&&live(s)&&inMain(s))return;vis[s.from]=vis[s.to]=1;var tail=G.tails.some(function(x){return x.e===e&&Math.abs(Math.min(x.t0,x.t1)-Math.min(s.t0,s.t1))<1e-9;});
    var sd=pathD(scr(SK.segPts(DS,s,40)));paths[e.id]=(paths[e.id]||'')+sd;g+='<path d="'+sd+'" fill="none" stroke="'+((tail||live(s))&&L&&!on?'var(--bad)':col)+'" stroke-width="'+wd+'" stroke-linecap="round"'+(tail&&L?' stroke-opacity=".6"':'')+'/>';});
   lpart(e).forEach(function(o){vis[o.from]=vis[o.to]=1;var P=scr(SK.segPts(DS,o,48));
    if(e.t==='line'){var ix=L.indexOf(o),pv=L[(ix-1+L.length)%L.length],nx=L[(ix+1)%L.length],ca=SK.corner(DS,pv,o),cb=SK.corner(DS,o,nx),a=P[0],b=P[P.length-1];
     if(ca){var q=ca.pts[ca.pts.length-1],w=sp(o.from),f=S.V[o.from];a=[X(q[0]),Y(q[1])];g+='<path d="'+pathD(scr(ca.pts))+'" fill="none" stroke="var(--text)" stroke-width="2"/><path d="M'+a.join(' ')+'L'+w.join(' ')+'L'+X(ca.pts[0][0])+' '+Y(ca.pts[0][1])+'" fill="none" stroke="var(--text-3)" stroke-dasharray="4 4"/>';
      var q0=ca.pts[0],mm=f.r?ca.pts[Math.floor(ca.pts.length/2)]:[(q0[0]+q[0])/2,(q0[1]+q[1])/2],vx=X(mm[0])-w[0],vy=Y(mm[1])-w[1],vl=Math.hypot(vx,vy)||1;if(f.r)free(X(mm[0])+vx/vl*36,Y(mm[1])+vy/vl*24,'R '+numU(f.r,1),false,'V|'+o.from,{corner:o.from},[[X(mm[0])+vx/vl*64,Y(mm[1])+vy/vl*52]],1);else legMarks(o,w,[[X(ca.pts[0][0]),Y(ca.pts[0][1])],a],ca,cx,cy);}
     if(cb)b=[X(cb.pts[0][0]),Y(cb.pts[0][1])];P=[a,b];}
    var ld=pathD(P);paths[e.id]=(paths[e.id]||'')+ld;g+='<path d="'+ld+'" fill="none" stroke="'+col+'" stroke-width="'+wd+'" stroke-linecap="round"/>';});
  });
  /* sizes of the sides */
  R.forEach(function(o,ix){
   var e=o.e,all=SK.segs(S,e).every(function(s){return s.off;});if(all)return;
   var P=scr(SK.sidePts(DS,e,o.from===e.b?e.b:e.a,40));if(o.from!==e.a&&o.from!==e.b)P=scr(SK.sidePts(DS,e,e.a,40));
   var a=P[0],b=P[P.length-1],mid=P[Math.floor(P.length/2)],mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2,dx=b[0]-a[0],dy=b[1]-a[1],ln=Math.hypot(dx,dy)||1,nx=-dy/ln,ny=dx/ln,go=hasOffset(e);
   var lp=lpart(e)[0],LP=lp?scr(SK.segPts(DS,lp,40)):P,bm=lp&&e.t==='line'?[(LP[0][0]+LP[1][0])/2,(LP[0][1]+LP[1][1])/2]:[mx,my],bl=lp&&e.t==='line'?Math.hypot(LP[1][0]-LP[0][0],LP[1][1]-LP[0][1]):ln;
   if((mx+nx*10-cx)*nx+(my+ny*10-cy)*ny<0){nx=-nx;ny=-ny;}
   var tb=e.t==='line'?bm:mid;if(out&&lp&&pip([tb[0]+nx*6,tb[1]+ny*6],out)){nx=-nx;ny=-ny;}
   if(!o.helper&&e.t!=='spl'&&!(go&&!L&&false)){
    var N=SK.nodes(S,e).filter(function(n){return vis[n.id]||n.t===0||n.t===1;}),inner=N.length>2&&e.t==='line'&&!go,bul=e.t==='arc'?Math.max(0,(mid[0]-mx)*nx+(mid[1]-my)*ny):0,off=40+bul;
    if(lp&&L&&L.length>3){var li=L.indexOf(lp);if([li,(li+1)%L.length].some(function(z){return SK.cornerAngle(S,L,z)>185;})&&!inner)off=20+bul;}
    /* room for the out mark between the side and its size */
    if(e.t==='line'&&!go){var oq=outVal(e);if(oq.ax==='v'&&Math.abs(oq.v)>=1/64&&(oq.drv||Math.abs(oq.v)<=.12*SK.measure(S,{k:'len',e:e.id}))&&ln>=56){var og=outGap(e,oq,nx,ny);if(!og.fits)off=Math.max(off,(og.text.length+(oq.drv?0:2))*8.6+26);}}
    if(inner){for(i=0;i<N.length-1;i++){var A=sp(N[i].id),B=sp(N[i+1].id),sg=SK.segs(S,e).filter(function(s){return s.t0>=N[i].t-1e-9&&s.t1<=N[i+1].t+1e-9;}),d1={k:'dist',p:N[i].id,q:N[i+1].id},d2={k:'dist',p:N[i+1].id,q:N[i].id},dd=dimOf(d1)||dimOf(d2),val=SK.measure(S,d1);
      if(!dd&&sg.every(function(s){return s.off;})&&S.D.some(function(q){return q.g&&Math.abs(Math.abs(q.v)-val)<1e-4;}))continue;
      along1(e,A,B,nx,ny,off,dd||d1,numT(dd||d1),!dd);}
     off+=36;}
    var lk0=lenKey(e),ld=dimOf(lk0),lv=fracU(SK.measure(S,lk0));
    var gv=go&&lp&&SK.measure(S,{k:'dist',p:lp.from,q:lp.to}),gd=go&&lp&&(dimOf({k:'dist',p:lp.from,q:lp.to})||dimOf({k:'dist',p:lp.to,q:lp.from}));
    if(go&&lp&&!gd&&S.D.some(function(q){return q.g&&Math.abs(Math.abs(q.v)-gv)<1e-4;})){}
    else if(go&&lp)along1(e,LP[0],LP[LP.length-1],nx,ny,off,{k:'dist',p:lp.from,q:lp.to},numT({k:'dist',p:lp.from,q:lp.to}),!dimOf({k:'dist',p:lp.from,q:lp.to}));
    else if(!(go&&!L)){/* along the line first, the straight ones further out */
     var along=false;['','v','h'].forEach(function(m){var d=m?{k:'run',e:e.id,ax:m}:{k:'len',e:e.id},main=SK.same(d,lk0),dv=dimOf(d);if(!main&&!dv&&!isRef(d))return;
      var lead=Math.abs(nx)>=Math.abs(ny)?'v':'h',o2=!m?off:m===lead?(along?off+38:off):78;if(!m)along=true;sideDim(a,b,nx,ny,o2,d,numT(d),!dv);});}
    if(e.t==='arc'){var rd=dimOf({k:'rise',e:e.id}),rr=dimOf({k:'rad',e:e.id});free((mid[0]+mx)/2,(mid[1]+my)/2+(Math.abs(mid[1]-my)<40?26:0),rr?'R '+numT(rr):rd?'rise '+numT(rd):wrapT('R '+numT({k:'rad',e:e.id}),kindOf({k:'rad',e:e.id})),rr||rd?'':kindOf({k:'rad',e:e.id}),dkey({k:'rise',e:e.id}),{d:{k:rr?'rad':'rise',e:e.id}});}
    else if(!go){if(slanted(e))incMark(o,nx,ny);else outMark(o,nx,ny);}}
   if(bl>70&&(!o.helper||sel[e.id])){var bx=bm[0]-nx*17,by=bm[1]-ny*17;if(e.t!=='line'){bx=mid[0]-nx*17;by=mid[1]-ny*17;}
    bubs.push([bx,by,nx,ny,bm,ln]);bubs[bubs.length-1].svg=function(bx,by){return '<circle cx="'+bx+'" cy="'+by+'" r="9.5" fill="'+(sel[e.id]?'var(--accent)':'var(--surface)')+'" stroke="var(--line-strong)"/><text x="'+bx+'" y="'+(by+3.7)+'" font-size="10.5" font-weight="700" text-anchor="middle" fill="'+(sel[e.id]?'var(--on)':'var(--text-2)')+'">'+(ix+1)+'</text>';};}
   if(e.lock){var kx=bm[0]+(e.t==='line'?0:mid[0]-mx),ky=bm[1]+(e.t==='line'?0:mid[1]-my);g+='<g transform="translate('+(kx-8)+' '+(ky-8)+')"><circle cx="8" cy="8" r="10" fill="var(--surface)"/><g transform="scale(.67)" fill="none" stroke="var(--lock)" stroke-width="2.4">'+I.lock+'</g></g>';}
  });
  /* corners: square mark for a plain 90°, value for the rest */
  var CN=[];if(L)L.forEach(function(o,k){if(!S.V[o.from]){var c=cornerL(L,k);if(c)CN.push([c,o,L[(k-1+L.length)%L.length]]);}});
  else S.P.forEach(function(p){var es=SK.at(S,p.id).filter(function(x){return !x.c;});if(es.length===2&&!S.D.some(function(d){return d.k==='on'&&d.p===p.id;})){var c=cornerOpen(es[0],p.id);if(c)CN.push([c,{to:SK.other(es[0],p.id)},{from:SK.other(es[1],p.id)}]);}});
  CN.forEach(function(z){var c=z[0],w=sp(c.w),p1=sp(z[1].to),p2=sp(z[2].from),l1=Math.hypot(p1[0]-w[0],p1[1]-w[1]),l2=Math.hypot(p2[0]-w[0],p2[1]-w[1]);if(!angOn(c))return;if(l1<14||l2<14)return;
   var u=[(p1[0]-w[0])/l1,(p1[1]-w[1])/l1],k=[(p2[0]-w[0])/l2,(p2[1]-w[1])/l2],sq=Math.abs(c.v-90)<.005||Math.abs(c.v-270)<.005;
   if(sq&&!c.drv){var m=13;g+='<path d="M'+(w[0]+u[0]*m)+' '+(w[1]+u[1]*m)+'L'+(w[0]+(u[0]+k[0])*m)+' '+(w[1]+(u[1]+k[1])*m)+'L'+(w[0]+k[0]*m)+' '+(w[1]+k[1]*m)+'" fill="none" stroke="var(--accent)" stroke-width="1.3"/>';return;}
   if(Math.abs(c.v-180)<.005&&!c.drv)return;
   var rr=Math.min(28,l1*.6,l2*.6),cr=u[0]*k[1]-u[1]*k[0],big=c.v>180?1:0,sw=(cr>0)!==(!!big)?1:0;if(Math.abs(c.v-180)<3)sw=0;
   g+='<path d="M'+(w[0]+u[0]*rr)+' '+(w[1]+u[1]*rr)+'A'+rr+' '+rr+' 0 '+big+' '+sw+' '+(w[0]+k[0]*rr)+' '+(w[1]+k[1]*rr)+'" fill="none" stroke="var(--accent)" stroke-width="1.4"/>';
   var bi=[u[0]+k[0],u[1]+k[1]],bn=Math.hypot(bi[0],bi[1]);if(bn<.12){bi=[-u[1],u[0]];bn=1;if(out&&!pip([w[0]+bi[0]*8,w[1]+bi[1]*8],out))bi=[-bi[0],-bi[1]];}else if(big)bi=[-bi[0],-bi[1]];
   var ka=c.drv?'':kindOf(c.key),at=function(m,q){var c0=Math.cos(q||0),s0=Math.sin(q||0),x=bi[0]/bn,y=bi[1]/bn;return [w[0]+(x*c0-y*s0)*62*m,w[1]+(x*s0+y*c0)*50*m+5];};free(at(1)[0],at(1)[1],wrapT(c.v.toFixed(2)+'°',ka),ka,dkey({k:'ang',e:c.e.id,f:c.f.id,w:c.w}),{c:c,ang:1,wp:w,must:1},[at(1.35),at(1.7),at(.75),at(2.1),at(1,.7),at(1,-.7),at(1.4,.7),at(1.4,-.7),at(1,1.2),at(1,-1.2),at(2.6)],2);});
  /* sizes between points, offsets */
  var PD=S.D.concat(S.R||[]).filter(function(d){return ['dist','dx','dy','pl','ov'].indexOf(d.k)>=0&&!d.hid;});PD.sort(function(p,q){return Math.abs(SK.measure(S,p))-Math.abs(SK.measure(S,q));});
  PD.forEach(function(d){var a,b,rf=d.v==null,dv=numT(d);
   if(d.k==='ov'){var of2=side(d.f),oe=side(d.e),og=SK.geo(DS,of2);if(og.t!=='arc')return;var oa=sp(oe.a),ob=sp(oe.b),ol=Math.hypot(ob[0]-oa[0],ob[1]-oa[1])||1,ou=[(ob[0]-oa[0])/ol,(ob[1]-oa[1])/ol],on=[-ou[1],ou[0]],om=og.at(.5),oc=[X(og.cx),Y(og.cy)],sg0=((X(om[0])-oc[0])*on[0]+(Y(om[1])-oc[1])*on[1])<0?-1:1,ot=[oc[0]+on[0]*sg0*og.R*view.s,oc[1]+on[1]*sg0*og.R*view.s],ok=(ot[0]-oa[0])*on[0]+(ot[1]-oa[1])*on[1],of=[ot[0]-on[0]*ok,ot[1]-on[1]*ok],mx1=-1e9;S.P.forEach(function(p){var q=sp(p.id);mx1=Math.max(mx1,(q[0]-ot[0])*ou[0]+(q[1]-ot[1])*ou[1]);});dimLine(ot,of,ou[0],ou[1],mx1+78,d,dv,rf,0,[ot,[of[0]+ou[0]*(mx1-8),of[1]+ou[1]*(mx1-8)]]);return;}
   if(d.k==='pl'){var e=side(d.e),P0=[disp[d.p][0],disp[d.p][1]];
    if(d.g){var f=S.E.filter(function(x){return x.a===d.p||x.b===d.p;})[0];if(f){var sg=SK.segs(S,f).filter(function(s){return !s.off;})[0];if(sg)P0=SK.geo(DS,f).at(sg.t0+(sg.t1-sg.t0)*.38);}}
    var gE=SK.geo(DS,e),tt=SK.project(DS,e,P0[0],P0[1]).t,ft=gE.at(tt);a=[X(P0[0]),Y(P0[1])];b=[X(ft[0]),Y(ft[1])];
    var ol=place(dkey(d)),dx=b[0]-a[0],dy=b[1]-a[1],ln=Math.hypot(dx,dy)||1;dimLine(a,b,-dy/ln,dx/ln,0,d,dv,rf,1);return;}
   if(d.k==='dist'&&R.some(function(o){return !o.helper&&o.e.t==='line'&&(function(N){return N.some(function(n,i){return i&&((N[i-1].id===d.p&&n.id===d.q)||(N[i-1].id===d.q&&n.id===d.p));});})(SK.nodes(S,o.e).filter(function(n){return vis[n.id]||n.t===0||n.t===1;}))&&SK.nodes(S,o.e).length>2;}))return;
   a=sp(d.p);b=sp(d.q);
   var lev=function(k,p,q,base){var lo=Math.min(p,q)+4,hi=Math.max(p,q)-4,n=0;while(used[k].some(function(u){return u[2]===n&&u[0]<hi&&u[1]>lo&&Math.abs(u[3]-base)<200;}))n++;used[k].push([lo,hi,n,base]);return n*32;};
   if(d.k==='dx'){var y=Math.max(a[1],b[1]);if(OL)S.P.forEach(function(p){y=Math.max(y,vis[p.id]?sp(p.id)[1]:y);});dimLine([a[0],y],[b[0],y],0,1,78+(place(dkey(d)).d?0:lev('dx',a[0],b[0],y)),d,dv,rf,0,[a,b]);}
   else if(d.k==='dy'){var x=Math.max(a[0],b[0]);if(OL)S.P.forEach(function(p){x=Math.max(x,vis[p.id]?sp(p.id)[0]:x);});dimLine([x,a[1]],[x,b[1]],1,0,78+(place(dkey(d)).d?0:lev('dy',a[1],b[1],x)),d,dv,rf,0,[a,b]);}
   else{var dx2=b[0]-a[0],dy2=b[1]-a[1],l2=Math.hypot(dx2,dy2)||1,nx=-dy2/l2,ny=dx2/l2;if((a[0]+b[0])/2*nx+(a[1]+b[1])/2*ny<cx*nx+cy*ny){nx=-nx;ny=-ny;}var dia=out&&pip([(a[0]+b[0])/2,(a[1]+b[1])/2],out)&&!S.E.some(function(e){return SK.nodes(S,e).filter(function(n){return n.id===d.p||n.id===d.q;}).length===2;});dimLine(a,b,nx,ny,dia?0:78,d,dv,rf,dia);}});
  flush();
  /* размеры отверстий (shape/sketch-holes): как размеры сторон, число тянется мышью; справочные — серым в скобках (18.12.2026) */
  (S.H||[]).forEach(function(h){
   var put=function(d,k,ref){var E=shapeHoleDimEnds(S,d,h);if(!E)return;var a=[X(E.a.x),Y(E.a.y)],b=[X(E.b.x),Y(E.b.y)],dx=b[0]-a[0],dy=b[1]-a[1],ln=Math.hypot(dx,dy);if(ln<1)return;
    dimLine(a,b,-dy/ln,dx/ln,0,{k:'hd',e:h.id,f:d.t+':'+(d.r||'c'),w:d.w+(d.a||''),hole:{h:h.id,k:k,ref:ref}},numU(ref||k<0?Math.abs(shapeHoleMeasure(S,d,h)):d.v,1),ref?'ref':'',1,[a].concat(E.s.map(function(z){return [X(z.x),Y(z.y)];})));};
   shapeHoleDims(h).forEach(function(d,k){if(!shapeHoleBad(S,d))put(d,k,false);});shapeHoleRefs(h).forEach(function(d,k){put(d,k,true);});
   if(dimHole&&dimHole.h===h.id&&dimHole.d)put(dimHole.d,-1,false);});
  /* подпись «H1 · Ø 1» — в общей раскладке: где нет чисел, линий размеров и других отверстий (G4, 18.12.2026) */
  (S.H||[]).forEach(function(h){var x=X(h.x),y=Y(h.y),r=Math.max(3,h.d/2*view.s),t='H'+shapeSketchHoleNo(hc(),h.id)+' · Ø '+fracU(h.d),w=t.length*6.3+8,hh=16,
    P=[0,16,32].reduce(function(A,f){return A.concat([[r+6+f+w/2,-r-8-f],[-r-6-f-w/2,-r-8-f],[r+6+f+w/2,r+10+f],[-r-6-f-w/2,r+10+f],[0,-r-16-f],[0,r+18+f],[r+8+f+w/2,0],[-r-8-f-w/2,0]]);},[]).map(function(o){return [x+o[0],y+o[1]];}),
    fit=function(p,dim){return !clash(p[0],p[1],w,hh)&&!overHole(p[0],p[1],w,hh)&&!(dim&&overDim(p[0],p[1],w,hh));},
    at=P.filter(function(p){return fit(p,1);})[0]||P.filter(function(p){return fit(p,0);})[0]||P[0];
   labels.push({x:at[0],y:at[1],w:w,h:hh,nohit:1,svg:'<rect x="'+(at[0]-w/2).toFixed(1)+'" y="'+(at[1]-8).toFixed(1)+'" width="'+w.toFixed(1)+'" height="16" rx="3" fill="var(--surface)" fill-opacity=".85"/><text x="'+at[0].toFixed(1)+'" y="'+(at[1]+4).toFixed(1)+'" text-anchor="middle" font-size="11" fill="var(--text-3)">'+esc(t)+'</text>'});});
  /* angle between two sides that do not meet */
  S.D.concat(S.R||[]).forEach(function(d){if(d.k!=='ang'||d.w||d.hid)return;var G=angGeo(d),key=dkey(d),m=place(key),I,r,th,o;if(!G)return;I=G.I;r=Math.max(16,G.r0+(m.o||0)*view.s);th=G.bis+(m.t||0)*view.s/G.r0;
   var at=function(q,k){return [I[0]+Math.cos(q)*k,I[1]+Math.sin(q)*k];},h=G.half,lo=Math.min(-h,th-G.bis),hi=Math.max(h,th-G.bis),A=at(G.bis+lo,r),B=at(G.bis+hi,r),A0=at(G.bis-h,r),B0=at(G.bis+h,r),rf=d.v==null?kindOf(d):'';
   G.s.forEach(function(s){var P=at(s[0],r),c=[0,1].map(function(i){return Math.hypot(s[1+i][0]-P[0],s[1+i][1]-P[1]);}),ln=Math.hypot(s[1][0]-s[2][0],s[1][1]-s[2][1]),n=c[0]<c[1]?0:1;if(Math.max(c[0],c[1])<=ln+1)return;var q=s[1+n],w=c[n]||1;g+='<path d="M'+(q[0]+(P[0]-q[0])/w*5)+' '+(q[1]+(P[1]-q[1])/w*5)+'L'+(P[0]+(P[0]-q[0])/w*6)+' '+(P[1]+(P[1]-q[1])/w*6)+'" stroke="var(--text-3)" stroke-opacity=".7" fill="none"/>';});
   g+='<path d="M'+A.join(' ')+'A'+r+' '+r+' 0 '+(hi-lo>Math.PI?1:0)+' 1 '+B.join(' ')+'" fill="none" stroke="var(--text-3)" stroke-opacity=".75"/>';
   o=Math.min(h,9/r);g+=arrow(A0,at(G.bis-h+o,r))+arrow(B0,at(G.bis+h-o,r));
   var T=at(th,r+16);lab(T[0],T[1]+4,wrapT(numT(d),rf),0,rf,{d:d,key:key,n:[Math.cos(th),Math.sin(th)],u:[-Math.sin(th),Math.cos(th)]});});
  /* parallel lines */
  var GP=[],PAR=S.D.filter(function(d){return d.k==='par'&&side(d.e)&&side(d.f);});PAR.forEach(function(d){var a=GP.filter(function(q){return q.indexOf(d.e)>=0||q.indexOf(d.f)>=0;});var n=[d.e,d.f];a.forEach(function(q){n=n.concat(q);GP.splice(GP.indexOf(q),1);});GP.push(n.filter(function(x,i){return n.indexOf(x)===i;}));});
  GP.forEach(function(q,gi){q.forEach(function(id){var e=side(id),s=SK.segs(S,e).filter(function(z){return !z.off;})[0];if(!s)return;var a=sp(s.from),b=sp(s.to),dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);if(l<30)return;var nx=-dy/l,ny=dx/l;if(out&&!pip([(a[0]+b[0])/2+nx*14,(a[1]+b[1])/2+ny*14],out)){nx=-nx;ny=-ny;}
   var T=[.3,.7,.22,.78,.4,.6],x,y;for(var j=0;j<T.length;j++){x=a[0]+dx*T[j]+nx*15;y=a[1]+dy*T[j]+ny*15;if(!labels.some(function(o){return Math.abs(o.x-x)<o.w/2+13&&Math.abs(o.y-y)<o.h/2+11;}))break;}
   labels.push({x:x,y:y,w:24,h:20,par:d0(id),key:'par|'+id,svg:parMark(x,y,sel[id]?'var(--accent)':'var(--ok)',GP.length>1?gi+1:'')});});});
  function d0(id){return PAR.filter(function(d){return d.e===id||d.f===id;})[0];}
  /* points */
  S.P.forEach(function(p){if(!vis[p.id])return;var q=sp(p.id),on=dimPick.indexOf(p.id)>=0||sel[p.id],end=G.ends.indexOf(p.id)>=0&&SK.at(S,p.id).some(function(e){return !e.c;}),via=S.E.some(function(e){return e.via&&e.via.indexOf(p.id)>=0;}),col=lockP[p.id]?'var(--lock)':end?'var(--bad)':st.free[p.id]?'var(--warn)':'var(--text)',rr=on?6.5:via?4:4.5;
   if(end&&!draw)g+='<circle cx="'+q[0]+'" cy="'+q[1]+'" r="9" fill="none" stroke="var(--bad)" stroke-opacity=".35" stroke-width="3"/>';
   dots[p.id]='<circle cx="'+q[0]+'" cy="'+q[1]+'" r="'+rr+'" fill="'+(on?'var(--accent)':'var(--surface)')+'" stroke="'+col+'" stroke-width="2"/>';g+=dots[p.id];});
  g+=bubs.map(function(b){var T=[0,.28,-.28,.4,-.4];for(var j=0;j<T.length;j++){var x=b[0]-b[3]*b[5]*T[j],y=b[1]+b[2]*b[5]*T[j];if(!labels.some(function(l){return Math.abs(l.x-x)<l.w/2+7&&Math.abs(l.y-y)<l.h/2+7;})&&!bubs.some(function(o){return o!==b&&o.at&&Math.hypot(o.at[0]-x,o.at[1]-y)<21;})){b.at=[x,y];return b.svg(x,y);}}return '';}).join('');
  /* точка на середине стороны — значок △ у неё, снаружи стекла (как во Fusion) */
  S.D.forEach(function(d){if(d.k!=='mid'||!pt(d.p)||!vis[d.p])return;var e=side(d.e);if(!e||!pt(e.a)||!pt(e.b))return;var q=sp(d.p),A=sp(e.a),B=sp(e.b),l=Math.hypot(B[0]-A[0],B[1]-A[1])||1,nx=-(B[1]-A[1])/l,ny=(B[0]-A[0])/l,cx=q[0]+nx*14,cy=q[1]+ny*14;if(out&&pip([cx,cy],out)){cx=q[0]-nx*14;cy=q[1]-ny*14;}
   g+='<path d="M'+cx.toFixed(1)+' '+(cy-5).toFixed(1)+'L'+(cx+5).toFixed(1)+' '+(cy+4).toFixed(1)+'L'+(cx-5).toFixed(1)+' '+(cy+4).toFixed(1)+'Z" fill="none" stroke="var(--text-3)" stroke-width="1.3"/>';});
  g+=holesSvg();
  g+=labels.map(function(l){return l.svg;}).join('');
  if(dry)return;
  shapeSketchPatch($('svg'),g);paintOv();
  /* 6 и 9 на повороте — прямо, как на чертеже цеха (shapeUpright, владелец 07.12.2026) */
  function lab(x,y,t,rot,ref,o){if(rot&&shapeUpright(t,rot,0,0))rot=0;var w=t.length*8.6+12,rr=Math.abs(rot)>45,plain=o.ang||o.o;labels.push(Object.assign({x:x,y:y,w:rr?24:w,h:rr?w:24,svg:'<g transform="translate('+x.toFixed(1)+' '+y.toFixed(1)+') rotate('+(rot||0).toFixed(2)+')"><rect x="'+(-w/2+3)+'" y="-10" width="'+(w-6)+'" height="20" rx="4" fill="'+(out&&plain?'none':'var(--surface)')+'" fill-opacity=".85"/><text text-anchor="middle" y="6" font-size="'+(o.ang?14:ref?15:17)+'" font-weight="'+(ref?500:700)+'" fill="'+(ref==='opn'?'var(--warn)':o.ang?'var(--accent)':ref?'var(--text-3)':'var(--text)')+'">'+esc(t)+'</text></g>'},o));}
  /* size of a side: along it, or straight */
  /* a small slope: the tape goes straight from point to point, so does the size */
  function along1(e,a,b,nx,ny,off,d,t,ref){var q=nearAx(e),ft=[a,b],s;if(!q)return dimLine(a,b,nx,ny,off,d,t,ref);ft.len=1;if(q==='v'){s=nx>=0?1:-1;var x=s>0?Math.max(a[0],b[0]):Math.min(a[0],b[0]);return dimLine([x,a[1]],[x,b[1]],s,0,off,d,t,ref,0,ft);}s=ny>=0?1:-1;var y=s>0?Math.max(a[1],b[1]):Math.min(a[1],b[1]);dimLine([a[0],y],[b[0],y],0,s,off,d,t,ref,0,ft);}
  function sideDim(a,b,nx,ny,off,d,t,ref){if(d.k==='len')return along1(side(d.e),a,b,nx,ny,off,d,t,ref);
   if(d.ax==='v'){var sx=nx>=0?1:-1,x0=sx>0?Math.max(a[0],b[0]):Math.min(a[0],b[0]);return dimLine([x0,a[1]],[x0,b[1]],sx,0,off,d,t,ref,0,[a,b]);}
   var sy=ny>=0?1:-1,y0=sy>0?Math.max(a[1],b[1]):Math.min(a[1],b[1]);dimLine([a[0],y0],[b[0],y0],0,sy,off,d,t,ref,0,[a,b]);}
  /* out of level / plumb, as on the shop drawing: the dashed true line is always outside the glass, the number
     stands at the end of the slope, in the gap or behind the dashed line; no arrow once the gap is visible */
  function outMark(o,nx,ny){
   var e=o.e,q=outVal(e);if(Math.abs(q.v)<1/64)return;if(!q.drv&&Math.abs(q.v)>.12*SK.measure(S,{k:'len',e:e.id}))return;
   var a=sp(e.a),b=sp(e.b),h=q.ax==='h',c=h?1:0,ln=Math.hypot(b[0]-a[0],b[1]-a[1]);if(ln<(q.drv?14:56))return;
   var G=outGap(e,q,nx,ny),z=G.far,n=G.near,ko=q.drv?'':kindOf({k:'out',e:e.id,ax:q.ax}),t=wrapT(G.text,ko),w=t.length*8.6+6,sd=G.side,al=(n[1-c]>z[1-c]?1:-1),put=function(u,v){return h?[u,v]:[v,u];};
   g+='<path d="M'+n.join(' ')+'L'+put(z[1-c],G.ref).join(' ')+'" stroke="var(--text-3)" stroke-dasharray="5 5"/>';
   var half=h?w/2:10,room=h?12:w/2+2,behind=G.ref+sd*room,first=z[1-c]+al*(half+6),U=[first,first+al*24,first+al*52,first+al*90,first-al*(half*2+12)],spots=[];
   if(G.fits)spots.push(put(first,(z[c]+G.ref)/2+(h?0:sd*2)));
   U.forEach(function(u){spots.push(put(u,behind));});
   free(spots[0][0],spots[0][1],t,ko,dkey({k:'out',e:e.id}),{d:{k:'out',e:e.id,ax:q.ax},o:o},spots.slice(1),0);
  }
  /* slope of a side, in degrees from level */
  function incMark(o,nx,ny){var e=o.e,d={k:'inc',e:e.id},x=dimOf(d);if(!x&&!isRef(d))return;var a=sp(e.a),b=sp(e.b),ln=Math.hypot(b[0]-a[0],b[1]-a[1]);if(ln<56)return;var sx=b[0]>=a[0]?1:-1,r=44,ux=(b[0]-a[0])/ln,uy=(b[1]-a[1])/ln,k=kindOf(d);
   g+='<path d="M'+a.join(' ')+'H'+(a[0]+sx*Math.min(90,ln*.6))+'" stroke="var(--text-3)" stroke-dasharray="5 5"/><path d="M'+(a[0]+sx*r)+' '+a[1]+'A'+r+' '+r+' 0 0 '+((uy<0)===(sx>0)?0:1)+' '+(a[0]+ux*r)+' '+(a[1]+uy*r)+'" fill="none" stroke="var(--text-2)" stroke-width="1.4"/>';
   var mx=sx+ux,my=uy,ml=Math.hypot(mx,my)||1;free(a[0]+mx/ml*86,a[1]+my/ml*86+5,wrapT(incOf(e).toFixed(2)+'°',k),k,dkey(d),{d:d},[[a[0]+mx/ml*116,a[1]+my/ml*116],[a[0]+mx/ml*66,a[1]+my/ml*66]],1);}
  /* both cuts of a chamfer, each along its side */
  function legMarks(o,w,P,ca,cx,cy){var pv=L[(L.indexOf(o)-1+L.length)%L.length];[[pv.e,P[0],ca.ta],[o.e,P[1],ca.tb]].forEach(function(z){var q=z[1],dx=q[0]-w[0],dy=q[1]-w[1],l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l,mx=(q[0]+w[0])/2,my=(q[1]+w[1])/2;if(pip([mx+nx*5,my+ny*5],out)||(mx-cx)*nx+(my-cy)*ny<0){nx=-nx;ny=-ny;}var h=Math.abs(dx)>=Math.abs(dy),t=numU(z[2],1),tw=t.length*8.6+12,d0=h?14:tw/2+4,M=function(d,k){return [mx+nx*d+dx/l*k,my+ny*d+dy/l*k];};
    free(M(d0,0)[0],M(d0,0)[1],t,false,'V|'+o.from+z[0].id,{corner:o.from,o:1},[M(d0+14,0),M(d0,-22),M(d0+26,0),M(d0+14,22),M(-d0-6,0)],1);});}
  /* the whole label stands on the glass */
  function roomy(x,y,w){return [[-1,-1],[1,-1],[1,1],[-1,1]].every(function(k){return pip([x+k[0]*(w/2-4),y+k[1]*8],out);});}
  function overHole(x,y,w,h){return (S.H||[]).some(function(o){var r=Math.max(3,o.d/2*view.s)+3;return Math.abs(X(o.x)-x)<w/2+r&&Math.abs(Y(o.y)-y)<h/2+r;});}
  function clash(x,y,w,h,list){return labels.some(function(l){return Math.abs(l.x-x)<(l.w+w)/2-3&&Math.abs(l.y-y)<(l.h+h)/2-3;});}
  function overDim(x,y,w,h){var r={x:x-w/2,y:y-h/2,w:w,h:h};return dimSegs.some(function(s){return shapeSlopeSegHit(s[0],s[1],r);});}
  function overOut(x,y,w,h){var r={x:x-w/2,y:y-h/2,w:w,h:h};return out.some(function(p,i){return shapeSlopeSegHit(p,out[(i+1)%out.length],r);});}
  /* labels without a fixed place wait for the sizes, then take free room */
  function flush(){var q=later;later=[];q.sort(function(a,b){return a.pri-b.pri;});q.forEach(function(f){f();});}
  /* label with its own place */
  function free(x,y,t,ref,key,o,alt,pri){var f=function(){freeNow(x,y,t,ref,key,o,alt);};f.pri=pri==null?1:pri;later.push(f);}
  function freeNow(x,y,t,ref,key,o,alt){var w0=t.length*8.6+6;var bad=function(p){return clash(p[0],p[1],w0,20)||(o.ang||o.o)&&overDim(p[0],p[1],w0,20);};if(!place(key).x&&!place(key).y&&alt&&bad([x,y])){var z=alt.filter(function(p){return !bad(p)&&(!o.ang||!out||roomy(p[0],p[1],w0));})[0]||clash(x,y,w0,20)&&alt.filter(function(p){return !clash(p[0],p[1],w0,20)&&(!o.ang||!out||roomy(p[0],p[1],w0));})[0];if(z){x=z[0];y=z[1];}else if(o.ang&&ref&&!o.must)return;}if(o.ang&&ref&&!o.must&&!place(key).x&&!place(key).y&&out&&(!roomy(x,y,w0)||L&&L.some(function(q){var z=sp(q.from);return Math.hypot(z[0]-o.wp[0],z[1]-o.wp[1])>2&&Math.hypot(z[0]-x,z[1]-y)<1.15*Math.hypot(o.wp[0]-x,o.wp[1]-y);})))return;var m=place(key),px=(m.x||0)*view.s,py=(m.y||0)*view.s;if(Math.hypot(px,py)>46)g+='<path d="M'+x+' '+y+'L'+(x+px)+' '+(y+py)+'" stroke="var(--text-3)" stroke-opacity=".6"/>';lab(x+px,y+py,t,0,ref,Object.assign({key:key},o));}
  /* dimension line; it can be pulled away (o) and along (t) */
  function dimLine(a,b,nx,ny,off,d,t,ref,inside,feet){
   var dx=b[0]-a[0],dy=b[1]-a[1],ln=Math.hypot(dx,dy);if(ln<14)return;var key=dkey(d),m=place(key);if(!inside&&(!feet||feet.len)&&off&&m.o==null){var tw=t.length*8.6+12,vv=Math.abs(dy/ln)>.7,c0=[(a[0]+b[0])/2,(a[1]+b[1])/2],okO=(off<=22?[off,-26,-60,off]:[off,off+34,off+68]).filter(function(o){var s=o<0?-1:1;return !clash(c0[0]+nx*(o+14*s),c0[1]+ny*(o+14*s),vv?22:tw,vv?tw:22);});if(okO.length)off=okO[0];}var ux=dx/ln,uy=dy/ln,of=off+(m.o||0)*view.s,rv=Math.abs(uy)>.7,A=[a[0]+nx*of,a[1]+ny*of],B=[b[0]+nx*of,b[1]+ny*of],sg=of<0?-1:1,fa=feet?feet[0]:a,fb=feet?feet[1]:b,tx=(m.t||0)*view.s,half=ln/2,lw=t.length*8.6+14;
   /* a number wider than its line steps aside from the outline */
   if(m.t==null&&!inside&&out&&ln<lw&&(rv||Math.abs(uy)<.05)){
    var c1=[(A[0]+B[0])/2+nx*14*sg,(A[1]+B[1])/2+ny*14*sg],okT=[0,half+lw/2+4,-half-lw/2-4].filter(function(v){var x=c1[0]+ux*v,y=c1[1]+uy*v,w=rv?18:lw-8,h=rv?lw-8:18;return !overOut(x,y,w,h)&&!clash(x,y,w,h);});
    if(okT.length)tx=okT[0];
   }
   /* число размера отверстия ищет свободное место: вдоль своей линии и по обе её стороны (G4, 18.12.2026) */
   var ls=sg;if(d.k==='hd'&&m.t==null){var rv2=Math.abs(uy)>.7,w2=rv2?22:lw-8,h2=rv2?lw-8:22,C=[];[0,.3,-.3,.42,-.42].forEach(function(v){C.push([v*ln,1],[v*ln,-1]);});[1,-1].forEach(function(s){C.push([half+lw/2+4,s],[-half-lw/2-4,s]);});[0,.3,-.3].forEach(function(v){C.push([v*ln,2.6],[v*ln,-2.6]);});
    var sp2=function(c){return [(A[0]+B[0])/2+nx*14*c[1]+ux*c[0],(A[1]+B[1])/2+ny*14*c[1]+uy*c[0],w2,h2];},pk=C.filter(function(c){var q=sp2(c);return !clash.apply(null,q)&&!overHole.apply(null,q);});pk=pk.filter(function(c){return !out||!overOut.apply(null,sp2(c));})[0]||pk[0];if(pk){tx=pk[0];ls=pk[1];}}
   /* выносные размера отверстия: от центра и от ближнего к линии места стороны (или от точки) */
   if(d.k==='hd')[[fa,A],[shapeHoleFoot(feet.slice(1),B),B]].forEach(function(z){var x=z[1][0]-z[0][0],y=z[1][1]-z[0][1],l=Math.hypot(x,y);if(l>3&&!shapeHoleOnEdge((out||[]).map(function(p,i){return [p,out[(i+1)%out.length]];}),z[0],z[1]))g+='<path d="M'+z[0].join(' ')+'L'+(z[1][0]+x/l*6)+' '+(z[1][1]+y/l*6)+'" stroke="var(--text-3)" stroke-opacity=".7" fill="none"/>';});
   else if(Math.abs(of)>3||feet)g+='<path d="M'+(fa[0]+nx*5*sg)+' '+(fa[1]+ny*5*sg)+'L'+(A[0]+nx*6*sg)+' '+(A[1]+ny*6*sg)+'M'+(fb[0]+nx*7*sg)+' '+(fb[1]+ny*7*sg)+'L'+(B[0]+nx*6*sg)+' '+(B[1]+ny*6*sg)+'" stroke="var(--text-3)" stroke-opacity=".7" fill="none"/>';
   g+='<path d="M'+A.join(' ')+'L'+B.join(' ')+'" stroke="var(--text-3)" stroke-opacity=".75"/>'+arrow(A,B)+arrow(B,A);dimSegs.push([A,B]);
   if(Math.abs(tx)>half){var ex=tx>0?B:A,tt=tx-(tx>0?half:-half);g+='<path d="M'+ex.join(' ')+'L'+(ex[0]+ux*tt)+' '+(ex[1]+uy*tt)+'" stroke="var(--text-3)" stroke-opacity=".75"/>';}
   var rot=Math.atan2(dy,dx)*180/Math.PI;if(rot>75)rot-=180;if(rot<-105)rot+=180;
   if(ref===true)ref=kindOf(d);lab((A[0]+B[0])/2+nx*14*ls+ux*tx,(A[1]+B[1])/2+ny*14*ls+uy*tx,wrapT(t,ref),rot,ref,{d:d,key:key,n:[nx,ny],u:[ux,uy]});}
 }
 /* what goes with the mouse has its own layer: the drawing under it stands still */
 function paintOv(){
  var g='',hs=hover&&side(hover.e),i;
  /* середина стороны под мышью — △, точка встанет ровно туда (как во Fusion, 18.12.2026; подписи нет — «подсказок в 2D не надо») */
  if(mouse&&!drag&&(/^(line|arc|rect|hole)$/.test(tool)||(tool==='dim'&&dimHole&&!dimHole.d))){var mk=midAt(mouse,draw&&draw.onE?[draw.onE.e]:null);if(mk)g+='<path d="M'+mk.sx.toFixed(1)+' '+(mk.sy-20).toFixed(1)+'L'+(mk.sx+8).toFixed(1)+' '+(mk.sy-7).toFixed(1)+'L'+(mk.sx-8).toFixed(1)+' '+(mk.sy-7).toFixed(1)+'Z" fill="var(--surface)" stroke="var(--accent)" stroke-width="2.2"/><circle cx="'+mk.sx.toFixed(1)+'" cy="'+mk.sy.toFixed(1)+'" r="4" fill="var(--accent)"/>';}
  /* Radius / Chamfer: угол под мышью — скругление или срез видны до щелчка, с прошлым числом (как Fillet во Fusion) */
  var cpv=(tool==='rad'||tool==='cham')&&!pop&&!drag&&hover&&hover.p?cornerPreview(hover.p):'';g+=cpv;
  if(hs&&!drag&&tool!=='trim'&&tool!=='ext'&&paths[hover.e])g+='<path d="'+paths[hover.e]+'" fill="none" stroke="var(--accent)" stroke-width="'+(sel[hover.e]?4:hs.c?2.6:3.2)+'" stroke-linecap="round"/>'+(dots[hs.a]||'')+(dots[hs.b]||'');
  /* отверстие под мышью — цветом выбора, как сторона (18.12.2026) */
  var hv=hoverHole&&!drag&&shapeHoleById(S,hoverHole);if(hv)g+='<circle cx="'+X(hv.x).toFixed(1)+'" cy="'+Y(hv.y).toFixed(1)+'" r="'+Math.max(3,hv.d/2*view.s).toFixed(1)+'" fill="none" stroke="var(--accent)" stroke-width="3"/>';
  if(hover&&hover.p&&pt(hover.p)&&!cpv){i=sp(hover.p);g+='<circle cx="'+i[0]+'" cy="'+i[1]+'" r="6.5" fill="var(--accent)" stroke="var(--text)" stroke-width="2"/>';}
  /* magnet, trim piece, rubber, box */
  var mg=drag&&drag.target;var nx=draw&&draw.at&&draw.next;if(!mg&&draw)mg=nx?nx.pid?{p:nx.pid}:nx.onE?{e:nx.onE}:null:draw.mag;if(!mg&&!draw&&tool==='line'&&hover&&hover.e)mg={e:hover.e};
  if(mg){if(mg.p){var mq=sp(mg.p);g+='<circle cx="'+mq[0]+'" cy="'+mq[1]+'" r="11" fill="none" stroke="var(--accent)" stroke-width="2.5"/>';}else if(mg.e&&side(mg.e)){g+='<path d="'+pathD(scr(SK.sidePts(DS,side(mg.e),side(mg.e).a,40)))+'" fill="none" stroke="var(--accent)" stroke-width="7" stroke-opacity=".28"/>';}}
  if(drag&&drag.ghost){g+='<path d="M'+sp(drag.p).join(' ')+'L'+mouse.join(' ')+'" stroke="var(--accent)" stroke-dasharray="4 4"/>';}
  var tcn=tool==='trim'&&mouse&&!drag?cornerHit(mouse):null;if(tcn)g+='<path d="'+pathD(tcn.P)+'" fill="none" stroke="var(--bad)" stroke-width="5" stroke-linecap="round"/>';
  if(tool==='trim'&&!tcn&&hover&&hover.e&&side(hover.e)){var te=side(hover.e),cs=SK.segs(S,te).filter(function(s){return hover.t>=s.t0&&hover.t<=s.t1;})[0],bk=cs&&cs.off,pc=SK.piece(S,te,hover.t),T0=bk?cs.t0:pc.lo.t,T1=bk?cs.t1:pc.hi.t;g+='<path d="'+pathD(scr(SK.segPts(DS,{e:te,t0:T0,t1:T1},40)))+'" fill="none" stroke="'+(bk?'var(--ok)':'var(--bad)')+'" stroke-width="5" stroke-linecap="round"/>';}
  if(tool==='par'&&dimPick.length===1&&hover&&hover.e&&hover.e!==dimPick[0]&&side(hover.e)&&side(hover.e).t==='line'){var ga=side(dimPick[0]),gb=side(hover.e);if(ga.lock&&!gb.lock){var gz=ga;ga=gb;gb=gz;}var A=sp(ga.a),B=sp(ga.b),U=sp(gb.a),W=sp(gb.b),gl=Math.hypot(B[0]-A[0],B[1]-A[1])/2,gw=Math.hypot(W[0]-U[0],W[1]-U[1])||1,gs=((B[0]-A[0])*(W[0]-U[0])+(B[1]-A[1])*(W[1]-U[1])<0?-1:1)*gl/gw,gx=(W[0]-U[0])*gs,gy=(W[1]-U[1])*gs,cx=(A[0]+B[0])/2,cy=(A[1]+B[1])/2;g+='<path d="M'+(cx-gx)+' '+(cy-gy)+'L'+(cx+gx)+' '+(cy+gy)+'" fill="none" stroke="var(--ok)" stroke-width="4" stroke-dasharray="9 6"/>';}
  if(tool==='ext'&&hover&&hover.e&&side(hover.e)){var rx=SK.reach(DS,hover.e,hover.t);g+='<path d="'+pathD(scr(SK.sidePts(DS,side(hover.e),side(hover.e).a,40)))+'" fill="none" stroke="var(--accent)" stroke-width="3"/>';
   if(rx){var rp=scr(rx.pts),re=rp[rp.length-1];if(rx.f)g+='<path d="'+pathD(scr(SK.sidePts(DS,rx.f,rx.f.a,40)))+'" fill="none" stroke="var(--accent)" stroke-width="7" stroke-opacity=".28"/>';g+='<path d="'+pathD(rp)+'" fill="none" stroke="var(--ok)" stroke-width="4" stroke-dasharray="9 6"/><circle cx="'+re[0]+'" cy="'+re[1]+'" r="6" fill="var(--ok)"/>';}}
  if(draw&&draw.kind==='off'&&draw.prev)g+=draw.prev.map(function(P){return '<path d="'+pathD(scr(P))+'" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-dasharray="8 5"/>';}).join('');
  if(draw&&draw.kind==='spl'){var Q=draw.pts.map(function(q){return q.id?disp[q.id]:[q.x,q.y];}).concat(draw.cur?[[draw.cur.x,draw.cur.y]]:[]);if(Q.length>1){var T={P:Q.map(function(q,i){return {id:'t'+i,x:q[0],y:q[1]};}),E:[],D:[],V:{}},te2={t:'spl',a:'t0',b:'t'+(Q.length-1),via:Q.slice(1,-1).map(function(_,i){return 't'+(i+1);})};g+='<path d="'+pathD(scr(SK.sidePts(T,te2,'t0',30)))+'" fill="none" stroke="var(--accent)" stroke-width="3"/>';}Q.forEach(function(q){g+='<circle cx="'+X(q[0])+'" cy="'+Y(q[1])+'" r="4.5" fill="var(--accent)"/>';});}
  else if(draw&&draw.cur){var a0=startPt(),a=draw.fromId?sp(draw.fromId):[X(a0.x),Y(a0.y)],c=[X(draw.cur.x),Y(draw.cur.y)];
   if(draw.kind==='rect')g+='<path d="M'+a[0]+' '+a[1]+'H'+c[0]+'V'+c[1]+'H'+a[0]+'Z" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="2"/>';
   else if(draw.kind==='arc'&&draw.end){g+='<path d="'+pathD(scr(SK.arcPts({x:draw.sx,y:draw.sy},draw.end,draw.h||0,40)))+'" fill="none" stroke="var(--accent)" stroke-width="3"/>';}
   else{g+='<path d="M'+a.join(' ')+'L'+c.join(' ')+'" stroke="var(--accent)" stroke-width="3"/>';
    if(draw.snap==='h'||draw.snap==='v')g+='<text x="'+((a[0]+c[0])/2+(draw.snap==='v'?10:0))+'" y="'+((a[1]+c[1])/2-8)+'" font-size="12" fill="var(--accent)" font-weight="600">'+(draw.snap==='h'?'level':'plumb')+'</text>';
    if(draw.par&&side(draw.par)){g+='<path d="'+pathD(scr(SK.sidePts(DS,side(draw.par),side(draw.par).a,2)))+'" fill="none" stroke="var(--ok)" stroke-width="7" stroke-opacity=".3"/>'+parMark((a[0]+c[0])/2+4,(a[1]+c[1])/2-16,'var(--ok)','');}
    (draw.guide||[]).forEach(function(q){g+='<path d="M'+X(q[0])+' '+Y(q[1])+'L'+c.join(' ')+'" stroke="var(--accent)" stroke-dasharray="3 5" stroke-opacity=".7"/>';});}
   if(nx)g+='<path d="M'+c.join(' ')+'L'+X(nx.x)+' '+Y(nx.y)+'" stroke="var(--accent)" stroke-width="2" stroke-opacity=".6"/>';
   g+='<circle cx="'+a[0]+'" cy="'+a[1]+'" r="5" fill="var(--accent)"/><circle cx="'+c[0]+'" cy="'+c[1]+'" r="5" fill="var(--accent)"/>';}
  if(box)g+='<rect x="'+Math.min(box.a[0],box.b[0])+'" y="'+Math.min(box.a[1],box.b[1])+'" width="'+Math.abs(box.a[0]-box.b[0])+'" height="'+Math.abs(box.a[1]-box.b[1])+'" fill="var(--accent)" fill-opacity=".1" stroke="var(--accent)"/>';
  if(draw&&!draw.cur&&(draw.kind==='line'||draw.kind==='rect')){var z0=draw.kind==='rect'?draw:startPt();g+='<circle cx="'+X(z0.x)+'" cy="'+Y(z0.y)+'" r="5" fill="var(--accent)"/>';}
  shapeSketchPatch($('ov'),g);
 }
 function angGeo(d){
  var e=side(d.e),f=side(d.f);if(!e||!f)return null;var p=sp(e.a),q=sp(e.b),r=sp(f.a),s=sp(f.b),ux=q[0]-p[0],uy=q[1]-p[1],vx=s[0]-r[0],vy=s[1]-r[1],x=ux*vy-uy*vx,l=Math.hypot(ux,uy)*Math.hypot(vx,vy);if(!l||Math.abs(x/l)<.02)return null;
  var t=((r[0]-p[0])*vy-(r[1]-p[1])*vx)/x,I=[p[0]+ux*t,p[1]+uy*t],m1=[(p[0]+q[0])/2-I[0],(p[1]+q[1])/2-I[1]],m2=[(r[0]+s[0])/2-I[0],(r[1]+s[1])/2-I[1]],t1=Math.atan2(m1[1],m1[0]),t2=Math.atan2(m2[1],m2[0]),w=Math.atan2(Math.sin(t2-t1),Math.cos(t2-t1));
  return {I:I,r0:Math.max(30,Math.min(Math.hypot(m1[0],m1[1]),Math.hypot(m2[0],m2[1]))),bis:t1+w/2,half:Math.abs(w)/2,s:[[t1,p,q],[t2,r,s]]};
 }
 function status(){
  var g=graph(),L=g.loop,st=state(),f=L&&SK.facts(S),h='',n=S.E.filter(function(e){return !e.c;}).length;
  if(!S.E.length)h=draw?'':'<span>Click anywhere to start</span>';
  else if(!L)h=(g.branch?'<span class="wn">● Extra lines inside · Trim':!g.ends.length?'<span class="bd">● The outline crosses itself':'<span class="wn">● Not closed · '+(g.ends.length===2&&n>1?'gap '+fracU(Math.hypot(pt(g.ends[0]).x-pt(g.ends[1]).x,pt(g.ends[0]).y-pt(g.ends[1]).y)):g.ends.length===1?'1 free end':g.ends.length+' free ends'))+'</span><span>'+n+(n===1?' side':' sides')+'</span>';
  else if(f.bad.length)h='<span class="bd">● Corner does not fit</span>';
  else if(f.cross)h='<span class="bd">● The outline crosses itself</span>';
  else h=(st.dof?'<span class="wn">● Closed · '+st.dof+(st.dof===1?' size':' sizes')+' missing</span>':'<span class="ok">● Fully defined</span>')+(g.tails.length?'<span class="wn">'+(g.tails.length===1?'1 loose piece':g.tails.length+' loose pieces')+' · Trim</span>':'')+(g.loops.length>1?'<span class="wn">'+g.loops.length+' shapes · delete one</span>':'');
  if(f)h+='<span><b>'+fracU(f.w)+unitMark()+' × '+fracU(f.h)+unitMark()+'</b></span><span>Area <b>'+f.area.toFixed(2)+' ft²</b></span><span>Perimeter <b>'+fracU(f.per)+unitMark()+'</b></span>';
  shapeSketchPatch($('st'),h);
  $('u-in').classList.toggle('on',!mmOn());$('u-mm').classList.toggle('on',mmOn());
 }
 function holesList(){shapeSketchPatch($('holes'),shapeSketchHolesList(hc()));}
 function tools(){shapeSketchPatch($('tb'),TOOLS.map(function(t){if(!t)return '<div class="sep"></div>';var k=t[0].replace('!',''),dis=(k==='un'&&!hist.length)||(k==='re'&&!fut.length)||((k==='del'||k==='lock')&&!selIds().length);return '<button class="t '+(tool===k?'on':'')+'" data-t="'+t[0]+'" '+(dis?'disabled':'')+' title="'+t[1]+(t[2]?' ('+t[2]+')':'')+(WHAT[t[0]]?' · '+WHAT[t[0]]:'')+'">'+svgI(k)+t[1]+(t[2]&&t[2]!=='⌫'?'<span class="k">'+t[2]+'</span>':'')+'</button>';}).join(''));$('ex20').checked=ex20;}
 function render(){KC={};KB=null;shapeHolesSolve(S);if(!S.E.length&&!(S.H||[]).length&&tool==='sel')tool='line';pass={};tools();table();holesList();paint();status();selbar();pass=null;}
 $('kb').addEventListener('click',keysPane);
 $('tb').addEventListener('click',function(ev){var b=ev.target.closest('[data-t]');if(b){b.blur();act(b.dataset.t);}});
 $('ex20').addEventListener('change',function(){ex20=this.checked;fit();render();this.blur();});
 function keysPane(){var k=$('keys');k.hidden=!k.hidden;k.innerHTML=KEYS.map(function(q){return '<div><span>'+q[1]+'</span><kbd>'+q[0]+'</kbd></div>';}).join('');}
 /* two strokes; a number when there are several groups */
 function parMark(x,y,col,n){x=+x.toFixed(1);y=+y.toFixed(1);return '<path d="M'+(x-5)+' '+(y+7)+'l6 -14M'+(x+1)+' '+(y+7)+'l6 -14" stroke="'+col+'" stroke-width="2.4" stroke-linecap="round" fill="none"/>'+(n?'<text x="'+(x+9)+'" y="'+(y+8)+'" font-size="11" font-weight="700" fill="'+col+'">'+n+'</text>':'');}
 function act(t){if(t==='un!'&&draw&&draw.at)return unpark();settle();dimStop();if(t==='un!')return undo();if(t==='re!')return redo();if(t==='fit!'){fit();return render();}if(t==='mir!'){if(!S.P.length)return;push();var hx=S.P.map(function(p){return p.x;}),h0=Math.min.apply(null,hx),h1=Math.max.apply(null,hx);SK.mirror(S);(S.H||[]).forEach(function(h){h.x=h0+h1-h.x;});fit();return render();}if(t==='del!')return delIds(selIds());if(t==='lock!')return lock(selIds());if(t==='par'){if(draw&&draw.kind==='line')return pickPar();var q=selIds().filter(side);if(tool==='sel'&&q.length===2&&selIds().length===2)return doPar(q[0],q[1]);tool='par';lastTool='par';sel={};draw=null;hover=null;closePop();dimPick=q.length===1?q:[];return render();}tool=t;if(t!=='sel'){lastTool=t;sel={};}draw=null;dimPick=[];hover=null;closePop();render();}
 /* ---- hit ---- */
 function hitSide(m,d,skip){var best=null;S.E.forEach(function(e){if(skip&&skip.indexOf(e.id)>=0)return;var N=e.t==='line'?1:e.t==='spl'?64:48,ge=SK.geo(DS,e),P=[];for(var i=0;i<=N;i++){var q=ge.at(i/N);P.push([X(q[0]),Y(q[1])]);}
  for(i=0;i<N;i++){var a=P[i],b=P[i+1],L2=Math.pow(b[0]-a[0],2)+Math.pow(b[1]-a[1],2),t=L2?Math.max(0,Math.min(1,((m[0]-a[0])*(b[0]-a[0])+(m[1]-a[1])*(b[1]-a[1]))/L2)):0,z=Math.hypot(a[0]+(b[0]-a[0])*t-m[0],a[1]+(b[1]-a[1])*t-m[1]);if(z<d){d=z;best={e:e.id,t:(i+t)/N};}}});return best;}
 /* середина прямой стороны под мышью (как во Fusion, 18.12.2026): точка встаёт ровно на неё; x, y — чертёж, sx, sy — экран */
 function midAt(m,skip){var best=null;S.E.forEach(function(e){if(e.t!=='line'||(skip&&skip.indexOf(e.id)>=0)||!pt(e.a)||!pt(e.b))return;var A=sp(e.a),B=sp(e.b),sx=(A[0]+B[0])/2,sy=(A[1]+B[1])/2,z=Math.hypot(sx-m[0],sy-m[1]);if(z<9&&(!best||z<best.z)){var a=pt(e.a),b=pt(e.b);best={e:e.id,x:(a.x+b.x)/2,y:(a.y+b.y)/2,sx:sx,sy:sy,z:z};}});return best;}
 /* скругление или срез угла под мышью: Trim по нему делает угол острым (18.12.2026) */
 function cornerHit(m){var L=G&&G.loop,best=null;if(!L)return null;L.forEach(function(o,k){var pv=L[(k-1+L.length)%L.length];if(!S.V[o.from]||o.e.t!=='line'||pv.e.t!=='line')return;var ca=SK.corner(DS,pv,o);if(!ca)return;var P=scr(ca.pts);
  for(var i=0;i<P.length-1;i++){var a=P[i],b=P[i+1],L2=Math.pow(b[0]-a[0],2)+Math.pow(b[1]-a[1],2),t=L2?Math.max(0,Math.min(1,((m[0]-a[0])*(b[0]-a[0])+(m[1]-a[1])*(b[1]-a[1]))/L2)):0,z=Math.hypot(a[0]+(b[0]-a[0])*t-m[0],a[1]+(b[1]-a[1])*t-m[1]);if(z<9&&(!best||z<best.z))best={p:o.from,P:P,z:z};}});return best;}
 function hitPt(m,d,skip){var best=null;S.P.forEach(function(p){if(!vis[p.id]||(skip&&skip.indexOf(p.id)>=0))return;var q=sp(p.id),z=Math.hypot(q[0]-m[0],q[1]-m[1]);if(z<d){d=z;best={p:p.id};}});return best;}
 function hitLab(m){for(var i=labels.length-1;i>=0;i--){var l=labels[i];if(l.nohit)continue;if(Math.abs(m[0]-l.x)<l.w/2&&Math.abs(m[1]-l.y)<l.h/2)return {l:l};}return null;}
 function hit(m,opt){opt=opt||{};var h=hitPt(m,11);if(h||opt.onlyP)return h;if(!opt.noLab&&(h=hitLab(m)))return h;
  h=hitSide(m,8);if(h&&tool!=='trim'){/* a cut-off piece is not a target */var s=SK.segs(S,side(h.e)).filter(function(q){return h.t>=q.t0&&h.t<=q.t1;})[0];if(s&&s.off)return null;}return h;}
 /* Extend: a loose end counts as its line */
 function extHit(m){var h=hitPt(m,11);if(h){var es=SK.at(S,h.p);if(es.length===1)return {e:es[0].id,t:es[0].a===h.p?0:1};}
  h=hitSide(m,11);if(h){var s=SK.segs(S,side(h.e)).filter(function(q){return h.t>=q.t0&&h.t<=q.t1;})[0];if(s&&s.off)return null;}return h;}
 /* what a moving end would join: point first, then a side */
 function magnetAt(m,skipP,skipE){var h=hitPt(m,13,skipP);if(h)return h;h=hitSide(m,10,skipE);if(!h)return null;var ge=SK.geo(S,side(h.e)).at(h.t);return {e:h.e,t:h.t,x:ge[0],y:ge[1]};}
 function snap(from,m,shift){
  var w=world(m),out={x:nice(w.x),y:nice(w.y),snap:null,pid:null,onE:null,guide:[]};if(shift)return {x:w.x,y:w.y,guide:[]};
  var h=hitPt(m,11,draw&&draw.fromId?[draw.fromId]:null);if(h){var p=pt(h.p);out.x=p.x;out.y=p.y;out.pid=h.p;return out;}
  var md=midAt(m,draw&&draw.onE?[draw.onE.e]:null);if(md){out.x=md.x;out.y=md.y;out.onE=md.e;out.mid=md.e;return out;}
  var lev=null;if(from){var dx=w.x-from.x,dy=w.y-from.y,a=Math.abs(Math.atan2(dy,dx)*180/Math.PI),pu=draw&&draw.kind==='line'?parDir(dx,dy):null;
   if(pu){var pl=(dx*pu.x+dy*pu.y);pl=(pl<0?-1:1)*Math.max(1/16,nice(Math.abs(pl)));out.x=from.x+pu.x*pl;out.y=from.y+pu.y*pl;out.snap='p';out.par=pu.id;}
   else if((a<4||a>176)&&Math.abs(dy)*view.s<14){out.y=from.y;out.x=from.x+(dx<0?-1:1)*nice(Math.abs(dx));out.snap='h';}else if(Math.abs(a-90)<4&&Math.abs(dx)*view.s<14){out.x=from.x;out.y=from.y+(dy<0?-1:1)*nice(Math.abs(dy));out.snap='v';}}
  var sk=draw&&draw.onE?[draw.onE.e]:[],hs=hitSide(m,10,sk);
  if(hs){var e=side(hs.e),ge=SK.geo(S,e).at(hs.t);out.onE=hs.e;out.x=ge[0];out.y=ge[1];
   if(out.snap&&from){/* keep level / plumb: go to the crossing */var T={P:[{id:'a',x:from.x,y:from.y},out.snap==='p'?{id:'b',x:from.x+(out.x-from.x)*1e4,y:from.y+(out.y-from.y)*1e4}:{id:'b',x:out.snap==='h'?w.x+(w.x<from.x?-9:9):from.x,y:out.snap==='v'?w.y+(w.y<from.y?-9:9):from.y}].concat(S.P),E:S.E,D:[],V:{}},c=SK.cross(T,{t:'line',a:'a',b:'b'},e).sort(function(p,q){return Math.hypot(p.x-w.x,p.y-w.y)-Math.hypot(q.x-w.x,q.y-w.y);})[0];if(c){out.x=c.x;out.y=c.y;}else out.snap=null;}
   return out;}
  if(out.snap==='p')return out;
  S.P.forEach(function(p){if(!vis[p.id])return;if(Math.abs(p.x-w.x)*view.s<7&&out.snap!=='v'){out.x=p.x;out.guide.push([p.x,p.y]);}else if(Math.abs(p.y-w.y)*view.s<7&&out.snap!=='h'){out.y=p.y;out.guide.push([p.x,p.y]);}});
  return out;}
 /* direction to follow: the line picked with P, or a slanted line the pencil goes along */
 function parDir(dx,dy){
  var u=function(id){var e=side(id),a=pt(e.a),b=pt(e.b),l=Math.hypot(b.x-a.x,b.y-a.y)||1;return {id:id,x:(b.x-a.x)/l,y:(b.y-a.y)/l};};
  if(draw.parTo&&side(draw.parTo))return u(draw.parTo);var l=Math.hypot(dx,dy);if(l*view.s<24)return null;var best=null,bv=Math.sin(2.5*Math.PI/180);
  S.E.forEach(function(e){if(e.t!=='line')return;var q=u(e.id);if(Math.min(Math.abs(q.x),Math.abs(q.y))<Math.sin(5*Math.PI/180))return;if(draw.fromId&&(e.a===draw.fromId||e.b===draw.fromId))return;if(draw.onE&&draw.onE.e===e.id)return;var v=Math.abs(q.x*dy-q.y*dx)/l;if(v<bv){bv=v;best=q;}});return best;}
 function pickPar(){draw.parPick=true;var b=$('q-par');if(b)b.classList.add('on');}
 /* where a new point starts: existing point, place on a side, or free */
 function begin(kind,m,shift){
  var h=hitPt(m,11),o={kind:kind};
  if(h){o.fromId=h.p;return o;}
  var md=!shift&&midAt(m);if(md){o.onE={e:md.e,t:.5,mid:1};return o;}
  var hs=!shift&&hitSide(m,10);if(hs){o.onE={e:hs.e,t:hs.t};return o;}
  var w=snap(null,m,shift);if(!S.P.length&&!(S.H||[]).length){w={x:0,y:0};view.x=m[0];view.y=m[1];}o.x=w.x;o.y=w.y;return o;
 }
 function startPt(){if(draw.fromId)return pt(draw.fromId);if(draw.onE){var e=side(draw.onE.e),g=SK.geo(S,e),t=draw.onE.t,v=val('q-from'),n=nearNode();if(!isNaN(v)&&n)t=atLen(e,n,v);var p=g.at(t);return {x:p[0],y:p[1],t:t};}return {x:draw.x,y:draw.y};}
 /* the place that was clicked, before a distance from the corner was typed */
 function basePt(){if(draw.fromId)return pt(draw.fromId);if(draw.onE){var p=SK.geo(S,side(draw.onE.e)).at(draw.onE.t);return {x:p[0],y:p[1]};}return {x:draw.x,y:draw.y};}
 function nearNode(){var e=side(draw.onE.e),g=SK.geo(S,e),q=g.at(draw.onE.t);return SK.nodes(S,e).filter(function(n){return vis[n.id];}).map(function(n){var p=pt(n.id);return {id:n.id,t:n.t,d:Math.hypot(p.x-q[0],p.y-q[1])};}).sort(function(a,b){return a.d-b.d;})[0];}
 function atLen(e,n,v){var g=SK.geo(S,e),p=pt(n.id),up=draw.onE.t>=n.t,lo=n.t,hi=up?1:0;for(var i=0;i<50;i++){var md=(lo+hi)/2,q=g.at(md);if(Math.hypot(q[0]-p.x,q[1]-p.y)<v)lo=md;else hi=md;}return (lo+hi)/2;}
 /* makes the start point real */
 function makeStart(){
  if(draw.fromId)return draw.fromId;var a=startPt(),p=SK.addPt(S,a.x,a.y).id;
  if(draw.onE){var n=nearNode(),v=val('q-from');SK.put(S,{k:'on',e:draw.onE.e,p:p});if(draw.onE.mid&&isNaN(v))SK.put(S,{k:'mid',e:draw.onE.e,p:p});SK.solve(S);if(!isNaN(v)&&n)SK.set(S,{k:'dist',p:n.id,q:p},Math.abs(v));}
  return p;
 }
 /* ---- first point, window, number, Enter ----
    The mouse gives only the direction and the angle, the size is typed: the window opens at the first point and stands
    there. A second click holds the direction (draw.at); the next one without a number leaves the line as it is and goes on. */
 function pen(){return draw.at?[X(draw.at.x),Y(draw.at.y)]:mouse;}
 function tipAt(){return [X(draw.cur.x),Y(draw.cur.y)];}
 function near(a,b,d){return Math.hypot(a[0]-b[0],a[1]-b[1])<d;}
 function typed(){return [].some.call(pop.querySelectorAll('input'),function(i){return i.value.trim()!=='';});}
 /* The size of a window at the pencil is the same every time: it is measured once (warm), not at each click — a measurement
    lays the page out at once (audit 04.12.2026: 32 ms on a slow PC, 92 ms in Safari). */
 function popSize(el,kind){var k=kind+el.querySelectorAll('input').length,v=shapeSketchPopSize[k];if(!v){v=[el.offsetWidth,el.offsetHeight];if(v[0]&&v[1])shapeSketchPopSize[k]=v;}return v;}
 /* the window keeps off the lines and off the way the mouse goes; it moves only when that way turns */
 function posStart(){
  if(!pop||!draw)return;var a=draw.kind==='rect'?draw:startPt(),A=[X(a.x),Y(a.y)],m=pen()||A,dx=m[0]-A[0],dy=m[1]-A[1],l=Math.hypot(dx,dy),turn=l<12?'':Math.round(Math.atan2(dy,dx)/Math.PI*4)+'|'+A.map(Math.round).join();
  if(pop._turn!=null&&(turn===pop._turn||turn===''))return;pop._turn=turn;
  var r=area(),wh=popSize(pop,draw.kind),W=wh[0],H=wh[1],best=1e9,x=0,y=0;
  [[26,22],[-26-W,22],[26,-22-H],[-26-W,-22-H]].forEach(function(o,i){
   var px=Math.max(6,Math.min(A[0]+o[0],r.width-W-6)),py=Math.max(6,Math.min(A[1]+o[1],r.height-H-6)),box={x:px-6,y:py-6,w:W+12,h:H+12},c=i*.5+overLines(px,py,W,H),u=l<12?null:[A[0]+dx/l*700,A[1]+dy/l*700];
   if(u&&(shapeSlopeSegHit(A,u,box)||draw.kind==='rect'&&(dx<0)===(o[0]<0)&&(dy<0)===(o[1]<0)))c+=400;
   if(A[0]>px&&A[0]<px+W&&A[1]>py&&A[1]<py+H)c+=200;
   if(c<best){best=c;x=px;y=py;}});
  pop.style.left=x+'px';pop.style.top=y+'px';
 }
 /* true = the line is held or placed */
 function park(m,shift){
  var rect=draw.kind==='rect',a=rect?draw:startPt();
  if(rect){draw.mw=world(m);rectCalc();}else{draw.shift=shift;draw.mouse=snap(basePt(),m,shift);calc();}
  if(!draw.cur||near([X(a.x),Y(a.y)],m,5))return false;
  if(typed()||draw.pid||draw.endE){if(rect)placeRect();else placeLine();return true;}
  draw.at=world(m);draw.next=null;if(rect)rectCalc();else calc();paintOv();focusPop();return true;
 }
 function focusPop(){var el=pop;setTimeout(function(){var i=el&&pop===el&&el.querySelector('input');if(i)i.focus();},0);}
 function settle(){if(draw&&draw.at){if(draw.kind==='rect')placeRect();else placeLine();}}
 function unpark(){if(draw.kind==='rect'){draw=null;closePop();return render();}draw.at=draw.next=null;linePop();if(mouse){draw.mouse=snap(basePt(),mouse,false);calc();}render();posStart();}
 /* ---- line popover ---- */
 function lineHtml(corner){return (corner?'<div class="r"><span>Corner</span><input data-sk="q-from" autocomplete="off"></div>':'')+'<div class="r"><span>Length</span><input data-sk="q-len" autocomplete="off"><button class="ar" data-sk="q-mode" type="button" tabindex="-1" title="Along the line · straight">⟋</button></div><div class="r"><span>Angle</span><input data-sk="q-ang" autocomplete="off"><button class="ar" data-sk="q-par" type="button" tabindex="-1" title="Parallel to a line · P">//</button></div><div class="r"><span>Out</span><input data-sk="q-out" autocomplete="off"><button class="ar" data-sk="q-dir" type="button" tabindex="-1">→</button></div>';}
 function linePop(){
  closePop();var el=document.createElement('div');el.className='pop live';el.innerHTML=lineHtml(!!draw.onE);
  $('cv').appendChild(el);pop=el;
  el.addEventListener('input',function(ev){if(ev.target.value!==''){if(ev.target.dataset.sk==='q-out'&&$('q-ang').value!=='')$('q-ang').value='';if(ev.target.dataset.sk==='q-ang'&&$('q-out').value!=='')$('q-out').value='';}calc();paintOv();});
  el.addEventListener('keydown',function(ev){if(popKey(ev))return;if(ev.key==='Enter'){ev.preventDefault();placeLine();}else if(ev.key==='Escape'){ev.preventDefault();stopDraw();}ev.stopPropagation();});
  $('q-par').addEventListener('click',function(){if(draw.parTo){draw.parTo=null;this.classList.remove('on');if(mouse){draw.mouse=snap(basePt(),pen(),false);calc();paint();}}else pickPar();});
  $('q-dir').addEventListener('click',function(){draw.to=draw.r&&draw.r.outV>0?-1:1;calc();paint();$('q-out').focus();});
  $('q-out').addEventListener('keydown',function(ev){var k={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1}[ev.key],v=ev.key==='ArrowUp'||ev.key==='ArrowDown';if(!k||(draw.r&&draw.r.ax==='h')!==v)return;ev.preventDefault();draw.to=k;calc();paint();});
  var setM=function(m){draw.m=draw.m===m?'':m;$('q-mode').textContent=MD[draw.m||''];calc();paint();};
  $('q-mode').addEventListener('click',function(){var l=['','v','h'];draw.m=l[(l.indexOf(draw.m||'')+1)%3];$('q-mode').textContent=MD[draw.m];calc();paint();$('q-len').focus();});
  $('q-len').addEventListener('keydown',function(ev){if(ev.key==='ArrowUp'||ev.key==='ArrowDown'){ev.preventDefault();setM('v');}else if((ev.key==='ArrowLeft'||ev.key==='ArrowRight')&&!this.value){ev.preventDefault();setM('h');}});
  setTimeout(function(){var i=$('q-from')||$('q-len');if(i)i.focus();},0);
 }
 /* one step back while drawing: the last line goes, the pencil stands at its start */
 function popUndo(){
  if(draw&&draw.at)return unpark();
  if(draw&&draw.kind==='line'&&draw.chain&&draw.chain.length){fut.push(JSON.stringify(S));back();var p=draw.chain.pop(),c=draw.chain;sel={};closePop();draw=p&&pt(p)?{kind:'line',fromId:p,chain:c}:null;if(draw){linePop();if(mouse)draw.mouse=snap(pt(p),mouse,false);render();posStart();}else render();return;}
  undo();
 }
 /* Tab stays in the window; a letter in an empty field is a hot key */
 function popKey(ev){if(ev.key==='Tab'&&pop){var f=[].slice.call(pop.querySelectorAll('input')),i=f.indexOf(ev.target);if(i>=0){ev.preventDefault();ev.stopPropagation();i=f[(i+(ev.shiftKey?f.length-1:1))%f.length];i.focus();i.select();return true;}}if((ev.metaKey||ev.ctrlKey)&&ev.code==='KeyZ'&&ev.target.tagName==='INPUT'&&ev.target.value===ev.target.defaultValue){ev.preventDefault();ev.stopPropagation();popUndo();return true;}if(ev.target.tagName==='INPUT'&&ev.target.value===''&&/^Key/.test(ev.code)&&!ev.metaKey&&!ev.ctrlKey){var t=TOOLS.filter(function(t){return t&&'Key'+t[2]===ev.code;})[0];if(t){ev.preventDefault();ev.stopPropagation();act(t[0]);return true;}}return false;}
 function val(id){var i=$(id);return i?(id==='q-ang'?SK.parse:parseU)(i.value):NaN;}
 function keepIn(el){var r=area(),x=parseFloat(el.style.left)||0,y=parseFloat(el.style.top)||0;el.style.left=Math.max(6,Math.min(x,r.width-el.offsetWidth-6))+'px';el.style.top=Math.max(6,Math.min(y,r.height-el.offsetHeight-6))+'px';}
 /* how much of the figure a window at px, py would cover */
 function overLines(px,py,W,H){
  if(!lineDots){lineDots=[];S.E.forEach(function(e){var P=scr(SK.sidePts(DS,e,e.a,30));P.forEach(function(q,i){if(i)for(var k=0;k<20;k++)lineDots.push([P[i-1][0]+(q[0]-P[i-1][0])*k/20,P[i-1][1]+(q[1]-P[i-1][1])*k/20]);});});}
  var c=0;lineDots.forEach(function(q){if(q[0]>px-6&&q[0]<px+W+6&&q[1]>py-6&&q[1]<py+H+6)c++;});return c;
 }
 /* a window at the click, off the lines; it does not follow the mouse */
 function posPop(m){
  var r=area(),W=pop.offsetWidth,H=pop.offsetHeight,best=1e9,x=0,y=0;
  [[26,22],[-26-W,22],[26,-22-H],[-26-W,-22-H]].forEach(function(o,i){var px=m[0]+o[0],py=m[1]+o[1],c=i*.5+(px<6||py<6||px+W>r.width-6||py+H>r.height-6?200:0)+overLines(px,py,W,H);if(c<best){best=c;x=px;y=py;}});
  pop.style.left=Math.max(6,Math.min(x,r.width-W-6))+'px';pop.style.top=Math.max(6,Math.min(y,r.height-H-6))+'px';
 }
 /* the mouse says which way a line turns: 235.5 and 124.5 are the same corner */
 function turnOf(v){v=Math.abs(v)%360;return v>180?360-v:v;}
 function calc(){
  var f=startPt(),m=draw.mouse||{x:f.x+1,y:f.y,snap:'h'};if(m.snap==='p'&&!(isNaN(val('q-out'))&&isNaN(val('q-ang'))))m=Object.assign({},m,{snap:null,par:null});
  var bp=m.pid||(m.onE&&!m.snap)?f:basePt(),dx=m.x-bp.x,dy=m.y-bp.y,len=val('q-len'),out=val('q-out'),ang=turnOf(val('q-ang')),ax=Math.abs(dx)>=Math.abs(dy)?'h':'v',md=isNaN(len)?'':draw.m||'',L=isNaN(len)||md?Math.hypot(dx,dy):Math.abs(len),r={m:md,len:len,out:out,ang:ang,ax:ax},free=isNaN(len)&&isNaN(out)&&isNaN(ang);
  if(m.snap==='h'&&!m.pid&&!m.onE)dy=0;if(m.snap==='v'&&!m.pid&&!m.onE)dx=0;
  if(!isNaN(len)&&L<1e-9)L=.001;
  var es=draw.fromId?SK.at(S,draw.fromId).filter(function(e){return !e.c;}):[],prev=es.length===1?es[0]:null,pd=prev?SK.dir(S,prev,draw.fromId):0;
  if(!isNaN(out)){var sg=out<0?-1:(ax==='h'?(dy<0?-1:1):(dx<0?-1:1));var rw=draw.at||mouse&&world(mouse),rd=rw?(ax==='h'?rw.y-bp.y:rw.x-bp.x):0;if(m.snap)sg=out<0?-1:(Math.abs(rd)*view.s>2&&rd<0?-1:1);if(draw.flip)sg=-sg;if(draw.to)sg=draw.to;r.outV=Math.abs(out)*sg;var o=Math.min(Math.abs(r.outV),L*.9999),run=isNaN(len)?null:md&&md===ax?Math.abs(len):md?null:Math.sqrt(L*L-o*o);
   if(ax==='h'){dy=r.outV;dx=run==null?dx:(dx<0?-1:1)*run;}else{dx=r.outV;dy=run==null?dy:(dy<0?-1:1)*run;}}
  else if(!isNaN(ang)){var t=Math.atan2(dy,dx),sd=Math.sin(t-pd)>=0?1:-1,d=pd+sd*ang*Math.PI/180;r.angV=sd>0?ang:360-ang;r.prev=prev;if(!prev){d=Math.atan2((dy<0?-1:1)*Math.sin(ang*Math.PI/180),(dx<0?-1:1)*Math.cos(ang*Math.PI/180));}if(md){var pr=Math.abs(md==='v'?Math.sin(d):Math.cos(d));L=pr>.01?Math.abs(len)/pr:L;}dx=Math.cos(d)*L;dy=Math.sin(d)*L;}
  else if(md){var kk=Math.abs(len)/(Math.abs(md==='v'?dy:dx)||1e-9);if(Math.abs(md==='v'?dy:dx)>1e-6){if(m.pid||m.onE||!m.snap){if(md==='v')dy*=kk;else dx*=kk;}else{dx*=kk;dy*=kk;}}}
  else if(!isNaN(len)){var k=L/(Math.hypot(dx,dy)||1);dx*=k;dy*=k;}
  draw.cur={x:f.x+dx,y:f.y+dy};draw.r=r;draw.snap=isNaN(out)&&isNaN(ang)?m.snap:null;draw.par=draw.snap==='p'?m.par:null;draw.guide=free?m.guide:null;draw.pid=free?m.pid:null;draw.endE=free?m.onE:null;draw.endMid=free&&m.mid?m.mid:null;draw.mag=draw.pid?{p:draw.pid}:draw.endE?{e:draw.endE}:null;
  var show=function(i,t){var f=$(i);if(f&&f.placeholder!==t)f.placeholder=t;},held=!!draw.at;
  if(draw.onE&&$('q-from')){var n=nearNode(),pn=n&&pt(n.id);if(pn)show('q-from',fracU(Math.hypot(f.x-pn.x,f.y-pn.y)));}
  show('q-len',held?fracU(draw.m==='v'?Math.abs(dy):draw.m==='h'?Math.abs(dx):Math.hypot(dx,dy)):'');show('q-out',held?fracU(Math.abs(ax==='h'?dy:dx)):'');var a2=prev?Math.abs((((Math.atan2(dy,dx)-pd)*180/Math.PI)%360+540)%360-180):Math.abs(Math.atan2(dy,dx)*180/Math.PI);show('q-ang',a2.toFixed(2)+'°');
  var go=$('q-dir'),gl=ax==='h'?((r.outV!=null?r.outV:dy)<0?'↓':'↑'):((r.outV!=null?r.outV:dx)<0?'←':'→');if(go&&go.textContent!==gl)go.textContent=gl;
 }
 function between(a,b){return S.E.some(function(e){return e.t==='line'&&((e.a===a&&e.b===b)||(e.a===b&&e.b===a));});}
 function placeLine(){
  if(!draw)return;if(pop&&badField(pop))return;if(draw.mouse&&mouse)draw.mouse=snap(basePt(),pen(),draw.shift);calc();if(!draw.cur)return;if(!isNaN(draw.r.len)&&!isNaN(draw.r.out)&&!draw.r.m&&Math.abs(draw.r.out)>=Math.abs(draw.r.len)-1e-9)return complain($('q-out'),'Out is longer than the side');var r=draw.r,c=draw.cur,typed=!isNaN(r.len)||!isNaN(r.out)||!isNaN(r.ang),to=!typed&&draw.pid||null,endE=!typed&&!to&&draw.endE||null;
  var a=startPt();if(Math.hypot(c.x-a.x,c.y-a.y)<1e-6)return;
  if(to&&to===draw.fromId)return;if(to&&draw.fromId&&between(to,draw.fromId))return toast('Already a line here');
  push();var chain=(draw.chain||[]).concat([draw.fromId||'']);var f=makeStart();if(!to)to=SK.addPt(S,c.x,c.y).id;
  var e=SK.addSide(S,f,to),add=function(d,v){if(SK.conflict(S,d).length)return;SK.set(S,d,v);},joined=endE||SK.at(S,to).length>1;
  if(endE){SK.put(S,{k:'on',e:endE,p:to});if(draw.endMid===endE)SK.put(S,{k:'mid',e:endE,p:to});}
  if(draw.m){e.m=draw.m;}if(!isNaN(r.len))add(lenKey(e),Math.abs(r.len));
  if(!isNaN(r.out))add({k:'out',e:e.id,ax:r.ax},r.outV);
  else if(!isNaN(r.ang)){if(r.prev)add({k:'ang',e:r.prev.id,f:e.id,w:f},r.angV);else add({k:'inc',e:e.id},SK.measure(S,{k:'inc',e:e.id}));}
  else if(draw.par&&!draw.pid){if(side(draw.par))add({k:'par',e:draw.par,f:e.id},0);}
  else if(draw.snap&&!draw.pid)add({k:'out',e:e.id,ax:draw.snap},0);
  else if(draw.pid){/* closed exactly level or plumb */var xa=SK.axis(S,e);if(Math.abs(SK.measure(S,{k:'out',e:e.id,ax:xa}))<1e-6)add({k:'out',e:e.id,ax:xa},0);}
  SK.solve(S);
  if(joined){draw=null;closePop();var g=SK.graph(S);if(g.loop){tool='sel';sel={};}fitIf(!!g.loop);render();return;}
  draw={kind:'line',fromId:to,chain:chain};fitIf();linePop();paint(true);if(mouse){draw.mouse=snap(pt(to),mouse,false);calc();}render();posStart();
 }
 function stopDraw(){if(draw&&draw.at){pop.querySelectorAll('input').forEach(function(i){i.value='';});settle();}if(draw&&draw.kind==='spl'&&draw.pts.length>1)return endSpline(false);draw=null;closePop();render();}
 /* ---- spline ---- */
 function splinePt(m,shift){var h=hitPt(m,11);if(h)return {id:h.p};var hs=!shift&&hitSide(m,9);if(hs){var q=SK.geo(S,side(hs.e)).at(hs.t);return {x:q[0],y:q[1],e:hs.e};}var w=snap(null,m,shift);return {x:w.x,y:w.y};}
 function clickSpline(m,shift){
  if(!draw){if(!S.P.length&&!(S.H||[]).length){view.x=m[0];view.y=m[1];draw={kind:'spl',pts:[{x:0,y:0}]};}else draw={kind:'spl',pts:[splinePt(m,shift)]};return render();}
  var f=draw.pts[0],F=f.id?sp(f.id):[X(f.x),Y(f.y)];if(draw.pts.length>2&&Math.hypot(F[0]-m[0],F[1]-m[1])<11)return endSpline(true);
  var l=draw.pts[draw.pts.length-1],Lp=l.id?sp(l.id):[X(l.x),Y(l.y)];if(Math.hypot(Lp[0]-m[0],Lp[1]-m[1])<5)return endSpline(false);
  var q=splinePt(m,shift);draw.pts.push(q);if((q.id||q.e)&&draw.pts.length>1)return endSpline(false);render();
 }
 /* a closed outline leaves nothing selected, as with lines: Delete then takes nothing (audit 04.12.2026) */
 function endSpline(close){var P=draw.pts;if(P.length<2||(close&&P.length<3)){draw=null;return render();}push();var ids=P.map(function(q){if(q.id)return q.id;var p=SK.addPt(S,q.x,q.y).id;if(q.e)SK.put(S,{k:'on',e:q.e,p:p});return p;}),e=close?SK.addSide(S,ids[0],ids[0],{t:'spl',via:ids.slice(1)}):SK.addSide(S,ids[0],ids[ids.length-1],{t:'spl',via:ids.slice(1,-1)});SK.solve(S);draw=null;closePop();tool='sel';if(close||SK.loop(S))sel={};else only(e.id);fitIf();render();}
 /* ---- offset ---- */
 function startOffset(m){
  var hs=hitSide(m,10);if(!hs)return toast('Click a line');var e=side(hs.e);if(e.t==='spl')return toast('No offset for a spline yet');
  /* сторона в замкнутом контуре — сразу весь контур, как Chain Selection во Fusion (владелец 18.12.2026); One line — вторым */
  draw={kind:'off',e:hs.e,all:false,sign:1,d:0};draw.all=!!offSign(S);closePop();var el=document.createElement('div');el.className='pop live';el.style.width='232px';
  el.innerHTML='<div class="r"><span>Offset</span><input data-sk="q-off" autocomplete="off"></div><div class="r"><div class="seg"><button type="button" data-a="0"'+(draw.all?'':' class="on"')+'>One line</button><button type="button" data-a="1"'+(draw.all?' class="on"':'')+'>Whole outline</button></div></div>';
  $('cv').appendChild(el);pop=el;el.addEventListener('input',function(){prevOffset();paintOv();});
  el.addEventListener('click',function(ev){var b=ev.target.closest('[data-a]');if(!b)return;draw.all=b.dataset.a==='1';el.querySelectorAll('[data-a]').forEach(function(x){x.classList.toggle('on',x===b);});prevOffset();paint();$('q-off').focus();});
  el.addEventListener('keydown',function(ev){if(popKey(ev))return;if(ev.key==='Enter'){ev.preventDefault();if(!badField(el))placeOffset();}else if(ev.key==='Escape'){draw=null;closePop();render();}ev.stopPropagation();});
  setTimeout(function(){if($('q-off'))$('q-off').focus();},0);moveOffset(m);posPop(m);render();
 }
 function moveOffset(m){var w=world(m),pr=SK.project(S,side(draw.e),w.x,w.y);if(Math.abs(pr.d)*view.s>3){draw.sign=pr.d<0?-1:1;draw.d=nice(Math.abs(pr.d));}prevOffset();}
 function offVal(){var v=val('q-off');return (isNaN(v)?nice(draw.d):Math.abs(v))*draw.sign;}
 function offSign(T){/* whole outline: + is inside */var L=SK.loop(T);if(!L)return 0;var o=L.filter(function(x){return x.e.id===draw.e;})[0];return o?(o.t1>o.t0?1:-1):0;}
 function runOffset(T,d){if(draw.all){var s=offSign(T);return s?SK.offsetAll(T,d*s):null;}var f=SK.offset(T,draw.e,d);return f?[f]:null;}
 function prevOffset(){var d=offVal();draw.prev=null;if($('q-off'))$('q-off').placeholder=fracU(Math.abs(draw.d));if(Math.abs(d)<1e-4)return;var T=SK.clone(S),f=runOffset(T,d);if(f)draw.prev=f.map(function(e){return SK.sidePts(T,e,e.a,40);});}
 function placeOffset(){var d=offVal();if(Math.abs(d)<1e-4)return;push();var T=SK.clone(S),f=runOffset(T,d);if(!f){back();return toast(draw.all?'Close the outline first':'Does not fit');}SK.restore(S,T);draw=null;closePop();fitIf();render();}
 /* ---- arc / rectangle popovers ---- */

 /* ---- holes (17.12.2026): S.H — центры в координатах чертежа, Ø в дюймах; в фигуру — отверстиями из файла ---- */
 var holeD=.5,selHole=null,dimHole=null,hoverHole=null;
 /* Стекло — замкнутый контур в координатах чертежа; пока контур не замкнут, null. */
 function glassPts(){var C=SK.contour(S);return C&&C.pts&&C.pts.length>2?C.pts:null;}
 function holeOut(h,G){return !!G&&!pip([h.x,h.y],G);}
 /* отверстие уходит, размеры других отверстий от него — тоже */
 function holeGone(h){var no=function(d){return !(d.t==='h'&&d.r===h.id);};S.H=(S.H||[]).filter(function(o){return o!==h;});(S.H||[]).forEach(function(o){if(o.dims)o.dims=o.dims.filter(no);if(o.refs)o.refs=o.refs.filter(no);});if(selHole===h.id)selHole=null;delete sel[h.id];}
 function holeDrop(h){push();holeGone(h);dimHole=null;closePop();render();}
 function hc(){return {S:S,X:X,Y:Y,num:numOf,fr:function(v){return numU(v,1);},esc:esc,sel:(dimHole&&dimHole.h)||selHole};}
 /* цвет — как у линий (владелец 18.12.2026: «цвет как у линий, а при выборе — как у выбранной линии»): не хватает размеров —
    оранжевое, задано — тёмное, выбрано — цвет выбора, вне стекла — красное; подпись «H · Ø» стоит в раскладке подписей (paint) */
 function holesSvg(){var G=glassPts(),c=hc();return (S.H||[]).map(function(h){var x=X(h.x),y=Y(h.y),r=Math.max(3,h.d/2*view.s),on=c.sel===h.id||sel[h.id],col=on?'var(--accent)':holeOut(h,G)?'var(--bad)':shapeSketchHoleOk(c,h)?'var(--text)':'var(--warn)';
  return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+r.toFixed(1)+'" fill="var(--surface)" stroke="'+col+'" stroke-width="'+(on?3:2)+'"/><path d="M'+(x-r-4).toFixed(1)+' '+y.toFixed(1)+'H'+(x+r+4).toFixed(1)+'M'+x.toFixed(1)+' '+(y-r-4).toFixed(1)+'V'+(y+r+4).toFixed(1)+'" stroke="var(--text-3)"/>';}).join('');}
 function holeAt(m){var best=null;(S.H||[]).forEach(function(h){var z=Math.hypot(X(h.x)-m[0],Y(h.y)-m[1]);if(z<Math.max(10,h.d/2*view.s)&&(!best||z<best.z))best={h:h,z:z};});return best&&best.h;}
 /* точка контура, потом пересечение двух прямых (вспомогательные Offset тоже), потом сетка */
 function holeSnap(m){
  var h=hitPt(m,11);if(h){var p=pt(h.p);return {x:p.x,y:p.y};}var md=midAt(m);if(md)return {x:md.x,y:md.y};
  var L=S.E.filter(function(e){return e.t==='line';}),best=null;
  for(var i=0;i<L.length;i++)for(var j=i+1;j<L.length;j++){
   var a=pt(L[i].a),b=pt(L[i].b),c=pt(L[j].a),d=pt(L[j].b),ux=b.x-a.x,uy=b.y-a.y,vx=d.x-c.x,vy=d.y-c.y,den=ux*vy-uy*vx;if(Math.abs(den)<1e-12)continue;
   var t=((c.x-a.x)*vy-(c.y-a.y)*vx)/den,u=((c.x-a.x)*uy-(c.y-a.y)*ux)/den;if(t<-.1||t>1.1||u<-.1||u>1.1)continue;
   var q={x:a.x+t*ux,y:a.y+t*uy},z=Math.hypot(X(q.x)-m[0],Y(q.y)-m[1]);if(z<14&&(!best||z<best.z))best={x:q.x,y:q.y,z:z};
  }
  if(best)return best;var w=world(m);return {x:nice(w.x),y:nice(w.y)};
 }
 function holeClick(m){
  var old=holeAt(m),h=old;
  if(!h){var q=holeSnap(m);if(holeOut(q,glassPts()))return toast('Put the hole inside the glass');push();if(!S.H)S.H=[];h={id:'h'+(S.n++),x:q.x,y:q.y,d:holeD};S.H.push(h);toast('Hole · D sets its place');}
  else push();
  smallPop('<div class="r"><span>Ø</span><input data-sk="q-hd" autocomplete="off" value="'+esc(numU(h.d,1))+'"></div>'+(old?'<div class="r"><button type="button" class="sk-btn" data-a="copy">Copy</button></div><div class="r"><button type="button" class="sk-btn" data-a="del">Remove hole</button></div>':''),
   function(){var v=val('q-hd');if(v>0&&v<100){h.d=v;holeD=v;paint();}},function(){closePop();render();});
  var el=pop;el.style.left=(m[0]+16)+'px';el.style.top=(m[1]+12)+'px';keepIn(el);
  var del=el.querySelector('[data-a="del"]');if(del)del.addEventListener('click',function(){holeDrop(h);});
  var dc=el.querySelector('[data-a="copy"]');if(dc)dc.addEventListener('click',function(){holeCopyPop(h,m);});
  selHole=h.id;render();
 }
 /* ---- размер отверстия инструментом D, как во Fusion (владелец 18.12.2026): отверстие и сторона, угол, середина стороны или
    другое отверстие (порядок любой), потом место числа — сразу поле. К стороне — под 90°; к точке — ↔ или ↕ по месту числа,
    иначе по прямой. Лишний размер — справочный, серым (shapeHoleRefAdd). Рисуется и тянется, как размеры сторон (dimLine). ---- */
 function holeRefAt(m,h){var hp=hitPt(m,11);if(hp)return {t:'p',r:hp.p};var ho=holeAt(m);if(ho&&ho!==h)return {t:'h',r:ho.id};var md=midAt(m);if(md)return {t:'m',r:md.e};
  var hs=hitSide(m,8);if(hs)return shapeHoleLine(S,hs.e)?{t:'e',r:hs.e}:{err:'Pick a straight side'};return null;}
 function holeDimKey(h,d){return dkey({k:'hd',e:h.id,f:d.t+':'+(d.r||'c'),w:d.w+(d.a||'')});}
 function holeWay(h,ref,m){if(ref.t==='e')return 'n';var Q=shapeHoleRefPt(S,ref);if(!Q)return 's';var A=[X(h.x),Y(h.y)],B=[X(Q.x),Y(Q.y)],x=m[0]>Math.min(A[0],B[0])&&m[0]<Math.max(A[0],B[0]),y=m[1]>Math.min(A[1],B[1])&&m[1]<Math.max(A[1],B[1]);return x&&!y?'x':y&&!x?'y':'s';}
 function holeDimStart(h,ref,m){dimHole={h:h.id,ref:{t:ref.t,r:ref.r||''},keep:JSON.stringify(S)};selHole=h.id;holeDimShow(m);}
 /* число идёт за мышью: место размера — S.L, как у размеров сторон */
 function holeDimShow(m){var h=shapeHoleById(S,dimHole.h);if(!h){dimStop();return render();}var z=JSON.parse(dimHole.keep);S.L=Object.assign({},z.L||{});
  var d=Object.assign({},dimHole.ref,{w:holeWay(h,dimHole.ref,m)}),key=holeDimKey(h,d);dimHole.d=d;S.L[key]={o:0,t:0,d:1};
  var mv=function(){var l=labels.filter(function(q){return q.key===key;})[0];if(!l||!l.n)return;var dx=(m[0]-l.x)/view.s,dy=(m[1]-l.y)/view.s,o=S.L[key];S.L[key]={o:o.o+dx*l.n[0]+dy*l.n[1],t:o.t+dx*l.u[0]+dy*l.u[1],d:1};};
  paint(true);mv();paint(true);mv();paint();}
 function holeDimPut(m){holeDimShow(m);var h=shapeHoleById(S,dimHole.h),d=dimHole.d,keep=dimHole.keep,z=JSON.parse(keep),ref=false;dimHole=null;if(!h||!d)return render();
  var r=shapeHoleDimAdd(S,h,d);if(r.err&&r.over){r=shapeHoleRefAdd(S,h,d);ref=true;}
  if(r.err){if(z.L)S.L=z.L;else delete S.L;toast(r.err);return render();}
  hist.push(keep);if(hist.length>200)hist.shift();fut=[];selHole=h.id;render();
  if(ref)return toast('Reference size · it does not move the hole');
  var l=labels.filter(function(q){return q.key===holeDimKey(h,r.dim);})[0];if(l)editLabel(l);}
 /* клик по числу отверстия — поле, как у размеров сторон; пустое или Delete — размер уходит */
 function holeDimEdit(l){var o=l.d.hole,h=shapeHoleById(S,o.h),d=h&&o.k>=0&&(o.ref?shapeHoleRefs(h):shapeHoleDims(h))[o.k];if(!d)return;if(o.ref)return toast('Reference size · remove it to set another');
  closePop();var t=numU(d.v,1),el=document.createElement('div');el.className='pop';el.style.width='130px';el.style.left=Math.max(4,l.x-65)+'px';el.style.top=Math.max(4,l.y-20)+'px';
  el.innerHTML='<div class="r" style="margin:0"><input data-sk="q-edit" value="'+esc(t)+'" autocomplete="off" style="width:100%"></div>';$('cv').appendChild(el);pop=el;keepIn(el);
  var i=$('q-edit'),fin=function(raw,away){if(raw===t){closePop();return true;}if(raw===''){closePop();holeDimDrop(h,o);return true;}var v=parseU(raw);if(!(v>=0)){if(away){closePop();toast('Not a size');}else{complain(i,'Not a size');i.select();}return false;}closePop();push();d.v=v;selHole=h.id;render();return true;};
  el._away=function(){fin(i.value.trim(),true);};setTimeout(function(){i.focus();i.select();},0);
  i.addEventListener('keydown',function(ev){if(ev.key==='Delete'&&(i.value===''||i.selectionStart===0&&i.selectionEnd===i.value.length)){ev.preventDefault();ev.stopPropagation();return fin('');}ev.stopPropagation();if(ev.key==='Tab')ev.preventDefault();if(ev.key==='Escape'){closePop();return;}if(ev.key==='Enter')fin(i.value.trim());});}
 function holeDimDrop(h,o){push();if(o.ref)h.refs=shapeHoleRefs(h).filter(function(d,k){return k!==o.k;});else h.dims=shapeHoleDims(h).filter(function(d,k){return k!==o.k;});selHole=h.id;render();}
 function holeCopyPop(h,m){var c=hc(),ls=shapeHoleDims(h).map(function(d){return d.t==='e'||d.t==='m'?d.r:d.w==='a'?d.a:null;}).filter(function(a,i,A){return a&&shapeHoleLine(S,a)&&A.indexOf(a)===i;}),W=ls.map(function(a){return {w:'a',a:a};}).concat([{w:'x'},{w:'y'}]),cur=0;
  smallPop('<div class="r"><span>Step</span><input data-sk="q-cs" autocomplete="off"></div><div class="r"><span>Copies</span><input data-sk="q-cn" autocomplete="off" value="1"></div><div class="r hw">'+W.map(function(w,i){return '<button type="button" class="ar'+(i?'':' on')+'" data-hw="'+i+'">'+esc(shapeSketchHoleHowText(c,w))+'</button>';}).join('')+'</div>',function(){},function(){
   var st=val('q-cs'),n=Math.round(+$('q-cn').value);if(!(Math.abs(st)>=1/64))return complain($('q-cs'),'Not a size');if(!(n>=1&&n<=50))return complain($('q-cn'),'1 – 50');
   var G=glassPts(),n0=S.n,mk=function(v){S.n=n0;return shapeHoleCopies(S,h,v,n,W[cur],function(){return 'h'+(S.n++);});},out=function(r){return !r.holes||r.holes.some(function(q){return holeOut(q,G);});},r=mk(st);
   if(r.err)return toast(r.err);if(out(r)){r=mk(-st);if(out(r)){S.n=n0;return complain($('q-cs'),'Copies go outside the glass');}}
   push();S.H=(S.H||[]).concat(r.holes);closePop();selHole=r.holes[r.holes.length-1].id;render();});
  var el=pop;el.style.left=(m[0]+16)+'px';el.style.top=(m[1]+12)+'px';keepIn(el);
  el.addEventListener('click',function(ev){var b=ev.target.closest('[data-hw]');if(!b)return;cur=+b.dataset.hw;el.querySelectorAll('[data-hw]').forEach(function(q){q.classList.toggle('on',q===b);});$('q-cs').focus();});
  render();}
 /* список Holes слева */
 $('holes').addEventListener('click',function(ev){var b=ev.target.closest('[data-hx],[data-hrx],[data-hr],[data-hc],[data-hs]');if(!b)return;
  if(b.dataset.hx){var p=b.dataset.hx.split(':'),h=shapeHoleById(S,p[0]);if(!h)return;push();h.dims=shapeHoleDims(h).filter(function(d,k){return k!==+p[1];});selHole=h.id;return render();}
  if(b.dataset.hr){var hr=shapeHoleById(S,b.dataset.hr);if(hr)holeDrop(hr);return;}
  if(b.dataset.hrx){var px=b.dataset.hrx.split(':'),hx=shapeHoleById(S,px[0]);if(hx)holeDimDrop(hx,{ref:true,k:+px[1]});return;}
  if(b.dataset.hc){var hh=shapeHoleById(S,b.dataset.hc);if(hh)holeCopyPop(hh,[X(hh.x),Y(hh.y)]);return;}
  if(ev.target.closest('input'))return;selHole=b.dataset.hs;render();});
 $('holes').addEventListener('change',function(ev){var i=ev.target.closest('input');if(!i)return;var v=parseU(i.value);
  if(i.dataset.hdia){var h=shapeHoleById(S,i.dataset.hdia);if(!(v>0&&v<100))return complain(i,'Not a size');push();h.d=v;holeD=v;return render();}
  var p=(i.dataset.hv||'').split(':'),hv=shapeHoleById(S,p[0]),d=hv&&shapeHoleDims(hv)[+p[1]];if(!d)return;if(!(v>=0))return complain(i,'Not a size');push();d.v=v;selHole=hv.id;render();});
 $('holes').addEventListener('keydown',function(ev){if(ev.key==='Enter'&&ev.target.closest('input')){ev.preventDefault();ev.target.blur();}ev.stopPropagation();});
 function smallPop(html,onInput,onEnter){closePop();var el=document.createElement('div');el.className='pop live';el.innerHTML=html;$('cv').appendChild(el);pop=el;el.addEventListener('input',onInput);el.addEventListener('keydown',function(ev){if(popKey(ev))return;if(ev.key==='Enter'){ev.preventDefault();if(badField(el))return;onEnter();}else if(ev.key==='Escape')stopDraw();ev.stopPropagation();});setTimeout(function(){var i=el.querySelector('input');if(i&&pop===el){i.focus();i.select();}},0);keepIn(el);}
 function arcCalc(){var a=startPt(),b=draw.end,c=Math.hypot(b.x-a.x,b.y-a.y)||1,ri=val('q-rise'),ra=val('q-rad'),w=draw.mw||{x:(a.x+b.x)/2,y:(a.y+b.y)/2+1},h=((w.x-a.x)*-(b.y-a.y)+(w.y-a.y)*(b.x-a.x))/c,sg=h<0?-1:1;
  if(!isNaN(ri))h=sg*Math.abs(ri);else if(!isNaN(ra)){var R=Math.max(Math.abs(ra),c/2);h=sg*(R-Math.sqrt(R*R-c*c/4));}else h=sg*nice(Math.abs(h));
  draw.h=h;draw.sx=a.x;draw.sy=a.y;draw.cur=w;var R2=(c*c/4+h*h)/(2*(Math.abs(h)||1e-9));if($('q-rise'))$('q-rise').placeholder=fracU(Math.abs(h));if($('q-rad'))$('q-rad').placeholder=R2<1e5?fracU(R2):'—';}
 function placeArc(){arcCalc();var ri=val('q-rise'),ra=val('q-rad');if(Math.abs(draw.h)<1e-6)return;push();var f=makeStart(),to=draw.endId;if(!to){to=SK.addPt(S,draw.end.x,draw.end.y).id;if(draw.end.onE){SK.put(S,{k:'on',e:draw.end.onE,p:to});if(draw.end.mid)SK.put(S,{k:'mid',e:draw.end.onE,p:to});}}
  var old=S.E.filter(function(e){return e.t==='line'&&((e.a===f&&e.b===to)||(e.a===to&&e.b===f));})[0],e;
  if(old&&!old.lock){old.t='arc';old.h=old.a===f?draw.h:-draw.h;S.D=S.D.filter(function(d){return !(d.k==='ang'&&(d.e===old.id||d.f===old.id))&&!(d.k==='on'&&d.e===old.id);});SK.tidy(S);e=old;}else e=SK.addSide(S,f,to,{t:'arc',h:draw.h});
  if(!isNaN(ri))SK.set(S,{k:'rise',e:e.id},Math.abs(ri));else if(!isNaN(ra))SK.set(S,{k:'rad',e:e.id},Math.abs(ra));
  SK.solve(S);draw=null;closePop();var L=SK.loop(S);if(L){tool='sel';sel={};}fitIf(!!L);render();}
 function rectCalc(){var wh=$('q-w')&&$('q-w').value.match(/^(.*\d.*?)\s*[x×х*]\s*(\d.*)$/i);if(wh&&!isNaN(parseU(wh[1]))&&!isNaN(parseU(wh[2]))){$('q-w').value=wh[1];$('q-h').value=wh[2];$('q-h').focus();}var w=val('q-w'),h=val('q-h'),m=draw.mw||{x:draw.x+10,y:draw.y+10},dx=nice(m.x-draw.x),dy=nice(m.y-draw.y);if(!isNaN(w))dx=(dx<0?-1:1)*Math.abs(w);if(!isNaN(h))dy=(dy<0?-1:1)*Math.abs(h);draw.cur={x:draw.x+dx,y:draw.y+dy};if($('q-w'))$('q-w').placeholder=draw.at?fracU(Math.abs(dx)):'';if($('q-h'))$('q-h').placeholder=draw.at?fracU(Math.abs(dy)):'';}
 /* bottom and top run left to right, left and right run up: Out is always at the right or top end */
 function placeRect(){rectCalc();var c=draw.cur,x0=Math.min(draw.x,c.x),x1=Math.max(draw.x,c.x),y0=Math.min(draw.y,c.y),y1=Math.max(draw.y,c.y),w=val('q-w'),h=val('q-h');if(x1-x0<1/64||y1-y0<1/64)return;push();
  var P=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]],on=[],q=P.map(function(v,i){var p=S.P.filter(function(z){return Math.hypot(z.x-v[0],z.y-v[1])<1e-4;})[0];on[i]=p?S.E.filter(function(e){return e.a===p.id||e.b===p.id||dimOf({k:'on',e:e.id,p:p.id});}).map(function(e){return e.id;}):[];if(p)return p.id;
    var n=SK.addPt(S,v[0],v[1]).id;S.E.forEach(function(e){var g=SK.project(S,e,v[0],v[1]);if(Math.abs(g.d)<1e-4&&g.t>1e-6&&g.t<1-1e-6){SK.put(S,{k:'on',e:e.id,p:n});on[i].push(e.id);}});return n;});
  /* a side that lies on a drawn one is not drawn twice */
  var es=[[0,1],[1,2],[3,2],[0,3]].map(function(z,i){if(on[z[0]].some(function(id){return on[z[1]].indexOf(id)>=0&&side(id).t==='line';}))return null;return SK.addSide(S,q[z[0]],q[z[1]]);}),add=function(d,v){if(!SK.conflict(S,d).length)SK.set(S,d,v);};
  es.forEach(function(e,i){if(e)add({k:'out',e:e.id,ax:i%2?'v':'h'},0);});SK.solve(S);
  var W=es[0]||es[2],H=es[1]||es[3];if(!isNaN(w)&&W)add({k:'len',e:W.id},Math.abs(w));if(!isNaN(h)&&H)add({k:'len',e:H.id},Math.abs(h));draw=null;closePop();tool='sel';fit();render();}
 /* ---- edit a size on the drawing ---- */
 /* Убрать размер: справочный — совсем, поставленный — становится вычисленным; угол — с чертежа. */
 function forget(l){if(l.d&&l.d.k==='hd'){var hh=shapeHoleById(S,l.d.hole.h);if(hh&&l.d.hole.k>=0)holeDimDrop(hh,l.d.hole);return;}var key=l.ang?l.c.key:l.d;if(l.ang&&!l.c.drv)setAng([l.c.w],false);else if(!l.ang&&isRef(l.d))hideRef(l.d);else{if(l.ang){S.A=S.A||{};delete S.A[l.c.w];}drop(key);}}
 function editLabel(l){
  var t,fn;if(l.d&&l.d.k==='hd')return holeDimEdit(l);
  if(l.corner){return cornerPop(l.corner);}
  if(l.ang){t=l.c.v.toFixed(2);fn=function(v){return setCorner(l.c,Math.abs(v));};}
  else{var d=l.d,m=SK.measure(S,d);if(d.k==='ang'){t=m.toFixed(2);fn=function(v){return apply(d,Math.abs(v));};}else if(d.k==='inc'){t=incOf(side(d.e)).toFixed(2);fn=function(v){if(v<0||v>90)return toast('0 – 90°');apply(d,incTo(side(d.e),v));};}else{if((d.k==='len'||d.k==='run'||d.k==='rise'||d.k==='rad'||d.k==='out')&&side(d.e).lock)return toast('Locked');t=numT(d);fn=function(v,raw){if(d.k==='out'){var base=SK.measure(S,d);if(v>=0&&base<0)v=-v;else if(raw[0]==='-')v=base<0?Math.abs(v):-Math.abs(v);}if(d.k!=='out')v=(m<0?-1:1)*Math.abs(v);return apply(d,v);};}}
  var oo=!l.ang&&l.d.k==='out',sg=oo?(SK.measure(S,l.d)<0?-1:1):1,gl=function(){return l.d.ax==='h'?(sg>0?'↑':'↓'):(sg>0?'→':'←');};if(oo)fn=function(v){return apply(l.d,sg*Math.abs(v));};
  var key=l.ang?l.c.key:l.d,sg0=sg,fin=function(raw,away){if(raw===t&&sg===sg0){closePop();return true;}if(raw===''){closePop();forget(l);return true;}var v=l.ang?SK.parse(raw):l.d.k==='inc'?parseInc(raw):parseU(raw);if(isNaN(v)||(!oo&&!(l.d&&(l.d.k==='dx'||l.d.k==='dy'||l.d.k==='inc'))&&Math.abs(v)<1/64)){if(away){closePop();toast('Not a size');}else{complain(i,'Not a size');i.select();}return false;}closePop();fn(v,raw);return true;};
  closePop();var el=document.createElement('div');el.className='pop';el.style.width=oo?'150px':'130px';el.style.left=Math.max(4,l.x-65)+'px';el.style.top=Math.max(4,l.y-20)+'px';el.innerHTML='<div class="r" style="margin:0"><input data-sk="q-edit" value="'+esc(t)+'" autocomplete="off" style="width:100%">'+(oo?'<button class="ar" data-sk="q-flip" type="button">'+gl()+'</button>':'')+'</div>';$('cv').appendChild(el);pop=el;keepIn(el);el._away=function(){fin(i.value.trim(),true);};var i=$('q-edit');if(oo){$('q-flip').addEventListener('click',function(){sg=-sg;this.textContent=gl();i.focus();});i.addEventListener('keydown',function(ev){var k={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1}[ev.key],vv=ev.key==='ArrowUp'||ev.key==='ArrowDown';if(!k||(l.d.ax==='h')!==vv)return;ev.preventDefault();sg=k;$('q-flip').textContent=gl();});}setTimeout(function(){i.focus();i.select();},0);
  /* Delete при выделенном числе — размер уходит (владелец, 04.12.2026: «хотел удалить, нажав Delete, — не получилось»). */
  i.addEventListener('keydown',function(ev){if(ev.key==='Delete'&&(i.value===''||i.selectionStart===0&&i.selectionEnd===i.value.length)){ev.preventDefault();ev.stopPropagation();return fin('');}if((ev.metaKey||ev.ctrlKey)&&ev.code==='KeyZ'&&i.value===t){ev.preventDefault();ev.stopPropagation();closePop();return undo();}ev.stopPropagation();if(ev.key==='Tab')ev.preventDefault();if(ev.key==='Escape'){closePop();return;}if(ev.key!=='Enter')return;var raw=i.value.trim();fin(raw);});
 }
 var lastR=1,lastC=1;
 function cornerPreview(pid){if(S.V[pid])return '';var g=legs(pid);if(g.es.length!==2||g.es.some(function(e){return e.t!=='line';}))return '';
  var W=sp(pid),u=g.es.map(function(e){var O=sp(e.a===pid?e.b:e.a),l=Math.hypot(O[0]-W[0],O[1]-W[1]);return l>1?{x:(O[0]-W[0])/l,y:(O[1]-W[1])/l,l:l}:null;});if(!u[0]||!u[1])return '';
  var th=Math.acos(Math.max(-1,Math.min(1,u[0].x*u[1].x+u[0].y*u[1].y)));if(th<.02||th>Math.PI-.02)return '';
  var r=(tool==='cham'?lastC:lastR)*view.s,t=tool==='cham'?r:r/Math.tan(th/2);if(t>Math.min(u[0].l,u[1].l)-1)return '';
  var T1=[W[0]+u[0].x*t,W[1]+u[0].y*t],T2=[W[0]+u[1].x*t,W[1]+u[1].y*t],ln='<path d="M'+W[0]+' '+W[1]+'L'+T1[0]+' '+T1[1]+'M'+W[0]+' '+W[1]+'L'+T2[0]+' '+T2[1]+'" stroke="var(--surface)" stroke-width="5"/>';
  if(tool==='cham')return ln+'<path d="M'+T1[0]+' '+T1[1]+'L'+T2[0]+' '+T2[1]+'" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>';
  var bx=u[0].x+u[1].x,by=u[0].y+u[1].y,bl=Math.hypot(bx,by)||1,k=r/Math.sin(th/2),C=[W[0]+bx/bl*k,W[1]+by/bl*k],sw=(T1[0]-C[0])*(T2[1]-C[1])-(T1[1]-C[1])*(T2[0]-C[0])>0?1:0;
  return ln+'<path d="M'+T1[0]+' '+T1[1]+'A'+r+' '+r+' 0 0 '+sw+' '+T2[0]+' '+T2[1]+'" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>';}
 function cornerPop(pid){
  var L=SK.loop(S),k=L?L.findIndex(function(o){return o.from===pid;}):-1,es=SK.at(S,pid).filter(function(e){return !e.c;}),ok=k>=0?L[k].e.t==='line'&&L[(k-1+L.length)%L.length].e.t==='line':es.length===2&&es[0].t==='line'&&es[1].t==='line';
  if(!ok)return toast('Straight corner only');var f=S.V[pid]||{},was=S.V[pid],ch=tool==='cham'||f.c1,q=sp(pid),g=legs(pid);
  var read=function(){var v;if(ch){var a=val('q-c1'),b=val('q-c2');if($('q-c2').value.trim()==='')b=a;v=a>0&&b>0?{c1:a,c2:b,e1:g.es[0].id}:null;}else{var r=val('q-r');v=r>0?{r:r}:null;}return v;},put=function(v){if(v)S.V[pid]=v;else delete S.V[pid];},fits=function(){var c=SK.facts(S);return !c||!c.bad.length;};
  smallPop(ch?g.nm.map(function(n,i){return '<div class="r"><span style="width:58px">'+n+'</span><input data-sk="q-c'+(i+1)+'"'+(i?' placeholder="same"':'')+' value="'+(f.c1?numU(legVal(pid,g.es[i]),1):i?'':numU(lastC,1))+'" autocomplete="off"></div>';}).join(''):'<div class="r"><span>Radius</span><input data-sk="q-r" value="'+numU(f.r||lastR,1)+'" autocomplete="off"></div>',
   function(){var v=read(),z=$('q-c1')||$('q-r');if(!v){if(z&&val(z.dataset.sk)===0){put(null);paint();}return;}var old=S.V[pid];put(v);if(!fits())put(old);paint();},
   /* 0 или пусто — скругление или срез уходит, угол острый (владелец 18.12.2026: «радиус убрать не получается») */
   function(){var i0=$('q-c1')||$('q-r');if(badField(pop))return;var v=read(),empty=i0.value.trim()===''||val(i0.dataset.sk)===0;put(was);if(!empty&&!v)return complain(i0,'Not a size');if(!v&&!was){closePop();return render();}push();put(v);if(v&&!fits()){back();complain(i0,'Does not fit this corner');i0.select();return paint();}if(v){if(v.r)lastR=v.r;if(v.c1)lastC=v.c1;}pop._off=null;closePop();render();});
  pop._off=function(){put(was);paint();};if(!was)pop.dispatchEvent(new Event('input'));
  pop.style.left=(q[0]+(q[0]>$('cv').clientWidth/2?-276:80))+'px';pop.style.top=(q[1]+(q[1]>$('cv').clientHeight/2?-130:50))+'px';keepIn(pop);
 }
 /* ---- Size tool ---- */
 function sizePop(m,kinds){
  closePop();var el=document.createElement('div');el.className='pop ask';el.style.width='196px';el.style.left=Math.max(6,Math.min(m[0]+10,$('cv').clientWidth-206))+'px';el.style.top=Math.max(6,m[1]+8)+'px';
  el.innerHTML=kinds.map(function(k,i){return '<div class="r"><span style="width:66px">'+k.name+'</span><input data-i="'+i+'" placeholder="'+k.show+'"></div>';}).join('');$('cv').appendChild(el);pop=el;keepIn(el);setTimeout(function(){var i=el.querySelector('input');if(i&&pop===el)i.focus();},0);
  el.addEventListener('keydown',function(ev){if(popKey(ev))return;ev.stopPropagation();if(ev.key==='Escape'){dimPick=[];closePop();return render();}if(ev.key!=='Enter')return;var k=kinds[+ev.target.dataset.i],raw=ev.target.value.trim(),v=k.inc?parseInc(raw):parseU(raw);if(raw!==''&&(isNaN(v)||(!k.zero&&Math.abs(v)<1/64)))return complain(ev.target,'Not a size');dimPick=[];closePop();if(isNaN(v))return k.d?showRef(k.d):render();k.go(v,raw);});
 }
 /* like Fusion: a line shows its length; point – point the way the mouse goes (straight ↔ ↕ or direct); line – line the angle; a click puts the size there */
 var dimKeep=null,dimNow=null;
 function dimBack(){if(dimKeep){var z=JSON.parse(dimKeep);S.R=z.R;S.L=z.L;}}
 function dimStop(){dimBack();dimKeep=null;dimNow=null;dimPick=[];if(dimHole){var z=dimHole.keep&&JSON.parse(dimHole.keep);if(z){if(z.L)S.L=z.L;else delete S.L;}dimHole=null;}}
 function dimKey(m){
  var a=dimPick[0],b=dimPick[1],sa=side(a),sb=side(b),zone=function(A,B){var x=m[0]>Math.min(A[0],B[0])&&m[0]<Math.max(A[0],B[0]),y=m[1]>Math.min(A[1],B[1])&&m[1]<Math.max(A[1],B[1]);return x&&!y?'h':y&&!x?'v':'';},z;
  if(!b){if(!sa||sa.t!=='line')return null;var p=pt(sa.a),q=pt(sa.b);if(nearAx(sa)||Math.abs(p.x-q.x)<1e-6||Math.abs(p.y-q.y)<1e-6)return lenKey(sa);z=zone(sp(sa.a),sp(sa.b));return z?{k:'run',e:a,ax:z}:{k:'len',e:a};}
  if(!sa&&!sb){var P=pt(a),Q=pt(b);z=zone(sp(a),sp(b));if(Math.abs(P.x-Q.x)<1e-6||Math.abs(P.y-Q.y)<1e-6)z='';var k=z==='h'?'dx':z==='v'?'dy':'dist',r={k:k,p:b,q:a};return dimOf(r)||isRef(r)?r:{k:k,p:a,q:b};}
  if(sa&&sb){var g=lineAng(a,b),z2=g&&Object.assign({},g,{e:g.f,f:g.e});if(g)return z2&&(dimOf(z2)||isRef(z2))?dimOf(z2)||(S.R||[]).filter(function(x){return SK.same(x,z2);})[0]:g;}
  return sa?{k:'pl',e:a,p:sb?sb.a:b}:{k:'pl',e:b,p:a};
 }
 function dimShow(m){
  dimBack();var d=dimKey(m);dimNow=d;if(!d)return paint();var x=dimOf(d);
  if(!((d.k==='len'||d.k==='run')&&SK.same(d,lenKey(side(d.e))))&&!(x&&!x.hid)&&!isRef(d))S.R=(S.R||[]).concat([d]);
  var key=dkey(d),mv=function(){var l=labels.filter(function(q){return q.key===key;})[0];if(!l||!l.n)return;var dx=(m[0]-l.x)/view.s,dy=(m[1]-l.y)/view.s,o=S.L[key],t=o.t+dx*l.u[0]+dy*l.u[1];S.L[key]={o:o.o+dx*l.n[0]+dy*l.n[1],t:t,d:1};};
  S.L=Object.assign({},S.L||{});if(d.k==='ang'){var G=angGeo(d),r=G&&Math.hypot(m[0]-G.I[0],m[1]-G.I[1])-16,th=G&&Math.atan2(m[1]-G.I[1],m[0]-G.I[0])-G.bis;if(G)S.L[key]={o:(r-G.r0)/view.s,t:Math.atan2(Math.sin(th),Math.cos(th))*G.r0/view.s,d:1};return paint();}
  S.L[key]={o:0,t:0,d:1};paint(true);mv();paint(true);mv();
  var w=dimSpan(d);if(w&&Math.abs(S.L[key].t)*view.s<w/2)S.L[key].t=0;if(d.k==='dist'&&Math.abs(S.L[key].o)*view.s<24)S.L[key].o=0;paint();
 }
 function dimSpan(d){var A,B;if(d.e&&d.k!=='pl'){var e=side(d.e);A=sp(e.a);B=sp(e.b);}else if(d.p&&d.q){A=sp(d.p);B=sp(d.q);}else return 0;var x=Math.abs(A[0]-B[0]),y=Math.abs(A[1]-B[1]);return d.k==='dx'||d.ax==='h'?x:d.k==='dy'||d.ax==='v'?y:Math.hypot(x,y);}
 function dimPut(m){
  dimShow(m);var d=dimNow;if(!d){dimStop();return render();}
  var key=dkey(d),l;hist.push(dimKeep);fut=[];dimKeep=null;dimNow=null;dimPick=[];hover=null;render();l=labels.filter(function(q){return q.key===key;})[0];if(l&&!(d.e&&side(d.e).lock))editLabel(l);
 }
 function dimClick(h,m){
  /* отверстие в D: первое или второе, другое — сторона, угол, середина стороны или отверстие; третий щелчок — место числа */
  if(dimHole){if(dimHole.d)return holeDimPut(m);var hh=shapeHoleById(S,dimHole.h),rf=hh&&holeRefAt(m,hh);if(!rf){dimHole=null;return render();}if(rf.err)return toast(rf.err);return holeDimStart(hh,rf,m);}
  var ho=!(h&&h.p)&&holeAt(m);
  if(ho&&dimPick.length===1){var f0=dimPick[0],r0=pt(f0)?{t:'p',r:f0}:shapeHoleLine(S,f0)?{t:'e',r:f0}:null;dimStop();if(!r0){render();return toast('Pick a straight side');}return holeDimStart(ho,r0,m);}
  if(ho&&!dimPick.length){dimHole={h:ho.id};selHole=ho.id;toast('Tap a side, a corner or a hole');return render();}
  var id=h&&(h.p||h.e),e=id&&side(id),mk=function(d,n){return {name:n,d:d,show:numT(d),go:function(v){apply(d,(SK.measure(S,d)<0?-1:1)*Math.abs(v));}};};
  if(!dimPick.length){if(!id)return render();if(e&&e.t==='spl')return toast('Not for a spline');dimKeep=JSON.stringify(S);dimPick=[id];if(e&&e.t==='arc'){sizePop(m,[mk({k:'len',e:id},'Chord'),mk({k:'rise',e:id},'Rise'),mk({k:'rad',e:id},'Radius')]);return paint();}return dimShow(m);}
  var sa=side(dimPick[0]);
  if(dimPick.length===1&&id&&id!==dimPick[0]&&!(sa&&!e&&(sa.a===id||sa.b===id))&&!(e&&!sa&&(e.a===dimPick[0]||e.b===dimPick[0]))){
   if(sa&&e){if(e.t==='spl'||sa.t==='arc'&&e.t==='arc'){dimStop();return render();}
    if(sa.t!==e.t){var ln=sa.t==='arc'?e:sa,ar=ln===e?sa:e;dimStop();return sizePop(m,[mk({k:'ov',e:ln.id,f:ar.id},'To the top')]);}
    var w=[sa.a,sa.b].filter(function(p){return p===e.a||p===e.b;})[0];
    if(w){dimStop();var c=cornerAt(w);if(!c)return toast('Straight corner only');if(!angOn(c))setAng([w],true);else render();var l=labels.filter(function(q){return q.ang&&q.c.w===w;})[0];if(l)editLabel(l);return;}}
   else if((sa||e)&&(sa||e).t!=='line'){dimStop();return render();}
   dimPick.push(id);return dimShow(m);}
  dimPut(m);
 }
 /* ---- right click ---- */
 function menu(m){
  var h=hit(m),it=[],ho=!(h&&(h.p||h.l))&&holeAt(m);if(!h&&!ho)return;
  if(ho){it.push(['Change Ø','',function(){holeClick(m);}],['Remove hole','Del',function(){holeDrop(ho);}]);}
  else if(h.l&&h.l.d&&h.l.d.k==='hd'){var lh=h.l;it.push(['Change size','',function(){editLabel(lh);}],['Remove size','Del',function(){forget(lh);}]);}
  else if(h.l&&h.l.par){it.push(['Not parallel','',function(){unPar(h.l.par.e,h.l.par.f);}]);}
  else if(h.l){var l=h.l;it.push(['Change size','',function(){editLabel(l);}]);if(l.corner&&S.V[l.corner]){var lc=l.corner;it.push([S.V[lc].r?'Remove radius':'Remove chamfer','Del',function(){push();delete S.V[lc];render();}]);}if(!l.ang&&l.d&&(l.d.k==='len'||l.d.k==='run')&&SK.same(l.d,lenKey(side(l.d.e)))&&!side(l.d.e).lock)modes(side(l.d.e)).forEach(function(q){var e=side(l.d.e);if(q!==(e.m||''))it.push([MN[q],'',function(){setMode(e,q);}]);});if(!l.ang&&l.d&&isRef(l.d))it.push(['Hide','',function(){hideRef(l.d);}]);if(S.L&&S.L[l.key])it.push(['Put back','',function(){push();delete S.L[l.key];render();}]);if(l.ang)it.push(['Hide angle','',function(){setAng([l.c.w],false);}]);var key=l.ang?l.c.key:l.d;if(key&&SK.find(S,key))it.push(['Make calculated','',function(){drop(key);}]);}
  else if(h.p){only(h.p);var hp0=h.p;it.push(['Radius','F',function(){tool='rad';cornerPop(h.p);tool='sel';}],['Chamfer','C',function(){tool='cham';cornerPop(h.p);tool='sel';}]);if(S.V[hp0])it.push([S.V[hp0].r?'Remove radius':'Remove chamfer','',function(){push();delete S.V[hp0];render();}]);it.push(['Delete','Del',function(){delIds([h.p]);}]);if(S.D.some(function(d){return d.k==='mid'&&d.p===hp0;}))it.push(['Not in the middle','',function(){push();S.D=S.D.filter(function(d){return !(d.k==='mid'&&d.p===hp0);});render();}]);}
  else if(h.e){var e=side(h.e),ids=sel[h.e]?selIds():[h.e];if(!sel[h.e])only(h.e);it.push([e.lock?'Unlock':'Lock','K',function(){lock(ids);}],['Offset','O',function(){tool='off';sel={};startOffset(m);}]);if(e.t==='line'&&!e.lock)it.push(['Break here','B',function(){push();var mp=SK.split(S,h.e,h.t);if(mp)only(mp.id);render();}]);if(e.t!=='line'&&!e.lock)it.push(['Make straight','H',function(){straight([e.id]);}]);if(e.t==='line'&&!e.lock){var tl=incOf(e),mk2=function(x,key){if(!(dimOf({k:'out',e:e.id,ax:x})&&Math.abs(SK.measure(S,{k:'out',e:e.id,ax:x}))<1e-9))it.push([x==='h'?'Make level':'Make plumb',key,function(){straight([e.id],x);}]);};var nx=SK.axis(S,e);mk2(nx,'H');if(tl>=30&&tl<=60)mk2(nx==='h'?'v':'h','');}if(e.t==='line'&&!e.lock&&!slanted(e)){var oe=endOf(e,SK.axis(S,e)),op={top:'bottom',bottom:'top',left:'right',right:'left'}[oe];it.push(['Out at the '+op,'',function(){push();SK.turn(S,e.id);render();}]);}if(e.t!=='spl'&&!e.lock)modes(e).forEach(function(q){if(q!==(e.m||''))it.push(['Size: '+MN[q].toLowerCase(),'',function(){setMode(e,q);}]);});if(e.t==='line'&&!e.lock){it.push(['Extend','E',function(){push();var xr=SK.extend(S,h.e,h.t);if(!xr){back();toast('No line ahead');}fitIf();render();}],['Parallel to…','P',function(){sel={};tool='par';lastTool='par';dimPick=[h.e];render();}]);parsOf(h.e).forEach(function(d){var o=d.e===h.e?d.f:d.e;it.push(['Not parallel to '+(numOf(o)||'line'),'',function(){unPar(d.e,d.f);}]);});}it.push([e.c?'Outline line':'Helper line','X',function(){helper(ids);}],['Delete','Del',function(){delIds(ids);}]);}
  render();closePop();var el=document.createElement('div');el.className='pop menu';el.style.left=Math.min(m[0],$('cv').clientWidth-192)+'px';el.style.top=Math.min(m[1],$('cv').clientHeight-it.length*33-14)+'px';el.innerHTML=it.map(function(q,i){return '<button data-i="'+i+'"><span>'+q[0]+'</span><kbd>'+q[1]+'</kbd></button>';}).join('');el.addEventListener('click',function(ev){var b=ev.target.closest('button');if(!b)return;closePop();it[+b.dataset.i][2]();});$('cv').appendChild(el);pop=el;keepIn(el);
 }
 /* ---- mouse ---- */
 var svg=$('svg');
 function pos(ev){var r=$('cv').getBoundingClientRect();return [ev.clientX-r.left,ev.clientY-r.top];}
 function boxPick(){var x0=Math.min(box.a[0],box.b[0]),x1=Math.max(box.a[0],box.b[0]),y0=Math.min(box.a[1],box.b[1]),y1=Math.max(box.a[1],box.b[1]),inb=function(q){return q[0]>=x0&&q[0]<=x1&&q[1]>=y0&&q[1]<=y1;},o=Object.assign({},box.add);
  S.E.forEach(function(e){var P=scr(SK.sidePts(DS,e,e.a,40));for(var i=0;i<P.length-1;i++)for(var k=0;k<=24;k++){if(inb([P[i][0]+(P[i+1][0]-P[i][0])*k/24,P[i][1]+(P[i+1][1]-P[i][1])*k/24])){o[e.id]=1;return;}}});(S.H||[]).forEach(function(h){if(inb([X(h.x),Y(h.y)]))o[h.id]=1;});sel=o;}
 svg.addEventListener('pointerdown',function(ev){
  moveNow();var m=pos(ev);mouse=m;if(document.activeElement&&document.activeElement.closest('[data-sk="tbl"],[data-sk="sb"]'))document.activeElement.blur();
  if(ev.button===1||ev.button===2||ev.altKey||space){drag={pan:m,x:view.x,y:view.y,rc:ev.button===2,ev:m};svg.setPointerCapture(ev.pointerId);return;}
  if(draw){ev.preventDefault();
   if(draw.kind==='line'&&draw.parPick){var hp=hitSide(m,10);if(!hp||side(hp.e).t!=='line')return toast('Click a straight line');draw.parPick=false;draw.parTo=hp.e;if($('q-ang'))$('q-ang').value='';if($('q-out'))$('q-out').value='';draw.mouse=snap(basePt(),draw.at?pen():m,false);calc();render();return;}
   if(draw.kind==='line'){
    if(draw.at){/* go on from the held line */
     var tip=near(m,tipAt(),6),v0=[view.s,view.x,view.y].join();placeLine();
     if(!draw||draw.at)return;if(tip||[view.s,view.x,view.y].join()!==v0)return hold(ev,m);
    }
    if(!park(m,ev.shiftKey))hold(ev,m);return;}
   if(draw.kind==='spl')return clickSpline(m,ev.shiftKey);
   if(draw.kind==='off'){moveOffset(m);placeOffset();return;}
   if(draw.kind==='arc'){if(!draw.end){var w0=snap(startPt(),m,ev.shiftKey);draw.end={x:w0.x,y:w0.y,onE:w0.onE,mid:w0.mid};if(w0.pid)draw.endId=w0.pid;smallPop('<div class="r"><span>Rise</span><input data-sk="q-rise" autocomplete="off"></div><div class="r"><span>Radius</span><input data-sk="q-rad" autocomplete="off"></div>',function(){arcCalc();paintOv();},placeArc);draw.mw=world(m);arcCalc();posPop(m);paint();}else{draw.mw=world(m);placeArc();}return;}
   if(draw.kind==='rect'){if(draw.at)placeRect();else if(!park(m))hold(ev,m);return;}
  }
  var h=hit(m,{noLab:/^(line|arc|spl|rect|off|trim|ext|par|split|rad|cham|hole)$/.test(tool)||(tool==='dim'&&(dimPick.length||dimHole))});
  if(pop){if(pop._away){pop._away();h=hit(m,{noLab:/^(line|arc|spl|rect|off|trim|ext|par|split|rad|cham|hole)$/.test(tool)||(tool==='dim'&&(dimPick.length||dimHole))});if(pop)return;}else closePop();}
  /* пустой лист с отверстиями: Select берёт отверстие, щелчок мимо — линия, как на пустом (03.12.2026) */
  if(tool==='sel'&&!S.E.length&&!holeAt(m))tool='line';
  if(tool==='line'){ev.preventDefault();draw=begin('line',m,ev.shiftKey);linePop();posStart();hold(ev,m);return render();}
  if(tool==='arc'){ev.preventDefault();draw=begin('arc',m,ev.shiftKey);return render();}
  if(tool==='spl'){ev.preventDefault();return clickSpline(m,ev.shiftKey);}
  if(tool==='rect'){ev.preventDefault();var w2=snap(null,m,ev.shiftKey);if(!S.P.length&&!(S.H||[]).length){view.x=m[0];view.y=m[1];w2={x:0,y:0};}draw={kind:'rect',x:w2.x,y:w2.y};smallPop('<div class="r"><span>Width</span><input data-sk="q-w" autocomplete="off"></div><div class="r"><span>Height</span><input data-sk="q-h" autocomplete="off"></div>',function(){rectCalc();paintOv();},placeRect);posStart();hold(ev,m);return render();}
  if(tool==='hole'){ev.preventDefault();return holeClick(m);}
  if(tool==='off'){ev.preventDefault();return startOffset(m);}
  if(tool==='trim'){var tc=cornerHit(m);if(tc){push();delete S.V[tc.p];hover=null;return render();}if(h&&h.e){if(side(h.e).lock)return toast('Locked');push();SK.trim(S,h.e,h.t);cornerTidy();hover=null;render();}return;}
  if(tool==='ext'){h=extHit(m);if(h){if(side(h.e).lock)return toast('Locked');if(side(h.e).t==='spl')return toast('Drag the end of a spline');push();var xr=SK.extend(S,h.e,h.t);if(!xr){var far=SK.reach(S,h.e,h.t);back();toast(far?noFit():'No line ahead');}else if(xr.drop)toast('Length is calculated now');hover=null;fitIf();render();}return;}
  if(tool==='par'){if(h&&h.e){if(side(h.e).t!=='line')return toast('Straight lines only');if(!dimPick.length){dimPick=[h.e];return paint();}var p0=dimPick[0];dimPick=[];if(p0!==h.e)doPar(p0,h.e);render();}else{dimPick=[];render();}return;}
  if(tool==='split'){if(h&&h.e){if(side(h.e).lock)return toast('Locked');push();var mp=SK.split(S,h.e,h.t);if(!mp){hist.pop();toast('Straight lines only');}else{only(mp.id);tool='sel';}}return render();}
  if(tool==='rad'||tool==='cham'){if(h&&h.p){ev.preventDefault();cornerPop(h.p);}return;}
  if(tool==='dim'&&!(h&&h.l)){ev.preventDefault();return dimClick(h,m);}
  if(tool==='sel'&&!(h&&(h.p||h.l))&&holeAt(m)){ev.preventDefault();return holeClick(m);}
  if(h&&h.l&&h.l.par){sel={};sel[h.l.par.e]=1;sel[h.l.par.f]=1;return render();}
  if(h&&h.l){ev.preventDefault();drag={lab:h.l,m:m,keep:JSON.stringify(S),from:Object.assign({},place(h.l.key))};svg.setPointerCapture(ev.pointerId);return;}
  var add=ev.shiftKey||ev.metaKey||ev.ctrlKey,id=h?(h.p||h.e):null;
  if(id){if(add){if(sel[id])delete sel[id];else sel[id]=1;render();return;}if(!sel[id])only(id);
   if(h.p)drag={p:h.p,m:m,x:pt(h.p).x,y:pt(h.p).y,keep:JSON.stringify(S),can:canMove(h.p)};
   else{var es=selIds().filter(side),ids={};if(es.indexOf(h.e)<0)es=[h.e];es.forEach(function(i){var e=side(i);[e.a,e.b].concat(e.via||[]).forEach(function(q){ids[q]=[pt(q).x,pt(q).y];});});drag={s:h.e,es:es,ids:ids,m:m,keep:JSON.stringify(S),can:(function(free){return Object.keys(ids).some(function(q){return canMove(q,free);});})(SK.state(S).free)};}
   svg.setPointerCapture(ev.pointerId);render();return;}
  if(!add){sel={};selHole=null;}box={a:m,b:m,add:add?Object.assign({},sel):{}};svg.setPointerCapture(ev.pointerId);render();
 });
 /* one move per frame, however often the mouse reports */
 var moveEv=null,frame=0;
 function nextFrame(){if(!frame)frame=requestAnimationFrame(function(){frame=0;if(!root.isConnected)return;if(viewNew){viewNew=false;paint();}moveNow();});}
 function moveNow(){var ev=moveEv;moveEv=null;if(!ev)return;smooth=true;try{move(ev);}finally{smooth=false;}}
 svg.addEventListener('pointermove',function(ev){moveEv=ev;nextFrame();});
 function move(ev){
  var m=pos(ev);mouse=m;var xy=$('xy');if(xy&&S.P.length){var w0=world(m),o=S.P[0];xy.textContent='X '+fracU(w0.x-o.x)+'  Y '+fracU(w0.y-o.y);}
  if(box){box.b=m;var was=selIds().join();boxPick();if(selIds().join()===was)return paintOv();paint();tableSel();return;}
  if(drag&&drag.pan){if(Math.hypot(m[0]-drag.pan[0],m[1]-drag.pan[1])>3)drag.moved=true;view.x=drag.x+m[0]-drag.pan[0];view.y=drag.y+m[1]-drag.pan[1];return paint();}
  if(drag&&!drag.moved&&Math.hypot(m[0]-drag.m[0],m[1]-drag.m[1])<4)return;
  if(drag&&drag.lab){drag.moved=true;var l=drag.lab,dx=(m[0]-drag.m[0])/view.s,dy=(m[1]-drag.m[1])/view.s,f=drag.from;S.L=S.L||{};S.L[l.key]=l.n?Object.assign({o:(f.o||0)+dx*l.n[0]+dy*l.n[1],t:(f.t||0)+dx*l.u[0]+dy*l.u[1]},f.d?{d:1}:{}):{x:(f.x||0)+dx,y:(f.y||0)+dy};return paint();}
  if(drag&&drag.p){drag.moved=true;var own=SK.uses(S,drag.p).map(function(e){return e.id;}).concat(S.D.filter(function(d){return d.k==='on'&&d.p===drag.p;}).map(function(d){return d.e;}));
   drag.target=ev.shiftKey?null:magnetAt(m,[drag.p],own);if(drag.target&&drag.target.p&&!vis[drag.target.p])drag.target=null;
   if(!drag.can){drag.ghost=true;return paint();}
   var rd=ev.shiftKey?function(v){return v;}:nice,to=drag.target?(drag.target.p?[pt(drag.target.p).x,pt(drag.target.p).y]:[drag.target.x,drag.target.y]):[rd(drag.x+(m[0]-drag.m[0])/view.s),rd(drag.y-(m[1]-drag.m[1])/view.s)],k={};k[drag.p]=to;SK.drag(S,k);paint();table();status();return;}
  if(drag&&drag.s){drag.moved=true;if(!drag.can){if(!drag.told){drag.told=1;toast(side(drag.s).lock?'Locked':'All sizes are set. Clear one to move it');}return;}
   var rd2=ev.shiftKey?function(v){return v;}:nice,ddx=rd2((m[0]-drag.m[0])/view.s),ddy=-rd2((m[1]-drag.m[1])/view.s),ids=Object.keys(drag.ids),best=null;S0=JSON.parse(drag.keep);S.P.forEach(function(p){var q=S0.P.filter(function(z){return z.id===p.id;})[0];if(q){p.x=q.x;p.y=q.y;}});S.E.forEach(function(e){var q=S0.E.filter(function(z){return z.id===e.id;})[0];if(q&&q.h!=null)e.h=q.h;});buildDisp();
   if(!ev.shiftKey)ids.forEach(function(i){if(SK.uses(S,i).some(function(e){return drag.es.indexOf(e.id)<0;}))return;var q=[X(drag.ids[i][0]+ddx),Y(drag.ids[i][1]+ddy)],t=magnetAt(q,ids,drag.es);if(t){var T=t.p?pt(t.p):t,d=Math.hypot(X(T.x)-q[0],Y(T.y)-q[1]);if(!best||d<best.d||(t.p&&!best.t.p))best={d:d,t:t,i:i,dx:T.x-drag.ids[i][0],dy:T.y-drag.ids[i][1]};}});
   drag.target=best&&best.t;if(best){ddx=best.dx;ddy=best.dy;}
   var k2={};ids.forEach(function(i){k2[i]=[drag.ids[i][0]+ddx,drag.ids[i][1]+ddy];});SK.drag(S,k2);paint();table();status();return;}
  if(draw){
   if(draw.at){if(draw.kind==='line'){var keep=draw.parTo;draw.parTo=null;draw.next=near(m,tipAt(),6)?null:snap(draw.cur,m,ev.shiftKey);draw.parTo=keep;paintOv();}return;}
   if(draw.kind==='line'){draw.shift=ev.shiftKey;draw.mouse=snap(basePt(),m,ev.shiftKey);calc();posStart();return paintOv();}
   if(draw.kind==='spl'){var sq=splinePt(m,ev.shiftKey);draw.cur=sq.id?{x:pt(sq.id).x,y:pt(sq.id).y}:sq;draw.mag=sq.id?{p:sq.id}:sq.e?{e:sq.e}:null;return paintOv();}
   if(draw.kind==='off'){moveOffset(m);return paintOv();}
   if(draw.kind==='arc'){if(draw.end){draw.mw=world(m);arcCalc();}else{var q=snap(startPt(),m,ev.shiftKey);draw.cur={x:q.x,y:q.y};draw.mag=q.pid?{p:q.pid}:q.onE?{e:q.onE}:null;}return paintOv();}
   if(draw.kind==='rect'){draw.mw=world(m);rectCalc();posStart();return paintOv();}
  }
  if(tool==='dim'&&dimHole&&dimHole.d&&!pop){svg.style.cursor='crosshair';return holeDimShow(m);}
  if(tool==='dim'&&dimKeep&&!pop){hover=hit(m,{noLab:true});svg.style.cursor='crosshair';return dimShow(m);}
  var h=tool==='ext'?extHit(m):hit(m,{noLab:/^(line|arc|spl|off|trim|par|split)$/.test(tool)}),k=h?(h.p||h.e||'l'):'',o2=hover?(hover.p||hover.e||'l'):'',hh=!h&&!draw&&/^(sel|dim)$/.test(tool)?holeAt(m):null;hh=hh?hh.id:null;svg.style.cursor=space?'grab':/^(line|arc|rect|spl)$/.test(tool)?'crosshair':h&&h.l?'move':h||hh?'pointer':'default';if(k!==o2||hh!==hoverHole||tool==='trim'||tool==='ext'){hover=h;hoverHole=hh;paintOv();}
 }
 var S0;
 function tableSel(){root.querySelectorAll('[data-sk="tbl"] tr[data-e]').forEach(function(r){r.classList.toggle('sel',!!sel[r.dataset.e]);});}
 /* pressed and dragged to the end is the same as two clicks */
 function hold(ev,m){if(draw)draw.press=m;svg.setPointerCapture(ev.pointerId);}
 svg.addEventListener('pointerup',function(ev){
  if(draw&&draw.press){var pm=draw.press,um=pos(ev);draw.press=null;moveNow();if(!draw.at&&!near(pm,um,12))park(um,ev.shiftKey);return;}
  moveNow();if(drag&&drag.moved&&(drag.p||drag.s))move(ev);
  var d=drag;drag=null;
  if(box){box=null;return render();}
  if(d&&!d.moved&&(d.p||d.s))return paintOv();
  if(d&&d.pan){if(d.rc&&!d.moved){if(draw)return stopDraw();return menu(d.ev);}return paint();}
  if(d&&d.lab){if(!d.moved)return editLabel(d.lab);hist.push(d.keep);fut=[];return render();}
  if(d&&d.p&&d.moved){
   if(d.target){hist.push(d.keep);fut=[];sel={};return d.target.p?joinPts(d.p,d.target.p):touchPt(d.p,d.target.e);}
   if(!d.can){if(d.ghost)toast(SK.lockedPts(S)[d.p]?'Locked':'All sizes are set. Clear one to move it');}
   else if(d.keep!==JSON.stringify(S)){hist.push(d.keep);fut=[];fitIf();}}
  if(d&&d.s&&d.moved&&d.can&&d.keep!==JSON.stringify(S)){hist.push(d.keep);fut=[];
   if(d.target){var ids=Object.keys(d.ids),todo=[];ids.forEach(function(i){if(SK.uses(S,i).some(function(e){return d.es.indexOf(e.id)<0;}))return;var P=pt(i),q=S.P.filter(function(z){return ids.indexOf(z.id)<0&&vis[z.id]&&Math.hypot(z.x-P.x,z.y-P.y)<1e-4;})[0];if(q){todo.push(['p',i,q.id]);return;}S.E.forEach(function(e){if(d.es.indexOf(e.id)>=0||todo.some(function(t){return t[1]===i;}))return;var pr=SK.project(S,e,P.x,P.y);if(Math.abs(pr.d)<1e-4&&pr.t>0&&pr.t<1)todo.push(['e',i,e.id]);});});
    sel={};todo.slice(0,2).forEach(function(t){if(!pt(t[1]))return;if(t[0]==='p'&&pt(t[2]))joinPts(t[1],t[2]);else if(t[0]==='e')touchPt(t[1],t[2]);});if(todo.length)return;}
   fitIf();}
  render();
 });
 svg.addEventListener('dblclick',function(){if(draw&&draw.kind==='spl')endSpline(false);});
 svg.addEventListener('contextmenu',function(ev){ev.preventDefault();});
 $('cv').addEventListener('wheel',function(ev){ev.preventDefault();var m=pos(ev);if(!ev.ctrlKey&&(ev.shiftKey||Math.abs(ev.deltaX)>Math.abs(ev.deltaY))){view.x-=ev.deltaX||ev.deltaY;view.y-=ev.shiftKey?0:ev.deltaY;return zoomed();}var k=Math.exp(-ev.deltaY*(ev.ctrlKey?.01:.0016)),w=world(m);view.s=Math.max(.3,Math.min(400,view.s*k));view.x=m[0]-w.x*view.s;view.y=m[1]+w.y*view.s;zoomed();},{passive:false});
 var viewNew=false;
 function zoomed(){viewNew=true;nextFrame();}
 /* what a browser does once (a font for the signs, the size of the line window, compiling) is done before the first click,
    not in it; the font is usually found already, while the Shape window waited (shapeSketchWarmSoon) */
 function warm(){
  if(!root.isConnected||draw||drag||S.E.length)return;
  shapeSketchWarmGlyphs();
  [false,true].forEach(function(c){var el=document.createElement('div');el.className='pop live';el.style.visibility='hidden';el.innerHTML=lineHtml(c);$('cv').appendChild(el);popSize(el,'line');el.remove();});
  var real=S,t=SK.empty(),p=[[0,0],[9,0],[9,7],[0,7]].map(function(q){return SK.addPt(t,q[0],q[1]).id;}),e=p.map(function(q,i){return SK.addSide(t,q,p[(i+1)%4]).id;});
  SK.set(t,{k:'out',e:e[0],ax:'h'},0);SK.set(t,{k:'len',e:e[0]},8);S=t;KC={};KB=null;paint(true);rows();SK.facts(S);S=real;KC={};KB=null;paint(true);
 }
 function keys(ev){
  var inp=ev.target.closest&&ev.target.closest('input[type=text],input:not([type]),select'),cmd=ev.metaKey||ev.ctrlKey;
  if(cmd&&ev.code==='KeyZ'&&inp&&inp.tagName==='INPUT'&&!ev.shiftKey&&inp.closest('[data-sk="tbl"]')&&inp.value===inp._was){ev.preventDefault();editing=false;inp.blur();return undo();}
  if(cmd&&ev.code==='KeyZ'&&!inp){ev.preventDefault();return ev.shiftKey?redo():undo();}
  if(cmd&&ev.code==='KeyY'&&!inp){ev.preventDefault();return redo();}
  if(cmd&&ev.code==='KeyA'&&!inp){ev.preventDefault();return selAll();}
  if(inp||cmd)return;
  if(ev.code==='Space'){ev.preventDefault();space=true;return;}
  if(ev.key==='Escape'){if(!$('keys').hidden){$('keys').hidden=true;return;}if(draw)return stopDraw();dimStop();sel={};selHole=null;closePop();tool='sel';return render();}
  if(ev.key==='Delete'||ev.key==='Backspace'){ev.preventDefault();var under=!selIds().length&&mouse&&hit(mouse);if(under&&under.l){if(under.l.corner){if(!S.V[under.l.corner])return;push();delete S.V[under.l.corner];return render();}return forget(under.l);}var hu=!selIds().length&&mouse&&!(under&&under.p)&&holeAt(mouse);if(hu)return holeDrop(hu);return delIds(selIds());}
  if(ev.key==='Enter'){if(draw&&draw.kind==='spl')return endSpline(false);if(ev.target.tagName!=='BUTTON'){return act(lastTool);}return;}
  if(ev.key==='?'||(ev.code==='Slash'&&ev.shiftKey))return keysPane();
  if(ev.code==='KeyJ')return doJoin();if(ev.code==='KeyX')return helper(selIds());if(ev.code==='KeyH')return straight(selIds());if(ev.code==='KeyY')return;
  var t=TOOLS.filter(function(t){return t&&t[2]&&'Key'+t[2]===ev.code;})[0];if(t){if(t[0]==='lock!'&&!selIds().length)return toast('Select a side');act(t[0]);}
 }
 /* the table takes over: the held line stays, the pencil is put down */
 $('L').addEventListener('pointerdown',function(){settle();if(draw)stopDraw();},true);
 /* a click on the canvas or on a button of the window leaves the caret in its field */
 $('cv').addEventListener('mousedown',function(ev){if(pop&&pop.classList.contains('live')&&ev.target.tagName!=='INPUT')ev.preventDefault();});
 /* Linux pastes the selected text on the middle button: here that button only moves the canvas */
 var middle=false;
 $('cv').addEventListener('mouseup',function(ev){if(ev.button===1)ev.preventDefault();});
 root.addEventListener('pointerdown',function(ev){middle=ev.button===1;},true);
 root.addEventListener('keydown',function(){middle=false;},true);
 root.addEventListener('paste',function(ev){if(middle)ev.preventDefault();},true);
 ['in','mm'].forEach(function(u){$('u-'+u).addEventListener('click',function(){S.u=u==='mm'?'mm':undefined;if(!S.u)delete S.u;shapeSketchUnitsLast=u;closePop();render();this.blur();});});
 $('clr').addEventListener('click',function(){dimStop();push();var u=S.u;S=SK.empty();if(u)S.u=u;ex20=false;tool='line';sel={};draw=null;closePop();fit();render();this.blur();});
 function cancel(){opts.onCancel(JSON.stringify(S)!==first);}
 $('cancel').addEventListener('click',cancel);
 $('save').addEventListener('click',function(){var g=SK.graph(S),f=g.loop&&SK.facts(S);this.blur();
  if(!g.loop)return toast(g.branch?'Extra lines inside · Trim':'Not closed');
  if(g.tails.length)return toast('Loose piece · Trim');
  if(g.loops.length>1)return toast(g.loops.length+' shapes · delete one');
  if(f.bad.length)return toast('Corner does not fit');
  if(f.cross)return toast('The outline crosses itself');
  dimStop();closePop();draw=null;S.X=ex20?1:0;opts.onSave(SK.clone(S));});
 /* ERP keys stay out of the window */
 function keysIn(ev){if(!root.isConnected||(ev.target!==document.body&&!root.contains(ev.target)))return;if(ev.target.closest&&ev.target.closest('input,select')&&ev.currentTarget===document)return;keys(ev);ev.stopPropagation();}
 function keyUp(ev){if(ev.code==='Space')space=false;}
 function resized(){if(!root.isConnected)return;cvSize=null;fit();render();}
 /* the canvas changes also when the line of figures under it wraps */
 var watch=new ResizeObserver(function(){cvSize=null;if(root.isConnected)paint();});
 document.addEventListener('keydown',keysIn,true);root.addEventListener('keydown',keysIn);document.addEventListener('keyup',keyUp);window.addEventListener('resize',resized);watch.observe($('cv'));
 var first=JSON.stringify(S);
 ex20=S.X===1;tool=S.E.length||(S.H||[]).length?'sel':'line';fit();render();
 requestAnimationFrame(function(){setTimeout(warm,0);});
 return {sketch:function(){return SK.clone(S);},set:function(s){S=SK.clone(s);fit();render();},cancel:cancel,view:function(){return view;},at:function(i){buildDisp();return sp(i);},labels:function(){return labels;},
  close:function(){closePop();document.removeEventListener('keydown',keysIn,true);document.removeEventListener('keyup',keyUp);window.removeEventListener('resize',resized);watch.disconnect();}};
}
