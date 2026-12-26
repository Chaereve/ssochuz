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
/* 26/12/2026 — /adjust: đặt ĐÚNG mốc hết hạn (lùi hợp lệ — sửa cấp nhầm), thu hồi = until<=now */
const exact=Date.now()+5*86400000;
r=await call('/adjust','POST',{uid,until:exact});if(!r.data.ok||r.data.until!==exact||!r.data.active)fail.push('adjust set exact until');
if((await call('/vip?uid='+uid)).data.until!==exact)fail.push('adjust persisted');
const lower=Date.now()+2*86400000;
r=await call('/adjust','POST',{uid,until:lower});if(!r.data.ok||r.data.until!==lower)fail.push('adjust can LOWER until (fix wrong grant)');
r=await call('/adjust','POST',{uid,until:Date.now()-1000});if(!r.data.ok||r.data.active)fail.push('adjust past = revoked');
if((await call('/vip?uid='+uid)).data.active)fail.push('revoked user must be inactive');
r=await call('/adjust','POST',{uid,until:Date.now()+8000*86400000});if(!r.data.error)fail.push('reject until beyond 20 years');
r=await call('/adjust','POST',{uid:'',until:exact});if(!r.data.error)fail.push('reject missing uid');
/* 26/12/2026 — bàn kiểm duyệt đơn: /recent trả đơn mới nhất TOÀN hệ thống (lọc được theo status,
   cờ manual = txid mang tiền tố manual:), /stats đếm VIP hiệu lực + đơn chờ + tiền THẬT (bỏ manual). */
r=await call('/recent');
if(!Array.isArray(r.data.orders)||r.data.orders.length<4)fail.push('recent returns all-system orders');
else{
  const refs=r.data.orders.map(o=>o.referenceCode);
  if(refs.indexOf('SSOABCDEF')<0||refs.indexOf('SSO7K4M9P')<0)fail.push('recent must span every uid');
  const byRef={};r.data.orders.forEach(o=>byRef[o.referenceCode]=o);
  if(byRef.SSOABCDEF.manual!==true)fail.push('manual settle must carry manual:true flag');
  if(byRef['SSO7K4M9P'].manual!==false)fail.push('bank settle must carry manual:false flag');
  if(!byRef.SSOABCDEF.uid||!Number(byRef['SSO7K4M9P'].settledAt))fail.push('recent rows need uid + settledAt');
  for(let i=1;i<r.data.orders.length;i++)if(r.data.orders[i-1].createdAt<r.data.orders[i].createdAt){fail.push('recent must be newest-first');break;}
}
r=await call('/recent?status=pending');
if(!Array.isArray(r.data.orders)||r.data.orders.some(o=>o.status!=='pending')||r.data.orders.length<3)fail.push('recent status filter');
r=await call('/recent?limit=2');if(r.data.orders?.length!==2)fail.push('recent limit clamp');
r=await call('/stats');
if(r.data.pending!==(await call('/recent?status=pending')).data.orders.length)fail.push('stats.pending must match pending orders');
if(r.data.paidAll!==2||r.data.paid30!==2)fail.push('stats paid counters');
/* tiền thật: chỉ đơn SSO7K4M9P (28000, bank) — SSOABCDEF là duyệt tay, không tính doanh thu */
if(r.data.revenueAll!==28000||r.data.revenue30!==28000)fail.push('stats revenue must skip manual settles');
if(typeof r.data.vipActive!=='number'||r.data.vipActive<0)fail.push('stats vipActive');
console.log(JSON.stringify({errors:fail,checks:['three package amounts','short reference format','idempotent transaction settlement','manual cumulative grant','reject unknown order','adjust exact/lower/revoke/bounds','recent all-system newest-first + manual flag + filters','stats pending/paid/revenue-skips-manual']}));sql.close();if(fail.length)process.exit(1);
