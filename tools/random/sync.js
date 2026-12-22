/* Три компьютера и настоящий SQL сервера (PGlite): каждый заводит своих клиентов и правит PO общего заказа, связь рвётся, сервер
   болеет, F5 посреди отправки. В конце всё — на сервере и на всех трёх. */
const { shopPcs }=require('../../test/shop-pcs');
const BAD=['cannot execute INSERT in a read-only transaction','Server error 503','canceling statement due to statement timeout'];
const make=()=>{oqReset();const c=oqCustomer(),id=oqOrder(c);salesDraftDrop();return {id};};
module.exports=async({page,seed,steps})=>{
 let S=seed;const N=steps||60,rnd=()=>(S=(S*16807)%2147483647)/2147483647,pick=a=>a[Math.floor(rnd()*a.length)],w=await shopPcs(page,3,make),made=[],st={},id=w.seed.id;let bad=0;
 try{
 for(let i=0;i<N;i++){const x=pick(w.pcs),k=rnd();let a='';
  if(k<.34){a='customer';const n=x.name+'-'+i;const c=await x.p.evaluate(n=>{const c=oqCustomer({legalName:n,code:'Z-'+n});return c.id||c;},n);made.push([c,n]);}
  else if(k<.5){a='PO';await x.p.evaluate(([id,v])=>{storageCommand(()=>{DB.salesOrder.find(o=>o.id===id).customerPo=v;return true;},{salesOrder:[id]});},[id,x.name+i]);}
  else if(k<.58){a='link';x.offline=!x.offline;}
  else if(k<.68){a='F5';await x.p.evaluate(()=>storageFlush());await w.f5(x);}
  else if(k<.78){a='server ill';const m=pick(BAD),only=rnd()<.4;x.err=fn=>fn==='erp_apply'&&(!only||rnd()<.7)||fn==='erp_get'&&rnd()<.2?m:'';
   const n=x.name+'-'+i;const c=await x.p.evaluate(n=>{const c=oqCustomer({legalName:n,code:'Z-'+n});return c.id||c;},n);made.push([c,n]);for(let q=0;q<4;q++)await w.tick(x);if(rnd()<.7)x.err=null;}
  else if(k<.82){a='sign in';await x.p.evaluate(()=>{cloudSync.loaded=false;});}
  else{a='tick';await w.tick(x);}
  st[a]=(st[a]||0)+1;}
 for(const x of w.pcs){x.offline=false;x.err=null;}
 for(let r=0;r<4;r++)for(const x of w.pcs){await x.p.evaluate(()=>cloudSync.out.forEach(c=>{if(c.hold)c.hold.at-=CLOUD_HOLD_MS;}));await w.tick(x);}
 for(const [c,n] of made)if(!await w.srv.row('customer',c)){bad++;console.log('### not on the server:',n);}
 const po=JSON.parse((await w.srv.row('salesOrder',id)).data).customerPo;
 for(const x of w.pcs){const r=await x.p.evaluate(([id,m])=>[m.filter(([c])=>!DB.customer.find(y=>y.id===c)).length,DB.salesOrder.find(o=>o.id===id).customerPo,cloudSyncText()],[id,made]);if(r[0]||r[1]!==po||r[2]!=='Synced'){bad++;console.log('### computer',x.name,r,'server PO',po);}}
 }finally{await w.close();}
 return {bad,text:made.length+' customers '+JSON.stringify(st)};
};
