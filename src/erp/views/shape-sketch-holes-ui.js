/* =====================================================================
   view/shape-sketch-holes-ui
   Список Holes слева в 2D sketch и размеры отверстия на холсте (17.12.2026).
   IN : c — {S, X(x), Y(y), num(sideId), fr(v) число в единицах окна, esc, sel id
        выбранного отверстия, pick — идёт выбор стороны или точки}
   OUT: shapeSketchHolesList(c) — html списка; shapeSketchHoleDimsSvg(c) — линии
        размеров выбранного отверстия; shapeSketchHolePickSvg(c) — середины сторон
        и центр, пока выбирают, к чему мерить; shapeSketchHoleRefText(c, d).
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
      if(shapeHoleBad(c.S,d))return '<div class="hd bad"><span>'+c.esc(d.t==='e'||d.t==='m'?'Side deleted':'Point deleted')+' · tap Size</span><button class="ic x" data-hx="'+h.id+':'+k+'" title="Remove size">×</button></div>';
      return '<div class="hd"><span class="rf">'+c.esc(shapeSketchHoleRefText(c,d))+'</span><span class="mut">'+c.esc(shapeSketchHoleHowText(c,d))+'</span><input data-hv="'+h.id+':'+k+'" value="'+c.esc(c.fr(d.v))+'" autocomplete="off"><button class="ic x" data-hx="'+h.id+':'+k+'" title="Remove size">×</button></div>';}).join('');
    if(ds.length<2||good<ds.length)rows+='<div class="hd"><button type="button" class="lnk" data-ha="'+h.id+'">+ Size</button></div>';
    return '<div class="hl'+(on?' on':'')+'" data-hs="'+h.id+'"><div class="sk-row"><span class="hn '+(good===2?'ok':'wn')+'">H'+(i+1)+'</span><span class="mut">Ø</span><input class="dia" data-hdia="'+h.id+'" value="'+c.esc(c.fr(h.d))+'" autocomplete="off"><span class="'+(good===2?'ok':'wn')+'">'+good+' / 2</span><button type="button" class="lnk" data-hc="'+h.id+'">Copy</button><button class="ic x" data-hr="'+h.id+'" title="Remove hole">×</button></div>'+rows+'</div>';
  }).join('');}
/* Конец линии размера: точка на стороне по ходу размера, или точка, от которой меряют. */
function shapeSketchHoleFoot(S,d,h){var k=shapeHoleCon(S,d);if(!k)return null;if(k.Q)return k.Q;
  var m=k.a.x*h.x+k.a.y*h.y-k.c0,den=k.a.x*k.k.x+k.a.y*k.k.y;if(Math.abs(den)<1e-12)return null;return {x:h.x-k.k.x*m/den,y:h.y-k.k.y*m/den};}
function shapeSketchHoleDimsSvg(c){var h=shapeHoleById(c.S,c.sel);if(!h)return '';
  return shapeHoleDims(h).map(function(d){var f=shapeSketchHoleFoot(c.S,d,h);if(!f)return '';
    var x1=c.X(h.x),y1=c.Y(h.y),x2=c.X(f.x),y2=c.Y(f.y),t=c.esc(c.fr(d.v)),w=8+t.length*6.6;
    return '<g data-hole-dim="1"><path d="M'+x1.toFixed(1)+' '+y1.toFixed(1)+'L'+x2.toFixed(1)+' '+y2.toFixed(1)+'" stroke="var(--warn)" stroke-width="1.4" stroke-dasharray="4 3"/><rect x="'+((x1+x2)/2-w/2).toFixed(1)+'" y="'+((y1+y2)/2-9).toFixed(1)+'" width="'+w.toFixed(1)+'" height="17" rx="4" fill="var(--surface)" stroke="var(--warn)" stroke-width=".7"/><text x="'+((x1+x2)/2).toFixed(1)+'" y="'+((y1+y2)/2+4).toFixed(1)+'" font-size="11" text-anchor="middle" fill="var(--warn)">'+t+'</text></g>';}).join('');}
function shapeSketchHolePickSvg(c){var g='';
  (c.S.E||[]).forEach(function(e){var l=shapeHoleLine(c.S,e.id);if(!l)return;var x=c.X((l.A.x+l.B.x)/2),y=c.Y((l.A.y+l.B.y)/2);g+='<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="3.5" fill="var(--accent)"/>';});
  var o=shapeHoleCentre(c.S);if(o){var x=c.X(o.x),y=c.Y(o.y);g+='<path d="M'+(x-7).toFixed(1)+' '+y.toFixed(1)+'H'+(x+7).toFixed(1)+'M'+x.toFixed(1)+' '+(y-7).toFixed(1)+'V'+(y+7).toFixed(1)+'" stroke="var(--accent)" stroke-width="2"/>';}
  return g;}
