/* =====================================================================
   core/dim  ·  v4.5-port
   Разбор и печать дюймовых размеров (общее для Shape и Muntin).
   IN : строка "48", "48 1/2", "48-1/2", число
   OUT: число дюймов / строка вида 48 1/2″; numText(v,min,max) — число с запятыми тысяч, от min до max знаков после точки
   Правило: файл не знает про цены, клиентов и заказы. Только вход→выход.
   ===================================================================== */

/* То же, что toLocaleString('en-US', …), но форматтер заводится один раз на набор знаков: таблица Sheets на 1516 строк тратила
   на запись чисел 0,46 с из клика (процессор ×2, 18.12.2026). */
const NUM_TEXT=new Map();
function numText(v,min,max){
  var k=min+'|'+max,f=NUM_TEXT.get(k);
  if(!f)NUM_TEXT.set(k,f=new Intl.NumberFormat('en-US',{minimumFractionDigits:min,maximumFractionDigits:max}));
  return f.format(v);
}
/* ИСПРАВЛЕНО (авг 2026). Раньше inch() имел СВОЙ разбор, более слабый, чем
   fabParseDimStrict: "48-1/2" превращалось в 48 (дробь молча терялась), а "12abc"
   в 12. При этом сторона C читалась строгим парсером — то есть Width/Height и C
   понимали разный синтаксис. Теперь один парсер на всё; непонятный ввод = 0,
   и его ловит валидация ("Enter valid width and height"), а не тихо считает. */
function inch(t){
  if(typeof t==='number')return isFinite(t)?t:0;
  var r=fabParseDimStrict(t);
  return r.ok?r.v:0;
}
/* Минус — перед всем числом: −1/2 печаталось «-1 1/2» (аудит 28.12.2026, №14). */
function frac64(v){
  v=+v||0;if(v<0){var m=frac64(-v);return m==='0'?m:'-'+m;}var whole=Math.floor(v+1e-9),n=Math.round((v-whole)*64);if(n===64){whole++;n=0;}
  if(!n)return String(whole);var a=n,b=64;while(b){var t=a%b;a=b;b=t;}n/=a;var d=64/a;
  return (whole?whole+' ':'')+n+'/'+d;
}
function dimIn(v){return frac64(v)+'″';}
/* Рабочая сетка изделия — 1/16″. Показывать размер стекла точнее сетки нельзя:
   цех такого не отрежет, а на чертеже 43-1/32 или 49-53/64 читается как ложная
   точность — эти дроби рождаются из вычисленных длин, а не из ввода.
   Каталожные величины остаются на frac64: ширина спейсера 17/32″ — настоящий
   размер продукта, и округлять её до 1/2″ нельзя. */
function frac16(v){
  v=+v||0;if(v<0){var m=frac16(-v);return m==='0'?m:'-'+m;}var whole=Math.floor(v+1e-9),n=Math.round((v-whole)*16);if(n===16){whole++;n=0;}
  if(!n)return String(whole);var a=n,b=16;while(b){var t=a%b;a=b;b=t;}n/=a;var d=16/a;
  return (whole?whole+' ':'')+n+'/'+d;
}
function dimIn16(v){return frac16(v)+'″';}
/* Единицы печатного листа чертежа (Data → Forms → Drawing; владелец,
   06.11.2026: «вдруг компания перейдёт на мм, или все чертежи с мм и
   инчами»). DIM_PRINT задаёт лист только на время своей отрисовки:
   {units:'in16'|'in'|'mm', alt:''|'in16'|'in'|'mm'}; null — дюймы 1/16,
   как на экране. Дюймы дробью — по сетке 1/16, десятичные — до сотых,
   мм — до десятых (владелец: «844.6»). Вторые единицы идут за маркером
   DIM_ALT: лист делает из них серую подпись (dimPrintAltSvg). */
var DIM_PRINT=null,DIM_ALT='⁣';
function dimUnitText(v,units,sign){
  v=+v||0;
  if(units==='mm'){var mm=String(Math.round(v*254)/10);return sign?mm+' mm':mm;}
  if(units==='in'){var d=(Math.round(v*100)/100).toFixed(2);return sign?d+'″':d;}
  return sign?dimIn16(v):frac16(v);
}
/* Число размера на чертеже без знака единиц: inchText — как его пишет
   чертёж сейчас (дробь 1/16, у цепочек 3-1/4). */
function dimPrint(v,inchText){
  var p=DIM_PRINT;if(!p)return inchText;
  var main=p.units==='in16'||!p.units?inchText:dimUnitText(v,p.units,false);
  return p.alt&&p.alt!==p.units?main+DIM_ALT+'('+dimUnitText(v,p.alt,true)+')':main;
}
/* Размер в тексте листа (Finished, подписи фритты): со знаком единиц. */
function dimPrintText(v){
  var p=DIM_PRINT;if(!p)return dimIn16(v);
  var main=dimUnitText(v,p.units||'in16',true);
  return p.alt&&p.alt!==p.units?main+' ('+dimUnitText(v,p.alt,true)+')':main;
}
/* Ширину подписи с двумя единицами задаёт длинная из двух строк, а не обе подряд (вторая — кеглем 80%). */
function dimPrintWide(t){
  var s=String(t==null?'':t),i=s.indexOf(DIM_ALT);if(i<0)return s;
  var main=s.slice(0,i),alt=s.slice(i+DIM_ALT.length);
  return alt.length*.8>main.length?alt.slice(0,Math.ceil(alt.length*.8)):main;
}
/* Размер из нескольких чисел (NOTCH 2 1/2 × 2): вторые единицы — одной строкой под всей подписью. say(f) собирает размер из
   чисел, f пишет одно число; size — его дюймовая запись внутри text. */
function dimPrintSize(text,size,say){
  var p=DIM_PRINT;if(!p)return text;
  var put=function(u){return say(function(v){return dimUnitText(v,u,false);});},main=p.units==='in16'||!p.units?text:text.replace(size,put(p.units));
  return p.alt&&p.alt!==p.units?main+DIM_ALT+'('+put(p.alt)+(p.alt==='mm'?' mm)':'″)'):main;
}
/* Размер у линии: пара строк целиком уходит от своей линии, а не садится на неё второй строкой (владелец, 23.12.2026: вид
   «дюймы, под ними миллиметры»). dx, dy — куда подпись отстоит от линии; сторона — в повёрнутых осях самой подписи. */
function dimAltAside(label,dx,dy){
  if(label.indexOf(DIM_ALT)<0)return label;
  return label.replace(/<text\b[^>]*(?=>)/,function(open){
    var turn=0;open.replace(/rotate\(([-\d.]+)/g,function(m,a){turn+=+a;return m;});
    var r=turn*Math.PI/180,up=dy*Math.cos(r)-dx*Math.sin(r)<=0;return open+' data-alt="'+(up?'up':'down')+'"';
  });
}
/* Вторые единицы в готовом SVG — серой подписью меньшим кеглем, строкой под
   числом (владелец, 17.12.2026: «одно под другим», как в Metric detail). Пара
   стоит на месте прежнего числа: число поднимается на полстроки, вторые
   единицы — на полстроки ниже; у размерной линии — вся по свою сторону (dimAltAside). У подписи без x (или с tspan внутри) — как
   раньше, в скобках рядом. Маркер в атрибуте (подсказка, data-) просто
   становится пробелом. */
function dimPrintAltSvg(svg){
  return String(svg).replace(/(<text\b[^>]*?\sx=["']([-\d.e]+)["'][^>]*>)([^<]*)⁣([^<"⁣]*)(?=<\/text>)/g,function(m,open,x,main,alt){
    var side=(/ data-alt="(up|down)"/.exec(open)||[])[1];
    return open+'<tspan dy="'+(side==='up'?'-1':side==='down'?'0':'-0.5')+'em">'+main+'</tspan><tspan class="shape-alt-units" x="'+x+'" dy="1.05em" font-size="80%">'+alt+'</tspan>';
  }).replace(/⁣([^<"⁣]*)(?=<)/g,'<tspan class="shape-alt-units" font-size="80%"> $1</tspan>').replace(/⁣/g,' ');
}
function fabParseDimStrict(v){
  if(typeof v==='number')return isFinite(v)?{ok:true,v:v}:{ok:false,v:0};
  var t=String(v==null?'':v).trim().replace(/[\u2033\u201D"]/g,'');
  if(!t)return {ok:false,v:0,empty:true};
  var sign=1;
  if(t.charAt(0)==='-'){sign=-1;t=t.slice(1).trim();}else if(t.charAt(0)==='+'){t=t.slice(1).trim();}
  var m=t.match(/^(\d+(?:\.\d+)?)[\s-]+(\d+)\s*\/\s*(\d+)$/);
  if(m){var mixed=(+m[3])?sign*(+m[1]+(+m[2])/(+m[3])):NaN;return isFinite(mixed)?{ok:true,v:mixed}:{ok:false,v:0};}
  m=t.match(/^(\d+)\s*\/\s*(\d+)$/);
  if(m){var fraction=(+m[2])?sign*((+m[1])/(+m[2])):NaN;return isFinite(fraction)?{ok:true,v:fraction}:{ok:false,v:0};}
  if(/^\d+(?:\.\d+)?$/.test(t)){var decimal=sign*parseFloat(t);return isFinite(decimal)?{ok:true,v:decimal}:{ok:false,v:0};}
  return {ok:false,v:0};
}
