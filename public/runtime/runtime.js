/* Public funnel runtime: tracking, forms, quizzes, countdowns. No dependencies. */
(function () {
  'use strict';
  var C = window.__FUNNEL__ || {};
  var LS = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  var vid = LS.get('fr_vid');
  if (!vid) { vid = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); LS.set('fr_vid', vid); }

  // UTM / attribution: capture on first page of the funnel, keep for the session
  var qs = new URLSearchParams(location.search), utmKey = 'fr_utm_' + C.funnelId;
  var utm = {};
  try { utm = JSON.parse(sessionStorage.getItem(utmKey) || '{}'); } catch (e) {}
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'fbclid', 'gclid'].forEach(function (k) { if (qs.get(k)) utm[k] = qs.get(k); });
  if (!utm.referrer && document.referrer && document.referrer.indexOf(location.host) === -1) utm.referrer = document.referrer;
  try { sessionStorage.setItem(utmKey, JSON.stringify(utm)); } catch (e) {}

  function post(path, body, beacon) {
    if (C.staticForm) return path === '/api/public/lead' ? staticLead(body) : Promise.resolve({});
    var url = (C.api || '') + path, data = JSON.stringify(body);
    if (beacon && navigator.sendBeacon) { navigator.sendBeacon(url, new Blob([data], { type: 'application/json' })); return Promise.resolve(); }
    // time out, so a slow or dropped connection never leaves the button stuck on "Sending…"
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data, keepalive: true, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Request failed'); return j; }); })
      .catch(function (x) { throw new Error(x && x.name === 'AbortError' ? 'The connection timed out. Please try again.' : (x && x.message) || 'Something went wrong. Please try again.'); })
      .finally(function () { if (timer) clearTimeout(timer); });
  }
  // static export (e.g. Netlify): send the lead to the host's form handler instead of the FunnelForge API
  function staticLead(body) {
    var p = new URLSearchParams();
    p.append('form-name', C.staticForm);
    p.append('page', C.stepId || ''); p.append('visitor', body.visitorId || '');
    Object.keys(body.data || {}).forEach(function (k) { var v = body.data[k]; p.append(k, typeof v === 'object' ? JSON.stringify(v) : v); });
    Object.keys(body.utm || {}).forEach(function (k) { p.append(k, body.utm[k]); });
    return fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: p.toString() })
      .then(function (r) { if (!r.ok) throw new Error('Could not send the form. Please try again.'); return {}; });
  }
  function track(type, extra) {
    if (C.preview) return;
    post('/api/public/event', Object.assign({ funnelId: C.funnelId, stepId: C.stepId, visitorId: vid, type: type }, extra || {}), true);
  }
  function go(url) {
    if (!url || url === '#') return;
    if (url === '#end') { document.body.insertAdjacentHTML('beforeend', '<div class="frp" style="position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:50;background:transparent;min-height:0"><div class="fr-msg">Thank you! You are all set.</div></div>'); return; }
    // embedded on another site (iframe widget): continue the funnel in the main window
    if (C.embed && window.top !== window.self) { try { window.top.location.href = new URL(url, location.href).href.replace(/[?&]embed=1/, ''); return; } catch (e) { window.open(url, '_top'); return; } }
    location.href = url;
  }

  // quiz state shared across steps of the same funnel
  var quizKey = 'fr_quiz_' + C.funnelId;
  function quizState() { try { return JSON.parse(sessionStorage.getItem(quizKey) || '{"score":0,"answers":{}}'); } catch (e) { return { score: 0, answers: {} }; } }
  function saveQuiz(s) { try { sessionStorage.setItem(quizKey, JSON.stringify(s)); } catch (e) {} }

  // ---------- webinar schedule ----------
  var regKey = 'fr_reg_' + C.funnelId;
  function webinarStart() {
    var w = C.webinar; if (!w) return null;
    var reg = +LS.get(regKey) || Date.now(), m = 60000;
    if (w.mode === 'fixed') return w.startsAt ? new Date(w.startsAt).getTime() : null;
    if (w.mode === 'daily') {
      var hm = String(w.time || '19:00').split(':'), d = new Date(reg + (+w.leadMinutes || 15) * m), t = new Date(d);
      t.setHours(+hm[0] || 0, +hm[1] || 0, 0, 0);
      if (t.getTime() < d.getTime()) t.setDate(t.getDate() + 1);
      return t.getTime();
    }
    var dm = (w.delayMinutes === '' || w.delayMinutes == null) ? 15 : +w.delayMinutes;
    return reg + dm * m;
  }
  function webinarPhase(start, now) {
    var w = C.webinar, m = 60000;
    if (start == null) return 'live';
    // evergreen: everyone watches whenever they like after they register, so there is no late or replay phase
    if (w.mode === 'evergreen') return now < start ? 'waiting' : 'live';
    var lateAt = start + (+w.lateCutoffMinutes || 15) * m, replayAt = start + (+w.replayAfterMinutes || 120) * m, endAt = replayAt + (+w.replayHours || 48) * 3600000;
    return now < start ? 'waiting' : now < lateAt ? 'live' : now < replayAt ? 'late' : now < endAt ? 'replay' : 'ended';
  }
  // the webinar room sends early, late and replay visitors down their own paths
  if (C.room) {
    var phase = webinarPhase(webinarStart(), Date.now());
    if (C.preview && qs.get('phase')) phase = qs.get('phase'); // preview a phase: ?phase=late
    var dest = phase === 'ended' ? (C.room.late || C.room.replay) : C.room[phase];
    if (C.preview && !qs.get('phase')) {
      document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:99;background:#111;color:#fff;font:600 12px system-ui;padding:6px 12px;border-radius:8px;opacity:.9">Webinar room · right now visitors would see: ' + phase + (dest && phase !== 'live' ? ' (redirected)' : '') + '</div>');
    } else if (phase !== 'live' && dest) {
      // run the path's actions (e.g. tag "late" or "replay") for visitors who already opted in
      var pi = (C.roomPath || {})[phase === 'ended' ? (C.room.late ? 'late' : 'replay') : phase];
      if (pi != null && !C.preview) post('/api/public/path', { funnelId: C.funnelId, stepId: C.stepId, visitorId: vid, pathIndex: pi }, true);
      if (dest !== '#end') { location.replace(dest); return; }
    }
  }

  // timed reveal: blocks marked data-reveal appear at a set minute of the webinar, with an optional countdown
  (function revealBlocks() {
    var els = [].slice.call(document.querySelectorAll('[data-reveal]'));
    if (!els.length || C.preview || !C.webinar) return;
    var start = webinarStart();
    if (start == null) return;
    els.forEach(function (el) { el.style.display = 'none'; });
    function tick() {
      var now = Date.now();
      els.forEach(function (el) {
        var at = (+el.dataset.reveal || 0) * 60000, win = (+el.dataset.revealWindow || 0) * 60000;
        var on = now >= start + at && (!win || now < start + at + win);
        el.style.display = on ? '' : 'none';
        if (on && win) {
          var cd = el.querySelector('.fr-rv-cd');
          if (!cd) {
            cd = document.createElement('div');
            cd.className = 'fr-rv-cd';
            cd.style.cssText = 'text-align:center;font:600 14px system-ui,sans-serif;color:#d4a537;margin:0 0 12px;letter-spacing:.5px';
            el.insertBefore(cd, el.firstChild);
          }
          var left = Math.max(0, start + at + win - now), mm = Math.floor(left / 60000), ss = Math.floor(left / 1000) % 60;
          cd.textContent = el.dataset.revealLabel + ' ' + mm + ':' + ('0' + ss).slice(-2);
        }
      });
    }
    tick();
    setInterval(tick, 1000);
  })();

  track('view', { path: location.pathname });

  // button clicks that advance the funnel count as conversions on this step
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-track]');
    if (a) track('click', { href: a.getAttribute('href') });
    if (a && a.dataset.path != null && !C.preview) post('/api/public/path', { funnelId: C.funnelId, stepId: C.stepId, visitorId: vid, pathIndex: +a.dataset.path }, true);
  });

  // forms
  Array.prototype.forEach.call(document.querySelectorAll('form[data-form]'), function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var err = f.querySelector('.fr-err'), btn = f.querySelector('button[type=submit]');
      err.hidden = true;
      var bad = Array.prototype.find.call(f.elements, function (el) { return el.willValidate && !el.checkValidity(); });
      if (bad) { err.textContent = (bad.closest('.fr-f') && bad.closest('.fr-f').querySelector('label') ? bad.closest('.fr-f').querySelector('label').textContent.replace(' *', '') + ': ' : '') + (bad.validationMessage || 'Please check this field'); err.hidden = false; bad.focus(); return; }
      var data = {};
      new FormData(f).forEach(function (v, k) { data[k] = data[k] ? data[k] + ', ' + v : v; });
      var q = quizState();
      if (Object.keys(q.answers).length) { data.quiz_score = q.score; data.quiz_answers = q.answers; }
      var label = btn.textContent; btn.disabled = true; btn.textContent = 'Sending…';
      if (C.preview) {
        btn.disabled = false; btn.textContent = label;
        if (f.dataset.go) return go(f.dataset.go);
        f.innerHTML = '<div class="fr-msg">' + (f.dataset.msg || 'Thanks!') + ' (preview, nothing saved)</div>'; return;
      }
      post('/api/public/lead', { funnelId: C.funnelId, stepId: C.stepId, visitorId: vid, formId: f.dataset.form, pathIndex: +f.dataset.path || 0, data: data, utm: utm, page: location.href })
        .then(function () {
          if (!LS.get(regKey)) LS.set(regKey, String(Date.now()));
          if (f.dataset.go) return go(f.dataset.go);
          var m = document.createElement('div'); m.className = 'fr-msg'; m.textContent = f.dataset.msg || 'Thanks!';
          f.replaceWith(m);
        })
        .catch(function (x) { btn.disabled = false; btn.textContent = label; err.textContent = x.message; err.hidden = false; });
    });
  });

  // quizzes
  Array.prototype.forEach.call(document.querySelectorAll('[data-quiz]'), function (box) {
    var total = +box.dataset.total || 0, cur = 0, state = quizState();
    box.addEventListener('click', function (e) {
      var opt = e.target.closest('.fr-quiz-opt'); if (!opt) return;
      var step = opt.closest('.fr-quiz-step');
      var q = step.querySelector('.fr-quiz-q').textContent;
      state.answers[q] = opt.dataset.label;
      state.score = 0;
      // recompute score from all answered options in this quiz + previous ones
      state.points = state.points || {};
      state.points[q] = +opt.dataset.points || 0;
      Object.keys(state.points).forEach(function (k) { state.score += state.points[k]; });
      saveQuiz(state);
      cur++;
      if (cur < total) {
        step.classList.remove('on');
        box.querySelector('[data-q="' + cur + '"]').classList.add('on');
        var n = box.querySelector('[data-qn]'); if (n) n.textContent = cur + 1;
        var bar = box.querySelector('.fr-bar>i'); if (bar) bar.style.width = Math.round((cur + 1) / total * 100) + '%';
      } else {
        track('convert', { kind: 'quiz', score: state.score });
        if (box.dataset.routes) {
          var rs = []; try { rs = JSON.parse(box.dataset.routes); } catch (x) {}
          var hit = rs.find(function (r) { return state.score >= r.min; }) || rs[rs.length - 1];
          if (hit) return go(hit.url);
        }
        if (box.dataset.go && box.dataset.go !== '#') go(box.dataset.go);
        else box.innerHTML = '<div class="fr-msg">Thanks for completing the quiz!</div>';
      }
    });
  });

  // quiz results
  Array.prototype.forEach.call(document.querySelectorAll('[data-quiz-result]'), function (box) {
    var score = quizState().score || 0, pick = null;
    Array.prototype.forEach.call(box.children, function (el) { el.hidden = true; if (score >= +el.dataset.min) pick = el; });
    (pick || box.children[0]).hidden = false;
  });

  // countdowns
  Array.prototype.forEach.call(document.querySelectorAll('[data-countdown]'), function (el) {
    var end;
    if (el.dataset.mode === 'webinar') end = webinarStart() || Date.now();
    else if (el.dataset.mode === 'date' && el.dataset.date) end = new Date(el.dataset.date).getTime();
    else {
      var k = 'fr_cd_' + C.funnelId + '_' + el.dataset.countdown, s = +LS.get(k);
      if (!s) { s = Date.now(); LS.set(k, s); }
      end = s + (+el.dataset.minutes || 15) * 60000;
    }
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function tick() {
      var d = Math.max(0, end - Date.now()), t = Math.floor(d / 1000);
      var u = { d: Math.floor(t / 86400), h: Math.floor(t % 86400 / 3600), m: Math.floor(t % 3600 / 60), s: t % 60 };
      Object.keys(u).forEach(function (k) { var b = el.querySelector('[data-u=' + k + ']'); if (b) b.textContent = pad(u[k]); });
      if (d <= 0 && el.dataset.mode === 'webinar' && C.webinar && C.webinar.mode === 'evergreen') { clearInterval(iv); el.remove(); return; } // evergreen: no 'next presentation' to count down to
      if (d <= 0) { clearInterval(iv); if (el.dataset.go && !C.preview) return go(el.dataset.go); if (el.dataset.expired) { el.outerHTML = '<div class="fr-msg" style="background:#fef2f2;color:#991b1b">' + el.dataset.expired.replace(/</g, '&lt;') + '</div>'; } }
    }
    var iv = setInterval(tick, 1000); tick();
  });
})();
