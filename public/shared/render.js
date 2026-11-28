/*
 * Shared page renderer + block catalogue.
 * Used by the server (public funnel pages) and by the admin builder canvas,
 * so what you see in the editor is exactly what visitors get.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FunnelRender = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- helpers ----------
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function safeUrl(u) {
    u = String(u || '').trim();
    if (!u) return '#';
    if (/^(https?:|mailto:|tel:|#|\/)/i.test(u)) return u;
    if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(u)) return 'https://' + u;
    return '#';
  }
  // tiny inline markdown: **bold**, *italic*, [text](url), newlines
  function rich(s) {
    var out = esc(s);
    out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>');
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, t, u) {
      return '<a href="' + esc(safeUrl(u.replace(/&amp;/g, '&'))) + '">' + t + '</a>';
    });
    return out.replace(/\n/g, '<br>');
  }
  function lines(s) { return String(s || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean); }
  function uid() { return 'b' + Math.random().toString(36).slice(2, 9); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // ---------- block catalogue ----------
  // field kinds: text, textarea, number, color, select, checkbox, image, action, list, fields
  var ACTION_FIELD = { key: 'action', label: 'When clicked', kind: 'action' };
  var BLOCKS = {
    hero: {
      label: 'Hero', icon: '★', group: 'Layout',
      defaults: { eyebrow: 'FREE GUIDE', headline: 'Your big, bold promise goes here', subheadline: 'One sentence that explains who this is for and what they get.', buttonText: 'Get instant access', action: { type: 'next' }, image: '', layout: 'stacked' },
      style: { bg: '', textColor: '', align: 'center', padY: 72, width: 'normal' },
      fields: [
        { key: 'eyebrow', label: 'Eyebrow', kind: 'text' },
        { key: 'headline', label: 'Headline', kind: 'textarea' },
        { key: 'subheadline', label: 'Sub-headline', kind: 'textarea' },
        { key: 'buttonText', label: 'Button text (blank hides)', kind: 'text' },
        ACTION_FIELD,
        { key: 'image', label: 'Image', kind: 'image' },
        { key: 'layout', label: 'Layout', kind: 'select', options: [['stacked', 'Stacked'], ['split', 'Image right'], ['splitLeft', 'Image left']] }
      ]
    },
    heading: {
      label: 'Heading', icon: 'H', group: 'Basic',
      defaults: { text: 'Section heading', level: 'h2', sub: '' },
      style: { align: 'center', padY: 24, width: 'normal' },
      fields: [
        { key: 'text', label: 'Text', kind: 'textarea' },
        { key: 'sub', label: 'Small text above', kind: 'text' },
        { key: 'level', label: 'Size', kind: 'select', options: [['h1', 'Extra large'], ['h2', 'Large'], ['h3', 'Medium']] }
      ]
    },
    text: {
      label: 'Text', icon: '¶', group: 'Basic',
      defaults: { text: 'Write something persuasive. Use **bold**, *italic* and [links](https://example.com).', size: 'md' },
      style: { align: 'center', padY: 16, width: 'narrow' },
      fields: [
        { key: 'text', label: 'Text', kind: 'textarea', help: '**bold**, *italic*, [link](url)' },
        { key: 'size', label: 'Size', kind: 'select', options: [['sm', 'Small'], ['md', 'Normal'], ['lg', 'Large']] }
      ]
    },
    image: {
      label: 'Image', icon: '▣', group: 'Basic',
      defaults: { src: '', alt: '', maxWidth: 720, rounded: true, link: '' },
      style: { align: 'center', padY: 16, width: 'normal' },
      fields: [
        { key: 'src', label: 'Image', kind: 'image' },
        { key: 'alt', label: 'Alt text', kind: 'text' },
        { key: 'maxWidth', label: 'Max width (px)', kind: 'number' },
        { key: 'rounded', label: 'Rounded corners', kind: 'checkbox' },
        { key: 'link', label: 'Link URL (optional)', kind: 'text' }
      ]
    },
    button: {
      label: 'Button', icon: '⬭', group: 'Basic',
      defaults: { text: 'Yes, I want this!', sub: '', action: { type: 'next' }, size: 'lg', variant: 'solid', fullWidth: false },
      style: { align: 'center', padY: 20, width: 'normal' },
      fields: [
        { key: 'text', label: 'Button text', kind: 'text' },
        { key: 'sub', label: 'Small text under button', kind: 'text' },
        ACTION_FIELD,
        { key: 'size', label: 'Size', kind: 'select', options: [['md', 'Medium'], ['lg', 'Large'], ['xl', 'Extra large']] },
        { key: 'variant', label: 'Style', kind: 'select', options: [['solid', 'Solid'], ['outline', 'Outline']] },
        { key: 'fullWidth', label: 'Full width', kind: 'checkbox' }
      ]
    },
    form: {
      label: 'Opt-in form', icon: '✉', group: 'Capture',
      defaults: {
        title: '', fields: [
          { name: 'name', label: 'First name', type: 'text', required: true, placeholder: 'Your first name' },
          { name: 'email', label: 'Email', type: 'email', required: true, placeholder: 'you@example.com' }
        ],
        buttonText: 'Send it to me', privacy: 'We respect your privacy. Unsubscribe anytime.',
        onSubmit: { type: 'next' }, message: 'Thanks! Check your inbox.', card: true
      },
      style: { align: 'center', padY: 32, width: 'narrow' },
      fields: [
        { key: 'title', label: 'Form title', kind: 'text' },
        { key: 'fields', label: 'Fields', kind: 'fields' },
        { key: 'buttonText', label: 'Button text', kind: 'text' },
        { key: 'privacy', label: 'Privacy note', kind: 'text' },
        { key: 'onSubmit', label: 'After submit', kind: 'action', allowMessage: true },
        { key: 'message', label: 'Success message (if "show message")', kind: 'text' },
        { key: 'card', label: 'Show as card', kind: 'checkbox' }
      ]
    },
    quiz: {
      label: 'Quiz / survey', icon: '?', group: 'Capture',
      defaults: {
        questions: [
          { q: 'What best describes you?', options: 'Just starting out|0\nGrowing steadily|5\nScaling fast|10' },
          { q: 'What is your biggest challenge?', options: 'Getting traffic|0\nConverting leads|5\nRetaining customers|10' }
        ],
        onComplete: { type: 'next' }, showProgress: true
      },
      style: { align: 'center', padY: 40, width: 'narrow' },
      fields: [
        { key: 'questions', label: 'Questions', kind: 'list', item: { q: 'New question', options: 'Option A|0\nOption B|5' }, sub: [
          { key: 'q', label: 'Question', kind: 'text' },
          { key: 'options', label: 'Answers (one per line, "Answer|points")', kind: 'textarea' }
        ] },
        { key: 'onComplete', label: 'When finished', kind: 'action', allowScore: true },
        { key: 'showProgress', label: 'Show progress bar', kind: 'checkbox' }
      ]
    },
    quizResult: {
      label: 'Quiz result', icon: '✓', group: 'Capture',
      defaults: { results: [
        { min: 0, title: 'The Starter', text: 'You are at the beginning of your journey. Here is what to focus on first…' },
        { min: 8, title: 'The Builder', text: 'You have momentum. The next step is a repeatable system…' },
        { min: 15, title: 'The Scaler', text: 'You are ready to scale. Let us talk about leverage…' }
      ] },
      style: { align: 'center', padY: 40, width: 'narrow' },
      fields: [
        { key: 'results', label: 'Outcomes (shown when score ≥ min)', kind: 'list', item: { min: 0, title: 'Outcome', text: '' }, sub: [
          { key: 'min', label: 'Minimum score', kind: 'number' },
          { key: 'title', label: 'Title', kind: 'text' },
          { key: 'text', label: 'Text', kind: 'textarea' }
        ] }
      ]
    },
    video: {
      label: 'Video', icon: '▶', group: 'Media',
      defaults: { url: '', caption: '', poster: '' },
      style: { align: 'center', padY: 24, width: 'normal' },
      fields: [
        { key: 'url', label: 'YouTube, Vimeo, Loom or .mp4 URL', kind: 'text' },
        { key: 'poster', label: 'Cover image (for .mp4 videos)', kind: 'image' },
        { key: 'caption', label: 'Caption', kind: 'text' }
      ]
    },
    countdown: {
      label: 'Countdown', icon: '⏱', group: 'Urgency',
      defaults: { mode: 'evergreen', date: '', minutes: 15, label: 'This offer expires in', expired: 'This offer has expired.' },
      style: { align: 'center', padY: 24, width: 'normal' },
      fields: [
        { key: 'label', label: 'Label', kind: 'text' },
        { key: 'mode', label: 'Type', kind: 'select', options: [['evergreen', 'Evergreen (per visitor)'], ['date', 'Fixed date & time'], ['webinar', 'Until the webinar starts']] },
        { key: 'advance', label: 'When it reaches zero, go to the next page', kind: 'checkbox' },
        { key: 'minutes', label: 'Evergreen minutes', kind: 'number' },
        { key: 'date', label: 'End date/time (YYYY-MM-DDTHH:MM)', kind: 'text' },
        { key: 'expired', label: 'Text when expired', kind: 'text' }
      ]
    },
    features: {
      label: 'Features', icon: '▦', group: 'Content',
      defaults: { columns: 3, items: [
        { icon: '⚡', title: 'Fast results', text: 'Explain the benefit in a sentence.' },
        { icon: '🎯', title: 'Laser focused', text: 'Explain the benefit in a sentence.' },
        { icon: '🛡', title: 'Risk free', text: 'Explain the benefit in a sentence.' }
      ] },
      style: { align: 'center', padY: 40, width: 'wide' },
      fields: [
        { key: 'columns', label: 'Columns', kind: 'select', options: [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']] },
        { key: 'items', label: 'Items', kind: 'list', item: { icon: '✓', title: 'Feature', text: '' }, sub: [
          { key: 'icon', label: 'Icon / emoji', kind: 'text' },
          { key: 'title', label: 'Title', kind: 'text' },
          { key: 'text', label: 'Text', kind: 'textarea' }
        ] }
      ]
    },
    checklist: {
      label: 'Bullet list', icon: '☰', group: 'Content',
      defaults: { title: 'Inside you will discover:', items: 'The 3-step framework top performers use\nThe #1 mistake that kills conversions\nA plug-and-play checklist you can use today', icon: '✓' },
      style: { align: 'left', padY: 24, width: 'narrow' },
      fields: [
        { key: 'title', label: 'Title', kind: 'text' },
        { key: 'items', label: 'Items (one per line)', kind: 'textarea' },
        { key: 'icon', label: 'Bullet icon', kind: 'text' }
      ]
    },
    testimonials: {
      label: 'Testimonials', icon: '❝', group: 'Content',
      defaults: { items: [
        { quote: 'This changed the way I run my business. Highly recommended.', name: 'Alex M.', role: 'Founder', avatar: '' },
        { quote: 'Clear, actionable and worth every minute.', name: 'Priya S.', role: 'Coach', avatar: '' }
      ] },
      style: { align: 'center', padY: 40, width: 'wide' },
      fields: [
        { key: 'items', label: 'Testimonials', kind: 'list', item: { quote: 'Quote', name: 'Name', role: '', avatar: '' }, sub: [
          { key: 'quote', label: 'Quote', kind: 'textarea' },
          { key: 'name', label: 'Name', kind: 'text' },
          { key: 'role', label: 'Role / company', kind: 'text' },
          { key: 'avatar', label: 'Photo', kind: 'image' }
        ] }
      ]
    },
    pricing: {
      label: 'Pricing', icon: '$', group: 'Sales',
      defaults: { plans: [
        { name: 'Starter', price: '$27', period: 'one-time', features: 'Core training\nWorkbook\nLifetime access', buttonText: 'Get Starter', link: '', highlight: false },
        { name: 'Pro', price: '$97', period: 'one-time', features: 'Everything in Starter\nTemplates & swipe files\nPrivate community', buttonText: 'Get Pro', link: '', highlight: true }
      ] },
      style: { align: 'center', padY: 48, width: 'wide' },
      fields: [
        { key: 'plans', label: 'Plans', kind: 'list', item: { name: 'Plan', price: '$0', period: '', features: '', buttonText: 'Buy now', link: '', highlight: false }, sub: [
          { key: 'name', label: 'Name', kind: 'text' },
          { key: 'price', label: 'Price', kind: 'text' },
          { key: 'period', label: 'Period', kind: 'text' },
          { key: 'features', label: 'Features (one per line)', kind: 'textarea' },
          { key: 'buttonText', label: 'Button text', kind: 'text' },
          { key: 'link', label: 'Checkout link (Stripe/PayPal URL, blank = next step)', kind: 'text' },
          { key: 'highlight', label: 'Highlight', kind: 'checkbox' }
        ] }
      ]
    },
    faq: {
      label: 'FAQ', icon: '⁇', group: 'Content',
      defaults: { title: 'Frequently asked questions', items: [
        { q: 'How quickly will I get access?', a: 'Instantly. You will be redirected right after signing up.' },
        { q: 'Is this really free?', a: 'Yes, 100% free. No credit card required.' }
      ] },
      style: { align: 'left', padY: 40, width: 'narrow' },
      fields: [
        { key: 'title', label: 'Title', kind: 'text' },
        { key: 'items', label: 'Questions', kind: 'list', item: { q: 'Question?', a: 'Answer.' }, sub: [
          { key: 'q', label: 'Question', kind: 'text' },
          { key: 'a', label: 'Answer', kind: 'textarea' }
        ] }
      ]
    },
    stats: {
      label: 'Stats', icon: '#', group: 'Content',
      defaults: { items: [{ value: '10,000+', label: 'Students' }, { value: '4.9/5', label: 'Average rating' }, { value: '30-day', label: 'Guarantee' }] },
      style: { align: 'center', padY: 32, width: 'wide' },
      fields: [
        { key: 'items', label: 'Stats', kind: 'list', item: { value: '100', label: 'Label' }, sub: [
          { key: 'value', label: 'Value', kind: 'text' },
          { key: 'label', label: 'Label', kind: 'text' }
        ] }
      ]
    },
    progress: {
      label: 'Step progress', icon: '▬', group: 'Layout',
      defaults: { label: 'auto', percent: 0 },
      style: { align: 'center', padY: 16, width: 'narrow' },
      fields: [
        { key: 'label', label: 'Label ("auto" = Step X of Y)', kind: 'text' },
        { key: 'percent', label: 'Percent (0 = automatic)', kind: 'number' }
      ]
    },
    guarantee: {
      label: 'Guarantee', icon: '🛡', group: 'Sales',
      defaults: { title: '30-Day Money-Back Guarantee', text: 'Try it risk free. If you are not happy, email us within 30 days for a full refund.' },
      style: { align: 'center', padY: 32, width: 'narrow' },
      fields: [
        { key: 'title', label: 'Title', kind: 'text' },
        { key: 'text', label: 'Text', kind: 'textarea' }
      ]
    },
    embed: {
      label: 'Custom HTML / embed', icon: '</>', group: 'Media',
      defaults: { html: '<div style="padding:24px;border:2px dashed #ccc;border-radius:12px">Paste a Calendly, Typeform or any embed code here</div>' },
      style: { align: 'center', padY: 24, width: 'normal' },
      fields: [{ key: 'html', label: 'HTML code', kind: 'textarea', help: 'Scripts run on the live page only.' }]
    },
    columns: {
      label: 'Columns', icon: '▥', group: 'Layout',
      defaults: { valign: 'start', card: false, items: [
        { image: '', heading: 'Left column', text: 'Add text, an image and a button to each column.', buttonText: '', action: { type: 'next' } },
        { image: '', heading: 'Right column', text: 'Columns stack on mobile automatically.', buttonText: '', action: { type: 'next' } }
      ] },
      style: { align: 'left', padY: 40, width: 'wide' },
      fields: [
        { key: 'items', label: 'Columns (2–4)', kind: 'list', item: { image: '', heading: 'Column', text: '', buttonText: '', action: { type: 'next' } }, sub: [
          { key: 'image', label: 'Image', kind: 'image' },
          { key: 'heading', label: 'Heading', kind: 'text' },
          { key: 'text', label: 'Text', kind: 'textarea' },
          { key: 'buttonText', label: 'Button text (blank hides)', kind: 'text' },
          { key: 'action', label: 'Button action', kind: 'action' }
        ] },
        { key: 'valign', label: 'Vertical alignment', kind: 'select', options: [['start', 'Top'], ['center', 'Middle']] },
        { key: 'card', label: 'Show columns as cards', kind: 'checkbox' }
      ]
    },
    spacer: {
      label: 'Spacer', icon: '↕', group: 'Layout',
      defaults: { height: 40, line: false },
      style: { padY: 0, width: 'normal' },
      fields: [
        { key: 'height', label: 'Height (px)', kind: 'number' },
        { key: 'line', label: 'Show divider line', kind: 'checkbox' }
      ]
    },
    footer: {
      label: 'Footer', icon: '_', group: 'Layout',
      defaults: { text: '© ' + new Date().getFullYear() + ' Your Company. All rights reserved.', links: 'Privacy|/privacy\nTerms|/terms' },
      style: { align: 'center', padY: 24, width: 'normal' },
      fields: [
        { key: 'text', label: 'Text', kind: 'text' },
        { key: 'links', label: 'Links (one per line, "Label|URL")', kind: 'textarea' }
      ]
    }
  };

  var STYLE_FIELDS = [
    { key: 'bg', label: 'Background', kind: 'color' },
    { key: 'textColor', label: 'Text color', kind: 'color' },
    { key: 'align', label: 'Alignment', kind: 'select', options: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']] },
    { key: 'padY', label: 'Vertical padding (px)', kind: 'number' },
    { key: 'width', label: 'Content width', kind: 'select', options: [['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide'], ['full', 'Full']] },
    { key: 'hideMobile', label: 'Hide on mobile', kind: 'checkbox' },
    { key: 'hideDesktop', label: 'Hide on desktop', kind: 'checkbox' }
  ];

  function makeBlock(type, props, style) {
    var def = BLOCKS[type];
    if (!def) throw new Error('Unknown block ' + type);
    return {
      id: uid(), type: type,
      props: Object.assign(clone(def.defaults), props || {}),
      style: Object.assign(clone(def.style), style || {})
    };
  }

  var FONTS = {
    Inter: "'Inter', system-ui, sans-serif",
    Poppins: "'Poppins', system-ui, sans-serif",
    Montserrat: "'Montserrat', system-ui, sans-serif",
    'DM Sans': "'DM Sans', system-ui, sans-serif",
    'Playfair Display': "'Playfair Display', Georgia, serif",
    Lora: "'Lora', Georgia, serif",
    System: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
  };
  // Ready-made styles: applied as a funnel theme when a funnel is created (or from the Theme tab)
  var STYLES = [
    { id: 'business', name: 'Business', theme: { primary: '#2563eb', bg: '#ffffff', text: '#0f172a', muted: '#64748b', surface: '#eff6ff', font: 'Inter', headingFont: 'Inter', radius: 10 } },
    { id: 'fresh', name: 'Fresh', theme: { primary: '#059669', bg: '#ffffff', text: '#14261e', muted: '#5b6b63', surface: '#ecfdf5', font: 'DM Sans', headingFont: 'DM Sans', radius: 14 } },
    { id: 'personal', name: 'Personal', theme: { primary: '#c2410c', bg: '#fffaf5', text: '#292524', muted: '#78716c', surface: '#fff1e6', font: 'Lora', headingFont: 'Playfair Display', radius: 8 } },
    { id: 'clean', name: 'Clean', theme: { primary: '#111827', bg: '#ffffff', text: '#111827', muted: '#6b7280', surface: '#f4f4f5', font: 'Inter', headingFont: 'Inter', radius: 6 } },
    { id: 'bold', name: 'Bold', theme: { primary: '#e11d48', bg: '#ffffff', text: '#18181b', muted: '#71717a', surface: '#fff1f2', font: 'Montserrat', headingFont: 'Montserrat', radius: 12 } },
    { id: 'pastel', name: 'Pastel', theme: { primary: '#db2777', bg: '#fffafd', text: '#3b0d24', muted: '#8a6b7b', surface: '#fde7f3', font: 'Poppins', headingFont: 'Poppins', radius: 20 } },
    { id: 'calm', name: 'Calm', theme: { primary: '#0f766e', bg: '#fbfaf7', text: '#1c2b29', muted: '#6b7a77', surface: '#eef5f2', font: 'DM Sans', headingFont: 'Lora', radius: 16 } },
    { id: 'energy', name: 'Energy', theme: { primary: '#f97316', bg: '#fffbf5', text: '#1c1917', muted: '#78716c', surface: '#ffedd5', font: 'Poppins', headingFont: 'Montserrat', radius: 12 } },
    { id: 'night', name: 'Night', theme: { primary: '#22d3ee', bg: '#0b1020', text: '#e5e7eb', muted: '#94a3b8', surface: '#131a33', font: 'Inter', headingFont: 'Montserrat', radius: 12 } },
    { id: 'luxe', name: 'Luxe', theme: { primary: '#b08d57', bg: '#111111', text: '#f5f5f4', muted: '#a8a29e', surface: '#1c1b19', font: 'Lora', headingFont: 'Playfair Display', radius: 4 } }
  ];
  // Webinar room routing: paths with a role are taken automatically by schedule
  var PATH_ROLES = { waiting: 'Before it starts', late: 'Arrives late', replay: 'Replay time' };

  /**
   * When does the webinar start for this visitor? w = step.settings.webinar
   *   mode 'fixed': startsAt (local date-time) · 'daily': next HH:MM after registering · 'evergreen': registered + delayMinutes
   */
  function webinarStart(w, registeredAt) {
    var reg = registeredAt || Date.now();
    if (!w) return null;
    if (w.mode === 'fixed') return w.startsAt ? new Date(w.startsAt).getTime() : null;
    if (w.mode === 'daily') {
      var hm = String(w.time || '19:00').split(':'), d = new Date(reg + (+w.leadMinutes || 15) * 60000);
      var t = new Date(d); t.setHours(+hm[0] || 0, +hm[1] || 0, 0, 0);
      if (t.getTime() < d.getTime()) t.setDate(t.getDate() + 1);
      return t.getTime();
    }
    return reg + (+w.delayMinutes || 15) * 60000;
  }
  /** Which phase is the webinar in at time `now`? → waiting | live | late | replay | ended */
  function webinarPhase(w, start, now) {
    if (start == null) return 'live';
    var m = 60000, lateAt = start + (+w.lateCutoffMinutes || 15) * m, replayAt = start + (+w.replayAfterMinutes || 120) * m;
    var endAt = replayAt + (+w.replayHours || 48) * 3600000;
    if (now < start) return 'waiting';
    if (now < lateAt) return 'live';
    if (now < replayAt) return 'late';
    if (now < endAt) return 'replay';
    return 'ended';
  }

  var DEFAULT_THEME = { primary: '#4f46e5', bg: '#ffffff', text: '#1f2937', muted: '#6b7280', surface: '#f5f6fb', font: 'Inter', headingFont: 'Inter', radius: 12 };

  function fontLink(theme) {
    var fams = {};
    [theme.font, theme.headingFont].forEach(function (f) { if (f && f !== 'System' && FONTS[f]) fams[f] = 1; });
    var q = Object.keys(fams).map(function (f) { return 'family=' + f.replace(/ /g, '+') + ':wght@400;500;600;700;800'; }).join('&');
    return q ? '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?' + q + '&display=swap">' : '';
  }

  // ---------- CSS (scoped to .frp so it can live inside the admin builder) ----------
  function themeVars(theme) {
    var t = Object.assign({}, DEFAULT_THEME, theme || {});
    return '--p:' + t.primary + ';--bg:' + t.bg + ';--tx:' + t.text + ';--mu:' + t.muted + ';--sf:' + t.surface +
      ';--r:' + (parseInt(t.radius, 10) || 0) + 'px;--ff:' + (FONTS[t.font] || FONTS.Inter) + ';--hf:' + (FONTS[t.headingFont] || FONTS[t.font] || FONTS.Inter);
  }

  var CSS = [
    '.frp{container-type:inline-size;background:var(--bg);color:var(--tx);font-family:var(--ff);font-size:17px;line-height:1.6;-webkit-font-smoothing:antialiased;min-height:100%}',
    '.frp *{box-sizing:border-box}',
    '.frp h1,.frp h2,.frp h3{font-family:var(--hf);line-height:1.15;margin:0 0 .4em;letter-spacing:-.02em;font-weight:800}',
    '.frp h1{font-size:clamp(32px,6cqi,56px)}.frp h2{font-size:clamp(26px,4.4cqi,40px)}.frp h3{font-size:clamp(20px,3cqi,26px)}',
    '.frp p{margin:0 0 1em}.frp a{color:var(--p)}',
    '.frb{position:relative}.frb-in{margin:0 auto;padding:0 20px}',
    '.w-narrow{max-width:680px}.w-normal{max-width:960px}.w-wide{max-width:1180px}.w-full{max-width:none}',
    '.a-left{text-align:left}.a-center{text-align:center}.a-right{text-align:right}',
    '.fr-eyebrow{display:inline-block;font-size:13px;font-weight:700;letter-spacing:.12em;color:var(--p);text-transform:uppercase;margin-bottom:14px}',
    '.fr-sub{font-size:1.15em;color:var(--mu);max-width:640px}.a-center .fr-sub{margin-left:auto;margin-right:auto}',
    '.fr-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:var(--p);color:#fff!important;border:2px solid var(--p);border-radius:var(--r);padding:14px 28px;font-weight:700;font-size:17px;text-decoration:none;cursor:pointer;font-family:inherit;transition:transform .15s,box-shadow .15s,filter .15s;box-shadow:0 6px 18px -6px var(--p)}',
    '.fr-btn:hover{transform:translateY(-1px);filter:brightness(1.07)}.fr-btn.outline{background:transparent;color:var(--p)!important;box-shadow:none}',
    '.fr-btn.s-md{padding:11px 22px;font-size:15px}.fr-btn.s-xl{padding:19px 40px;font-size:20px}.fr-btn.full{display:flex;width:100%}',
    '.fr-btn-sub{font-size:13px;color:var(--mu);margin-top:10px}',
    '.fr-hero{display:grid;gap:40px;align-items:center}.fr-hero.split{grid-template-columns:1.1fr 1fr}.fr-hero.splitLeft{grid-template-columns:1fr 1.1fr}.fr-hero.splitLeft .fr-hero-img{order:-1}',
    '.fr-hero-img img{width:100%;border-radius:var(--r);display:block;box-shadow:0 24px 48px -20px rgba(0,0,0,.35)}.fr-hero .fr-btn{margin-top:18px}',
    '.fr-img{display:block;max-width:100%;height:auto}.a-center .fr-img{margin:0 auto}.a-right .fr-img{margin-left:auto}.fr-img.rounded{border-radius:var(--r)}',
    '.fr-ph{display:flex;align-items:center;justify-content:center;background:var(--sf);color:var(--mu);border-radius:var(--r);min-height:200px;font-size:14px;border:2px dashed rgba(0,0,0,.08)}',
    '.t-sm{font-size:15px}.t-lg{font-size:20px}',
    '.fr-card{background:#fff;color:#1f2937;border-radius:calc(var(--r) + 4px);padding:28px;box-shadow:0 20px 50px -20px rgba(15,23,42,.25),0 0 0 1px rgba(15,23,42,.06);text-align:left}',
    '.fr-form .fr-f{margin-bottom:14px}.fr-form label{display:block;font-size:14px;font-weight:600;margin-bottom:6px}',
    '.fr-form input,.fr-form select,.fr-form textarea{width:100%;font:inherit;font-size:16px;padding:13px 14px;border:1.5px solid #d6d9e0;border-radius:calc(var(--r) * .6);background:#fff;color:#111}',
    '.fr-form input:focus,.fr-form select:focus,.fr-form textarea:focus{outline:none;border-color:var(--p);box-shadow:0 0 0 3px color-mix(in srgb,var(--p) 20%,transparent)}',
    '.fr-form .fr-chk{display:flex;gap:10px;align-items:flex-start;font-weight:400}.fr-form .fr-chk input{width:auto;margin-top:5px}',
    '.fr-form .fr-btn{width:100%;margin-top:6px}.fr-privacy{font-size:12.5px;color:#6b7280;text-align:center;margin-top:12px}',
    '.fr-form-title{font-size:20px;font-weight:800;margin:0 0 16px;text-align:center}',
    '.fr-msg{padding:14px;border-radius:10px;background:#ecfdf5;color:#065f46;text-align:center;font-weight:600}.fr-err{color:#b91c1c;font-size:14px;margin-top:8px;text-align:center}',
    '.fr-quiz-q{font-size:22px;font-weight:800;margin-bottom:18px;font-family:var(--hf)}',
    '.fr-quiz-opt{display:block;width:100%;text-align:left;padding:16px 18px;margin-bottom:10px;border:1.5px solid #dfe2ea;border-radius:var(--r);background:#fff;color:#111;font:inherit;font-weight:600;cursor:pointer;transition:all .15s}',
    '.fr-quiz-opt:hover{border-color:var(--p);background:color-mix(in srgb,var(--p) 6%,#fff);transform:translateX(3px)}',
    '.fr-bar{height:8px;border-radius:99px;background:color-mix(in srgb,var(--p) 14%,#e5e7eb);overflow:hidden;margin-bottom:22px}.fr-bar>i{display:block;height:100%;background:var(--p);border-radius:99px;transition:width .3s}',
    '.fr-bar-label{font-size:13px;font-weight:700;color:var(--mu);margin-bottom:8px;letter-spacing:.04em}',
    '.fr-quiz-step{display:none}.fr-quiz-step.on{display:block;animation:frIn .3s}',
    '@keyframes frIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
    '.fr-vposter{background:radial-gradient(circle at 30% 30%,#3b3f4a,#111318 70%) center/cover;display:flex}.fr-vposter i{position:absolute;left:50%;top:50%;width:84px;height:84px;margin:-42px 0 0 -42px;border-radius:50%;background:var(--p);color:#fff;font-style:normal;font-size:30px;display:grid;place-items:center;padding-left:6px;box-sizing:border-box;box-shadow:0 0 0 12px rgba(255,255,255,.12)}.fr-vposter span{position:absolute;left:0;right:0;bottom:16px;text-align:center;color:rgba(255,255,255,.7);font-size:13px}',
    '.fr-video{position:relative;padding-top:56.25%;border-radius:var(--r);overflow:hidden;background:#000;box-shadow:0 24px 48px -20px rgba(0,0,0,.4)}.fr-video iframe,.fr-video video{position:absolute;inset:0;width:100%;height:100%;border:0}',
    '.fr-caption{font-size:14px;color:var(--mu);margin-top:10px}',
    '.fr-cd{display:inline-flex;gap:10px}.fr-cd>div{background:var(--tx);color:var(--bg);border-radius:var(--r);padding:12px 14px;min-width:72px}.fr-cd b{display:block;font-size:30px;line-height:1;font-variant-numeric:tabular-nums}.fr-cd span{font-size:11px;text-transform:uppercase;letter-spacing:.1em;opacity:.75}',
    '.fr-cd-label{font-weight:700;margin-bottom:10px}',
    '.fr-grid{display:grid;gap:22px}.c-1{grid-template-columns:1fr}.c-2{grid-template-columns:repeat(2,1fr)}.c-3{grid-template-columns:repeat(3,1fr)}.c-4{grid-template-columns:repeat(4,1fr)}',
    '.fr-feat{background:var(--sf);border-radius:var(--r);padding:26px}.fr-feat-i{font-size:30px;margin-bottom:8px}.fr-feat h3{font-size:19px;margin-bottom:6px}.fr-feat p{color:var(--mu);margin:0;font-size:15.5px}',
    '.fr-list{list-style:none;padding:0;margin:0}.fr-list li{display:flex;gap:12px;padding:8px 0;align-items:flex-start;text-align:left}.fr-list li>i{flex:none;font-style:normal;width:24px;height:24px;border-radius:50%;background:var(--p);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:13px;margin-top:2px}',
    '.fr-list-t{font-weight:800;font-size:20px;margin-bottom:8px;font-family:var(--hf)}',
    '.fr-tm{background:var(--sf);border-radius:var(--r);padding:26px;text-align:left}.fr-tm q{display:block;font-size:17px;quotes:none;margin-bottom:16px}.fr-tm-who{display:flex;gap:12px;align-items:center}',
    '.fr-tm-av{width:44px;height:44px;border-radius:50%;object-fit:cover;background:var(--p);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800}.fr-tm-n{font-weight:700;font-size:15px}.fr-tm-r{font-size:13px;color:var(--mu)}',
    '.fr-stars{color:#f59e0b;letter-spacing:2px;margin-bottom:8px}',
    '.fr-plan{background:#fff;color:#1f2937;border:1.5px solid #e5e7eb;border-radius:calc(var(--r) + 4px);padding:30px;text-align:left;display:flex;flex-direction:column;position:relative}',
    '.fr-plan.hl{border-color:var(--p);box-shadow:0 24px 50px -24px var(--p);transform:scale(1.02)}.fr-plan-tag{position:absolute;top:-12px;left:30px;background:var(--p);color:#fff;font-size:12px;font-weight:700;padding:3px 10px;border-radius:99px}',
    '.fr-plan-n{font-weight:700;color:#6b7280}.fr-plan-p{font-size:42px;font-weight:800;margin:6px 0;font-family:var(--hf)}.fr-plan-p small{font-size:15px;font-weight:500;color:#6b7280}.fr-plan ul{list-style:none;padding:0;margin:14px 0 22px;flex:1}.fr-plan li{padding:6px 0}.fr-plan li:before{content:"✓  ";color:var(--p);font-weight:800}',
    '.fr-faq details{border-bottom:1px solid color-mix(in srgb,var(--tx) 12%,transparent);padding:16px 0}.fr-faq summary{font-weight:700;cursor:pointer;list-style:none;display:flex;justify-content:space-between;gap:12px}.fr-faq summary:after{content:"+";font-size:22px;line-height:1;color:var(--p)}.fr-faq details[open] summary:after{content:"–"}.fr-faq details p{margin:10px 0 0;color:var(--mu)}',
    '.fr-stat b{display:block;font-size:clamp(28px,4cqi,40px);font-weight:800;color:var(--p);font-family:var(--hf)}.fr-stat span{color:var(--mu);font-size:15px}',
    '.fr-guar{display:flex;gap:18px;align-items:center;border:2px dashed color-mix(in srgb,var(--p) 40%,transparent);border-radius:var(--r);padding:22px;text-align:left}.fr-guar-i{font-size:46px;flex:none}.fr-guar h3{font-size:19px;margin-bottom:4px}.fr-guar p{margin:0;color:var(--mu)}',
    '.fr-hr{border:0;border-top:1px solid color-mix(in srgb,var(--tx) 14%,transparent);margin:0}',
    '.fr-foot{font-size:13px;color:var(--mu)}.fr-foot a{color:var(--mu);margin:0 8px}',
    '.fr-qr-t{font-size:clamp(26px,4cqi,38px)}',
    '@container (max-width:720px){.fr-hero.split,.fr-hero.splitLeft{grid-template-columns:1fr}.fr-hero.splitLeft .fr-hero-img{order:0}.c-2,.c-3,.c-4{grid-template-columns:1fr}.fr-plan.hl{transform:none}.hide-m{display:none!important}.frp{font-size:16px}}',
    '@container (min-width:721px){.hide-d{display:none!important}}'
  ].join('\n');

  // ---------- block renderers ----------
  function actionHref(action, ctx) {
    action = action || { type: 'next' };
    if (ctx.mode === 'edit') return '#';
    if (action.type === 'url') return safeUrl(action.target);
    if (action.type === 'step') return ctx.urlFor(action.target) || ctx.nextUrl || '#';
    if (action.type === 'path') { var pu = (ctx.pathUrls || [])[+action.target || 0]; return pu || '#end'; }
    return ctx.nextUrl || '#end';
  }
  function pathIndexOf(action) { return action && action.type === 'path' ? (+action.target || 0) : 0; }
  function actionAttr(action, ctx) {
    return ' data-go="' + esc(actionHref(action, ctx)) + '"';
  }
  function btn(text, action, ctx, cls) {
    return '<a class="fr-btn ' + (cls || '') + '" href="' + esc(actionHref(action, ctx)) + '" data-track="click"' + (action && action.type === 'path' ? ' data-path="' + pathIndexOf(action) + '"' : '') + '>' + esc(text) + '</a>';
  }
  function initials(n) { return String(n || '?').split(/\s+/).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase(); }
  function videoEmbed(url, poster) {
    url = String(url || '');
    var m;
    if ((m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/))) return '<iframe src="https://www.youtube.com/embed/' + m[1] + '?rel=0" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
    if ((m = url.match(/vimeo\.com\/(\d+)/))) return '<iframe src="https://player.vimeo.com/video/' + m[1] + '" allow="autoplay; fullscreen" allowfullscreen></iframe>';
    if ((m = url.match(/loom\.com\/share\/(\w+)/))) return '<iframe src="https://www.loom.com/embed/' + m[1] + '" allowfullscreen></iframe>';
    if (url) return '<video src="' + esc(safeUrl(url)) + '"' + (poster ? ' poster="' + esc(safeUrl(poster)) + '"' : '') + ' controls playsinline></video>';
    return '';
  }
  function parseOptions(s) {
    return lines(s).map(function (l) {
      var i = l.lastIndexOf('|');
      if (i > -1 && /^\s*-?\d+(\.\d+)?\s*$/.test(l.slice(i + 1))) return { label: l.slice(0, i).trim(), points: parseFloat(l.slice(i + 1)) };
      return { label: l, points: 0 };
    });
  }

  var R = {
    hero: function (p, ctx) {
      var img = p.image ? '<div class="fr-hero-img"><img src="' + esc(safeUrl(p.image)) + '" alt=""></div>' : (p.layout !== 'stacked' ? '<div class="fr-hero-img"><div class="fr-ph">Add an image</div></div>' : '');
      var copy = '<div>' + (p.eyebrow ? '<div class="fr-eyebrow">' + esc(p.eyebrow) + '</div>' : '') +
        '<h1>' + rich(p.headline) + '</h1>' + (p.subheadline ? '<p class="fr-sub">' + rich(p.subheadline) + '</p>' : '') +
        (p.buttonText ? btn(p.buttonText, p.action, ctx, 's-lg') : '') + '</div>';
      var layout = p.layout || 'stacked';
      if (layout === 'stacked') return '<div class="fr-hero">' + copy + (p.image ? img : '') + '</div>';
      return '<div class="fr-hero ' + layout + '">' + copy + img + '</div>';
    },
    heading: function (p) {
      var l = /^h[123]$/.test(p.level) ? p.level : 'h2';
      return (p.sub ? '<div class="fr-eyebrow">' + esc(p.sub) + '</div>' : '') + '<' + l + '>' + rich(p.text) + '</' + l + '>';
    },
    text: function (p) { return '<p class="t-' + esc(p.size || 'md') + '">' + rich(p.text) + '</p>'; },
    image: function (p) {
      if (!p.src) return '<div class="fr-ph">Choose an image in the settings panel</div>';
      var img = '<img class="fr-img' + (p.rounded ? ' rounded' : '') + '" src="' + esc(safeUrl(p.src)) + '" alt="' + esc(p.alt) + '" style="max-width:' + (parseInt(p.maxWidth, 10) || 720) + 'px;width:100%" loading="lazy">';
      return p.link ? '<a href="' + esc(safeUrl(p.link)) + '">' + img + '</a>' : img;
    },
    button: function (p, ctx) {
      return btn(p.text, p.action, ctx, 's-' + (p.size || 'lg') + (p.variant === 'outline' ? ' outline' : '') + (p.fullWidth ? ' full' : '')) +
        (p.sub ? '<div class="fr-btn-sub">' + esc(p.sub) + '</div>' : '');
    },
    form: function (p, ctx, b) {
      var onSubmit = p.onSubmit || { type: 'next' };
      var fields = (p.fields || []).map(function (f, i) {
        var id = 'f_' + b.id + '_' + i, req = f.required ? ' required' : '', name = esc(f.name || ('field' + i));
        var ph = f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '';
        var lab = f.label ? '<label for="' + id + '">' + esc(f.label) + (f.required ? ' *' : '') + '</label>' : '';
        if (f.type === 'hidden') return '<input type="hidden" name="' + name + '" value="' + esc(f.placeholder || '') + '">';
        if (f.type === 'textarea') return '<div class="fr-f">' + lab + '<textarea id="' + id + '" name="' + name + '" rows="4"' + ph + req + '></textarea></div>';
        if (f.type === 'select') return '<div class="fr-f">' + lab + '<select id="' + id + '" name="' + name + '"' + req + '><option value="">Select…</option>' +
          lines(f.options).map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') + '</select></div>';
        if (f.type === 'radio') return '<div class="fr-f">' + lab + lines(f.options).map(function (o) {
          return '<label class="fr-chk"><input type="radio" name="' + name + '" value="' + esc(o) + '"' + req + '> ' + esc(o) + '</label>';
        }).join('') + '</div>';
        if (f.type === 'checkbox') return '<div class="fr-f"><label class="fr-chk"><input type="checkbox" id="' + id + '" name="' + name + '" value="yes"' + req + '> ' + rich(f.label) + '</label></div>';
        var t = ['email', 'tel', 'number', 'date', 'url'].indexOf(f.type) > -1 ? f.type : 'text';
        return '<div class="fr-f">' + lab + '<input id="' + id + '" type="' + t + '" name="' + name + '"' + ph + req + (t === 'email' ? ' autocomplete="email"' : '') + '></div>';
      }).join('');
      var go = onSubmit.type === 'message' ? '' : actionAttr(onSubmit, ctx);
      var inner = (p.title ? '<div class="fr-form-title">' + esc(p.title) + '</div>' : '') +
        '<form class="fr-form" data-form="' + esc(b.id) + '" data-path="' + pathIndexOf(onSubmit) + '"' + go + ' data-msg="' + esc(p.message || '') + '" novalidate>' + fields +
        '<button class="fr-btn" type="submit">' + esc(p.buttonText || 'Submit') + '</button>' +
        (p.privacy ? '<div class="fr-privacy">🔒 ' + esc(p.privacy) + '</div>' : '') + '<div class="fr-err" hidden></div></form>';
      return p.card ? '<div class="fr-card">' + inner + '</div>' : inner;
    },
    quiz: function (p, ctx, b) {
      var qs = p.questions || [];
      var steps = qs.map(function (q, i) {
        return '<div class="fr-quiz-step' + (i === 0 ? ' on' : '') + '" data-q="' + i + '"><div class="fr-quiz-q">' + esc(q.q) + '</div>' +
          parseOptions(q.options).map(function (o) {
            return '<button type="button" class="fr-quiz-opt" data-points="' + o.points + '" data-label="' + esc(o.label) + '">' + esc(o.label) + '</button>';
          }).join('') + '</div>';
      }).join('');
      var bar = p.showProgress ? '<div class="fr-bar-label">Question <span data-qn>1</span> of ' + qs.length + '</div><div class="fr-bar"><i style="width:' + (qs.length ? Math.round(100 / qs.length) : 0) + '%"></i></div>' : '';
      var routes = (p.onComplete && p.onComplete.type === 'score' && ctx.mode !== 'edit') ? ' data-routes="' + esc(JSON.stringify(ctx.scoreRoutes || [])) + '"' : '';
      return '<div class="fr-card" data-quiz="' + esc(b.id) + '"' + actionAttr(p.onComplete, ctx) + routes + ' data-total="' + qs.length + '">' + bar + steps + '</div>';
    },
    quizResult: function (p) {
      var rs = (p.results || []).slice().sort(function (a, b) { return (+a.min || 0) - (+b.min || 0); });
      return '<div data-quiz-result>' + rs.map(function (r, i) {
        return '<div data-min="' + (+r.min || 0) + '"' + (i === 0 ? '' : ' hidden') + '><div class="fr-eyebrow">Your result</div><h2 class="fr-qr-t">' + esc(r.title) + '</h2><p class="fr-sub">' + rich(r.text) + '</p></div>';
      }).join('') + '</div>';
    },
    video: function (p, ctx) {
      var e = videoEmbed(p.url, p.poster);
      // no URL yet: a play-button poster while editing, nothing on the live page
      if (!e && ctx.mode !== 'edit') return '';
      return (e ? '<div class="fr-video">' + e + '</div>' : '<div class="fr-video fr-vposter"' + (p.poster ? ' style="background-image:url(' + esc(safeUrl(p.poster)) + ')"' : '') + '><i>▶</i><span>Add a video URL</span></div>') + (p.caption ? '<div class="fr-caption">' + esc(p.caption) + '</div>' : '');
    },
    countdown: function (p, ctx, b) {
      var u = function (n, l) { return '<div><b data-u="' + n + '">00</b><span>' + l + '</span></div>'; };
      return (p.label ? '<div class="fr-cd-label">' + esc(p.label) + '</div>' : '') +
        '<div class="fr-cd" data-countdown="' + esc(b.id) + '" data-mode="' + esc(p.mode) + '" data-date="' + esc(p.date) + '" data-minutes="' + (parseInt(p.minutes, 10) || 15) + '" data-expired="' + esc(p.expired) + '"' +
        (p.advance && ctx.mode !== 'edit' ? ' data-go="' + esc(ctx.nextUrl || '') + '"' : '') + '>' +
        u('d', 'Days') + u('h', 'Hours') + u('m', 'Min') + u('s', 'Sec') + '</div>';
    },
    features: function (p) {
      return '<div class="fr-grid c-' + (parseInt(p.columns, 10) || 3) + '">' + (p.items || []).map(function (it) {
        return '<div class="fr-feat">' + (it.icon ? '<div class="fr-feat-i">' + esc(it.icon) + '</div>' : '') + '<h3>' + esc(it.title) + '</h3><p>' + rich(it.text) + '</p></div>';
      }).join('') + '</div>';
    },
    checklist: function (p) {
      return (p.title ? '<div class="fr-list-t">' + esc(p.title) + '</div>' : '') + '<ul class="fr-list">' +
        lines(p.items).map(function (l) { return '<li><i>' + esc(p.icon || '✓') + '</i><span>' + rich(l) + '</span></li>'; }).join('') + '</ul>';
    },
    testimonials: function (p) {
      var items = p.items || [];
      return '<div class="fr-grid c-' + Math.min(Math.max(items.length, 1), 3) + '">' + items.map(function (t) {
        var av = t.avatar ? '<img class="fr-tm-av" src="' + esc(safeUrl(t.avatar)) + '" alt="">' : '<div class="fr-tm-av">' + esc(initials(t.name)) + '</div>';
        return '<div class="fr-tm"><div class="fr-stars">★★★★★</div><q>' + rich(t.quote) + '</q><div class="fr-tm-who">' + av + '<div><div class="fr-tm-n">' + esc(t.name) + '</div><div class="fr-tm-r">' + esc(t.role) + '</div></div></div></div>';
      }).join('') + '</div>';
    },
    pricing: function (p, ctx) {
      var plans = p.plans || [];
      return '<div class="fr-grid c-' + Math.min(Math.max(plans.length, 1), 3) + '">' + plans.map(function (pl) {
        var action = pl.link ? { type: 'url', target: pl.link } : { type: 'next' };
        return '<div class="fr-plan' + (pl.highlight ? ' hl' : '') + '">' + (pl.highlight ? '<div class="fr-plan-tag">Most popular</div>' : '') +
          '<div class="fr-plan-n">' + esc(pl.name) + '</div><div class="fr-plan-p">' + esc(pl.price) + (pl.period ? ' <small>' + esc(pl.period) + '</small>' : '') + '</div>' +
          '<ul>' + lines(pl.features).map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' + btn(pl.buttonText || 'Buy now', action, ctx, 'full' + (pl.highlight ? '' : ' outline')) + '</div>';
      }).join('') + '</div>';
    },
    faq: function (p) {
      return (p.title ? '<h2 style="text-align:center">' + esc(p.title) + '</h2>' : '') + '<div class="fr-faq">' + (p.items || []).map(function (it) {
        return '<details><summary>' + esc(it.q) + '</summary><p>' + rich(it.a) + '</p></details>';
      }).join('') + '</div>';
    },
    stats: function (p) {
      var it = p.items || [];
      return '<div class="fr-grid c-' + Math.min(Math.max(it.length, 1), 4) + '">' + it.map(function (s) {
        return '<div class="fr-stat"><b>' + esc(s.value) + '</b><span>' + esc(s.label) + '</span></div>';
      }).join('') + '</div>';
    },
    progress: function (p, ctx) {
      var total = ctx.stepCount || 1, idx = (ctx.stepIndex || 0) + 1;
      var pct = parseInt(p.percent, 10) || Math.round(idx / total * 100);
      var label = (!p.label || p.label === 'auto') ? 'Step ' + idx + ' of ' + total : p.label;
      return '<div class="fr-bar-label">' + esc(label) + '</div><div class="fr-bar" style="margin:0"><i style="width:' + Math.min(pct, 100) + '%"></i></div>';
    },
    guarantee: function (p) {
      return '<div class="fr-guar"><div class="fr-guar-i">🛡️</div><div><h3>' + esc(p.title) + '</h3><p>' + rich(p.text) + '</p></div></div>';
    },
    embed: function (p, ctx) {
      if (ctx.mode === 'edit') {
        // show markup without executing scripts inside the builder
        return '<div style="position:relative">' + String(p.html || '').replace(/<script[\s\S]*?<\/script>/gi, '<div class="fr-ph" style="min-height:80px">[script runs on live page]</div>') + '</div>';
      }
      return String(p.html || '');
    },
    columns: function (p, ctx) {
      var it = (p.items || []).slice(0, 4);
      return '<div class="fr-grid c-' + Math.max(it.length, 1) + '" style="align-items:' + (p.valign === 'center' ? 'center' : 'start') + '">' + it.map(function (c) {
        return '<div class="fr-col' + (p.card ? ' fr-feat' : '') + '">' + (c.image ? '<img class="fr-img rounded" src="' + esc(safeUrl(c.image)) + '" alt="" style="width:100%;margin-bottom:14px">' : '') +
          (c.heading ? '<h3>' + rich(c.heading) + '</h3>' : '') + (c.text ? '<p>' + rich(c.text) + '</p>' : '') + (c.buttonText ? btn(c.buttonText, c.action, ctx, 's-md') : '') + '</div>';
      }).join('') + '</div>';
    },
    spacer: function (p) { return '<div style="height:' + (parseInt(p.height, 10) || 0) + 'px;display:flex;align-items:center">' + (p.line ? '<hr class="fr-hr" style="width:100%">' : '') + '</div>'; },
    footer: function (p) {
      var links = lines(p.links).map(function (l) { var x = l.split('|'); return '<a href="' + esc(safeUrl(x[1])) + '">' + esc(x[0]) + '</a>'; }).join('');
      return '<div class="fr-foot">' + esc(p.text) + (links ? '<div style="margin-top:6px">' + links + '</div>' : '') + '</div>';
    }
  };

  function renderBlock(b, ctx) {
    var def = BLOCKS[b.type];
    if (!def || !R[b.type]) return '';
    var s = Object.assign({}, def.style, b.style || {});
    var p = Object.assign({}, def.defaults, b.props || {});
    var css = 'padding:' + (parseInt(s.padY, 10) || 0) + 'px 0;';
    if (s.bg) css += 'background:' + s.bg + ';--bg:' + s.bg + ';';
    if (s.textColor) css += 'color:' + s.textColor + ';--tx:' + s.textColor + ';--mu:color-mix(in srgb,' + s.textColor + ' 72%,transparent);';
    var cls = 'frb frb-' + b.type + (s.hideMobile ? ' hide-m' : '') + (s.hideDesktop ? ' hide-d' : '');
    var attrs = ctx.mode === 'edit' ? ' data-block-id="' + esc(b.id) + '"' : ' id="' + esc(b.id) + '"';
    // timed reveal (live room): hidden until `revealAt` minutes after the webinar starts, optionally for `revealWindow` minutes
    if (ctx.mode !== 'edit' && s.revealAt != null && s.revealAt !== '') {
      attrs += ' data-reveal="' + esc(String(+s.revealAt || 0)) + '" data-reveal-window="' + esc(String(+s.revealWindow || 0)) + '" data-reveal-label="' + esc(s.revealLabel || 'Offer ends in') + '"';
    }
    var inner;
    try { inner = R[b.type](p, ctx, b); } catch (e) { inner = '<div class="fr-ph">Block error: ' + esc(e.message) + '</div>'; }
    return '<section class="' + cls + '"' + attrs + ' style="' + esc(css) + '"><div class="frb-in w-' + esc(s.width || 'normal') + ' a-' + esc(s.align || 'center') + '">' + inner + '</div></section>';
  }

  function renderBlocks(blocks, ctx) {
    return (blocks || []).map(function (b) { return renderBlock(b, ctx); }).join('');
  }

  /**
   * Outgoing paths of a step. Stored in step.settings.paths:
   *   [{ name, target: stepSlug|null, minScore?, actions: [{type:'tag'|'status'|'webhook', value}] }]
   * Funnels without explicit paths fall back to "next step in order".
   */
  function getPaths(step, steps) {
    var ps = step && step.settings && Array.isArray(step.settings.paths) ? step.settings.paths : null;
    if (ps && ps.length) return ps;
    var i = steps.findIndex(function (s) { return s.id === step.id; });
    return [{ name: 'Path 1', target: steps[i + 1] ? steps[i + 1].slug : null, actions: [] }];
  }

  /** Full public HTML document for one step */
  function renderPage(opts) {
    var funnel = opts.funnel, step = opts.step, steps = opts.steps || [step];
    var idx = steps.findIndex(function (s) { return s.id === step.id; });
    var base = opts.baseUrl || ('/f/' + funnel.slug);
    var bySlug = {};
    steps.forEach(function (s) { bySlug[s.slug] = s; });
    var ctx = {
      mode: 'public',
      stepIndex: idx, stepCount: steps.length,
      urlFor: function (slug) { return bySlug[slug] ? base + '/' + slug + (opts.query || '') : null; }
    };
    var paths = getPaths(step, steps);
    ctx.pathUrls = paths.map(function (p) { return p.target ? ctx.urlFor(p.target) : null; });
    var mainIdx = paths.findIndex(function (p) { return !p.role; });
    ctx.nextUrl = ctx.pathUrls[mainIdx < 0 ? 0 : mainIdx];
    ctx.scoreRoutes = paths.map(function (p, i) { return { min: +p.minScore || 0, url: ctx.pathUrls[i] || '#end', i: i }; })
      .sort(function (a, b) { return b.min - a.min; });
    var theme = Object.assign({}, DEFAULT_THEME, funnel.theme || {});
    var settings = step.settings || {};
    var title = settings.seoTitle || (step.name + ' · ' + funnel.name);
    var cfg = { funnelId: funnel.id, stepId: step.id, stepIndex: idx, stepCount: steps.length, api: opts.apiBase || '', preview: !!opts.preview, embed: !!opts.embed };
    // webinar: every page knows the schedule (for countdowns); the webinar room also knows where to send early/late/replay visitors
    var room = steps.find(function (s) { return s.settings && s.settings.webinar; });
    if (room) cfg.webinar = room.settings.webinar;
    if (settings.webinar) {
      cfg.room = {};
      cfg.roomPath = {};
      paths.forEach(function (p, i) { if (p.role && PATH_ROLES[p.role]) { cfg.room[p.role] = ctx.pathUrls[i] || '#end'; cfg.roomPath[p.role] = i; } });
    }
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + esc(title) + '</title>' + (settings.seoDescription ? '<meta name="description" content="' + esc(settings.seoDescription) + '">' : '') +
      '<meta property="og:title" content="' + esc(title) + '">' + (settings.ogImage ? '<meta property="og:image" content="' + esc(settings.ogImage) + '">' : '') +
      (opts.preview ? '<meta name="robots" content="noindex">' : '') +
      fontLink(theme) + '<style>html,body{margin:0;padding:0;background:' + esc(theme.bg) + '}' + CSS + '</style>' +
      (funnel.head_code && !opts.preview ? funnel.head_code : '') + '</head><body>' +
      (opts.preview ? '<div style="position:fixed;bottom:14px;left:14px;z-index:99;background:#111;color:#fff;font:600 12px system-ui;padding:6px 10px;border-radius:8px;opacity:.85">Preview mode · not tracked</div>' : '') +
      '<main class="frp" style="' + esc(themeVars(theme)) + '">' + renderBlocks(opts.embed ? step.blocks.filter(function (b) { return b.type !== 'footer'; }) : step.blocks, ctx) + '</main>' +
      (opts.embed ? '<script>new ResizeObserver(function(){parent.postMessage({funnelforgeHeight:document.documentElement.scrollHeight},"*")}).observe(document.body)</script>' : '') +
      '<script>window.__FUNNEL__=' + JSON.stringify(cfg).replace(/</g, '\\u003c') + '</script><script src="/runtime/runtime.js" defer></script>' +
      (funnel.body_code && !opts.preview ? funnel.body_code : '') + '</body></html>';
  }

  return {
    STYLES: STYLES, PATH_ROLES: PATH_ROLES, webinarStart: webinarStart, webinarPhase: webinarPhase,
    BLOCKS: BLOCKS, STYLE_FIELDS: STYLE_FIELDS, FONTS: FONTS, DEFAULT_THEME: DEFAULT_THEME, CSS: CSS,
    makeBlock: makeBlock, getPaths: getPaths, renderBlock: renderBlock, renderBlocks: renderBlocks, renderPage: renderPage,
    themeVars: themeVars, fontLink: fontLink, esc: esc, uid: uid, clone: clone, parseOptions: parseOptions
  };
});
