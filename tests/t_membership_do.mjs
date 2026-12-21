import { makeSql } from './fake_stats_do.mjs';
import { MembershipLedger } from '../worker/membership.js';
const sql=makeSql(),state={storage:{sql,transactionSync(fn){sql.raw.exec('BEGIN');try{fn();sql.raw.exec('COMMIT')}catch(e){sql.raw.exec('ROLLBACK');throw e}}}};
const ledger=new MembershipLedger(state),fail=[];
async function call(path,method='GET',body){const r=await ledger.fetch(new Request('https://ledger'+path,{method,headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined}));return {status:r.status,data:await r.json()};}
for(const [months,amount] of [[1,10000],[3,28000],[6,55000]]){const id=crypto.randomUUID(),ref='SSO7K4M9'+(months===1?'2':months);const r=await call('/order','POST',{id,ref,uid:'reader-'+months,amount});if(r.data.amount!==amount||r.data.ref!==ref)fail.push('order '+months);if(months===3){const history=await call('/orders?uid=reader-3');if(history.data.orders?.[0]?.referenceCode!==ref||history.data.orders[0].durationDays!==90)fail.push('private payment history read')}}
const id=crypto.randomUUID(),ref='SSO7K4M9P',uid='member';await call('/order','POST',{id,ref,uid,amount:28000});
let r=await call('/settle','POST',{id:ref,txid:'underpaid',amount:10000});if(!r.data.error)fail.push('underpayment rejection');r=await call('/settle','POST',{id:ref,txid:'bank-tx-1',amount:28000});if(!r.data.ok)fail.push('settle');
const first=r.data.until;r=await call('/settle','POST',{id:ref,txid:'bank-tx-1'});if(!r.data.duplicate||r.data.until!==first)fail.push('idempotency');
const before=(await call('/vip?uid='+uid)).data.until;
const id2=crypto.randomUUID();await call('/order','POST',{id:id2,ref:'SSOABCDEF',uid,amount:10000});r=await call('/settle','POST',{id:id2,manual:true});if(!r.data.ok||r.data.until!==before+30*86400000)fail.push('cumulative extension');
const bad=await call('/settle','POST',{id:'missing-ref',txid:'x'});if(!bad.data.error)fail.push('reject unknown order');
console.log(JSON.stringify({errors:fail,checks:['three package amounts','short reference format','idempotent transaction settlement','manual cumulative grant','reject unknown order']}));sql.close();if(fail.length)process.exit(1);
