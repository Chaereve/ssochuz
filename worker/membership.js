/* Strongly-consistent membership/order ledger. All order settlement and VIP extension
   happen in one DO SQLite transaction; KV is intentionally not used for money state. */
export class MembershipLedger {
  constructor(state) {
    this.state = state; this.sql = state.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS vip(uid TEXT PRIMARY KEY, until_ms INTEGER NOT NULL DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, ref TEXT UNIQUE, uid TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL, created_ms INTEGER NOT NULL, duration_days INTEGER NOT NULL DEFAULT 30, txid TEXT UNIQUE, settled_ms INTEGER)`);
  }
  json(v, status=200) { return Response.json(v,{status,headers:{'cache-control':'private, no-store'}}); }
  async fetch(req) {
    const u=new URL(req.url), now=Date.now();
    if(req.method==='GET' && u.pathname==='/vip') {
      const uid=u.searchParams.get('uid')||''; const r=this.sql.exec('SELECT until_ms FROM vip WHERE uid=?',uid).toArray()[0];
      return this.json({until:r?.until_ms||0, active:(r?.until_ms||0)>now});
    }
    if(req.method==='GET' && u.pathname==='/orders') {
      const uid=u.searchParams.get('uid')||'';
      if(!uid) return this.json({error:'uid required'},400);
      const rows=this.sql.exec('SELECT id,ref,amount,status,created_ms,duration_days FROM orders WHERE uid=? ORDER BY created_ms DESC LIMIT 50',uid).toArray();
      return this.json({orders:rows.map(r=>({orderId:r.id,referenceCode:r.ref,amount:r.amount,status:r.status,createdAt:r.created_ms,durationDays:r.duration_days}))});
    }
    if(req.method==='GET' && u.pathname==='/order') {
      const id=u.searchParams.get('id')||''; const r=this.sql.exec('SELECT id,ref,uid,amount,status,created_ms FROM orders WHERE id=?',id).toArray()[0];
      return r?this.json({orderId:r.id,referenceCode:r.ref,uid:r.uid,status:r.status,amount:r.amount,createdAt:r.created_ms}):this.json({error:'order not found'},404);
    }
    if(req.method==='POST' && u.pathname==='/order') {
      const b=await req.json(), id=String(b.id||''), ref=String(b.ref||''), uid=String(b.uid||'');
      const days=Math.max(1,Math.min(3650,Math.floor(Number(b.durationDays)||({10000:30,28000:90,55000:180})[Number(b.amount)]||30)));
      if(!/^[a-f0-9-]{20,80}$/i.test(id)||!/^SSO[A-HJ-NP-Z2-9]{6}$/.test(ref)||!uid||![10000,28000,55000].includes(b.amount)) return this.json({error:'invalid order'},400);
      this.sql.exec('INSERT OR IGNORE INTO orders(id,ref,uid,amount,status,created_ms,duration_days) VALUES(?,?,?,?,\'pending\',?,?)',id,ref,uid,b.amount,now,days);
      const r=this.sql.exec('SELECT id,ref,uid,amount,status,created_ms FROM orders WHERE id=?',id).toArray()[0];
      if(!r||r.uid!==uid) return this.json({error:'order conflict'},409); return this.json(r);
    }
    if(req.method==='POST' && u.pathname==='/settle') {
      const b=await req.json(), id=String(b.id||''), tx=String(b.txid||''), uid=String(b.uid||''), manual=b.manual===true, paidAmount=Number(b.amount)||0;
      if(!id||(!manual&&!tx)) return this.json({error:'invalid settlement'},400);
      let result;
      this.state.storage.transactionSync(()=>{
        const order=this.sql.exec('SELECT * FROM orders WHERE id=? OR ref=?',id,id).toArray()[0];
        if(!order || (uid && uid!==order.uid)) { result={error:'order not found'}; return; }
        if(order.status==='paid') { result={ok:true,duplicate:true,until:this.sql.exec('SELECT until_ms FROM vip WHERE uid=?',order.uid).toArray()[0]?.until_ms||0}; return; }
        if(!manual&&paidAmount<Number(order.amount)){result={error:'underpaid'};return;}
        if(tx && this.sql.exec('SELECT id FROM orders WHERE txid=?',tx).toArray().length) { result={error:'transaction already used'}; return; }
        const cur=this.sql.exec('SELECT until_ms FROM vip WHERE uid=?',order.uid).toArray()[0]?.until_ms||0;
        const until=Math.max(now,cur)+Number(order.duration_days||30)*86400000;
        this.sql.exec('INSERT INTO vip(uid,until_ms) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET until_ms=excluded.until_ms',order.uid,until);
        this.sql.exec('UPDATE orders SET status=\'paid\',txid=?,settled_ms=? WHERE id=?',tx||'manual:'+crypto.randomUUID(),now,order.id);
        result={ok:true,until};
      });
      return this.json(result||{error:'settlement failed'});
    }
    return this.json({error:'not found'},404);
  }
}
