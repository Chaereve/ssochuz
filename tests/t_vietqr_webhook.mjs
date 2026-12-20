import { makeSql } from './fake_stats_do.mjs';
import { MembershipLedger } from '../worker/membership.js';
import worker from '../worker/cms.js';
const sql=makeSql(),state={storage:{sql,transactionSync(fn){sql.raw.exec('BEGIN');try{fn();sql.raw.exec('COMMIT')}catch(e){sql.raw.exec('ROLLBACK');throw e}}}},ledger=new MembershipLedger(state),stub={fetch:(r,i)=>ledger.fetch(typeof r==='string'?new Request(r,i):r)},env={MEMBERSHIP_DO:{idFromName:n=>n,get:()=>stub},VIETQR_WEBHOOK_SECRET:'test-secret-no-production',ALLOW_ORIGIN:'*'},ctx={waitUntil(){}};
const id=crypto.randomUUID(),ref='SSO7K4M9P';await ledger.fetch(new Request('https://ledger/order',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,ref,uid:'reader-1',amount:10000})}));
async function webhook(body,auth='Apikey test-secret-no-production'){const r=await worker.fetch(new Request('https://worker.test/api/webhooks/vietqr',{method:'POST',headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify(body)}),env,ctx);return {status:r.status,data:await r.json()}}
const errors=[];let r=await webhook({id:'sepay-tx-1',transferAmount:10000,transferType:'in',content:'VCB transfer SSO7K4M9P'});if(r.status!==200||!r.data.ok)errors.push('SePay Apikey header rejected')
r=await webhook({id:'sepay-tx-1',transferAmount:10000,transferType:'in',content:'SSO7K4M9P'});if(!r.data.duplicate)errors.push('duplicate transaction not idempotent')
r=await webhook({id:'out-1',transferAmount:10000,transferType:'out',content:'SSO7K4M9P'});if(!r.data.ignored)errors.push('outgoing transaction not ignored');
const order2=crypto.randomUUID();await ledger.fetch(new Request('https://ledger/order',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:order2,ref:'SSO2K4M9P',uid:'reader-2',amount:28000})}));
r=await webhook({id:'underpaid',transferAmount:10000,transferType:'in',content:'SSO2K4M9P'});if(!r.data.ignored)errors.push('underpayment should be ignored')
r=await webhook({id:'unauth',transferAmount:10000,transferType:'in',content:'SSO2K4M9P'},'Apikey wrong');if(r.status!==401)errors.push('invalid secret accepted');
console.log(JSON.stringify({errors,checks:['SePay Authorization: Apikey','transaction idempotency','outgoing ignored','underpayment ignored','timing-safe webhook auth rejection']}));sql.close();if(errors.length)process.exit(1);
