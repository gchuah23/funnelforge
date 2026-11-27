'use strict';
/*
 * AI page writer: turns a plain-language brief into a complete funnel
 * (pages, blocks, copy, paths, tags, theme) using Claude with structured outputs.
 * The result goes through the same importer as a funnel file, so it is always a reviewable draft.
 */
const Anthropic = require('@anthropic-ai/sdk');
const Render = require('./public/shared/render');
const { PAGE_TYPES } = require('./templates');

const MODELS = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5 (best writing)' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5 (about half the cost)' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5 (cheapest)' }
];
const STEP_TYPES = PAGE_TYPES.map(t => t.id);
const BLOCK_TYPES = Object.keys(Render.BLOCKS);
const FONTS = Object.keys(Render.FONTS);

// Response schema. Block props vary per block type, so they travel as a JSON string and are parsed and checked afterwards.
const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['name', 'theme', 'steps'],
  properties: {
    name: { type: 'string' },
    theme: {
      type: 'object', additionalProperties: false,
      required: ['primary', 'bg', 'text', 'muted', 'surface', 'font', 'headingFont'],
      properties: {
        primary: { type: 'string' }, bg: { type: 'string' }, text: { type: 'string' }, muted: { type: 'string' }, surface: { type: 'string' },
        font: { type: 'string', enum: FONTS }, headingFont: { type: 'string', enum: FONTS }
      }
    },
    steps: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['name', 'slug', 'type', 'webinar_room', 'blocks', 'paths'],
        properties: {
          name: { type: 'string' }, slug: { type: 'string' }, type: { type: 'string', enum: STEP_TYPES },
          webinar_room: { type: 'boolean' },
          blocks: {
            type: 'array',
            items: {
              type: 'object', additionalProperties: false, required: ['type', 'props_json', 'dark'],
              properties: { type: { type: 'string', enum: BLOCK_TYPES }, props_json: { type: 'string' }, dark: { type: 'boolean' } }
            }
          },
          paths: {
            type: 'array',
            items: {
              type: 'object', additionalProperties: false, required: ['name', 'target', 'role', 'tags'],
              properties: {
                name: { type: 'string' }, target: { type: 'string' },
                role: { type: 'string', enum: ['', 'waiting', 'late', 'replay'] }, tags: { type: 'string' }
              }
            }
          }
        }
      }
    }
  }
};

function catalog() {
  return BLOCK_TYPES.map(t => `- ${t} (${Render.BLOCKS[t].label}): ${JSON.stringify(Render.BLOCKS[t].defaults)}`).join('\n');
}

const SYSTEM = `You write complete, ready-to-review marketing funnels for FunnelForge, a funnel builder.

Output one funnel as JSON matching the schema. The person will review and edit everything before publishing.

## Structure
- steps: the pages in order. The first step is the entry page. Each slug is short, lowercase and hyphenated, and unique.
- Each step has paths: where visitors go next. target is another step's slug, or "" to end the funnel. Path 0 is where "next" buttons and forms go.
- tags: comma-separated tags added to the lead when a visitor takes that path (after a form, or by clicking a button linked to the path once they have opted in). Use them to segment people for follow-up emails, e.g. "webinar-registered".
- Paths may point back to an earlier or shared page (paths can merge), e.g. late and replay visitors can share the same offer page.

## Webinars
For a webinar funnel use: registration (opt-in form) -> confirmation -> a webinar room step (webinar_room: true) -> offer pages.
The webinar room is the link people use to attend. It routes by schedule, so give it these paths in addition to its offer paths:
role "waiting" -> a waiting-room page (with a countdown block {"mode":"webinar","advance":true} whose path 0 goes back to the room),
role "late" -> a late page, role "replay" -> a replay page. Offer paths have role "".
Buttons in the room that sell something use {"type":"path","target":N} actions so each offer runs its own path and tags.
Countdowns on registration/confirmation pages use {"mode":"webinar"}. Put a live stream embed block in the room.

## Blocks
Each block: type, props_json (a JSON object string with that block's props; omit props you do not need, defaults fill the rest) and dark (true for a dark, high-contrast section).
Block types with their default props:
${catalog()}

Button/link actions: {"type":"next"} (path 0), {"type":"path","target":N}, {"type":"step","target":"<slug>"}, {"type":"url","target":"https://..."}.
Text supports **bold**, *italic* and [links](https://...).

## Honesty
- Never invent testimonials, reviews, statistics, sales numbers, awards, credentials or quotes. Where social proof belongs, use a testimonials or stats block with clearly marked placeholders like "[Reader quote]" / "[Name]", or leave it out.
- If the brief includes a webinar plan: 'Sell directly' means offer buttons on the live/replay pages; 'Book a call' means a shorter webinar whose paths lead to an application and booking page. Build the registration headline from the one-sentence promise, speak to the stuck problem and what they already tried, and use the search-bar phrase in the hook.
- Use facts only from the brief. Mark anything the person must supply in [square brackets].
- Links you are not given: use https://YOUR-LINK-<what-it-is> so they are easy to find and replace.

## Style
Write specific, vivid, benefit-led copy in the brief's language and voice. Keep pages focused: one main action per page. Choose theme colours with readable contrast (text on bg, white button text on primary).`;

function getClient(apiKey) {
  return new Anthropic(apiKey ? { apiKey } : {});
}

/** Ask Claude for a funnel. Returns funnel data in FunnelForge's import format. */
async function writeFunnel({ brief, model, apiKey, client }) {
  client = client || getClient(apiKey);
  const req = {
    model: MODELS.some(m => m.id === model) ? model : MODELS[0].id,
    max_tokens: 64000,
    system: SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: 'Write this funnel:\n\n' + String(brief).slice(0, 8000) }]
  };
  // Opus/Sonnet: fall back to another model server-side if a request is declined by a safety classifier
  const withFallback = req.model !== 'claude-haiku-5-5';
  const msg = withFallback
    ? await client.beta.messages.stream({ ...req, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }).finalMessage()
    : await client.messages.stream(req).finalMessage();
  if (msg.stop_reason === 'refusal') throw Object.assign(new Error('The AI declined to write this funnel. Try rewording the brief.'), { status: 422 });
  if (msg.stop_reason === 'max_tokens') throw Object.assign(new Error('The funnel was too long to finish. Ask for fewer pages.'), { status: 422 });
  const text = (msg.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  let out;
  try { out = JSON.parse(text); } catch (e) { throw Object.assign(new Error('The AI returned something unreadable. Please try again.'), { status: 502 }); }
  return { data: toFunnelData(out), usage: msg.usage, model: msg.model };
}

/** Convert the model's output into FunnelForge's funnel-file format (validated again by the importer). */
function toFunnelData(out) {
  const steps = (out.steps || []).slice(0, 20);
  const slugs = new Set(steps.map(s => s.slug));
  return {
    funnelforge: 1,
    funnel: { name: String(out.name || 'AI funnel').slice(0, 120), format: 'ai', theme: out.theme || {} },
    steps: steps.map(s => {
      const blocks = (s.blocks || []).filter(b => Render.BLOCKS[b.type]).map(b => {
        let props = {};
        try { props = JSON.parse(b.props_json || '{}'); } catch (e) { props = {}; }
        if (!props || typeof props !== 'object' || Array.isArray(props)) props = {};
        return Render.makeBlock(b.type, props, b.dark ? { bg: '#111827', textColor: '#ffffff' } : {});
      });
      const paths = (s.paths || []).slice(0, 8).map((p, i) => ({
        name: String(p.name || 'Path ' + (i + 1)).slice(0, 60),
        target: p.target && slugs.has(p.target) ? p.target : null,
        role: s.webinar_room && Render.PATH_ROLES[p.role] ? p.role : undefined,
        actions: String(p.tags || '').trim() ? [{ type: 'tag', value: String(p.tags).slice(0, 300) }] : []
      }));
      const settings = { paths: paths.length ? paths : [{ name: 'Path 1', target: null, actions: [] }] };
      if (s.webinar_room) settings.webinar = { mode: 'daily', time: '19:00', leadMinutes: 15, delayMinutes: 15, startsAt: '', lateCutoffMinutes: 15, replayAfterMinutes: 120, replayHours: 48 };
      return { name: s.name, slug: s.slug, type: s.type, blocks, settings };
    })
  };
}

module.exports = { writeFunnel, toFunnelData, MODELS, SCHEMA };
