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
  const csv = await (await fetch(base + '/api/leads.csv', { headers: { cookie } })).text();
  assert.match(csv, /a@x\.io/);
});
