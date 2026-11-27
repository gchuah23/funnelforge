#!/usr/bin/env node
'use strict';
/*
 * Export one funnel as a static website (for Netlify, GitHub Pages, any static host).
 *   node scripts/export-static.js <funnel.json> <out-dir> [--form=leads]
 * Pages, pictures, countdowns, quizzes and webinar room routing all work without a server.
 * Lead forms are sent to the host's form handler (Netlify Forms) because there is no database;
 * analytics and path tags need the full FunnelForge server and are skipped.
 */
const fs = require('fs'), os = require('os'), path = require('path');
const [src, out] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const formName = ((process.argv.find(a => a.startsWith('--form=')) || '').slice(7)) || 'leads';
if (!src || !out) { console.error('Usage: node scripts/export-static.js <funnel.json> <out-dir> [--form=leads]'); process.exit(1); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-static-'));
process.env.DATA_DIR = tmp; process.env.UPLOAD_DIR = path.join(tmp, 'uploads');
const app = require('../server');
const root = path.join(__dirname, '..');

(async () => {
  const server = app.listen(0); await new Promise(r => server.once('listening', r));
  const base = 'http://localhost:' + server.address().port; let cookie = '';
  const call = async (method, url, body) => {
    const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(url + ': ' + (j.error || r.status)); return j;
  };
  await call('POST', '/api/auth/setup', { email: 'export@example.com', password: 'export-' + Date.now() });
  const { funnel } = await call('POST', '/api/funnels/import', { data: JSON.parse(fs.readFileSync(src, 'utf8')) });
  await call('PUT', '/api/funnels/' + funnel.id, { status: 'published' });
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const prefix = '/f/' + funnel.slug, fields = new Set(['page', 'visitor', 'quiz_score', 'quiz_answers', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'fbclid', 'gclid', 'referrer']);
  for (const [i, st] of funnel.steps.entries()) {
    let html = await (await fetch(base + prefix + '/' + st.slug)).text();
    html = html.split(prefix + '/').join('/').split('"' + prefix + '"').join('"/"')
      .replace('window.__FUNNEL__={', 'window.__FUNNEL__={"staticForm":' + JSON.stringify(formName) + ',');
    (html.match(/name="([\w-]+)"/g) || []).forEach(m => fields.add(m.slice(6, -1)));
    const dir = i === 0 ? out : path.join(out, st.slug);
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'index.html'), html);
  }
  // Netlify finds forms by scanning the HTML at deploy time: list every field the funnel can send
  fs.writeFileSync(path.join(out, 'netlify-forms.html'), '<!doctype html><title>forms</title><form name="' + formName + '" data-netlify="true" netlify-honeypot="bot-field" hidden>' +
    [...fields, 'bot-field'].map(f => '<input name="' + f + '">').join('') + '</form>');
  for (const d of ['shared', 'runtime', 'samples']) fs.cpSync(path.join(root, 'public', d), path.join(out, d), { recursive: true });
  fs.cpSync(process.env.UPLOAD_DIR, path.join(out, 'uploads'), { recursive: true });
  server.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log('Static site written to ' + out + ' (' + funnel.steps.length + ' pages, form "' + formName + '")');
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
