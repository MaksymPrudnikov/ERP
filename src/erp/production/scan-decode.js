/* Чтение кода с кадра камеры: QR — проверенным jsQR (vendor/jsqr.js), штрихкод
   Code 128 — своим разбором, обратным barcode128Values: та же таблица BARCODE128,
   по которой ERP печатает наклейки. Владелец 30.11.2026: «на телефоне сканировать
   камерой; главное — чтобы нельзя было проникнуть или сломать». Поэтому считанный
   текст — чужой: только буквы, цифры, пробел и « - _ . / # : » (из них и состоят
   номера ERP), не длиннее 64 — иначе кода нет. Угловых скобок, кавычек и «&»
   в нём не бывает. Дальше он идёт тем же путём, что ввод сканера (поле + Enter).
   IN : кадр ImageData; BARCODE128 (erp/production/barcode); jsQR (vendor/jsqr)
   OUT: scanDecodeImage(img) → текст или ''; scanCleanText(text);
        scan128Runs(lum) и scan128Decode(runs) — разбор одной линии кадра */

const SCAN_MAX_TEXT=64;
function scanCleanText(t){
 const s=String(t==null?'':t).trim();
 return s&&s.length<=SCAN_MAX_TEXT&&/^[A-Za-z0-9 ._\-\/#:]+$/.test(s)?s:'';
}

/* Линия яркостей → ширины полос и промежутков, начиная с первой тёмной.
   Порог — середина между тёмным и светлым рядом (окно), чтобы блик на стекле
   с одного края не съедал полосы с другого. Край полосы — там, где яркость
   пересекает порог, с долями точки: на телефоне модуль бывает 2 точки, и
   целые точки сбивали ширины. smooth — то же по среднему из трёх точек (зерно). */
function scan128Runs(raw,smooth){
 const n=raw.length,win=Math.max(24,n>>3),runs=[];if(n<40)return runs;
 const lum=smooth?new Float32Array(n).map((_,i)=>(raw[i>0?i-1:i]+raw[i]+raw[i<n-1?i+1:i])/3):raw;
 let lo=255,hi=0;for(let i=0;i<n;i++){if(lum[i]<lo)lo=lum[i];if(lum[i]>hi)hi=lum[i];}
 if(hi-lo<40)return runs;
 const th=new Float32Array(n);
 for(let i=0;i<n;i++){
  let a=255,b=0;const s=Math.max(0,i-win),e=Math.min(n,i+win);
  for(let k=s;k<e;k+=2){const v=lum[k];if(v<a)a=v;if(v>b)b=v;}
  th[i]=b-a<30?(lo+hi)/2:(a+b)/2;
 }
 const edges=[];let dark=lum[0]<th[0];
 for(let i=0;i+1<n;i++){
  const d=lum[i+1]<th[i+1];if(d===dark)continue;
  const t=(th[i]+th[i+1])/2,f=lum[i+1]===lum[i]?.5:Math.min(1,Math.max(0,(t-lum[i])/(lum[i+1]-lum[i])));
  edges.push({x:i+f,dark:d});dark=d;
 }
 const first=edges.findIndex(e=>e.dark);if(first<0)return runs;
 for(let k=first;k+1<edges.length;k++)runs.push(edges[k+1].x-edges[k].x);
 runs.push(n-edges[edges.length-1].x);
 runs.lead=edges[first].x;return runs;
}
/* Символ из 6 ширин (11 модулей) — ближайший по таблице; слишком далёкий — нет. */
function scan128Sym(w,i){
 if(i+6>w.length)return -1;
 let sum=0;for(let k=0;k<6;k++)sum+=w[i+k];
 const unit=sum/11;let best=-1,be=99;
 for(let v=0;v<106;v++){const p=BARCODE128[v];let e=0;for(let k=0;k<6;k++)e+=Math.abs(w[i+k]/unit-(p.charCodeAt(k)-48));if(e<be){be=e;best=v;}}
 return be<=1.7?best:-1;
}
/* Стоп — 7 ширин (13 модулей) и за ним светлое поле: иначе символ «12»
   с соседней полосой сходил за стоп, и номер из одних цифр не читался. */
function scan128Stop(w,i){
 if(i+7>w.length)return false;
 let sum=0;for(let k=0;k<7;k++)sum+=w[i+k];
 const unit=sum/13,p=BARCODE128[106];let e=0;for(let k=0;k<7;k++)e+=Math.abs(w[i+k]/unit-(p.charCodeAt(k)-48));
 return e<=1.8&&(i+7>=w.length||w[i+7]>=unit*3);
}
/* Значения символов → текст (наборы A, B, C); контрольная сумма обязательна. */
function scan128Text(vals){
 if(vals.length<3)return '';
 let sum=vals[0];for(let k=1;k<vals.length-1;k++)sum+=vals[k]*k;
 if(sum%103!==vals[vals.length-1])return '';
 let set=vals[0]===103?'A':vals[0]===104?'B':'C',out='';
 for(let k=1;k<vals.length-1;k++){
  const v=vals[k];
  if(set==='C'){if(v<100)out+=String(v).padStart(2,'0');else if(v===100)set='B';else if(v===101)set='A';}
  else if(v===99)set='C';
  else if(set==='B'){if(v<96)out+=String.fromCharCode(32+v);else if(v===101)set='A';}
  else{if(v<64)out+=String.fromCharCode(32+v);else if(v<96)return '';else if(v===100)set='B';}
 }
 return out;
}
/* Ширины, начиная с тёмной полосы: ищем старт после светлого поля и идём до стопа. */
function scan128Decode(w){
 for(let i=0;i+6<=w.length;i+=2){
  let sum=0;for(let k=0;k<6;k++)sum+=w[i+k];
  const unit=sum/11,quiet=i===0?(w.lead||0):w[i-1];
  if(quiet<unit*3)continue;
  const start=scan128Sym(w,i);if(start<103||start>105)continue;
  const vals=[start];let j=i+6,ok=false;
  while(j<w.length&&vals.length<70){
   if(scan128Stop(w,j)){ok=true;break;}
   const v=scan128Sym(w,j);if(v<0||v>105)break;
   vals.push(v);j+=6;
  }
  if(!ok)continue;
  const text=scanCleanText(scan128Text(vals));
  if(text)return text;
 }
 return '';
}
/* Линия кадра в обе стороны: наклейку могли держать вверх ногами. */
function scan128Line(lum){
 const back=lum.slice().reverse();
 for(const smooth of [false,true]){
  const t=scan128Decode(scan128Runs(lum,smooth))||scan128Decode(scan128Runs(back,smooth));if(t)return t;
 }
 return '';
}
/* Яркость строк и столбцов кадра: телефон держат и вдоль, и поперёк наклейки. */
function scan128Image(img){
 const {data,width:w,height:h}=img,lines=15;
 /* Яркость линии — среднее пяти соседних строк (столбцов): меньше зерна камеры. */
 const px=p=>(data[p]*77+data[p+1]*150+data[p+2]*29)>>8;
 const row=y=>{const out=new Float32Array(w),y0=Math.max(0,y-2),y1=Math.min(h-1,y+2);for(let x=0;x<w;x++){let s=0;for(let yy=y0;yy<=y1;yy++)s+=px((yy*w+x)*4);out[x]=s/(y1-y0+1);}return out;};
 const col=x=>{const out=new Float32Array(h),x0=Math.max(0,x-2),x1=Math.min(w-1,x+2);for(let y=0;y<h;y++){let s=0;for(let xx=x0;xx<=x1;xx++)s+=px((y*w+xx)*4);out[y]=s/(x1-x0+1);}return out;};
 for(let k=0;k<lines;k++){const f=.5+(k%2?1:-1)*Math.ceil(k/2)/(lines+1);const t=scan128Line(row(Math.floor(f*h)));if(t)return t;}
 for(let k=0;k<lines;k++){const f=.5+(k%2?1:-1)*Math.ceil(k/2)/(lines+1);const t=scan128Line(col(Math.floor(f*w)));if(t)return t;}
 return '';
}
/* Кадр вдвое меньше: среднее четырёх точек гасит зерно камеры, на котором
   jsQR иногда спотыкается, и разбирается вчетверо быстрее. */
function scanHalf(img){
 const w=img.width>>1,h=img.height>>1,s=img.data,d=new Uint8ClampedArray(w*h*4),W=img.width*4;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=(2*y*img.width+2*x)*4,q=(y*w+x)*4;for(let c=0;c<3;c++)d[q+c]=(s[p+c]+s[p+4+c]+s[p+W+c]+s[p+W+4+c])>>2;d[q+3]=255;}
 return {data:d,width:w,height:h};
}
function scanQr(img){
 if(typeof jsQR!=='function')return '';
 try{const q=jsQR(img.data,img.width,img.height,{inversionAttempts:'dontInvert'});return q?scanCleanText(q.data):'';}catch(e){return '';}
}
function scanDecodeImage(img){
 if(!img||!img.data)return '';
 return scanQr(img)||(img.width>=320?scanQr(scanHalf(img)):'')||scan128Image(img);
}
