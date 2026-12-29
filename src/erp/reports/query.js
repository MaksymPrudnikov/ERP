/* =====================================================================
   reports/query  ·  query-1.0
   Движок конструктора отчётов: один запрос — источник, период, фильтры,
   измерение и разбивка, метрики, сортировка, топ, сравнение с прошлым.
   IN : REP_SRC (reports/sources)
   OUT: repQuery(q, ctx) → итог, строки по измерению, ячейки по разбивке,
        то же за период сравнения
   Правило: файл ничего не рисует.

   Запрос q:
   { source, date:{f, preset | from,to}, filters:[{f, op, v}],
     dims:['station' | 'at:month'] (до двух: строки и разбивка),
     more:['glass','mm'] — ещё измерения строк таблицы (как в Looker: строка
     «батч · стекло · толщина»), ключ строки — значения через \u0002,
     metrics:['count' | 'area' | 'area:avg' | 'distinct:customer' …],
     sort:{by:'label'|'metric', i, dir}, limit, other, compare:'prev'|'year',
     having:[{m, op, v}] — фильтр по показателю у строки графика (Used % < 60),
     custom:[{id, name, formula, source, fmt, digits}] — свои показатели
     отчёта (reports/formula), метрика «cm:<id>» }
   ctx — подстановки экранов: {person, station} для '@me' и '@station'.
   Сутки — 0:00–24:00 по часам компьютера, неделя — с понедельника.
   ===================================================================== */
const REP_GRAINS=[['day','Day'],['week','Week'],['month','Month'],['quarter','Quarter'],['year','Year'],['weekday','Weekday'],['hour','Hour']];
const REP_PRESETS=[['today','Today'],['yesterday','Yesterday'],['thisWeek','This week'],['lastWeek','Last week'],['last7','Last 7 days'],['last30','Last 30 days'],['last90','Last 90 days'],
 ['thisMonth','This month'],['lastMonth','Last month'],['thisQuarter','This quarter'],['lastQuarter','Last quarter'],['thisYear','This year'],['lastYear','Last year'],['all','All time']];
const REP_AGGS=[['sum','Sum'],['avg','Average'],['min','Min'],['max','Max']];
const REP_WEEK=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const REP_OPS={dim:[['in','Is any of'],['notIn','Is none of']],text:[['contains','Contains'],['equals','Equals'],['notContains','Does not contain']],
 num:[['gt','>'],['gte','≥'],['lt','<'],['lte','≤'],['between','Between']],date:[['between','Between']]};

/* ------------------------------ Даты -------------------------------- */
function repYmd(d){const p=v=>String(v).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
function repParse(ymd){const [y,m,d]=String(ymd).split('-').map(Number);return new Date(y,(m||1)-1,d||1,12);}
function repAddDays(ymd,n){const d=repParse(ymd);d.setDate(d.getDate()+n);return repYmd(d);}
function repMonday(ymd){const d=repParse(ymd);d.setDate(d.getDate()-(d.getDay()+6)%7);return repYmd(d);}
function repDaysBetween(a,b){return Math.round((repParse(b)-repParse(a))/864e5);}
function repPresetRange(key,now){
 const t=repYmd(now||new Date()),d=repParse(t),y=d.getFullYear(),m=d.getMonth(),q=Math.floor(m/3),last=(yy,mm)=>repYmd(new Date(yy,mm+1,0,12));
 switch(key){
  case 'today':return [t,t];
  case 'yesterday':{const x=repAddDays(t,-1);return [x,x];}
  case 'thisWeek':{const a=repMonday(t);return [a,repAddDays(a,6)];}
  case 'lastWeek':{const a=repAddDays(repMonday(t),-7);return [a,repAddDays(a,6)];}
  case 'last7':return [repAddDays(t,-6),t];
  case 'last30':return [repAddDays(t,-29),t];
  case 'last90':return [repAddDays(t,-89),t];
  case 'thisMonth':return [repYmd(new Date(y,m,1,12)),last(y,m)];
  case 'lastMonth':return [repYmd(new Date(y,m-1,1,12)),last(y,m-1)];
  case 'thisQuarter':return [repYmd(new Date(y,q*3,1,12)),last(y,q*3+2)];
  case 'lastQuarter':return [repYmd(new Date(y,q*3-3,1,12)),last(y,q*3-1)];
  case 'thisYear':return [y+'-01-01',y+'-12-31'];
  case 'lastYear':return [(y-1)+'-01-01',(y-1)+'-12-31'];
 }
 return null;
}
/* Период запроса: свои даты или пресет; null — всё время. */
function repRange(dt){
 if(!dt)return null;
 if(dt.from||dt.to)return [dt.from||'',dt.to||''];
 return repPresetRange(dt.preset);
}
/* Сравнение: прошлый период той же длины или те же даты год назад. */
function repCompareRange(r,kind){
 if(!r||!r[0]||!r[1])return null;
 if(kind==='year'){const s=x=>{const d=repParse(x);d.setFullYear(d.getFullYear()-1);return repYmd(d);};return [s(r[0]),s(r[1])];}
 /* Целые месяцы сравниваются с целыми месяцами: октябрь — с сентябрём, а не с 31 августа – 30 сентября; квартал — с прошлым кварталом (№5). */
 if(kind==='prev'){const a=repParse(r[0]),b=repParse(r[1]),n=(b.getFullYear()-a.getFullYear())*12+b.getMonth()-a.getMonth()+1;
  if(a.getDate()===1&&repParse(repAddDays(r[1],1)).getDate()===1&&n>0)return [repYmd(new Date(a.getFullYear(),a.getMonth()-n,1,12)),repAddDays(r[0],-1)];
  const len=repDaysBetween(r[0],r[1])+1;return [repAddDays(r[0],-len),repAddDays(r[0],-1)];}
 return null;
}
function repIsoDay(v){return typeof salesListIsoDay==='function'?salesListIsoDay(v):String(v||'').slice(0,10);}

/* ------------------------------ Поля -------------------------------- */
function repFields(S){return S.fields();}
function repField(S,k){return repFields(S).find(f=>f.k===k)||null;}
function repGet(f,row){return f.get?f.get(row):row[f.k];}
function repDimParse(d){const i=String(d||'').indexOf(':');return i<0?{f:String(d||''),g:''}:{f:d.slice(0,i),g:d.slice(i+1)};}
/* Корзина даты: день, понедельник недели, месяц, квартал, год, день недели,
   час. Ключи — строки, по ним и сортируется. */
function repBucket(v,g){
 const day=repIsoDay(v);if(!day)return '';
 switch(g){
  case 'week':return repMonday(day);
  case 'month':return day.slice(0,7);
  case 'quarter':return day.slice(0,4)+'-Q'+(Math.floor((+day.slice(5,7)-1)/3)+1);
  case 'year':return day.slice(0,4);
  case 'weekday':return String((repParse(day).getDay()+6)%7);
  case 'hour':{const d=new Date(v);return /T/.test(String(v))&&!Number.isNaN(d.getTime())?String(d.getHours()).padStart(2,'0'):'';}
 }
 return day;
}
function repBucketText(g,v){
 if(v===''||v==null)return 'No date';
 switch(g){
  case 'week':return 'Wk '+salesListShortDay(v);
  case 'month':{const [y,m]=v.split('-');return new Date(+y,+m-1,1).toLocaleDateString('en-US',{month:'short',year:'numeric'});}
  case 'quarter':{const [y,q]=v.split('-');return q+' '+y;}
  case 'year':return v;
  case 'weekday':return REP_WEEK[+v]||v;
  case 'hour':return (+v)+':00';
 }
 return salesListShortDay(v);
}
function repDimValue(S,row,d){
 const p=repDimParse(d),f=repField(S,p.f);if(!f)return '—';
 const v=repGet(f,row);
 if(f.type==='date')return repBucket(v,p.g||'day');
 return v==null||v===''?'—':String(v);
}
function repDimText(S,d,v){const p=repDimParse(d),f=repField(S,p.f);return f&&f.type==='date'?repBucketText(p.g||'day',v):String(v);}
function repDimLabel(S,d){const p=repDimParse(d),f=repField(S,p.f);if(!f)return d;const g=REP_GRAINS.find(x=>x[0]===p.g);return f.type==='date'?(g?g[1]:'Day')+(repDates(S).length>1?' · '+f.label:''):f.label;}
function repDates(S){return (S.date||[]).filter(k=>repField(S,k));}
/* Что можно выбрать измерением: поля-списки и текст, даты по корзинам. */
function repDimOptions(S){
 const out=[];
 repFields(S).forEach(f=>{
  if(f.type==='dim'||f.type==='text')out.push([f.k,f.label,repFieldNote(f)]);
  if(f.type==='date')REP_GRAINS.forEach(([g,l])=>{if(g==='hour'&&!/at$/.test(f.k))return;out.push([f.k+':'+g,l+(repDates(S).length>1?' · '+f.label:''),'Group by '+l.toLowerCase()+' of '+f.label+' (date)']);});
 });
 return out;
}

/* ------------------------------ Метрики ------------------------------ */
/* Вычисляемая метрика (как calculated field в Looker): метрика ÷ × + −
   другая метрика или число. Ключ «calc:area~div~hours», число — «n:1000».
   Делится сумма на сумму по той же выборке: ft² в час — все ft² на все
   часы, а не среднее из долей. */
const REP_CALC_OPS=[['div','÷'],['mul','×'],['add','+'],['sub','−']];
function repCalcParse(k){const m=/^calc:(.+?)~(div|mul|add|sub)~(.+)$/.exec(String(k||''));return m?{a:m[1],op:m[2],b:m[3]}:null;}
function repCalcKey(a,op,b){return 'calc:'+a+'~'+op+'~'+b;}
/* Метрика по ключу: своя у источника или числовое поле с агрегатом
   («area:avg»), или число разных значений поля («distinct:customer»), или
   вычисляемая. */
/* Свои показатели открытого отчёта — для подписей и меню экрана (view/reports). */
let repCustomCur=[];
function repSrcKey(S){return S.key||Object.keys(REP_SRC).find(k=>REP_SRC[k]===S)||'';}
function repMetric(S,k,custom){
 custom=custom||repCustomCur;
 if(/^cm:/.test(String(k))){
  const src=repSrcKey(S),d=custom.find(x=>'cm:'+x.id===k&&x.source===src);if(!d)return null;
  const p=repFormulaParse(d.formula,S,custom.filter(x=>x.source===src));if(!p.ast)return null;
  return {k,label:d.name,agg:'formula',ast:p.ast,money:d.fmt==='money',pct:d.fmt==='pct',digits:Number.isFinite(+d.digits)?+d.digits:d.fmt==='number'?1:2};
 }
 const c=repCalcParse(k);
 if(c){
  const a=repMetric(S,c.a,custom),num=/^n:/.test(c.b)?+c.b.slice(2):null,b=num==null?repMetric(S,c.b,custom):null;
  if(!a||(num==null&&!b)||(num!=null&&!Number.isFinite(num)))return null;
  const sign=REP_CALC_OPS.find(x=>x[0]===c.op)[1],money=c.op==='div'||c.op==='mul'?!!a.money&&!(b&&b.money):!!a.money&&!!(b&&b.money);
  return {k,label:a.label+' '+sign+' '+(b?b.label:chNum(num,4)),agg:'calc',op:c.op,a,b,num,money,digits:c.op==='div'?2:Math.max(a.digits||0,b&&b.digits||0)};
 }
 const own=(S.metrics||[]).find(m=>m.k===k);if(own)return own;
 const i=String(k).indexOf(':'),a=i<0?k:k.slice(0,i),b=i<0?'':k.slice(i+1);
 if(a==='distinct'){const f=repField(S,b);return f?{k,label:f.label+' · distinct',agg:'distinct',f:b}:null;}
 if(a==='count'&&b){const f=repField(S,b);return f?{k,label:f.label+' · count',agg:'nonempty',f:b}:null;}
 const f=repField(S,a);if(!f||f.type!=='num')return null;
 const agg=REP_AGGS.some(x=>x[0]===b)?b:'sum';
 return {k,label:f.label+(agg==='sum'?'':' · '+REP_AGGS.find(x=>x[0]===agg)[1].toLowerCase()),agg,f:a,digits:agg==='avg'?Math.max(1,f.digits||0):f.digits,money:f.money,unitBy:f.unitBy};
}
/* Что это за поле и показатель — одной строкой в подсказках и под списками
   (владелец, 03.11: «Glass два раза без объяснения, что и как»). */
const REP_FIELD_NOTES={'Glass':'glass type','Thickness':'glass thickness','Customer':'who ordered','Order':'order number','Batch':'cutting batch','Glass ID':'one piece of glass',
 'Sheet size':'size of the raw sheet','Size':'size of the piece','Shape':'rectangle or shape','Manufacturer':'who makes the glass','Station':'where it was scanned','Dolly / skid':'carrier the glass sits on',
 'PO':'customer PO number','Sales rep':'who sold it','Unit type':'IGU, lami or single','Temper':'annealed, tempered or heat-strengthened','Due':'date promised','Priority':'order priority','Line mark':'mark on the order line',
 'Glass pcs':'number of glass pieces','Glass ft²':'area of the glass pieces','Sheet ft²':'area of the raw sheets','Waste ft²':'offcut area thrown away','Units':'finished units','Sheets':'raw sheets','Linear in':'edge length, inches',
 '$ by price list':'work priced by the price list','Order total':'order amount'};
function repFieldNote(f){
 const ty=f.type==='dim'?'list':f.type==='num'?'number':f.type,n=REP_FIELD_NOTES[f.label];
 return f.label+' — '+(n?n+' ':'')+'('+ty+(f.type==='dim'?', group or filter by it':f.type==='num'?', can be summed or averaged':'')+')';
}
function repMetricNote(S,m){
 const fl=k=>{const f=repField(S,k);return f?f.label:k;};
 const w=m.agg==='count'?'counts rows'+(S.hint?': '+S.hint.charAt(0).toLowerCase()+S.hint.slice(1):'')
  :m.agg==='sum'?'total of '+fl(m.f):m.agg==='avg'?'average of '+fl(m.f):m.agg==='min'?'smallest '+fl(m.f):m.agg==='max'?'largest '+fl(m.f)
  :m.agg==='distinct'?'how many different '+fl(m.f)+' values':m.agg==='nonempty'?'rows where '+fl(m.f)+' is filled'
  :m.agg==='ratio'?fl(m.num)+' ÷ '+fl(m.den)+(m.pct?' in %':''):m.agg==='formula'?'your formula':m.agg==='calc'?'calculated':'';
 return m.label+' — '+w;
}
function repMetricOptions(S,custom){
 const out=(S.metrics||[]).map(m=>[m.k,m.label,repMetricNote(S,m)]);
 const src=repSrcKey(S);(custom||repCustomCur).filter(x=>x.source===src).forEach(x=>out.push(['cm:'+x.id,x.name,x.name+' — your formula: '+x.formula]));
 repFields(S).forEach(f=>{
  if(f.type==='num'){REP_AGGS.forEach(([a,l])=>{const k=a==='sum'?f.k:f.k+':'+a;if(!out.some(x=>x[0]===k)){const m=repMetric(S,k,custom);out.push([k,f.label+(a==='sum'?'':' · '+l.toLowerCase()),m?repMetricNote(S,m):'']);}});}
  if(f.type==='dim'||f.type==='text'){const c=repMetric(S,'count:'+f.k,custom),d=repMetric(S,'distinct:'+f.k,custom);out.push(['count:'+f.k,f.label+' · count',repMetricNote(S,c)]);out.push(['distinct:'+f.k,f.label+' · distinct',repMetricNote(S,d)]);}
 });
 return out;
}
function repAgg(S,m,list){
 if(m.agg==='formula')return repFormulaEval(m.ast,S,list);
 if(m.agg==='calc'){const a=repAgg(S,m.a,list),b=m.b?repAgg(S,m.b,list):m.num;if(a==null||b==null)return null;return m.op==='div'?(b?a/b:null):m.op==='mul'?a*b:m.op==='add'?a+b:a-b;}
 /* Количество в единице строки (unitBy): дюймы с ft² не складываются — где
    в выборке разные единицы, числа нет. */
 if(m.unitBy){const u=new Set(),k=m.f||m.den;list.forEach(r=>{if(+r[k])u.add(r[m.unitBy]);});if(u.size>1)return null;}
 if(m.agg==='count')return list.length;
 if(m.agg==='nonempty'){const f=repField(S,m.f);let c=0;list.forEach(r=>{const v=f?repGet(f,r):r[m.f];if(v!=null&&v!==''&&v!=='—')c++;});return c;}
 if(m.agg==='distinct'){const f=repField(S,m.f),set=new Set();list.forEach(r=>{const v=f?repGet(f,r):r[m.f];if(v!=null&&v!==''&&v!=='—')set.add(v);});return set.size;}
 if(m.agg==='ratio'){let a=0,b=0;list.forEach(r=>{a+=+r[m.num]||0;b+=+r[m.den]||0;});return b?a/b*(m.pct?100:1):null;}
 let s=0,n=0,lo=null,hi=null;
 list.forEach(r=>{const v=r[m.f];if(v==null||v===''||!Number.isFinite(+v))return;const x=+v;s+=x;n++;if(lo==null||x<lo)lo=x;if(hi==null||x>hi)hi=x;});
 if(!n)return m.agg==='sum'&&!m.money?0:null;
 return m.agg==='avg'?s/n:m.agg==='min'?lo:m.agg==='max'?hi:s;
}
function repFmt(m,v){
 if(v==null||Number.isNaN(v))return '—';
 if(m.money)return (v<0?'-$':'$')+Math.abs(+v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 return chNum(v,m.digits||0)+(m.pct?'%':'');
}

/* ------------------------------ Фильтры ------------------------------ */
function repSub(v,ctx){return v==='@me'?ctx.person||'':v==='@station'?ctx.station||'':v;}
function repFilterTest(S,flt,row,ctx){
 const f=repField(S,flt.f);if(!f)return true;
 let v=repGet(f,row);if(f.type==='date')v=repIsoDay(v);
 const list=(Array.isArray(flt.v)?flt.v:[flt.v]).map(x=>repSub(x,ctx));
 /* Фильтр без значений (только что добавленный «Is any of») ничего не
    отсекает — иначе график молча становится нулём. */
 if((flt.op==='in'||flt.op==='notIn')&&!list.filter(x=>x!==''&&x!=null).length)return true;
 const s=v==null?'':String(v),low=s.toLowerCase(),a=list[0],b=list[1];
 switch(flt.op){
  case 'in':return list.includes(s===''?'—':s);
  case 'notIn':return !list.includes(s===''?'—':s);
  case 'contains':return low.includes(String(a||'').toLowerCase());
  case 'notContains':return !low.includes(String(a||'').toLowerCase());
  case 'equals':return low===String(a||'').toLowerCase();
  case 'gt':return v!==''&&v!=null&&+v>+a;
  case 'gte':return v!==''&&v!=null&&+v>=+a;
  case 'lt':return v!==''&&v!=null&&+v<+a;
  case 'lte':return v!==''&&v!=null&&+v<=+a;
  case 'between':return f.type==='date'?!!s&&(!a||s>=a)&&(!b||s<=b):v!==''&&v!=null&&(a===''||a==null||+v>=+a)&&(b===''||b==null||+v<=+b);
 }
 return true;
}
/* Период уходит и источнику: тяжёлый (Products sold) считает только его —
   месяц на годе не ждёт расчёта всего года. Отбор ниже всё равно тот же. */
function repSelect(S,df,range,filters,ctx){
 const f=df?repField(S,df):null;
 return S.rows({df,range}).filter(r=>{
  if(f&&range){const d=repIsoDay(repGet(f,r));if(!d||(range[0]&&d<range[0])||(range[1]&&d>range[1]))return false;}
  return (filters||[]).every(x=>repFilterTest(S,x,r,ctx));
 });
}
/* Фильтры, которых у источника нет (фильтр отчёта с поля другого
   источника, устаревший фильтр графика): график их не применяет и говорит
   об этом, а не показывает всё молча (аудит 25.10.2026, R-3). */
function repSkippedFilters(S,q){return [...new Set((q.skip||[]).concat((q.filters||[]).filter(x=>x&&x.f&&!repField(S,x.f)).map(x=>x.f)))];}
function repFieldLabelAny(k){for(const S of Object.values(REP_SRC)){const f=repField(S,k);if(f)return f.label;}return k;}
/* Значения поля для фильтра «Is any of» — то, что есть в данных. */
function repFieldValues(S,k){const f=repField(S,k);if(!f)return [];const set=new Set();S.rows().forEach(r=>{const v=repGet(f,r);set.add(v==null||v===''?'—':String(v));});return [...set].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));}

/* ------------------------------ Порядок ------------------------------ */
/* Все корзины периода, и пустые: месяц без резки — ноль, а не дыра. Без
   границ периода — от первой до последней корзины в данных. Дни за семь лет —
   все дни (владелец, 03.11.2026: «ничего не ограничивать»); REP_DATE_MAX —
   только защита от битой даты (год 9999), а не предел показа. */
const REP_DATE_MAX=40000;
function repDateKeys(g,range,present){
 if(g==='hour')return Array.from({length:24},(_,h)=>String(h).padStart(2,'0'));
 if(g==='weekday')return ['0','1','2','3','4','5','6'];
 const have=present.filter(Boolean).sort(),lo=range&&range[0]?repBucket(range[0],g):have[0],hi=range&&range[1]?repBucket(range[1],g):have[have.length-1],out=[];
 if(!lo||!hi)return have;
 if(g==='day'||g==='week'){for(let d=lo;d<=hi&&out.length<=REP_DATE_MAX;d=repAddDays(d,g==='week'?7:1))out.push(d);}
 else if(g==='month'){let [y,m]=lo.split('-').map(Number);for(let k=lo;k<=hi&&out.length<=REP_DATE_MAX;){out.push(k);if(++m>12){m=1;y++;}k=y+'-'+String(m).padStart(2,'0');}}
 else if(g==='quarter'){let y=+lo.slice(0,4),q=+lo.slice(6);for(let k=lo;k<=hi&&out.length<=REP_DATE_MAX;){out.push(k);if(++q>4){q=1;y++;}k=y+'-Q'+q;}}
 else if(g==='year'){for(let y=+lo;y<=+hi&&out.length<=REP_DATE_MAX;y++)out.push(String(y));}
 return out.length>REP_DATE_MAX?have:out;
}
function repIsTime(S,d){const p=repDimParse(d),f=repField(S,p.f);return !!f&&f.type==='date';}
function repOrderKeys(S,d,groups,ms,q,range){
 const keys=[...groups.keys()],p=repDimParse(d);
 if(repIsTime(S,d)){
  /* Корзины периода — и те, что есть в данных вне них: строка без даты
     («No date») и дата другого поля за границей периода. Иначе итог больше
     суммы строк, а разница нигде не видна. */
  const all=repDateKeys(p.g||'day',range,keys),inAll=new Set(all),extra=keys.filter(k=>k&&!inAll.has(k));
  const sorted=(all.length?all.concat(extra).sort():keys.filter(Boolean).sort()).concat(keys.includes('')?['']:[]);
  return q.sort&&q.sort.dir==='desc'&&(!q.sort.by||q.sort.by==='label')?sorted.slice().reverse():sorted;
 }
 const by=q.sort&&q.sort.by==='label'?'label':'metric',i=q.sort&&Number.isInteger(q.sort.i)?q.sort.i:0,dir=q.sort&&q.sort.dir==='asc'?1:-1;
 if(by==='label'||!ms.length){
  const cmp=repSeqSort(S,p.f);
  if(cmp&&!(q.sort&&q.sort.by==='label'))return keys.sort(cmp);
  return keys.sort((a,b)=>(q.sort&&q.sort.by==='label'?dir:1)*String(a).localeCompare(String(b),undefined,{numeric:true}));
 }
 const m=ms[Math.min(i,ms.length-1)],val=new Map(keys.map(k=>[k,repAgg(S,m,groups.get(k))]));
 return keys.sort((a,b)=>dir*((val.get(a)||0)-(val.get(b)||0))||String(a).localeCompare(String(b),undefined,{numeric:true}));
}
/* Порядок значений по смыслу: станции — по маршруту, у поля со своим
   порядком (seq: «где стекло» — от «не проверено» до «готово») — по нему. */
function repStationAt(v){const n=(DB.station||[]).map(s=>s.code).indexOf(v);return n<0?999:n;}
function repSeqSort(S,k){const f=repField(S,k);if(f&&f.seq)return (a,b)=>f.seq(a)-f.seq(b);return k==='station'?(a,b)=>repStationAt(a)-repStationAt(b):null;}
function repGroupBy(S,rows,d,key){const g=new Map();rows.forEach(r=>{const k=key?key(r):repDimValue(S,r,d);if(!g.has(k))g.set(k,[]);g.get(k).push(r);});return g;}

/* ------------------------------- Запрос ------------------------------ */
function repQuery(q,ctx){
 ctx=ctx||{};const S=REP_SRC[q&&q.source];if(!S)return null;
 const dates=repDates(S),df=q.date&&dates.includes(q.date.f)?q.date.f:dates[0]||'',range=df?repRange(q.date||{}):null;
 const custom=q.custom||repCustomCur,ms=(q.metrics&&q.metrics.length?q.metrics:[S.metrics[0].k]).map(k=>repMetric(S,k,custom)).filter(Boolean);
 const dims=(q.dims||[]).filter(d=>d&&repField(S,repDimParse(d).f)).slice(0,2);
 const vals=list=>ms.map(m=>repAgg(S,m,list));
 let rows=repSelect(S,df,range,q.filters,ctx);
 /* Фильтр по показателю (как в Looker): строка графика остаётся, если её
    значение подходит; итог и разбивка — по оставшимся. Без измерения — весь итог. */
 const having=(q.having||[]).map(h=>({h,m:repMetric(S,h.m,custom)})).filter(x=>x.m),pass=list=>having.every(({h,m})=>repHavingTest(h,repAgg(S,m,list)));
 if(having.length&&!(q.dims||[]).some(d=>d&&repField(S,repDimParse(d).f))&&!pass(rows))rows=[];
 /* Измерения строк сверх первого — только у списка значений, не у даты. */
 const more=dims[0]&&!repIsTime(S,dims[0])?(q.more||[]).filter(d=>d&&d!==dims[0]&&repField(S,d)&&!repIsTime(S,d)):[];
 const rowKey=more.length?r=>[dims[0]].concat(more).map(d=>repDimValue(S,r,d)).join('\u0002'):null;
 const out={source:q.source,label:S.label,df,range,dims,more,metrics:ms,count:rows.length,rows,total:vals(rows),keys:[],keys2:[],cells:new Map(),rowTotals:new Map(),colTotals:new Map(),groups:new Map()};
 if(dims[0]){
  /* Несколько измерений строк — по умолчанию по именам: строки одной толщины
     и одного стекла идут подряд, батчи внутри (найти глазами). */
  const g1=repGroupBy(S,rows,dims[0],rowKey);
  if(having.length){[...g1.keys()].forEach(k=>{if(!pass(g1.get(k)))g1.delete(k);});rows=[...g1.values()].flat();out.rows=rows;out.count=rows.length;out.total=vals(rows);}
  let keys=repOrderKeys(S,dims[0],g1,ms,rowKey&&!q.sort?Object.assign({},q,{sort:{by:'label',i:0,dir:'asc'}}):q,range);
  /* Топ N: остальное — строкой «Other», если попросили. Даты не режутся. */
  if(!repIsTime(S,dims[0])&&q.limit>0&&keys.length>q.limit){const rest=keys.slice(q.limit);keys=keys.slice(0,q.limit);if(q.other){g1.set('__other',rest.flatMap(k=>g1.get(k)));keys.push('__other');}}
  out.keys=keys;out.groups=g1;keys.forEach(k=>out.rowTotals.set(k,vals(g1.get(k)||[])));
  if(dims[1]){
   /* Разбивка — все значения (владелец, 03.11.2026: раньше семь и «Other»),
      по имени (станции — по маршруту). Цвет значению даёт экран по полному
      списку значений поля, а не по этой выборке. */
   const g2=repGroupBy(S,rows,dims[1]);let k2=repIsTime(S,dims[1])?repOrderKeys(S,dims[1],g2,ms,{},range).filter(k=>g2.has(k)):[...g2.keys()];
   if(!repIsTime(S,dims[1]))k2=k2.sort(repSeqSort(S,repDimParse(dims[1]).f)||((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true})));
   out.keys2=k2;
   /* Строка — в одной клетке: разбивка по дням за годы — тысячи колонок, перебирать строки на каждую нельзя. */
   const col=new Map();k2.forEach(k=>(g2.get(k)||[]).forEach(r=>col.set(r,k)));
   keys.forEach(a=>{const parts=new Map();(g1.get(a)||[]).forEach(r=>{const b=col.get(r);if(b===undefined)return;let l=parts.get(b);if(!l)parts.set(b,l=[]);l.push(r);});k2.forEach(b=>out.cells.set(a+'\u0001'+b,vals(parts.get(b)||[])));});
   k2.forEach(b=>out.colTotals.set(b,vals(g2.get(b)||[])));
  }
 }
 if(q.compare&&range&&range[0]&&range[1]){
  const cr=repCompareRange(range,q.compare);
  if(cr){
   /* Прошлый период — с тем же фильтром по показателю (having), что и нынешний: иначе сравнивались разные выборки
      (аудит Codex 08.12.2026, C12). Итог сравнения — по прошедшим группам. */
   let crows=repSelect(S,df,cr,q.filters,ctx);
   if(having.length&&!dims[0]&&!pass(crows))crows=[];
   const c={range:cr,kind:q.compare,total:null,rowTotals:new Map()};
   if(dims[0]){
    const g=repGroupBy(S,crows,dims[0],rowKey);
    if(having.length){[...g.keys()].forEach(k=>{if(!pass(g.get(k)))g.delete(k);});crows=[...g.values()].flat();}
    /* Даты сравниваются по месту: первый месяц с первым месяцем. */
    /* Новые сверху — ключи этого года развёрнуты: место считается от первого (№6). */
    if(repIsTime(S,dims[0])){const ck=repDateKeys(repDimParse(dims[0]).g||'day',cr,[...g.keys()]),back=q.sort&&q.sort.dir==='desc'&&(!q.sort.by||q.sort.by==='label'),ks=back?out.keys.slice().reverse():out.keys,at=new Map(ks.filter(Boolean).map((k,i)=>[k,ck[i]]));out.keys.forEach(k=>c.rowTotals.set(k,vals(g.get(k?at.get(k):'')||[])));}
    /* Other прошлого периода — всё, что не в показанном Top N, и то, чего
       сейчас нет (аудит 25.10.2026, R-4): сумма строк — итог периода. */
    else{const shown=new Set(out.keys);out.keys.forEach(k=>c.rowTotals.set(k,vals(k==='__other'?[...g.keys()].filter(x=>!shown.has(x)).flatMap(x=>g.get(x)):g.get(k)||[])));}
   }
   c.total=vals(crows);out.compare=c;
  }
 }
 return out;
}
const REP_HAVING_OPS=[['gt','>'],['gte','≥'],['lt','<'],['lte','≤'],['eq','='],['between','Between']];
function repHavingTest(h,v){
 if(v==null||!Number.isFinite(+v))return false;const a=+h.v[0],b=+h.v[1];if(h.v[0]===''||h.v[0]==null||!Number.isFinite(a))return true;
 switch(h.op){case 'gt':return v>a;case 'gte':return v>=a;case 'lt':return v<a;case 'lte':return v<=a;case 'eq':return Math.abs(v-a)<1e-9;case 'between':return v>=a&&(!Number.isFinite(b)||h.v[1]===''||v<=b);}
 return true;
}
function repKeyText(S,d,k){return k==='__other'?'Other':repDimText(S,d,k);}
