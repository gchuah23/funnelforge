'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { all, get, run, tx, now } = require('./db');
const Render = require('./public/shared/render');
const { listFormats, getFormat, STEP_TEMPLATES, PAGE_TYPES, PAGE_DESIGNS, getDesign, listDesigns } = require('./templates');
const { db } = require('./db');
try { db.exec('ALTER TABLE funnels ADD COLUMN expires_at TEXT'); } catch { /* already there */ }
try { db.exec('ALTER TABLE funnels ADD COLUMN expired_url TEXT'); } catch { /* already there */ }

const PORT = +process.env.PORT || 3000;
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '12mb' }));

// ---------- helpers ----------
const J = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'page';
}
function uniqueFunnelSlug(base, exceptId) {
  let slug = slugify(base), i = 1;
  while (get('SELECT id FROM funnels WHERE slug=? AND id IS NOT ?', slug, exceptId ?? null)) slug = slugify(base) + '-' + (++i);
  return slug;
}
function uniqueStepSlug(funnelId, base, exceptId) {
  let slug = slugify(base), i = 1;
  while (get('SELECT id FROM steps WHERE funnel_id=? AND slug=? AND id IS NOT ?', funnelId, slug, exceptId ?? null)) slug = slugify(base) + '-' + (++i);
  return slug;
}
function freshIds(blocks) { return (blocks || []).map(b => ({ ...Render.clone(b), id: Render.uid() })); }
function hydrateFunnel(f) { return f && { ...f, theme: J(f.theme, {}) }; }
function hydrateStep(s) { return s && { ...s, blocks: J(s.blocks, []), settings: J(s.settings, {}) }; }
function hydrateLead(l) { return l && { ...l, data: J(l.data, {}), utm: J(l.utm, {}) }; }
const wrap = fn => (req, res, next) => { try { const r = fn(req, res, next); if (r && r.catch) r.catch(next); } catch (e) { next(e); } };
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// ---------- auth ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
}
function checkPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = crypto.scryptSync(pw, salt, 64), b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(c => { const i = c.indexOf('='); if (i > 0) out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); });
  return out;
}
function currentUser(req) {
  const token = parseCookies(req).ff_session;
  if (!token) return null;
  const s = get('SELECT s.token, s.expires_at, u.id, u.email, u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?', token);
  if (!s || s.expires_at < Date.now()) return null;
  return { id: s.id, email: s.email, name: s.name };
}
function startSession(res, req, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const days = 30;
  run('INSERT INTO sessions (token,user_id,expires_at) VALUES (?,?,?)', token, userId, Date.now() + days * 864e5);
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `ff_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${days * 86400}${secure}`);
}
function requireAuth(req, res, next) {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'Not signed in' });
  req.user = u; next();
}
// basic brute-force throttle for login
const attempts = new Map();
function throttle(key) {
  const a = attempts.get(key) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 15 * 60e3) { a.n = 0; a.t = Date.now(); }
  a.n++; attempts.set(key, a);
  if (a.n > 20) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
}

app.get('/api/auth/state', (req, res) => {
  const setupNeeded = !get('SELECT id FROM users LIMIT 1');
  res.json({ setupNeeded, user: currentUser(req) });
});
app.post('/api/auth/setup', wrap((req, res) => {
  if (get('SELECT id FROM users LIMIT 1')) throw new HttpError(400, 'Already set up. Please sign in.');
  const { email, password, name } = req.body || {};
  if (!/^\S+@\S+\.\S+$/.test(email || '')) throw new HttpError(400, 'Enter a valid email');
  if (!password || password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  const r = run('INSERT INTO users (email,name,password_hash,created_at) VALUES (?,?,?,?)', email.toLowerCase().trim(), name || '', hashPassword(password), now());
  startSession(res, req, r.lastInsertRowid);
  res.json({ ok: true });
}));
app.post('/api/auth/login', wrap((req, res) => {
  throttle('login:' + req.ip);
  const { email, password } = req.body || {};
  const u = get('SELECT * FROM users WHERE email=?', String(email || '').toLowerCase().trim());
  if (!u || !checkPassword(String(password || ''), u.password_hash)) throw new HttpError(401, 'Wrong email or password');
  startSession(res, req, u.id);
  res.json({ ok: true });
}));
app.post('/api/auth/logout', (req, res) => {
  const t = parseCookies(req).ff_session;
  if (t) run('DELETE FROM sessions WHERE token=?', t);
  res.setHeader('Set-Cookie', 'ff_session=; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.post('/api/auth/password', requireAuth, wrap((req, res) => {
  const { current, next: pw } = req.body || {};
  const u = get('SELECT * FROM users WHERE id=?', req.user.id);
  if (!checkPassword(String(current || ''), u.password_hash)) throw new HttpError(400, 'Current password is wrong');
  if (!pw || pw.length < 8) throw new HttpError(400, 'New password must be at least 8 characters');
  run('UPDATE users SET password_hash=? WHERE id=?', hashPassword(pw), u.id);
  res.json({ ok: true });
}));

// ---------- admin API ----------
const api = express.Router();
api.use(requireAuth);

api.get('/formats', (req, res) => res.json({ formats: listFormats(), stepTemplates: Object.entries(STEP_TEMPLATES).map(([id, t]) => ({ id, name: t.name, type: t.type })), pageTypes: PAGE_TYPES, designs: listDesigns(), styles: Render.STYLES }));
api.get('/blocks', (req, res) => res.json({ blocks: Render.BLOCKS }));

function funnelStats(id, sinceDay) {
  const v = get(`SELECT COUNT(DISTINCT visitor_id) n FROM events WHERE funnel_id=? AND type='view' AND day>=?`, id, sinceDay).n;
  const views = get(`SELECT COUNT(*) n FROM events WHERE funnel_id=? AND type='view' AND day>=?`, id, sinceDay).n;
  const leads = get(`SELECT COUNT(*) n FROM leads WHERE funnel_id=? AND substr(created_at,1,10)>=?`, id, sinceDay).n;
  return { visitors: v, views, leads, conversion: v ? +(leads / v * 100).toFixed(1) : 0 };
}
function dayOffset(days) { return new Date(Date.now() - days * 864e5).toISOString().slice(0, 10); }

api.get('/funnels', (req, res) => {
  const rows = all(`SELECT f.*, (SELECT COUNT(*) FROM steps s WHERE s.funnel_id=f.id) step_count,
    (SELECT slug FROM steps s WHERE s.funnel_id=f.id ORDER BY position LIMIT 1) first_step FROM funnels f ORDER BY f.updated_at DESC`);
  const since = dayOffset(29);
  res.json({ funnels: rows.map(f => ({ ...hydrateFunnel(f), stats: funnelStats(f.id, since) })) });
});

api.post('/funnels', wrap((req, res) => {
  const { name, format = 'blank', style } = req.body || {};
  const fmt = getFormat(format) || getFormat('blank');
  const styleTheme = (Render.STYLES.find(x => x.id === style) || {}).theme;
  const fname = String(name || fmt.name).trim().slice(0, 120);
  const id = tx(() => {
    const t = now();
    const r = run('INSERT INTO funnels (name,slug,format,status,theme,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
      fname, uniqueFunnelSlug(fname), fmt.id, 'draft', JSON.stringify({ ...Render.DEFAULT_THEME, ...fmt.theme, ...(styleTheme || {}) }), t, t);
    const fsteps = fmt.steps();
    fsteps.forEach((s, i) => {
      const paths = s.paths || [{ name: 'Path 1', target: fsteps[i + 1] ? fsteps[i + 1].slug : null, actions: s.actions || [] }];
      run('INSERT INTO steps (funnel_id,position,name,slug,type,blocks,settings,updated_at) VALUES (?,?,?,?,?,?,?,?)',
        r.lastInsertRowid, i, s.name, s.slug, s.type, JSON.stringify(s.blocks), JSON.stringify({ ...(s.settings || {}), paths }), t);
    });
    return r.lastInsertRowid;
  });
  res.json({ funnel: loadFunnel(id) });
}));

function loadFunnel(id) {
  const f = hydrateFunnel(get('SELECT * FROM funnels WHERE id=?', id));
  if (!f) throw new HttpError(404, 'Funnel not found');
  f.steps = all('SELECT * FROM steps WHERE funnel_id=? ORDER BY position', id).map(hydrateStep);
  return f;
}
api.get('/funnels/:id', wrap((req, res) => res.json({ funnel: loadFunnel(+req.params.id) })));

api.put('/funnels/:id', wrap((req, res) => {
  const f = loadFunnel(+req.params.id), b = req.body || {};
  const name = b.name != null ? String(b.name).slice(0, 120) : f.name;
  const slug = b.slug != null ? uniqueFunnelSlug(b.slug, f.id) : f.slug;
  const status = ['draft', 'published'].includes(b.status) ? b.status : f.status;
  const theme = b.theme ? JSON.stringify({ ...f.theme, ...b.theme }) : JSON.stringify(f.theme);
  const pick = k => (b[k] !== undefined ? String(b[k] || '') : f[k]);
  run(`UPDATE funnels SET name=?,slug=?,status=?,theme=?,webhook_url=?,head_code=?,body_code=?,notes=?,expires_at=?,expired_url=?,updated_at=?,
    published_at=CASE WHEN ?='published' AND status<>'published' THEN ? ELSE published_at END WHERE id=?`,
    name, slug, status, theme, pick('webhook_url'), pick('head_code'), pick('body_code'), pick('notes'), pick('expires_at'), pick('expired_url'), now(), status, now(), f.id);
  res.json({ funnel: loadFunnel(f.id) });
}));

api.delete('/funnels/:id', wrap((req, res) => {
  const id = +req.params.id;
  tx(() => { run('DELETE FROM events WHERE funnel_id=?', id); run('DELETE FROM funnels WHERE id=?', id); });
  res.json({ ok: true });
}));

api.post('/funnels/:id/duplicate', wrap((req, res) => {
  const f = loadFunnel(+req.params.id);
  const id = tx(() => {
    const t = now(), name = f.name + ' (copy)';
    const r = run('INSERT INTO funnels (name,slug,format,status,theme,webhook_url,head_code,body_code,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      name, uniqueFunnelSlug(name), f.format, 'draft', JSON.stringify(f.theme), f.webhook_url, f.head_code, f.body_code, t, t);
    f.steps.forEach(s => run('INSERT INTO steps (funnel_id,position,name,slug,type,blocks,settings,updated_at) VALUES (?,?,?,?,?,?,?,?)',
      r.lastInsertRowid, s.position, s.name, s.slug, s.type, JSON.stringify(freshIds(s.blocks)), JSON.stringify(s.settings), t));
    return r.lastInsertRowid;
  });
  res.json({ funnel: loadFunnel(id) });
}));

// export / import a whole funnel as a JSON file (pages, paths, theme, tracking code)
api.get('/funnels/:id/export', wrap((req, res) => {
  const f = loadFunnel(+req.params.id);
  const data = { funnelforge: 1, exportedAt: now(), funnel: { name: f.name, format: f.format, theme: f.theme, head_code: f.head_code, body_code: f.body_code },
    steps: f.steps.map(s => ({ name: s.name, slug: s.slug, type: s.type, blocks: inlineUploads(s.blocks), settings: s.settings })) };
  res.setHeader('Content-Disposition', `attachment; filename="${f.slug}.funnel.json"`);
  res.json(data);
}));
api.post('/funnels/import', wrap((req, res) => {
  const d = (req.body || {}).data || req.body || {};
  res.json({ funnel: loadFunnel(importFunnelData(d, (req.body || {}).name)) });
}));
// Funnel files carry their uploaded pictures: export inlines /uploads images as data URLs (up to ~9 MB in total),
// import turns data-URL images back into files in the uploads folder.
const IMG_MIME = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const EXT_MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
function mapStrings(v, fn) {
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) return v.map(x => mapStrings(x, fn));
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = mapStrings(v[k], fn); return o; }
  return v;
}
function inlineUploads(blocks) {
  let budget = 9 * 1024 * 1024;
  return mapStrings(blocks, str => {
    const m = str.match(/^\/uploads\/([\w-]+\.(png|jpg|gif|webp))$/);
    if (!m) return str;
    const fp = path.join(UPLOAD_DIR, m[1]);
    if (!fs.existsSync(fp)) return str;
    const buf = fs.readFileSync(fp);
    if (buf.length > budget) return str;
    budget -= buf.length;
    return 'data:' + EXT_MIME[m[2]] + ';base64,' + buf.toString('base64');
  });
}
function extractDataImages(blocks) {
  return mapStrings(blocks, str => {
    const m = str.length > 30 && str.match(/^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return str;
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length || buf.length > 8 * 1024 * 1024) return '';
    const file = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 20) + '.' + IMG_MIME[m[1]];
    const fp = path.join(UPLOAD_DIR, file);
    if (!fs.existsSync(fp)) fs.writeFileSync(fp, buf);
    return '/uploads/' + file;
  });
}
function importFunnelData(d, nameOverride) {
  if (!d || !d.funnel || !Array.isArray(d.steps) || !d.steps.length) throw new HttpError(400, 'This is not a FunnelForge funnel file');
  const fname = String(nameOverride || d.funnel.name || 'Imported funnel').slice(0, 120);
  return tx(() => {
    const t = now();
    const r = run('INSERT INTO funnels (name,slug,format,status,theme,head_code,body_code,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      fname, uniqueFunnelSlug(fname), String(d.funnel.format || 'imported').slice(0, 40), 'draft', JSON.stringify({ ...Render.DEFAULT_THEME, ...(d.funnel.theme || {}) }),
      String(d.funnel.head_code || ''), String(d.funnel.body_code || ''), t, t);
    const seen = new Set();
    d.steps.slice(0, 50).forEach((s, i) => {
      let slug = slugify(s.slug || s.name || 'page-' + (i + 1)) || 'page-' + (i + 1);
      while (seen.has(slug)) slug += '-' + (i + 1);
      seen.add(slug);
      const blocks = (Array.isArray(s.blocks) ? s.blocks : []).filter(b => b && Render.BLOCKS[b.type]).map(b => ({ id: Render.uid(), type: b.type, props: extractDataImages(b.props || {}), style: b.style || {} }));
      const settings = s.settings && typeof s.settings === 'object' ? s.settings : {};
      if (Array.isArray(s.paths) && !Array.isArray(settings.paths)) settings.paths = s.paths;
      run('INSERT INTO steps (funnel_id,position,name,slug,type,blocks,settings,updated_at) VALUES (?,?,?,?,?,?,?,?)',
        r.lastInsertRowid, i, String(s.name || 'Page ' + (i + 1)).slice(0, 120), slug, String(s.type || 'custom').slice(0, 30), JSON.stringify(blocks), JSON.stringify(settings), t);
    });
    // drop paths that point at pages not in the file
    all('SELECT * FROM steps WHERE funnel_id=?', r.lastInsertRowid).map(hydrateStep).forEach(s => {
      if (Array.isArray(s.settings.paths)) setPaths(s.id, s.settings.paths.map(p => ({ ...p, target: p.target && seen.has(p.target) ? p.target : null })));
    });
    return r.lastInsertRowid;
  });
}

// ---------- AI page writer ----------
const AI = require('./ai');
const setting = k => (get('SELECT value FROM settings WHERE key=?', k) || {}).value || '';
const setSetting = (k, v) => run('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, v);
api.get('/ai/settings', (req, res) => {
  const key = setting('anthropic_api_key');
  res.json({ hasKey: !!key || !!process.env.ANTHROPIC_API_KEY, keyHint: key ? '…' + key.slice(-4) : (process.env.ANTHROPIC_API_KEY ? 'from server environment' : ''),
    model: setting('ai_model') || AI.MODELS[0].id, models: AI.MODELS });
});
api.put('/ai/settings', wrap((req, res) => {
  const b = req.body || {};
  if (b.apiKey !== undefined) {
    const k = String(b.apiKey || '').trim();
    if (k && !/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k)) throw new HttpError(400, 'That does not look like an Anthropic API key (it starts with sk-ant-)');
    setSetting('anthropic_api_key', k);
  }
  if (b.model && AI.MODELS.some(m => m.id === b.model)) setSetting('ai_model', b.model);
  res.json({ ok: true });
}));
api.post('/ai/funnel', wrap(async (req, res) => {
  const b = req.body || {};
  const brief = String(b.brief || '').trim();
  if (brief.length < 20) throw new HttpError(400, 'Describe your funnel in a sentence or two (who it is for, what you offer, what visitors should do).');
  const apiKey = setting('anthropic_api_key');
  if (!apiKey && !process.env.ANTHROPIC_API_KEY && !app.locals.aiClient) throw new HttpError(400, 'Add your Anthropic API key in Settings first.');
  if (!rateLimit('ai:' + req.ip, 30, 3600e3)) throw new HttpError(429, 'Too many AI requests this hour.');
  let result;
  try {
    result = await AI.writeFunnel({ brief, model: b.model || setting('ai_model'), apiKey, client: app.locals.aiClient });
  } catch (e) {
    if (e.status === 401) throw new HttpError(400, 'Anthropic rejected the API key. Check it in Settings.');
    if (e.status === 429) throw new HttpError(429, 'Anthropic rate limit reached. Try again in a minute.');
    if (e instanceof HttpError || (e.status && e.status < 500 && e.message)) throw new HttpError(e.status || 400, e.message);
    console.error('[ai]', e); throw new HttpError(502, 'The AI service did not respond. Please try again.');
  }
  const styleTheme = (Render.STYLES.find(x => x.id === b.style) || {}).theme;
  if (styleTheme) result.data.funnel.theme = { ...result.data.funnel.theme, ...styleTheme };
  const id = importFunnelData(result.data);
  res.json({ funnel: loadFunnel(id), usage: result.usage, model: result.model });
}));

// steps
function reindex(funnelId) {
  all('SELECT id FROM steps WHERE funnel_id=? ORDER BY position, id', funnelId).forEach((s, i) => run('UPDATE steps SET position=? WHERE id=?', i, s.id));
}
function touch(funnelId) { run('UPDATE funnels SET updated_at=? WHERE id=?', now(), funnelId); }

function stepPaths(step, steps) { return Render.getPaths(step, steps).map(p => ({ ...p, actions: p.actions || [] })); }
function setPaths(stepId, paths) {
  const s = hydrateStep(get('SELECT * FROM steps WHERE id=?', stepId));
  run('UPDATE steps SET settings=?, updated_at=? WHERE id=?', JSON.stringify({ ...s.settings, paths }), now(), stepId);
}
// Freeze implicit "next in order" paths into explicit ones so later reordering never rewires the flow
function materializePaths(funnelId) {
  const steps = all('SELECT * FROM steps WHERE funnel_id=? ORDER BY position', funnelId).map(hydrateStep);
  steps.forEach(s => { if (!Array.isArray(s.settings.paths) || !s.settings.paths.length) setPaths(s.id, stepPaths(s, steps)); });
}

api.post('/funnels/:id/steps', wrap((req, res) => {
  const f = loadFunnel(+req.params.id), b = req.body || {};
  const design = b.design ? getDesign(b.design) : null;
  const tpl = design || STEP_TEMPLATES[b.template] || STEP_TEMPLATES.blank;
  const name = String(b.name || tpl.name).slice(0, 120);
  const after = f.steps.find(s => s.id === +(b.afterId || (b.insertOn && b.insertOn.stepId)));
  const position = after ? after.position + 0.5 : f.steps.length;
  const r = tx(() => {
    materializePaths(f.id);
    let nextTarget = null;
    // insert the new page on a path: source path -> new page -> whatever the path pointed to before
    if (b.insertOn && after) {
      const paths = stepPaths(hydrateStep(get('SELECT * FROM steps WHERE id=?', after.id)), f.steps);
      const pi = Math.min(Math.max(+b.insertOn.pathIndex || 0, 0), paths.length - 1);
      nextTarget = paths[pi].target || null;
      paths[pi]._link = true;
      var linkPaths = paths;
    }
    const slug = uniqueStepSlug(f.id, b.slug || name);
    const r = run('INSERT INTO steps (funnel_id,position,name,slug,type,blocks,settings,updated_at) VALUES (?,?,?,?,?,?,?,?)',
      f.id, position, name, slug, tpl.type, JSON.stringify(freshIds(tpl.blocks())), JSON.stringify({ paths: [{ name: 'Path 1', target: nextTarget, actions: [] }] }), now());
    if (linkPaths) setPaths(after.id, linkPaths.map(p => { if (p._link) { delete p._link; return { ...p, target: slug }; } return p; }));
    reindex(f.id); touch(f.id); return r;
  });
  res.json({ step: hydrateStep(get('SELECT * FROM steps WHERE id=?', r.lastInsertRowid)), funnel: loadFunnel(f.id) });
}));

api.put('/steps/:id/paths', wrap((req, res) => {
  const s = loadStep(+req.params.id), f = loadFunnel(s.funnel_id);
  const slugs = new Set(f.steps.map(x => x.slug));
  const ACTIONS = ['tag', 'status', 'webhook'];
  const paths = ((req.body || {}).paths || []).slice(0, 8).map((p, i) => ({
    name: String(p.name || 'Path ' + (i + 1)).slice(0, 60),
    target: p.target && slugs.has(p.target) && p.target !== s.slug ? p.target : (p.target === s.slug ? s.slug : null),
    minScore: p.minScore === '' || p.minScore == null ? undefined : +p.minScore,
    role: Render.PATH_ROLES[p.role] ? p.role : undefined,
    actions: (p.actions || []).filter(a => ACTIONS.includes(a.type)).slice(0, 10).map(a => ({ type: a.type, value: String(a.value || '').slice(0, 500) }))
  }));
  if (!paths.length) throw new HttpError(400, 'A page needs at least one path');
  setPaths(s.id, paths); touch(s.funnel_id);
  res.json({ funnel: loadFunnel(s.funnel_id) });
}));

function loadStep(id) {
  const s = hydrateStep(get('SELECT * FROM steps WHERE id=?', id));
  if (!s) throw new HttpError(404, 'Step not found');
  return s;
}
// webinar room schedule: keep only known keys
const WEBINAR_KEYS = { mode: v => (['fixed', 'daily', 'evergreen'].includes(v) ? v : 'daily'), time: v => String(v || '19:00').slice(0, 5), startsAt: v => String(v || '').slice(0, 25),
  leadMinutes: Number, delayMinutes: Number, lateCutoffMinutes: Number, replayAfterMinutes: Number, replayHours: Number };
function cleanSettings(st) {
  const out = { ...st };
  if ('webinar' in out) {
    if (!out.webinar || typeof out.webinar !== 'object') out.webinar = null;
    else out.webinar = Object.fromEntries(Object.entries(WEBINAR_KEYS).map(([k, f]) => [k, out.webinar[k] == null ? undefined : f(out.webinar[k])]).filter(([, v]) => v !== undefined && !Number.isNaN(v)));
  }
  return out;
}
api.put('/steps/:id', wrap((req, res) => {
  const s = loadStep(+req.params.id), b = req.body || {};
  if (b.blocks && !Array.isArray(b.blocks)) throw new HttpError(400, 'blocks must be an array');
  const blocks = b.blocks ? b.blocks.filter(x => x && Render.BLOCKS[x.type]).map(x => ({ id: String(x.id || Render.uid()), type: x.type, props: x.props || {}, style: x.style || {} })) : s.blocks;
  run('UPDATE steps SET name=?, slug=?, type=?, blocks=?, settings=?, updated_at=? WHERE id=?',
    b.name != null ? String(b.name).slice(0, 120) : s.name,
    b.slug != null ? uniqueStepSlug(s.funnel_id, b.slug, s.id) : s.slug,
    b.type || s.type, JSON.stringify(blocks), JSON.stringify(b.settings ? { ...s.settings, ...cleanSettings(b.settings) } : s.settings), now(), s.id);
  const updated = loadStep(s.id);
  if (updated.slug !== s.slug) {
    all('SELECT * FROM steps WHERE funnel_id=?', s.funnel_id).map(hydrateStep).forEach(o => {
      if (!Array.isArray(o.settings.paths)) return;
      if (o.settings.paths.some(p => p.target === s.slug)) setPaths(o.id, o.settings.paths.map(p => (p.target === s.slug ? { ...p, target: updated.slug } : p)));
    });
  }
  touch(s.funnel_id);
  res.json({ step: loadStep(s.id) });
}));
api.delete('/steps/:id', wrap((req, res) => {
  const s = loadStep(+req.params.id);
  if (get('SELECT COUNT(*) n FROM steps WHERE funnel_id=?', s.funnel_id).n <= 1) throw new HttpError(400, 'A funnel needs at least one step');
  tx(() => {
    materializePaths(s.funnel_id);
    const steps = all('SELECT * FROM steps WHERE funnel_id=? ORDER BY position', s.funnel_id).map(hydrateStep);
    const me = steps.find(x => x.id === s.id), heir = (me.settings.paths || [])[0]?.target || null;
    steps.forEach(o => { if (o.id !== s.id && o.settings.paths.some(p => p.target === s.slug)) setPaths(o.id, o.settings.paths.map(p => (p.target === s.slug ? { ...p, target: heir === s.slug ? null : heir } : p))); });
    run('DELETE FROM steps WHERE id=?', s.id); reindex(s.funnel_id); touch(s.funnel_id);
  });
  res.json({ funnel: loadFunnel(s.funnel_id) });
}));
api.post('/steps/:id/duplicate', wrap((req, res) => {
  const s = loadStep(+req.params.id);
  const r = tx(() => {
    const r = run('INSERT INTO steps (funnel_id,position,name,slug,type,blocks,settings,updated_at) VALUES (?,?,?,?,?,?,?,?)',
      s.funnel_id, s.position + 0.5, s.name + ' (copy)', uniqueStepSlug(s.funnel_id, s.slug + '-copy'), s.type, JSON.stringify(freshIds(s.blocks)), JSON.stringify(s.settings), now());
    reindex(s.funnel_id); touch(s.funnel_id); return r;
  });
  res.json({ step: loadStep(r.lastInsertRowid), funnel: loadFunnel(s.funnel_id) });
}));
api.post('/funnels/:id/reorder', wrap((req, res) => {
  const f = loadFunnel(+req.params.id), ids = (req.body || {}).ids || [];
  tx(() => { materializePaths(f.id); ids.forEach((id, i) => run('UPDATE steps SET position=? WHERE id=? AND funnel_id=?', i, +id, f.id)); reindex(f.id); touch(f.id); });
  res.json({ funnel: loadFunnel(f.id) });
}));

// uploads (JSON data-URL to keep the stack dependency-free)
const MIME = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'application/pdf': 'pdf' };
api.post('/uploads', wrap((req, res) => {
  const m = String((req.body || {}).data || '').match(/^data:([\w/+.-]+);base64,(.+)$/);
  if (!m || !MIME[m[1]]) throw new HttpError(400, 'Unsupported file. Use PNG, JPG, GIF, WEBP or PDF.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 8 * 1024 * 1024) throw new HttpError(400, 'File too large (max 8 MB)');
  const file = crypto.randomBytes(8).toString('hex') + '.' + MIME[m[1]];
  fs.writeFileSync(path.join(UPLOAD_DIR, file), buf);
  res.json({ url: '/uploads/' + file });
}));
api.get('/uploads', (req, res) => {
  const files = fs.readdirSync(UPLOAD_DIR).filter(f => !f.startsWith('.')).map(f => ({ url: '/uploads/' + f, t: fs.statSync(path.join(UPLOAD_DIR, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t).slice(0, 100);
  res.json({ files });
});

// leads
function leadFilter(q) {
  const where = [], p = [];
  if (q.funnelId) { where.push('l.funnel_id=?'); p.push(+q.funnelId); }
  if (q.status) { where.push('l.status=?'); p.push(q.status); }
  if (q.q) { where.push('(l.email LIKE ? OR l.name LIKE ? OR l.phone LIKE ? OR l.data LIKE ? OR l.tags LIKE ?)'); const s = '%' + q.q + '%'; p.push(s, s, s, s, s); }
  if (q.from) { where.push('substr(l.created_at,1,10)>=?'); p.push(q.from); }
  if (q.to) { where.push('substr(l.created_at,1,10)<=?'); p.push(q.to); }
  return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', p };
}
api.get('/leads', (req, res) => {
  const { sql, p } = leadFilter(req.query);
  const limit = Math.min(+req.query.limit || 50, 500), offset = Math.max(+req.query.offset || 0, 0);
  const total = get(`SELECT COUNT(*) n FROM leads l ${sql}`, ...p).n;
  const rows = all(`SELECT l.*, f.name funnel_name, s.name step_name FROM leads l LEFT JOIN funnels f ON f.id=l.funnel_id LEFT JOIN steps s ON s.id=l.step_id ${sql} ORDER BY l.created_at DESC LIMIT ? OFFSET ?`, ...p, limit, offset);
  res.json({ total, leads: rows.map(hydrateLead) });
});
api.get('/leads.csv', (req, res) => {
  const { sql, p } = leadFilter(req.query);
  const rows = all(`SELECT l.*, f.name funnel_name FROM leads l LEFT JOIN funnels f ON f.id=l.funnel_id ${sql} ORDER BY l.created_at DESC`, ...p).map(hydrateLead);
  const keys = new Set();
  rows.forEach(r => Object.keys(r.data).forEach(k => { if (!['name', 'email', 'phone'].includes(k)) keys.add(k); }));
  const extra = [...keys];
  const cell = v => { v = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const head = ['id', 'created_at', 'funnel', 'name', 'email', 'phone', 'status', 'tags', 'notes', ...extra, 'utm_source', 'utm_medium', 'utm_campaign', 'referrer'];
  const lines = [head.map(cell).join(',')].concat(rows.map(r => [r.id, r.created_at, r.funnel_name, r.name, r.email, r.phone, r.status, r.tags, r.notes,
    ...extra.map(k => r.data[k]), r.utm.utm_source, r.utm.utm_medium, r.utm.utm_campaign, r.utm.referrer].map(cell).join(',')));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('﻿' + lines.join('\r\n'));
});
api.get('/leads/:id', wrap((req, res) => {
  const l = get('SELECT l.*, f.name funnel_name, s.name step_name FROM leads l LEFT JOIN funnels f ON f.id=l.funnel_id LEFT JOIN steps s ON s.id=l.step_id WHERE l.id=?', +req.params.id);
  if (!l) throw new HttpError(404, 'Lead not found');
  const journey = l.visitor_id ? all(`SELECT e.type, e.created_at, s.name step_name FROM events e LEFT JOIN steps s ON s.id=e.step_id WHERE e.funnel_id=? AND e.visitor_id=? ORDER BY e.created_at LIMIT 200`, l.funnel_id, l.visitor_id) : [];
  res.json({ lead: hydrateLead(l), journey });
}));
api.patch('/leads/:id', wrap((req, res) => {
  const b = req.body || {}, l = get('SELECT * FROM leads WHERE id=?', +req.params.id);
  if (!l) throw new HttpError(404, 'Lead not found');
  const statuses = ['new', 'contacted', 'qualified', 'won', 'lost'];
  run('UPDATE leads SET status=?, tags=?, notes=?, name=?, email=?, phone=?, updated_at=? WHERE id=?',
    statuses.includes(b.status) ? b.status : l.status, b.tags != null ? String(b.tags) : l.tags, b.notes != null ? String(b.notes) : l.notes,
    b.name != null ? String(b.name) : l.name, b.email != null ? String(b.email) : l.email, b.phone != null ? String(b.phone) : l.phone, now(), l.id);
  res.json({ lead: hydrateLead(get('SELECT * FROM leads WHERE id=?', l.id)) });
}));
api.delete('/leads/:id', wrap((req, res) => { run('DELETE FROM leads WHERE id=?', +req.params.id); res.json({ ok: true }); }));
api.post('/leads/bulk-delete', wrap((req, res) => {
  const ids = ((req.body || {}).ids || []).map(Number).filter(Boolean);
  tx(() => ids.forEach(id => run('DELETE FROM leads WHERE id=?', id)));
  res.json({ ok: true, deleted: ids.length });
}));

// analytics
function seriesDays(days) { const out = []; for (let i = days - 1; i >= 0; i--) out.push(dayOffset(i)); return out; }
api.get('/analytics', wrap((req, res) => {
  const days = Math.min(Math.max(+req.query.days || 30, 1), 365);
  const since = dayOffset(days - 1), fid = req.query.funnelId ? +req.query.funnelId : null;
  const fw = fid ? ' AND funnel_id=' + fid : '';
  const visitors = get(`SELECT COUNT(DISTINCT funnel_id || ':' || visitor_id) n FROM events WHERE type='view' AND day>=?${fw}`, since).n;
  const views = get(`SELECT COUNT(*) n FROM events WHERE type='view' AND day>=?${fw}`, since).n;
  const leads = get(`SELECT COUNT(*) n FROM leads WHERE substr(created_at,1,10)>=?${fw}`, since).n;
  const vByDay = Object.fromEntries(all(`SELECT day, COUNT(DISTINCT visitor_id) n FROM events WHERE type='view' AND day>=?${fw} GROUP BY day`, since).map(r => [r.day, r.n]));
  const lByDay = Object.fromEntries(all(`SELECT substr(created_at,1,10) day, COUNT(*) n FROM leads WHERE substr(created_at,1,10)>=?${fw} GROUP BY day`, since).map(r => [r.day, r.n]));
  const series = seriesDays(days).map(d => ({ day: d, visitors: vByDay[d] || 0, leads: lByDay[d] || 0 }));
  let steps = [];
  if (fid) {
    const f = loadFunnel(fid);
    steps = f.steps.map(s => {
      const v = get(`SELECT COUNT(DISTINCT visitor_id) n FROM events WHERE step_id=? AND type='view' AND day>=?`, s.id, since).n;
      const pv = get(`SELECT COUNT(*) n FROM events WHERE step_id=? AND type='view' AND day>=?`, s.id, since).n;
      const conv = get(`SELECT COUNT(DISTINCT visitor_id) n FROM events WHERE step_id=? AND type IN ('submit','convert','click') AND day>=?`, s.id, since).n;
      const sl = get(`SELECT COUNT(DISTINCT visitor_id) n FROM events WHERE step_id=? AND type='submit' AND day>=?`, s.id, since).n;
      return { id: s.id, name: s.name, slug: s.slug, type: s.type, visitors: v, views: pv, conversions: conv, optins: sl, rate: v ? +(Math.min(conv, v) / v * 100).toFixed(1) : 0 };
    });
  }
  const sources = all(`SELECT COALESCE(NULLIF(json_extract(utm,'$.utm_source'),''), CASE WHEN json_extract(utm,'$.referrer') IS NOT NULL THEN 'referral' ELSE 'direct' END) src, COUNT(*) n
    FROM leads WHERE substr(created_at,1,10)>=?${fw} GROUP BY src ORDER BY n DESC LIMIT 8`, since);
  const byFunnel = fid ? [] : all(`SELECT f.id, f.name, f.status,
      (SELECT COUNT(DISTINCT visitor_id) FROM events e WHERE e.funnel_id=f.id AND e.type='view' AND e.day>=?) visitors,
      (SELECT COUNT(*) FROM leads l WHERE l.funnel_id=f.id AND substr(l.created_at,1,10)>=?) leads
      FROM funnels f ORDER BY leads DESC, visitors DESC`, since, since).map(r => ({ ...r, conversion: r.visitors ? +(r.leads / r.visitors * 100).toFixed(1) : 0 }));
  res.json({ days, totals: { visitors, views, leads, conversion: visitors ? +(leads / visitors * 100).toFixed(1) : 0 }, series, steps, sources, byFunnel });
}));

api.get('/dashboard', (req, res) => {
  const since = dayOffset(29), today = dayOffset(0);
  const recent = all('SELECT l.*, f.name funnel_name FROM leads l LEFT JOIN funnels f ON f.id=l.funnel_id ORDER BY l.created_at DESC LIMIT 8').map(hydrateLead);
  res.json({
    counts: {
      funnels: get('SELECT COUNT(*) n FROM funnels').n,
      published: get(`SELECT COUNT(*) n FROM funnels WHERE status='published'`).n,
      leads: get('SELECT COUNT(*) n FROM leads').n,
      leadsToday: get('SELECT COUNT(*) n FROM leads WHERE substr(created_at,1,10)=?', today).n,
      leads30: get('SELECT COUNT(*) n FROM leads WHERE substr(created_at,1,10)>=?', since).n,
      visitors30: get(`SELECT COUNT(DISTINCT funnel_id || ':' || visitor_id) n FROM events WHERE type='view' AND day>=?`, since).n
    },
    recent
  });
});

app.use('/api', (req, res, next) => (req.path.startsWith('/public/') || req.path.startsWith('/auth/') ? next() : api(req, res, next)));

// ---------- public API (called by funnel pages) ----------
function cors(res) { res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); }
app.options('/api/public/*', (req, res) => { cors(res); res.sendStatus(204); });
const rate = new Map();
function rateLimit(key, max, windowMs) {
  const t = Date.now(), r = rate.get(key) || { n: 0, t };
  if (t - r.t > windowMs) { r.n = 0; r.t = t; }
  r.n++; rate.set(key, r);
  return r.n <= max;
}
setInterval(() => { const t = Date.now(); for (const [k, v] of rate) if (t - v.t > 3600e3) rate.delete(k); }, 600e3).unref();

app.post('/api/public/event', (req, res) => {
  cors(res);
  const b = req.body || {}, type = String(b.type || '');
  if (!['view', 'click', 'convert'].includes(type) || !rateLimit('ev:' + req.ip, 600, 3600e3)) return res.status(204).end();
  const s = get('SELECT id, funnel_id FROM steps WHERE id=? AND funnel_id=?', +b.stepId, +b.funnelId);
  if (s) { const t = now(); run('INSERT INTO events (funnel_id,step_id,visitor_id,type,day,created_at) VALUES (?,?,?,?,?,?)', s.funnel_id, s.id, String(b.visitorId || '').slice(0, 64), type, t.slice(0, 10), t); }
  res.status(204).end();
});

// Run a path's actions (tag, status, webhook) for a lead. Returns the updated lead.
function runPathActions(leadId, path, s) {
  const hooks = [];
  if (path && Array.isArray(path.actions)) {
    for (const a of path.actions) {
      if (a.type === 'tag' && a.value) {
        const cur = get('SELECT tags FROM leads WHERE id=?', leadId).tags || '';
        const set = new Set(cur.split(',').map(x => x.trim()).filter(Boolean)); a.value.split(',').forEach(x => x.trim() && set.add(x.trim()));
        run('UPDATE leads SET tags=?, updated_at=? WHERE id=?', [...set].join(', '), now(), leadId);
      } else if (a.type === 'status' && ['new', 'contacted', 'qualified', 'won', 'lost'].includes(a.value)) {
        run('UPDATE leads SET status=?, updated_at=? WHERE id=?', a.value, now(), leadId);
      } else if (a.type === 'webhook' && /^https?:\/\//.test(a.value)) hooks.push(a.value);
    }
  }
  const lead = hydrateLead(get('SELECT * FROM leads WHERE id=?', leadId));
  for (const url of hooks) {
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ event: 'path.action', funnel: { id: s.funnel_id, name: s.funnel_name }, path: path.name, lead }) })
      .catch(e => console.warn('[path webhook] failed', e.message));
  }
  return lead;
}

// A visitor clicked a button that sends them down a path (e.g. a webinar offer): run that path's actions on their lead
app.post('/api/public/path', (req, res) => {
  cors(res);
  const b = req.body || {};
  if (!rateLimit('path:' + req.ip, 300, 3600e3)) return res.status(204).end();
  const s = get('SELECT s.id, s.funnel_id, s.settings, f.name funnel_name FROM steps s JOIN funnels f ON f.id=s.funnel_id WHERE s.id=? AND s.funnel_id=?', +b.stepId, +b.funnelId);
  const vid = String(b.visitorId || '').slice(0, 64);
  const lead = s && vid ? get('SELECT id FROM leads WHERE funnel_id=? AND visitor_id=? ORDER BY id DESC LIMIT 1', s.funnel_id, vid) : null;
  const path = s && (J(s.settings, {}).paths || [])[+b.pathIndex || 0];
  if (lead && path) runPathActions(lead.id, path, s);
  res.status(204).end();
});

app.post('/api/public/lead', wrap(async (req, res) => {
  cors(res);
  const b = req.body || {};
  if (!rateLimit('lead:' + req.ip, 60, 3600e3)) throw new HttpError(429, 'Too many submissions, please try again later.');
  const s = get('SELECT s.id, s.funnel_id, s.settings, f.webhook_url, f.name funnel_name, f.status FROM steps s JOIN funnels f ON f.id=s.funnel_id WHERE s.id=? AND s.funnel_id=?', +b.stepId, +b.funnelId);
  if (!s) throw new HttpError(404, 'This form is no longer available');
  const data = {};
  for (const [k, v] of Object.entries(b.data || {}).slice(0, 60)) {
    if (k === '_hp') { if (v) return res.json({ ok: true }); continue; } // honeypot
    data[String(k).slice(0, 60)] = typeof v === 'object' ? v : String(v).slice(0, 5000);
  }
  const email = String(data.email || '').trim().toLowerCase();
  if (data.email != null && !/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Please enter a valid email address');
  const name = String(data.name || [data.first_name, data.last_name].filter(Boolean).join(' ') || '').trim();
  const phone = String(data.phone || '').trim();
  const vid = String(b.visitorId || '').slice(0, 64), t = now();
  // multi-step forms: merge answers into the visitor's existing lead for this funnel
  const existing = vid ? get('SELECT * FROM leads WHERE funnel_id=? AND visitor_id=? ORDER BY id DESC LIMIT 1', s.funnel_id, vid) : null;
  let id;
  if (existing && (!email || !existing.email || existing.email === email)) {
    const merged = { ...J(existing.data, {}), ...data };
    run('UPDATE leads SET data=?, email=COALESCE(NULLIF(?,\'\'),email), name=COALESCE(NULLIF(?,\'\'),name), phone=COALESCE(NULLIF(?,\'\'),phone), step_id=?, updated_at=? WHERE id=?',
      JSON.stringify(merged), email, name, phone, s.id, t, existing.id);
    id = existing.id;
  } else {
    const utm = {};
    Object.entries(b.utm || {}).slice(0, 12).forEach(([k, v]) => { utm[String(k).slice(0, 40)] = String(v).slice(0, 500); });
    id = run('INSERT INTO leads (funnel_id,step_id,visitor_id,email,name,phone,data,utm,ip,user_agent,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      s.funnel_id, s.id, vid, email, name, phone, JSON.stringify(data), JSON.stringify(utm), req.ip, String(req.headers['user-agent'] || '').slice(0, 300), t, t).lastInsertRowid;
  }
  run('INSERT INTO events (funnel_id,step_id,visitor_id,type,day,created_at) VALUES (?,?,?,?,?,?)', s.funnel_id, s.id, vid, 'submit', t.slice(0, 10), t);
  // path actions (Funnelr-style "after opt-in" actions)
  const path = (J(s.settings, {}).paths || [])[+b.pathIndex || 0];
  const lead = runPathActions(id, path, s);
  if (s.webhook_url && /^https?:\/\//.test(s.webhook_url)) {
    fetch(s.webhook_url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ event: existing ? 'lead.updated' : 'lead.created', funnel: { id: s.funnel_id, name: s.funnel_name }, lead }) })
      .catch(e => console.warn('[webhook] failed for funnel', s.funnel_id, e.message));
  }
  res.json({ ok: true, leadId: id });
}));

// ---------- public funnel pages ----------
function renderStep(req, res, slug, stepSlug) {
  const f = hydrateFunnel(get('SELECT * FROM funnels WHERE slug=?', slug));
  const isAdmin = !!currentUser(req);
  const preview = req.query.preview === '1' && isAdmin;
  if (!f || (f.status !== 'published' && !isAdmin)) return res.status(404).send(notFound());
  const steps = all('SELECT * FROM steps WHERE funnel_id=? ORDER BY position', f.id).map(hydrateStep);
  const step = stepSlug ? steps.find(s => s.slug === stepSlug) : steps[0];
  if (!step) return res.status(404).send(notFound());
  if (f.expires_at && !isAdmin && new Date(f.expires_at).getTime() < Date.now()) {
    if (f.expired_url && /^https?:\/\//.test(f.expired_url)) return res.redirect(302, f.expired_url);
    return res.status(410).send(notFound().replace('404', 'Closed').replace('This page is not available.', 'This offer has ended.'));
  }
  const query = preview ? '?preview=1' : '';
  res.setHeader('Cache-Control', 'no-store');
  const embed = req.query.embed === '1';
  res.send(Render.renderPage({ funnel: f, step, steps, preview: preview || f.status !== 'published', query, embed }));
}
function notFound() {
  return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found</title><body style="font:16px system-ui;display:grid;place-items:center;min-height:90vh;color:#334155;margin:0"><div style="text-align:center"><h1 style="font-size:48px;margin:0">404</h1><p>This page is not available.</p></div>';
}
app.get('/f/:slug', (req, res) => renderStep(req, res, req.params.slug));
app.get('/f/:slug/:step', (req, res) => renderStep(req, res, req.params.slug, req.params.step));

// ---------- static ----------
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', setHeaders: r => r.setHeader('X-Content-Type-Options', 'nosniff') }));
app.use('/samples', express.static(path.join(__dirname, 'public/samples'), { maxAge: '7d' }));
app.use('/shared', express.static(path.join(__dirname, 'public/shared')));
app.use('/runtime', express.static(path.join(__dirname, 'public/runtime')));
app.use('/admin', express.static(path.join(__dirname, 'public/admin')));
app.get('/', (req, res) => res.redirect('/admin/'));

app.use((err, req, res, next) => {
  const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong' : err.message });
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`FunnelForge running → http://localhost:${PORT}/admin/`));
  setInterval(() => run('DELETE FROM sessions WHERE expires_at<?', Date.now()), 3600e3).unref();
}
module.exports = app;
