# FunnelForge

A self-hosted funnel builder for lead generation and sales: pick a funnel format, edit every step in a drag-and-drop builder, publish to a public URL, and collect leads with analytics.

## Quick start

Requires **Node.js 22.5 or newer** (it uses the built-in `node:sqlite` database, so nothing else needs to be installed).

```bash
npm install
npm start
```

Open **http://localhost:3000/admin/**. On first run you create the owner account. After that:

1. **Funnel formats** → pick a format → name it. It opens in the **funnel flow**.
2. In the flow, hover a page to edit it, click **+** to insert a page (pick a page type, then a design), and click a path or action to change where visitors go and what happens when they opt in.
3. In the page editor, drag in blocks and double-click text to edit it inline. Changes autosave.
4. Click **🚀 Publish**. The funnel is live at `http://localhost:3000/f/<funnel-slug>`.
5. Leads appear under **Leads**. Traffic and conversion appear under **Analytics**.

Run the API test suite with `npm test`. Use `npm run dev` to auto-restart on code changes.

### Configuration (environment variables)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DATA_DIR` | `./data` | Where the SQLite database lives (`funnels.db`) |
| `UPLOAD_DIR` | `./uploads` | Uploaded images |

Back up by copying `data/` and `uploads/`.

## Features

**Funnel formats (12 ready-made multi-step funnels)**

| Format | Steps |
|---|---|
| Lead Magnet | Opt-in → Thank you / download |
| Webinar Registration | Registration (countdown) → Confirmation → Replay & offer |
| Sales Page | Long-form sales page → Order form → Order confirmed |
| Tripwire Offer | Free opt-in → One-time offer (timer) → Thank you |
| Application Funnel | Landing → Application part 1 → part 2 → Book a call |
| Quiz Funnel | Intro → Scored quiz → (score < 16) Email gate → Result · (score ≥ 16) VIP call request, tagged `hot-lead` |
| Free Consultation | Request form → Confirmation + calendar embed |
| Product Launch Waitlist | Waitlist (launch countdown) → Share page |
| Challenge / Event | Sign-up → Welcome |
| Survey Funnel | Survey questions → Reward claim |
| Coupon / Discount | Claim (timer) → Code reveal |
| Blank | Page → Thank you |

**Funnel flow (modelled on Funnelr)**
- Each funnel is a flowchart: *Start funnel → page → path(s) → actions → next page / funnel ends*.
- **Paths** branch the funnel. Buttons and forms choose a path ("Follow a specific path…"), and quizzes can route by score (each path has a minimum score).
- **Actions** run when a visitor opts in on a path: add tags to the lead, set the lead status, or POST the lead to a webhook (Zapier, Make, n8n, a CRM).
- Insert a page anywhere with **+**, and paths re-link automatically. Deleting a page heals the flow. Pages that aren't connected are listed separately.
- Zoom and drag-to-pan. Each node shows visitors and conversion.
- **Funnel expiry:** close a funnel at a set date and time, then show "offer ended" or redirect.

**Page types and design library**
- 11 page types, matching Funnelr: Opt-in, Form, Webinar, Launch, Bridge, Sales, Checkout, Upsell, Booking, Thank you, Custom.
- 29 page designs across them, including webinar registration, waiting room, replay and late pages, launch video series, video and story bridges, and order-summary checkout.

**Builder**
- 22 blocks: columns (2–4, stacking on mobile), hero, heading, text, image, button, opt-in form, quiz, quiz result, video (YouTube/Vimeo/Loom/mp4), countdown (fixed date or evergreen per visitor), features, bullet list, testimonials, pricing, FAQ, stats, step progress bar, guarantee, custom HTML/embed (Calendly, Typeform…), spacer, footer.
- Drag blocks from the palette, drag to reorder, or use the block toolbar. Undo/redo, duplicate, delete.
- Keyboard: `Ctrl/Cmd+Z` undo, `Ctrl/Cmd+Shift+Z` redo, `Ctrl/Cmd+D` duplicate, `Del` delete, `Alt+↑/↓` move, `Ctrl/Cmd+S` save, `Esc` deselect.
- Desktop, tablet and mobile preview, with per-block "hide on mobile/desktop".
- Inline editing: double-click a headline, text, button label and more to edit it on the canvas.
- Per-funnel theme: colour presets, brand colours, Google Fonts, corner radius.
- Steps: add (blank, opt-in, sales, quiz, application, webinar, booking, upsell, thank you), duplicate, delete, rename, change URL, drag to reorder.
- Per-step SEO title, description and social share image.
- Image uploads and a media library.

**Forms and leads**
- Configurable fields: text, email, phone, number, website, date, long text, dropdown, multiple choice, consent checkbox, hidden values.
- Multi-step forms in one funnel are merged into one lead per visitor (application funnels).
- Quiz answers and score are attached to the lead.
- UTM parameters, referrer, fbclid/gclid captured automatically.
- Leads CRM: search, filter by funnel or status, status pipeline (new → contacted → qualified → won/lost), tags, notes, visitor journey timeline, bulk delete, CSV export.
- Per-funnel **webhook**: every new or updated lead is POSTed as JSON. Use it to connect Zapier, Make, n8n, your email tool or your CRM.

**Publishing and analytics**
- Draft funnels are hidden from the public (404) but previewable when you are signed in (`?preview=1`, not tracked).
- Per-funnel tracking code for `<head>` and before `</body>` (Meta Pixel, Google Analytics, chat widgets).
- Dashboard with KPIs, a 30-day chart, recent leads and top funnels.
- Analytics: unique visitors, page views, leads, opt-in rate, a daily chart, step-by-step flow with drop-off, and lead sources.

## Architecture

```
server.js                 Express app: auth, admin API, public lead/event API, page rendering
db.js                     SQLite schema (users, sessions, funnels, steps, leads, events)
templates.js              Funnel formats and step templates
public/shared/render.js   Block catalogue + renderer, shared by the server and the builder
public/runtime/runtime.js Script on published pages: tracking, forms, quizzes, countdowns
public/admin/             Admin single-page app (no build step); flow.js = funnel flowchart
test/api.test.js          End-to-end API test
```

- A **funnel** has **steps** (pages). Each step is a JSON list of **blocks** (`{id, type, props, style}`) plus `settings.paths`: `[{name, target, minScore?, actions:[{type, value}]}]`. Paths define the flow, so page order only matters for the entry page.
- The same renderer produces the builder canvas and the public page, so the editor matches what visitors see. Its CSS is scoped to `.frp` and uses container queries, so the mobile preview inside the builder is accurate.
- Published pages are server-rendered HTML (fast and SEO-friendly). A small script handles form posts, quiz flow, countdowns and analytics events.
- Analytics are first-party: `view`, `click`, `convert` and `submit` events keyed by an anonymous visitor id kept in localStorage.
- Auth uses scrypt password hashes and HttpOnly session cookies. Login and public endpoints are rate-limited.

## Going to production

- Run behind a reverse proxy with HTTPS (Caddy, Nginx, Cloudflare Tunnel) and point your domain at it. Funnels are served at `/f/<funnel>/<step>`.
- Keep `data/` on persistent storage.
- **Payments:** the Sales and Tripwire formats link to an external checkout. Paste a Stripe Payment Link or PayPal URL into the button or pricing block. FunnelForge does not process cards itself.
- **Email:** FunnelForge stores leads but does not send email. Use the webhook to push leads into your email platform (Mailchimp, ConvertKit, ActiveCampaign…) via Zapier, Make or n8n.

## Not included yet

These would be natural next steps: custom domains per funnel, built-in email sequences, native Stripe checkout, A/B page variants, team members and roles, and an AI page writer. Funnelr's wider suite (contacts, pipelines, courses, webinars, affiliates, blog, AI agents) is deliberately out of scope.
