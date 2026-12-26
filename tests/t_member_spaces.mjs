import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import worker from '../worker/cms.js';
import {MemberSpaces,profileId} from '../worker/member-spaces.js';
const objects=new Map();
function object(id){if(!objects.has(id)){const db=new Map();let q=Promise.resolve();objects.set(id,new MemberSpaces({storage:{get:async k=>structuredClone(db.get(k)),put:async(k,v)=>db.set(k,structuredClone(v))},blockConcurrencyWhile(fn){const next=q.then(fn);q=next.catch(()=>{});return next;}}));}return objects.get(id);}
const kv=new Map();const env={SESSION_SECRET:'s'.repeat(48),CZ_KV:{get:async(k,opt)=>opt?.type==='json'?JSON.parse(kv.get(k)||'null'):kv.get(k)||null,put:async(k,v)=>kv.set(k,v),delete:async k=>kv.delete(k),list:async()=>({keys:[],list_complete:true})},MEMBER_SPACES:{idFromName:x=>x,get:object}};
function token(uid,expired=false,picture=''){const data=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({uid,email:uid+'@private.test',name:'Secret Auth Name',picture,exp:Math.floor(Date.now()/1000)+(expired?-100:3600)})).toString('base64url');return data+'.'+crypto.createHmac('sha256',env.SESSION_SECRET).update(data).digest('base64url');}
async function callTok(path,method,tok,body){const headers={'content-type':'application/json',authorization:'Bearer '+tok};const res=await worker.fetch(new Request('https://test'+path,{method,headers,body:body?JSON.stringify(body):undefined}),env,{});return {res,data:await res.json()};}
async function call(path,method='GET',body,who){const headers={'content-type':'application/json'};if(who)headers.authorization='Bearer '+token(who);const res=await worker.fetch(new Request('https://test'+path,{method,headers,body:body?JSON.stringify(body):undefined}),env,{});return {res,data:await res.json()};}
let r=await call('/api/me/space');assert.equal(r.res.status,401);
r=await call('/api/me/space','GET',null,'alice');assert.equal(r.res.status,200);const id=r.data.id;assert.equal(id,await profileId('alice'));assert.match(r.res.headers.get('cache-control'),/no-store/);
assert.ok(!JSON.stringify(r.data).includes('@'));
r=await call('/api/me/space?uid=bob','PUT',{version:0,profile:{name:'Alice',bio:'<script>not executed</script>',avatar:''}},'alice');assert.equal(r.res.status,200);
r=await call('/api/me/space','PUT',{version:1,shelf:{name:'Private diary',description:'SECRET DESCRIPTION',books:['third-person'],visibility:'private'}},'alice');assert.equal(r.res.status,200);const secretId=r.data.shelves[0].id;
r=await call('/api/profiles/'+id);assert.equal(r.data.shelves.length,0);assert.ok(!JSON.stringify(r.data).includes('SECRET'));assert.ok(!JSON.stringify(r.data).includes(secretId));assert.match(r.res.headers.get('cache-control'),/no-store/);
r=await call('/api/me/space','PUT',{version:0,shelf:{id:secretId,name:'steal',books:[],visibility:'public'}},'bob');assert.equal(r.res.status,404);
r=await call('/api/profiles/'+id,'PUT',{version:2,shelf:{id:secretId,visibility:'public'}},'bob');assert.equal(r.res.status,405);
r=await call('/api/me/space','PUT',{version:2,shelf:{id:secretId,name:'Shared',description:'Hello',books:['third-person'],visibility:'public'}},'alice');assert.equal(r.res.status,200);
r=await call('/api/profiles/'+id);assert.equal(r.data.shelves.length,1);assert.equal(r.data.shelves[0].visibility,'public');
r=await call('/api/me/space','PUT',{version:3,shelf:{id:secretId,name:'Private again',books:['third-person'],visibility:'private'}},'alice');assert.equal(r.res.status,200);
r=await call('/api/profiles/'+id);assert.equal(r.data.shelves.length,0,'No stale public copy after privacy change');
r=await call('/api/me/space','PUT',{version:3,profile:{name:'stale'}},'alice');assert.equal(r.res.status,409);
r=await call('/api/me/space','PUT',{version:4,profile:{name:'X',avatar:'data:image/svg+xml;base64,AAAA'}},'alice');assert.equal(r.res.status,400);
r=await call('/api/me/space','PUT',{version:4,shelf:{name:'bad',books:['private-secret'],visibility:'public'}},'alice');assert.equal(r.res.status,400);
r=await call('/api/me/space','PUT',{version:4,deleteShelf:secretId},'alice');assert.equal(r.res.status,200);assert.equal(r.data.shelves.length,0);
const forbidden=await worker.fetch(new Request('https://test/api/me/space',{headers:{authorization:'Bearer '+token('alice',true)}}),env,{});assert.equal(forbidden.status,401);
const missing=await worker.fetch(new Request('https://test/api/me/space',{headers:{authorization:'Bearer '+token('alice')}}),{SESSION_SECRET:env.SESSION_SECRET},{});assert.equal(missing.status,503);
/* ---- Hồi quy 17/09: hồ sơ MỚI phải mang danh tính tài khoản đã xác thực ----
   Bản 1.9.8 khởi tạo mọi hồ sơ bằng "Bạn đọc" + ảnh rỗng, nên người vừa đăng
   nhập Google mở My Space là thấy tên chung chung; nếu họ chỉ sửa mô tả rồi lưu
   thì "Bạn đọc" bị ghi vĩnh viễn. Ảnh Google (https) cũng bị từ chối. */
const gpic = 'https://lh3.googleusercontent.com/a/photo';
const carol = token('carol', false, gpic);
r = await callTok('/api/me/space', 'GET', carol);
assert.equal(r.res.status, 200);
assert.equal(r.data.profile.name, 'Secret Auth Name', 'Không gian mới lấy tên từ tài khoản đã xác thực');
assert.equal(r.data.profile.avatar, gpic, 'Ảnh Google (https) được nhận làm ảnh đại diện');
assert.equal(r.data.profile.avatarOff, false);
assert.equal(r.data.profile.badgeVisible, true, 'Huy hiệu bật mặc định ở hồ sơ mới');
const carolAgain = await callTok('/api/me/space', 'GET', carol);
assert.deepEqual(carolAgain.data.profile, r.data.profile, 'Gieo danh tính chỉ một lần, GET sau vẫn y nguyên');
assert.equal(carolAgain.data.version, 0, 'Gieo danh tính không làm tăng version (chưa phải người dùng tự sửa)');
// ảnh http (không phải https) và ảnh rác không được nhận khi gieo
const insecure = await callTok('/api/me/space', 'GET', token('erin', false, 'http://insecure.test/a.jpg'));
assert.equal(insecure.data.profile.avatar, '', 'Chỉ nhận ảnh tài khoản https');
assert.equal(insecure.data.profile.name, 'Secret Auth Name', 'Vẫn giữ tên dù ảnh không hợp lệ');
// PUT: ảnh https hợp lệ được lưu; ảnh http bị từ chối; "Bỏ ảnh" xoá hẳn và nhớ cờ
r = await callTok('/api/me/space', 'PUT', carol, { version: 0, profile: { name: 'Carol', bio: 'thích truyện dài', avatar: 'https://example.test/a.jpg' } });
assert.equal(r.res.status, 200);
assert.equal(r.data.profile.avatar, 'https://example.test/a.jpg');
assert.equal(r.data.profile.avatarOff, false);
r = await callTok('/api/me/space', 'PUT', carol, { version: 1, profile: { name: 'Carol', bio: 'thích truyện dài', avatar: 'http://insecure.test/a.jpg' } });
assert.equal(r.res.status, 400, 'Ảnh http bị từ chối khi lưu');
r = await callTok('/api/me/space', 'PUT', carol, { version: 1, profile: { name: 'Carol', bio: 'thích truyện dài', avatar: '', avatarOff: true } });
assert.equal(r.res.status, 200);
assert.equal(r.data.profile.avatar, '', '"Bỏ ảnh" xoá hẳn ảnh');
assert.equal(r.data.profile.avatarOff, true, 'Nhớ rằng người dùng đã chủ động bỏ ảnh');
r = await callTok('/api/me/space', 'PUT', carol, { version: 2, profile: { name: 'Carol' } });
assert.equal(r.res.status, 200);
assert.equal(r.data.profile.avatar, '', 'Khách cũ chỉ gửi tên: giữ nguyên quyết định về ảnh');
assert.equal(r.data.profile.avatarOff, true);
r = await callTok('/api/me/space', 'PUT', carol, { version: 3, profile: { name: 'Carol', bio: 'thích truyện dài', avatar: '', avatarOff: true, badgeVisible: false } });
assert.equal(r.res.status, 200);
assert.equal(r.data.profile.badgeVisible, false, 'Lựa chọn ẩn huy hiệu được lưu trong hồ sơ riêng');
const pubCarol = await call('/api/profiles/' + (await profileId('carol')));
assert.equal(pubCarol.data.profile.name, 'Carol');
assert.equal(pubCarol.data.profile.badgeVisible, false, 'Hồ sơ công khai nhận tùy chọn hiển thị huy hiệu');

/* ---- 26/12/2026: LINK HỒ SƠ NGẮN (bí danh pid:* trong KV) --------------
   profileId 64 hex quá xấu để chia sẻ. Chính chủ mở /api/me/space thì Worker
   cấp bí danh 12 hex (tiền tố của chính hash) + ghi KV pid:<ngắn>→<đầy đủ>;
   /api/profiles/<ngắn> tra bí danh rồi phục vụ như link dài. Khoá hợp đồng:
     · shortId = id.slice(0,12), có trong phản hồi owner;
     · GET /api/profiles/<ngắn> trả đúng hồ sơ như link 64 hex;
     · bí danh LẠ (chưa ai cấp) → 404, KHÔNG rơi vào DO idFromName(ngắn);
     · trùng tiền tố (giả lập) → người sau nhận bí danh dài hơn (16 hex);
     · link 64 hex cũ vẫn chạy nguyên trạng. */
r = await call('/api/me/space', 'GET', null, 'alice');
const aliceShort = r.data.shortId;
assert.equal(aliceShort, id.slice(0, 12), 'shortId là 12 hex đầu của profileId');
assert.equal(kv.get('pid:' + aliceShort), id, 'bí danh được ghi vào KV pid:*');
r = await call('/api/profiles/' + aliceShort);
assert.equal(r.res.status, 200);
assert.equal(r.data.profile.name, 'Alice', 'link ngắn mở đúng hồ sơ');
assert.match(r.res.headers.get('cache-control'), /no-store/);
r = await call('/api/profiles/' + id);
assert.equal(r.res.status, 200, 'link 64 hex cũ vẫn chạy');
r = await call('/api/profiles/' + 'd'.repeat(12));
assert.equal(r.res.status, 404, 'bí danh chưa cấp phải 404 — không được tạo DO theo tên ngắn');
/* trùng tiền tố: chiếm chỗ 12 hex của bob trước, bob phải nhận 16 hex */
const bobFull = await profileId('bob');
kv.set('pid:' + bobFull.slice(0, 12), 'f'.repeat(64));
r = await call('/api/me/space', 'GET', null, 'bob');
assert.equal(r.data.shortId, bobFull.slice(0, 16), 'trùng tiền tố 12 → nhận bí danh 16 hex');
r = await call('/api/profiles/' + bobFull.slice(0, 16));
assert.equal(r.res.status, 200, 'bí danh 16 hex mở được hồ sơ');
/* gọi lại lần nữa: bí danh ổn định, không ghi đè */
r = await call('/api/me/space', 'GET', null, 'alice');
assert.equal(r.data.shortId, aliceShort, 'bí danh ổn định giữa các lần mở');

// Rating ownership and withdrawal through the real worker.
r=await call('/api/rate','POST',{slug:'third-person',rating:5,vid:'alice-device'},'alice');assert.equal(r.data.ratingCount,1);
r=await call('/api/rate/me','POST',{slug:'third-person',vid:'alice-device'},'alice');assert.equal(r.data.rating,5);
r=await call('/api/rate/me','POST',{slug:'third-person',vid:'alice-device'},'bob');assert.equal(r.data.rating,0,'Signed-in Bob cannot read Alice rating using her device id');
r=await call('/api/rate','POST',{slug:'third-person',rating:0,vid:'bob-device'},'bob');assert.equal(r.data.ratingCount,1,'Bob cannot withdraw Alice rating');
r=await call('/api/rate','POST',{slug:'third-person',rating:0,vid:'alice-device'},'alice');assert.equal(r.data.ratingCount,0);assert.equal(r.data.ratingAvg,0);
r=await call('/api/rate/me','POST',{slug:'third-person',vid:'alice-device'},'alice');assert.equal(r.data.rating,0);
console.log('Member Spaces (1.9.9 + link hồ sơ ngắn pid:*): real Worker auth, cross-user isolation, private/public switching, no-store, version conflicts, avatar validation, delete, fail-closed and own-rating withdrawal passed');
