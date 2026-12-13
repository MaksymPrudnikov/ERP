/* =====================================================================
   erp/inventory/stock-reasons  ·  stock-reasons-1.0
   Причины разницы при пересчёте склада — листов и расходников. Владелец,
   26.10.2026 (вопрос 3 аудита): «да, с причинами и с ноутом … чтобы потом
   в журнале видеть, что происходило». Список правят в Data → Production →
   Stock reasons, как причины NCR: причину не удаляют — выключают. Причина
   и заметка необязательны: пересчёт ими не блокируется.
   IN : —
   С 12.12.2026 (владелец: «сам поищи схожие ошибки», как профили Muntin в коде)
   здесь же причины Add (приход мимо приёмки) и Remove (Write off листов, Remove
   у stock items): раньше это были три списка в коде. У причины — где она
   показывается: uses ⊆ count · add · remove.
   OUT: DB.stockReason {id, name, active, uses}; stockReasonsActive(use),
        stockReasonAdd / stockReasonRename / stockReasonSetActive / stockReasonSetUse
   ===================================================================== */
DEFAULT.stockReason=[];
const STOCK_REASON_USES=['count','add','remove'];
/* Стартовый набор: имя и где оно показывается. Прежние списки кода: Add —
   Opening stock, Found, Returned, Other; Write off — Broken on rack, Defect,
   Other; Remove stock items — Damaged, Lost, Other. */
const STOCK_REASON_SEED=[['Miscount',['count']],['Broken on rack',['count','remove']],['Defect',['count','remove']],['Used without scan',['count']],
 ['Found',['count','add']],['Returned',['count','add']],['Opening stock',['add']],['Damaged',['remove']],['Lost',['remove']],['Other',['count','add','remove']]];
function stockReasonUses(v){return Array.isArray(v)?STOCK_REASON_USES.filter(u=>v.includes(u)):['count'];}
function normalizeStockReasons(){
 if(!Array.isArray(DB.stockReason)||!DB.stockReason.length){DB.stockReason=STOCK_REASON_SEED.map(([name,uses],i)=>({id:'SR-'+String(i+1).padStart(2,'0'),name,active:true,uses:uses.slice()}));return;}
 /* Список до 12.12.2026 — только причины пересчёта: им — где они были в коде, и
    недостающие причины Add и Remove доливаются один раз. */
 const old=!DB.stockReason.some(r=>r&&Array.isArray(r.uses));
 const ids=new Set();
 DB.stockReason=DB.stockReason.filter(r=>r&&typeof r==='object')
  .map(r=>{const name=stockReasonName(r.name),seed=old&&STOCK_REASON_SEED.find(s=>s[0].toLowerCase()===name.toLowerCase());
   return {id:typeof r.id==='string'&&r.id?r.id:salesUid('SR'),name,active:r.active!==false,uses:seed?seed[1].slice():stockReasonUses(r.uses)};})
  .filter(r=>{if(!r.name||ids.has(r.id))return false;ids.add(r.id);return true;});
 /* Недостающая — только туда, где она была в коде (приход, списание); в пересчёт — нет:
    там список уже вёл владелец. */
 if(old)STOCK_REASON_SEED.forEach(([name,uses])=>{const u=uses.filter(x=>x!=='count');if(!u.length||DB.stockReason.some(r=>r.name.toLowerCase()===name.toLowerCase()))return;DB.stockReason.push({id:salesUid('SR'),name,active:true,uses:u});});
}
function stockReasonName(v){return String(v==null?'':v).replace(/\s+/g,' ').trim().slice(0,80);}
/* Включённые причины для пересчёта (count), прихода (add) или списания (remove). */
function stockReasonsActive(use){const u=use||'count';return (DB.stockReason||[]).filter(r=>r.active&&stockReasonUses(r.uses).includes(u)).map(r=>r.name);}
function stockReasonProblem(name,id){
 const n=stockReasonName(name);if(!n)return 'Enter a reason.';
 return (DB.stockReason||[]).some(r=>r.id!==id&&r.name.toLowerCase()===n.toLowerCase())?'This reason is already there.':'';
}
function stockReasonSave(fn){const out=sectionPersist('stock',()=>{fn();return true;});return out.ok?'':out.error;}
function stockReasonAdd(name){const p=stockReasonProblem(name);if(p)return p;return stockReasonSave(()=>DB.stockReason.push({id:salesUid('SR'),name:stockReasonName(name),active:true,uses:STOCK_REASON_USES.slice()}));}
function stockReasonSetUse(id,use,on){
 const r=(DB.stockReason||[]).find(x=>x.id===id);if(!r)return 'Reason not found.';if(!STOCK_REASON_USES.includes(use))return 'Unknown list.';
 return stockReasonSave(()=>{const u=new Set(stockReasonUses(r.uses));if(on)u.add(use);else u.delete(use);r.uses=STOCK_REASON_USES.filter(x=>u.has(x));});
}
function stockReasonRename(id,name){
 const r=(DB.stockReason||[]).find(x=>x.id===id);if(!r)return 'Reason not found.';
 const p=stockReasonProblem(name,id);if(p)return p;return stockReasonSave(()=>{r.name=stockReasonName(name);});
}
function stockReasonSetActive(id,on){const r=(DB.stockReason||[]).find(x=>x.id===id);if(!r)return 'Reason not found.';return stockReasonSave(()=>{r.active=!!on;});}
/* Причина и заметка строки пересчёта — как их записывает событие. */
function stockReasonOf(x){x=x||{};return {reason:stockReasonName(x.reason),note:String(x.note==null?'':x.note).trim().slice(0,200)};}
