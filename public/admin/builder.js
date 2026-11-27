/* Drag-and-drop funnel page builder */
(function () {
  'use strict';
  var h = UI.h, api = UI.api, R = window.FunnelRender, BLOCKS = R.BLOCKS;
  var S = null; // builder state

  function injectCSS() {
    if (document.getElementById('fr-css')) return;
    var st = document.createElement('style'); st.id = 'fr-css'; st.textContent = R.CSS; document.head.appendChild(st);
  }
  function loadFonts(theme) {
    var id = 'fr-fonts', old = document.getElementById(id), html = R.fontLink(theme);
    var wrap = document.createElement('div'); wrap.innerHTML = html;
    var link = wrap.querySelector('link[rel=stylesheet]');
    if (!link) return;
    if (old && old.href === link.href) return;
    if (old) old.remove();
    link.id = id; document.head.appendChild(link);
  }

  // ---------- history ----------
  function snapshot() { return JSON.stringify(S.blocks); }
  var lastPush = 0;
  function pushHistory(force) {
    var t = Date.now();
    if (!force && t - lastPush < 700) { lastPush = t; return; }
    lastPush = t;
    S.undo.push(snapshot()); if (S.undo.length > 80) S.undo.shift();
    S.redo = [];
  }
  function undo() { if (!S.undo.length) return; S.redo.push(snapshot()); S.blocks = JSON.parse(S.undo.pop()); afterChange(true); }
  function redo() { if (!S.redo.length) return; S.undo.push(snapshot()); S.blocks = JSON.parse(S.redo.pop()); afterChange(true); }

  // ---------- saving ----------
  function setSave(txt) { if (S && S.ui.save) S.ui.save.textContent = txt; }
  var saveTimer = null;
  function scheduleSave() { S.dirty = true; setSave('Unsaved…'); clearTimeout(saveTimer); saveTimer = setTimeout(save, 900); }
  function save() {
    clearTimeout(saveTimer);
    if (!S || !S.dirty) return Promise.resolve();
    var st = S, payload = { blocks: st.blocks };
    st.dirty = false; setSave('Saving…');
    return api('PUT', '/steps/' + st.step.id, payload).then(function (r) {
      st.step.updated_at = r.step.updated_at;
      var i = st.funnel.steps.findIndex(function (s) { return s.id === st.step.id; }); if (i > -1) st.funnel.steps[i].blocks = r.step.blocks;
      if (S === st) setSave(st.dirty ? 'Unsaved…' : 'All changes saved');
    }).catch(function (e) { st.dirty = true; setSave('Save failed'); UI.toast('Save failed: ' + e.message, true); });
  }

  // ---------- canvas ----------
  function ctx() {
    var idx = S.funnel.steps.findIndex(function (s) { return s.id === S.step.id; });
    return { mode: 'edit', stepIndex: idx, stepCount: S.funnel.steps.length, urlFor: function () { return '#'; } };
  }
  function renderCanvas() {
    var page = S.ui.page;
    page.setAttribute('style', R.themeVars(S.funnel.theme));
    loadFonts(Object.assign({}, R.DEFAULT_THEME, S.funnel.theme));
    if (!S.blocks.length) {
      page.innerHTML = '<div class="canvas-empty"><div style="font-size:34px">⬇</div><b>Drag blocks here</b><br>or click a block in the left panel to add it.</div>';
    } else page.innerHTML = R.renderBlocks(S.blocks, ctx());
    Array.prototype.forEach.call(page.querySelectorAll('[data-block-id]'), function (el) { el.setAttribute('draggable', 'true'); });
    decorateSelection();
  }
  function decorateSelection() {
    var page = S.ui.page;
    Array.prototype.forEach.call(page.querySelectorAll('.btool,.btag'), function (x) { x.remove(); });
    Array.prototype.forEach.call(page.querySelectorAll('.sel'), function (x) { x.classList.remove('sel'); });
    if (!S.sel) return;
    var el = page.querySelector('[data-block-id="' + S.sel + '"]'); if (!el) return;
    el.classList.add('sel');
    var b = findBlock(S.sel);
    el.appendChild(h('div', { class: 'btag' }, BLOCKS[b.type].label));
    el.appendChild(h('div', { class: 'btool' },
      h('button', { title: 'Move up', onclick: stop(function () { moveBlock(S.sel, -1); }) }, '↑'),
      h('button', { title: 'Move down', onclick: stop(function () { moveBlock(S.sel, 1); }) }, '↓'),
      h('button', { title: 'Duplicate (Ctrl+D)', onclick: stop(function () { duplicateBlock(S.sel); }) }, '⧉'),
      h('button', { title: 'Delete (Del)', onclick: stop(function () { deleteBlock(S.sel); }) }, '🗑')
    ));
  }
  function stop(fn) { return function (e) { e.stopPropagation(); e.preventDefault(); fn(); }; }
  function findBlock(id) { return S.blocks.find(function (b) { return b.id === id; }); }
  function idxOf(id) { return S.blocks.findIndex(function (b) { return b.id === id; }); }

  function afterChange(skipHistory) {
    renderCanvas(); renderProps(); scheduleSave();
  }
  function addBlock(type, at) {
    pushHistory(true);
    var b = R.makeBlock(type);
    if (at == null) { var si = S.sel ? idxOf(S.sel) : -1; at = si > -1 ? si + 1 : S.blocks.length; }
    S.blocks.splice(at, 0, b); S.sel = b.id; S.rtab = 'block';
    afterChange();
    setTimeout(function () { var el = S.ui.page.querySelector('[data-block-id="' + b.id + '"]'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 30);
  }
  function moveBlock(id, d) {
    var i = idxOf(id), j = i + d; if (i < 0 || j < 0 || j >= S.blocks.length) return;
    pushHistory(true); var b = S.blocks.splice(i, 1)[0]; S.blocks.splice(j, 0, b); afterChange();
  }
  function moveTo(id, at) {
    var i = idxOf(id); if (i < 0) return; if (at > i) at--; if (at === i) return;
    pushHistory(true); var b = S.blocks.splice(i, 1)[0]; S.blocks.splice(at, 0, b); afterChange();
  }
  function duplicateBlock(id) {
    var i = idxOf(id); if (i < 0) return;
    pushHistory(true); var c = R.clone(S.blocks[i]); c.id = R.uid(); S.blocks.splice(i + 1, 0, c); S.sel = c.id; afterChange();
  }
  function deleteBlock(id) {
    var i = idxOf(id); if (i < 0) return;
    pushHistory(true); S.blocks.splice(i, 1); S.sel = S.blocks[i] ? S.blocks[i].id : (S.blocks[i - 1] ? S.blocks[i - 1].id : null); afterChange();
    UI.toast('Block deleted · Ctrl+Z to undo');
  }

  // ---------- inline text editing (double-click) ----------
  var INLINE = {
    heading: [['h1,h2,h3', 'text']], text: [['p', 'text']],
    hero: [['h1', 'headline'], ['.fr-sub', 'subheadline'], ['.fr-eyebrow', 'eyebrow'], ['.fr-btn', 'buttonText']],
    button: [['.fr-btn', 'text'], ['.fr-btn-sub', 'sub']], guarantee: [['h3', 'title'], ['p', 'text']],
    checklist: [['.fr-list-t', 'title']], faq: [['h2', 'title']], form: [['.fr-form-title', 'title']]
  };
  function htmlToRich(html) {
    var t = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p)>\s*<(div|p)[^>]*>/gi, '\n')
      .replace(/<(strong|b)>(.*?)<\/(strong|b)>/gi, '**$2**').replace(/<(em|i)>(.*?)<\/(em|i)>/gi, '*$2*')
      .replace(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gi, '[$2]($1)').replace(/<[^>]+>/g, '');
    var ta = document.createElement('textarea'); ta.innerHTML = t; return ta.value.replace(/\u00a0/g, ' ').trim();
  }
  function inlineEdit(e) {
    var sec = e.target.closest('[data-block-id]'); if (!sec) return;
    var b = findBlock(sec.getAttribute('data-block-id')), map = b && INLINE[b.type]; if (!map) return;
    var hit = null;
    map.forEach(function (m) { if (hit) return; var el = e.target.closest(m[0]); if (el && sec.contains(el)) hit = { el: el, key: m[1] }; });
    if (!hit) return;
    e.preventDefault();
    var el = hit.el;
    sec.removeAttribute('draggable');
    el.setAttribute('contenteditable', 'true'); el.style.pointerEvents = 'auto'; el.focus();
    var r = document.createRange(); r.selectNodeContents(el); var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
    function done(commit) {
      el.removeEventListener('blur', onBlur); el.removeEventListener('keydown', onKey2);
      el.removeAttribute('contenteditable');
      if (commit) {
        var val = htmlToRich(el.innerHTML);
        if (val !== b.props[hit.key]) { pushHistory(true); b.props = Object.assign({}, b.props); b.props[hit.key] = val; scheduleSave(); }
      }
      renderCanvas(); renderProps();
    }
    function onBlur() { done(true); }
    function onKey2(ev) { if (ev.key === 'Escape') { ev.preventDefault(); done(false); } else if (ev.key === 'Enter' && !ev.shiftKey && hit.key !== 'text') { ev.preventDefault(); el.blur(); } ev.stopPropagation(); }
    el.addEventListener('blur', onBlur); el.addEventListener('keydown', onKey2);
  }

  // drag & drop
  var drag = null, dropLine = h('div', { class: 'drop-line' });
  function dropIndex(e) {
    var els = Array.prototype.slice.call(S.ui.page.querySelectorAll(':scope > [data-block-id]'));
    for (var i = 0; i < els.length; i++) { var r = els[i].getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) return { i: i, el: els[i] }; }
    return { i: els.length, el: null };
  }
  function bindCanvas() {
    var page = S.ui.page;
    page.addEventListener('click', function (e) {
      var el = e.target.closest('[data-block-id]'); e.preventDefault();
      if (!el) return;
      S.sel = el.getAttribute('data-block-id'); S.rtab = 'block'; decorateSelection(); renderProps();
    });
    page.addEventListener('dblclick', function (e) { inlineEdit(e); });
    page.addEventListener('dragstart', function (e) {
      var el = e.target.closest && e.target.closest('[data-block-id]'); if (!el) return;
      drag = { move: el.getAttribute('data-block-id') }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'move');
      setTimeout(function () { el.style.opacity = '.4'; }, 0);
    });
    page.addEventListener('dragend', function (e) { var el = e.target.closest && e.target.closest('[data-block-id]'); if (el) el.style.opacity = ''; dropLine.remove(); drag = null; });
    S.ui.stage.addEventListener('dragover', function (e) {
      if (!drag) return; e.preventDefault();
      var d = dropIndex(e);
      if (!S.blocks.length) { if (!dropLine.parentNode) page.prepend(dropLine); return; }
      if (d.el) page.insertBefore(dropLine, d.el); else page.appendChild(dropLine);
    });
    S.ui.stage.addEventListener('dragleave', function (e) { if (!S.ui.stage.contains(e.relatedTarget)) dropLine.remove(); });
    S.ui.stage.addEventListener('drop', function (e) {
      if (!drag) return; e.preventDefault();
      dropLine.remove();
      var d = dropIndex(e), dd = drag; drag = null;
      if (dd.add) addBlock(dd.add, d.i); else if (dd.move) moveTo(dd.move, d.i);
    });
  }

  // ---------- left pane ----------
  function renderLeft() {
    var p = S.ui.left; p.innerHTML = '';
    p.appendChild(h('div', { class: 'tabs' },
      h('button', { class: S.ltab === 'blocks' ? 'on' : '', onclick: function () { S.ltab = 'blocks'; renderLeft(); } }, 'Add blocks'),
      h('button', { class: S.ltab === 'steps' ? 'on' : '', onclick: function () { S.ltab = 'steps'; renderLeft(); } }, 'Steps (' + S.funnel.steps.length + ')')));
    if (S.ltab === 'steps') return renderSteps(p);
    var groups = {};
    Object.keys(BLOCKS).forEach(function (k) { var g = BLOCKS[k].group; (groups[g] = groups[g] || []).push(k); });
    var pal = h('div', { class: 'palette', style: { paddingTop: '10px' } });
    ['Layout', 'Basic', 'Capture', 'Content', 'Sales', 'Urgency', 'Media'].forEach(function (g) {
      if (!groups[g]) return;
      pal.appendChild(h('div', { class: 'pal-g' }, g));
      groups[g].forEach(function (k) {
        var it = h('div', { class: 'pal', draggable: 'true', title: 'Drag onto the page or click to add',
          onclick: function () { addBlock(k); },
          ondragstart: function (e) { drag = { add: k }; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/plain', k); },
          ondragend: function () { dropLine.remove(); drag = null; } },
          h('span', { class: 'i' }, BLOCKS[k].icon), BLOCKS[k].label);
        pal.appendChild(it);
      });
    });
    p.appendChild(pal);
  }
  var stepDrag = null;
  function renderSteps(p) {
    var list = h('div', { class: 'steps-list', style: { paddingTop: '10px' } });
    S.funnel.steps.forEach(function (s, i) {
      var it = h('div', { class: 'step-it' + (s.id === S.step.id ? ' on' : ''), draggable: 'true',
        onclick: function () { switchStep(s.id); },
        ondragstart: function (e) { stepDrag = s.id; e.dataTransfer.setData('text/plain', 'step'); },
        ondragover: function (e) { if (stepDrag) { e.preventDefault(); it.classList.add('dragover'); } },
        ondragleave: function () { it.classList.remove('dragover'); },
        ondrop: function (e) {
          e.preventDefault(); it.classList.remove('dragover'); if (!stepDrag || stepDrag === s.id) return;
          var ids = S.funnel.steps.map(function (x) { return x.id; }).filter(function (x) { return x !== stepDrag; });
          ids.splice(ids.indexOf(s.id), 0, stepDrag); stepDrag = null;
          api('POST', '/funnels/' + S.funnel.id + '/reorder', { ids: ids }).then(function (r) { S.funnel.steps = r.funnel.steps; renderLeft(); renderCanvas(); });
        } },
        h('span', { class: 'n' }, i + 1),
        h('div', { class: 't' }, h('div', null, s.name), h('small', null, '/' + s.slug + ' · ' + s.type)),
        h('span', { class: 'grip', title: 'Drag to reorder' }, '⋮⋮'));
      list.appendChild(it);
    });
    p.appendChild(list);
    p.appendChild(h('div', { style: { padding: '0 12px 14px' } }, h('button', { class: 'btn sm', style: { width: '100%', justifyContent: 'center' }, onclick: addStepDialog }, '+ Add page after this one')));
    p.appendChild(h('div', { class: 'help', style: { padding: '0 14px' } }, 'Visitors move through steps in this order. A form or "next step" button sends them to the next one. Drag to reorder.'));
  }
  function addStepDialog() {
    return save().then(function () {
      Flow.addPage(S.funnel, { stepId: S.step.id, pathIndex: 0 }, function (step) {
        api('GET', '/funnels/' + S.funnel.id).then(function (r) { S.funnel = r.funnel; switchStep(step.id, true); });
      });
    });
  }
  function oldAddStepDialog() {
    var tpls = S.stepTemplates || [], name = h('input', { class: 'inp', placeholder: 'e.g. Upsell' }), choice = 'optin';
    var grid = h('div', { class: 'grid g3', style: { marginTop: '12px' } });
    function draw() {
      grid.innerHTML = '';
      tpls.forEach(function (t) {
        grid.appendChild(h('button', { class: 'btn', style: { flexDirection: 'column', height: '64px', justifyContent: 'center', borderColor: choice === t.id ? 'var(--pri)' : '', background: choice === t.id ? 'var(--pri-soft)' : '' },
          onclick: function () { choice = t.id; draw(); } }, t.name));
      });
    }
    draw();
    UI.modal('Add a step', h('div', null, h('label', { class: 'lbl' }, 'Step name (optional)'), name, h('label', { class: 'lbl', style: { marginTop: '14px' } }, 'Start from'), grid), {
      actions: [{ label: 'Cancel' }, { label: 'Add step', cls: 'pri', onClick: function (close) {
        save().then(function () { return api('POST', '/funnels/' + S.funnel.id + '/steps', { name: name.value.trim() || undefined, template: choice, afterId: S.step.id }); })
          .then(function (r) { S.funnel = r.funnel; close(); switchStep(r.step.id, true); UI.toast('Step added'); })
          .catch(function (e) { UI.toast(e.message, true); });
      } }]
    });
  }
  function switchStep(id, force) {
    if (!force && id === S.step.id) return;
    save().then(function () {
      var s = S.funnel.steps.find(function (x) { return x.id === id; }); if (!s) return;
      S.step = s; S.blocks = R.clone(s.blocks || []); S.sel = null; S.undo = []; S.redo = []; S.rtab = 'page';
      history.replaceState(null, '', '#/builder/' + S.funnel.id + '/' + s.id);
      renderTop(); renderLeft(); renderCanvas(); renderProps();
      S.ui.stage.scrollTop = 0;
    });
  }

  // ---------- field editors ----------
  function fieldEditor(f, get, set) {
    var v = get(), wrap = h('div', { class: 'fld' });
    var label = f.kind === 'checkbox' ? null : h('label', { class: 'lbl' }, f.label);
    if (label) wrap.appendChild(label);
    var el;
    switch (f.kind) {
      case 'text': el = h('input', { class: 'inp', value: v == null ? '' : v, oninput: function () { set(el.value); } }); break;
      case 'number': el = h('input', { class: 'inp', type: 'number', value: v == null ? '' : v, oninput: function () { set(el.value === '' ? '' : +el.value); } }); break;
      case 'textarea': el = h('textarea', { class: 'inp', rows: f.key === 'html' ? 8 : 3, oninput: function () { set(el.value); } }); el.value = v == null ? '' : v;
        if (f.key === 'html') el.style.fontFamily = 'ui-monospace,monospace'; break;
      case 'select': el = h('select', { class: 'inp', onchange: function () { set(el.value); } }, f.options.map(function (o) { return h('option', { value: o[0] }, o[1]); })); el.value = v == null ? f.options[0][0] : String(v); break;
      case 'checkbox': el = h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!v, onchange: function (e) { set(e.target.checked); } }), f.label); break;
      case 'color': el = colorEditor(v, set); break;
      case 'image': el = imageEditor(v, set); break;
      case 'action': el = actionEditor(v, set, f.allowMessage, f.allowScore); break;
      case 'list': el = listEditor(f, v || [], set); break;
      case 'fields': el = formFieldsEditor(v || [], set); break;
      default: el = h('div', null, '?');
    }
    wrap.appendChild(el);
    if (f.help) wrap.appendChild(h('div', { class: 'help' }, f.help));
    return wrap;
  }
  function colorEditor(v, set) {
    var txt = h('input', { class: 'inp', value: v || '', placeholder: 'default', oninput: function () { pick.value = /^#[0-9a-f]{6}$/i.test(txt.value) ? txt.value : pick.value; set(txt.value); } });
    var pick = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(v || '') ? v : '#ffffff', oninput: function () { txt.value = pick.value; set(pick.value); } });
    var clear = h('button', { class: 'btn xs ghost', title: 'Reset', onclick: function () { txt.value = ''; set(''); } }, '✕');
    return h('div', { class: 'colr' }, pick, txt, clear);
  }
  function imageEditor(v, set) {
    var prev = h('img', { class: 'img-prev' + (v ? '' : ' hidden'), src: v || '' });
    var url = h('input', { class: 'inp', value: v || '', placeholder: 'https://… or upload', oninput: function () { prev.src = url.value; prev.classList.toggle('hidden', !url.value); set(url.value); } });
    function apply(u) { url.value = u; prev.src = u; prev.classList.toggle('hidden', !u); set(u); }
    var file = h('input', { type: 'file', accept: 'image/*', class: 'hidden', onchange: function () {
      var f = file.files[0]; if (!f) return;
      UI.toast('Uploading…');
      UI.readFile(f).then(function (d) { return api('POST', '/uploads', { data: d, name: f.name }); }).then(function (r) { apply(r.url); UI.toast('Uploaded'); }).catch(function (e) { UI.toast(e.message, true); });
    } });
    return h('div', null, prev, url, h('div', { class: 'row', style: { marginTop: '6px' } },
      h('button', { class: 'btn sm', onclick: function () { file.click(); } }, '⬆ Upload'),
      h('button', { class: 'btn sm', onclick: function () { mediaLibrary(apply); } }, 'Library'), file));
  }
  function mediaLibrary(onPick) {
    api('GET', '/uploads').then(function (r) {
      var g = h('div', { class: 'media-grid' }, r.files.filter(function (f) { return !/\.pdf$/.test(f.url); }).map(function (f) {
        return h('img', { src: f.url, onclick: function () { onPick(f.url); m.close(); } });
      }));
      var m = UI.modal('Media library', r.files.length ? g : h('div', { class: 'empty' }, 'No uploads yet.'), { wide: true });
    });
  }
  function actionEditor(v, set, allowMessage, allowScore) {
    v = Object.assign({ type: 'next' }, v || {});
    var box = h('div');
    function draw() {
      box.innerHTML = '';
      var opts = [['next', 'Follow Path 1 (default)'], ['path', 'Follow a specific path…'], ['step', 'Jump to a page'], ['url', 'Open a URL']];
      if (allowScore) opts.push(['score', 'Route by quiz score (path minimum scores)']);
      if (allowMessage) opts.push(['message', 'Show a message (stay on page)']);
      var sel = h('select', { class: 'inp', onchange: function () { v = { type: sel.value, target: '' }; set(v); draw(); } }, opts.map(function (o) { return h('option', { value: o[0] }, o[1]); }));
      sel.value = v.type; box.appendChild(sel);
      if (v.type === 'step') {
        var ss = h('select', { class: 'inp', style: { marginTop: '6px' }, onchange: function () { v.target = ss.value; set(Object.assign({}, v)); } },
          h('option', { value: '' }, 'Choose step…'), S.funnel.steps.map(function (s) { return h('option', { value: s.slug }, s.name + ' (/' + s.slug + ')'); }));
        ss.value = v.target || ''; box.appendChild(ss);
      }
      var paths = R.getPaths(S.step, S.funnel.steps);
      var slugName = function (slug) { var t = S.funnel.steps.find(function (s) { return s.slug === slug; }); return t ? t.name : 'funnel ends'; };
      if (v.type === 'path') {
        var ps = h('select', { class: 'inp', style: { marginTop: '6px' }, onchange: function () { v.target = +ps.value; set(Object.assign({}, v)); } },
          paths.map(function (p, i) { return h('option', { value: i }, (p.name || 'Path ' + (i + 1)) + ' → ' + slugName(p.target)); }));
        ps.value = String(+v.target || 0); box.appendChild(ps);
        box.appendChild(h('div', { class: 'help' }, 'Add or edit paths in the funnel flow view.'));
      }
      if (v.type === 'score') box.appendChild(h('div', { class: 'help' }, paths.map(function (p) { return (p.name || 'Path') + ': score ≥ ' + (+p.minScore || 0) + ' → ' + slugName(p.target); }).join(' · ')));
      if (v.type === 'url') {
        var u = h('input', { class: 'inp', style: { marginTop: '6px' }, placeholder: 'https://', value: v.target || '', oninput: function () { v.target = u.value; set(Object.assign({}, v)); } });
        box.appendChild(u);
      }
      if (v.type === 'next') {
        var p0 = paths[0];
        box.appendChild(h('div', { class: 'help' }, p0 && p0.target ? '→ ' + slugName(p0.target) : '⚠ Path 1 ends the funnel. Connect a page in the flow view or choose a URL.'));
      }
    }
    draw(); return box;
  }
  function listEditor(f, arr, set) {
    arr = R.clone(arr || []);
    var box = h('div'), open = S.openItem || {};
    function commit() { set(arr.slice()); }
    function draw() {
      box.innerHTML = '';
      arr.forEach(function (item, i) {
        var key = S.sel + ':' + f.key + ':' + i, isOpen = !!open[key];
        var title = item.q || item.title || item.name || item.quote || item.value || ('Item ' + (i + 1));
        var head = h('div', { class: 'li-h', onclick: function () { open[key] = !isOpen; S.openItem = open; draw(); } },
          h('span', null, (isOpen ? '▾ ' : '▸ ') + String(title).slice(0, 40)),
          h('button', { class: 'btn xs ghost', title: 'Up', onclick: stop(function () { if (i > 0) { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); commit(); draw(); } }) }, '↑'),
          h('button', { class: 'btn xs ghost', title: 'Down', onclick: stop(function () { if (i < arr.length - 1) { arr.splice(i + 1, 0, arr.splice(i, 1)[0]); commit(); draw(); } }) }, '↓'),
          h('button', { class: 'btn xs ghost danger', title: 'Remove', onclick: stop(function () { arr.splice(i, 1); commit(); draw(); }) }, '✕'));
        var li = h('div', { class: 'li' }, head);
        if (isOpen) {
          var body = h('div', { class: 'li-b' });
          f.sub.forEach(function (sf) {
            body.appendChild(fieldEditor(sf, function () { return item[sf.key]; }, function (val) { arr[i] = Object.assign({}, arr[i]); arr[i][sf.key] = val; item = arr[i]; commit(); }));
          });
          li.appendChild(body);
        }
        box.appendChild(li);
      });
      box.appendChild(h('button', { class: 'btn sm', onclick: function () { arr.push(R.clone(f.item)); open[S.sel + ':' + f.key + ':' + (arr.length - 1)] = true; S.openItem = open; commit(); draw(); } }, '+ Add'));
    }
    draw(); return box;
  }
  var FIELD_TYPES = [['text', 'Text'], ['email', 'Email'], ['tel', 'Phone'], ['number', 'Number'], ['url', 'Website'], ['date', 'Date'], ['textarea', 'Long text'], ['select', 'Dropdown'], ['radio', 'Multiple choice'], ['checkbox', 'Checkbox / consent'], ['hidden', 'Hidden value']];
  function formFieldsEditor(arr, set) {
    var f = { key: 'fields', item: { name: 'field', label: 'New field', type: 'text', required: false, placeholder: '' }, sub: [
      { key: 'label', label: 'Label', kind: 'text' },
      { key: 'name', label: 'Field key (saved as)', kind: 'text', help: 'Use "name", "email" and "phone" so they appear as lead columns.' },
      { key: 'type', label: 'Type', kind: 'select', options: FIELD_TYPES },
      { key: 'placeholder', label: 'Placeholder (hidden: value)', kind: 'text' },
      { key: 'options', label: 'Options, one per line (dropdown / choice)', kind: 'textarea' },
      { key: 'required', label: 'Required', kind: 'checkbox' }
    ] };
    return listEditor(f, arr, function (v) {
      v.forEach(function (x) { if (!x.name || x.name === 'field') x.name = (x.label || 'field').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'field'; });
      set(v);
    });
  }

  // ---------- right pane ----------
  function renderProps() {
    var p = S.ui.right; p.innerHTML = '';
    var b = S.sel && findBlock(S.sel);
    if (!b && S.rtab === 'block') S.rtab = 'page';
    p.appendChild(h('div', { class: 'tabs' },
      h('button', { class: S.rtab === 'block' ? 'on' : '', disabled: !b, onclick: function () { S.rtab = 'block'; renderProps(); } }, 'Block'),
      h('button', { class: S.rtab === 'page' ? 'on' : '', onclick: function () { S.rtab = 'page'; renderProps(); } }, 'Page'),
      h('button', { class: S.rtab === 'theme' ? 'on' : '', onclick: function () { S.rtab = 'theme'; renderProps(); } }, 'Theme')));
    var box = h('div', { class: 'props' }); p.appendChild(box);
    if (S.rtab === 'block' && b) return blockProps(box, b);
    if (S.rtab === 'theme') return themeProps(box);
    pageProps(box);
  }
  function blockProps(box, b) {
    var def = BLOCKS[b.type];
    var upd = function (bucket, key) {
      return function (val) { pushHistory(); var blk = findBlock(b.id); blk[bucket] = Object.assign({}, blk[bucket]); blk[bucket][key] = val; renderCanvas(); scheduleSave(); };
    };
    box.appendChild(h('h4', null, h('span', { class: 'pill pri' }, def.icon), def.label));
    def.fields.forEach(function (f) { box.appendChild(fieldEditor(f, function () { var v = findBlock(b.id).props[f.key]; return v === undefined ? def.defaults[f.key] : v; }, upd('props', f.key))); });
    var st = h('div', { class: 'sect' }, h('div', { class: 'sect-t' }, 'Section style'));
    R.STYLE_FIELDS.forEach(function (f) { st.appendChild(fieldEditor(f, function () { var v = (findBlock(b.id).style || {})[f.key]; return v === undefined ? def.style[f.key] : v; }, upd('style', f.key))); });
    box.appendChild(st);
    box.appendChild(h('div', { class: 'row', style: { marginTop: '6px' } },
      h('button', { class: 'btn sm', onclick: function () { duplicateBlock(b.id); } }, '⧉ Duplicate'),
      h('button', { class: 'btn sm danger', onclick: function () { deleteBlock(b.id); } }, '🗑 Delete')));
  }
  function stepUpdate(patch) {
    return api('PUT', '/steps/' + S.step.id, patch).then(function (r) {
      Object.assign(S.step, { name: r.step.name, slug: r.step.slug, type: r.step.type, settings: r.step.settings });
      renderTop(); if (S.ltab === 'steps') renderLeft();
      return r;
    }).catch(function (e) { UI.toast(e.message, true); });
  }
  function pageProps(box) {
    var s = S.step, set = s.settings || {};
    var url = location.origin + '/f/' + S.funnel.slug + '/' + s.slug;
    box.appendChild(h('h4', null, 'Step settings'));
    var nm = h('input', { class: 'inp', value: s.name, onchange: function () { stepUpdate({ name: nm.value }); } });
    var sl = h('input', { class: 'inp', value: s.slug, onchange: function () { stepUpdate({ slug: sl.value }).then(function (r) { if (r) sl.value = r.step.slug; renderProps(); }); } });
    var tp = h('select', { class: 'inp', onchange: function () { stepUpdate({ type: tp.value }); } },
      [['optin', 'Opt-in'], ['form', 'Form'], ['webinar', 'Webinar'], ['launch', 'Launch'], ['bridge', 'Bridge'], ['sales', 'Sales'], ['checkout', 'Checkout'], ['upsell', 'Upsell'], ['booking', 'Booking'], ['thankyou', 'Thank you'], ['custom', 'Custom'], ['page', 'Page (legacy)'], ['quiz', 'Quiz (legacy)'], ['application', 'Application (legacy)']].map(function (o) { return h('option', { value: o[0] }, o[1]); }));
    tp.value = s.type;
    box.appendChild(h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Name'), nm));
    box.appendChild(h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'URL path'), sl, h('div', { class: 'help' }, h('a', { href: url + '?preview=1', target: '_blank' }, url))));
    box.appendChild(h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Step type'), tp));
    var seo = h('div', { class: 'sect' }, h('div', { class: 'sect-t' }, 'SEO & sharing'));
    [['seoTitle', 'Page title', 'text'], ['seoDescription', 'Meta description', 'textarea'], ['ogImage', 'Social share image', 'image']].forEach(function (x) {
      seo.appendChild(fieldEditor({ key: x[0], label: x[1], kind: x[2] }, function () { return set[x[0]]; }, UI.debounce(function (v) { var o = {}; o[x[0]] = v; stepUpdate({ settings: o }); }, 600)));
    });
    box.appendChild(seo);
    box.appendChild(h('div', { class: 'sect' }, h('div', { class: 'sect-t' }, 'Step actions'), h('div', { class: 'row' },
      h('button', { class: 'btn sm', onclick: function () {
        save().then(function () { return api('POST', '/steps/' + s.id + '/duplicate'); }).then(function (r) { S.funnel = r.funnel; switchStep(r.step.id, true); UI.toast('Step duplicated'); });
      } }, '⧉ Duplicate step'),
      h('button', { class: 'btn sm danger', onclick: function () {
        UI.confirm('Delete step?', 'Delete "' + s.name + '" and all its blocks? Leads already captured are kept.', 'Delete', true).then(function (ok) {
          if (!ok) return;
          S.dirty = false;
          api('DELETE', '/steps/' + s.id).then(function (r) { S.funnel = r.funnel; switchStep(r.funnel.steps[0].id, true); UI.toast('Step deleted'); }).catch(function (e) { UI.toast(e.message, true); });
        });
      } }, '🗑 Delete step'))));
  }
  var PRESETS = [
    { primary: '#4f46e5', bg: '#ffffff', text: '#1f2937', muted: '#6b7280', surface: '#f3f4ff' },
    { primary: '#059669', bg: '#ffffff', text: '#1f2937', muted: '#6b7280', surface: '#ecfdf5' },
    { primary: '#e11d48', bg: '#ffffff', text: '#18181b', muted: '#71717a', surface: '#fff1f2' },
    { primary: '#f97316', bg: '#fffbf5', text: '#1c1917', muted: '#78716c', surface: '#fff7ed' },
    { primary: '#7c3aed', bg: '#faf9ff', text: '#1e1b4b', muted: '#6b7280', surface: '#f5f3ff' },
    { primary: '#0f766e', bg: '#ffffff', text: '#0f172a', muted: '#64748b', surface: '#f0fdfa' },
    { primary: '#22d3ee', bg: '#0b1020', text: '#e5e7eb', muted: '#94a3b8', surface: '#131a33' },
    { primary: '#facc15', bg: '#111111', text: '#f5f5f5', muted: '#a3a3a3', surface: '#1c1c1c' }
  ];
  var saveTheme = UI.debounce(function () {
    api('PUT', '/funnels/' + S.funnel.id, { theme: S.funnel.theme }).then(function () { setSave('All changes saved'); }).catch(function (e) { UI.toast(e.message, true); });
  }, 600);
  function themeProps(box) {
    var t = S.funnel.theme = Object.assign({}, R.DEFAULT_THEME, S.funnel.theme);
    function set(k) { return function (v) { t[k] = v; renderCanvas(); setSave('Saving…'); saveTheme(); }; }
    box.appendChild(h('h4', null, 'Funnel theme'));
    box.appendChild(h('div', { class: 'help', style: { marginTop: '-6px', marginBottom: '12px' } }, 'Applies to every step in this funnel.'));
    box.appendChild(h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Styles (colours + fonts)'), h('div', { class: 'styles' }, R.STYLES.map(function (st) {
      return h('button', { class: 'style-opt', style: { padding: '8px' }, onclick: function () { Object.assign(t, st.theme); loadFonts(t); renderCanvas(); saveTheme(); renderProps(); } },
        h('div', { class: 'sw' }, [st.theme.primary, st.theme.bg, st.theme.surface].map(function (c) { return h('i', { style: { background: c } }); })), h('b', null, st.name));
    }))));
    box.appendChild(h('div', { class: 'fld' }, h('label', { class: 'lbl' }, 'Colour presets'), h('div', { class: 'swatches' }, PRESETS.map(function (pr) {
      return h('button', { title: pr.primary, style: { background: 'linear-gradient(135deg,' + pr.primary + ' 50%,' + pr.bg + ' 50%)' }, onclick: function () { Object.assign(t, pr); renderCanvas(); saveTheme(); renderProps(); } });
    }))));
    [['primary', 'Brand color'], ['bg', 'Page background'], ['text', 'Text'], ['muted', 'Secondary text'], ['surface', 'Card / tile background']].forEach(function (x) {
      box.appendChild(fieldEditor({ key: x[0], label: x[1], kind: 'color' }, function () { return t[x[0]]; }, set(x[0])));
    });
    var fonts = Object.keys(R.FONTS).map(function (f) { return [f, f]; });
    box.appendChild(fieldEditor({ key: 'headingFont', label: 'Heading font', kind: 'select', options: fonts }, function () { return t.headingFont; }, set('headingFont')));
    box.appendChild(fieldEditor({ key: 'font', label: 'Body font', kind: 'select', options: fonts }, function () { return t.font; }, set('font')));
    box.appendChild(fieldEditor({ key: 'radius', label: 'Corner roundness (px)', kind: 'number' }, function () { return t.radius; }, set('radius')));
  }

  // ---------- top bar ----------
  function renderTop() {
    var f = S.funnel, top = S.ui.top; top.innerHTML = '';
    var live = location.origin + '/f/' + f.slug + '/' + S.step.slug;
    var pub = h('button', { class: 'btn ' + (f.status === 'published' ? '' : 'ok'), onclick: function () {
      save().then(function () { return api('PUT', '/funnels/' + f.id, { status: f.status === 'published' ? 'draft' : 'published' }); })
        .then(function (r) { S.funnel.status = r.funnel.status; renderTop(); UI.toast(r.funnel.status === 'published' ? '🎉 Funnel is live!' : 'Funnel unpublished'); });
    } }, f.status === 'published' ? 'Unpublish' : '🚀 Publish');
    top.appendChild(h('a', { class: 'btn ghost sm', href: '#/funnels/' + f.id, title: 'Back to the funnel flow' }, '← Flow'));
    top.appendChild(h('div', { class: 'fname', title: f.name }, f.name));
    top.appendChild(UI.statusPill(f.status));
    top.appendChild(h('span', { class: 'muted small' }, '/ ' + S.step.name));
    top.appendChild(h('div', { class: 'grow' }));
    var dev = function (d) { return function () { S.device = d; S.ui.canvas.classList.remove('mobile', 'tablet'); if (d !== 'desktop') S.ui.canvas.classList.add(d); renderTop(); }; };
    top.appendChild(h('div', { class: 'seg' },
      h('button', { class: S.device === 'desktop' ? 'on' : '', title: 'Desktop', onclick: dev('desktop') }, '🖥'),
      h('button', { class: S.device === 'tablet' ? 'on' : '', title: 'Tablet', onclick: dev('tablet') }, '▭'),
      h('button', { class: S.device === 'mobile' ? 'on' : '', title: 'Mobile', onclick: dev('mobile') }, '📱')));
    top.appendChild(h('button', { class: 'btn ghost sm', title: 'Undo (Ctrl+Z)', onclick: undo }, '↶'));
    top.appendChild(h('button', { class: 'btn ghost sm', title: 'Redo (Ctrl+Shift+Z)', onclick: redo }, '↷'));
    S.ui.save = h('span', { class: 'save-state' }, S.dirty ? 'Unsaved…' : 'All changes saved');
    top.appendChild(S.ui.save);
    top.appendChild(h('button', { class: 'btn sm', onclick: function () { save().then(function () { window.open(live + '?preview=1', '_blank'); }); } }, '👁 Preview'));
    if (f.status === 'published') top.appendChild(h('button', { class: 'btn sm', title: live, onclick: function () { UI.copy(live); } }, '🔗 Copy link'));
    top.appendChild(pub);
  }

  // ---------- keyboard ----------
  function onKey(e) {
    if (!S) return;
    var typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
    var mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); S.dirty = true; save(); return; }
    if (typing) return;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (mod && e.key.toLowerCase() === 'd' && S.sel) { e.preventDefault(); duplicateBlock(S.sel); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel) { e.preventDefault(); deleteBlock(S.sel); }
    else if (e.key === 'Escape') { S.sel = null; decorateSelection(); renderProps(); }
    else if (e.key === 'ArrowUp' && e.altKey && S.sel) { e.preventDefault(); moveBlock(S.sel, -1); }
    else if (e.key === 'ArrowDown' && e.altKey && S.sel) { e.preventDefault(); moveBlock(S.sel, 1); }
  }
  function onUnload(e) { if (S && S.dirty) { save(); e.preventDefault(); e.returnValue = ''; } }

  // ---------- mount ----------
  function mount(root, funnelId, stepId) {
    injectCSS();
    root.innerHTML = '<div class="empty">Loading builder…</div>';
    return Promise.all([api('GET', '/funnels/' + funnelId), api('GET', '/formats')]).then(function (rs) {
      var f = rs[0].funnel, step = f.steps.find(function (s) { return s.id === +stepId; }) || f.steps[0];
      S = { funnel: f, step: step, blocks: R.clone(step.blocks || []), sel: null, device: 'desktop', ltab: 'blocks', rtab: 'page', undo: [], redo: [], dirty: false, ui: {}, stepTemplates: rs[1].stepTemplates };
      var top = h('div', { class: 'bld-top' }), left = h('div', { class: 'pane l' }), right = h('div', { class: 'pane r' });
      var page = h('main', { class: 'frp' }), canvas = h('div', { class: 'canvas' }, page), stage = h('div', { class: 'stage' }, canvas);
      S.ui = { top: top, left: left, right: right, page: page, canvas: canvas, stage: stage };
      root.innerHTML = '';
      root.appendChild(h('div', { class: 'bld' }, top, h('div', { class: 'bld-body' }, left, stage, right)));
      stage.addEventListener('click', function (e) { if (e.target === stage) { S.sel = null; decorateSelection(); renderProps(); } });
      bindCanvas(); renderTop(); renderLeft(); renderCanvas(); renderProps();
      document.addEventListener('keydown', onKey);
      window.addEventListener('beforeunload', onUnload);
    }).catch(function (e) { root.innerHTML = ''; root.appendChild(h('div', { class: 'empty' }, 'Could not open builder: ' + e.message)); });
  }
  function unmount() {
    if (!S) return Promise.resolve();
    var p = save();
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('beforeunload', onUnload);
    S = null;
    return p;
  }

  window.Builder = { mount: mount, unmount: unmount, isOpen: function () { return !!S; } };
})();
