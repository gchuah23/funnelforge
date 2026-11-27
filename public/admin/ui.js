/* Small UI toolkit shared by the admin screens */
(function () {
  'use strict';
  function h(tag, attrs) {
    var el = document.createElement(tag);
    var kids = Array.prototype.slice.call(arguments, 2);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    (function add(list) {
      list.forEach(function (c) {
        if (c == null || c === false) return;
        if (Array.isArray(c)) return add(c);
        el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
      });
    })(kids);
    return el;
  }
  function api(method, url, body) {
    return fetch('/api' + url, {
      method: method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && url.indexOf('/auth/') !== 0) { location.hash = '#/login'; }
        if (!r.ok) throw new Error(j.error || ('Request failed (' + r.status + ')'));
        return j;
      });
    });
  }
  function toast(msg, err) {
    var t = h('div', { class: 'toast' + (err ? ' err' : '') }, msg);
    document.getElementById('toasts').appendChild(t);
    setTimeout(function () { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(function () { t.remove(); }, 300); }, err ? 5000 : 2600);
  }
  function modal(title, body, opts) {
    opts = opts || {};
    var bg = h('div', { class: 'modal-bg' });
    function close() { bg.remove(); document.removeEventListener('keydown', esc); if (opts.onClose) opts.onClose(); }
    function esc(e) { if (e.key === 'Escape') close(); }
    var foot = opts.actions ? h('div', { class: 'modal-f' }, opts.actions.map(function (a) {
      return h('button', { class: 'btn ' + (a.cls || ''), onclick: function () { if (a.onClick) { var r = a.onClick(close); if (r !== false) { /* handled */ } } else close(); } }, a.label);
    })) : null;
    var m = h('div', { class: 'modal' + (opts.wide ? ' wide' : '') },
      h('div', { class: 'modal-h' }, h('h3', null, title), h('button', { class: 'x', onclick: close, 'aria-label': 'Close' }, '×')),
      h('div', { class: 'modal-b' }, body), foot);
    bg.appendChild(m);
    bg.addEventListener('mousedown', function (e) { if (e.target === bg) close(); });
    document.addEventListener('keydown', esc);
    document.body.appendChild(bg);
    var f = m.querySelector('input,select,textarea'); if (f) setTimeout(function () { f.focus(); }, 30);
    return { close: close, el: m };
  }
  function confirmBox(title, text, okLabel, danger) {
    return new Promise(function (res) {
      var done = false;
      modal(title, h('p', { style: { margin: 0 } }, text), {
        onClose: function () { if (!done) res(false); },
        actions: [{ label: 'Cancel' }, { label: okLabel || 'Confirm', cls: danger ? 'pri danger' : 'pri', onClick: function (close) { done = true; res(true); close(); } }]
      });
    });
  }
  function prompt(title, label, value, okLabel) {
    return new Promise(function (res) {
      var inp = h('input', { class: 'inp', value: value || '' }), done = false;
      var m = modal(title, h('div', null, h('label', { class: 'lbl' }, label), inp), {
        onClose: function () { if (!done) res(null); },
        actions: [{ label: 'Cancel' }, { label: okLabel || 'Save', cls: 'pri', onClick: function (close) { done = true; res(inp.value.trim()); close(); } }]
      });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { done = true; res(inp.value.trim()); m.close(); } });
    });
  }
  function ago(iso) {
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    if (s < 86400 * 7) return Math.floor(s / 86400) + 'd ago';
    return new Date(iso).toLocaleDateString();
  }
  function dt(iso) { return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); }
  function num(n) { return (n || 0).toLocaleString(); }
  function debounce(fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; }
  function readFile(file) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(file); });
  }
  function copy(text) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Link copied'); }, function () { window.prompt('Copy this link', text); });
  }
  function statusPill(s) { return h('span', { class: 'pill ' + (s === 'published' ? 'ok' : 'warn') }, h('span', { class: 'dot' }), s === 'published' ? 'Live' : 'Draft'); }

  // simple SVG bar chart: data [{label, a, b}]
  function barChart(data, opts) {
    opts = opts || {};
    var W = 800, H = 220, P = { l: 34, r: 8, t: 10, b: 24 };
    var max = Math.max(1, Math.max.apply(null, data.map(function (d) { return Math.max(d.a || 0, d.b || 0); })));
    var step = Math.max(1, Math.pow(10, Math.floor(Math.log10(max)))); var top = Math.ceil(max / step) * step;
    if (top / step < 3 && step >= 2) { step /= 2; top = Math.ceil(max / step) * step; }
    if (top < 4) { top = 4; step = 1; }
    var cw = (W - P.l - P.r) / data.length, bw = Math.max(2, Math.min(18, cw * 0.36));
    var y = function (v) { return P.t + (H - P.t - P.b) * (1 - v / top); };
    var s = '';
    for (var v = 0; v <= top + 1e-9; v += step) s += '<line class="gl" x1="' + P.l + '" x2="' + (W - P.r) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (P.l - 6) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + Math.round(v) + '</text>';
    data.forEach(function (d, i) {
      var x = P.l + i * cw + cw / 2;
      s += '<rect class="bar2" x="' + (x - bw - 1) + '" y="' + y(d.a) + '" width="' + bw + '" height="' + (H - P.b - y(d.a)) + '" rx="2"><title>' + d.label + ': ' + d.a + ' ' + (opts.aLabel || '') + '</title></rect>';
      s += '<rect class="bar" x="' + (x + 1) + '" y="' + y(d.b) + '" width="' + bw + '" height="' + (H - P.b - y(d.b)) + '" rx="2"><title>' + d.label + ': ' + d.b + ' ' + (opts.bLabel || '') + '</title></rect>';
      var every = Math.ceil(data.length / 10);
      if (i % every === 0) s += '<text x="' + x + '" y="' + (H - 6) + '" text-anchor="middle">' + d.label + '</text>';
    });
    var el = document.createElement('div');
    el.innerHTML = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' + s + '</svg>';
    return el.firstChild;
  }

  window.UI = { h: h, api: api, toast: toast, modal: modal, confirm: confirmBox, prompt: prompt, ago: ago, dt: dt, num: num, debounce: debounce, readFile: readFile, copy: copy, statusPill: statusPill, barChart: barChart };
})();
