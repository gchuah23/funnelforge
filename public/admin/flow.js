/* Funnel flow canvas: Start → pages → paths → actions → next page / end (Funnelr-style) */
(function () {
  'use strict';
  var h = UI.h, api = UI.api, R = window.FunnelRender;
  var TYPE_ICON = { optin: '👤', form: '📝', webinar: '📡', launch: '🚀', bridge: '🔗', sales: '💲', checkout: '🛒', upsell: '⬆️', booking: '📅', thankyou: '✅', custom: '📄', page: '📄', quiz: '📝', application: '📝' };
  var ACTIONS = [['tag', 'Add tag to lead'], ['status', 'Set lead status'], ['webhook', 'Send to webhook (Zapier, CRM…)']];
  var STATUSES = ['new', 'contacted', 'qualified', 'won', 'lost'];
  var meta = null; // page types + designs, loaded once
  var panState = null;
  window.addEventListener('mousemove', function (e) { if (!panState) return; panState.el.scrollLeft = panState.l - (e.clientX - panState.x); panState.el.scrollTop = panState.t - (e.clientY - panState.y); });
  window.addEventListener('mouseup', function () { if (panState) panState.el.classList.remove('panning'); panState = null; });

  function loadMeta() { return meta ? Promise.resolve(meta) : api('GET', '/formats').then(function (r) { meta = r; return r; }); }
  function injectCSS() { if (document.getElementById('fr-css')) return; var st = document.createElement('style'); st.id = 'fr-css'; st.textContent = R.CSS; document.head.appendChild(st); }
  function mini(blocks, theme, height) {
    injectCSS();
    var page = h('div', { class: 'frp' }); page.setAttribute('style', R.themeVars(Object.assign({}, R.DEFAULT_THEME, theme || {})));
    page.innerHTML = R.renderBlocks((blocks || []).slice(0, 4), { mode: 'edit', stepIndex: 0, stepCount: 2, urlFor: function () { return '#'; } });
    var inner = h('div', { class: 'thumb-in' }, page), box = h('div', { class: 'thumb', style: { height: (height || 130) + 'px' } }, inner);
    var fit = function () { if (box.clientWidth) inner.style.transform = 'scale(' + (box.clientWidth / 1200) + ')'; };
    if (window.ResizeObserver) new ResizeObserver(fit).observe(box); else setTimeout(fit, 0);
    return box;
  }
  function line() { return h('div', { class: 'fl-line' }); }
  function actionLabel(a) {
    if (a.type === 'tag') return '🏷 Tag: ' + (a.value || '…');
    if (a.type === 'status') return '◉ Status: ' + (a.value || '…');
    if (a.type === 'webhook') return '⚡ Webhook';
    return a.type;
  }

  // how many buttons/forms on a page send visitors down path i ("offers" on a webinar room)
  function pathUses(step, i) {
    var n = 0;
    (function walk(v) {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) return v.forEach(walk);
      if (v.type === 'path' && 'target' in v && (+v.target || 0) === i) n++;
      Object.keys(v).forEach(function (k) { if (k !== 'settings') walk(v[k]); });
    })(step.blocks);
    return n;
  }
  // things that are set up wrong or still placeholders
  function warnings(s, paths) {
    var w = [], room = s.settings && s.settings.webinar, json = JSON.stringify(s.blocks || []);
    if (room && room.mode === 'fixed' && !room.startsAt) w.push('Webinar has no start time');
    if (room) paths.forEach(function (p) { if (p.role && !p.target) w.push('"' + p.name + '" path has no page'); });
    if (room && json.indexOf('Live stream goes here') > -1) w.push('Paste your live stream embed');
    if (/test_yourlink|YOUR-LINK/.test(json)) w.push('Replace the example payment link');
    if (/Paste your Calendly/.test(json) && /Booking calendar goes here/.test(json)) w.push('Add your booking calendar');
    return w;
  }

  // ---------- render ----------
  function render(container, funnel, stats, reload) {
    var steps = funnel.steps, bySlug = {}, placed = {};
    steps.forEach(function (s) { bySlug[s.slug] = s; });
    var base = location.origin + '/f/' + funnel.slug;
    var zoom = +(sessionStorage.getItem('fl-zoom') || 1);

    function stepNode(s) {
      placed[s.slug] = true;
      var st = (stats || []).find(function (x) { return x.id === s.id; }) || {};
      var paths = R.getPaths(s, steps);
      var isRoom = !!(s.settings && s.settings.webinar);
      var menu = h('div', { class: 'fl-menu hidden' },
        h('button', { onclick: function () { schedule(s); } }, isRoom ? '📡 Webinar schedule & routing' : '📡 Make this the webinar room'),
        h('button', { onclick: function () { rename(s); } }, 'Rename / change URL'),
        h('button', { onclick: function () { embedCode(s); } }, '</> Embed on another website'),
        h('button', { onclick: function () { api('POST', '/steps/' + s.id + '/duplicate').then(function () { UI.toast('Page duplicated (not connected yet)'); reload(); }); } }, 'Duplicate'),
        h('button', { class: 'danger', onclick: function () { removeStep(s); } }, 'Delete page'));
      var node = h('div', { class: 'fl-node' + (isRoom ? ' room' : '') },
        h('div', { class: 'fl-node-h' }, h('span', { class: 'fl-ico' }, TYPE_ICON[s.type] || '📄'),
          h('div', { class: 'grow' }, h('div', { class: 'fl-name' }, s.name), h('div', { class: 'fl-sub' }, '/' + s.slug + ' · ' + (isRoom ? 'webinar room' : s.type))),
          h('button', { class: 'btn xs ghost', title: 'More', onclick: function (e) { e.stopPropagation(); closeMenus(); menu.classList.toggle('hidden'); } }, '⋮'), menu),
        h('div', { class: 'fl-thumb' }, mini(s.blocks, funnel.theme),
          h('div', { class: 'fl-hover' }, h('a', { class: 'btn pri sm', href: '#/builder/' + funnel.id + '/' + s.id }, 'Edit page'),
            h('a', { class: 'btn sm', href: base + '/' + s.slug + '?preview=1', target: '_blank' }, 'Preview'))),
        isRoom ? h('button', { class: 'fl-sched', onclick: function () { schedule(s); } }, '📡 ' + scheduleLabel(s.settings.webinar)) : null,
        (function () { var w = warnings(s, paths); return w.length ? h('div', { class: 'fl-warn', title: w.join('\n') }, '⚠ ' + w[0] + (w.length > 1 ? ' (+' + (w.length - 1) + ' more)' : '')) : null; })(),
        h('div', { class: 'fl-stats' }, h('span', null, h('b', null, UI.num(st.visitors || 0)), ' visitors'), h('span', null, h('b', null, (st.rate || 0) + '%'), ' took action'), st.optins ? h('span', null, h('b', null, st.optins), ' opt-ins') : null));
      var wrap = h('div', { class: 'fl-col' }, node, line());
      var row = h('div', { class: 'fl-paths' });
      paths.forEach(function (p, i) { row.appendChild(pathCol(s, paths, p, i)); });
      wrap.appendChild(row);
      wrap.appendChild(h('button', { class: 'btn xs fl-addpath', onclick: function () { editPath(s, paths, paths.length); } }, '+ Add path'));
      return wrap;
    }
    function pathCol(s, paths, p, i) {
      var col = h('div', { class: 'fl-col fl-path' });
      var uses = !p.role && s.settings && s.settings.webinar ? pathUses(s, i) : 0;
      if (s.settings && s.settings.webinar && !p.role) col.appendChild(h('div', { class: 'fl-offers' }, '🎁 ' + uses + (uses === 1 ? ' offer' : ' offers')));
      col.appendChild(h('button', { class: 'fl-chip' + (p.role ? ' role' : ''), title: 'Edit path', onclick: function () { editPath(s, paths, i); } }, p.role ? '⏱ ' : null, p.name || ('Path ' + (i + 1)), p.minScore ? h('small', null, ' · score ≥ ' + p.minScore) : null));
      col.appendChild(line());
      var acts = p.actions || [];
      col.appendChild(h('button', { class: 'fl-action' + (acts.length ? '' : ' empty'), onclick: function () { editPath(s, paths, i); } },
        acts.length ? acts.map(function (a) { return h('div', null, actionLabel(a)); }) : h('span', null, '⚡ Click to add an action')));
      col.appendChild(line());
      col.appendChild(h('button', { class: 'fl-plus', title: 'Insert a page here', onclick: function () { addPage(funnel, { stepId: s.id, pathIndex: i }, reload); } }, '+'));
      col.appendChild(line());
      var t = p.target && bySlug[p.target];
      if (!t) col.appendChild(h('div', { class: 'fl-end' }, '🏁 Funnel ends'));
      else if (placed[t.slug]) col.appendChild(h('div', { class: 'fl-goto' }, '↪ Goes to ', h('b', null, t.name)));
      else col.appendChild(stepNode(t));
      return col;
    }

    function schedule(s) {
      var w = Object.assign({ mode: 'daily', time: '19:00', leadMinutes: 15, delayMinutes: 15, startsAt: '', lateCutoffMinutes: 15, replayAfterMinutes: 120, replayHours: 48 }, (s.settings && s.settings.webinar) || {});
      var inp = function (k, type, ph) { var el = h('input', { class: 'inp', type: type || 'number', value: w[k] == null ? '' : w[k], placeholder: ph || '' }); el.oninput = function () { w[k] = type === 'number' || !type ? +el.value : el.value; }; return el; };
      var mode = h('select', { class: 'inp', onchange: function () { w.mode = mode.value; draw(); } },
        h('option', { value: 'daily' }, 'Every day at a set time (evergreen)'), h('option', { value: 'evergreen' }, 'Shortly after each person registers (just-in-time)'), h('option', { value: 'fixed' }, 'One fixed date and time (live event)'));
      mode.value = w.mode;
      var when = h('div');
      function fld(label, el, help) { return h('div', { class: 'fld' }, h('label', { class: 'lbl' }, label), el, help ? h('div', { class: 'help' }, help) : null); }
      function draw() {
        when.innerHTML = '';
        if (w.mode === 'fixed') when.appendChild(fld('Starts at (your local time)', inp('startsAt', 'datetime-local')));
        if (w.mode === 'daily') { when.appendChild(fld('Daily start time', inp('time', 'time'))); when.appendChild(fld('Minimum minutes between registering and the start', inp('leadMinutes'), 'Someone registering at 18:55 for a 19:00 session gets tomorrow\'s session instead.')); }
        if (w.mode === 'evergreen') when.appendChild(fld('Minutes after registering', inp('delayMinutes')));
      }
      draw();
      var body = h('div', null,
        h('p', { class: 'muted', style: { marginTop: 0 } }, 'This page is the webinar room. Send people its link: before the start it forwards them to the waiting room, during the late window they see the live room, then the "late" page, then the replay. Set which page each case goes to by editing the paths under it.'),
        fld('Schedule', mode), when,
        h('div', { class: 'grid g3' }, fld('Late after (minutes)', inp('lateCutoffMinutes'), 'Arrivals after this go to the late path.'),
          fld('Replay after (minutes)', inp('replayAfterMinutes'), 'Counted from the start.'), fld('Replay available (hours)', inp('replayHours'))));
      var acts = [{ label: 'Cancel' }];
      if (s.settings && s.settings.webinar) acts.unshift({ label: 'Stop being the webinar room', cls: 'danger', onClick: function (close) { save(null, close); } });
      acts.push({ label: 'Save', cls: 'pri', onClick: function (close) { save(w, close); } });
      function save(val, close) {
        var others = steps.filter(function (x) { return x.id !== s.id && x.settings && x.settings.webinar; });
        Promise.all(others.map(function (x) { return api('PUT', '/steps/' + x.id, { settings: { webinar: null } }); }))
          .then(function () { return api('PUT', '/steps/' + s.id, { settings: { webinar: val } }); })
          .then(function () {
            if (!val) return;
            // make sure the room has the three automatic paths
            var paths = R.clone(R.getPaths(s, steps));
            Object.keys(R.PATH_ROLES).forEach(function (k) { if (!paths.some(function (p) { return p.role === k; })) paths.push({ name: R.PATH_ROLES[k], role: k, target: null, actions: [] }); });
            return api('PUT', '/steps/' + s.id + '/paths', { paths: paths });
          })
          .then(function () { close(); UI.toast('Webinar schedule saved'); reload(); }).catch(function (e) { UI.toast(e.message, true); });
      }
      UI.modal('📡 Webinar schedule', body, { wide: true, actions: acts });
    }
    function embedCode(s) {
      var id = 'ff-' + funnel.slug + '-' + s.slug, url = base + '/' + s.slug + '?embed=1';
      var code = '<iframe id="' + id + '" src="' + url + '" style="width:100%;border:0;min-height:480px" loading="lazy" title="' + R.esc(s.name) + '"></iframe>\n' +
        '<script>addEventListener("message",function(e){if(e.data&&e.data.funnelforgeHeight){var f=document.getElementById("' + id + '");if(f&&e.source===f.contentWindow)f.style.height=e.data.funnelforgeHeight+"px"}})</script>';
      var ta = h('textarea', { class: 'inp', rows: 6, readonly: true, style: { fontFamily: 'monospace', fontSize: '12px' } }); ta.value = code;
      UI.modal('Embed "' + s.name + '"', h('div', null,
        h('p', { class: 'muted', style: { marginTop: 0 } }, 'Paste this into any website or page builder (WordPress, HighLevel, ClickFunnels, Webflow…). Visitors fill in the form there; leads, tags and paths work exactly as on this funnel, and the next page opens in the main window.'),
        ta, h('div', { class: 'help' }, funnel.status === 'published' ? 'The page footer is hidden in the embed.' : 'Publish the funnel first: drafts do not show to visitors.')), {
        actions: [{ label: 'Close' }, { label: 'Copy code', cls: 'pri', onClick: function () { (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(function () { UI.toast('Embed code copied'); }, function () { ta.select(); }); return false; } }]
      });
    }
    function scheduleLabel(w) {
      if (w.mode === 'fixed') return w.startsAt ? 'Live ' + new Date(w.startsAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Set a start time';
      if (w.mode === 'daily') return 'Daily at ' + (w.time || '19:00');
      return (w.delayMinutes || 15) + ' min after registering';
    }
    function closeMenus() { Array.prototype.forEach.call(container.querySelectorAll('.fl-menu'), function (m) { m.classList.add('hidden'); }); }
    function rename(s) {
      var nm = h('input', { class: 'inp', value: s.name }), sl = h('input', { class: 'inp', value: s.slug });
      UI.modal('Rename page', h('div', null, h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Name'), nm), h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'URL path'), sl, h('div', { class: 'help' }, base + '/…'))), {
        actions: [{ label: 'Cancel' }, { label: 'Save', cls: 'pri', onClick: function (close) { api('PUT', '/steps/' + s.id, { name: nm.value, slug: sl.value }).then(function () { close(); reload(); }).catch(function (e) { UI.toast(e.message, true); }); } }]
      });
    }
    function removeStep(s) {
      UI.confirm('Delete page?', 'Delete "' + s.name + '"? Paths that led here will skip ahead to where this page went next. Leads are kept.', 'Delete page', true).then(function (ok) {
        if (ok) api('DELETE', '/steps/' + s.id).then(function () { UI.toast('Page deleted'); reload(); }).catch(function (e) { UI.toast(e.message, true); });
      });
    }
    function editPath(s, paths, i) {
      paths = R.clone(paths);
      var isNew = i >= paths.length;
      var p = isNew ? { name: 'Path ' + (i + 1), target: null, actions: [] } : paths[i];
      p.actions = p.actions || [];
      var name = h('input', { class: 'inp', value: p.name || '' });
      var target = h('select', { class: 'inp' }, h('option', { value: '' }, '🏁 End the funnel'), steps.filter(function (x) { return x.id !== s.id; }).map(function (x) { return h('option', { value: x.slug }, x.name + '  (/' + x.slug + ')'); }));
      target.value = p.target || '';
      var score = h('input', { class: 'inp', type: 'number', value: p.minScore == null ? '' : p.minScore, placeholder: 'e.g. 16' });
      var role = h('select', { class: 'inp' }, h('option', { value: '' }, 'Visitor clicks a button or submits a form'), Object.keys(R.PATH_ROLES).map(function (k) { return h('option', { value: k }, 'Automatically: ' + R.PATH_ROLES[k].toLowerCase()); }));
      role.value = p.role || '';
      var isRoom = !!(s.settings && s.settings.webinar);
      var actBox = h('div');
      function drawActs() {
        actBox.innerHTML = '';
        p.actions.forEach(function (a, ai) {
          var type = h('select', { class: 'inp', style: { width: '46%' }, onchange: function () { a.type = type.value; a.value = ''; drawActs(); } }, ACTIONS.map(function (x) { return h('option', { value: x[0] }, x[1]); }));
          type.value = a.type;
          var val = a.type === 'status'
            ? h('select', { class: 'inp', onchange: function () { a.value = val.value; } }, h('option', { value: '' }, 'Choose…'), STATUSES.map(function (x) { return h('option', { value: x }, x); }))
            : h('input', { class: 'inp', placeholder: a.type === 'webhook' ? 'https://hooks.zapier.com/…' : 'e.g. webinar-signup', oninput: function () { a.value = val.value; } });
          val.value = a.value || '';
          actBox.appendChild(h('div', { class: 'row', style: { flexWrap: 'nowrap', marginBottom: '8px' } }, type, val, h('button', { class: 'btn xs ghost danger', onclick: function () { p.actions.splice(ai, 1); drawActs(); } }, '✕')));
        });
        actBox.appendChild(h('button', { class: 'btn sm', onclick: function () { p.actions.push({ type: 'tag', value: '' }); drawActs(); } }, '+ Add action'));
      }
      drawActs();
      var body = h('div', null,
        h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Path name'), name),
        isRoom ? h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'When is this path taken?'), role,
          h('div', { class: 'help' }, 'The webinar room checks the schedule when someone opens it. Early visitors go to the waiting room, late ones to the "late" page, and after the webinar the replay path takes over.')) : null,
        h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Then go to'), target),
        h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Actions when a visitor takes this path'), actBox,
          h('div', { class: 'help' }, 'Run when a form on this page sends visitors down this path, or when they click a button (like a webinar offer) linked to it. Clicks only tag people who have already opted in.')),
        h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Minimum quiz score (optional)'), score,
          h('div', { class: 'help' }, 'Only used when a quiz on this page is set to "Route by quiz score". The highest matching path wins.')),
        h('div', { class: 'help' }, 'Buttons and forms on the page choose a path in their settings ("Go to path…"). "Next step" uses the first path.'));
      var acts = [{ label: 'Cancel' }];
      if (!isNew && paths.length > 1) acts.unshift({ label: 'Delete path', cls: 'danger', onClick: function (close) { paths.splice(i, 1); save(close); } });
      acts.push({ label: 'Save path', cls: 'pri', onClick: function (close) {
        p.name = name.value.trim() || ('Path ' + (i + 1)); p.target = target.value || null; p.minScore = score.value === '' ? undefined : +score.value;
        p.role = isRoom && role.value ? role.value : undefined;
        p.actions = p.actions.filter(function (a) { return a.value; });
        if (isNew) paths.push(p); else paths[i] = p;
        save(close);
      } });
      function save(close) { api('PUT', '/steps/' + s.id + '/paths', { paths: paths }).then(function () { close(); UI.toast('Path saved'); reload(); }).catch(function (e) { UI.toast(e.message, true); }); }
      UI.modal((isNew ? 'Add path from ' : 'Path from ') + s.name, body, { actions: acts });
    }

    // build
    container.innerHTML = '';
    var tree = h('div', { class: 'fl-tree', style: { zoom: zoom } });
    var start = h('div', { class: 'fl-col' }, h('div', { class: 'fl-start' }, h('span', { class: 'fl-ico' }, '🏁'), h('div', null, h('div', { class: 'fl-name' }, 'Start funnel'), h('div', { class: 'fl-sub' }, 'Someone clicks ', h('a', { href: base, target: '_blank' }, base)))),
      line(), h('button', { class: 'fl-plus', title: 'Insert a page at the start', onclick: function () { addPage(funnel, { atStart: true }, reload); } }, '+'), line());
    tree.appendChild(start);
    if (steps[0]) start.appendChild(stepNode(steps[0]));
    var orphans = steps.filter(function (s) { return !placed[s.slug]; });
    var stage = h('div', { class: 'fl-stage' }, tree);
    var tools = h('div', { class: 'fl-tools' },
      h('button', { class: 'btn sm', title: 'Zoom out (Ctrl/⌘ + scroll)', onclick: function () { setZoom(zoom - 0.1); } }, '−'),
      h('span', { class: 'small muted', style: { minWidth: '42px', textAlign: 'center' } }, Math.round(zoom * 100) + '%'),
      h('button', { class: 'btn sm', title: 'Zoom in (Ctrl/⌘ + scroll)', onclick: function () { setZoom(zoom + 0.1); } }, '+'),
      h('button', { class: 'btn sm', title: 'Fit the whole funnel (Shift+1)', onclick: fit }, 'Fit'),
      h('button', { class: 'btn sm', title: '100% (Ctrl/⌘+0)', onclick: function () { setZoom(1); } }, '100%'));
    function setZoom(z) {
      zoom = Math.min(1.5, Math.max(0.2, Math.round(z * 100) / 100)); sessionStorage.setItem('fl-zoom', zoom);
      tree.style.transform = ''; tree.style.zoom = zoom; tools.children[1].textContent = Math.round(zoom * 100) + '%'; drawMini();
    }
    function fit() {
      tree.style.zoom = 1;
      var z = Math.min(1, (stage.clientWidth - 48) / tree.scrollWidth, (stage.clientHeight - 80) / tree.scrollHeight);
      setZoom(z); stage.scrollTop = 0; stage.scrollLeft = Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2);
    }
    // minimap: a scaled copy of the flow; click or drag to move around
    var mmap = h('div', { class: 'fl-mini', title: 'Mini map: click to jump' }), miniIn = h('div', { class: 'fl-mini-in' }), view = h('div', { class: 'fl-mini-view' });
    mmap.appendChild(miniIn); mmap.appendChild(view);
    function drawMini() {
      if (!tree.isConnected) return;
      var W = tree.scrollWidth * zoom, H = tree.scrollHeight * zoom, k = Math.min(160 / W, 110 / H);
      if (!miniIn.firstChild) { var c = tree.cloneNode(true); c.style.zoom = 1; miniIn.appendChild(c); }
      miniIn.firstChild.style.transform = 'scale(' + (k * zoom) + ')';
      mmap.style.width = Math.max(60, W * k) + 'px'; mmap.style.height = Math.max(40, H * k) + 'px';
      var offX = Math.max(0, (stage.scrollWidth - W) / 2);
      view.style.left = Math.max(0, (stage.scrollLeft - offX) * k) + 'px'; view.style.top = (stage.scrollTop * k) + 'px';
      view.style.width = Math.min(W, stage.clientWidth) * k + 'px'; view.style.height = Math.min(H, stage.clientHeight) * k + 'px';
      mmap._k = k; mmap._off = offX;
    }
    function miniJump(e) {
      var r = mmap.getBoundingClientRect(), k = mmap._k || 1;
      stage.scrollLeft = mmap._off + (e.clientX - r.left) / k - stage.clientWidth / 2;
      stage.scrollTop = (e.clientY - r.top) / k - stage.clientHeight / 2;
    }
    var miniDrag = false;
    mmap.addEventListener('mousedown', function (e) { miniDrag = true; miniJump(e); e.preventDefault(); });
    window.addEventListener('mousemove', function (e) { if (miniDrag) miniJump(e); });
    window.addEventListener('mouseup', function () { miniDrag = false; });
    container.appendChild(h('div', { class: 'fl-wrap' }, tools, stage, mmap));
    // remember where you were on this funnel (zoom + scroll) when you come back from editing a page
    var posKey = 'fl-pos-' + funnel.id;
    stage.addEventListener('scroll', function () { sessionStorage.setItem(posKey, stage.scrollLeft + ',' + stage.scrollTop); drawMini(); });
    // Ctrl/⌘ + scroll zooms, Ctrl/⌘+0 = 100%, Shift+1 = fit
    stage.addEventListener('wheel', function (e) { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); setZoom(zoom * (e.deltaY > 0 ? 0.9 : 1.1)); }, { passive: false });
    if (window._flKeys) document.removeEventListener('keydown', window._flKeys);
    window._flKeys = function (e) {
      if (!stage.isConnected || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '') || document.querySelector('.modal-bg')) return;
      if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); setZoom(1); }
      else if (e.shiftKey && (e.key === '!' || e.code === 'Digit1')) { e.preventDefault(); fit(); }
    };
    document.addEventListener('keydown', window._flKeys);
    if (orphans.length) {
      var o = h('div', { class: 'fl-orphans' }, h('div', { class: 'sect-t' }, 'Not connected to the flow (' + orphans.length + ')'),
        h('div', { class: 'help', style: { marginBottom: '10px' } }, 'Visitors can only reach these pages by direct link. Connect them by editing a path\'s "Then go to".'));
      var orow = h('div', { class: 'fl-paths', style: { justifyContent: 'flex-start' } });
      orphans.forEach(function (s) { if (!placed[s.slug]) orow.appendChild(stepNode(s)); });
      o.appendChild(orow);
      container.appendChild(o);
    }
    stage.addEventListener('click', closeMenus);
    // drag-to-pan
    stage.addEventListener('mousedown', function (e) { if (e.target.closest('button,a,input,select,.fl-node')) return; panState = { el: stage, x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop }; stage.classList.add('panning'); });
    // restore the last position, or centre horizontally
    setTimeout(function () {
      var pos = (sessionStorage.getItem(posKey) || '').split(',');
      if (pos.length === 2) { stage.scrollLeft = +pos[0]; stage.scrollTop = +pos[1]; }
      else stage.scrollLeft = Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2);
      drawMini();
    }, 0);
  }

  // ---------- add page dialog: type → design ----------
  function addPage(funnel, where, onDone) {
    loadMeta().then(function (m) {
      var type = null, body = h('div');
      function drawTypes() {
        body.innerHTML = '';
        body.appendChild(h('p', { class: 'muted', style: { marginTop: 0 } }, 'What kind of page?'));
        body.appendChild(h('div', { class: 'fl-types' }, m.pageTypes.map(function (t) {
          return h('button', { class: 'fl-type', onclick: function () { type = t; drawDesigns(); } }, h('span', { class: 'i' }, t.icon), h('b', null, t.name), h('small', null, t.help));
        })));
      }
      function drawDesigns() {
        body.innerHTML = '';
        var ds = m.designs.filter(function (d) { return d.type === type.id; });
        body.appendChild(h('div', { class: 'row', style: { marginBottom: '12px' } }, h('button', { class: 'btn sm ghost', onclick: drawTypes }, '← Page types'), h('b', null, type.icon + ' ' + type.name + ' templates')));
        body.appendChild(h('div', { class: 'fl-designs' }, ds.map(function (d) {
          return h('button', { class: 'fl-design', onclick: function () { create(d); } }, mini(d.blocks, funnel.theme, 170), h('div', { class: 'fl-design-n' }, d.name, d.category !== d.type ? h('small', null, ' · ' + d.category) : null));
        })));
      }
      function create(d) {
        var payload = { design: d.id, name: d.type === 'custom' ? 'Custom page' : type.name + ' page' };
        if (where.stepId) payload.insertOn = { stepId: where.stepId, pathIndex: where.pathIndex || 0 };
        api('POST', '/funnels/' + funnel.id + '/steps', payload).then(function (r) {
          if (where.atStart && funnel.steps[0]) {
            // new page becomes the entry: move it first and point it at the old first page
            var ids = [r.step.id].concat(funnel.steps.map(function (s) { return s.id; }));
            return api('POST', '/funnels/' + funnel.id + '/reorder', { ids: ids })
              .then(function () { return api('PUT', '/steps/' + r.step.id + '/paths', { paths: [{ name: 'Path 1', target: funnel.steps[0].slug, actions: [] }] }); })
              .then(function () { return r; });
          }
          return r;
        }).then(function (r) { modal.close(); UI.toast('Page added'); onDone(r.step); }).catch(function (e) { UI.toast(e.message, true); });
      }
      drawTypes();
      var modal = UI.modal('Add a page', body, { wide: true });
    });
  }

  window.Flow = { render: render, addPage: addPage };
})();
