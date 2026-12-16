/* =====================================================================
   view/md-catalog  ·  md-catalog-1.0
   Data → Catalog в виде плана Master Data («Как выглядит Catalog»;
   владелец, 23.10.2026: «доделай до конца»): слева дерево групп со
   счётчиками, в центре список выбранного типа, справа превью строки.
   Поиск сверху — в открытом разделе, весь каталог — кнопкой All catalog
   (план доработок v1.16, пункт 4; владелец 30.10.2026 — вариант A1).
   Счётчики «не хватает» только предупреждают.
   IN : таблицы Master Data; экраны списков из view/masterdata
   OUT: html

   Списки и карточки остались прежними функциями (viewMdGlass, viewMdSpacer,
   viewMdCatalogues, viewMdHardware): узел дерева только выбирает, какой
   из них открыт, — поэтому mdTab остаётся materials / works / hardware.
   ===================================================================== */
const MD_CATALOG_TREE=[
 ['Items',[['glassProduct','Glass','materials','glass'],['glassSheet','Supply points','materials','glass']]],
 ['IGU parts',[['spacerVariant','Spacers','materials','igu'],['gasProduct','Gas','materials','igu'],['sealantProduct','Sealants','materials','igu'],['iguPart','IGU parts','materials','igu'],['muntinBar','Muntin bars','materials','igu']]],
 ['Lamination',[['interlayerProduct','Interlayers','materials','lamination']]],
 ['Surface',[['fritProduct','Frit','works'],['spandrelProduct','Spandrel','works'],['spandrelColour','Spandrel colours','works']]],
 ['Hardware',[['hardwareModel','Hinges, clamps, patches','hardware']]],
 ['Stock',[['stockItem','Stock items','materials','stock']]],
 ['Services',[['serviceRate','Works','works'],['heatTreatment','Heat treatment','works'],['edgeAllowance','Cutting allowance','works']]],
 ['Recipes',[['surroundRecipe','IGU surround','materials','igu']]]
];
let mdCatalogQuery='',mdPeek='',mdCatalogAll=false,mdPreview=true;
function mdCatalogNode(){
 if(mdTab==='hardware')return 'hardwareModel';
 if(mdTab==='works')return mdCatKind;
 return mdMatView;
}
/* Другой раздел — поиск снова в разделе (P4-R2). */
function mdPeekClose(){mdPeek='';render();}
function mdCatalogMore(){mdCatalogLimit=(mdCatalogLimit||MD_PAGE)+MD_PAGE;render();}
function mdCatalogGo(key){
 const hit=MD_CATALOG_TREE.flatMap(g=>g[1]).find(n=>n[0]===key);if(!hit)return;
 if(mdSetTab(hit[2])===false)return;
 if(hit[2]==='materials'){if(mdMatSwitch(hit[3],key)===false)return;}else if(hit[2]==='works')mdCatKind=key;
 if(typeof mdAllowanceEnter==='function')mdAllowanceEnter();
 mdCatalogQuery='';mdCatalogAll=false;mdCatalogLimit=0;mdPeek='';if(typeof mdGlassLimit!=='undefined')mdGlassLimit=MD_PAGE;render();
}
function mdFilmDensity(x){const r=(DB.materialWeightRates||[]).find(r=>r.key==='film:'+x.id);return r?mdNonNeg(r.rate):null;}
function mdCatalogCount(key){return (DB[key]||[]).filter(x=>x&&x.active!==false).length;}
/* Чего не хватает в открытом списке (аудит D-4: «No price 466» над Gas
   считал весь каталог): цена, станция работы, вес и рецепт рамки. */
function mdCatalogHealth(node){
 const live=(DB[node]||[]).filter(x=>x&&x.active!==false),n=f=>live.filter(f).length;
 if(node==='glassProduct')return [['No price',n(g=>g.salePriceAnnealed==null&&g.salePriceTempered==null)],['No short name',n(g=>!g.shortName)]];
 if(node==='spacerVariant')return [['No price',n(x=>x.salePrice==null)],['No weight',n(x=>x.weightG==null)],['Not measured',n(x=>x.weightG!=null&&!x.weightMeasured)],['No recipe',n(x=>!surroundRecipeById(x.recipeId))]];
 if(node==='serviceRate')return [['No station',n(w=>!w.rule&&!w.station)]];
 if(node==='edgeAllowance')return [['No rule',mdAllowanceGaps().reduce((a,g)=>a+g.mm.length,0)]];
 /* Плотность плёнки и газа — вес заказов (пункт 14): пусто — вес Partial. */
 if(node==='interlayerProduct')return [['No price',n(x=>x.salePrice==null)],['No density',n(x=>mdFilmDensity(x)==null)]];
 if(node==='gasProduct')return [['No price',n(x=>x.salePrice==null)],['No density',n(x=>x.densityKgM3==null)]];
 if(['sealantProduct','iguPart','fritProduct','spandrelProduct'].includes(node))return [['No price',n(x=>x.salePrice==null)]];
 return [];
}
/* Сколько найденного показано; 0 — первая страница (MD_PAGE из views/masterdata, он грузится позже). */
let mdCatalogLimit=0;
/* Поиск: имя, код, поставщик. node — только этот раздел (P4-R1), без
   него — весь каталог. */
function mdCatalogMatch(x,q){return !!x&&[x.op,x.name,x.code,x.shortName,x.id,x.supplier,x.manufacturer,x.productCode,x.subcategory].join(' ').toLowerCase().includes(q);}
function mdCatalogSearch(q,node){
 q=q.trim().toLowerCase();if(!q)return [];
 const out=[];
 MD_CATALOG_TREE.forEach(([,nodes])=>nodes.forEach(([t,label])=>{if(node&&t!==node)return;(DB[t]||[]).forEach(x=>{
  if(mdCatalogMatch(x,q))out.push({t,label,x});});}));
 return out;
}
/* Строки справочника (Catalogues) под запросом раздела: список тот же, с
   Edit и + New. */
function mdCatalogFilterRows(rows){
 const q=mdCatalogQuery.trim().toLowerCase();return q&&!mdCatalogAll?rows.filter(x=>mdCatalogMatch(x,q)):rows;
}
function mdCatalogScope(all){mdCatalogAll=!!all;mdCatalogLimit=0;render();document.getElementById('mdCatalogSearch')?.focus();}
/* + New при поиске и пустой выдаче — в открытом разделе (P4-R3). */
function mdCatalogNew(node){
 mdCopy=null;mdCatalogGo(node);
 ({glassProduct:mdGlassNew,glassSheet:mdSheetNew,spacerVariant:mdSpacerNew,hardwareModel:mdHwModelNew,surroundRecipe:mdRecipeNew,edgeAllowance:()=>mdAllowanceAdd('')}[node]||mdCatNew)();
}
function mdCatalogSearchChange(el){
 mdCatalogQuery=el.value;mdCatalogLimit=0;const pos=el.selectionStart;render();
 requestAnimationFrame(()=>{const e=document.getElementById('mdCatalogSearch');if(e){e.focus();try{e.setSelectionRange(pos,pos);}catch(x){}}});
}
/* Открыть карточку строки: узел дерева, затем форма своего списка. */
function mdCatalogOpen(t,id){
 mdCopy=null;mdCatalogGo(t);
 if(t==='glassProduct')mdGlassEdit(id);else if(t==='spacerVariant')mdSpacerEditRow(id);else if(t==='glassSheet')mdSheetEditRow(id);
 else if(t==='hardwareModel')mdHwModelEditRow(id);else if(t==='surroundRecipe')mdRecipeShow(id);else if(t!=='edgeAllowance')mdCatEditRow(id);
}
/* Рецепт правится прямо в своей карточке: Open — к ней на экране. */
function mdRecipeShow(id){
 const el=document.querySelector('[data-recipe="'+CSS.escape(id)+'"]');if(!el)return;
 el.scrollIntoView({block:'start'});el.classList.add('md-recipe-on');setTimeout(()=>el.classList.remove('md-recipe-on'),1500);
}
/* Превью: клик по строке списка (не по полю и не по кнопке). */
function mdCatalogRowClick(ev){
 const tr=ev.target.closest('[data-md-row]');if(!tr||ev.target.closest('input,select,button,a,textarea'))return;
 mdPeek=tr.getAttribute('data-md-row');render();
}
function mdPeekFacts(t,x){
 const money=v=>v==null?null:Number(v).toFixed(2),f=[],miss=[];
 if(t==='glassProduct'){f.push(['Short name',x.shortName],['Thickness',x.thicknessMm==null?null:x.thicknessMm+' mm'],['Manufacturer',x.manufacturer],['Price AN',money(x.salePriceAnnealed)],['Price FT',money(x.salePriceTempered)],['Supply rows',String(glassSheetsFor(x.code).length)]);
  if(x.salePriceAnnealed==null&&x.salePriceTempered==null)miss.push('no price');if(!glassSheetsFor(x.code).length)miss.push('no supply');if(!x.shortName)miss.push('no short name');}
 else if(t==='spacerVariant'){const rec=surroundRecipeById(x.recipeId);f.push(['System',x.system],['Size',x.size],['Price',money(x.salePrice)],['Weight',x.weightG==null?null:x.weightG+' '+SPACER_WEIGHT_PER[x.weightPer]],['Recipe',rec?rec.name:null]);
  if(x.salePrice==null)miss.push('no price');if(x.weightG==null)miss.push('no weight');else if(!x.weightMeasured)miss.push('not measured');if(!rec)miss.push('no recipe');}
 else if(t==='serviceRate'){f.push(['Station',x.station],['Unit',x.unit],['Price',mdWorkTiersText(x)]);if(!x.rule&&!x.station)miss.push('no station');mdWorkWarnings(x).forEach(w=>miss.push(w));}
 /* Supply points, Hardware, Recipes (аудит 25.10.2026, D-1). Закупочная
    цена — с галочкой Cost & margin, не здесь. */
 else if(t==='glassSheet'){const g=glassProductByCode(x.productCode),sup=x.supplierId&&typeof purSupplierFind==='function'?purSupplierFind(x.supplierId):null;
  f.push(['Glass',g?g.code+' · '+g.name:x.productCode],['Supplier',sup?sup.name:x.supplier],['Sheet',x.sheetWIn&&x.sheetHIn?x.sheetWIn+' × '+x.sheetHIn+' in':null],['Unit',mdUnitName(x.purchaseUnit)],['Availability',x.availability],['Lead time',x.leadTimeDays==null?null:x.leadTimeDays+' days'],['Price date',x.priceDate]);
  if(!g)miss.push('no product');if(!x.sheetWIn||!x.sheetHIn)miss.push('size missing');}
 else if(t==='hardwareModel'){const kind=hardwareKindRow(x.kind);
  f.push(['Kind',kind?hardwareKindName(x.kind):null],['Series',x.series],['On the drawing',hardwareModelShort(x)],['Glass thickness',x.thickness],['Supplier code',x.supplierCode],['On drawings',String(mdHwModelUsage(x.id))],['Note',x.note]);
  if(!kind)miss.push('no kind');}
 else if(t==='surroundRecipe'){const fixed=p=>p==='spacer'||p==='gas',users=mdRecipeUsers(x.id);
  f.push(['PIB per side',x.pibPerSideMm==null?null:x.pibPerSideMm+' mm'],...x.rows.map(r=>[surroundPartLabel(r.part),fixed(r.part)?(r.part==='spacer'?'from the spacer card':'from the gas card'):r.amount==null?null:r.amount+' '+SURROUND_PER[r.per]+(r.wastePct?' · waste '+r.wastePct+'%':'')]),['Used by',users.length+' spacer'+(users.length===1?'':'s')]);
  if(x.rows.some(r=>!fixed(r.part)&&r.amount==null))miss.push('norm missing');}
 else{f.push(['Code',x.code],['Supplier',x.supplier],['Price',money(x.salePrice)]);if('salePrice' in x&&x.salePrice==null&&t!=='stockItem'&&t!=='heatTreatment')miss.push('no price');
  if(t==='interlayerProduct'&&mdFilmDensity(x)==null||t==='gasProduct'&&x.densityKgM3==null)miss.push('no density');}
 return {facts:f,miss};
}
function mdPeekHTML(){
 const i=mdPeek.indexOf(':'),t=mdPeek.slice(0,i),id=mdPeek.slice(i+1),x=(DB[t]||[]).find(r=>r&&r.id===id);
 if(!x)return '<aside class="md-peek"><span class="mut">Click a row to preview.</span></aside>';
 const p=mdPeekFacts(t,x),label=(MD_CATALOG_TREE.flatMap(g=>g[1]).find(n=>n[0]===t)||[])[1]||t;
 const last=(DB.masterDataEvent||[]).filter(e=>e.tbl===t&&e.rowId===id).sort((a,b)=>String(b.at).localeCompare(String(a.at)))[0];
 const title=t==='glassSheet'?(x.productCode||'—')+' · '+(x.supplier||'—'):x.name||x.code||x.id;
 return `<aside class="md-peek" data-md-peek="${esc(mdPeek)}"><div class="md-peek-sec">${esc(label)}</div><h4>${raw(title)}</h4>
  <div class="md-peek-chips">${x.active===false?'<span class="pill warn">inactive</span>':''}${p.miss.map(m=>`<span class="pill warn">${esc(m)}</span>`).join('')}${!p.miss.length&&x.active!==false?'<span class="pill ok">complete</span>':''}</div>
  <dl class="md-kv">${p.facts.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${v==null||v===''?'<span class="mut">—</span>':raw(v)}</dd>`).join('')}</dl>
  <div class="md-peek-sec">Last change</div><div class="mut">${last?raw(last.what+(last.field?' · '+last.field:'')+' · '+(last.by||'—')+' · '+String(last.at).slice(0,10)):'No changes logged'}</div>
  <div class="row"><button class="pri" ${onAct('click',mdCatalogOpen,String(t??''),String(id??''))}>${t==='surroundRecipe'?'Open recipe':'Open card'}</button><button ${onAct('click',mdPeekClose)}>Close</button></div></aside>`;
}
/* Открыта карточка строки каталога (форма своего списка). */
function mdRowFormOpen(){return mdEdit!==null||mdSheetEdit!==null||mdSpacerEdit!==null||mdCatEdit!==null||mdHwKindEdit!==null||mdHwModelEdit!==null;}
/* Каталог Data — вид Sales (картинка «будет» владельца, 03.11.2026): дерево —
   своя карточка слева; справа шапка (действия отмеченной строки, поиск, + New),
   таблетки разделов, плашки и фильтры раздела, таблица. Строка отмечается
   щелчком (mdPeek); её кнопки — в шапке (mdSyncBar). */
function viewMdCatalog(pills){
 const node=mdCatalogNode(),open=mdRowFormOpen();
 const tree=MD_CATALOG_TREE.map(([g,nodes])=>`<div class="md-tree-group">${esc(g)}</div>`+nodes.map(([k,label])=>`<button type="button" class="${k===node?'on':''}" data-md-node="${k}" ${onAct('click',mdCatalogGo,String(k))}>${esc(label)} <span class="mut">${mdCatalogCount(k)}</span></button>`).join('')).join('');
 const label=(MD_CATALOG_TREE.flatMap(g=>g[1]).find(n=>n[0]===node)||[])[1]||'';
 const health=mdCatalogQuery.trim()&&mdCatalogAll?'':mdCatalogHealth(node).map(([k,n])=>`<span class="pill ${n?'warn':'ok'}">${esc(k)} ${n}</span>`).join(' ');
 const q=mdCatalogQuery.trim(),own=q&&!mdCatalogAll&&MD_CATALOGUES.some(c=>c.k===node);
 const hits=q&&!own?mdCatalogSearch(mdCatalogQuery,mdCatalogAll?'':node):[];
 const newBtn=`<button class="pri" data-md-search-new ${onAct('click',mdCatalogNew,String(node??''))}>+ New${mdCatalogAll?' · '+esc(label):''}</button>`;
 let body;
 if(q&&!own)body=`<div class="md-toolbar"><span class="mut" data-md-search-count>${hits.length} found${mdCatalogAll?' in all catalog':' in '+esc(label)}</span><span class="sp"></span>${newBtn}</div><div class="customer-table-wrap"><table data-md-search><thead><tr><th>Type</th><th>Name</th><th>Code</th><th></th></tr></thead><tbody>${hits.slice(0,mdCatalogLimit||MD_PAGE).map(h=>`<tr><td>${esc(h.label)}</td><td><b>${raw(h.x.name||h.x.id)}</b></td><td class="mono">${raw(h.x.code||h.x.productCode||'')}</td><td><button class="sm" ${onAct('click',mdCatalogOpen,String(h.t??''),String(h.x.id??''))}>Open</button></td></tr>`).join('')||'<tr><td colspan="4" class="empty">Nothing found</td></tr>'}</tbody></table></div>${hits.length>(mdCatalogLimit||MD_PAGE)?`<div class="md-more"><button class="sm" data-md-more ${onAct('click',mdCatalogMore)}>Show ${Math.min(MD_PAGE,hits.length-(mdCatalogLimit||MD_PAGE))} more</button></div>`:''}`;
 else if(mdTab==='hardware')body=viewMdHardware();
 else if(mdTab==='works')body=mdCatKind==='edgeAllowance'?viewMdAllowance():viewMdCatalogues();
 else{const hit=mdMatResolve(mdMatCategory,mdMatView).hit;body=hit.view?({glass:viewMdGlass,supply:viewMdSupply,spacer:viewMdSpacer,recipe:viewMdRecipes})[hit.view]():viewMdCatalogues();}
 /* Боковая карточка отмеченной строки (владельцу нравится, 03.11.2026); Hide preview в шапке прячет. */
 const peek=mdPeek&&mdPreview&&!open&&(!q||own)?mdPeekHTML():'';
 setTimeout(mdSyncBar,0);
 const scope=`<div class="stk-seg" data-md-scope><button type="button" class="${mdCatalogAll?'':'on'}" data-md-scope-node ${onAct('click',mdCatalogScope,false)}>${esc(label)}</button><button type="button" class="${mdCatalogAll?'on':''}" data-md-scope-all ${onAct('click',mdCatalogScope,true)}>All catalog</button></div><input id="mdCatalogSearch" class="md-bar-search" value="${esc(mdCatalogQuery)}" placeholder="${mdCatalogAll?'Search all catalog':'Search '+esc(label)}: name, code, supplier…" ${onAct('input',mdCatalogSearchChange,EL)}>`;
 const stocked=DB.glassProduct.filter(p=>p.stocked).length,orphans=glassOrphanSheets().length;
 return `<div class="md-shell${peek?' md-shell-peek':''}" data-md-catalog>
  <nav class="card md-tree" aria-label="Catalog">${tree}<div class="md-tree-foot mut small">${stocked} kept in stock · ${orphans} supply rows without a product</div></nav>
  <div class="card sales-list-card md-catalog-main">
   ${open?pills:`<div class="sales-toolbar md-bar"><span data-md-acts></span><span class="sales-toolbar-sp"></span>${scope}</div>${pills.replace(/<\/div>$/,`<span class="sales-toolbar-sp"></span><div class="md-catalog-health" data-md-health${node==='spacerVariant'?' data-spacer-health':''} title="${esc(q&&mdCatalogAll?'Search':label)}">${health}</div></div>`)}`}
   <div class="md-catalog-body" ${onAct('click',mdCatalogRowClick,EVENT)}>${open?mdCopyBanner():''}${body}</div>
  </div>${peek}</div>${mdPeek?`<style>[data-md-row="${esc(mdPeek).replace(/"/g,'')}"]>td{background:var(--accent-soft)}</style>`:''}`;
}
/* Кнопки отмеченной строки — в шапку: те же кнопки строки (Edit, Discontinue,
   ×…), нажатие идёт в них; в строке они скрыты. Ничего не отмечено — серые.
   Строка-карточка (рецепт IGU surround) — только её кнопки data-md-bar: × строк
   деталей внутри карточки давали шесть «Delete» без подписи (владелец, 18.11.2026). */
function mdSyncBar(){
 const bar=document.querySelector('[data-md-acts]');if(!bar)return;
 const tr=mdPeek&&document.querySelector('[data-md-row="'+mdPeek.replace(/"/g,'')+'"]'),btns=tr?[...tr.querySelectorAll(tr.tagName==='TR'?':scope>td:last-child>button':'[data-md-bar]')]:[];
 const i=mdPeek.indexOf(':'),t=mdPeek.slice(0,i),id=mdPeek.slice(i+1);
 bar.innerHTML='';
 const add=(label,fn,cls,dis)=>{const b=document.createElement('button');b.type='button';b.className='sl-quiet'+(cls?' '+cls:'');b.textContent=label;b.disabled=!!dis;if(fn)b.onclick=fn;bar.appendChild(b);};
 if(!tr){add('Open',null,'',true);add('Preview',null,'',true);add('Edit',null,'',true);add('Delete',null,'sl-delete-quiet',true);return;}
 const lab=document.createElement('b');lab.className='oq-sel';lab.textContent='1 selected';bar.appendChild(lab);
 add(t==='surroundRecipe'?'Open recipe':'Open',()=>mdCatalogOpen(t,id));
 add(mdPreview?'Hide preview':'Preview',()=>{mdPreview=!mdPreview;render();});
 if(MD_COPY[t])add('Duplicate',()=>mdCatalogDuplicate(t,id));
 btns.forEach(x=>add(x.textContent.trim()==='×'?'Delete':x.textContent.trim(),()=>x.click(),x.classList.contains('dl')?'sl-delete-quiet':'',x.disabled));
}
/* Duplicate (E3 плана 15.12, заметка 88664): новая карточка со всеми полями
   отмеченной строки — отличаются обычно вес и ширина. Код (ключ строки) пустой
   и обязателен; поля «проверьте» подсвечены; журнал пишет «Copy of …».
   Склад и движения идут по id — у копии своего склада нет. */
const MD_COPY={
 glassProduct:{form:()=>mdEdit,draft:()=>mdDraft,set:d=>{mdDraft=d;},clear:['id','code','shortName'],fill:['md_code'],check:['md_thick'],say:['Code','Thickness']},
 glassSheet:{form:()=>mdSheetEdit,draft:()=>mdSheetDraft,set:d=>{mdSheetDraft=d;},clear:['id','productCode'],fill:['md_sheetCode'],check:[],say:['Glass']},
 spacerVariant:{form:()=>mdSpacerEdit,draft:()=>mdSpacerDraft,set:d=>{mdSpacerDraft=d;},clear:['id','code','name','size'],fill:['md_spSize'],check:['md_spWeight','md_spMm'],say:['Nominal size','Actual thickness (General) and Weight (Measurements)']},
 hardwareModel:{form:()=>mdHwModelEdit,draft:()=>mdHwModelDraft,set:d=>{mdHwModelDraft=d;},clear:['id','supplierCode'],fill:['md_hwModelCode'],check:['md_hwModelName'],say:['Supplier code','Name']},
 cat:{form:()=>mdCatEdit,draft:()=>mdCatDraft,set:d=>{mdCatDraft=d;},clear:['id','code'],fill:['md_catCode'],check:[],say:['Code']}
};
['gasProduct','sealantProduct','interlayerProduct','fritProduct','spandrelProduct','spandrelColour','muntinBar','stockItem','serviceRate','heatTreatment','iguPart'].forEach(t=>{MD_COPY[t]=MD_COPY.cat;});
let mdCopy=null;
function mdCatalogDuplicate(t,id){
 const how=MD_COPY[t];if(!how)return;
 mdCatalogGo(t);
 const src=(how===MD_COPY.cat?mdCatRows():DB[t]||[]).find(x=>x.id===id);if(!src)return;
 mdCatalogNew(t);
 const copy=JSON.parse(JSON.stringify(src));how.clear.forEach(k=>{copy[k]='';});delete copy.createdAt;
 how.set(copy);mdCopy={tbl:t,name:mdLogRowName(src,id,t),draft:copy};render();
}
/* Копия ещё открыта как новая карточка — плашка сверху и подсветка полей. */
function mdCopyOpen(){const how=mdCopy&&MD_COPY[mdCopy.tbl];return how&&how.form()==='new'&&how.draft()===mdCopy.draft?how:null;}
function mdCopyBanner(){
 const how=mdCopyOpen();if(!how)return '';
 const sel=(ids,css)=>ids.length?ids.map(x=>'#'+x).join(',')+'{'+css+'}':'';
 return `<div class="note md-copy-note" data-md-copy>Copy of ${esc(mdCopy.name)}. Fill in ${esc(how.say[0])}${how.say[1]?' and check '+esc(how.say[1]):''}, then save.</div>
  <style>${sel(how.fill,'outline:2px solid var(--warning);outline-offset:1px')}${sel(how.check,'background:var(--warning-soft)')}</style>`;
}
/* Журнал: созданная из копии строка — «Copy of …» (md-log). */
function mdCopyNote(tbl){if(!mdCopy||mdCopy.tbl!==tbl)return '';const n='Copy of '+mdCopy.name;mdCopy=null;return n;}
