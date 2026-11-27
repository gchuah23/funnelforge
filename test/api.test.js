'use strict';
// Run with: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-test-'));
process.env.DATA_DIR = tmp; process.env.UPLOAD_DIR = path.join(tmp, 'uploads');
const app = require('../server');
let server, base, cookie = '';
const call = async (method, url, body) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, body: json };
};
before(() => new Promise(res => { server = app.listen(0, () => { base = 'http://localhost:' + server.address().port; res(); }); }));
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('setup, create every format, publish, capture and merge leads', async () => {
  assert.equal((await call('GET', '/api/leads')).status, 401);
  assert.equal((await call('POST', '/api/auth/setup', { email: 'owner@example.com', password: 'longpassword' })).status, 200);
  const { body: { formats } } = await call('GET', '/api/formats');
  assert.ok(formats.length >= 10);
  for (const f of formats) {
    const r = await call('POST', '/api/funnels', { format: f.id });
    assert.equal(r.status, 200); assert.ok(r.body.funnel.steps.length >= 2, f.id);
  }
  const app_ = (await call('GET', '/api/funnels')).body.funnels.find(f => f.format === 'application');
  const full = (await call('GET', '/api/funnels/' + app_.id)).body.funnel;
  assert.equal((await fetch(base + '/f/' + full.slug)).status, 404, 'draft hidden from visitors');
  await call('PUT', '/api/funnels/' + full.id, { status: 'published' });
  const page = await (await fetch(base + '/f/' + full.slug + '/step-1')).text();
  assert.match(page, /data-form=/);
  const [s1, s2] = [full.steps[1], full.steps[2]];
  const save = cookie; cookie = '';
  assert.equal((await call('POST', '/api/public/lead', { funnelId: full.id, stepId: s1.id, visitorId: 'v1', data: { email: 'bad' } })).status, 400);
  assert.equal((await call('POST', '/api/public/lead', { funnelId: full.id, stepId: s1.id, visitorId: 'v1', data: { name: 'A', email: 'a@x.io' }, utm: { utm_source: 'ig' } })).status, 200);
  assert.equal((await call('POST', '/api/public/lead', { funnelId: full.id, stepId: s2.id, visitorId: 'v1', data: { revenue: '$50k+' } })).status, 200);
  await call('POST', '/api/public/event', { funnelId: full.id, stepId: s1.id, visitorId: 'v1', type: 'view' });
  cookie = save;
  const leads = (await call('GET', '/api/leads?funnelId=' + full.id)).body;
  assert.equal(leads.total, 1, 'multi-step answers merged into one lead');
  assert.equal(leads.leads[0].data.revenue, '$50k+');
  assert.equal(leads.leads[0].utm.utm_source, 'ig');
  const a = (await call('GET', '/api/analytics?funnelId=' + full.id)).body;
  assert.equal(a.totals.leads, 1); assert.equal(a.totals.visitors, 1);
  // path actions: tag + status run on opt-in
  const quiz = (await call('GET', '/api/funnels')).body.funnels.find(f => f.format === 'quiz');
  const qf = (await call('GET', '/api/funnels/' + quiz.id)).body.funnel;
  const vip = qf.steps.find(s => s.slug === 'vip-call');
  const q = qf.steps.find(s => s.slug === 'questions');
  assert.deepEqual(q.settings.paths.map(p => p.target), ['results-optin', 'vip-call'], 'quiz branches by score');
  const save2 = cookie; cookie = '';
  await call('POST', '/api/public/lead', { funnelId: qf.id, stepId: vip.id, visitorId: 'v9', pathIndex: 0, data: { name: 'H', email: 'h@x.io', phone: '1' } });
  cookie = save2;
  const hot = (await call('GET', '/api/leads?q=h@x.io')).body.leads[0];
  assert.equal(hot.tags, 'hot-lead'); assert.equal(hot.status, 'qualified');
  // inserting a page on a path rewires the flow
  const ins = await call('POST', '/api/funnels/' + qf.id + '/steps', { design: 'bridge-video', insertOn: { stepId: q.id, pathIndex: 0 } });
  const q2 = ins.body.funnel.steps.find(s => s.slug === 'questions');
  assert.equal(q2.settings.paths[0].target, ins.body.step.slug);
  assert.equal(ins.body.step.settings.paths[0].target, 'results-optin');
  // deleting it heals the path
  const del = await call('DELETE', '/api/steps/' + ins.body.step.id);
  assert.equal(del.body.funnel.steps.find(s => s.slug === 'questions').settings.paths[0].target, 'results-optin');
  const csv = await (await fetch(base + '/api/leads.csv', { headers: { cookie } })).text();
  assert.match(csv, /a@x\.io/);
});

test('webinar journey: room routing, schedule, styles, export and import', async () => {
  const r = await call('POST', '/api/funnels', { format: 'webinar', style: 'night', name: 'Webinar test' });
  const f = r.body.funnel;
  assert.equal(f.theme.primary, '#22d3ee', 'style applied');
  const room = f.steps.find(s => s.slug === 'live');
  assert.equal(room.settings.webinar.mode, 'daily');
  assert.deepEqual(room.settings.paths.map(p => p.role || ''), ['', 'waiting', 'late', 'replay']);
  assert.deepEqual(room.settings.paths.map(p => p.target), ['checkout', 'waiting-room', 'late', 'replay']);
  // schedule is cleaned server-side
  const up = await call('PUT', '/api/steps/' + room.id, { settings: { webinar: { mode: 'fixed', startsAt: '2030-01-01T19:00', lateCutoffMinutes: '20', evil: 'x' } } });
  assert.deepEqual(up.body.step.settings.webinar, { mode: 'fixed', startsAt: '2030-01-01T19:00', lateCutoffMinutes: 20 });
  // roles survive a path save, junk roles do not
  const paths = room.settings.paths.map(p => ({ ...p })); paths[0].role = 'bogus';
  const ps = await call('PUT', '/api/steps/' + room.id + '/paths', { paths });
  const saved = ps.body.funnel.steps.find(s => s.slug === 'live').settings.paths;
  assert.equal(saved[0].role, undefined); assert.equal(saved[2].role, 'late');
  // public render: room gets routing config, waiting room countdown advances to the room
  await call('PUT', '/api/funnels/' + f.id, { status: 'published' });
  const html = await (await fetch(base + '/f/' + f.slug + '/live')).text();
  const cfg = JSON.parse(html.match(/window\.__FUNNEL__=(\{.*?\})<\/script>/)[1].replace(/\\u003c/g, '<'));
  assert.equal(cfg.webinar.mode, 'fixed');
  assert.match(cfg.room.late, /\/late$/); assert.match(cfg.room.waiting, /\/waiting-room$/);
  const wait = await (await fetch(base + '/f/' + f.slug + '/waiting-room')).text();
  assert.match(wait, /data-mode="webinar"[^>]*data-go="\/f\/[^"]+\/live"/);
  // room's main CTA goes to the offer, not a role path
  assert.match(html, /href="\/f\/[^"]+\/checkout"/);
  // phase maths
  const R = require('../public/shared/render');
  const w = { mode: 'fixed', startsAt: '2030-01-01T19:00', lateCutoffMinutes: 15, replayAfterMinutes: 120, replayHours: 48 };
  const st = R.webinarStart(w);
  assert.equal(R.webinarPhase(w, st, st - 1), 'waiting'); assert.equal(R.webinarPhase(w, st, st + 60e3), 'live');
  assert.equal(R.webinarPhase(w, st, st + 30 * 60e3), 'late'); assert.equal(R.webinarPhase(w, st, st + 3 * 3600e3), 'replay');
  assert.equal(R.webinarPhase(w, st, st + 60 * 3600e3), 'ended');
  // clicking an offer button (path 0) tags a registered visitor
  const reg = f.steps.find(s => s.slug === 'register');
  const save3 = cookie; cookie = '';
  await call('POST', '/api/public/lead', { funnelId: f.id, stepId: reg.id, visitorId: 'w1', data: { name: 'W', email: 'w1@x.io' } });
  assert.match(html, /data-path="0"/);
  await call('POST', '/api/public/path', { funnelId: f.id, stepId: room.id, visitorId: 'w1', pathIndex: 0 });
  cookie = save3;
  const wl = (await call('GET', '/api/leads?q=w1@x.io')).body.leads[0];
  assert.match(wl.tags, /webinar-registered/); assert.match(wl.tags, /webinar-attended/);
  // export → import round trip
  const exp = await (await fetch(base + '/api/funnels/' + f.id + '/export', { headers: { cookie } })).json();
  assert.equal(exp.funnelforge, 1); assert.equal(exp.steps.length, f.steps.length);
  exp.steps[0].settings.paths = [{ name: 'x', target: 'nowhere' }];
  const imp = await call('POST', '/api/funnels/import', { data: exp });
  assert.equal(imp.status, 200); assert.equal(imp.body.funnel.status, 'draft');
  assert.equal(imp.body.funnel.steps.length, f.steps.length);
  assert.equal(imp.body.funnel.steps[0].settings.paths[0].target, null, 'dangling path dropped');
  assert.equal(imp.body.funnel.steps.find(s => s.slug === 'live').settings.webinar.mode, 'fixed');
  assert.equal((await call('POST', '/api/funnels/import', { data: { nope: 1 } })).status, 400);
  // pictures travel inside the funnel file: data URL in → uploaded file → data URL out
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const withPic = { funnelforge: 1, funnel: { name: 'Pics' }, steps: [{ name: 'A', slug: 'a', type: 'custom', blocks: [{ type: 'image', props: { src: png } }] }] };
  const ip = await call('POST', '/api/funnels/import', { data: withPic });
  const src = ip.body.funnel.steps[0].blocks[0].props.src;
  assert.match(src, /^\/uploads\/[0-9a-f]{20}\.png$/);
  assert.equal((await fetch(base + src)).status, 200);
  const ex2 = await (await fetch(base + '/api/funnels/' + ip.body.funnel.id + '/export', { headers: { cookie } })).json();
  assert.equal(ex2.steps[0].blocks[0].props.src, png);
});

test('AI page writer: settings, validation, and a mocked Claude response becomes a draft funnel', async () => {
  assert.equal((await call('GET', '/api/ai/settings')).body.hasKey, !!process.env.ANTHROPIC_API_KEY);
  assert.equal((await call('PUT', '/api/ai/settings', { apiKey: 'nope' })).status, 400);
  assert.equal((await call('POST', '/api/ai/funnel', { brief: 'short' })).status, 400);
  const fake = {
    name: 'Book webinar', theme: { primary: '#b91c1c', bg: '#ffffff', text: '#111111', muted: '#555555', surface: '#f5f5f5', font: 'Inter', headingFont: 'Montserrat' },
    steps: [
      { name: 'Register', slug: 'register', type: 'webinar', webinar_room: false, blocks: [{ type: 'hero', props_json: '{"headline":"Hi","buttonText":""}', dark: true }, { type: 'form', props_json: '{}', dark: false }, { type: 'bogus', props_json: '{}', dark: false }],
        paths: [{ name: 'Registered', target: 'room', role: '', tags: 'registered' }] },
      { name: 'Room', slug: 'room', type: 'webinar', webinar_room: true, blocks: [{ type: 'embed', props_json: 'not json', dark: false }],
        paths: [{ name: 'Offer', target: 'nowhere', role: '', tags: 'buyer' }, { name: 'Late', target: 'register', role: 'late', tags: '' }] }
    ]
  };
  let sent;
  app.locals.aiClient = { beta: { messages: { stream: (req) => { sent = req; return { finalMessage: async () => ({ stop_reason: 'end_turn', model: req.model, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(fake) }] }) }; } } } };
  const r = await call('POST', '/api/ai/funnel', { brief: 'A webinar funnel that sells my two books to Rocky fans.', style: 'night' });
  delete app.locals.aiClient;
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(sent.model, 'claude-opus-5-5'); assert.equal(sent.output_config.format.type, 'json_schema'); assert.equal(sent.fallbacks, 'default');
  const f = r.body.funnel;
  assert.equal(f.status, 'draft'); assert.equal(f.theme.primary, '#22d3ee', 'chosen style wins');
  assert.equal(f.steps[0].blocks.length, 2, 'unknown block dropped'); assert.equal(f.steps[0].blocks[0].props.headline, 'Hi');
  assert.equal(f.steps[0].settings.paths[0].actions[0].value, 'registered');
  const room = f.steps[1];
  assert.ok(room.settings.webinar); assert.equal(room.settings.paths[0].target, null, 'unknown target ends funnel');
  assert.equal(room.settings.paths[1].role, 'late');
});
