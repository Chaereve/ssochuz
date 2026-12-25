const checked = new WeakMap();

export async function refresh(button) {
  const auth = window.CZ_AUTH, user = auth && auth.current && auth.current();
  const token = auth && auth.token && auth.token();
  const uid = user && String(user.uid || '');
  const api = window.CZ && CZ.API;
  if (!button) return;
  if (!uid || !token || !api) {
    checked.delete(button);
    button.classList.remove('cz-member-vip');
    button.dataset.membership = '';
    button.querySelector('.cz-vip-label')?.remove();
    return;
  }
  if (checked.get(button) === uid) return;
  checked.set(button, uid);
  try {
    const response = await fetch(api + '/api/membership/status', {
      headers: { authorization: 'Bearer ' + token }, cache: 'no-store',
    });
    if (!response.ok) throw Error('membership status unavailable');
    const status = await response.json();
    const current = auth.current && auth.current();
    if (!current || String(current.uid || '') !== uid || !button.isConnected) return;
    const profile = auth.getCustomProfile && auth.getCustomProfile(uid);
    const active = !!status.active && !(profile && profile.badgeVisible === false);
    button.classList.toggle('cz-member-vip', active);
    button.dataset.membership = active ? 'vip' : '';
    let badge = button.querySelector('.cz-vip-label');
    if (active && !badge) {
      if (!document.querySelector('#czMembershipCss')) {
        const link = document.createElement('link');
        link.id = 'czMembershipCss'; link.rel = 'stylesheet';
        link.href = '/membership-ui.css?v=20261224-vietqr-r7'; document.head.appendChild(link);
      }
      badge = document.createElement('small'); badge.className = 'cz-vip-label';
      /* 24/12 (đợt F6): sparkle 4 cánh theo SVG chủ trang đưa — đồng bộ với
         huy hiệu VIP trong My Space. */
      badge.innerHTML = '<svg width="13" height="13" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" style="flex:none"><path d="M6.2 6.2L13.8 13.8M13.8 6.2L6.2 13.8" stroke="rgba(224, 133, 155, 0.55)" stroke-width="1" stroke-linecap="round"/><path d="M10 1.8C10.5 6.8 12.2 9.2 16.8 10C12.2 10.8 10.5 13.2 10 18.2C9.5 13.2 7.8 10.8 3.2 10C7.8 9.2 9.5 6.8 10 1.8Z" fill="#fae0e8"/><circle cx="10" cy="10" r="1.15" fill="#b55d75"/></svg><span>VIP</span>';
      badge.setAttribute('aria-label', 'Hội viên đang hoạt động');
      badge.title = 'Hội viên đang hoạt động'; button.appendChild(badge);
    } else if (!active && badge) badge.remove();
  } catch (error) {
    checked.delete(button);
  }
}
