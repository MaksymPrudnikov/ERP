/* =====================================================================
   view/shape-sketch-holes-ui
   Список Holes слева в 2D sketch и размеры отверстия на холсте (17.12.2026).
   IN : c — {S, X(x), Y(y), num(sideId), fr(v) число в единицах окна, esc, sel id
        выбранного отверстия}
   OUT: shapeSketchHolesList(c) — html списка; shapeSketchHoleDimEnds(S, d, h) — концы
        линии размера для холста (размеры рисует окно, как размеры сторон, 18.12.2026);
        shapeSketchHoleRefText(c, d).
   Размер ставят инструментом D на холсте (как во Fusion), в списке — числа, × и справочные серым.
   ===================================================================== */
function shapeSketchHoleNo(c,id){return (c.S.H||[]).findIndex(function(h){return h.id===id;})+1;}
function shapeSketchHoleRefText(c,d){
  if(d.t==='e')return 'side '+c.num(d.r);
  if(d.t==='m')return 'middle of side '+c.num(d.r);
  if(d.t==='h')return 'H'+shapeSketchHoleNo(c,d.r);
  if(d.t==='c')return 'centre';
  var es=(c.S.E||[]).filter(function(e){return !e.c&&(e.a===d.r||e.b===d.r);}).map(function(e){return c.num(e.id);}).filter(Boolean);
  return 'corner '+(es.length?es.join('·'):'');}
function shapeSketchHoleHowText(c,d){return d.w==='n'?'90°':d.w==='x'?'↔':d.w==='y'?'↕':d.w==='s'?'straight':'along side '+c.num(d.a);}
function shapeSketchHoleOk(c,h){var ds=shapeHoleDims(h);return ds.length===2&&!ds.some(function(d){return shapeHoleBad(c.S,d);});}
function shapeSketchHolesList(c){
  var H=c.S.H||[];if(!H.length)return '';
  return '<div class="sk-row sk-head"><b>Holes</b><span class="mut">2 sizes fix a hole</span></div>'+H.map(function(h,i){
    var ds=shapeHoleDims(h),good=ds.filter(function(d){return !shapeHoleBad(c.S,d);}).length,on=c.sel===h.id;
    var rows=ds.map(function(d,k){
      if(shapeHoleBad(c.S,d))return '<div class="hd bad"><span>'+c.esc(d.t==='e'||d.t==='m'?'Side deleted':'Point deleted')+' · set again with D</span><button class="ic x" data-hx="'+h.id+':'+k+'" title="Remove size">×</button></div>';
      return '<div class="hd"><span class="rf">'+c.esc(shapeSketchHoleRefText(c,d))+'</span><span class="mut">'+c.esc(shapeSketchHoleHowText(c,d))+'</span><input data-hv="'+h.id+':'+k+'" value="'+c.esc(c.fr(d.v))+'" autocomplete="off"><button class="ic x" data-hx="'+h.id+':'+k+'" title="Remove size">×</button></div>';}).join('');
    rows+=shapeHoleRefs(h).map(function(d,k){var v=shapeHoleMeasure(c.S,d,h);if(!isFinite(v))return '';return '<div class="hd ref"><span class="rf">'+c.esc(shapeSketchHoleRefText(c,d))+'</span><span class="mut">'+c.esc(shapeSketchHoleHowText(c,d))+'</span><span class="rv">('+c.esc(c.fr(Math.abs(v)))+')</span><button class="ic x" data-hrx="'+h.id+':'+k+'" title="Remove size">×</button></div>';}).join('');
    return '<div class="hl'+(on?' on':'')+'" data-hs="'+h.id+'"><div class="sk-row"><span class="hn '+(good===2?'ok':'wn')+'">H'+(i+1)+'</span><span class="mut">Ø</span><input class="dia" data-hdia="'+h.id+'" value="'+c.esc(c.fr(h.d))+'" autocomplete="off"><span class="'+(good===2?'ok':'wn')+'">'+good+' / 2</span><button type="button" class="lnk" data-hc="'+h.id+'">Copy</button><button class="ic x" data-hr="'+h.id+'" title="Remove hole">×</button></div>'+rows+'</div>';
  }).join('');}
/* Концы линии размера на холсте: a — центр отверстия, b — точка на стороне по ходу размера (или сама точка, от которой меряют,
   по прямой), q — от чего меряют (выносная линия идёт от неё до конца размера). null — ссылки нет. */
function shapeSketchHoleDimEnds(S,d,h){var k=shapeHoleCon(S,d);if(!k)return null;var a={x:h.x,y:h.y};if(k.Q)return {a:a,b:k.Q,q:k.Q};
  var m=k.a.x*h.x+k.a.y*h.y-k.c0,den=k.a.x*k.k.x+k.a.y*k.k.y;if(Math.abs(den)<1e-12)return null;var b={x:h.x-k.k.x*m/den,y:h.y-k.k.y*m/den};
  return {a:a,b:b,q:d.t==='e'?b:shapeHoleRefPt(S,d)||b};}
