/* Fabrication: чертёж мышью и клавиатурой (находки владельца 11.12.2026, PR B). Мышью, как человек: нажатие 90 мс.
   №2 «новый айтем — наверху и готов к взаимодействию»; №3 «нажав на размер, сразу вводить нужный размер, а не падать в
   карточку»; №6 «если могу двигать линии, почему не могу двигать для фабрикатион»; №7 «нажимаешь +, и следующий клик попадёт
   на −», «проскок, гэп откидывает»; подпись окна не под его размером. */
module.exports=async function({page,eq}){
 console.log('fabrication drawing');const t=await page(undefined,{width:1600,height:950}),p=t.p;
 const press=async(x,y)=>{await p.mouse.move(x,y,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(250);};
 const ctr=async sel=>{const e=await p.$(sel);if(!e)return null;const bb=await e.boundingBox();return [bb.x+bb.width/2,bb.y+bb.height/2];};
 const btn=label=>p.evaluate(l=>{const g=[...document.querySelectorAll('.shape-layout-menu .shape-dim-btn')].find(x=>x.textContent===l);if(!g)return null;const r=g.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];},label);
 const open=async(mod)=>{await p.evaluate(m=>{cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.w='48';sDraft.h='36';sDraft.thickness='10';sDraft=normalizeShapeDef(sDraft);
   const br=shapeDraftGeometry().vertices.find(v=>Math.abs(v.x-48)<1e-9&&Math.abs(v.y)<1e-9);
   sDraft.features=[{id:'r1',type:'radius',vertexId:br.id,radius:'4'},{id:'w1',type:'cutout',x:'26',y:'18',width:'10',height:'10',cornerRadius:'0'}];sDraft.dims={w1:{v:{ref:'top'},h:{ref:'right'}}};
   sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'mi-h',type:'hole',x:3,y:3,diameter:'1/2'}),shapeNormalizeManufacturingItem({id:'mi-g',type:'hinge',edge:'left',distance:10}),shapeNormalizeManufacturingItem({id:'mi-cl',type:'clamp',edge:'left',distance:30})];
   if(m==='legacy')sDraft.dims['mi-cl']={e:{off:2,ref:'end'}};
   sDraft=normalizeShapeDef(sDraft);render();},mod||'');
  const f=await p.$('text=Fabrication');if(f)await f.click();await p.waitForTimeout(300);};
 eq('№2: клема кликом по кромке — первой в списке, карточка открыта, курсор в Distance, поля места выше шаблона; прокрутка левой панели не сбрасывается',await (async()=>{
  await open();
  const scroll=await p.evaluate(()=>{const e=document.querySelector('[data-keep-scroll]');e.scrollTop=e.scrollHeight;const a=e.scrollTop;render();return a>0&&document.querySelector('[data-keep-scroll]').scrollTop===a;});
  await p.evaluate(()=>{sManufacturingPlace={type:'clamp'};render();});await p.waitForTimeout(150);
  const at=await p.evaluate(()=>{const s=document.querySelector('svg.shape-drawn-production-interactive'),T=shapeDrawnPreviewTransform(shapeDraftResult()),q=shapeAt(T,[0,20]),r=s.getBoundingClientRect(),v=s.viewBox.baseVal;return [r.x+q[0]*r.width/v.width,r.y+q[1]*r.height/v.height];});
  await press(...at);
  return p.evaluate(s=>{const card=document.querySelector('.shape-mi-list [data-mi-card]'),last=sDraft.manufacturingItems[sDraft.manufacturingItems.length-1],h=card?card.innerHTML:'';
   return {scroll:s,first:!!card&&card.getAttribute('data-mi-card')===last.id,open:!!card&&card.classList.contains('expanded'),focus:!!document.activeElement&&document.activeElement.hasAttribute('data-mi-main'),fieldsFirst:h.indexOf('Distance to center')>=0&&(h.indexOf('shape-hw-template')<0||h.indexOf('Distance to center')<h.indexOf('shape-hw-template'))};},scroll);
 })(),{scroll:true,first:true,open:true,focus:true,fieldsFirst:true});
 eq('№3: клик по 30 у клемы — поле с 30 и курсор в нём, карточка не раскрывается; 26 + Enter — клема на 26; R 4 → 6, Ø 1/2 → 3/4, CUTOUT 10 × 10 → 12 x 8 (центр окна на месте)',await (async()=>{
  await open();const out={};
  await press(...(await ctr('[data-layout-key="mi-cl:e"]')));
  out.field=await p.evaluate(()=>{const e=document.querySelector('input[data-layout-edit="mi-cl:e"]');return [e&&e.value,document.activeElement===e,sManufacturingSelected];});
  await p.keyboard.type('26');await p.keyboard.press('Enter');await p.waitForTimeout(250);out.d=await p.evaluate(()=>sDraft.manufacturingItems.find(i=>i.id==='mi-cl').distance);
  for(const [key,val] of [['radius:R:BR','6'],['feat:mi-h:dia','3/4'],['cut:w1','12 x 8']]){await p.evaluate(()=>{sLayoutEdit=null;render();});const c=await ctr('[data-layout-key="'+key+'"]');if(!c){out[key]='нет подписи';continue;}await press(...c);await p.keyboard.type(val);await p.keyboard.press('Enter');await p.waitForTimeout(250);}
  out.rest=await p.evaluate(()=>[sDraft.features.find(f=>f.id==='r1').radius,sDraft.manufacturingItems.find(i=>i.id==='mi-h').diameter,['width','height','x','y'].map(k=>sDraft.features.find(f=>f.id==='w1')[k]).join(' ')]);
  return out;
 })(),{field:['30',true,null],d:26,rest:['6','3/4','12 8 25 19']});
 eq('№6 и №7: у размера Fabrication − / + и A+ дважды подряд в одно место — оба раза; Hide — на том же месте Show; старый сдвиг «− +» переезжает, отсчёт «от конца кромки» остаётся',await (async()=>{
  await open('legacy');const out={};
  out.legacyEnd=await p.evaluate(()=>shapeMiRefIsEnd('mi-cl'));
  await press(...(await ctr('[data-layout-key="mi-cl:e"]')));
  /* Старый сдвиг off:2 (2 шага по 14 от левой кромки) переезжает в раскладку при первом «+»: -28 и ещё шаг. */
  const lk=()=>p.evaluate(()=>JSON.stringify((sDraft.drawingLayout||{})['mi-cl:e|line']||{}));const plus=await btn('+');
  const l0=await lk();await press(...plus);const l1=await lk();await press(...plus);const l2=await lk();out.plus=[l0,l1,l2];
  const ap=await btn('A+');await press(...ap);await press(...ap);out.scale=await p.evaluate(()=>((sDraft.drawingLayout||{})['mi-cl:e']||{}).scale);
  const hide=await btn('Hide');await press(...hide);
  out.show=await p.evaluate(([x,y])=>{const e=document.elementFromPoint(x,y),g=e&&e.closest('.shape-dim-btn');return g&&g.textContent;},hide);await press(...hide);
  out.after=await p.evaluate(()=>[!((sDraft.drawingLayout||{})['mi-cl:e']||{}).hide,shapeMiRefIsEnd('mi-cl'),!!(sDraft.dims&&sDraft.dims['mi-cl']&&sDraft.dims['mi-cl'].e&&sDraft.dims['mi-cl'].e.off)]);
  return out;
 })(),{legacyEnd:true,plus:['{}','{"dx":-42}','{"dx":-56}'],scale:1.2,show:'Show',after:[true,true,false]});
 eq('№7: число наискосок — одна ось на всю тягу (без рывков); линия габарита за край листа — после отпускания не отскакивает; подпись окна под окном, когда его размер идёт вверх',await (async()=>{
  await open();const out={};
  out.label=await p.evaluate(()=>{const t=[...document.querySelectorAll('svg text')].find(e=>/^CUTOUT 10 × 10$/.test(e.textContent.trim())),w=[...document.querySelectorAll('svg path.shape-feature')].map(e=>e.getBoundingClientRect()).find(r=>r.width>40&&r.width<200);return t&&w?(t.getBoundingClientRect().top>w.bottom?'below':'above'):'?';});
  const n=await ctr('[data-layout-key="mi-cl:e"]'),ys=[];await p.mouse.move(...n);await p.mouse.down();
  for(const [dx,dy] of [[-6,-2],[-10,-6],[-12,-12],[-14,-16],[-15,-22],[-22,-23],[-30,-24],[-31,-33]]){await p.mouse.move(n[0]+dx,n[1]+dy);ys.push(await p.evaluate(()=>{const m=/translate\(\S+ (\S+)\)/.exec(document.querySelector('[data-layout-key="mi-cl:e"]').getAttribute('transform')||'');return m?+m[1]:0;}));}
  await p.mouse.up();out.oneAxis=ys.every(y=>y===0);
  await p.evaluate(()=>{sLayoutEdit=null;render();});const ln=await ctr('[data-layout-key="edge:D|line"]');await p.mouse.move(...ln);await p.mouse.down();for(let k=1;k<=20;k++)await p.mouse.move(ln[0],ln[1]-k*30);
  const during=await p.evaluate(()=>document.querySelector('[data-layout-key="edge:D|line"]').getBoundingClientRect().top);await p.mouse.up();await p.waitForTimeout(300);
  out.jump=Math.round(await p.evaluate(()=>document.querySelector('[data-layout-key="edge:D|line"]').getBoundingClientRect().top)-during);
  return out;
 })(),{label:'below',oneAxis:true,jump:0});
};
