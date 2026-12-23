const assert=require('node:assert/strict');
const {page}=require('./mk');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const requests=[];
  const p=page('my-space.html',{
    config:{CZ_API:'https://cms.test'},
    url:'https://ssochuz.pages.dev/my-space',
    fetch:async(url)=>{requests.push(String(url));return {ok:false,status:401,json:async()=>({error:'guest'})};}
  });
  await wait(500);
  const $=s=>p.doc.querySelector(s);
  assert.equal(p.doc.body.classList.contains('space-demo-guest'),true,'khách phải nhận layout xem thử trên đúng trang My Space');
  assert.equal($('#spaceGuest').hidden,false,'nhãn dữ liệu minh hoạ phải hiện');
  assert.equal($('#spaceHero h1').textContent,'Rin','hero lấy danh tính demo');
  assert.equal($('#guestDemoShelves').hidden,false,'tủ mẫu phải hiện');
  assert.equal($('#guestDemoShelves').textContent.includes('Trăng qua hiên vắng'),true);
  assert.equal($('#cloudShelves').hidden,true,'không lộ vùng tủ gắn với tài khoản');
  assert.equal($('#spaceHistory').hidden,true,'lịch sử thật vẫn ẩn khi chưa đăng nhập');
  assert.equal($('#guestDemoHistory').hidden,false,'lịch sử minh hoạ thay thế được hiển thị');
  assert.equal($('#myStats').hidden,true,'thống kê thật vẫn ẩn khi chưa đăng nhập');
  assert.equal($('#guestDemoStats').hidden,false,'thống kê minh hoạ hiển thị');
  assert.equal($('#profileName').value,'','không ghi dữ liệu mẫu vào form/tài khoản');
  assert.ok($('#membershipDashboard').textContent.includes('DỮ LIỆU MẪU'));
  assert.equal(requests.some(x=>x.includes('/api/me/space')),false,'không gọi API hồ sơ khi khách đang xem demo');
  assert.deepEqual(p.errors,[]);
  p.dom.window.close();
  console.log('My Space guest demo: displays read-only sample in production layout without touching account data passed');
})().catch(e=>{console.error(e);process.exit(1)});
