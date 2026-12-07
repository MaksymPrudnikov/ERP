/* Загрузка цеха (erp/production/shop-load; владелец 07.12.2026 по каталогу
   Optima): скорость станции — стёкол в рабочий день за 30 дней до вчера;
   очередь — что станции ещё осталось пройти, без отгрузки и Hold; заказ
   встаёт за срочными и более ранними; окно календаря Due date — розовые
   занятые дни, зелёные доступные, день load, красный срок на занятом дне;
   Overview «Load, days», Sales «By load» (в архив не уходит). */
module.exports=async function({page,eq}){
 console.log('shop load');const t=await page(undefined,{width:1440,height:1000});
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  const day=n=>{const d=new Date();d.setDate(d.getDate()-n);d.setHours(10,0,0,0);return d.toISOString();};
  /* Сканы станции: вчера 10, три дня назад 20, сегодня 5 и отменённый — скорость 15. */
  window.slScans=code=>{DB.stationScan=[];let k=0;const add=(n,at,extra)=>{for(let i=0;i<n;i++)DB.stationScan.push(Object.assign({id:'SC-'+String(9000000+(++k)),at,piece:'G-'+String(8000000+k),station:code,by:'QA'},extra||{}));};
   add(10,day(1));add(20,day(3));add(5,day(0));add(1,day(2),{undoneAt:day(2)});add(1,day(2),{broken:true});};
  window.slBiz=n=>{const d=new Date();d.setHours(12,0,0,0);while(d.getDay()===0||d.getDay()===6)d.setDate(d.getDate()+1);while(n>0){d.setDate(d.getDate()+1);if(d.getDay()!==0&&d.getDay()!==6)n--;}const p=x=>String(x).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());};
  window.slOrder=extra=>{const id=oqOrder(oqCustomer({}),extra);oqThrough(id,'verified');glassBatchAssign(glassBatchRows([salesRecord(id)]),{});return id;};
 });

 eq('скорость — стёкол в рабочий день за 30 дней до вчера: сегодня, отменённый и разбитый скан и день без сканов не считаются',await t.p.evaluate(()=>{
  oqReset();const cut=stationCutCode();slScans(cut);return Math.round(shopLoadSpeed().get(cut)*100)/100;
 }),15);

 eq('очередь станции — стёкла, которым она ещё впереди; отгрузка не считается; заказ на Hold не идёт; дни = очередь / скорость',await t.p.evaluate(()=>{
  oqReset();const cut=stationCutCode(),id=slOrder();slScans(cut);
  const pcs=salesRecord(id).lines.reduce((n,l)=>n+l.qty*glassBatchComponents(salesRecord(id),l).length,0),m=shopLoad(),sh=shippingStations();
  const left=m.left.get(cut),ship=m.left.has(sh.ready)||m.left.has(sh.ship),days=shopLoadDays(cut);
  salesRecord(id).onHold=true;const held=shopLoad().left.get(cut)||0;salesRecord(id).onHold=false;
  return {left:left===pcs,ship,days:Math.abs(days-pcs/15)<1e-9,held};
 }),{left:true,ship:false,days:true,held:0});

 eq('заказ встаёт за срочными: Critical готов раньше Normal; день — рабочие дни от сегодня по самой медленной станции',await t.p.evaluate(()=>{
  oqReset();const cut=stationCutCode(),normal=slOrder(),crit=slOrder({priority:'critical',dueDate:slBiz(1)});slScans(cut);
  const a=shopLoadFor(salesRecord(normal)),b=shopLoadFor(salesRecord(crit)),own=o=>shopLoad().orders.find(x=>x.o.id===o).mine[cut];
  return {crit:Math.abs(b.days-own(crit)/15)<1e-9,normal:Math.abs(a.days-(own(crit)+own(normal))/15)<1e-9,date:b.date===slBiz(Math.ceil(b.days)),at:b.at===cut};
 }),{crit:true,normal:true,date:true,at:true});

 eq('окно календаря Due date: клик по полю — окно; розовые дни до load, зелёные после, load обведён; срок на занятом дне — красный, «late»; выбор дня пишет Due date; Escape и клик мимо закрывают',await t.p.evaluate(()=>{
  oqReset();const cut=stationCutCode(),id=slOrder();slOrder();slScans(cut);tab='sales';salesOrderEdit(id);render();
  const load=shopLoadFor(soDraft),inp=()=>document.querySelector('input[data-so-due]');
  soDraft.dueDate=slBiz(0);render();inp().click();
  /* Месяц окна — тот, где нужный день (на стыке месяцев load бывает в следующем). */
  const month=iso=>{salesDueCalAt=iso.slice(0,7);render();},cls=iso=>{month(iso);const b=document.querySelector(`[data-due-day="${iso}"]`);return b?b.className:'';};
  const cal=!!document.querySelector('[data-due-cal]'),late=document.querySelector('[data-due-load]').textContent,pickLate=/\blate\b/.test(cls(slBiz(0))),loadCls=cls(load.date);
  const busy=[...document.querySelectorAll('.due-day.busy')].every(b=>b.dataset.dueDay<load.date),free=[...document.querySelectorAll('.due-day.free')].every(b=>b.dataset.dueDay>load.date);
  const far=slBiz(Math.ceil(load.days)+3);month(far);document.querySelector(`[data-due-day="${far}"]`)?.click();const picked=soDraft.dueDate===far&&!document.querySelector('[data-due-cal]');
  inp().click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));const esc=!document.querySelector('[data-due-cal]');
  inp().click();document.querySelector('h3').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));const outside=!document.querySelector('[data-due-cal]');
  salesDraftDrop();
  return {cal,load:/\bload\b/.test(loadCls),late:/late$/.test(late),pickLate,busy,free,picked,esc,outside};
 }),{cal:true,load:true,late:true,pickLate:true,busy:true,free:true,picked:true,esc:true,outside:true});

 eq('заказ только для просмотра окно не открывает',await t.p.evaluate(()=>{
  oqReset();const id=slOrder();tab='sales';salesOrderEdit(id);render();const keep=window.salesOrderReadOnly;window.salesOrderReadOnly=()=>true;
  try{document.querySelector('input[data-so-due]').click();return !document.querySelector('[data-due-cal]');}finally{window.salesOrderReadOnly=keep;salesDueCalOpen=false;salesDraftDrop();}
 }),true);

 eq('Sales: By load — день по загрузке, позже Due — красным с late; у квоты пусто; у ушедшего в архив — пусто',await t.p.evaluate(()=>{
  oqReset();const cut=stationCutCode(),id=slOrder({dueDate:'2020-01-01'});slScans(cut);tab='sales';
  const info=salesListInfo(salesRecord(id)),v=salesListValue(info,'byLoad'),cell=salesListCell(info,salesListColumn('byLoad')),want=shopLoadFor(salesRecord(id)).date;
  const q=salesRecord(oqOrder(oqCustomer({}),{kind:'quote'})),qv=salesListValue(salesListInfo(q),'byLoad');
  oqThrough(id,'done');const row=readScope(()=>archiveRowOf(salesRecord(id),'2026-12-01',new Date().toISOString()).row);
  return {v:v===want,late:/sl-load-late/.test(cell)&&/late<\/small>/.test(cell),quote:qv,archive:row.byLoad};
 }),{v:true,late:true,quote:'',archive:''});

 eq('Overview: колонка Load, days у станций — дни и «N glass · M/day»',await t.p.evaluate(()=>{
  oqReset();const cut=stationCutCode();slOrder();slScans(cut);navGo('dashboard');render();
  const head=[...document.querySelectorAll('[data-dash-shop] .ch-grid-head span')].map(x=>x.textContent),row=document.querySelector(`[data-board-station="${cut}"]`),cells=row?[...row.querySelectorAll('.ch-grid-cell')]:[];
  const c=cells[2],n=shopLoad().left.get(cut);
  return {head:head.includes('Load, days'),days:c&&c.querySelector('b').textContent===(Math.round(n/15*10)/10).toFixed(1),note:c&&c.querySelector('small').textContent===n+' glass · 15/day'};
 }),{head:true,days:true,note:true});
};
