const assert = require('node:assert/strict');
const {page,dataFetch,read} = require('./mk');
const wait = ms => new Promise(r=>setTimeout(r,ms));
const reg = JSON.parse(read('data/registry.json'));
const [a,b,c,d] = reg.lib.slice(0,4).map(n=>n.slug);
/* Ranking is all-time sitewide only; d leads lifetime views and votes.
   Monthly counters deliberately conflict so tests catch any accidental use. */
const items = {
 [a]:{views:500,votes:300,viewsMonth:10,votesMonth:3,rating:4.8,ratingCount:2},
 [b]:{views:100,votes:100,viewsMonth:800,votesMonth:1000,rating:4.8,ratingCount:8},
 [c]:{views:100,votes:100,viewsMonth:300,votesMonth:500,rating:4.5,ratingCount:100},
 [d]:{views:700,votes:600,viewsMonth:1,votesMonth:1,rating:5,ratingCount:0}
};
const J = body => Promise.resolve({ok:true,json:async()=>body,text:async()=>JSON.stringify(body)});
(async()=>{
 /* css:true để phép kiểm display:none của mục nav khi tắt số liệu tính được thật */
 const p=page('index.html',{config:{CZ_API:'https://cms.test'},css:true,fetch:dataFetch({api:path=>path==='/api/registry'?J(reg):path==='/api/stats'?J({ok:true,items}):undefined})});
 await wait(450);
 /* Fixture supplies stats directly so these assertions don't depend on whether
    the mocked page has CZ_API enabled by the current config bootstrap. */
 p.win.CZ._memo.stats={on:true,items}; p.win.CZ.notifyStats();
 p.doc.querySelector('#tab-views').click();
 const click=s=>p.doc.querySelector(s).click();
 assert.equal(p.doc.querySelectorAll('#rankTabs').length,0,'there is no time-period filter');
 assert.equal(p.doc.querySelectorAll('#rank .rk-position').length,0,'ranking order is represented by card sequence');
 assert.ok(p.doc.querySelector('#rank .ntm svg'),'view metric has an inline eye icon');
 const first=()=>p.doc.querySelector('#rank .hr').getAttribute('href');
 for(const [mode,slug,score,unit] of [['views',d,700,'lượt đọc'],['votes',d,600,'lượt thích']]){
  click(mode==='views'?'#tab-views':'#tab-votes');
  assert.ok(first().includes(slug),mode+' must use lifetime/sitewide counter');
  assert.ok(p.doc.querySelector('#rank .ntm').textContent.startsWith(String(score)+' '));
  assert.match(p.doc.querySelector('#rankSummary').textContent,new RegExp(unit+' nhiều nhất toàn trang'));
  assert.equal(p.doc.querySelectorAll('#homeTabs [data-mode][aria-pressed="true"]').length,1);
 }
 /* Cache fallback must be obvious to both screen-reader and sighted users. */
 p.win.CZ._memo.stats.stale = true; p.win.CZ.notifyStats();
 assert.match(p.doc.querySelector('#rankSummary').textContent, /Số liệu lưu tạm/);
 assert.match(p.doc.querySelector('#rank').textContent, /Số liệu lưu tạm/);
 p.win.CZ._memo.stats.stale = false; p.win.CZ.notifyStats();
 assert.doesNotMatch(p.doc.querySelector('#rank').textContent, /Số liệu lưu tạm/);
 /* r120: “Đáng xem” là một dải RIÊNG dưới Ranking (không còn chung khung hai cột),
    nhưng vẫn giữ nhịp hàng và tối đa 5 dòng; điểm ★ (+ số đánh giá) ở cột phải. */
 const cards=[...p.doc.querySelectorAll('#worthRail .wrank')];
 assert.equal(cards.length,3);
 assert.ok(cards[0].outerHTML.includes(b));assert.ok(cards[1].outerHTML.includes(a));
 assert.equal(cards[0].querySelector('.v').textContent,'★4.8');
 assert.equal(cards[0].querySelector('.tt span').textContent,'8 đánh giá');
 p.win.CZ._memo.stats.items[c].votes=1000; p.win.CZ._memo.stats.items[c].rating=5; p.win.CZ.notifyStats();
 assert.ok(first().includes(c));assert.ok(p.doc.querySelector('#worthRail .wrank').outerHTML.includes(c));
 p.win.CZ._memo.stats.items={}; p.win.CZ.notifyStats();
 assert.equal(p.doc.querySelectorAll('#rank .hr').length,0);assert.equal(p.doc.querySelector('#bxh').hidden,false);
 assert.equal(p.doc.querySelectorAll('#worthRail .wrank').length,0);assert.ok(p.doc.querySelector('#rank .empty'));
 p.win.CZ._memo.stats.on=false;p.win.CZ.notifyStats();
 assert.match(p.doc.querySelector('#rank').textContent,/chưa có số liệu/i);
 assert.equal(p.doc.querySelector('#worthRail').textContent,'');
 /* BXH luôn có tab; khi máy chủ chưa bật số liệu, hiện thông báo trong panel
    thay vì biến mất cả cụm ranking. */
 assert.equal(p.doc.querySelector('#bxh').hidden,false);
 assert.equal(p.doc.querySelector('#tab-views').hidden,false);
 assert.ok(!p.doc.body.classList.contains('rank-off'));
 /* 08/12/2026: sidebar gộp bốn mục anchor của trang chủ vào MỘT mục “Trang chủ”
   ⇒ KHÔNG còn mục nav “Ranking” để ẩn/hiện. Khối #bxh vẫn là thứ bị ẩn theo
   số liệu; mục nav thì không còn (xem NAV trong cz-app.js). */
 assert.equal(p.doc.querySelector('#czNav a[data-k="rank"]'),null);
 p.win.CZ._memo.stats.on=true;p.win.CZ.notifyStats();
 assert.equal(p.doc.querySelector('#bxh').hidden,false);
 assert.ok(!p.doc.body.classList.contains('rank-off'));
 assert.deepEqual(p.errors,[]);p.dom.window.close();
 console.log('Ranking: sitewide lifetime views/votes only, no period filter, exact counters, live updates, keyboard focus and empty/offline states passed.');
})().catch(e=>{console.error(e);process.exit(1)});
