/* Firebase Firestore path for authenticated personal data. */
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{JSDOM}=require('jsdom');
const root=path.join(__dirname,'..');
(async()=>{
 const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://ssochuz.pages.dev/',runScripts:'dangerously'}),w=dom.window;
 const uid='firebase-user-abc123', store=new Map(),ops=[];
 function rows(key){if(!store.has(key))store.set(key,new Map());return store.get(key)}
 const client={auth:{currentUser:{uid}},db:{},
  listPersonal:async(db,user,kind)=>{assert.equal(user,uid);ops.push(['list',kind]);return [...rows(kind)].map(([id,data])=>({...data,_docId:id}))},
  putPersonal:async(db,user,kind,id,value)=>{assert.equal(user,uid);ops.push(['put',kind,id]);rows(kind).set(id,{...value})},
  removePersonal:async(db,user,kind,id)=>{assert.equal(user,uid);ops.push(['delete',kind,id]);rows(kind).delete(id)}
 };
 let authCb;
 w.CZ={API:'https://worker.test',COMMUNITY_API:'https://community.test',findLib:slug=>({slug,chapters:20}),toast(){}};
 w.CZ_AUTH={provider:()=> 'firebase',current:()=>({uid}),state:()=> 'in',whenSettled:()=>Promise.resolve({uid}),onAuth(fn){authCb=fn;fn({uid});return fn},getFirebaseClient:()=>Promise.resolve(client),token:()=> 'worker-session'};
 w.fetch=async(url)=>({ok:true,status:200,json:async()=>String(url).endsWith('/api/personal')?({ok:true,follows:{'legacy-story':{storyId:'legacy-story',lastSeenChapterIndex:8,lastSeenAt:'2026-12-01T00:00:00.000Z'}},progress:{'legacy-story':{storyId:'legacy-story',chapterId:'ch-8',chapterIndex:8,scrollPercent:64,updatedAt:'2026-12-01T00:00:00.000Z'}}}):({ok:true,items:[]})});
 w.eval(fs.readFileSync(path.join(root,'src/cz-personal.js'),'utf8'));
 const p=w.CZPersonal;await p.whenReady();
 assert.equal(p.mode(),'server');assert.equal(p.uid(),uid);
 assert.equal(rows('follows').get('legacy-story').lastSeenChapterIndex,8,'migrated Worker KV follows must be imported to Firestore');
 assert.equal(rows('progress').get('legacy-story').chapterIndex,8,'migrated Worker KV progress must be imported to Firestore');
 p.setProgress('story-one',4,42,false);await new Promise(r=>setTimeout(r,750));
 assert.equal(rows('progress').get('story-one').chapterIndex,4);
 await p.toggleFollow('story-one');assert.equal(p.isFollowing('story-one'),true);assert.ok(rows('follows').has('story-one'));
 await p.toggleFollow('story-one');assert.equal(rows('follows').has('story-one'),false);
 assert.ok(ops.some(x=>x[0]==='list'&&x[1]==='progress'));assert.ok(ops.some(x=>x[0]==='put'&&x[1]==='progress'));
 assert.ok(ops.every(x=>x[1]==='follows'||x[1]==='progress'),'only private personal collections are touched');
 console.log('Firebase personal data: progress/follows hydrate and persist under the authenticated Firebase UID; delete stays scoped to that user.');
 dom.window.close();
})().catch(e=>{console.error(e);process.exit(1)});
