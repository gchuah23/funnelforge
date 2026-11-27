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
      var menu = h('div', { class: 'fl-menu hidden' },
        h('button', { onclick: function () { rename(s); } }, 'Rename / change URL'),
        h('button', { onclick: function () { api('POST', '/steps/' + s.id + '/duplicate').then(function () { UI.toast('Page duplicated (not connected yet)'); reload(); }); } }, 'Duplicate'),
        h('button', { class: 'danger', onclick: function () { removeStep(s); } }, 'Delete page'));
      var node = h('div', { class: 'fl-node' },
        h('div', { class: 'fl-node-h' }, h('span', { class: 'fl-ico' }, TYPE_ICON[s.type] || '📄'),
          h('div', { class: 'grow' }, h('div', { class: 'fl-name' }, s.name), h('div', { class: 'fl-sub' }, '/' + s.slug + ' · ' + s.type)),
          h('button', { class: 'btn xs ghost', title: 'More', onclick: function (e) { e.stopPropagation(); closeMenus(); menu.classList.toggle('hidden'); } }, '⋮'), menu),
        h('div', { class: 'fl-thumb' }, mini(s.blocks, funnel.theme),
          h('div', { class: 'fl-hover' }, h('a', { class: 'btn pri sm', href: '#/builder/' + funnel.id + '/' + s.id }, 'Edit page'),
            h('a', { class: 'btn sm', href: base + '/' + s.slug + '?preview=1', target: '_blank' }, 'Preview'))),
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
      col.appendChild(h('button', { class: 'fl-chip', title: 'Edit path', onclick: function () { editPath(s, paths, i); } }, p.name || ('Path ' + (i + 1)), p.minScore ? h('small', null, ' · score ≥ ' + p.minScore) : null));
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
        h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Then go to'), target),
        h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Actions when a visitor opts in on this path'), actBox,
          h('div', { class: 'help' }, 'Run when a form on this page is submitted and sends visitors down this path.')),
        h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Minimum quiz score (optional)'), score,
          h('div', { class: 'help' }, 'Only used when a quiz on this page is set to "Route by quiz score". The highest matching path wins.')),
        h('div', { class: 'help' }, 'Buttons and forms on the page choose a path in their settings ("Go to path…"). "Next step" uses the first path.'));
      var acts = [{ label: 'Cancel' }];
      if (!isNew && paths.length > 1) acts.unshift({ label: 'Delete path', cls: 'danger', onClick: function (close) { paths.splice(i, 1); save(close); } });
      acts.push({ label: 'Save path', cls: 'pri', onClick: function (close) {
        p.name = name.value.trim() || ('Path ' + (i + 1)); p.target = target.value || null; p.minScore = score.value === '' ? undefined : +score.value;
        p.actions = p.actions.filter(function (a) { return a.value; });
        if (isNew) paths.push(p); else paths[i] = p;
        save(close);
      } });
      function save(close) { api('PUT', '/steps/' + s.id + '/paths', { paths: paths }).then(function () { close(); UI.toast('Path saved'); reload(); }).catch(function (e) { UI.toast(e.message, true); }); }
      UI.modal((isNew ? 'Add path from ' : 'Path from ') + s.name, body, { actions: acts });
    }

    // build
    container.innerHTML = '';
    var tree = h('div', { class: 'fl-tree', style: { transform: 'scale(' + zoom + ')' } });
    var start = h('div', { class: 'fl-col' }, h('div', { class: 'fl-start' }, h('span', { class: 'fl-ico' }, '🏁'), h('div', null, h('div', { class: 'fl-name' }, 'Start funnel'), h('div', { class: 'fl-sub' }, 'Someone clicks ', h('a', { href: base, target: '_blank' }, base)))),
      line(), h('button', { class: 'fl-plus', title: 'Insert a page at the start', onclick: function () { addPage(funnel, { atStart: true }, reload); } }, '+'), line());
    tree.appendChild(start);
    if (steps[0]) start.appendChild(stepNode(steps[0]));
    var orphans = steps.filter(function (s) { return !placed[s.slug]; });
    var stage = h('div', { class: 'fl-stage' }, tree);
    var tools = h('div', { class: 'fl-tools' },
      h('button', { class: 'btn sm', title: 'Zoom out', onclick: function () { setZoom(zoom - 0.1); } }, '−'),
      h('span', { class: 'small muted', style: { minWidth: '42px', textAlign: 'center' } }, Math.round(zoom * 100) + '%'),
      h('button', { class: 'btn sm', title: 'Zoom in', onclick: function () { setZoom(zoom + 0.1); } }, '+'),
      h('button', { class: 'btn sm', onclick: function () { setZoom(1); } }, 'Reset'));
    function setZoom(z) { zoom = Math.min(1.5, Math.max(0.4, Math.round(z * 10) / 10)); sessionStorage.setItem('fl-zoom', zoom); tree.style.transform = 'scale(' + zoom + ')'; tools.children[1].textContent = Math.round(zoom * 100) + '%'; }
    container.appendChild(h('div', { class: 'fl-wrap' }, tools, stage));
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
    // centre horizontally
    setTimeout(function () { stage.scrollLeft = Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2); }, 0);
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
