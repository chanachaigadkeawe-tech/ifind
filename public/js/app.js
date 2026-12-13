(function () {
  // เมนู + ลงประกาศ
  var fab = document.querySelector('[data-fab]');
  if (fab) {
    var btn = fab.querySelector('.fab-btn'), menu = fab.querySelector('.fab-menu');
    var setOpen = function (o) { menu.hidden = !o; btn.setAttribute('aria-expanded', String(o)); };
    btn.addEventListener('click', function () { setOpen(menu.hidden); });
    document.addEventListener('click', function (e) { if (!fab.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
  }
  // ปิดเมนูโปรไฟล์เมื่อคลิกข้างนอก
  var pm = document.querySelector('.profile-menu');
  if (pm) document.addEventListener('click', function (e) { if (!pm.contains(e.target)) pm.removeAttribute('open'); });
  // กรองหน้าแรกอัตโนมัติ
  var f = document.querySelector('[data-autosubmit]');
  if (f) f.querySelectorAll('select,input[type=radio]').forEach(function (el) {
    el.addEventListener('change', function () { f.submit(); });
  });
  // ยืนยันก่อนอนุมัติ/ปฏิเสธ
  document.querySelectorAll('form[data-confirm]').forEach(function (fm) {
    fm.addEventListener('submit', function (e) { if (!window.confirm(fm.dataset.confirm)) e.preventDefault(); });
  });
  // รูปที่โหลดไม่ได้ → ใช้รูปแทน
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && !t.dataset.fb) { t.dataset.fb = '1'; t.src = '/img/no-image.svg'; }
  }, true);
  // เลือกรูปแบบสะสม: เพิ่มทีละรูปได้ ไม่ทับของเดิม และกด × เอารูปออกได้
  var form = document.querySelector('[data-report]');
  if (form) {
    var input = form.querySelector('#images'), box = form.querySelector('[data-previews]'), err = form.querySelector('[data-images-err]');
    var need = input.hasAttribute('data-required'), sel = [];
    var OKTYPE = /^image\/(jpeg|png|webp|gif)$/;
    var sync = function () {
      var dt = new DataTransfer();
      sel.forEach(function (f) { dt.items.add(f); });
      input.files = dt.files;
      box.textContent = '';
      sel.forEach(function (f, i) {
        var w = document.createElement('div'); w.className = 'pv';
        var im = document.createElement('img'); im.alt = 'ตัวอย่างรูป ' + (i + 1); im.src = URL.createObjectURL(f);
        var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'pv-rm'; rm.textContent = '×';
        rm.setAttribute('aria-label', 'เอารูปที่ ' + (i + 1) + ' ออก');
        rm.addEventListener('click', function () { sel.splice(i, 1); err.textContent = ''; sync(); });
        w.appendChild(im); w.appendChild(rm); box.appendChild(w);
      });
      if (sel.length) { var c = document.createElement('p'); c.className = 'hint'; c.textContent = 'แนบแล้ว ' + sel.length + '/3 รูป'; box.appendChild(c); }
    };
    input.addEventListener('change', function () {
      var msg = '';
      Array.prototype.slice.call(input.files).forEach(function (f) {
        if (sel.some(function (x) { return x.name === f.name && x.size === f.size && x.lastModified === f.lastModified; })) return;
        if (!OKTYPE.test(f.type)) msg = 'รองรับเฉพาะไฟล์รูป JPG, PNG, WEBP, GIF';
        else if (f.size > 5 * 1024 * 1024) msg = 'ไฟล์รูปแต่ละรูปต้องไม่เกิน 5 MB';
        else if (sel.length >= 3) msg = 'แนบรูปได้ไม่เกิน 3 รูป (กด × เพื่อเอารูปเดิมออกก่อน)';
        else sel.push(f);
      });
      err.textContent = msg; sync();
    });
    form.addEventListener('submit', function (e) {
      if (need && !sel.length) { e.preventDefault(); err.textContent = 'แจ้งพบของต้องแนบรูปอย่างน้อย 1 รูป'; err.scrollIntoView({ block: 'center' }); }
    });
  }
  // ตั้งค่าแจ้งเตือน (เก็บในเบราว์เซอร์)
  var KEY = 'ifind.badge', badge = document.querySelector('[data-unread]');
  var on = function () { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } };
  var apply = function (n) {
    if (!badge) return;
    badge.textContent = n > 99 ? '99+' : n;
    badge.classList.toggle('is-zero', !n || !on());
  };
  if (badge) apply(parseInt(badge.textContent, 10) || 0);
  var tg = document.querySelector('[data-notify-toggle]');
  if (tg) {
    tg.checked = on();
    tg.addEventListener('change', function () { try { localStorage.setItem(KEY, tg.checked ? 'on' : 'off'); } catch (e) {} });
  }
  // อัปเดตจำนวนแจ้งเตือนทุก 30 วินาที
  if (badge && document.body.dataset.auth) {
    setInterval(function () {
      if (document.hidden) return;
      fetch('/api/unread-count', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j) apply(j.count); }).catch(function () {});
    }, 30000);
  }
})();
