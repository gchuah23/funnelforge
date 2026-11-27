/* Admin app: router + screens */
(function () {
  'use strict';
  var h = UI.h, api = UI.api, R = window.FunnelRender;
  var root = document.getElementById('app');
  var me = null;

  var LOGO = '<svg viewBox="0 0 32 32"><defs><linearGradient id="lg" x1="0" x2="1"><stop offset="0" stop-color="#818cf8"/><stop offset="1" stop-color="#c084fc"/></linearGradient></defs><path d="M3 5h26l-10 12v9l-6 3V17z" fill="url(#lg)"/></svg>';
  var NAV = [['#/', '◧', 'Dashboard'], ['#/funnels', '⛛', 'Funnels'], ['#/new', '＋', 'Funnel formats'], ['#/leads', '☺', 'Leads'], ['#/analytics', '▤', 'Analytics'], ['#/settings', '⚙', 'Settings']];

  // ---------- shell ----------
  function shell(title, sub, actions, content) {
    var path = location.hash.split('?')[0] || '#/';
    var nav = h('nav', { class: 'nav' }, NAV.map(function (n) {
      var on = n[0] === '#/' ? path === '#/' || path === '' : path.indexOf(n[0]) === 0 || (n[0] === '#/funnels' && path.indexOf('#/funnels') === 0);
      return h('a', { href: n[0], class: on ? 'on' : '' }, h('span', { class: 'ico' }, n[1]), n[2]);
    }));
    var side = h('aside', { class: 'side' }, h('div', { class: 'logo', html: LOGO + '<span>FunnelForge</span>' }), nav,
      h('div', { class: 'side-foot' }, me ? me.email : '', h('br'), h('button', { onclick: logout }, 'Sign out')));
    var main = h('div', { class: 'main' },
      h('div', { class: 'top' }, h('div', null, h('h1', null, title), sub ? h('div', { class: 'sub' }, sub) : null), h('div', { class: 'row' }, actions || [])),
      h('div', { class: 'page' }, content));
    root.innerHTML = '';
    root.appendChild(h('div', { class: 'shell' }, side, main));
    return main.querySelector('.page');
  }
  function logout() { api('POST', '/auth/logout').then(function () { me = null; location.hash = '#/login'; }); }

  // ---------- auth screens ----------
  function authScreen(setup) {
    var email = h('input', { class: 'inp', type: 'email', placeholder: 'you@company.com', autocomplete: 'email' });
    var pw = h('input', { class: 'inp', type: 'password', placeholder: setup ? 'At least 8 characters' : 'Password', autocomplete: setup ? 'new-password' : 'current-password' });
    var name = h('input', { class: 'inp', placeholder: 'Your name' });
    var err = h('div', { class: 'help', style: { color: 'var(--bad)' } });
    function submit(e) {
      e.preventDefault(); err.textContent = '';
      api('POST', setup ? '/auth/setup' : '/auth/login', { email: email.value, password: pw.value, name: name.value })
        .then(function () { return boot(); }).then(function () { location.hash = setup ? '#/new' : '#/'; route(); })
        .catch(function (x) { err.textContent = x.message; });
    }
    root.innerHTML = '';
    root.appendChild(h('div', { class: 'auth' }, h('form', { class: 'card', onsubmit: submit },
      h('div', { class: 'logo', style: { color: 'var(--ink)', padding: 0 }, html: LOGO + '<span>FunnelForge</span>' }),
      h('h1', null, setup ? 'Create your admin account' : 'Welcome back'),
      h('p', { class: 'muted', style: { marginTop: 0 } }, setup ? 'This is a fresh install. The first account becomes the owner.' : 'Sign in to manage your funnels.'),
      setup ? h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Name'), name) : null,
      h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Email'), email),
      h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Password'), pw), err,
      h('button', { class: 'btn pri', style: { width: '100%', justifyContent: 'center', marginTop: '8px', padding: '11px' } }, setup ? 'Create account' : 'Sign in'))));
    setTimeout(function () { (setup ? name : email).focus(); }, 30);
  }

  // ---------- thumbnails ----------
  var cssInjected = false;
  function injectCSS() { if (cssInjected) return; cssInjected = true; var st = document.createElement('style'); st.textContent = R.CSS; document.head.appendChild(st); }
  function thumb(blocks, theme, cls, onclick) {
    injectCSS();
    var page = h('div', { class: 'frp', style: R.themeVars(theme || {}) });
    page.setAttribute('style', R.themeVars(Object.assign({}, R.DEFAULT_THEME, theme || {})));
    page.innerHTML = R.renderBlocks((blocks || []).slice(0, 5), { mode: 'edit', stepIndex: 0, stepCount: 2, urlFor: function () { return '#'; } });
    var inner = h('div', { class: 'thumb-in' }, page), box = h('div', { class: 'thumb ' + (cls || ''), onclick: onclick }, inner);
    var fit = function () { if (box.clientWidth) inner.style.transform = 'scale(' + (box.clientWidth / 1200) + ')'; };
    if (window.ResizeObserver) new ResizeObserver(fit).observe(box); else setTimeout(fit, 0);
    return box;
  }

  // ---------- dashboard ----------
  function dashboard() {
    var page = shell('Dashboard', 'Your funnels at a glance', [h('a', { class: 'btn pri', href: '#/new' }, '+ New funnel')], h('div', { class: 'empty' }, 'Loading…'));
    Promise.all([api('GET', '/dashboard'), api('GET', '/analytics?days=30'), api('GET', '/funnels')]).then(function (rs) {
      var d = rs[0], a = rs[1], fs = rs[2].funnels, c = d.counts;
      page.innerHTML = '';
      if (!fs.length) {
        page.appendChild(h('div', { class: 'card empty' }, h('div', { class: 'big' }, '🚀'), h('h2', null, 'Build your first funnel'),
          h('p', null, 'Pick a proven format (lead magnet, webinar, quiz, application…) and customise it in the drag-and-drop builder.'),
          h('a', { class: 'btn pri', href: '#/new' }, 'Browse funnel formats')));
        return;
      }
      page.appendChild(h('div', { class: 'grid g4' },
        kpi('Visitors (30d)', UI.num(c.visitors30), 'unique per funnel'),
        kpi('Leads (30d)', UI.num(c.leads30), UI.num(c.leadsToday) + ' today'),
        kpi('Conversion', a.totals.conversion + '%', 'leads ÷ visitors'),
        kpi('Funnels', c.funnels, c.published + ' live')));
      var chart = h('div', { class: 'card', style: { marginTop: '16px' } },
        h('div', { class: 'card-h' }, h('h3', null, 'Last 30 days'), h('div', { class: 'legend' }, h('span', null, h('i', { style: { background: '#a5b4fc' } }), 'Visitors'), h('span', null, h('i', { style: { background: 'var(--pri)' } }), 'Leads'))),
        h('div', { class: 'card-b' }, UI.barChart(a.series.map(function (s) { return { label: s.day.slice(5), a: s.visitors, b: s.leads }; }), { aLabel: 'visitors', bLabel: 'leads' })));
      page.appendChild(chart);
      var recent = h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', null, 'Recent leads'), h('a', { href: '#/leads', class: 'small' }, 'View all →')),
        d.recent.length ? h('table', { class: 'tbl' }, h('tbody', null, d.recent.map(function (l) {
          return h('tr', { class: 'click', onclick: function () { leadDrawer(l.id); } }, h('td', null, h('b', null, l.name || l.email || 'Anonymous'), h('div', { class: 'muted small' }, l.email)), h('td', { class: 'muted small' }, l.funnel_name), h('td', { class: 'muted small', style: { textAlign: 'right' } }, UI.ago(l.created_at)));
        }))) : h('div', { class: 'empty' }, 'No leads yet. Publish a funnel and share the link.'));
      var top = h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', null, 'Funnel performance (30d)'), h('a', { href: '#/analytics', class: 'small' }, 'Analytics →')),
        h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, 'Funnel'), h('th', null, 'Visitors'), h('th', null, 'Leads'), h('th', null, 'Conv.'))),
          h('tbody', null, a.byFunnel.slice(0, 8).map(function (f) {
            return h('tr', { class: 'click', onclick: function () { location.hash = '#/funnels/' + f.id; } }, h('td', null, f.name, ' ', UI.statusPill(f.status)), h('td', null, UI.num(f.visitors)), h('td', null, UI.num(f.leads)), h('td', null, f.conversion + '%'));
          }))));
      page.appendChild(h('div', { class: 'grid g2', style: { marginTop: '16px' } }, recent, top));
    }).catch(fail(page));
  }
  function kpi(k, v, d) { return h('div', { class: 'card kpi' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), h('div', { class: 'd' }, d)); }
  function fail(page) { return function (e) { page.innerHTML = ''; page.appendChild(h('div', { class: 'card empty' }, 'Error: ' + e.message)); }; }

  // ---------- funnels list ----------
  function funnels() {
    var q = h('input', { class: 'inp', placeholder: 'Search funnels…', style: { width: '240px' } });
    var page = shell('Funnels', 'Every funnel you have built', [q, h('button', { class: 'btn', onclick: importFunnel }, '⇪ Import funnel'), h('button', { class: 'btn', onclick: aiWriter }, '✨ Write with AI'), h('a', { class: 'btn pri', href: '#/new' }, '+ New funnel')], h('div', { class: 'empty' }, 'Loading…'));
    api('GET', '/funnels').then(function (r) {
      function draw() {
        page.innerHTML = '';
        var list = r.funnels.filter(function (f) { return !q.value || f.name.toLowerCase().indexOf(q.value.toLowerCase()) > -1; });
        if (!r.funnels.length) return page.appendChild(h('div', { class: 'card empty' }, h('div', { class: 'big' }, '⛛'), h('p', null, 'No funnels yet.'), h('a', { class: 'btn pri', href: '#/new' }, 'Create a funnel')));
        page.appendChild(h('div', { class: 'fcards' }, list.map(funnelCard)));
      }
      q.oninput = draw; draw();
    }).catch(fail(page));
  }
  function funnelCard(f) {
    var url = location.origin + '/f/' + f.slug;
    return h('div', { class: 'card fcard' },
      h('div', { style: { position: 'relative' } }, thumbFor(f), h('div', { style: { position: 'absolute', top: '10px', right: '10px' } }, UI.statusPill(f.status))),
      h('div', { class: 'body' }, h('div', { class: 'nm' }, f.name),
        h('div', { class: 'muted small' }, f.step_count + ' pages · updated ' + UI.ago(f.updated_at), f.expires_at ? (new Date(f.expires_at) < new Date() ? h('span', { class: 'pill bad', style: { marginLeft: '6px' } }, 'Expired') : h('span', { class: 'pill', style: { marginLeft: '6px' } }, 'Ends ' + new Date(f.expires_at).toLocaleDateString())) : null),
        h('div', { class: 'meta' }, h('span', null, h('b', null, UI.num(f.stats.visitors)), ' visitors'), h('span', null, h('b', null, UI.num(f.stats.leads)), ' leads'), h('span', null, h('b', null, f.stats.conversion + '%'), ' conv.'))),
      h('div', { class: 'acts' },
        h('a', { class: 'btn sm pri', href: '#/funnels/' + f.id }, '⛛ Open flow'),
        h('a', { class: 'btn sm', href: '#/builder/' + f.id }, '✎ Edit pages'),
        h('div', { class: 'grow' }),
        f.status === 'published' ? h('button', { class: 'btn sm ghost', title: 'Copy public link', onclick: function () { UI.copy(url); } }, '🔗') : null,
        h('a', { class: 'btn sm ghost', title: 'Preview', href: url + '?preview=1', target: '_blank' }, '👁')));
  }
  var thumbCache = {};
  function thumbFor(f) {
    var holder = h('div', { onclick: function () { location.hash = '#/funnels/' + f.id; } }, h('div', { class: 'thumb' }));
    var key = f.id + ':' + f.updated_at;
    function put(fx) { holder.innerHTML = ''; holder.appendChild(thumb(fx.steps[0] && fx.steps[0].blocks, fx.theme)); }
    if (thumbCache[key]) put(thumbCache[key]);
    else api('GET', '/funnels/' + f.id).then(function (r) { thumbCache[key] = r.funnel; put(r.funnel); });
    return holder;
  }

  // ---------- format gallery ----------
  function formats() {
    var page = shell('Funnel formats', 'Start from a proven, multi-step funnel. Everything is editable afterwards.', [h('button', { class: 'btn pri', onclick: aiWriter }, '✨ Write one with AI')], h('div', { class: 'empty' }, 'Loading…'));
    api('GET', '/formats').then(function (r) {
      var cat = 'All', cats = ['All'];
      r.formats.forEach(function (f) { if (cats.indexOf(f.category) < 0) cats.push(f.category); });
      function draw() {
        page.innerHTML = '';
        page.appendChild(h('div', { class: 'cats' }, cats.map(function (c) { return h('button', { class: c === cat ? 'on' : '', onclick: function () { cat = c; draw(); } }, c); })));
        page.appendChild(h('div', { class: 'fcards' }, r.formats.filter(function (f) { return cat === 'All' || f.category === cat; }).map(function (f) {
          return h('div', { class: 'card fcard fmt' },
            h('div', { style: { position: 'relative' } }, thumb(f.preview.blocks, f.theme, 'lg', function () { previewFormat(f); }), h('div', { class: 'badge' }, f.icon)),
            h('div', { class: 'body' }, h('div', { class: 'row' }, h('div', { class: 'nm grow' }, f.name), h('span', { class: 'pill' }, f.category)),
              h('div', { class: 'muted' }, f.description),
              h('div', { class: 'flow', style: { marginTop: '4px' } }, f.steps.map(function (s, i) { return [i ? '→' : null, h('span', null, s.name)]; }))),
            h('div', { class: 'acts' }, h('button', { class: 'btn sm ghost', onclick: function () { previewFormat(f); } }, '👁 Preview'), h('div', { class: 'grow' }),
              h('button', { class: 'btn sm pri', onclick: function () { createFromFormat(f); } }, 'Use this format →')));
        })));
      }
      draw();
    }).catch(fail(page));
  }
  function previewFormat(f) {
    var body = h('div', null, h('p', { class: 'muted', style: { marginTop: 0 } }, f.description), h('div', { class: 'flow', style: { marginBottom: '14px' } }, f.steps.map(function (s, i) { return [i ? '→' : null, h('span', null, (i + 1) + '. ' + s.name)]; })),
      h('div', { style: { border: '1px solid var(--line)', borderRadius: '10px', overflow: 'hidden', maxHeight: '60vh', overflowY: 'auto' } }, (function () {
        injectCSS();
        var p = h('div', { class: 'frp' }); p.setAttribute('style', R.themeVars(Object.assign({}, R.DEFAULT_THEME, f.theme)));
        p.innerHTML = R.renderBlocks(f.preview.blocks, { mode: 'edit', stepIndex: 0, stepCount: f.steps.length, urlFor: function () { return '#'; } });
        p.style.pointerEvents = 'none'; return p;
      })()));
    UI.modal(f.icon + ' ' + f.name, body, { wide: true, actions: [{ label: 'Close' }, { label: 'Use this format →', cls: 'pri', onClick: function (close) { close(); createFromFormat(f); } }] });
  }
  // Funnelr-style create flow: name → style (colours + fonts) → create
  function createFromFormat(f) {
    api('GET', '/formats').then(function (meta) {
      var styles = [{ id: '', name: 'Format default', theme: Object.assign({}, R.DEFAULT_THEME, f.theme) }].concat(meta.styles || []);
      var pick = '', name = h('input', { class: 'inp', value: f.id === 'blank' ? 'My funnel' : f.name });
      var grid = h('div', { class: 'styles' }), prev = h('div', { style: { border: '1px solid var(--line)', borderRadius: '10px', overflow: 'hidden', maxHeight: '38vh', overflowY: 'auto', marginTop: '14px' } });
      function draw() {
        grid.innerHTML = '';
        styles.forEach(function (st) {
          var t = Object.assign({}, R.DEFAULT_THEME, f.theme, st.theme);
          grid.appendChild(h('button', { class: 'style-opt' + (st.id === pick ? ' on' : ''), onclick: function () { pick = st.id; draw(); } },
            h('div', { class: 'sw' }, [t.primary, t.bg, t.surface, t.text].map(function (c) { return h('i', { style: { background: c } }); })),
            h('b', null, st.name), h('small', null, t.headingFont)));
        });
        injectCSS(); prev.innerHTML = '';
        var p = h('div', { class: 'frp' }), t = Object.assign({}, R.DEFAULT_THEME, f.theme, (styles.find(function (x) { return x.id === pick; }) || {}).theme);
        p.setAttribute('style', R.themeVars(t)); loadFontsFor(t);
        p.innerHTML = R.renderBlocks(f.preview.blocks.slice(0, 3), { mode: 'edit', stepIndex: 0, stepCount: f.steps.length, urlFor: function () { return '#'; } });
        p.style.pointerEvents = 'none'; prev.appendChild(p);
      }
      draw();
      UI.modal('Create: ' + f.name, h('div', null, h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Funnel name'), name),
        h('label', { class: 'lbl' }, 'Choose a style'), grid, prev, h('div', { class: 'help' }, 'You can change colours and fonts later in the page editor\'s Theme tab.')), {
        wide: true,
        actions: [{ label: 'Cancel' }, { label: 'Create funnel', cls: 'pri', onClick: function (close) {
          api('POST', '/funnels', { name: name.value || f.name, format: f.id, style: pick || undefined }).then(function (r) { close(); UI.toast('Funnel created'); location.hash = '#/funnels/' + r.funnel.id; }).catch(function (e) { UI.toast(e.message, true); });
        } }]
      });
    });
  }
  function loadFontsFor(t) {
    var href = R.fontLink(t).match(/rel="stylesheet" href="([^"]+)"/);
    if (href && !document.querySelector('link[href="' + href[1] + '"]')) document.head.appendChild(h('link', { rel: 'stylesheet', href: href[1].replace(/&amp;/g, '&') }));
  }
  function importFunnel() {
    var inp = h('input', { type: 'file', accept: '.json,application/json' });
    inp.onchange = function () {
      var file = inp.files[0]; if (!file) return;
      file.text().then(function (txt) {
        var data; try { data = JSON.parse(txt); } catch (e) { throw new Error('That file is not valid JSON'); }
        return api('POST', '/funnels/import', { data: data });
      }).then(function (r) { UI.toast('Funnel imported as a draft'); location.hash = '#/funnels/' + r.funnel.id; }).catch(function (e) { UI.toast(e.message, true); });
    };
    inp.click();
  }

  // ---------- funnel overview ----------
  function funnelOverview(id) {
    var page = shell('Funnel', '', [], h('div', { class: 'empty' }, 'Loading…'));
    Promise.all([api('GET', '/funnels/' + id), api('GET', '/analytics?days=30&funnelId=' + id)]).then(function (rs) {
      var f = rs[0].funnel, a = rs[1], url = location.origin + '/f/' + f.slug;
      var acts = [
        h('a', { class: 'btn', href: url + '?preview=1', target: '_blank' }, '👁 Preview'),
        h('a', { class: 'btn', href: '/api/funnels/' + f.id + '/export', download: f.slug + '.funnel.json', title: 'Download this funnel as a file you can import anywhere' }, '⇩ Export'),
        h('button', { class: 'btn', onclick: function () { api('POST', '/funnels/' + f.id + '/duplicate').then(function (r) { UI.toast('Duplicated'); location.hash = '#/funnels/' + r.funnel.id; }); } }, '⧉ Duplicate'),
        h('button', { class: 'btn ' + (f.status === 'published' ? '' : 'ok'), onclick: function () {
          api('PUT', '/funnels/' + f.id, { status: f.status === 'published' ? 'draft' : 'published' }).then(function () { route(); });
        } }, f.status === 'published' ? 'Unpublish' : '🚀 Publish'),
        h('a', { class: 'btn pri', href: '#/builder/' + f.id }, '✎ Edit pages')];
      page = shell(f.name, h('span', null, UI.statusPill(f.status), '  ', f.status === 'published' ? h('a', { href: url, target: '_blank' }, url) : h('span', { class: 'muted' }, 'Draft: publish to make it public at ' + url)), acts, null);
      page.appendChild(h('div', { class: 'grid g4' },
        kpi('Visitors (30d)', UI.num(a.totals.visitors), UI.num(a.totals.views) + ' page views'), kpi('Leads (30d)', UI.num(a.totals.leads), ''),
        kpi('Conversion', a.totals.conversion + '%', 'leads ÷ visitors'), kpi('Pages', f.steps.length, f.format ? 'format: ' + f.format : '')));
      // funnel flow canvas (Start → pages → paths → actions)
      var flowBox = h('div');
      page.appendChild(h('div', { class: 'card', style: { marginTop: '16px' } },
        h('div', { class: 'card-h' }, h('div', null, h('h3', null, 'Funnel flow'), h('div', { class: 'muted small' }, 'Hover a page to edit it. Click a path or action to change where visitors go and what happens when they opt in. Drag the background to pan.')),
          h('a', { class: 'small', href: '#/analytics?funnel=' + f.id }, 'Full analytics →')),
        h('div', { class: 'card-b' }, flowBox)));
      Flow.render(flowBox, f, a.steps, function () { thumbCache = {}; route(); });
      page.appendChild(settingsCard(f));
    }).catch(fail(page));
  }
  function toLocalInput(iso) { var d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }
  function settingsCard(f) {
    var name = h('input', { class: 'inp', value: f.name }), slug = h('input', { class: 'inp', value: f.slug });
    var hook = h('input', { class: 'inp', value: f.webhook_url || '', placeholder: 'https://hooks.zapier.com/…' });
    var exp = h('input', { class: 'inp', type: 'datetime-local', value: f.expires_at ? toLocalInput(f.expires_at) : '' });
    var expUrl = h('input', { class: 'inp', value: f.expired_url || '', placeholder: 'https://… (optional, otherwise shows "This offer has ended")' });
    var head = h('textarea', { class: 'inp', rows: 4, placeholder: '<!-- Meta Pixel, Google Analytics, etc. -->', style: { fontFamily: 'ui-monospace,monospace' } }); head.value = f.head_code || '';
    var body = h('textarea', { class: 'inp', rows: 3, placeholder: '<!-- chat widget, etc. -->', style: { fontFamily: 'ui-monospace,monospace' } }); body.value = f.body_code || '';
    function saveS() {
      api('PUT', '/funnels/' + f.id, { name: name.value, slug: slug.value, webhook_url: hook.value, head_code: head.value, body_code: body.value, expires_at: exp.value ? new Date(exp.value).toISOString() : '', expired_url: expUrl.value })
        .then(function (r) { UI.toast('Settings saved'); if (r.funnel.slug !== slug.value) UI.toast('URL adjusted to /f/' + r.funnel.slug); route(); }).catch(function (e) { UI.toast(e.message, true); });
    }
    return h('div', { class: 'card', style: { marginTop: '16px' } }, h('div', { class: 'card-h' }, h('h3', null, 'Funnel settings'), h('button', { class: 'btn pri sm', onclick: saveS }, 'Save settings')),
      h('div', { class: 'card-b' }, h('div', { class: 'grid g2' },
        h('div', null, h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Funnel name'), name),
          h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Public URL'), h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, h('span', { class: 'muted small' }, location.origin + '/f/'), slug)),
          h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Webhook (Zapier, Make, n8n, your CRM)'), hook,
            h('div', { class: 'help' }, 'Every new or updated lead is POSTed here as JSON.')),
          h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Funnel expiry (optional)'), exp,
            h('div', { class: 'help' }, 'After this date and time the funnel closes for visitors. You can still preview it.')),
          h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'When expired, send visitors to'), expUrl)),
        h('div', null, h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Tracking code in <head> (live pages only)'), head),
          h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Code before </body>'), body))),
        h('div', { class: 'row', style: { borderTop: '1px solid var(--line2)', paddingTop: '14px', marginTop: '4px' } }, h('div', { class: 'grow muted small' }, 'Deleting a funnel removes its pages and analytics. Captured leads are kept.'),
          h('button', { class: 'btn sm danger', onclick: function () {
            UI.confirm('Delete funnel?', 'Permanently delete "' + f.name + '", all its steps and analytics? This cannot be undone. Leads are kept.', 'Delete funnel', true).then(function (ok) {
              if (ok) api('DELETE', '/funnels/' + f.id).then(function () { UI.toast('Funnel deleted'); location.hash = '#/funnels'; });
            });
          } }, 'Delete funnel'))));
  }

  // ---------- leads ----------
  var STATUSES = [['new', 'New', 'pri'], ['contacted', 'Contacted', 'warn'], ['qualified', 'Qualified', ''], ['won', 'Won', 'ok'], ['lost', 'Lost', 'bad']];
  function statusTag(s) { var x = STATUSES.find(function (t) { return t[0] === s; }) || STATUSES[0]; return h('span', { class: 'pill ' + x[2] }, x[1]); }
  function leads() {
    var params = new URLSearchParams(location.hash.split('?')[1] || '');
    var st = { q: '', funnelId: params.get('funnel') || '', status: '', offset: 0, sel: {} };
    var q = h('input', { class: 'inp', placeholder: 'Search name, email, answers…', style: { width: '260px' } });
    var fsel = h('select', { class: 'inp', style: { width: '200px' } }, h('option', { value: '' }, 'All funnels'));
    var ssel = h('select', { class: 'inp', style: { width: '150px' } }, h('option', { value: '' }, 'Any status'), STATUSES.map(function (s) { return h('option', { value: s[0] }, s[1]); }));
    var exp = h('button', { class: 'btn', onclick: function () { location.href = '/api/leads.csv?' + qs(); } }, '⬇ Export CSV');
    var page = shell('Leads', 'Everyone who opted in through your funnels', [exp], null);
    var bar = h('div', { class: 'row', style: { marginBottom: '14px' } }, q, fsel, ssel, h('div', { class: 'grow' }));
    var bulk = h('button', { class: 'btn sm danger hidden', onclick: bulkDelete }, 'Delete selected');
    bar.appendChild(bulk);
    var box = h('div', { class: 'card' }, h('div', { class: 'empty' }, 'Loading…'));
    page.appendChild(bar); page.appendChild(box);
    api('GET', '/funnels').then(function (r) { r.funnels.forEach(function (f) { fsel.appendChild(h('option', { value: f.id }, f.name)); }); fsel.value = st.funnelId; });
    function qs() { var p = new URLSearchParams(); if (st.q) p.set('q', st.q); if (st.funnelId) p.set('funnelId', st.funnelId); if (st.status) p.set('status', st.status); return p.toString(); }
    function load() {
      api('GET', '/leads?' + qs() + '&limit=50&offset=' + st.offset).then(function (r) {
        box.innerHTML = '';
        if (!r.leads.length) { box.appendChild(h('div', { class: 'empty' }, h('div', { class: 'big' }, '☺'), st.q || st.funnelId || st.status ? 'No leads match these filters.' : 'No leads yet. Publish a funnel and share its link to start collecting leads.')); return; }
        var all = h('input', { type: 'checkbox', onchange: function () { r.leads.forEach(function (l) { if (all.checked) st.sel[l.id] = 1; else delete st.sel[l.id]; }); load(); } });
        var tbl = h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', { style: { width: '30px' } }, all), h('th', null, 'Lead'), h('th', null, 'Phone'), h('th', null, 'Funnel'), h('th', null, 'Source'), h('th', null, 'Status'), h('th', null, 'Captured'))),
          h('tbody', null, r.leads.map(function (l) {
            var cb = h('input', { type: 'checkbox', checked: !!st.sel[l.id], onclick: function (e) { e.stopPropagation(); }, onchange: function () { if (cb.checked) st.sel[l.id] = 1; else delete st.sel[l.id]; updBulk(); } });
            return h('tr', { class: 'click', onclick: function () { leadDrawer(l.id, load); } }, h('td', null, cb),
              h('td', null, h('b', null, l.name || '—'), h('div', { class: 'muted small' }, l.email || Object.values(l.data).filter(function (v) { return typeof v === 'string'; })[0] || '')),
              h('td', { class: 'small' }, l.phone || '—'), h('td', { class: 'small' }, l.funnel_name || h('span', { class: 'muted' }, 'deleted funnel')),
              h('td', { class: 'small muted' }, l.utm.utm_source || (l.utm.referrer ? 'referral' : 'direct')),
              h('td', null, statusTag(l.status)), h('td', { class: 'small muted', title: UI.dt(l.created_at) }, UI.ago(l.created_at)));
          })));
        box.appendChild(tbl);
        box.appendChild(h('div', { class: 'row', style: { padding: '10px 14px', borderTop: '1px solid var(--line2)' } }, h('span', { class: 'muted small grow' }, 'Showing ' + (st.offset + 1) + '–' + (st.offset + r.leads.length) + ' of ' + UI.num(r.total)),
          h('button', { class: 'btn sm', disabled: st.offset === 0, onclick: function () { st.offset = Math.max(0, st.offset - 50); load(); } }, '← Prev'),
          h('button', { class: 'btn sm', disabled: st.offset + 50 >= r.total, onclick: function () { st.offset += 50; load(); } }, 'Next →')));
        updBulk();
      }).catch(function (e) { box.innerHTML = ''; box.appendChild(h('div', { class: 'empty' }, e.message)); });
    }
    function updBulk() { var n = Object.keys(st.sel).length; bulk.classList.toggle('hidden', !n); bulk.textContent = 'Delete ' + n + ' selected'; }
    function bulkDelete() {
      var ids = Object.keys(st.sel);
      UI.confirm('Delete leads?', 'Permanently delete ' + ids.length + ' lead(s)? This cannot be undone.', 'Delete', true).then(function (ok) {
        if (ok) api('POST', '/leads/bulk-delete', { ids: ids }).then(function () { st.sel = {}; UI.toast('Deleted'); load(); });
      });
    }
    q.oninput = UI.debounce(function () { st.q = q.value.trim(); st.offset = 0; load(); }, 250);
    fsel.onchange = function () { st.funnelId = fsel.value; st.offset = 0; load(); };
    ssel.onchange = function () { st.status = ssel.value; st.offset = 0; load(); };
    load();
  }
  function leadDrawer(id, onChange) {
    var bg = h('div', { class: 'drawer-bg', onclick: close }), dr = h('div', { class: 'drawer' });
    function close() { bg.remove(); dr.remove(); }
    document.body.appendChild(bg); document.body.appendChild(dr);
    dr.appendChild(h('div', { class: 'empty' }, 'Loading…'));
    api('GET', '/leads/' + id).then(function (r) {
      var l = r.lead; dr.innerHTML = '';
      var status = h('select', { class: 'inp' }, STATUSES.map(function (s) { return h('option', { value: s[0] }, s[1]); })); status.value = l.status;
      var tags = h('input', { class: 'inp', value: l.tags, placeholder: 'hot, webinar, vip' });
      var notes = h('textarea', { class: 'inp', rows: 4, placeholder: 'Call notes, next steps…' }); notes.value = l.notes;
      function saveL() { api('PATCH', '/leads/' + l.id, { status: status.value, tags: tags.value, notes: notes.value }).then(function () { UI.toast('Lead updated'); if (onChange) onChange(); }); }
      var data = Object.keys(l.data).map(function (k) {
        var v = l.data[k];
        if (k === 'quiz_answers' && v && typeof v === 'object') v = Object.keys(v).map(function (q) { return q + ' → ' + v[q]; }).join('\n');
        else if (typeof v === 'object') v = JSON.stringify(v);
        return [h('dt', null, k.replace(/_/g, ' ')), h('dd', { style: { whiteSpace: 'pre-wrap' } }, String(v))];
      });
      var utm = Object.keys(l.utm).map(function (k) { return [h('dt', null, k), h('dd', null, l.utm[k])]; });
      dr.appendChild(h('div', { class: 'modal-h' }, h('div', null, h('h3', null, l.name || l.email || 'Lead #' + l.id), h('div', { class: 'muted small' }, l.email)), h('button', { class: 'x', onclick: close }, '×')));
      dr.appendChild(h('div', { class: 'drawer-b' },
        h('div', { class: 'grid g2' }, h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Status'), status), h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Tags'), tags)),
        h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Notes'), notes),
        h('div', { class: 'row' }, h('button', { class: 'btn pri sm', onclick: saveL }, 'Save'), l.email ? h('a', { class: 'btn sm', href: 'mailto:' + l.email }, '✉ Email') : null, l.phone ? h('a', { class: 'btn sm', href: 'tel:' + l.phone }, '☎ Call') : null,
          h('div', { class: 'grow' }), h('button', { class: 'btn sm danger', onclick: function () {
            UI.confirm('Delete lead?', 'Permanently delete this lead? This cannot be undone.', 'Delete', true).then(function (ok) { if (ok) api('DELETE', '/leads/' + l.id).then(function () { close(); UI.toast('Lead deleted'); if (onChange) onChange(); }); });
          } }, 'Delete')),
        h('div', { class: 'sect-t', style: { marginTop: '22px' } }, 'Submitted answers'), h('dl', { class: 'kv' }, data),
        h('div', { class: 'sect-t', style: { marginTop: '22px' } }, 'Source'), h('dl', { class: 'kv' }, h('dt', null, 'Funnel'), h('dd', null, l.funnel_name || '—'), h('dt', null, 'Last step'), h('dd', null, l.step_name || '—'), h('dt', null, 'Captured'), h('dd', null, UI.dt(l.created_at)), h('dt', null, 'Updated'), h('dd', null, UI.dt(l.updated_at)), utm),
        r.journey.length ? [h('div', { class: 'sect-t', style: { marginTop: '22px' } }, 'Journey'), h('div', { class: 'timeline' }, r.journey.map(function (e) {
          var label = { view: 'Viewed', click: 'Clicked a button on', submit: 'Submitted form on', convert: 'Completed quiz on' }[e.type] || e.type;
          return h('div', null, label, ' ', h('b', null, e.step_name || 'deleted step'), h('span', { class: 'muted small' }, ' · ' + UI.dt(e.created_at)));
        }))] : null));
    });
  }

  // ---------- analytics ----------
  function analytics() {
    var params = new URLSearchParams(location.hash.split('?')[1] || '');
    var fsel = h('select', { class: 'inp', style: { width: '220px' } }, h('option', { value: '' }, 'All funnels'));
    var dsel = h('select', { class: 'inp', style: { width: '140px' } }, [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last year']].map(function (d) { return h('option', { value: d[0] }, d[1]); }));
    dsel.value = params.get('days') || '30';
    var page = shell('Analytics', 'Traffic, opt-ins and step-by-step conversion', [fsel, dsel], null);
    var box = h('div', null, h('div', { class: 'empty' }, 'Loading…')); page.appendChild(box);
    api('GET', '/funnels').then(function (r) { r.funnels.forEach(function (f) { fsel.appendChild(h('option', { value: f.id }, f.name)); }); fsel.value = params.get('funnel') || ''; load(); });
    fsel.onchange = dsel.onchange = load;
    function load() {
      var fid = fsel.value, days = dsel.value;
      api('GET', '/analytics?days=' + days + (fid ? '&funnelId=' + fid : '')).then(function (a) {
        box.innerHTML = '';
        box.appendChild(h('div', { class: 'grid g4' }, kpi('Unique visitors', UI.num(a.totals.visitors), ''), kpi('Page views', UI.num(a.totals.views), ''), kpi('Leads', UI.num(a.totals.leads), ''), kpi('Opt-in rate', a.totals.conversion + '%', 'leads ÷ visitors')));
        box.appendChild(h('div', { class: 'card', style: { marginTop: '16px' } }, h('div', { class: 'card-h' }, h('h3', null, 'Visitors & leads per day'), h('div', { class: 'legend' }, h('span', null, h('i', { style: { background: '#a5b4fc' } }), 'Visitors'), h('span', null, h('i', { style: { background: 'var(--pri)' } }), 'Leads'))),
          h('div', { class: 'card-b' }, UI.barChart(a.series.map(function (s) { return { label: s.day.slice(5), a: s.visitors, b: s.leads }; })))));
        var row = h('div', { class: 'grid g2', style: { marginTop: '16px', gridTemplateColumns: fid ? '2fr 1fr' : '1fr 1fr' } });
        if (fid) {
          var max = Math.max(1, Math.max.apply(null, a.steps.map(function (s) { return s.visitors; })));
          row.appendChild(h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', null, 'Funnel flow')), h('div', { class: 'card-b fun' }, a.steps.map(function (s, i) {
            var prev = a.steps[i - 1], drop = prev && prev.visitors ? Math.round((1 - s.visitors / prev.visitors) * 100) : null;
            return h('div', { class: 'fun-row' }, h('div', null, h('b', null, (i + 1) + '. ' + s.name), h('div', { class: 'muted small' }, s.type)),
              h('div', { class: 'fun-bar' }, h('i', { style: { width: Math.max(2, s.visitors / max * 100) + '%' } }), h('b', null, UI.num(s.visitors) + ' visitors')),
              h('div', { class: 'small' }, h('div', null, h('b', null, s.rate + '%'), ' took action'), s.optins ? h('div', { class: 'muted' }, s.optins + ' form submits') : null, drop != null && drop > 0 ? h('div', { class: 'drop' }, '↓ ' + drop + '% drop-off') : null));
          }))));
        } else {
          row.appendChild(h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', null, 'By funnel')), h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, 'Funnel'), h('th', null, 'Visitors'), h('th', null, 'Leads'), h('th', null, 'Conv.'))),
            h('tbody', null, a.byFunnel.map(function (f) { return h('tr', { class: 'click', onclick: function () { fsel.value = f.id; load(); } }, h('td', null, f.name), h('td', null, UI.num(f.visitors)), h('td', null, UI.num(f.leads)), h('td', null, f.conversion + '%')); })))));
        }
        var tot = a.sources.reduce(function (s, x) { return s + x.n; }, 0) || 1;
        row.appendChild(h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', null, 'Lead sources')), h('div', { class: 'card-b fun' }, a.sources.length ? a.sources.map(function (s) {
          return h('div', null, h('div', { class: 'row small' }, h('b', { class: 'grow' }, s.src), h('span', null, s.n + ' · ' + Math.round(s.n / tot * 100) + '%')), h('div', { class: 'fun-bar', style: { height: '8px', marginTop: '4px' } }, h('i', { style: { width: (s.n / tot * 100) + '%' } })));
        }) : h('div', { class: 'muted' }, 'Add ?utm_source=facebook (etc.) to your funnel links to see sources here.'))));
        box.appendChild(row);
      }).catch(function (e) { box.innerHTML = ''; box.appendChild(h('div', { class: 'card empty' }, e.message)); });
    }
  }

  // ---------- settings ----------
  function settings() {
    var cur = h('input', { class: 'inp', type: 'password', autocomplete: 'current-password' }), nx = h('input', { class: 'inp', type: 'password', autocomplete: 'new-password' });
    var page = shell('Settings', 'Account', [], null);
    page.appendChild(h('div', { class: 'grid g2' },
      h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', null, 'Change password')), h('div', { class: 'card-b' },
        h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Current password'), cur), h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'New password'), nx),
        h('button', { class: 'btn pri', onclick: function () { api('POST', '/auth/password', { current: cur.value, next: nx.value }).then(function () { cur.value = nx.value = ''; UI.toast('Password changed'); }).catch(function (e) { UI.toast(e.message, true); }); } }, 'Update password'))),
      h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('h3', null, 'Signed in as')), h('div', { class: 'card-b' }, h('p', { style: { marginTop: 0 } }, h('b', null, me.name || me.email), h('br'), h('span', { class: 'muted' }, me.email)),
        h('p', { class: 'muted small' }, 'Public funnels are served at ', h('code', null, location.origin + '/f/<funnel>/<step>'), '. Put the app behind your own domain with any reverse proxy (Caddy, Nginx, Cloudflare).'),
        h('button', { class: 'btn', onclick: logout }, 'Sign out')))));
    // AI page writer
    var aiCard = h('div', { class: 'card', style: { marginTop: '16px' } }, h('div', { class: 'card-h' }, h('h3', null, '✨ AI page writer')), h('div', { class: 'card-b' }, 'Loading…'));
    page.appendChild(aiCard);
    api('GET', '/ai/settings').then(function (st) {
      var key = h('input', { class: 'inp', type: 'password', autocomplete: 'off', placeholder: st.hasKey ? 'Saved (' + st.keyHint + '). Paste a new key to replace it.' : 'sk-ant-…' });
      var model = h('select', { class: 'inp' }, st.models.map(function (m) { return h('option', { value: m.id }, m.name); })); model.value = st.model;
      var b = aiCard.querySelector('.card-b'); b.innerHTML = '';
      b.appendChild(h('p', { class: 'muted', style: { marginTop: 0 } }, 'Describe a funnel in plain words and Claude writes the pages, copy, paths and tags as a draft for you to review. You pay Anthropic per use: roughly US$0.10–0.20 per funnel on Opus. Get a key at ', h('a', { href: 'https://console.anthropic.com/settings/keys', target: '_blank', rel: 'noopener' }, 'console.anthropic.com'), '.'));
      b.appendChild(h('div', { class: 'grid g2' }, h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Anthropic API key'), key, h('div', { class: 'help' }, 'Stored on your FunnelForge server only. Never shown again in full.')),
        h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Model'), model)));
      b.appendChild(h('div', { class: 'row' },
        h('button', { class: 'btn pri', onclick: function () {
          var body = { model: model.value }; if (key.value.trim()) body.apiKey = key.value.trim();
          api('PUT', '/ai/settings', body).then(function () { key.value = ''; UI.toast('AI settings saved'); settings(); }).catch(function (e) { UI.toast(e.message, true); });
        } }, 'Save'),
        st.hasKey && st.keyHint.indexOf('…') === 0 ? h('button', { class: 'btn ghost danger', onclick: function () { api('PUT', '/ai/settings', { apiKey: '' }).then(function () { UI.toast('Key removed'); settings(); }); } }, 'Remove key') : null));
    }).catch(fail(aiCard));
  }

  // ---------- AI funnel writer ----------
  function aiWriter() {
    Promise.all([api('GET', '/ai/settings'), api('GET', '/formats')]).then(function (rs) {
      var st = rs[0], styles = rs[1].styles || [];
      if (!st.hasKey) {
        return UI.modal('✨ Write a funnel with AI', h('p', { style: { margin: 0 } }, 'Add your Anthropic API key in Settings first. It takes a minute, and you pay Anthropic only for what you use (cents per funnel).'), {
          actions: [{ label: 'Cancel' }, { label: 'Open Settings', cls: 'pri', onClick: function (close) { close(); location.hash = '#/settings'; } }] });
      }
      var brief = h('textarea', { class: 'inp', rows: 9, placeholder: 'Example: A webinar funnel called "Rocky at 50: Going the Distance" for fans of the Rocky films. Registration, waiting room, live room, late and replay pages. Offers: two ebooks at $12.99 each on Amazon, a bundle of both books plus 5 bonuses for $19.99 on Payhip, and a free chapter for people not ready to buy. Tag live viewers, late arrivals and replay viewers separately. Warm, cinematic, determined tone.' });
      var style = h('select', { class: 'inp' }, h('option', { value: '' }, 'Let the AI choose colours'), styles.map(function (x) { return h('option', { value: x.id }, x.name); }));
      var model = h('select', { class: 'inp' }, st.models.map(function (m) { return h('option', { value: m.id }, m.name); })); model.value = st.model;
      var status = h('div', { class: 'help' }, 'Include who it is for, what you offer (prices, links), the pages you want and the tone. Everything comes back as a draft: nothing is published.');
      // optional webinar planner: one page of answers that become part of the brief
      var PLAN = [
        ['model', 'How will people buy?', 'select', ['', 'Sell directly: they buy from links on the webinar pages', 'Book a call: a shorter webinar, then they book a call with me', 'Not sure yet: suggest one']],
        ['offer', 'What are you selling?', 'text', 'Course, coaching, book, service, software…'],
        ['result', 'What result does it get people?', 'text', ''],
        ['price', 'What does it cost?', 'text', 'A guess is fine'],
        ['gets', 'What do they get when they buy? (three things, one per line)', 'area', '1.\n2.\n3.'],
        ['who', 'Who exactly is it for?', 'text', 'Who they are and what stage they are at'],
        ['problem', 'What main problem keeps them stuck?', 'text', ''],
        ['tried', 'What have they already tried that did not work?', 'text', ''],
        ['search', 'What would they type into a search bar at midnight?', 'text', ''],
        ['promise', 'Your one-sentence promise', 'text', 'I help ___ get ___ without ___.']
      ];
      var saved = {}; try { saved = JSON.parse(localStorage.getItem('ff-webinar-plan') || '{}'); } catch (e) {}
      var planInputs = {};
      var planFields = PLAN.map(function (q) {
        var el = q[2] === 'select' ? h('select', { class: 'inp' }, q[3].map(function (o) { return h('option', { value: o }, o || 'Choose…'); }))
          : q[2] === 'area' ? h('textarea', { class: 'inp', rows: 3, placeholder: q[3] }) : h('input', { class: 'inp', placeholder: q[3] });
        el.value = saved[q[0]] || ''; planInputs[q[0]] = el;
        return h('div', { class: 'fld' }, h('label', { class: 'lbl' }, q[1]), el);
      });
      var planBox = h('details', { class: 'ai-plan' }, h('summary', null, '🎤 Plan your webinar on one page (optional)'),
        h('div', { class: 'help', style: { margin: '6px 0 10px' } }, 'Messy answers are fine. They are added to your description so the AI builds the title, hook and offer around them. Check: is the promise one result, would your ideal person stop scrolling for it, and can you show it is possible?'),
        h('div', { class: 'grid g2' }, planFields));
      if (Object.keys(saved).some(function (k) { return saved[k]; })) planBox.open = true;
      function planText() {
        var v = {}, out = [];
        PLAN.forEach(function (q) { v[q[0]] = planInputs[q[0]].value.trim(); });
        try { localStorage.setItem('ff-webinar-plan', JSON.stringify(v)); } catch (e) {}
        PLAN.forEach(function (q) { if (v[q[0]]) out.push('- ' + q[1].replace(/ \(.*\)$/, '') + ' ' + v[q[0]].replace(/\n/g, '; ')); });
        return out.length ? '\n\nWebinar plan (my own answers; use these facts, build the title, hook and promise from them):\n' + out.join('\n') : '';
      }
      var m = UI.modal('✨ Write a funnel with AI', h('div', null, h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Describe your funnel'), brief), planBox,
        h('div', { class: 'grid g2' }, h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Style'), style), h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Model'), model)), status), {
        wide: true,
        actions: [{ label: 'Cancel' }, { label: '✨ Write my funnel', cls: 'pri', onClick: function () {
          var btn = m.el.querySelector('.modal-f .pri'); btn.disabled = true; btn.textContent = 'Writing… (about a minute)';
          status.textContent = 'Claude is planning the pages, writing the copy and wiring up the paths…';
          api('POST', '/ai/funnel', { brief: (brief.value.trim() || 'A webinar funnel.') + planText(), style: style.value || undefined, model: model.value }).then(function (r) {
            m.close(); UI.toast('Draft funnel written. Review every page before publishing.'); location.hash = '#/funnels/' + r.funnel.id;
          }).catch(function (e) { btn.disabled = false; btn.textContent = '✨ Write my funnel'; status.textContent = e.message; UI.toast(e.message, true); });
          return false;
        } }]
      });
    }).catch(function (e) { UI.toast(e.message, true); });
  }

  // ---------- router ----------
  function boot() {
    return api('GET', '/auth/state').then(function (s) { me = s.user; return s; });
  }
  var leavingBuilder = Promise.resolve();
  function route() {
    var hash = location.hash || '#/', path = hash.split('?')[0], parts = path.slice(2).split('/');
    Array.prototype.forEach.call(document.querySelectorAll('.drawer,.drawer-bg,.modal-bg'), function (x) { x.remove(); });
    if (Builder.isOpen() && parts[0] !== 'builder') leavingBuilder = Builder.unmount();
    leavingBuilder.then(function () {
      if (!me) {
        return boot().then(function (s) {
          if (s.setupNeeded) return authScreen(true);
          if (!s.user) return authScreen(false);
          route();
        });
      }
      window.scrollTo(0, 0);
      switch (parts[0]) {
        case '': return dashboard();
        case 'login': case 'setup': location.hash = '#/'; return;
        case 'funnels': return parts[1] ? funnelOverview(+parts[1]) : funnels();
        case 'new': return formats();
        case 'builder':
          if (Builder.isOpen()) return; // step switches are handled inside the builder
          return Builder.mount(root, +parts[1], parts[2] ? +parts[2] : null);
        case 'leads': return leads();
        case 'analytics': return analytics();
        case 'settings': return settings();
        default: location.hash = '#/';
      }
    });
  }
  window.addEventListener('hashchange', function () {
    // login screen sets me=null; force re-check
    if (location.hash === '#/login') me = null;
    route();
  });
  route();
})();
