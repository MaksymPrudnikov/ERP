/* =====================================================================
   views/shape-found-ui · found-ui-1.0
   Рамка «Found in the drawing» в Fabrication и найденное на чертеже: программа
   предлагает, человек добавляет в Services одной кнопкой.
   Вид согласован с владельцем 23.12.2026: вариант A — рамка слева, номера 1, 2 и
   на чертеже; имя у работы одно везде («система нашла chord, а сервис half hole —
   люди могут не понять»).
   Строка — соединение A и C (владелец, 23.12.2026: «А лаконичный, но С визуально ясный, чтобы не бегать глазами»): рисунок выемки,
   вид работы списком — слово одно, оно и есть выбор, — размер, сторона, цена; одинаковые на одной стороне — одной строкой.
   Отверстия файла — первой строкой той же рамки, по диаметрам («да, всё вместе», 23.12.2026): снял галочку — это не отверстие,
   круг уходит с чертежа.
   IN : черновик формы sDraft, найденное (shape/found-works), прайс строки
   OUT: shapeFoundPanelHTML — рамка с предложением и строки добавленного;
        shapeFoundOpen — открыть Fabrication после загрузки файла;
        shapeFoundAskSave — вопрос при Save revision о том, что не добавлено; true — окно открыто, форма ждёт ответа;
        shapeFoundMarksSvg — закраска, подписи и номера на чертеже
   ===================================================================== */
var sFoundPick={shape:'',off:{},how:{},later:false};
/* Выбор в рамке живёт до Save: открыли форму снова — рамка предлагает снова. */
function shapeFoundState(){var id=sDraft?sDraft.id+'@'+(sDraft.revision||0):'';if(sFoundPick.shape!==id)sFoundPick={shape:id,off:{},how:{},later:false};return sFoundPick;}
/* Список черновика — раз на перерисовку: его просят рамка, чертёж и счётчик. */
var shapeFoundKept=null;
function shapeFoundList(){
  if(!sDraft)return [];
  var key=JSON.stringify([sDraft.type,sDraft.w,sDraft.h,sDraft.source&&sDraft.source.preview,sDraft.source&&sDraft.source.lay,sDraft.polygon,sDraft.params,(sDraft.manufacturingItems||[]).map(function(o){return o.type==='hole'?0:[o.type,o.edgeId,o.distance];})]);
  if(!shapeFoundKept||shapeFoundKept.key!==key)shapeFoundKept={key:key,list:shapeFoundWorks(sDraft)};
  return shapeFoundKept.list;
}
function shapeFoundNew(){var p=sDraft&&sDraft.foundWorks||{};return shapeFoundList().filter(function(w){return !shapeFoundPick(p,w)&&!shapeFoundByMark(w);});}
/* Новый файл — рамка с чистого листа: галочка и вид прежнего файла не переходят. Снятое Ø 7/8 убирало отверстия Ø 7/8 нового
   чертежа со стекла, из счёта и из маршрута (аудит 23.12.2026, №3). */
function shapeFoundOpen(){sFoundPick={shape:'',off:{},how:{},later:false};if(shapeFoundNew().length||salesFoundHoles(sDraft).length){sWorkspaceTab='cutout';shapeFoundState().later=false;}}
/* Чем это может быть: [выбор, слово в списке]. У выреза внутри стекла способ один. */
function shapeFoundHows(w){
  if(w.kind==='cutout')return [['cnc','Cutout']];if(w.kind==='half')return [['drill','Half hole drill'],['cnc','Half hole CNC']];
  return [['cnc','Notch CNC'],['hand','Notch by hand']].concat(shapeFoundHardware(w)?Object.keys(SHAPE_FOUND_HARDWARE).map(function(k){return [k,SHAPE_FOUND_HARDWARE[k]];}):[]);
}
/* Цена рамки — теми же строками, что счёт: за каждое стекло, где живёт эта форма, ценами заказа. Раньше — за одно самое толстое:
   пакет 6 + 6 показывал $50, а в заказ вставало $100 (аудит 23.12.2026, №7). */
function shapeFoundBill(build){
  var line=shapeBridgeLine(),order=salesSheetOrder(),lite=salesBridge&&salesBridge.liteIndex;if(!line)return null;
  var on=lite!=null?function(i){return i===+lite;}:Object.keys(line.liteShapes||{}).length?function(i){return !salesLineLiteShape(line,i);}:null;
  return salesPerGlassRows(line,build,order,on).reduce(function(sum,row){var rate=salesChargePricingState(line,row,order).effectiveRate;return sum==null||rate==null?null:sum+salesChargeUnitAmount(row,rate);},0);
}
/* Что выбрано сейчас: добавленное, выбор в рамке или предложение программы. */
function shapeFoundNow(w){var p=shapeFoundPick(sDraft.foundWorks,w);return p&&p!=='skip'?p:shapeFoundState().how[w.key]||salesFoundSuggest(w,shapeFoundList());}
function shapeFoundSelect(w,how,act){
  var hows=shapeFoundHows(w),like=salesFoundModels(w).map(function(m){return m.name;}),tip=like.length?'Same size as '+like.slice(0,3).join(', ')+(like.length>3?' +'+(like.length-3):''):'';
  if(hows.length<2)return `<b class='shape-found-kind'>${esc(hows[0][1])}</b>`;
  return `<select class='shape-found-kind' aria-label='${esc('Type of '+w.size)}' title='${esc(tip)}' ${act}>${hows.map(function(h){return `<option value='${h[0]}' ${h[0]===how?'selected':''}>${esc(h[1])}</option>`;}).join('')}</select>`;
}
/* Линия выемки: у выреза внутри — замкнутая, на кромке — без захода, стекла там нет (у угловой последняя точка — сам угол). */
function shapeFoundLine(w,P){
  var L=w.corner?P.slice(0,-1):P;
  return 'M'+L.map(function(q){return q.map(function(v){return Math.round(v*10)/10;}).join(' ');}).join('L')+(w.kind==='cutout'?'Z':'');
}
/* Рисунок выемки: кромка стекла с вырезом. */
function shapeFoundPic(w){
  var b=fabEdgeBounds(w.points),z=Math.max(b.maxX-b.minX,b.maxY-b.minY)||1,k=25/z,cx=(b.minX+b.maxX)/2,cy=(b.minY+b.maxY)/2,at=function(q){return [Math.round((21+(q[0]-cx)*k)*10)/10,Math.round((21-(q[1]-cy)*k)*10)/10];},edge='';
  if(w.ends)w.ends.forEach(function(e,i){var o=w.corner?w.mouth:w.ends[1-i],dx=e[0]-o[0],dy=e[1]-o[1],L=Math.hypot(dx,dy)||1,p=at(e),q=at([e[0]+dx/L*2*z,e[1]+dy/L*2*z]);edge+=`<line x1='${p[0]}' y1='${p[1]}' x2='${q[0]}' y2='${q[1]}'/>`;});
  return `<svg class='shape-found-pic' viewBox='0 0 42 42' aria-hidden='true'>${edge}<path d='${shapeFoundLine(w,w.points.map(at))}'/></svg>`;
}
function shapeFoundPrice(list){
  var works=list.map(function(w){return shapeFoundAs(w,shapeFoundNow(w));});
  return shapeFoundBill(function(ctx){return salesFoundRowsOf(works,ctx);});
}
function shapeFoundHolePrice(h){
  var items=shapeManufacturingItems().filter(function(o){return o.ask&&'hole:'+o.diameter===h.key;}).map(function(o){return Object.assign({},o,{ask:false});});
  return shapeFoundBill(function(ctx){return salesManufacturingChargeRows(items,ctx);});
}
function shapeFoundHoleRow(h){
  var on=!shapeFoundState().off[h.key];
  return `<div class='shape-found-row' data-found-hole='${esc(h.key)}'><input type='checkbox' aria-label='${esc(h.name)}' ${on?'checked':''} ${onAct('change',shapeFoundToggle,h.key,EL_CHECKED)}><svg class='shape-found-pic hole' viewBox='0 0 42 42' aria-hidden='true'><line x1='21' y1='5' x2='21' y2='37'/><line x1='5' y1='21' x2='37' y2='21'/><circle cx='21' cy='21' r='11'/></svg><b class='shape-found-kind'>Hole</b><span class='shape-found-size'><b>${h.n>1?h.n+' pcs · ':''}${esc(h.size)}</b><small>Inside the glass</small></span><b class='shape-found-price'>${shapeFoundMoney(shapeFoundHolePrice(h))}</b></div>`;
}
function shapeFoundMoney(v){return v==null?'—':'$'+v.toFixed(2).replace(/\.00$/,'');}
/* Одинаковое на одной стороне с одним видом — вместе: две петли двери меняются одним щелчком. */
function shapeFoundGroups(list){
  var by={},out=[];list.forEach(function(w){var k=[w.kind,w.size,w.where,w.n,shapeFoundNow(w),shapeFoundPick(sDraft.foundWorks,w),shapeFoundState().off[w.key]?1:0].join('|');if(!by[k])out.push(by[k]=[]);by[k].push(w);});
  return out;
}
function shapeFoundKeys(g){return g.map(function(w){return w.key;}).join(' ');}
function shapeFoundToggle(keys,on){keys.split(' ').forEach(function(k){shapeFoundState().off[k]=!on;});render();}
function shapeFoundHowSet(keys,how){keys.split(' ').forEach(function(k){shapeFoundState().how[k]=how;});render();}
function shapeFoundPut(key,how){
  var m=Object.assign({},sDraft.foundWorks);if(how)m[key]=how;else delete m[key];
  if(Object.keys(m).length)sDraft.foundWorks=m;else delete sDraft.foundWorks;
}
/* Снятое галочкой — решение «не нужно»: рамка о нём больше не спрашивает, вернуть — в списке ниже. */
function shapeFoundAdd(){
  var s=shapeFoundState(),how=shapeFoundNew().map(function(w){return [w.key,s.off[w.key]?'skip':shapeFoundNow(w)];});
  how.forEach(function(x){shapeFoundPut(x[0],x[1]);});
  sDraft.manufacturingItems=shapeManufacturingItems().filter(function(o){return !(o.ask&&s.off['hole:'+o.diameter]);});
  sDraft.manufacturingItems.forEach(function(o){delete o.ask;});
  if(sManufacturingSelected&&!sDraft.manufacturingItems.some(function(o){return o.id===sManufacturingSelected;}))sManufacturingSelected=null;
  render();
}
function shapeFoundLater(){shapeFoundState().later=true;render();}
function shapeFoundChange(keys,how){keys.split(' ').forEach(function(k){shapeFoundPut(k,how);});render();}
/* «+ Add» у снятого: вернуть то, что программа предложила бы. */
function shapeFoundBack(keys){shapeFoundList().filter(function(w){return keys.split(' ').indexOf(w.key)>=0;}).forEach(function(w){shapeFoundPut(w.key,salesFoundSuggest(w,shapeFoundList()));});render();}
function shapeFoundTimes(w){return w.n>1?' · × '+w.n:'';}
function shapeFoundSizeHTML(g,num){
  var w=g[0];return `<span class='shape-found-size'><b>${g.length>1?g.length+' pcs · ':''}${esc(w.size)}</b><small>${num?g.map(function(x){return '<i>'+num(x)+'</i>';}).join(''):''}${esc(w.where+shapeFoundTimes(w))}</small></span>`;
}
function shapeFoundPanelHTML(){
  var all=shapeFoundList(),holes=salesFoundHoles(sDraft);if(!all.length&&!holes.length)return '';
  var s=shapeFoundState(),p=sDraft.foundWorks||{},fresh=shapeFoundNew(),on=fresh.filter(function(w){return !s.off[w.key];}),drill=holes.filter(function(h){return !s.off[h.key];}),count=function(list){return list.reduce(function(n,h){return n+h.n;},0);},n=on.length+count(drill),
      sum=drill.reduce(function(v,h){var x=shapeFoundHolePrice(h);return v==null||x==null?null:v+x;},on.length?shapeFoundPrice(on):0),num=function(w){return all.indexOf(w)+1;};
  var ask=!fresh.length&&!holes.length?'':s.later?`<div class='shape-found later'><b>${fresh.length+count(holes)} found in the drawing, not in Services</b><button type='button' class='sm' data-found-show ${onAct('click',shapeFoundAgain)}>Show</button></div>`
    :`<div class='shape-found' data-found><div class='shape-found-head'><b>Found in the drawing</b><small>not in Services yet</small></div>${holes.map(shapeFoundHoleRow).join('')}${shapeFoundGroups(fresh).map(function(g){
      var w=g[0],keys=shapeFoundKeys(g);
      return `<div class='shape-found-row'><input type='checkbox' aria-label='${esc(shapeFoundName(w,shapeFoundNow(w)))}' ${s.off[w.key]?'':'checked'} ${onAct('change',shapeFoundToggle,keys,EL_CHECKED)}>${shapeFoundPic(w)}${shapeFoundSelect(w,shapeFoundNow(w),onAct('change',shapeFoundHowSet,keys,EL_VALUE))}${shapeFoundSizeHTML(g,num)}<b class='shape-found-price'>${shapeFoundMoney(shapeFoundPrice(g))}</b></div>`;}).join('')}
      <div class='shape-found-foot'><button type='button' class='pri' data-found-add ${n||drill.length<holes.length?'':'disabled'} ${onAct('click',shapeFoundAdd)}>${(n>1?'Add '+n+' to Services':'Add to Services')+(n&&sum!=null?' · '+shapeFoundMoney(sum):'')}</button><button type='button' data-found-later ${onAct('click',shapeFoundLater)}>Not now</button></div></div>`;
  var done=shapeFoundGroups(all.filter(function(w){var how=shapeFoundPick(p,w);return how&&!shapeFoundByMark(w,how);}));
  return ask+(done.length?`<div class='shape-found-list'>${done.map(function(g){
    var w=g[0],keys=shapeFoundKeys(g),how=shapeFoundPick(p,w),skip=how==='skip';
    return `<div class='shape-found-row done${skip?' skip':''}' data-found-row='${esc(keys)}'>${shapeFoundPic(w)}${skip?`<b class='shape-found-kind'>Not added</b>`:shapeFoundSelect(w,how,onAct('change',shapeFoundChange,keys,EL_VALUE))}${shapeFoundSizeHTML(g)}${skip?`<button type='button' class='sm' ${onAct('click',shapeFoundBack,keys)}>+ Add</button>`:`<b class='shape-found-price'>${shapeFoundMoney(shapeFoundPrice(g))}</b><button type='button' class='shape-found-x' aria-label='Remove ${esc(shapeFoundName(w,how))}' ${onAct('click',shapeFoundChange,keys,'skip')}>×</button>`}</div>`;}).join('')}</div>`:'');
}
function shapeFoundAgain(){shapeFoundState().later=false;render();}
/* Спросить сразу, у самой фигуры (владелец, 23.12.2026: «если не сохранить правильно, то фигура и не получит сервис — зачем вести аж
   до батча»). То же у чертежа Recut: там до батча не спрашивал никто, и перерез уходил в печь без отверстий. Снятое галочкой в
   рамке — «not needed»: Add and save решает и его. */
function shapeFoundAskSave(){
  if(!shapeBridgeLine())return false;
  var fresh=shapeFoundNew(),holes=salesFoundHoles(sDraft);if(!fresh.length&&!holes.length)return false;
  var s=shapeFoundState(),sum=0,n=0,rows=[],put=function(name,off,price){rows.push([name,off?'not needed':shapeFoundMoney(price)]);if(!off){n++;sum=sum==null||price==null?null:sum+price;}};
  holes.forEach(function(h){put((h.n>1?h.n+' × ':'')+h.name,s.off[h.key],shapeFoundHolePrice(h));});
  shapeFoundGroups(fresh).forEach(function(g){var how=shapeFoundNow(g[0]),kind=shapeFoundHows(g[0]).find(function(h){return h[0]===how;});put((g.length>1?g.length+' × ':'')+(kind?kind[1]+' '+g[0].size:g[0].name),s.off[g[0].key],shapeFoundPrice(g));});
  salesDialogOpen({title:'Found in the drawing — not in Services',sub:'The shop will not drill or cut these.',rows:rows,buttons:[{label:'Back'},{label:'Save without them',run:shapeFoundSaveBare},{label:n?'Add and save'+(sum==null?'':' · '+shapeFoundMoney(sum)):'Save',kind:'pri',run:shapeFoundSaveAdded}]});
  return true;
}
function shapeFoundSaveBare(){render();saveShape(true);}
function shapeFoundSaveAdded(){shapeFoundAdd();saveShape(true);}
/* ---------- На чертеже ----------
   Закраска выемки и подпись тем же именем, что в списке. На экране ещё не добавленное — оранжевым и с номером. Имя, размер и место
   выемки стоят на листе всегда, и на печати, и если в Services её не взяли (тогда — просто Notch): цех видит, что вырезано. Подпись встаёт в свободное место стекла (план листа, shape/slope-outs). */
function shapeFoundSpot(T,from,dir,w,outline,extra){
  var angles=[0,25,-25,50,-50,75,-75,100,-100],best=null;
  [true,false].some(function(inside){return [30,46,64,84,106,130,156,186,220].some(function(d){return angles.some(function(a){
    var r=a*Math.PI/180,u=[dir[0]*Math.cos(r)-dir[1]*Math.sin(r),dir[0]*Math.sin(r)+dir[1]*Math.cos(r)],x=from[0]+u[0]*(d+Math.abs(u[0])*w/2),y=from[1]+u[1]*(d+Math.abs(u[1])*9),box={x:x-w/2,y:y-10,w:w,h:20};
    if(box.x<4||box.y<4||box.x+w>T.vw-4||box.y+20>T.vh-4)return false;
    if(inside&&![[box.x,box.y],[box.x+w,box.y],[box.x,box.y+20],[box.x+w,box.y+20],[x,y]].every(function(c){return fabPointInPoly(c,outline);}))return false;
    if(!shapeSlopeClear(T,box)||extra.some(function(b){return shapeSlopeBoxHit(box,b,2);}))return false;
    best={x:x,y:y,box:box};return true;});});});
  return best;
}
function shapeFoundMarksSvg(T,under){
  if(!sDraft||T.collect||T.metric)return '';
  T=Object.assign({},T,{found:[],foundLines:[]});var screen=!!shapeDimUi,lay={layout:sDraft.drawingLayout||{},interactive:screen,layoutSelected:screen&&sLayoutEdit?sLayoutEdit.key:null,vw:T.vw},p=sDraft.foundWorks||{},all=shapeFoundList(),out='',extra=[];
  var outline=T.px||(T.P||[]).map(function(q){return shapeAt(T,q);});if(!outline.length)return '';
  String(under||'').replace(/<circle\b[^>]*>/g,function(m){var at=function(k){var r=m.match(new RegExp('\\b'+k+"=['\"]([-\\d.]+)"));return r?+r[1]:NaN;},x=at('cx'),y=at('cy'),r=at('r');if([x,y,r].every(isFinite))extra.push({x:x-r-2,y:y-r-2,w:2*r+4,h:2*r+4});return m;});
  /* Строка отверстий и размеры выбранного уже стоят. */
  extra=extra.concat(shapeSvgNumBoxes(String(under||'').replace(/<g[^>]*transform=['"](?:translate|rotate)[\s\S]*?<\/g>/g,'')));
  all.forEach(function(w){if(w.kind!=='cutout')return;var b=fabEdgeBounds(w.points.map(function(q){return shapeAt(T,q);}));extra.push({cut:w.key,x:b.minX-2,y:b.minY-2,w:b.maxX-b.minX+4,h:b.maxY-b.minY+4});});
  all.forEach(function(w,i){
    var how=shapeFoundPick(p,w),byMark=shapeFoundByMark(w,how),fresh=!how&&screen&&!byMark,kind=byMark?w.marked:how&&how!=='skip'||fresh?shapeFoundNow(w):'';
    var P=w.points.map(function(q){return shapeAt(T,q);}),at=shapeAt(T,w.at),mouth=shapeAt(T,w.mouth),L=Math.hypot(at[0]-mouth[0],at[1]-mouth[1])||1,dir=[(at[0]-mouth[0])/L,(at[1]-mouth[1])/L];
    var cls='shape-found-mark'+(fresh?' fresh':''),text=shapeFoundDrawText(w,shapeFoundName(w,kind).toUpperCase()+(w.n>1&&!SHAPE_FOUND_HARDWARE[kind]?' · × '+w.n:'')),badge=function(x,y){return screen&&fresh?'<circle class="num" cx="'+x+'" cy="'+y+'" r="9.5"/><text class="num" x="'+x+'" y="'+(y+4.3)+'" text-anchor="middle" font-size="12">'+(i+1)+'</text>':'';};
    /* Без заливки, как обычный вырез (владелец, 23.12.2026: «почему нотчи и прочие выглядят заполненными»): у выемки на кромке линия —
       сам контур стекла, у выреза внутри — своя. На экране ещё не добавленное обведено оранжевым. */
    if(w.kind==='cutout')out+='<path class="'+(fresh?cls:'shape-feature')+'" d="'+shapeFoundLine(w,P)+'" fill="none" stroke="#101828" stroke-width="1.5"/>';
    else if(fresh&&(w.kind!=='half'||w.drawn))out+='<path class="'+cls+'" d="'+shapeFoundLine(w,P)+'"/>';
    /* Имя полуотверстия стоит на выноске радиуса (shape/slope-outs); здесь — только номер у самой кромки. */
    if(w.kind==='half'&&!w.drawn){out+='<g class="'+cls+'">'+badge(mouth[0]-dir[0]*17,mouth[1]-dir[1]*17)+'</g>';return;}
    if(w.kind==='cutout')out+=shapeFoundCutDims(T,w.box,extra.concat(T.found).filter(function(b){return b.cut!==w.key;}),T.foundLines);
    var size=14,tw=shapeSlopeWide(text,size)+6,s=shapeFoundSpot(T,at,dir,tw+(screen&&fresh?26:0),outline,extra.concat(T.found,T.foundLines));if(!s)return;
    extra.push(s.box);var tx=s.x+(screen&&fresh?13:0),ex=Math.max(s.box.x,Math.min(s.box.x+s.box.w,at[0])),ey=at[1]<s.y?s.box.y:s.box.y+s.box.h;
    /* Подпись — как любая на чертеже: тянется мышью, A− / A+, ↻, Hide, Reset (владелец, 27.12.2026: «не могу выбрать нотч… скрыть
       или передвинуть… или даже уменьшить»). Сдвинули — выноску рисует shapeAnnItem; номер едет вместе с ней. */
    var key=shapeFoundLayoutKey(sDraft,w),rec=lay.layout[key]||{},off=rec.hide===true,still=!off&&!shapeLayoutMoved(lay,key);
    var item=shapeAnnItem(lay,key,shapeAnnText(tx,s.y+5,text,{size:size,weight:700}),tx,s.y,{from:at});
    out+='<g class="'+cls+'">'+(still?'<line x1="'+at[0]+'" y1="'+at[1]+'" x2="'+ex+'" y2="'+ey+'"/>':'')+item+badge(s.box.x+11+(off?0:+rec.dx||0),s.y+(off?0:+rec.dy||0))+'</g>';
  });
  return out;
}
/* Где вырез: как у отверстий — от центра выреза под 90° к двум ближним сторонам стекла (владелец, 23.12.2026: «пусть расстояние
   измеряется до центра выреза, а не до краёв»). На пути отверстие или соседний вырез — размер сдвигается за вырез с тонкой выносной
   от центра (фартук с розетками). У круглого стекла прямых сторон нет — по горизонтали и вертикали до контура. */
function shapeFoundCutFrames(P,c){
  var box=fabEdgeBounds(P),big=Math.max(box.maxX-box.minX,box.maxY-box.minY),orient=fabSignedArea(P)>=0?1:-1,n=P.length,out=[];
  P.forEach(function(a,i){
    var b=P[(i+1)%n],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<big*.15)return;
    var u=[(b[0]-a[0])/L,(b[1]-a[1])/L],m=[-u[1]*orient,u[0]*orient],in2=function(p){return [(p[0]-a[0])*u[0]+(p[1]-a[1])*u[1],(p[0]-a[0])*m[0]+(p[1]-a[1])*m[1]];},q=in2(c.centre),all=c.corners.map(function(p){return in2(p)[0];});
    if(q[1]<1/64||q[0]<0||q[0]>L)return;
    /* Поровну до двух сторон — от левой и от нижней, как привыкли мерить. */
    out.push({near:q[1]-(m[0]+m[1]>0?1/16:0),u:u,d:q[1],t0:q[0],lo:Math.min.apply(null,all),hi:Math.max.apply(null,all),L:L,pt:function(t,v){return [a[0]+u[0]*t+m[0]*v,a[1]+u[1]*t+m[1]*v];}});
  });
  out.sort(function(x,y){return x.near-y.near;});
  var across=function(x,y){return Math.abs(x.u[0]*y.u[1]-x.u[1]*y.u[0])>.26;},first=out[0],second=first&&out.find(function(f){return across(f,first);});
  return [first,second].filter(Boolean).map(function(f){return [f].concat(out.filter(function(g){return g!==f&&!across(f,g);}).slice(0,1));});
}
function shapeFoundCutRay(P,c,k){
  var v=c.centre[1-k],x=c.centre[k],hits=[];
  P.forEach(function(a,i){var b=P[(i+1)%P.length],o=1-k,lo=Math.min(a[o],b[o]),hi=Math.max(a[o],b[o]);if(v<lo||v>hi||hi-lo<1e-9)return;hits.push(a[k]+(b[k]-a[k])*(v-a[o])/(b[o]-a[o]));});
  var less=hits.filter(function(h){return h<=x;});if(!less.length)return null;
  var e=Math.max.apply(null,less),at=k?[v,e]:[e,v];return {u:k?[1,0]:[0,1],d:x-e,t0:0,lo:0,hi:0,L:0,pt:function(t,d){return k?[at[0]+t,at[1]+d]:[at[0]+d,at[1]+t];}};
}
function shapeFoundCutDims(T,c,extra,lines){
  var P=T.P,out='',groups=shapeFoundCutFrames(P,c),glass=c.points.map(function(p){return shapeAt(T,p);});
  if(groups.length<2)groups=[0,1].map(function(k){return [shapeFoundCutRay(P,c,k)].filter(Boolean);});
  groups.forEach(function(g){
    var made=null;
    g.some(function(f){
      var step=16/T.sc,at=[[f.t0,null]],n;
      if(f.L)for(n=1;n<=9;n++)at.push([f.lo-step*n,f.t0],[f.hi+step*n,f.t0]);
      return at.some(function(q){
        if(f.L&&(q[0]<0||q[0]>f.L))return false;
        var A=shapeAt(T,f.pt(q[0],0)),B=shapeAt(T,f.pt(q[0],f.d)),L=Math.hypot(B[0]-A[0],B[1]-A[1])||1,ux=(B[0]-A[0])/L,uy=(B[1]-A[1])/L;
        /* Наклонная линия занимает не рамку, а саму себя. */
        if(extra.some(function(b){return shapeSlopeSegHit(A,[B[0]-ux,B[1]-uy],b);}))return false;
        var text=shapeDrawingDim(f.d),w=shapeSlopeWide(text,14),num=null,across=Math.abs(uy)>.35;
        /* Число — на стекле, посередине между стороной и вырезом; не вышло — где свободно. */
        var edge=1;for(var e=.02;e<1;e+=.02)if(fabPointInPoly([A[0]+(B[0]-A[0])*e,A[1]+(B[1]-A[1])*e],glass)){edge=e;break;}
        [.5,.35,.65,.2,.8].map(function(k){return k*edge;}).concat([.5,.35,.65,.2,.8]).some(function(k){var mx=A[0]+(B[0]-A[0])*k,my=A[1]+(B[1]-A[1])*k;return [1,-1].some(function(s){
          var tx=across?mx+s*(w/2+5):mx,ty=across?my+5:s>0?my-6:my+17,b={x:tx-w/2,y:ty-13,w:w,h:16};
          if(extra.concat(lines).some(function(e){return shapeSlopeBoxHit(b,e,1);})||!shapeSlopeClear(T,b))return false;num={x:tx,y:ty,box:b};return true;});});
        if(!num)return false;
        made={A:A,B:B,text:text,num:num,L:L,ux:ux,uy:uy,foot:q[1]==null?null:[shapeAt(T,f.pt(q[1],f.d)),B]};return true;});
    });
    if(!made)return;
    var A=made.A,B=made.B,L=made.L,ux=made.ux,uy=made.uy,foot=made.foot,head=function(p,s){return 'M'+p[0]+' '+p[1]+'L'+(p[0]+s*ux*7-uy*2.6)+' '+(p[1]+s*uy*7+ux*2.6)+'L'+(p[0]+s*ux*7+uy*2.6)+' '+(p[1]+s*uy*7-ux*2.6)+'Z';};
    out+=(foot?'<line class="foot" x1="'+foot[0][0]+'" y1="'+foot[0][1]+'" x2="'+foot[1][0]+'" y2="'+foot[1][1]+'"/>':'')+'<line x1="'+A[0]+'" y1="'+A[1]+'" x2="'+B[0]+'" y2="'+B[1]+'"/>'+(L>18?'<path class="head" d="'+head(A,1)+head(B,-1)+'"/>':'')+shapeAnnText(made.num.x,made.num.y,made.text,{size:14,weight:700});
    extra.push(made.num.box);T.found.push(made.num.box);
    /* Линия для чисел соседей — цепочкой маленьких рамок: наклонная рамкой заняла бы пол-листа. */
    for(var k=0;k<=L;k+=8)lines.push({x:A[0]+ux*k-1,y:A[1]+uy*k-1,w:2,h:2});
  });
  var z=shapeAt(T,c.centre);out+='<path class="mid" d="M'+(z[0]-6)+' '+z[1]+'H'+(z[0]+6)+'M'+z[0]+' '+(z[1]-6)+'V'+(z[1]+6)+'"/>';
  return '<g class="shape-found-dims">'+out+shapeFoundCutSides(T,c,extra,lines)+'</g>';
}
/* Длины сторон косого выреза — вдоль каждой, внутри него: по одной подписи 16 × 12 его не сделать. Прямому они не нужны. */
function shapeFoundCutSides(T,c,extra,lines){
  var S=(c.sides||[]).map(function(s){return {a:shapeAt(T,s.a),b:shapeAt(T,s.b),len:Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1]),ux:(s.b[0]-s.a[0]),uy:(s.b[1]-s.a[1])};}),cx=0,cy=0;
  var square=S.length===4&&S.every(function(s,i){var o=S[(i+1)%4];return Math.abs(s.ux*o.ux+s.uy*o.uy)<.01*Math.hypot(s.ux,s.uy)*Math.hypot(o.ux,o.uy);});
  if(!S.length||square||S.length>8)return '';
  var C=c.points.map(function(p){return shapeAt(T,p);});C.forEach(function(p){cx+=p[0]/C.length;cy+=p[1]/C.length;});
  return S.map(function(s){
    var L=Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1]),text=shapeDrawingDim(s.len),w=shapeSlopeWide(text,12.5);if(L<14)return '';
    var ux=(s.b[0]-s.a[0])/L,uy=(s.b[1]-s.a[1])/L,mx=(s.a[0]+s.b[0])/2,my=(s.a[1]+s.b[1])/2,nx=-uy,ny=ux,ang=shapeSlopeReadable(ux,uy);if((cx-mx)*nx+(cy-my)*ny<0){nx=-nx;ny=-ny;}
    var hit=null;[[11,true],[-11,false],[-24,false]].some(function(o){return [0,.18,-.18,.3,-.3].some(function(k){
      if(o[1]&&L<w-6)return false;var x=mx+nx*o[0]+ux*L*k,y=my+ny*o[0]+uy*L*k,B=shapeSlopeTurned(x,y,w-4,13,ang);
      if(o[1]?!B.every(function(b){return fabPointInPoly([b.x+b.w/2,b.y+b.h/2],C);})||B.some(function(b){return lines.concat(T.sides||[],T.found).some(function(e){return shapeSlopeBoxHit(b,e,0);});}):B.some(function(b){return extra.concat(lines,T.sides||[]).some(function(e){return shapeSlopeBoxHit(b,e,0);})||!shapeSlopeClear(T,b);}))return false;
      hit={x:x,y:y,B:B};return true;});});
    if(!hit)return '';T.sides=(T.sides||[]).concat(hit.B);T.found.push.apply(T.found,hit.B);
    var deg=ang*180/Math.PI;return shapeAnnText(hit.x,hit.y+4.4,text,{size:12.5,weight:700,rot:Math.abs(deg)<.5?0:deg}).replace('rotate('+deg+' '+hit.x+' '+(hit.y+4.4)+')','rotate('+deg+' '+hit.x+' '+hit.y+')');
  }).join('');
}
const __shapeFoundMarkers=shapeManufacturingMarkersSvg;
shapeManufacturingMarkersSvg=function(source,T){var under=__shapeFoundMarkers(source,T);return under+(T&&T.P&&!source?shapeFoundMarksSvg(T,under):'');};
const __shapeFoundToolbar=shapeMarksToolbarHTML;
shapeMarksToolbarHTML=function(hint){return __shapeFoundToolbar(hint)+shapeFoundPanelHTML();};
