/* =====================================================================
   erp/sales/makeup-ui · sales-0.3b-makeup
   Компактный выбор Makeup IGU внутри заказа. Образец вида — IGU Builder;
   данные — свои ERP и ссылаются на ID Master Data.
   IN : каталог стекла (erp/masterdata/glass), DB.spandrelColour, открытый заказ
   OUT: salesMakeupBuilder, salesMakeupTabs, salesGlassLabel, salesGlassVariants,
        salesPaneProductSummary — разметка окна Makeup
   ===================================================================== */

/* Цвета фрита — из карточки вида (Data → Frit); цвет заказа, которого в списке
   больше нет, остаётся видимым, а не подменяется. */
function salesFritColorOptions(productId,cur){const list=fritColors(productId);return list.concat(cur&&!list.includes(cur)?[cur]:[]).map(x=>salesOption(x,x,cur,true)).join('');}
function salesOption(value,label,selected,rawText){return `<option ${rawText?'data-raw':''} value="${esc(value)}" ${selected===value?'selected':''}>${esc(label)}</option>`;}
/* Палитра принадлежит типу: силикон ICD показывает свои шестнадцать цветов,
   керамика — свои четыре. Без productId (так зовут из проверок) показываются
   все активные: список цветов сам по себе от типа не зависит. */
function salesSpandrelColourOptions(selected,productId){
 const rows=productId==null?(DB.spandrelColour||[]).filter(c=>c.active!==false):spandrelColoursFor(productId);
 const out=[];
 out.push(salesOption('','— not chosen —',selected,true));
 SPANDREL_COLOUR_FAMILIES.concat(salesUnique(rows.map(c=>c.family)).filter(f=>SPANDREL_COLOUR_FAMILIES.indexOf(f)<0))
  .forEach(function(family){
   const inFamily=rows.filter(c=>c.family===family);
   if(!inFamily.length)return;
   out.push(`<optgroup label="${esc(family)}">${inFamily.map(c=>salesOption(c.id,spandrelColourLabel(c),selected,true)).join('')}</optgroup>`);
  });
 const loose=rows.filter(c=>!c.family);
 if(loose.length)out.push(loose.map(c=>salesOption(c.id,spandrelColourLabel(c),selected,true)).join(''));
 if(selected&&!spandrelColourById(selected))out.push(salesOption(selected,selected+' · not in the palette',selected,true));
 return out.join('');
}
function salesUnique(arr){return [...new Set(arr.filter(x=>x!==''&&x!=null))];}
function salesManufacturers(){return salesUnique(activeGlassProducts().map(x=>x.manufacturer)).sort();}
function salesThicknessesFor(p){return salesUnique(activeGlassProducts().filter(x=>!p.manufacturer||x.manufacturer===p.manufacturer).map(x=>x.thicknessMm)).sort((a,b)=>a-b);}
function salesBaseGlassCandidates(p){return salesSortGlass(activeGlassProducts().filter(g=>(!p.manufacturer||g.manufacturer===p.manufacturer)&&(!p.thicknessMm||g.thicknessMm===+p.thicknessMm)&&g.coatingFamily==='uncoated'),false);}
/* Позиция без галочки склада помечается прямо в списке выбора, но из него не
   выпадает: заказать можно и то, чего у нас нет. Строка помечена data-raw и
   собирается заново на каждом переключении языка, поэтому пометка приезжает
   уже на нужном языке, а имя товара переводчик не трогает. */
/* Короткого кода в списке НЕТ намеренно: он уже стоит в шапке Lite и в коде
   makeup, а в строке выбора только мешает читать имя. */
/* Толщина выбрана отдельным полем, поэтому из подписи убирается её хвост:
   «Clear 6mm» рядом с Thickness 6 mm — это два ответа на один вопрос, и
   владелец справедливо на них указал. Толщина в СЕРЕДИНЕ названия остаётся
   («LoE 272 on 6 mm Clear»): там она описывает подложку покрытия. */
function salesGlassLabel(g){
 const name=String((g&&g.name)||'');
 /* В составном имени хвост — толщина второй плиты, а не повтор поля
    Thickness: `Laminated 3mm + .030" PVB + 3mm` должен остаться целиком. */
 if(name.indexOf(' + ')>=0)return name;
 const parts=name.split(' ');
 const tail=parts[parts.length-1]||'';
 /* Хвост вида «6mm» или «6.5mm» убирается, «6 mm» в середине названия — нет. */
 return /^[0-9]+(\.[0-9]+)?mm$/i.test(tail)?parts.slice(0,-1).join(' '):name;
}
function salesGlassProductOptions(rows,selected){return `<option value="">— select —</option>`+salesSortGlass(rows,false).map(g=>salesOption(g.id,salesGlassLabel(g)+(glassIsPreorder(g)?' · '+glassLabel('stock','preorder'):''),selected,true)).join('');}
/* --- Два шага выбора покрытого стекла --------------------------------
   Раньше шаг был один, и Vitro 6 мм Low-E выкатывал 92 строки списком.
   Теперь как у самого поставщика: сначала покрытие, потом на каком стекле. */
function salesGlassCoatings(p){
 const seen=Object.create(null),out=[];
 salesGlassCandidates(p).forEach(g=>{const c=glassCoatingName(g);if(c&&!seen[c]){seen[c]=true;out.push(c);}});
 return out;
}
function salesGlassCoatingHasStock(p,coating){return salesGlassCandidates(p).some(g=>glassCoatingName(g)===coating&&g.stocked===true);}
function salesGlassVariants(p,coating){return salesSortGlass(salesGlassCandidates(p).filter(g=>glassCoatingName(g)===coating),true);}
function salesCurrentCoating(p){return glassCoatingName(glassProductById(p.glassProductId));}
/* Подпись варианта — базовое стекло. Пара по закалке («Solarban 60 on Clear»
   заведена и закаливаемой, и незакаливаемой) иначе выглядела бы двумя
   одинаковыми строками, поэтому гейт печи стоит прямо в подписи. */
function salesGlassVariantLabel(g){
 const bits=[glassBaseName(g)];
 if(glassNeedsFurnace(g))bits.push(glassLabel('temperMode','temper_required'));
 else if(glassBannedFromFurnace(g))bits.push(glassLabel('temperMode','annealed_only'));
 if(glassIsPreorder(g))bits.push(glassLabel('stock','preorder'));
 return bits.join(' · ');
}
function salesGlassVariantOptions(rows,selected){
 return `<option value="">— select —</option>`+salesSortGlass(rows,true).map(g=>salesOption(g.id,salesGlassVariantLabel(g),selected,true)).join('');
}
/* Что именно выбрано: подложка, покрытие, закалка и наличие. До этого в
   конфигураторе было видно одно имя, и разница между двумя соседними строками
   каталога — например закаливаемой и незакаливаемой версией одного покрытия —
   на экране не существовала. */
function salesGlassMeta(g){
 if(!g)return '';
 const facts=[glassLabel('substrate',g.substrate),glassLabel('coatingFamily',g.coatingFamily)];
 if(g.deposition)facts.push(glassLabel('deposition',g.deposition));
 if(g.thicknessMm!=null)facts.push(g.thicknessMm+' mm');
 const pills=[];
 if(glassNeedsFurnace(g))pills.push(`<span class="pill bad">${esc(glassLabel('temperMode','temper_required'))}</span>`);
 else if(glassBannedFromFurnace(g))pills.push(`<span class="pill warn">${esc(glassLabel('temperMode','annealed_only'))}</span>`);
 /* Стекло без резки (COG) ни «на складе», ни «по предзаказу» — оно своё у клиента или покупное. */
 if(g.cut===false)pills.push('<span class="pill" title="Not cut · route by services">No cut</span>');
 else pills.push(g.stocked?`<span class="pill ok">${esc(glassLabel('stock','stocked'))}</span>`
  :`<span class="pill info">${esc(glassLabel('stock','preorder'))}</span>`);
 const lead=glassLeadTimeDays(g.code);
 if(!g.stocked&&lead!=null)pills.push(`<span class="pill" data-raw>${esc(lead)} d</span>`);
 if(g.exposureRule!=='any')pills.push(`<span class="pill info">${esc(glassLabel('exposureRule',g.exposureRule))}</span>`);
 return `<div class="mu-glass-meta"><span class="mut" data-raw>${esc(facts.join(' · '))}</span>${pills.join('')}</div>`;
}
/* Контейнер меты рендерится ВСЕГДА, даже пустой: иначе выбор стекла менял
   высоту ряда, и соседний Lite подпрыгивал. */
function salesGlassMetaFor(id){return salesGlassMeta(glassProductById(id))||'<div class="mu-glass-meta"></div>';}
function salesSimpleOptions(key,selected){return activeWith(key,selected).map(x=>salesOption(x.id,(x.code?x.code+' · ':'')+x.name,selected,true)).join('');}
function salesSecondarySealantOptions(selected){return activeWith('sealantProduct',selected).filter(x=>x.id!==SALES_PRIMARY_SEALANT_ID).map(x=>salesOption(x.id,(x.code?x.code+' · ':'')+x.name,selected,true)).join('');}
function salesSpacerSystemLabel(sp){
 const match=String(sp&&sp.id||'').match(/^SP-([A-Za-z0-9]+)-/),code=match&&match[1];
 return code?code+' — '+sp.system:sp.system;
}
/* A laminated pane has two plies but still occupies one Lite position. The
   outer ply faces the first numbered surface of that Lite; the inner ply
   faces its second surface. */
function salesLaminatedFritOutsideSurface(index,side){const nums=salesPaneSurfaces(index);return side==='inner'?nums[1]:nums[0];}
/* Цена в свёрнутой строке: владелец сравнивает лайты, не раскрывая каждый.
   Прочерк значит «в прайсе цены нет», и это видно так же ясно, как число. */
function salesPriceBadge(v,edited){
 if(v==null)return '<span class="mu-price-badge none">—</span>';
 return '<span class="mu-price-badge'+(edited?' edited':'')+'">'+esc((+v).toFixed(2))+'</span>';
}
function salesPanePriceBadge(p){
 const cat=salesPaneCatalogPrice(p),v=p.priceOverride!=null?p.priceOverride:cat;
 return salesPriceBadge(v,p.priceOverride!=null);
}
function salesCavityPriceBadge(c){
 const cat=salesCavityCatalogPrice(c),v=c.priceOverride!=null?c.priceOverride:cat;
 return salesPriceBadge(v,c.priceOverride!=null)+(salesCavityOtherUnits(c)?'<span class="mut" title="Parts priced by another unit">+</span>':'');
}
function salesPaneProductSummary(p,index){
 if(p.category==='laminated'){
  const lam=p.laminated||{};
  const part=(g,ply,side)=>{const ht=mdById('heatTreatment',ply&&ply.heatTreatmentId),bits=[g&&(glassShortName(g)||g.name)];if(ht&&ht.code!=='AN')bits.push(ht.code+(ply.heatSoak&&ht.code==='FT'?' + HST':''));if(ply&&ply.frit&&ply.frit.enabled)bits.push('FRIT '+(ply.frit.position==='in_film'?'into film':'#'+salesLaminatedFritOutsideSurface(index,side)));const cs=salesCoatingSurfaceOf(p,index,side);if(cs)bits.push((ply.visionType==='lowe'||ply.visionType==='reflective'?salesVisionTypeLabel(ply.visionType):'side')+' '+(cs==='film'?'into film':'#'+cs));return bits.filter(Boolean).join(' · ');};
  const film=x=>{const il=mdById('interlayerProduct',x.productId),th=Number.isFinite(+x.thicknessMm)&&+x.thicknessMm>0?' '+(+x.thicknessMm)+' mm':'';return il?(il.code||il.name)+th:'';};
  const gaps=salesLamGaps(p),parts=[];
  salesLamSides(p).forEach((k,i)=>{const ply=lam[k]||{};parts.push(part(glassProductById(ply.glassProductId),ply,k));(gaps[i]||[]).forEach(x=>parts.push(film(x)));});
  return parts.filter(Boolean).join(' + ')||'Laminated';
 }
 const g=glassProductById(p.glassProductId),ht=mdById('heatTreatment',p.heatTreatmentId),bits=[g?(glassShortName(g)||g.name):'Glass'];
 if(p.category==='spandrel'){const col=spandrelColourText(p.spandrel.color,p.spandrel.colorNote);bits.push('Spandrel'+(col?' '+col:''));if(p.spandrel.surface)bits.push('#'+p.spandrel.surface);}
 else if(p.visionType==='frit'){bits.push('Frit'+(p.frit.color?' '+p.frit.color:''));if(p.frit.surface)bits.push('#'+p.frit.surface);}
 else if(p.visionType==='lowe'||p.visionType==='reflective'){bits.push(salesVisionTypeLabel(p.visionType));if(p.coatingSurface)bits.push('#'+p.coatingSurface);}
 else if(salesPaneHasSide(p)&&p.coatingSurface)bits.push('#'+p.coatingSurface);
 if(ht&&ht.code!=='AN')bits.push(ht.code+(p.heatSoak&&ht.code==='FT'?' + HST':''));return bits.join(' · ');
}

function salesAccordionToggle(el,key){
 if(!el)return;
 if(!el.open){if(soOpenSectionKey===key)soOpenSectionKey=null;return;}
 soOpenSectionKey=key;
 /* В режиме «раскрыть все» соседи остаются открытыми: он для того и включён. */
 if(soExpandAll)return;
 const stack=el.closest('.mu-stack');if(!stack)return;
 stack.querySelectorAll('details.mu-section[open]').forEach(x=>{if(x!==el)x.open=false;});
}
function salesCavitySummary(c){
 const sp=mdById('spacerVariant',c.spacerVariantId),gas=mdById('gasProduct',c.gasProductId),sec=mdById('sealantProduct',c.secondarySealantId);
 const bits=[sp?sp.name:'Spacer',gas?gas.name:'Gas'];if(sec)bits.push(sec.code||sec.name);return bits.join(' · ');
}
function salesMakeupTabs(){
 const selected=salesCurrentMakeup();return `<div class="mu-strip"><div class="mu-strip-scroll">${soDraft.makeups.map(m=>`<button type="button" class="mu-tab ${selected&&selected.id===m.id?'on':''}" ${onAct('click',salesSelectMakeup,String(m.id??''))}><b>${esc(m.code)}</b><span>${esc(salesMakeupSummary(m))}</span></button>`).join('')}</div><button type="button" class="mu-add" ${onAct('click',salesAddMakeup)}>+ Makeup</button></div>`;
}
function salesUnitTypeControl(m){return `<div class="mu-unit-row"><span>UNIT TYPE</span><div class="mu-segment">${[['single','Single Lite'],['double','Double'],['triple','Triple']].map(x=>`<button type="button" class="${m.unitType===x[0]?'on':''}" ${onAct('click',salesSetUnitType,String(x[0]))}>${x[1]}</button>`).join('')}</div><div class="mu-totals">${(function(){const u=salesMakeupUnitPrice(m);return `<div class="mu-total mu-total-price"><span>Makeup</span><b>${u.known?u.total.toFixed(2):u.total.toFixed(2)+` +?`}</b></div>`;})()}<div class="mu-total"><span>Overall</span><b>${salesMakeupThicknessMm(m)==null?'—':salesMakeupThicknessMm(m).toFixed(1)+' mm'}</b></div></div></div>`;}
function salesLiteCategoryTabs(p,index){return `<div class="mu-lite-tabs">${[['vision','Vision'],['spandrel','Spandrel'],['laminated','Laminated']].map(x=>`<button type="button" class="${p.category===x[0]?'on':''}" ${onAct('click',salesSetPaneCategory,index,String(x[0]))}>${x[1]}</button>`).join('')}</div>`;}
function salesManufacturerField(p,index){return `<div><label>Manufacturer</label><select ${onAct('change',salesPaneSetManufacturer,index,EL_VALUE)}>${salesManufacturers().map(x=>salesOption(x,x,p.manufacturer,true)).join('')}</select></div>`;}
function salesThicknessField(p,index){return `<div><label>Thickness</label><select ${onAct('change',salesPaneSetThickness,index,EL_VALUE)}>${salesThicknessesFor(p).map(x=>salesOption(String(x),x+' mm',String(p.thicknessMm),true)).join('')}</select></div>`;}
function salesHeatOptions(p){
 const value=p.heatTreatmentId==='HT-FT'&&p.heatSoak?'HT-FT-HST':p.heatTreatmentId;
 return salesSimpleOptions('heatTreatment',value)+salesOption('HT-FT-HST','FT + HST · Tempered + Heat Soak',value,true);
}
function salesHeatField(p,index){return `<div><label>Heat Treatment</label><select ${onAct('change',salesPaneSetHeat,index,EL_VALUE)}>${salesHeatOptions(p)}</select></div>`;}

/* Surface buttons need literal calls; keeping this helper separate avoids
   generating unsafe/eval-style handlers. */
function salesFritSurfaceSelector(p,index){const nums=salesPaneSurfaces(index);return `<div class="mu-surface"><label>Frit Surface</label><div class="mu-surface-buttons">${nums.map(n=>`<button type="button" class="${+p.frit.surface===n?'on':''}" ${onAct('click',salesPaneSetFrit,index,'surface',n)}>#${n}</button>`).join('')}</div></div>`;}
/* Спецификация силкскрина: узор, цвет, диаметр точки, опорный угол и отступы
   от него, строка маркировки для цеха. Поля перенесены с рабочего листа
   спецификации (хендофф, раздел 9л), а не придуманы. Coverage % убрано — в
   реальной спецификации такого поля нет. */
function salesFritFields(p,index){
 return `<div class="mu-subgrid"><div><label>Frit Product</label><select ${onAct('change',salesPaneSetFrit,index,'productId',EL_VALUE)}>${salesSimpleOptions('fritProduct',p.frit.productId)}</select></div><div><label>Colour</label><select ${onAct('change',salesPaneSetFrit,index,'color',EL_VALUE)}>${salesFritColorOptions(p.frit.productId,p.frit.color)}</select></div><div><label>Pattern</label><select ${onAct('change',salesPaneSetFrit,index,'pattern',EL_VALUE)}>${FRIT_PATTERNS.map(x=>salesOption(x,x,p.frit.pattern,true)).join('')}</select></div><div><label>Dot diameter, mm</label><input value="${esc(p.frit.dotMm)}" ${onAct('change',salesFritDotChange,index,EL)}></div><div><label>Margin measured from</label><select ${onAct('change',salesPaneSetFrit,index,'marginFrom',EL_VALUE)}>${FRIT_MARGIN_CORNERS.map(x=>salesOption(x,x,p.frit.marginFrom,true)).join('')}</select></div><div><label>Margin — width</label><input value="${esc(salesMarginFrom16(p.frit.marginW16))}" placeholder="1" ${onAct('change',salesFritMarginChange,index,'marginW16',EL)}></div><div><label>Margin — height</label><input value="${esc(salesMarginFrom16(p.frit.marginH16))}" placeholder="1" ${onAct('change',salesFritMarginChange,index,'marginH16',EL)}></div><div><label>Production marking</label><input value="${esc(p.frit.marking)}" ${onAct('input',salesPaneFritMarking,index,EL_VALUE)}></div>${salesFritSurfaceSelector(p,index)}</div>`;
}
/* Кнопка вне `allowed_surfaces` каталога помечается, но остаётся нажимаемой:
   каталог отвечает, где покрытие живёт штатно, а не запрещает работу. */
function salesCoatingSurfaceSelector(p,index){
 const nums=salesPaneSurfaces(index),ok=salesAllowedCoatingSurfaces(p,index);
 /* Подпись одна на оба типа покрытия: разная длина подписи двигала колонку,
    и в Triple соседние лайты стояли с разной шириной поля. */
 const label='On Surface';
 const hint=ok.length&&ok.length<nums.length?`<div class="mu-surface-hint">default #${ok[0]}</div>`:'';
 return `<div class="mu-surface"><label>${label}</label><div class="mu-surface-buttons">${nums.map(n=>`<button type="button" class="${+p.coatingSurface===n?'on':''} ${ok.indexOf(n)<0?'off-catalog':''}" ${onAct('click',salesPaneSetCoatingSurface,index,n)}>#${n}</button>`).join('')}</div>${hint}</div>`;
}
/* Цепочка выбора повторяет ту, которой пользуется сам поставщик:
   производитель → толщина → тип → ПОКРЫТИЕ → на каком стекле оно лежит.
   Пока шага «покрытие» не было, Vitro 6 мм Low-E выкатывал 92 строки одним
   списком, и Solarban 60 на двенадцати подложках приходилось искать глазами.
   У непокрытого стекла и фрита промежуточного шага нет — там выбирают само
   стекло, и второй список был бы пустой формальностью. */
/* Порядок полей задан владельцем: производитель, толщина, стекло, тип,
   термообработка, цена — всё одной строкой. Спецификация выбранного типа
   (покрытие, поверхность, фрит) уезжает во второй ряд и у Uncoated не
   появляется вовсе: там уточнять нечего, и пустой ряд только съедал высоту. */
/* Цена стоит в той же строке, что и остальные поля: она такое же свойство
   позиции, как толщина, и отдельного блока под неё не нужно. Каталожная
   ставка показывается подсказкой ↺ и появляется только когда цену правили. */
function salesPaneFritMarking(i,v){salesCurrentMakeup().panes[i].frit.marking=v;}
/* set — действие записи цены: salesPaneSetPrice, salesCavitySetPrice, salesLamPly…SetPrice. */
function salesPriceCell(set,index,cat,over,from){
 const has=over!=null,shown=has?over:cat;
 const val=shown==null?'':(+shown).toFixed(2);
 const ph=cat==null?'—':(+cat).toFixed(2);
 return `<div class="mu-price-cell${has?' edited':''}">`
  +`<input type="number" step="0.01" min="0" value="${esc(val)}" placeholder="${esc(ph)}" ${onAct('change',set,index,EL_VALUE)} aria-label="Price per sq ft">`
  +(has?`<button type="button" class="mu-price-reset" title="Reset to catalog ${esc(ph)}" ${onAct('click',set,index,'')}>↺</button>`:'')
  +(!has&&from?`<span class="mu-price-from" data-price-from title="From price list">${esc(priceListName(from))}</span>`:'')
  +`</div>`;
}
/* Каталожной цены продажи у стекла пока нет — она появится вместе с прайсом.
   До тех пор поле пустое: показывать выдуманное число хуже, чем прочерк. */
function salesLitePriceField(p,index){
 return `<div><label>Price · sq ft</label>${salesPriceCell(salesPaneSetPrice,index,salesPaneCatalogPrice(p),p.priceOverride,p.category==='laminated'?'':salesGlassPriceFrom(p))}</div>`;
}
function salesCavityPriceField(c,index){
 return `<div><label>Price · sq ft</label>${salesPriceCell(salesCavitySetPrice,index,salesCavityCatalogPrice(c),c.priceOverride)}</div>`;
}
/* Каталог говорит «только закалённым», а в позиции стоит Annealed — цены на
   такую пару в прайсе нет. Прочерк в цене это уже показывает, но глазу нужно
   место ошибки, а не только её следствие: поле закалки подсвечивается.
   Запрета нет — бывает, что так и надо, и человек продолжает осознанно. */
function salesHeatFieldChecked(p,index){
 const html=salesHeatField(p,index);
 if(!salesPaneTemperConflict(p))return html;
 const g=glassProductById(p.glassProductId);
 const note=glassNeedsFurnace(g)?`catalog: temper required`:`catalog: no tempering`;
 return html.replace(`<div>`,`<div class="mu-conflict">`)
  .replace(`</select>`,`</select><span class="mu-conflict-note">`+note+`</span>`);
}
/* Раздел Type лайта: Tinted и Patterned — по Substrate стекла без покрытия. Раздел показан,
   когда у производителя и толщины есть такое стекло (или оно уже выбрано). */
function salesPaneTypeKey(p){return p.visionType==='uncoated'?salesGlassGroup(glassProductById(p.glassProductId)):p.visionType;}
function salesPaneTypeOptions(p){
 const has=grp=>activeGlassProducts().some(g=>g.coatingFamily==='uncoated'&&g.substrate===grp&&(!p.manufacturer||g.manufacturer===p.manufacturer)&&(!p.thicknessMm||g.thicknessMm===+p.thicknessMm));
 const key=salesPaneTypeKey(p);
 return [['uncoated','Uncoated'],['tinted','Tinted'],['patterned','Patterned'],['lowe','Low-E'],['reflective','Reflective'],['frit','Frit']].filter(x=>!SALES_UNCOATED_GROUPS.includes(x[0])||x[0]===key||has(x[0]));
}
function salesVisionFieldsSafe(p,index){
 const isFrit=p.visionType==='frit',coated=p.visionType==='lowe'||p.visionType==='reflective',sided=!coated&&salesPaneHasSide(p);
 const coatings=coated?salesGlassCoatings(p):[];
 const coating=coated?(salesCurrentCoating(p)||coatings[0]||''):'';
 const rows=coated?salesGlassVariants(p,coating):salesGlassCandidates(p);
 const glassSelect=`<select ${onAct('change',salesPaneSetProduct,index,EL_VALUE)}>${
  coated?salesGlassVariantOptions(rows,p.glassProductId):salesGlassProductOptions(rows,p.glassProductId)}</select>`;
 const typeSelect=`<select ${onAct('change',salesPaneSetVisionType,index,EL_VALUE)}>${
  salesPaneTypeOptions(p).map(x=>salesOption(x[0],x[1],salesPaneTypeKey(p),true)).join('')}</select>`;
 return `<div class="mu-field-grid mu-field-grid-6">${salesManufacturerField(p,index)}${salesThicknessField(p,index)}<div><label>Type</label>${typeSelect}</div><div><label>${coated?'On Glass':(isFrit?'Base Glass':'Glass')}</label>${glassSelect}${salesGlassMetaFor(p.glassProductId)}</div>${salesHeatFieldChecked(p,index)}${salesLitePriceField(p,index)}</div>
  ${coated?`<div class="mu-coating-grid mu-second-row"><div><label>Selected Coating</label><select ${onAct('change',salesPaneSetCoating,index,EL_VALUE)}>${coatings.map(c=>salesOption(c,c+(salesGlassCoatingHasStock(p,c)?'':' · '+glassLabel('stock','preorder')),coating,true)).join('')}</select><div class="mu-glass-meta"><span class="mut" data-raw>${esc(coatings.length)} coatings · ${esc(rows.length)} variants</span></div></div>${salesCoatingSurfaceSelector(p,index)}</div>`:''}
  ${sided?`<div class="mu-coating-grid mu-second-row" data-coated-side><div></div>${salesCoatingSurfaceSelector(p,index)}</div>`:''}
  ${isFrit?salesFritFields(p,index):''}`;
}
/* Спандрел описывается тем же рядом, что и обычный лайт: производитель,
   толщина, тип, стекло, термообработка, цена (порядок — владелец, 29.10.2026:
   Type перед Glass во всех лайтах). Раньше здесь была своя сетка из
   четырёх полей без цены, и глазу приходилось искать её в другом месте — а
   сравнивают лайты между собой, значит и выглядеть они должны одинаково.
   Место TYPE занимает продукт спандрела: он и есть тип этой позиции. */
function salesSpandrelFields(p,index){
 const rows=salesBaseGlassCandidates(p);
 return `<div class="mu-field-grid mu-field-grid-6">${salesManufacturerField(p,index)}${salesThicknessField(p,index)}<div><label>Type</label><select ${onAct('change',salesPaneSetSpandrel,index,'productId',EL_VALUE)}>${salesSimpleOptions('spandrelProduct',p.spandrel.productId)}</select></div><div><label>Base Glass</label><select ${onAct('change',salesPaneSetProduct,index,EL_VALUE)}>${salesGlassProductOptions(rows,p.glassProductId)}</select>${salesGlassMetaFor(p.glassProductId)}</div>${salesHeatFieldChecked(p,index)}${salesLitePriceField(p,index)}</div>
  <div class="mu-coating-grid mu-second-row"><div><label>Colour</label><select ${onAct('change',salesPaneSetSpandrel,index,'color',EL_VALUE)}>${salesSpandrelColourOptions(p.spandrel.color,p.spandrel.productId)}</select></div>${salesSpandrelCustomColourField(p,index)}${(()=>{const nums=salesPaneSurfaces(index);return `<div class="mu-surface"><label>Spandrel Surface</label><div class="mu-surface-buttons">${nums.map(n=>`<button type="button" class="${+p.spandrel.surface===n?'on':''}" ${onAct('click',salesPaneSetSpandrel,index,'surface',n)}>#${n}</button>`).join('')}</div></div>`;})()}</div>`;
}
/* Custom Colour, Customer's Own Paint и керамический Custom — строки палитры
   БЕЗ кода производителя: выбрать их можно, а вписать фактическое название
   или код было негде, и в цех уезжало буквально слово «Custom Colour». Поле
   появляется только для таких строк — у обычного цвета код уже всё говорит. */
function salesSpandrelCustomColourField(p,index){
 const row=spandrelColourById(p.spandrel.color);
 if(!row||row.code)return '';
 return `<div><label>Custom colour name</label><input maxlength="60" value="${esc(p.spandrel.colorNote||'')}" placeholder="Name the colour or paint" ${onAct('input',salesPaneSetSpandrel,index,'colorNote',EL_VALUE)}><small>Goes on the route sheet — the shop needs this to know what to mix.</small></div>`;
}
/* Плита ламината описывается тем же рядом, что обычный лайт: производитель,
   толщина, тип, стекло, термообработка, цена. У ламината таких плит две, и цена
   у каждой своя — внутренний лист может быть дороже внешнего. Итог позиции
   складывается из обеих плит и плёнки. */
/* Цена плиты — своя функция на каждую плиту (onAct берёт функцию, не строку). */
const SALES_LAM_PRICE_FN={outer:salesLamPlyOuterSetPrice,m1:salesLamPlyM1SetPrice,m2:salesLamPlyM2SetPrice,inner:salesLamPlyInnerSetPrice};
function salesLaminatedPlyFields(p,index,side,label){
 const ply=p.laminated[side],middle=side!=='outer'&&side!=='inner',isFrit=!!(ply.frit&&ply.frit.enabled),coated=!isFrit&&(ply.visionType==='lowe'||ply.visionType==='reflective'),sided=!coated&&!middle&&salesPlyHasSide(ply),coatings=coated?salesGlassCoatings(ply):[];
 const coating=coated?(salesCurrentCoating(ply)||coatings[0]||''):'',rows=coated?salesGlassVariants(ply,coating):salesLaminatedPlyCandidates(ply);
 const glassSelect=coated?salesGlassVariantOptions(rows,ply.glassProductId):salesGlassProductOptions(rows,ply.glassProductId);
 const typeSelect=`<select ${onAct('change',salesPaneSetLamPlyType,index,String(side),EL_VALUE)}>${
  /* Среднее стекло закрыто плёнками с двух сторон: фрит и грань #N ему не к чему. */
  [['uncoated','Uncoated'],['lowe','Low-E'],['reflective','Reflective']].concat(middle?[]:[['frit','Frit']])
   .map(x=>salesOption(x[0],x[1],isFrit?'frit':ply.visionType,true)).join('')}</select>`;
 return `<div class="mu-lam-ply" data-lam-ply="${side}"><div class="mu-lam-ply-title"><b>${label} · ${index+1}${salesLamLetter(p,side)}</b><span>${esc(rows.length)} matches</span>${middle?`<button type="button" class="mu-lam-film-del" data-lam-ply-del title="Remove ply" ${onAct('click',salesPaneRemoveLamPly,index,String(side))}>×</button>`:''}</div>
  <div class="mu-field-grid mu-field-grid-6">
   <div><label>Manufacturer</label><select ${onAct('change',salesPaneSetLamPly,index,String(side),'manufacturer',EL_VALUE)}>${salesManufacturers().map(x=>salesOption(x,x,ply.manufacturer,true)).join('')}</select></div>
   <div><label>Thickness</label><select ${onAct('change',salesPaneSetLamPly,index,String(side),'thicknessMm',EL_VALUE)}>${salesThicknessesFor(ply).map(x=>salesOption(String(x),x+' mm',String(ply.thicknessMm),true)).join('')}</select></div>
   <div><label>Type</label>${typeSelect}</div>
   <div class="mu-lam-glass"><label>${coated?'On Glass':'Glass'}</label><select ${onAct('change',salesPaneSetLamPlyProduct,index,String(side),EL_VALUE)}>${glassSelect}</select>${salesGlassMetaFor(ply.glassProductId)}</div>
   <div><label>Heat Treatment</label><select ${onAct('change',salesPaneSetLamPlyHeat,index,String(side),EL_VALUE)}>${salesHeatOptions(ply)}</select></div>
   <div><label>Price · sq ft</label>${salesPriceCell(SALES_LAM_PRICE_FN[side],index,salesPlyCatalogPrice(ply),ply.priceOverride,salesGlassPriceFrom(ply))}</div>
  </div>
  ${coated?`<div class="mu-coating-grid mu-second-row"><div><label>Selected Coating</label><select ${onAct('change',salesPaneSetLamPlyCoating,index,String(side),EL_VALUE)}>${coatings.map(c=>salesOption(c,c+(salesGlassCoatingHasStock(ply,c)?'':' · '+glassLabel('stock','preorder')),coating,true)).join('')}</select></div>${middle?'':salesLamCoatingSurfaceSelector(ply,index,side)}</div>`:''}
  ${sided?`<div class="mu-coating-grid mu-second-row" data-coated-side><div></div>${salesLamCoatingSurfaceSelector(ply,index,side)}</div>`:''}
  ${salesLaminatedFritFields(p,index,side)}</div>`;
}
/* Поверхность покрытия на плите: открытая грань (#N пакета) или к плёнке.
   Как у обычного лайта, кнопка вне каталога помечается, но не запрещается. */
function salesLamCoatingSurfaceSelector(ply,index,side){
 const n=salesLaminatedFritOutsideSurface(index,side),g=glassProductById(ply.glassProductId),allowed=g&&g.allowedSurfaces.length?g.allowedSurfaces:null,film=ply.coatingPosition==='in_film';
 const offOut=!!allowed&&allowed.indexOf(n)<0,offFilm=!!allowed,off=film?offFilm:offOut;
 return `<div class="mu-surface"><label>On Surface</label><div class="mu-surface-buttons"><button type="button" data-lam-coating="outside" class="${film?'':'on'} ${offOut?'off-catalog':''}" ${onAct('click',salesPaneSetLamPlyCoatingPosition,index,String(side),'outside')}>#${n}</button><button type="button" data-lam-coating="in_film" class="${film?'on':''} ${offFilm?'off-catalog':''}" ${onAct('click',salesPaneSetLamPlyCoatingPosition,index,String(side),'in_film')}>Into film</button></div>${off?`<div class="mu-surface-hint">catalog #${allowed.join(' #')}</div>`:''}</div>`;
}
function salesLaminatedFritFields(p,index,side){
 const f=p.laminated[side].frit;if(!f||!f.enabled)return '';
 const outsideSurface=salesLaminatedFritOutsideSurface(index,side);
 return `<div class="mu-subgrid mu-lam-frit-grid"><div><label>Frit Position</label><select ${onAct('change',salesPaneSetLamFrit,index,String(side),'position',EL_VALUE)}>${[['outside','#'+outsideSurface+' · Outside film (default)'],['in_film','Into film']].map(x=>salesOption(x[0],x[1],f.position,true)).join('')}</select></div><div><label>Frit Product</label><select ${onAct('change',salesPaneSetLamFrit,index,String(side),'productId',EL_VALUE)}>${salesSimpleOptions('fritProduct',f.productId)}</select></div><div><label>Colour</label><select ${onAct('change',salesPaneSetLamFrit,index,String(side),'color',EL_VALUE)}>${salesFritColorOptions(f.productId,f.color)}</select></div><div><label>Pattern</label><select ${onAct('change',salesPaneSetLamFrit,index,String(side),'pattern',EL_VALUE)}>${FRIT_PATTERNS.map(x=>salesOption(x,x,f.pattern,true)).join('')}</select></div><div><label>Dot diameter, mm</label><input value="${esc(f.dotMm)}" ${onAct('change',salesLamFritDotChange,index,String(side),EL)}></div><div><label>Margin measured from</label><select ${onAct('change',salesPaneSetLamFrit,index,String(side),'marginFrom',EL_VALUE)}>${FRIT_MARGIN_CORNERS.map(x=>salesOption(x,x,f.marginFrom,true)).join('')}</select></div><div><label>Margin — width</label><input value="${esc(salesMarginFrom16(f.marginW16))}" placeholder="1" ${onAct('change',salesLamFritMarginChange,index,String(side),'marginW16',EL)}></div><div><label>Margin — height</label><input value="${esc(salesMarginFrom16(f.marginH16))}" placeholder="1" ${onAct('change',salesLamFritMarginChange,index,String(side),'marginH16',EL)}></div><div><label>Production marking</label><input value="${esc(f.marking)}" ${onAct('input',salesPaneSetLamFritText,index,String(side),'marking',EL_VALUE)}></div></div>`;
}
function salesInterlayerFamilyOptions(current){
 return INTERLAYER_FAMILIES.map(f=>salesOption(f.id,f.label,current,true)).join('');
}
function salesInterlayerTypeOptions(family,current){
 return activeSimple('interlayerProduct')
  .filter(x=>interlayerFamilyOf(x.id)===family)
  .map(x=>salesOption(x.id,x.name,current,true)).join('');
}
function salesInterlayerPriceCell(index,slot,layer){
 const cat=salesInterlayerSalePrice(layer.productId);
 const has=layer.priceOverride!=null;
 const shown=has?layer.priceOverride:cat;
 return `<div class="mu-price-cell${has?' edited':''}">`
  +`<input type="number" step="0.01" min="0" value="${shown==null?'':(+shown).toFixed(2)}" placeholder="${cat==null?'—':(+cat).toFixed(2)}" ${onAct('change',salesPaneSetLamInterlayerPrice,index,slot,EL_VALUE)} aria-label="Price per layer">`
  +(has?`<button type="button" class="mu-price-reset" title="Reset to catalog ${cat==null?'—':(+cat).toFixed(2)}" ${onAct('click',salesPaneSetLamInterlayerPrice,index,slot,'')}>↺</button>`:'')
  +`</div>`;
}
/* Промежуток gap: 0 — после outer, 1 — после m1, 2 — после m2. Номер плёнки
   первого промежутка — число, как было; остальных — «G.S». */
function salesLaminatedInterlayers(p,index,gap){
 gap=gap||0;const rows=salesLamFilmRows(p,gap)||[],canAdd=rows.length<SALES_MAX_INTERLAYERS,sides=salesLamSides(p),id=s=>gap?gap+'.'+s:s;
 const head=sides.length>2?`INTERLAYER ${gap+1} · ${index+1}${salesLamLetter(p,sides[gap])} / ${index+1}${salesLamLetter(p,sides[gap+1])}`:'INTERLAYER STACK';
 return `<div class="mu-lam-films"><div class="mu-lam-films-head"><div><b>${head}</b><span>Mix film types · thicknesses from the film card</span></div><button type="button" ${canAdd?'':'disabled'} ${onAct('click',salesPaneAddLamInterlayer,index,gap)}>+ Add Film</button></div>${rows.map((layer,slot)=>{
  const selected=String(salesInterlayerLayerCount(layer.layers)),prod=mdById('interlayerProduct',layer.productId);
  /* Толщины — из карточки плёнки; толщина заказа, которой там нет, остаётся в списке. */
  const plies=[...new Set((prod&&prod.thicknessesMm||[]).map(mm=>salesInterlayerLayersFromThickness(mm,layer.productId)).concat([+selected]))].sort((a,b)=>a-b);
  const layerOptions=plies.map(n=>{const mm=salesInterlayerThicknessForLayers(n,layer.productId);return salesOption(String(n),n+' '+(n===1?'layer':'layers')+' · '+mm.toFixed(2)+' mm',selected,true);}).join('');
  const family=interlayerFamilyOf(layer.productId);
  return `<div class="mu-lam-film"><span class="mu-lam-film-num">${slot+1}</span><div><label>Film</label><select ${onAct('change',salesPaneSetLamInterlayerFamily,index,id(slot),EL_VALUE)}>${salesInterlayerFamilyOptions(family)}</select></div><div><label>Type</label><select ${onAct('change',salesPaneSetLamInterlayer,index,id(slot),EL_VALUE)}>${salesInterlayerTypeOptions(family,layer.productId)}</select></div><div><label>Layers / actual thickness</label><select ${onAct('change',salesPaneSetLamInterlayerLayers,index,id(slot),EL_VALUE)}>${layerOptions}</select></div><div><label>Price / layer</label>${salesInterlayerPriceCell(index,id(slot),layer)}</div><button type="button" class="mu-lam-film-del" ${rows.length>1?'':'disabled'} ${onAct('click',salesPaneRemoveLamInterlayer,index,id(slot))} title="Remove film">×</button></div>`;
 }).join('')}</div>`;
}
/* У ламината кромка ОДНА на всю склейку — плёнка её не делит, поэтому выбор
   стоит один на лайт, а не по плёнкам. */
/* Склейка 2–4 стёкол (вариант A владельца, 26.11.2026): стекло, плёнки за ним,
   следующее стекло…; «+ Add ply» добавляет среднее перед inner, × убирает его. */
function salesLaminatedFields(p,index){
 const sides=salesLamSides(p);
 return `<div class="mu-lam-stack">${sides.map((k,i)=>salesLaminatedPlyFields(p,index,k,salesLamPlyLabel(p,k))+(i<sides.length-1?salesLaminatedInterlayers(p,index,i):'')).join('')}`
  +`<div class="mu-lam-add"><button type="button" class="sm" data-lam-ply-add ${sides.length>=SALES_LAM_MAX_PLIES?'disabled':''} ${onAct('click',salesPaneAddLamPly,index)}>+ Add ply</button><span class="hint">2–4 plies</span></div></div>`;
}
function salesLiteSection(p,index,total){const side=index===0?'OUTSIDE':index===total-1?'INSIDE':'MIDDLE',surfaces=salesPaneSurfaces(index),key='lite-'+index,isOpen=soExpandAll||soOpenSectionKey===key;return `<details class="mu-section mu-lite" data-mu-section="${key}" ${isOpen?'open':''} ${onAct('toggle',salesAccordionToggle,EL,String(key))}><summary><span class="mu-chevron">›</span><b>LITE ${index+1} · ${side}</b><span class="mu-surface-tags">#${surfaces[0]} &nbsp; #${surfaces[1]}</span><span class="mu-summary">${esc(salesPaneProductSummary(p,index))}</span>${salesPanePriceBadge(p)}</summary><div class="mu-section-body"><div class="mu-lite-top">${salesLiteCategoryTabs(p,index)}</div>${p.category==='vision'?salesVisionFieldsSafe(p,index):p.category==='spandrel'?salesSpandrelFields(p,index):salesLaminatedFields(p,index)}</div></details>`;}
function salesCavitySection(c,index){
 const key='cavity-'+index,isOpen=soExpandAll||soOpenSectionKey===key,sp=salesCavitySpacer(c),size=sp?sp.size:'',widths=salesSpacerWidths(sp&&sp.system);
 const spacers=[...new Set(salesActiveSpacerVariants().map(x=>x.system))].map(x=>salesSpacerForSystem(x,size));
 /* Выключенная или удалённая рамка старого заказа — в списке собой. */
 if(sp&&!spacers.some(x=>x.system===sp.system))spacers.push(sp);if(size&&!widths.includes(size))widths.push(size);
 return `<details class="mu-section mu-cavity" data-mu-section="${key}" ${isOpen?'open':''} ${onAct('toggle',salesAccordionToggle,EL,String(key))}><summary><span class="mu-chevron">›</span><b>CAVITY ${index+1}</b><span class="mu-summary">${esc(salesCavitySummary(c))}</span>${salesCavityPriceBadge(c)}</summary><div class="mu-section-body"><div class="mu-cavity-grid"><div><label>Spacer</label><select ${onAct('change',salesCavitySet,index,'spacerVariantId',EL_VALUE)}>${spacers.map(x=>salesOption(x.id,salesSpacerSystemLabel(x),sp&&x.system===sp.system?x.id:'',true)).join('')}</select></div><div><label>Width</label><select ${onAct('change',salesCavitySetWidth,index,EL_VALUE)}>${widths.map(x=>salesOption(x,x+'″',size,true)).join('')}</select></div><div><label>Gas</label><select ${onAct('change',salesCavitySet,index,'gasProductId',EL_VALUE)}>${salesSimpleOptions('gasProduct',c.gasProductId)}</select></div><div><label>Sealant</label><select ${onAct('change',salesCavitySet,index,'secondarySealantId',EL_VALUE)}>${salesSecondarySealantOptions(c.secondarySealantId)}</select></div>${salesCavityPriceField(c,index)}</div></div></details>`;
}
function salesMakeupBuilder(){const m=salesCurrentMakeup();if(!m)return '<div class="empty">No Makeup</div>';let sections='';m.panes.forEach((p,i)=>{sections+=salesLiteSection(p,i,m.panes.length);if(i<m.cavities.length)sections+=salesCavitySection(m.cavities[i],i);});const used=soDraft.lines.filter(l=>l.makeupId===m.id).length;return `<div class="mu-builder"><div class="mu-builder-head"><div><b>MAKEUP ${esc(m.code)}</b><span>${esc(salesMakeupSummary(m))}</span></div><div class="mu-builder-actions"><span class="pill">${used} lines</span><button class="sm" ${onAct('click',salesToggleExpandAll)} title="${esc('Keep every section expanded')}">${soExpandAll?`Collapse all`:`Expand all`}</button><button class="sm" ${onAct('click',salesDuplicateMakeup,String(m.id??''))}>Duplicate</button><button class="sm dl" ${onAct('click',salesDeleteMakeup,String(m.id??''))}>Delete</button></div></div>${salesMakeupLocked(soDraft,m.id)?'<div class="mu-lock-note">🔒 Used by batched lines · Duplicate to change</div><div class="mu-locked" inert>':'<div>'}${salesUnitTypeControl(m)}<div class="mu-stack">${sections}</div></div></div>`;}
