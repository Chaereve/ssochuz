/* Firebase Auth identity with Cloudflare D1 as the personal-data store. */
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{JSDOM}=require('jsdom');
const root=path.join(__dirname,'..');
(async()=>{
 const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://ssochuz.pages.dev/',runScripts:'dangerously'}),w=dom.window;
 const uid='firebase-user-abc123', tables={follows:new Map(),progress:new Map()},ops=[];
 const client={auth:{currentUser:{uid}},db:{}};
 let authCb;
 w.CZ={API:'https://worker.test',COMMUNITY_API:'https://community.test',findLib:slug=>({slug,chapters:20}),toast(){}};
 w.CZ_AUTH={provider:()=> 'firebase',current:()=>({uid}),state:()=> 'in',whenSettled:()=>Promise.resolve({uid}),onAuth(fn){authCb=fn;fn({uid});return fn},getFirebaseClient:()=>Promise.resolve(client),token:()=> 'worker-session'};
 w.fetch=async(url,options={})=>{
  const method=options.method||'GET';
  if(String(url)==='https://community.test/api/personal'){
   assert.equal(options.headers.authorization,'Bearer worker-session','personal D1 requests use the verified Worker session');
   if(method==='GET'){
    ops.push(['get']);
    return {ok:true,status:200,json:async()=>({ok:true,
     follows:[...tables.follows.values()].filter(x=>!x.deletedAt),
     progress:[...tables.progress.values()].filter(x=>!x.deletedAt)})};
   }
   assert.equal(method,'PUT');
   const body=JSON.parse(options.body);ops.push(['put',body]);
   for(const row of body.follows||[])tables.follows.set(row.storyId,{...row});
   for(const row of body.progress||[])tables.progress.set(row.storyId,{...row});
   for(const slug of body.deleteFollows||[])tables.follows.set(slug,{...(tables.follows.get(slug)||{storyId:slug}),deletedAt:new Date().toISOString()});
   for(const slug of body.deleteProgress||[])tables.progress.set(slug,{...(tables.progress.get(slug)||{storyId:slug}),deletedAt:new Date().toISOString()});
   return {ok:true,status:200,json:async()=>({ok:true})};
  }
  return {ok:true,status:200,json:async()=>({ok:true,items:[]})};
 };
 w.eval(fs.readFileSync(path.join(root,'src/cz-personal.js'),'utf8'));
 const p=w.CZPersonal;await p.whenReady();
 assert.equal(p.mode(),'server');assert.equal(p.uid(),uid);
 p.setProgress('story-one',4,42,false);await new Promise(r=>setTimeout(r,750));
 assert.equal(tables.progress.get('story-one').chapterIndex,4);
 await p.toggleFollow('story-one');assert.equal(p.isFollowing('story-one'),true);assert.ok(tables.follows.has('story-one'));
 await p.toggleFollow('story-one');assert.equal(p.isFollowing('story-one'),false);
 assert.ok(ops.some(x=>x[0]==='get'),'hydrate reads personal data from D1 API');
 assert.ok(ops.some(x=>x[0]==='put'&&x[1].progress&&x[1].progress.length),'progress is written to D1');
 assert.ok(ops.some(x=>x[0]==='put'&&x[1].follows&&x[1].follows.length),'follows are written to D1');
 assert.ok(ops.some(x=>x[0]==='put'&&x[1].deleteFollows&&x[1].deleteFollows[0]==='story-one'),'unfollow is a D1 soft-delete request');
 assert.ok(!client.listPersonal,'does not use Firestore personal collections');
 console.log('Firebase Auth + D1 personal data: read/write/delete routes use verified Worker UID and D1 endpoint.');
 dom.window.close();
})().catch(e=>{console.error(e);process.exit(1)});
