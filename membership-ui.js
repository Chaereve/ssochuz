/* Cửa sổ Hội viên VietQR — MỘT bản duy nhất của web (my-space, trang truyện, trang đọc).
   Bản 24/12/2026: dựng lại theo mockup "Gia hạn gói" 3 bước:
     Bước 1  chọn gói + dòng thời gian cộng dồn (hạn hiện tại → +N ngày → hạn mới);
     Bước 2  VietQR khổ rộng: giấy QR trắng + bảng chuyển khoản có nút "Chép",
             dải chờ xác nhận đếm ngược 15:00 với vạch tiến độ;
     Bước 3  biên lai thành công (huy hiệu VIP, hạn mới, mã giao dịch).
   Hành vi thật giữ nguyên: POST /api/membership/order, poll đơn + status mỗi 4s,
   onPaid(v) khi máy chủ xác nhận; không có dữ liệu mẫu. */
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const amount={1:10000,3:28000,6:55000};
const PLANS=[
 {months:1,days:30,note:'30 ngày',per:'10k/tháng',tag:''},
 {months:3,days:90,note:'90 ngày',per:'~9,3k/tháng',tag:'Phổ biến'},
 {months:6,days:180,note:'180 ngày',per:'Tiết kiệm nhất',tag:''}
];
const apiUrl=path=>{const base=window.CZ&&window.CZ.API;if(!base)throw Error('Chưa kết nối máy chủ Hội viên. Tải lại trang rồi thử lại.');return base+path};
const emblem=size=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="8.2" stroke="currentColor" stroke-opacity=".5" stroke-width="1.1"/><path d="M10 3.6C10.9 7.1 12.9 9.1 16.4 10C12.9 10.9 10.9 12.9 10 16.4C9.1 12.9 7.1 10.9 3.6 10C7.1 9.1 9.1 7.1 10 3.6Z" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round"/><circle cx="10" cy="10" r="1.4" fill="currentColor"/></svg>';
const sealVip=size=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="8.2" stroke="#e0859b" stroke-opacity=".48" stroke-width="1.1"/><path d="M10 3.6C10.9 7.1 12.9 9.1 16.4 10C12.9 10.9 10.9 12.9 10 16.4C9.1 12.9 7.1 10.9 3.6 10C7.1 9.1 9.1 7.1 10 3.6Z" fill="#e0859b" fill-opacity=".24" stroke="#f4c8d5" stroke-width="1.15" stroke-linejoin="round"/><circle cx="10" cy="10" r="1.4" fill="#f9dde6"/></svg>';
const formatVnd=n=>Number(n||0).toLocaleString('vi-VN')+'đ';
const formatDate=ms=>{try{return new Intl.DateTimeFormat('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(Number(ms)))}catch(e){return''}};
const vipPill=()=>'<span class="cz-vip-label" style="margin:0">'+sealVip(11)+'<span>VIP</span></span>';
function css(){let l=document.querySelector('#czMembershipCss');if(!l){l=document.createElement('link');l.id='czMembershipCss';l.rel='stylesheet';document.head.appendChild(l)}const href='/membership-ui.css?v=20261224-vietqr-r4';if(!l.href.endsWith(href))l.href=href}
function toast(s){if(window.CZ&&CZ.toast)CZ.toast(s);else{let n=document.querySelector('.cz-member-toast');if(!n){n=document.createElement('div');n.className='cz-member-toast';n.setAttribute('role','status');document.body.appendChild(n)}n.textContent=s;n.hidden=false;clearTimeout(n._timer);n._timer=setTimeout(()=>n.remove(),3200)}}
function badge(v){const b=document.querySelector('#czAuthBtn');if(b){const p=window.CZ_AUTH&&CZ_AUTH.getCustomProfile?CZ_AUTH.getCustomProfile():null,show=!!v&&!(p&&p.badgeVisible===false);b.classList.toggle('cz-member-vip',show);b.dataset.membership=show?'vip':'';if(show&&!b.querySelector('.cz-vip-label')){const x=document.createElement('small');x.className='cz-vip-label';x.innerHTML=sealVip(11)+'<span>VIP</span>';x.setAttribute('aria-label','Hội viên đang hoạt động');x.title='Hội viên đang hoạt động';b.appendChild(x)}else if(!show)b.querySelector('.cz-vip-label')?.remove()}}
async function refreshBadge(){const t=window.CZ_AUTH&&CZ_AUTH.token&&CZ_AUTH.token();if(!t)return;try{const v=await fetch(apiUrl('/api/membership/status'),{headers:{authorization:'Bearer '+t},cache:'no-store'}).then(r=>r.json());badge(v.active)}catch(e){}}

export async function open({onPaid,months:preferredMonths,startCheckout=false}={}){
 css();let token=window.CZ_AUTH&&CZ_AUTH.token&&CZ_AUTH.token();
 if(!token){try{sessionStorage.setItem('cz-membership-pending',location.pathname+location.search)}catch(e){};try{await CZ_AUTH.login()}catch(e){};token=window.CZ_AUTH&&CZ_AUTH.token&&CZ_AUTH.token();if(!token)return;try{sessionStorage.removeItem('cz-membership-pending')}catch(e){}}
 refreshBadge();
 let months=[1,3,6].includes(Number(preferredMonths))?Number(preferredMonths):3,closed=false,countdown=null,poller=null,status=null,focusBefore=document.activeElement;
 const box=document.createElement('div');box.className='cz-member-modal';box.innerHTML='<section class="cz-member-dialog" role="dialog" aria-modal="true" aria-labelledby="czMemberTitle"></section>';document.body.appendChild(box);
 const dlg=box.querySelector('.cz-member-dialog');
 const savedScrollX=window.scrollX,savedScrollY=window.scrollY,bodyOverflow=document.body.style.overflow,htmlOverflow=document.documentElement.style.overflow;document.body.style.overflow='hidden';document.documentElement.style.overflow='hidden';
 const stop=()=>{clearInterval(countdown);clearInterval(poller);countdown=null;poller=null};
 const restorePage=()=>{document.body.style.overflow=bodyOverflow;document.documentElement.style.overflow=htmlOverflow;if(window.scrollX!==savedScrollX||window.scrollY!==savedScrollY){try{window.scrollTo(savedScrollX,savedScrollY)}catch(e){}}if(focusBefore&&focusBefore.isConnected){try{focusBefore.focus({preventScroll:true})}catch(e){focusBefore.focus()}}};
 const onKey=e=>{if(e.key==='Escape')removeDialog();if(e.key==='Tab'){const f=[...box.querySelectorAll('button:not(:disabled)')];if(!f.length)return;const first=f[0],last=f[f.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}};
 const removeDialog=()=>{if(closed)return;closed=true;stop();document.removeEventListener('keydown',onKey);box.remove();restorePage()};
 box.addEventListener('click',e=>{if(e.target===box)removeDialog()});document.addEventListener('keydown',onKey);
 /* hiệu ứng chuyển bước: nhấc nội dung lên nhẹ mỗi lần vẽ lại */
 function swap(){dlg.classList.remove('cz-swap');void dlg.offsetWidth;dlg.classList.add('cz-swap')}
 const renewing=()=>!!(status&&status.active&&Number(status.until)>Date.now());
 const plan=()=>PLANS.find(p=>p.months===months)||PLANS[1];

 /* ---------- BƯỚC 1 · chọn gói + dòng thời gian cộng dồn ---------- */
 function paintTimeline(){
  const tl=dlg.querySelector('.cz-extend-timeline');if(!tl)return;
  if(!renewing()){tl.hidden=true;return}
  const until=Number(status.until),days=plan().days,next=until+days*86400000,left=Math.max(0,Math.ceil((until-Date.now())/86400000));
  tl.hidden=false;
  tl.innerHTML='<div><span>Hạn hiện tại</span><b>'+formatDate(until)+'</b><small>Còn '+left+' ngày</small></div>'+
   '<div class="cz-extend-plus"><b>+'+days+' ngày</b><span aria-hidden="true">→</span></div>'+
   '<div><span>Hạn mới dự kiến</span><b class="is-acc">'+formatDate(next)+'</b><small>Tổng '+(left+days)+' ngày</small></div>';
 }
 function paintStep1(){
  dlg.classList.remove('is-wide');
  dlg.innerHTML='<div class="cz-member-head"><div><p class="cz-member-kicker2">'+(renewing()?'Gia hạn Hội viên':'Đăng ký Hội viên')+'</p><h2 id="czMemberTitle">'+(renewing()?'Gia hạn gói Hội viên':'Mở khóa chương VIP')+'</h2></div><button class="cz-member-close" type="button" aria-label="Đóng cửa sổ">×</button></div>'+
   '<div class="cz-extend-timeline" hidden></div>'+
   '<div class="cz-member-section-label">Chọn gói <span>Thanh toán một lần qua VietQR</span></div>'+
   '<div class="cz-plan-grid" role="radiogroup" aria-label="Thời hạn Hội viên">'+PLANS.map(p=>{
    const on=p.months===months;
    return '<button type="button" class="cz-plan'+(on?' selected':'')+'" role="radio" aria-checked="'+on+'" data-months="'+p.months+'"><span class="cz-plan-radio" aria-hidden="true"></span><span class="cz-plan-copy"><b>'+p.months+' tháng'+(p.tag?' <i class="cz-plan-tag">'+p.tag+'</i>':'')+'</b><small>'+p.note+'</small></span><span class="cz-plan-value"><span class="cz-plan-price">'+formatVnd(amount[p.months])+'</span><i>'+p.per+'</i></span></button>'
   }).join('')+'</div>'+
   '<p class="cz-reassure"><span>Cộng dồn ngày</span><span>Tự mở khóa sau 5–15 giây</span><span>Không tự gia hạn</span></p>'+
   '<button type="button" class="cz-create-qr">Tiếp tục thanh toán</button>'+
   '<p class="cz-member-error" role="alert" hidden></p>';
  paintTimeline();
  dlg.querySelector('.cz-member-close').onclick=removeDialog;
  dlg.querySelectorAll('.cz-plan').forEach(b=>{b.onclick=()=>{months=+b.dataset.months;dlg.querySelectorAll('.cz-plan').forEach(x=>{x.classList.toggle('selected',x===b);x.setAttribute('aria-checked',String(x===b))});paintTimeline()}});
  dlg.querySelector('.cz-create-qr').onclick=checkout;
  swap();
 }

 /* ---------- BƯỚC 2 · VietQR + chờ SePay xác nhận ---------- */
 async function checkout(){
  const btn=dlg.querySelector('.cz-create-qr'),errorBox=dlg.querySelector('.cz-member-error');
  if(errorBox)errorBox.hidden=true;if(btn){btn.disabled=true;btn.setAttribute('aria-busy','true')}
  try{
   const r=await fetch(apiUrl('/api/membership/order'),{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({months})});
   const o=await r.json();
   if(!r.ok)throw Error(o.error||'Chưa thể tạo đơn thanh toán.');
   if(closed)return;
   if(!o.qr||!o.orderId||!(o.transferContent||o.referenceCode))throw Error('Đơn thanh toán trả về thiếu thông tin. Vui lòng thử lại.');
   if(Number(o.amount)!==amount[months])throw Error('Số tiền gói không khớp. Chưa chuyển khoản; vui lòng tải lại trang.');
   paintStep2(o);
  }catch(e){
   const message=e&&e.message||'Không thể tạo đơn thanh toán.';
   if(errorBox){errorBox.textContent=message;errorBox.hidden=false}else toast(message);
   if(btn){btn.disabled=false;btn.removeAttribute('aria-busy')}
  }
 }
 function bankRow(label,value,opts){
  opts=opts||{};
  return '<div class="cz-bank-row"><span>'+label+'</span><b'+(opts.mono?' class="is-mono"':'')+(opts.acc?' style="color:#e0859b"':'')+'>'+esc(value)+'</b>'+(opts.copy?'<button type="button" class="cz-copy-mini" data-copy="'+esc(value)+'" aria-label="Sao chép '+label.toLowerCase()+'">Chép</button>':'')+'</div>';
 }
 function paintStep2(o){
  stop();
  const reference=o.transferContent||o.referenceCode||'',days=plan().days;
  dlg.classList.add('is-wide');
  dlg.innerHTML='<div class="cz-member-head is-step2"><button class="cz-member-back" type="button">← Đổi gói</button><p class="cz-member-stepmark">Bước 2/2 · VietQR</p><button class="cz-member-close" type="button" aria-label="Đóng cửa sổ">×</button></div>'+
   '<div class="cz-order-summary"><span>Gói '+months+' tháng · +'+days+' ngày'+(renewing()?' cộng dồn':'')+'</span><b>'+formatVnd(o.amount||amount[months])+'</b></div>'+
   '<div class="cz-qr-grid"><div class="cz-qr-paper"><img alt="Mã VietQR thanh toán" referrerpolicy="no-referrer" loading="eager" decoding="async" src="'+esc(o.qr)+'"><span class="cz-qr-foot"><b>VIETQR</b><i>'+esc(o.bankName||'NAPAS 247')+'</i></span></div>'+
   '<div class="cz-bank-table">'+
    (o.bankName?bankRow('Ngân hàng',o.bankName):'')+
    (o.accountName?bankRow('Chủ tài khoản',o.accountName):'')+
    (o.accountNo?bankRow('Số tài khoản',o.accountNo,{copy:true,mono:true}):'')+
    bankRow('Số tiền',formatVnd(o.amount||amount[months]),{copy:true})+
    bankRow('Nội dung CK',reference,{copy:true,mono:true,acc:true})+
    '<p class="cz-bank-note">Giữ nguyên nội dung chuyển khoản để hệ thống nhận đúng đơn của bạn.</p>'+
   '</div></div>'+
   '<div class="cz-polling" role="status" aria-live="polite"><span class="cz-payment-pulse"></span><span class="cz-polling-text">Đang chờ xác nhận chuyển khoản…</span><b class="cz-countdown">15:00</b><i class="cz-polling-bar" aria-hidden="true"></i></div>'+
   '<p class="cz-payment-help">SePay tự xác nhận khi nhận tiền — thường trong 5–15 giây, không cần tải lại trang.</p>';
  const qrImage=dlg.querySelector('.cz-qr-paper img');
  qrImage.addEventListener('error',()=>{qrImage.hidden=true;const note=document.createElement('small');note.textContent='Không tải được QR · chuyển khoản tay theo bảng bên cạnh.';note.style.cssText='display:block;padding:12px 8px;color:#8c8178;font-size:10px;line-height:1.4;text-align:center';qrImage.after(note)},{once:true});
  dlg.querySelector('.cz-member-close').onclick=removeDialog;
  dlg.querySelector('.cz-member-back').onclick=()=>{stop();paintStep1()};
  dlg.querySelectorAll('.cz-copy-mini').forEach(b=>b.onclick=async()=>{
   const value=b.dataset.copy;if(!value)return;
   try{await navigator.clipboard.writeText(value)}catch(e){const t=document.createElement('textarea');t.value=value;t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();document.execCommand('copy');t.remove()}
   b.textContent='Đã chép';b.classList.add('is-done');clearTimeout(b._t);b._t=setTimeout(()=>{b.textContent='Chép';b.classList.remove('is-done')},1600);
  });
  /* Đếm ngược 15:00 + vạch tiến độ; hết giờ → dải cảnh báo + "Tạo mã mới"
     (poll vẫn chạy: nếu tiền về trễ, đơn vẫn được xác nhận). */
  const TOTAL=900;let left=TOTAL;
  countdown=setInterval(()=>{
   left--;
   const c=dlg.querySelector('.cz-countdown'),bar=dlg.querySelector('.cz-polling-bar');
   if(c)c.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
   if(bar)bar.style.width=Math.max(0,left/TOTAL*100)+'%';
   if(left<=0){
    clearInterval(countdown);countdown=null;
    const strip=dlg.querySelector('.cz-polling');
    if(strip){strip.classList.add('is-expired');strip.innerHTML='<span class="cz-polling-text">Mã đã quá hạn chờ. Nếu bạn vừa chuyển khoản, giữ màn hình mở — hệ thống vẫn kiểm tra.</span><button type="button" class="cz-new-qr">Tạo mã mới</button>';const again=strip.querySelector('.cz-new-qr');if(again)again.onclick=()=>{stop();paintStep1();checkout()}}
   }
  },1000);
  let checking=false;
  const check=async()=>{
   if(checking||closed)return;checking=true;
   try{
    const q=await fetch(apiUrl('/api/membership/order?id='+encodeURIComponent(o.orderId)),{headers:{authorization:'Bearer '+token},cache:'no-store'});
    if(!q.ok)return;
    const s=await q.json();
    if(s.status==='paid'){
     const statusResponse=await fetch(apiUrl('/api/membership/status'),{headers:{authorization:'Bearer '+token},cache:'no-store'});
     const v=await statusResponse.json();
     if(!statusResponse.ok||!v.active||!Number.isFinite(Number(v.until))||Number(v.until)<=Date.now()){const state=dlg.querySelector('.cz-polling-text');if(state)state.textContent='Đã nhận thanh toán; đang kiểm tra hạn Hội viên…';return}
     stop();
     badge(v.active);
     document.dispatchEvent(new CustomEvent('cz:membership-updated',{detail:v}));
     if(onPaid)onPaid(v);
     paintStep3(o,v);
    }
   }catch(e){}finally{checking=false}
  };
  check();poller=setInterval(check,4000);
  swap();
 }

 /* ---------- BƯỚC 3 · biên lai thành công ---------- */
 function paintStep3(o,v){
  const wasRenew=renewing();status=v;
  dlg.classList.remove('is-wide');
  dlg.innerHTML='<div class="cz-success"><span class="cz-success-emblem" aria-hidden="true">'+emblem(26)+'</span>'+
   '<h2 id="czMemberTitle">'+(wasRenew?'Gia hạn thành công':'Đăng ký thành công')+'</h2>'+
   '<p class="cz-member-intro">Cảm ơn bạn đã ủng hộ thư viện. Chương VIP đã mở khóa trên tài khoản này.</p>'+
   '<div class="cz-receipt">'+
    '<div class="cz-bank-row"><span>Trạng thái</span><b>'+vipPill()+'</b></div>'+
    '<div class="cz-bank-row"><span>Hạn dùng mới</span><b style="color:#e0859b">'+formatDate(v.until)+'</b></div>'+
    '<div class="cz-bank-row"><span>Mã giao dịch</span><b class="is-mono">'+esc(o.orderId)+'</b></div>'+
   '</div>'+
   '<button type="button" class="cz-create-qr cz-success-cta">Tiếp tục đọc truyện</button></div>';
  dlg.querySelector('.cz-success-cta').onclick=removeDialog;
  try{dlg.querySelector('.cz-success-cta').focus({preventScroll:true})}catch(e){}
  swap();
 }

 paintStep1();
 /* Hạn hiện tại lấy từ máy chủ để vẽ dòng thời gian cộng dồn (chỉ khi còn hạn). */
 fetch(apiUrl('/api/membership/status'),{headers:{authorization:'Bearer '+token},cache:'no-store'}).then(r=>r.json()).then(v=>{if(closed||!v)return;status=v;if(dlg.querySelector('.cz-extend-timeline')){const kick=dlg.querySelector('.cz-member-kicker2'),title=dlg.querySelector('#czMemberTitle');if(renewing()){if(kick)kick.textContent='Gia hạn Hội viên';if(title)title.textContent='Gia hạn gói Hội viên'}paintTimeline()}}).catch(()=>{});
 if(startCheckout)setTimeout(()=>{const b=dlg.querySelector('.cz-create-qr');if(b)b.click()},0);
 try{dlg.querySelector('.cz-member-close').focus({preventScroll:true})}catch(e){const b=dlg.querySelector('.cz-member-close');if(b)b.focus()}
}
export function openLazy(options){return import('/membership-ui.js?v=20261224-vietqr-r4').then(m=>m.open(options||{}))}
