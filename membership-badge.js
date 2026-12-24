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
        link.href = '/membership-ui.css?v=20261224-vietqr-r2'; document.head.appendChild(link);
      }
      badge = document.createElement('small'); badge.className = 'cz-vip-label';
      /* Con dấu hai tông đồng bộ với huy hiệu VIP mọi nơi (mockup 24/12/2026). */
      badge.innerHTML = '<svg width="11" height="11" viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="8.2" stroke="#e0859b" stroke-opacity=".48" stroke-width="1.1"/><path d="M10 3.6C10.9 7.1 12.9 9.1 16.4 10C12.9 10.9 10.9 12.9 10 16.4C9.1 12.9 7.1 10.9 3.6 10C7.1 9.1 9.1 7.1 10 3.6Z" fill="#e0859b" fill-opacity=".24" stroke="#f4c8d5" stroke-width="1.15" stroke-linejoin="round"/><circle cx="10" cy="10" r="1.4" fill="#f9dde6"/></svg><span>VIP</span>';
      badge.setAttribute('aria-label', 'Hội viên đang hoạt động');
      badge.title = 'Hội viên đang hoạt động'; button.appendChild(badge);
    } else if (!active && badge) badge.remove();
  } catch (error) {
    checked.delete(button);
  }
}
