/* Optional real-browser regression. Start tools/dev_server.py --api <chính nó>
   (mặc định bài này dùng cổng 8001 — trang chủ chỉ dựng khối Ranking khi
   window.CZ_API có giá trị, mà dev_server KHÔNG có --api thì CZ_API = ''):
     LAYOUT_BROWSER_BASE=http://localhost:8001 CHROMIUM_EXECUTABLE=… node tests/t_layout_browser.js
   Uses local fixtures only; never writes production data. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'..');
const reg=JSON.parse(fs.readFileSync(path.join(root,'data/registry.json')));
/* 10/12/2026 — BỎ tóm tắt trong registry của FIXTURE. cz-story lấy
   `n.synFull || n.syn` từ registry TRƯỚC, chỉ khi trống mới dùng bản trong
   /api/book. KV vừa điền `synFull` cho ~40 bộ (mô tả ngắn 1–3 dòng), nên khối
   giới thiệu của lib[0] không còn dài 5 dòng ⇒ bấm “Đọc giới thiệu đầy đủ”
   KHÔNG cao thêm và phép đo `expanded.client > collapsed` đỏ, dù giao diện
   đúng (giới thiệu ngắn thì mở ra vẫn thế). Xoá ở fixture để bài đo dùng đúng
   đoạn dài nó tự dựng trong /api/book — bài kiểm không được phụ thuộc việc
   chủ trang đã điền mô tả ngắn hay chưa. */
(reg.lib||[]).forEach(n=>{delete n.synFull;delete n.syn;});
const slug=reg.lib[0].slug;
const BASE=process.env.LAYOUT_BROWSER_BASE||'http://localhost:8001';
const full='Một đoạn tóm tắt đầy đủ để kiểm tra phần hiển thị trên màn hình nhỏ. '.repeat(60)+'\nĐÂY LÀ ĐOẠN CUỐI.';
const items={}; reg.lib.slice(0,5).forEach((n,i)=>items[n.slug]={views:100-i*5,votes:50-i*3,viewsMonth:40-i,votesMonth:20+i,rating:5-i*.1,ratingCount:10+i});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try {
 const context=await browser.newContext({serviceWorkers:'block'}); const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(!u.pathname.startsWith('/api/')) return route.continue();   /* còn lại: để dev_server */
  let body={};
  if(u.pathname==='/api/registry') body=reg;
  else if(u.pathname==='/api/stats') body={ok:true,items};
  else if(u.pathname.startsWith('/api/book/')) body={title:'Kiểm tra tóm tắt',synFull:full,chapters:[{t:'Chương 1',html:'<p>Nội dung</p>'}]};
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
 });
 for(const width of [1440,768,390,320]) {
  await page.setViewportSize({width,height:1000});
  await page.goto(BASE+'/');
  /* Home W1 moved ranking into the same discovery tabs and removed the old
     inner period controls. Exercise both live modes through their actual tabs. */
  for(const mode of ['views','votes']) {
   await page.click(mode==='views'?'#tab-views':'#tab-votes');
   await page.waitForSelector('#hp-rank:not([hidden]) #rank .hr');
   const ranked = await page.locator('#rank .hr').count();
   assert.ok(ranked > 0 && ranked <= 10, 'ranking rail phải hiện tối đa 10 bộ (thấy ' + ranked + ')');
  }
  /* r120: “Đáng xem” là dải riêng ngay dưới Ranking → vẫn tối đa 5 dòng. */
  assert.equal(await page.locator('#worthRail .wrank').count(),5);
  if (process.env.LAYOUT_SCREENSHOTS && (width === 1440 || width === 390)) {
    fs.mkdirSync(process.env.LAYOUT_SCREENSHOTS, { recursive: true });
    await page.locator('#bxh').screenshot({ path: path.join(process.env.LAYOUT_SCREENSHOTS, 'ranking-' + width + '.png') });
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'home overflow '+width);
  await page.goto(BASE+'/truyen.html?slug='+slug);
  await page.waitForSelector('#synToggle');
  const collapsed=await page.locator('#synIn').evaluate(e=>e.clientHeight);
  await page.click('#synToggle');
  const expanded=await page.locator('#synIn').evaluate(e=>({client:e.clientHeight,scroll:e.scrollHeight,mask:getComputedStyle(e).maskImage}));
  assert.ok(expanded.client>collapsed,'expansion height '+width);assert.ok(expanded.scroll<=expanded.client+1);assert.equal(expanded.mask,'none');
  await page.click('#synToggle');assert.ok(await page.locator('#synIn').evaluate(e=>e.clientHeight)<expanded.client);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'story overflow '+width);
  for(const url of ['/tac-gia/','/couple/','/admin','/my-space.html']) {
   await page.goto(BASE+url);
   await page.waitForLoadState('domcontentloaded');
   if(url.includes('tac-gia')) await page.waitForSelector('.pcard');
   if(url.includes('couple')) await page.waitForSelector('.pcard');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),url+' overflow '+width);
  }
  console.log('Browser layout '+width+'px: Ranking modes, ratings rail, full synopsis, people and admin gate passed');
 }
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto(BASE+'/');await page.click('#tab-views');await page.waitForSelector('#hp-rank:not([hidden]) #rank .hr');
 assert.equal(await page.locator('#rank .hr').first().evaluate(e=>getComputedStyle(e).animationName),'none');
 assert.deepEqual(errors,[]);await context.close();
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
