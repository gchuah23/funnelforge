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
    var url = (C.api || '') + path, data = JSON.stringify(body);
    if (beacon && navigator.sendBeacon) { navigator.sendBeacon(url, new Blob([data], { type: 'application/json' })); return Promise.resolve(); }
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data, keepalive: true })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Request failed'); return j; }); });
  }
  function track(type, extra) {
    if (C.preview) return;
    post('/api/public/event', Object.assign({ funnelId: C.funnelId, stepId: C.stepId, visitorId: vid, type: type }, extra || {}), true);
  }
  function go(url) {
    if (!url || url === '#') return;
    if (url === '#end') { document.body.insertAdjacentHTML('beforeend', '<div class="frp" style="position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:50;background:transparent;min-height:0"><div class="fr-msg">Thank you! You are all set.</div></div>'); return; }
    location.href = url;
  }

  // quiz state shared across steps of the same funnel
  var quizKey = 'fr_quiz_' + C.funnelId;
  function quizState() { try { return JSON.parse(sessionStorage.getItem(quizKey) || '{"score":0,"answers":{}}'); } catch (e) { return { score: 0, answers: {} }; } }
  function saveQuiz(s) { try { sessionStorage.setItem(quizKey, JSON.stringify(s)); } catch (e) {} }

  track('view', { path: location.pathname });

  // button clicks that advance the funnel count as conversions on this step
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-track]');
    if (a) track('click', { href: a.getAttribute('href') });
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
    if (el.dataset.mode === 'date' && el.dataset.date) end = new Date(el.dataset.date).getTime();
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
      if (d <= 0) { clearInterval(iv); if (el.dataset.expired) { el.outerHTML = '<div class="fr-msg" style="background:#fef2f2;color:#991b1b">' + el.dataset.expired.replace(/</g, '&lt;') + '</div>'; } }
    }
    var iv = setInterval(tick, 1000); tick();
  });
})();
