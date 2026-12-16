(() => {
  const root = document.documentElement, rail = document.querySelector('.rail');
  const toggle = document.getElementById('railToggle'), opener = document.getElementById('menuToggle');
  const backdrop = document.getElementById('navBackdrop'), main = document.querySelector('main');
  const mobile = matchMedia('(max-width: 800px)');
  if (!rail || !toggle || !opener || !backdrop) return;
  let drawerOpen = false, previousOverflow = '';
  function setSidebar(expanded) {
    root.dataset.sidebar = expanded ? 'expanded' : 'collapsed';
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? '收起导航' : '展开导航');
    toggle.title = expanded ? '收起导航' : '展开导航';
  }
  function setDrawer(open, restoreFocus = true) {
    open = open && mobile.matches;
    if (open && !drawerOpen) { previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
    if (!open && drawerOpen) document.body.style.overflow = previousOverflow;
    drawerOpen = open;
    root.dataset.drawer = open ? 'open' : 'closed';
    opener.setAttribute('aria-expanded', String(open));
    backdrop.tabIndex = open ? 0 : -1;
    rail.inert = mobile.matches && !open;
    main.inert = open;
    if (open) {
      rail.setAttribute('role', 'dialog'); rail.setAttribute('aria-modal', 'true');
      rail.setAttribute('aria-label', '网站导航');
      document.getElementById('drawerClose').focus();
    } else {
      rail.removeAttribute('role'); rail.removeAttribute('aria-modal');
      if (restoreFocus && mobile.matches) opener.focus();
    }
  }
  setSidebar(root.dataset.sidebar === 'expanded');
  setDrawer(false, false);
  toggle.addEventListener('click', () => {
    const expanded = root.dataset.sidebar !== 'expanded';
    setSidebar(expanded);
    try { localStorage.setItem('persona-sidebar', expanded ? 'expanded' : 'collapsed'); } catch {}
  });
  opener.addEventListener('click', () => setDrawer(true));
  backdrop.addEventListener('click', () => setDrawer(false));
  document.getElementById('drawerClose').addEventListener('click', () => setDrawer(false));
  rail.querySelectorAll('nav a').forEach(link => link.addEventListener('click', () => { if (mobile.matches) setDrawer(false); }));
  mobile.addEventListener('change', () => setDrawer(false, false));
  document.addEventListener('keydown', event => {
    if (!drawerOpen) return;
    if (event.key === 'Escape') { event.preventDefault(); setDrawer(false); }
    if (event.key === 'Tab') {
      const focusable = [...rail.querySelectorAll('a,button')].filter(el => el.getClientRects().length);
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  // 尚未上线的入口：点击/回车给出轻提示，不跳转
  const soonNodes = () => [...document.querySelectorAll('[data-soon]')];
  if (soonNodes().length) {
    let toast = document.querySelector('.soon-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'soon-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }
    let hideTimer;
    const showSoon = node => {
      const name = node.getAttribute('data-soon') || '该模块';
      toast.innerHTML = '<b>' + name + '</b> 正在筹备，即将上线';
      toast.classList.add('show');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => toast.classList.remove('show'), 2200);
    };
    document.addEventListener('click', event => {
      const node = event.target.closest('[data-soon]');
      if (!node) return;
      event.preventDefault();
      if (drawerOpen) setDrawer(false, false);
      showSoon(node);
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const node = document.activeElement && document.activeElement.closest('[data-soon]');
      if (!node) return;
      event.preventDefault();
      showSoon(node);
    });
  }
})();