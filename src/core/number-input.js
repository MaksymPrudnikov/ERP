/* =====================================================================
   core/number-input  ·  number-input-1.0
   Запятая и минус в числовых полях: «12,50» — двенадцать с половиной, а не 1250.
   IN : набор и вставка в <input type="number"> на любом экране
   OUT: в поле — обычное число с точкой; обработчики экрана получают его как раньше

   Владелец, 24.11.2026: американский формат «1,234.50» и десятичная запятая.
   В Finance поля разбирает finMoneyIn; остальные (~90: цены Data, прайсы,
   сборы, размеры) — type=number, где Chrome молча выбрасывал запятую: цена
   стекла «12,50» записывалась как 1250 (аудит 22.12.2026, №9). Одно место на
   все поля, экраны не меняются.
   · Запятая становится точкой. Потом набрали точку («1,234.50») — запятая
     была разделителем тысяч.
   · Деньги и целые (step 0.01 и 1): ровно три знака после запятой — тысячи
     («1,234» → 1234). У размеров (step any) — дробь: «6,125».
   · Поле с min ≥ 0 минуса не принимает: раньше «−5» молча пропадало (№36).
   ===================================================================== */
(function(){
 const of=e=>{const el=e.target;return el&&el.tagName==='INPUT'&&el.type==='number'?el:null;};
 const whole=el=>el.step===''||el.step==='1'||el.step==='0.01';
 const noMinus=el=>el.min!==''&&+el.min>=0;
 let own=false;
 const put=t=>{own=true;try{document.execCommand('insertText',false,t);}finally{own=false;}};
 const marked=new WeakSet();
 /* Запятая-разделитель тысяч: точка, стоявшая на её месте, уходит. */
 const ungroup=el=>{const v=el.value.replace('.','');el.value='';el.value=v;};
 /* Вставленный текст: число с точкой или null — не число. */
 function numberText(raw,el){
  let t=String(raw).replace(/[\s$]/g,'').replace(/^−/,'-');if(!/^-?[\d.,]+$/.test(t))return null;
  const c=t.lastIndexOf(','),d=t.lastIndexOf('.');
  if(c>=0&&d>=0)t=c>d?t.replace(/\./g,'').replace(',','.'):t.replace(/,/g,'');
  else if(c>=0)t=t.split(',').length>2||whole(el)&&/^-?\d{1,3},\d{3}$/.test(t)?t.replace(/,/g,''):t.replace(',','.');
  return Number.isFinite(+t)&&!(noMinus(el)&&+t<0)?t:null;
 }
 document.addEventListener('beforeinput',e=>{
  const el=of(e);if(!el||own||e.inputType!=='insertText'||e.data==null||e.data.length!==1)return;
  if((e.data==='-'||e.data==='−')&&noMinus(el)){e.preventDefault();return;}
  if(e.data===','){e.preventDefault();if(el.value.includes('.')){if(!marked.has(el))return;ungroup(el);}marked.add(el);put('.');return;}
  if(e.data==='.'&&marked.has(el)&&el.value.includes('.')){e.preventDefault();ungroup(el);marked.delete(el);put('.');}
 },true);
 document.addEventListener('paste',e=>{
  const el=of(e);if(!el||!e.clipboardData)return;const raw=e.clipboardData.getData('text');if(!/[,−$\s-]/.test(raw.trim()))return;
  const t=numberText(raw,el);e.preventDefault();if(t!=null)put(t);
 },true);
 /* До обработчиков экрана: «1.234», набранное запятой в деньгах, — тысячи. */
 document.addEventListener('change',e=>{
  const el=of(e);if(!el||!marked.has(el))return;marked.delete(el);
  if(!whole(el)||!/^-?\d+\.\d{3}$/.test(el.value))return;
  ungroup(el);el.dispatchEvent(new Event('input',{bubbles:true}));
 },true);
})();
