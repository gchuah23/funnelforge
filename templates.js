'use strict';
/*
 * Funnel formats. Each format is a ready-made multi-step funnel:
 * steps + blocks + a theme. Creating a funnel from a format deep-copies it
 * with fresh block ids, so every funnel is fully editable afterwards.
 */
const { makeBlock: B } = require('./public/shared/render');

const dark = (bg) => ({ bg, textColor: '#ffffff' });

const CAL = '<!-- Paste your Calendly / Cal.com embed code here -->\n<div style="padding:60px;border:2px dashed #cbd5e1;border-radius:12px;color:#64748b">Booking calendar goes here</div>';
const LIVE = '<!-- Paste your live stream embed (YouTube Live, Vimeo, Zoom webinar, StreamYard) -->\n<div style="aspect-ratio:16/9;display:grid;place-items:center;background:#0f172a;color:#cbd5e1;border-radius:12px">Live stream goes here</div>';
const go = slug => ({ type: 'step', target: slug });

// Booking-call ending shared by the "for booking calls" formats
function callSteps(prefix) {
  return [
    { name: 'Application', slug: 'apply', type: 'form', blocks: [
      B('progress', { label: 'Step 1 of 2 · About you', percent: 50 }, { padY: 32 }),
      B('heading', { text: 'Apply for a free strategy call', level: 'h1' }),
      B('text', { text: 'Answer a few questions so we can make the call worth your time.' }),
      B('form', { buttonText: 'Continue to booking →', privacy: '', fields: [
        { name: 'name', label: 'Full name', type: 'text', required: true }, { name: 'email', label: 'Email', type: 'email', required: true },
        { name: 'phone', label: 'Phone', type: 'tel', required: true }, { name: 'goal', label: 'What do you want to achieve in the next 90 days?', type: 'textarea', required: true },
        { name: 'budget', label: 'Investment you are ready to make', type: 'select', required: true, options: 'Under $1k\n$1k–$5k\n$5k+' }] }),
      B('footer')],
      actions: [{ type: 'tag', value: prefix + '-applicant' }, { type: 'status', value: 'qualified' }] },
    { name: 'Book your call', slug: 'book', type: 'booking', blocks: [
      B('progress', { label: 'Step 2 of 2 · Pick a time', percent: 100 }, { padY: 32 }),
      B('heading', { sub: 'LAST STEP', text: 'Pick a time for your call', level: 'h1' }), B('embed', { html: CAL }), B('footer')] }
  ];
}

// Webinar journey (modelled on how webinar funnels branch: waiting room / live / late / replay)
function webinarFormat(id, name, description, forCalls) {
  return {
    id, name, category: 'Webinars', icon: forCalls ? '📞' : '🎥', description, goal: forCalls ? 'Book calls from a webinar' : 'Sell from a webinar',
    theme: { primary: '#e11d48', font: 'Poppins', headingFont: 'Poppins', surface: '#fff1f3' },
    steps: () => {
      const offer = forCalls ? 'apply' : 'checkout';
      const steps = [
        { name: 'Registration', slug: 'register', type: 'webinar', blocks: [
          B('hero', { eyebrow: 'FREE LIVE MASTERCLASS', headline: 'How to Launch a Profitable Online Course in 60 Days', subheadline: 'Join the live training and get the step-by-step roadmap, even if you are starting from zero.', buttonText: '' }, dark('#111827')),
          B('countdown', { label: 'Next session starts in', mode: 'webinar' }, { padY: 32 }),
          B('checklist', { title: 'In this free training you will learn:', items: 'How to validate your course idea in 48 hours\nThe pricing model that sells on autopilot\nThe launch sequence that filled our last 3 cohorts' }),
          B('form', { title: 'Reserve your free seat', buttonText: 'Register now →', fields: [
            { name: 'name', label: 'Name', type: 'text', required: true, placeholder: 'Your name' },
            { name: 'email', label: 'Email', type: 'email', required: true, placeholder: 'you@example.com' }] }, { padY: 40 }),
          B('footer')],
          actions: [{ type: 'tag', value: 'webinar-registered' }] },
        { name: 'Confirmation', slug: 'confirmed', type: 'thankyou', blocks: [
          B('progress', { label: 'You are registered!', percent: 100 }, { padY: 40 }),
          B('heading', { text: 'Your seat is saved 🎉', level: 'h1' }),
          B('countdown', { label: 'The webinar starts in', mode: 'webinar' }),
          B('text', { text: 'Bookmark the webinar link and add it to your calendar. When it is time, the link takes you to the waiting room or straight into the live session.' }),
          B('button', { text: '📅 Add to Google Calendar', variant: 'outline', action: { type: 'url', target: 'https://calendar.google.com' } }),
          B('button', { text: 'Go to the webinar room →' }),
          B('footer')] },
        { name: 'Webinar room', slug: 'live', type: 'webinar', settings: { webinar: { mode: 'daily', time: '19:00', leadMinutes: 15, delayMinutes: 15, startsAt: '', lateCutoffMinutes: 15, replayAfterMinutes: 120, replayHours: 48 } },
          blocks: [
            B('heading', { sub: '🔴 LIVE NOW', text: 'How to Launch a Profitable Online Course in 60 Days', level: 'h2' }, { padY: 32 }),
            B('embed', { html: LIVE }, { width: 'wide' }),
            B('columns', { card: true, items: [
              { heading: forCalls ? 'Ready for help?' : 'Special offer for live attendees', text: forCalls ? 'Book a free strategy call and we will map out your launch together.' : 'Get the full program today with the live-only bonus.', buttonText: forCalls ? 'Apply for a call →' : 'Claim the offer →', action: { type: 'path', target: 0 } },
              { heading: 'Questions?', text: 'Ask in the chat. We answer everything at the end.', buttonText: '' }] }),
            B('footer')],
          paths: [
            { name: 'After the webinar', target: offer, actions: [{ type: 'tag', value: 'webinar-attended' }] },
            { name: 'Before it starts', role: 'waiting', target: 'waiting-room', actions: [] },
            { name: 'Arrives late', role: 'late', target: 'late', actions: [] },
            { name: 'Replay time', role: 'replay', target: 'replay', actions: [] }] },
        { name: 'Waiting room', slug: 'waiting-room', type: 'webinar', blocks: [
          B('heading', { sub: 'WAITING ROOM', text: 'We are starting soon. Stay on this page.', level: 'h1' }, { padY: 64 }),
          B('countdown', { label: 'We go live in', mode: 'webinar', advance: true }),
          B('text', { text: 'You will be taken into the live room automatically when the countdown ends.' }),
          B('checklist', { title: 'Get ready:', items: 'Grab a notebook\nClose other tabs\nStay to the end for the live-only bonus' }),
          B('footer')], paths: [{ name: 'When it starts', target: 'live', actions: [] }] },
        { name: 'Late', slug: 'late', type: 'webinar', blocks: [
          B('heading', { text: 'You just missed the live session', level: 'h1' }, { padY: 80 }),
          B('text', { text: 'Good news: the replay goes up shortly after the webinar ends. Come back to the webinar link later to watch it.' }),
          B('button', { text: forCalls ? 'Apply for a call anyway →' : 'See the offer →', action: go(offer) }),
          B('footer')], paths: [{ name: 'Path 1', target: null, actions: [] }] },
        { name: 'Replay', slug: 'replay', type: 'webinar', blocks: [
          B('heading', { sub: 'REPLAY', text: 'Watch the masterclass replay', level: 'h1' }, { padY: 48 }),
          B('video'),
          B('countdown', { label: 'The replay comes down in', mode: 'evergreen', minutes: 2880 }),
          B('button', { text: forCalls ? 'Apply for a strategy call →' : 'Get the program →', size: 'xl', action: go(offer) }),
          B('footer')], paths: [{ name: 'Path 1', target: null, actions: [{ type: 'tag', value: 'webinar-replay' }] }] }
      ];
      if (forCalls) {
        const cs = callSteps('webinar');
        cs[1].paths = [{ name: 'Path 1', target: null, actions: [] }];
        return steps.concat(cs);
      }
      return steps.concat([
        { name: 'Checkout', slug: 'checkout', type: 'checkout', blocks: [
          B('heading', { text: 'Complete your order', level: 'h1' }, { padY: 40 }),
          B('columns', { card: true, items: [
            { heading: 'Your order', text: '**Course Launch Program**\nLive-attendee bonus included\n\nTotal: **$497**', buttonText: '' },
            { heading: 'What happens next', text: 'Enter your details, pay securely, and get instant access by email.', buttonText: '' }] }),
          B('form', { buttonText: 'Continue to secure payment →', onSubmit: { type: 'url', target: 'https://buy.stripe.com/test_yourlink' } }),
          B('guarantee'), B('footer')],
          paths: [{ name: 'Path 1', target: 'thank-you', actions: [{ type: 'tag', value: 'checkout-started' }] }] },
        { name: 'Thank you', slug: 'thank-you', type: 'thankyou', blocks: [
          B('heading', { text: 'Welcome aboard! 🎉', level: 'h1' }, { padY: 80 }), B('text', { text: 'Check your inbox for your login details.' }), B('footer')],
          paths: [{ name: 'Path 1', target: null, actions: [] }] }
      ]);
    }
  };
}

// Video sales letter: watch the video, then buy (or book a call)
function vslFormat(forCalls) {
  return {
    id: forCalls ? 'vsl-call' : 'vsl', name: forCalls ? 'VSL for Booking Calls' : 'Video Sales Letter', category: 'Video sales', icon: forCalls ? '📞' : '🎬',
    description: forCalls ? 'A short video pitch that sends qualified viewers to apply and book a call.' : 'A short video pitch with a buy button under it, then checkout and a thank-you page.',
    goal: forCalls ? 'Book calls' : 'Sell a product', theme: { primary: '#0f766e', font: 'DM Sans', headingFont: 'DM Sans', surface: '#f0fdfa' },
    steps: () => [
      { name: 'Video sales letter', slug: 'watch', type: 'sales', blocks: [
        B('heading', { sub: 'WATCH THIS FIRST', text: forCalls ? 'How we help coaches add $10k a month without more ads' : 'The 5-minute fix that doubled our conversion rate', level: 'h1' }, { padY: 48 }),
        B('video'),
        B('button', { text: forCalls ? 'Apply for a free call →' : 'Get instant access: $47', size: 'xl' }),
        B('testimonials'), B('faq'),
        B('button', { text: forCalls ? 'Apply for a free call →' : 'Get instant access: $47', size: 'xl' }), B('footer')] }
    ].concat(forCalls ? callSteps('vsl') : [
      { name: 'Checkout', slug: 'checkout', type: 'checkout', blocks: [
        B('progress', { label: 'Step 2 of 3 · Your details', percent: 66 }, { padY: 32 }), B('heading', { text: 'Complete your order' }),
        B('form', { buttonText: 'Continue to secure payment →', onSubmit: { type: 'url', target: 'https://buy.stripe.com/test_yourlink' }, privacy: 'Payments are processed securely by Stripe.' }),
        B('guarantee'), B('footer')], actions: [{ type: 'tag', value: 'vsl-buyer' }] },
      { name: 'Thank you', slug: 'thank-you', type: 'thankyou', blocks: [B('heading', { text: 'You are in! 🎉', level: 'h1' }, { padY: 80 }), B('text', { text: 'Check your inbox for your access link.' }), B('footer')] }
    ])
  };
}

// Bridge: warm visitors up with a story or video, then hand them to an offer (or a call)
function bridgeFormat(forCalls) {
  return {
    id: forCalls ? 'bridge-call' : 'bridge', name: forCalls ? 'Bridge Funnel for Booking Calls' : 'Bridge Funnel', category: 'Bridge', icon: '🔗',
    description: forCalls ? 'Opt in, watch a short story video, then apply and book a call.' : 'Opt in, watch a short story video that pre-sells an offer, then go to the offer (yours or an affiliate link).',
    goal: forCalls ? 'Book calls' : 'Pre-sell an offer', theme: { primary: '#ea580c', font: 'Poppins', headingFont: 'Poppins', surface: '#fff7ed' },
    steps: () => [
      { name: 'Opt-in', slug: 'optin', type: 'optin', blocks: [
        B('hero', { eyebrow: 'FREE CASE STUDY', headline: 'How Sarah Booked 31 Clients in 60 Days', subheadline: 'Enter your email to watch the short case study video.', buttonText: '' }, { padY: 64, bg: '#fff7ed' }),
        B('form', { buttonText: 'Watch the case study →' }, { bg: '#fff7ed', padY: 8 }), B('footer')], actions: [{ type: 'tag', value: 'bridge-optin' }] },
      { name: 'Bridge video', slug: 'story', type: 'bridge', blocks: [
        B('heading', { sub: 'BEFORE YOU GO…', text: 'Watch this 3-minute story first', level: 'h1' }, { padY: 56 }), B('video'),
        B('text', { text: 'Two years ago I was exactly where you are now. Then I found a simple system that changed everything.', size: 'lg' }),
        forCalls ? B('button', { text: 'Apply for a free call →', size: 'xl' }) : B('button', { text: 'Yes, show me the offer →', size: 'xl', action: { type: 'url', target: 'https://example.com/offer' } }),
        B('footer')] }
    ].concat(forCalls ? callSteps('bridge') : [])
  };
}

const FORMATS = [
  {
    id: 'lead-magnet', name: 'Lead Magnet', category: 'Lead generation', icon: '🧲',
    description: 'Give away a free guide, checklist or cheat sheet in exchange for an email.',
    goal: 'Collect emails', theme: { primary: '#4f46e5', font: 'Inter', headingFont: 'Inter', surface: '#f3f4ff' },
    steps: () => [
      { name: 'Opt-in page', slug: 'optin', type: 'optin', blocks: [
        B('hero', { eyebrow: 'FREE DOWNLOAD', headline: 'The 7-Step Checklist to **Double Your Leads** in 30 Days', subheadline: 'The exact system we use to turn cold traffic into qualified leads, without paid ads.', buttonText: '' }, { padY: 64, bg: '#f3f4ff' }),
        B('form', { title: 'Where should we send your checklist?', buttonText: 'Send me the free checklist →' }, { bg: '#f3f4ff', padY: 8 }),
        B('checklist', {}, { padY: 48 }),
        B('testimonials', {}, { padY: 24 }),
        B('footer')
      ] },
      { name: 'Thank you', slug: 'thank-you', type: 'thankyou', blocks: [
        B('heading', { text: '🎉 You are in! Check your inbox.', level: 'h1' }, { padY: 64 }),
        B('text', { text: 'Your checklist is on its way. You can also **download it right now** below.' }),
        B('button', { text: 'Download the checklist', action: { type: 'url', target: 'https://example.com/checklist.pdf' } }),
        B('spacer', { height: 32, line: true }),
        B('heading', { sub: 'WHILE YOU WAIT', text: 'Want us to build your funnel for you?', level: 'h3' }),
        B('button', { text: 'Book a free strategy call', variant: 'outline', action: { type: 'url', target: 'https://calendly.com' } }),
        B('footer')
      ] }
    ]
  },
  webinarFormat('webinar', 'Webinar Funnel', 'Registration → confirmation → waiting room → live webinar room that sends late visitors and replay viewers down their own paths → checkout.', false),
  webinarFormat('webinar-call', 'Webinar Funnel for Booking Calls', 'The same webinar journey, but the offer is a strategy call: webinar → application → booking.', true),
  {
    id: 'launch', name: 'Launch Funnel (video series)', category: 'Launch', icon: '🚀',
    description: 'Opt in for a free 3-part video series that builds up to your offer, then open the cart.',
    goal: 'Launch a product', theme: { primary: '#7c3aed', font: 'Montserrat', headingFont: 'Montserrat', surface: '#f5f3ff' },
    steps: () => [
      { name: 'Opt-in', slug: 'free-series', type: 'launch', blocks: [
        B('hero', { eyebrow: 'FREE 3-PART VIDEO SERIES', headline: 'From Idea to First 100 Customers', subheadline: 'Three short videos. One clear plan. Watch free for a limited time.', buttonText: '' }, { padY: 64, bg: '#f5f3ff' }),
        B('form', { title: 'Get instant access to video 1', buttonText: 'Watch video 1 →' }, { bg: '#f5f3ff', padY: 8 }),
        B('columns', { card: true, items: [
          { heading: 'Video 1', text: 'The opportunity most people miss' }, { heading: 'Video 2', text: 'The method, step by step' }, { heading: 'Video 3', text: 'Your 30-day plan' }] }, { padY: 48 }),
        B('footer')], actions: [{ type: 'tag', value: 'launch-optin' }] },
      { name: 'Video 1', slug: 'video-1', type: 'launch', blocks: [
        B('progress', { label: 'Video 1 of 3', percent: 33 }, { padY: 32 }), B('heading', { text: 'Video 1: The opportunity', level: 'h1' }), B('video'),
        B('text', { text: 'Your next video unlocks now. Watch it while the ideas are fresh.' }), B('button', { text: 'Watch video 2 →' }), B('footer')] },
      { name: 'Video 2', slug: 'video-2', type: 'launch', blocks: [
        B('progress', { label: 'Video 2 of 3', percent: 66 }, { padY: 32 }), B('heading', { text: 'Video 2: The method', level: 'h1' }), B('video'), B('button', { text: 'Watch video 3 →' }), B('footer')] },
      { name: 'Video 3', slug: 'video-3', type: 'launch', blocks: [
        B('progress', { label: 'Video 3 of 3', percent: 100 }, { padY: 32 }), B('heading', { text: 'Video 3: Your 30-day plan', level: 'h1' }), B('video'),
        B('countdown', { label: 'Doors open in', mode: 'evergreen', minutes: 1440, expired: 'Doors are open!' }), B('button', { text: 'See the program →', size: 'xl' }), B('footer')] },
      { name: 'Sales page', slug: 'join', type: 'sales', blocks: [
        B('hero', { eyebrow: 'DOORS ARE OPEN', headline: 'Join the 30-Day Launch Program', buttonText: 'Join now →', action: { type: 'url', target: 'https://buy.stripe.com/test_yourlink' } }, { padY: 72 }),
        B('features'), B('testimonials'), B('pricing'), B('guarantee'), B('faq'), B('footer')] }
    ]
  },
  vslFormat(false),
  vslFormat(true),
  bridgeFormat(false),
  bridgeFormat(true),
  {
    id: 'sales', name: 'Sales Page', category: 'Sales', icon: '💳',
    description: 'Long-form sales page, order step and order confirmation. Connect your Stripe or PayPal checkout link.',
    goal: 'Sell a product', theme: { primary: '#059669', font: 'DM Sans', headingFont: 'DM Sans', surface: '#ecfdf5' },
    steps: () => [
      { name: 'Sales page', slug: 'offer', type: 'sales', blocks: [
        B('hero', { eyebrow: 'NEW PROGRAM', headline: 'Finally, a Simple Way to Get Clients Every Week', subheadline: 'The complete program to attract, convert and keep high-paying clients.', buttonText: 'Yes, I want in!' }, { padY: 80 }),
        B('video'),
        B('features', {}, { bg: '#f8fafc' }),
        B('testimonials'),
        B('heading', { text: 'Choose your plan', level: 'h2' }, { padY: 40 }),
        B('pricing'),
        B('guarantee'),
        B('faq'),
        B('button', { text: 'Get instant access →', size: 'xl', sub: 'Secure checkout · Instant access' }, { padY: 40 }),
        B('footer')
      ] },
      { name: 'Order form', slug: 'order', type: 'checkout', blocks: [
        B('progress', { label: 'Step 2 of 3 · Your details', percent: 66 }, { padY: 32 }),
        B('heading', { text: 'Complete your order', level: 'h2' }),
        B('form', { title: '', buttonText: 'Continue to secure payment →', fields: [
          { name: 'name', label: 'Full name', type: 'text', required: true },
          { name: 'email', label: 'Email', type: 'email', required: true },
          { name: 'phone', label: 'Phone', type: 'tel', required: false }
        ], onSubmit: { type: 'url', target: 'https://buy.stripe.com/test_yourlink' }, privacy: 'Payments are processed securely by Stripe.' }),
        B('guarantee'),
        B('footer')
      ] },
      { name: 'Order confirmed', slug: 'welcome', type: 'thankyou', blocks: [
        B('heading', { text: '✅ Order confirmed. Welcome aboard!', level: 'h1' }, { padY: 72 }),
        B('text', { text: 'Your login details are on their way to your inbox.' }),
        B('button', { text: 'Go to the members area', action: { type: 'url', target: 'https://example.com/login' } }),
        B('footer')
      ] }
    ]
  },
  {
    id: 'tripwire', name: 'Tripwire Offer', category: 'Sales', icon: '⚡',
    description: 'Free opt-in, then an irresistible low-price one-time offer with a timer, then thank you.',
    goal: 'Convert leads to buyers', theme: { primary: '#f97316', font: 'Montserrat', headingFont: 'Montserrat', surface: '#fff7ed' },
    steps: () => [
      { name: 'Opt-in', slug: 'free', type: 'optin', blocks: [
        B('hero', { eyebrow: 'FREE TEMPLATE PACK', headline: 'Get 25 Done-For-You Social Media Templates', subheadline: 'Copy, paste, post. Grab them free.', buttonText: '' }, { padY: 64 }),
        B('form', { buttonText: 'Give me the templates', fields: [{ name: 'email', label: 'Email', type: 'email', required: true, placeholder: 'Best email' }] }),
        B('footer')
      ] },
      { name: 'One-time offer', slug: 'special-offer', type: 'sales', blocks: [
        B('progress', { label: 'Wait! Your order is not complete…', percent: 80 }, { padY: 24, bg: '#fff7ed' }),
        B('heading', { sub: 'ONE-TIME OFFER', text: 'Get the **Complete 365-Day Content Vault** for just $7', level: 'h1' }, { padY: 40 }),
        B('countdown', { label: 'This page expires in', mode: 'evergreen', minutes: 15, expired: 'Sorry, this offer has expired.' }),
        B('checklist', { title: 'What you get:', items: '365 post templates\nCaption swipe file\nCanva brand kit' }),
        B('button', { text: 'Yes! Upgrade my order for $7', size: 'xl', action: { type: 'url', target: 'https://buy.stripe.com/test_yourlink' } }),
        B('button', { text: 'No thanks, I will pass', variant: 'outline', size: 'md' }, { padY: 0 }),
        B('footer')
      ] },
      { name: 'Thank you', slug: 'thanks', type: 'thankyou', blocks: [
        B('heading', { text: 'Your templates are on the way!', level: 'h1' }, { padY: 72 }),
        B('text', { text: 'Check your inbox in the next 5 minutes.' }),
        B('footer')
      ] }
    ]
  },
  {
    id: 'application', name: 'Application Funnel', category: 'High-ticket', icon: '📋',
    description: 'Qualify prospects with a multi-step application before they book a call with you.',
    goal: 'Qualified applications', theme: { primary: '#0f766e', font: 'Inter', headingFont: 'Playfair Display', surface: '#f0fdfa' },
    steps: () => [
      { name: 'Landing', slug: 'apply', type: 'optin', blocks: [
        B('hero', { eyebrow: 'BY APPLICATION ONLY', headline: 'Work 1-on-1 With Me to Scale to $50k/Month', subheadline: 'A 12-week private coaching program for established service businesses.', buttonText: 'Start my application', layout: 'stacked' }, dark('#0f172a')),
        B('features', { items: [{ icon: '1', title: 'Apply', text: 'Answer a few questions (2 minutes).' }, { icon: '2', title: 'Get reviewed', text: 'We review every application personally.' }, { icon: '3', title: 'Strategy call', text: 'If it is a fit, book your call.' }] }),
        B('testimonials'),
        B('footer')
      ] },
      { name: 'Application: about you', slug: 'step-1', type: 'form', blocks: [
        B('progress', {}, { padY: 32 }),
        B('heading', { text: 'Tell us about you', level: 'h2' }),
        B('form', { buttonText: 'Next step →', privacy: '', fields: [
          { name: 'name', label: 'Full name', type: 'text', required: true },
          { name: 'email', label: 'Email', type: 'email', required: true },
          { name: 'phone', label: 'Phone / WhatsApp', type: 'tel', required: true },
          { name: 'website', label: 'Website', type: 'url', required: false }
        ] })
      ] },
      { name: 'Application: your business', slug: 'step-2', type: 'form', blocks: [
        B('progress', {}, { padY: 32 }),
        B('heading', { text: 'About your business', level: 'h2' }),
        B('form', { buttonText: 'Submit application →', privacy: '', fields: [
          { name: 'revenue', label: 'Current monthly revenue', type: 'select', required: true, options: 'Under $5k\n$5k–$20k\n$20k–$50k\n$50k+' },
          { name: 'challenge', label: 'What is your #1 challenge right now?', type: 'textarea', required: true },
          { name: 'investment', label: 'Are you ready to invest in growth if it is a fit?', type: 'radio', required: true, options: 'Yes, ready now\nIn the next 3 months\nJust researching' }
        ] })
      ] },
      { name: 'Book a call', slug: 'book', type: 'booking', blocks: [
        B('progress', { label: 'Application received ✓', percent: 100 }, { padY: 32 }),
        B('heading', { text: 'Great! Now pick a time for your strategy call', level: 'h2' }),
        B('embed', { html: '<!-- Replace with your Calendly / Cal.com embed -->\n<div style="padding:48px;border:2px dashed #cbd5e1;border-radius:12px;color:#64748b">Your booking calendar embed goes here</div>' }),
        B('footer')
      ] }
    ]
  },
  {
    id: 'quiz', name: 'Quiz Funnel', category: 'Lead generation', icon: '🧩',
    description: 'Interactive quiz that scores answers, captures the email, then reveals a personalised result.',
    goal: 'Segmented leads', theme: { primary: '#7c3aed', font: 'Poppins', headingFont: 'Poppins', surface: '#f5f3ff', bg: '#faf9ff' },
    steps: () => [
      { name: 'Quiz intro', slug: 'start', type: 'optin', blocks: [
        B('hero', { eyebrow: '2-MINUTE QUIZ', headline: 'What Type of Marketer Are You?', subheadline: 'Answer 4 quick questions and get a personalised growth plan.', buttonText: 'Take the quiz →' }, { padY: 88 }),
        B('stats', { items: [{ value: '48,210', label: 'Quizzes taken' }, { value: '2 min', label: 'To complete' }, { value: '100%', label: 'Free' }] }),
        B('footer')
      ] },
      { name: 'Questions', slug: 'questions', type: 'form', blocks: [
        B('quiz', { questions: [
          { q: 'How do you get most of your customers today?', options: 'Word of mouth|1\nSocial media|3\nPaid ads|5\nSEO / content|4' },
          { q: 'How many leads do you get per month?', options: 'Fewer than 10|1\n10–50|3\n50–200|5\n200+|7' },
          { q: 'Do you have an email list?', options: 'No|0\nYes, but I rarely email|2\nYes, I email weekly|5' },
          { q: 'What would you most like to improve?', options: 'Getting traffic|1\nConverting visitors|3\nSelling higher-ticket offers|5' }
        ], onComplete: { type: 'score' } }, { padY: 64 })
      ], paths: [
        { name: 'Most people', minScore: 0, target: 'results-optin', actions: [] },
        { name: 'Hot leads (score 16+)', minScore: 16, target: 'vip-call', actions: [] }
      ] },
      { name: 'VIP: book a call', slug: 'vip-call', type: 'booking', blocks: [
        B('heading', { sub: 'YOU QUALIFY', text: 'You are ready to scale. Let us map it out together.', level: 'h1' }, { padY: 64 }),
        B('form', { title: 'Request your free strategy call', buttonText: 'Request my call', fields: [
          { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'phone', label: 'Phone / WhatsApp', type: 'tel', required: true }
        ], onSubmit: { type: 'message' }, message: 'Thanks! We will contact you within 24 hours to book your call.' }),
        B('footer')
      ], paths: [{ name: 'After request', target: null, actions: [{ type: 'tag', value: 'hot-lead' }, { type: 'status', value: 'qualified' }] }] },
      { name: 'Get results', slug: 'results-optin', type: 'optin', paths: [{ name: 'After opt-in', target: 'result', actions: [{ type: 'tag', value: 'quiz-lead' }] }], blocks: [
        B('heading', { sub: 'ALMOST DONE', text: 'Your results are ready!', level: 'h1' }, { padY: 56 }),
        B('text', { text: 'Where should we send your personalised growth plan?' }),
        B('form', { buttonText: 'Show my results →' })
      ] },
      { name: 'Your result', slug: 'result', type: 'thankyou', blocks: [
        B('quizResult', { results: [
          { min: 0, title: 'The Hidden Gem 💎', text: 'Your business is great but too few people know about it. Your #1 lever is **consistent visibility**.' },
          { min: 9, title: 'The Momentum Builder 🚀', text: 'You have traction. Your #1 lever is **converting more of the traffic you already have**.' },
          { min: 16, title: 'The Scaler 📈', text: 'You have a working machine. Your #1 lever is **higher-ticket offers and automation**.' }
        ] }, { padY: 72 }),
        B('button', { text: 'Book a free strategy session', action: { type: 'url', target: 'https://calendly.com' } }),
        B('footer')
      ], paths: [{ name: 'Funnel ends', target: null, actions: [] }] }
    ]
  },
  {
    id: 'consultation', name: 'Free Consultation', category: 'Services', icon: '📞',
    description: 'For coaches, agencies and local businesses: request a free consultation or quote.',
    goal: 'Book appointments', theme: { primary: '#2563eb', font: 'Inter', headingFont: 'Inter', surface: '#eff6ff' },
    steps: () => [
      { name: 'Landing', slug: 'consult', type: 'optin', blocks: [
        B('hero', { eyebrow: 'FREE 30-MIN CONSULTATION', headline: 'Get a Custom Plan to Grow Your Business', subheadline: 'Talk to an expert, no strings attached.', buttonText: '' }, { padY: 64, bg: '#eff6ff' }),
        B('form', { title: 'Request your free consultation', buttonText: 'Request my consultation', fields: [
          { name: 'name', label: 'Name', type: 'text', required: true },
          { name: 'email', label: 'Email', type: 'email', required: true },
          { name: 'phone', label: 'Phone', type: 'tel', required: true },
          { name: 'service', label: 'I am interested in', type: 'select', required: false, options: 'Website\nMarketing\nConsulting\nSomething else' },
          { name: 'consent', label: 'I agree to be contacted about my request', type: 'checkbox', required: true }
        ] }, { bg: '#eff6ff', padY: 8 }),
        B('stats', {}, { padY: 48 }),
        B('testimonials'),
        B('faq'),
        B('footer')
      ] },
      { name: 'Confirmation', slug: 'thanks', type: 'thankyou', blocks: [
        B('heading', { text: 'Thanks! We will call you within 24 hours.', level: 'h1' }, { padY: 72 }),
        B('text', { text: 'Prefer to pick a time yourself? Use the calendar below.' }),
        B('embed'),
        B('footer')
      ] }
    ]
  },
  {
    id: 'waitlist', name: 'Product Launch Waitlist', category: 'Launch', icon: '🚀',
    description: 'Build anticipation and collect early-access signups before you launch.',
    goal: 'Early-access signups', theme: { primary: '#22d3ee', bg: '#0b1020', text: '#e5e7eb', muted: '#94a3b8', surface: '#131a33', font: 'DM Sans', headingFont: 'DM Sans' },
    steps: () => [
      { name: 'Waitlist', slug: 'join', type: 'optin', blocks: [
        B('hero', { eyebrow: 'COMING SOON', headline: 'The Smarter Way to Run Your Team', subheadline: 'Join the waitlist and get **50% off for life** when we launch.', buttonText: '' }, { padY: 96 }),
        B('form', { buttonText: 'Join the waitlist', privacy: 'No spam. One email when we launch.', fields: [{ name: 'email', label: '', type: 'email', required: true, placeholder: 'Enter your email' }] }, { padY: 0 }),
        B('countdown', { label: 'Launching in', mode: 'date', date: new Date(Date.now() + 21 * 864e5).toISOString().slice(0, 16) }, { padY: 48 }),
        B('features'),
        B('footer')
      ] },
      { name: 'You are on the list', slug: 'joined', type: 'thankyou', blocks: [
        B('heading', { text: 'You are on the list! 🎉', level: 'h1' }, { padY: 96 }),
        B('text', { text: 'Want to skip the line? Share with a friend and move up.' }),
        B('button', { text: 'Share on X', action: { type: 'url', target: 'https://twitter.com/intent/tweet?text=Just%20joined%20the%20waitlist' } }),
        B('footer')
      ] }
    ]
  },
  {
    id: 'challenge', name: 'Challenge / Event', category: 'Events', icon: '🏆',
    description: 'Sign-ups for a 5-day challenge, bootcamp or live event, with a welcome page and community link.',
    goal: 'Event signups', theme: { primary: '#db2777', font: 'Montserrat', headingFont: 'Montserrat', surface: '#fdf2f8' },
    steps: () => [
      { name: 'Sign up', slug: 'join', type: 'optin', blocks: [
        B('hero', { eyebrow: 'FREE 5-DAY CHALLENGE', headline: 'Build Your First Funnel in 5 Days', subheadline: 'One 20-minute lesson per day. Live Q&A. Prizes for finishers.', buttonText: 'Join the challenge free' }, dark('#831843')),
        B('features', { columns: 1, items: [
          { icon: '📅', title: 'Day 1: Pick your offer', text: '' }, { icon: '🧲', title: 'Day 2: Create the lead magnet', text: '' },
          { icon: '🛠', title: 'Day 3: Build the pages', text: '' }, { icon: '✉️', title: 'Day 4: Write the follow-up', text: '' }, { icon: '🚀', title: 'Day 5: Launch!', text: '' }
        ] }, { width: 'narrow' }),
        B('form', { title: 'Save my spot', buttonText: 'I am in! →' }),
        B('footer')
      ] },
      { name: 'Welcome', slug: 'welcome', type: 'thankyou', blocks: [
        B('heading', { text: 'Welcome to the challenge!', level: 'h1' }, { padY: 72 }),
        B('checklist', { title: 'Do these 2 things now:', items: 'Join the private community\nWhitelist our email so you get Day 1' }),
        B('button', { text: 'Join the community', action: { type: 'url', target: 'https://facebook.com/groups' } }),
        B('footer')
      ] }
    ]
  },
  {
    id: 'survey', name: 'Survey Funnel', category: 'Research', icon: '📊',
    description: 'Ask your audience what they want, collect answers and contact details.',
    goal: 'Feedback & insights', theme: { primary: '#0891b2', font: 'Inter', headingFont: 'Inter', surface: '#ecfeff' },
    steps: () => [
      { name: 'Survey', slug: 'survey', type: 'form', blocks: [
        B('heading', { sub: 'QUICK SURVEY', text: 'Help us build what you need', level: 'h1' }, { padY: 56 }),
        B('text', { text: '3 questions, 60 seconds. Get a $10 coupon as a thank-you.' }),
        B('quiz', { questions: [
          { q: 'Which topic should we cover next?', options: 'Email marketing\nPaid ads\nSales calls\nAutomation' },
          { q: 'How do you prefer to learn?', options: 'Video\nWritten guides\nLive workshops' },
          { q: 'How likely are you to recommend us?', options: '9–10\n7–8\n0–6' }
        ] })
      ] },
      { name: 'Claim reward', slug: 'reward', type: 'optin', blocks: [
        B('heading', { text: 'Thanks! Where should we send your coupon?', level: 'h2' }, { padY: 56 }),
        B('form', { buttonText: 'Send my coupon', onSubmit: { type: 'message' }, message: 'Done! Your coupon code is THANKS10.' })
      ] }
    ]
  },
  {
    id: 'coupon', name: 'Coupon / Discount', category: 'E-commerce', icon: '🏷️',
    description: 'Unlock a discount code in exchange for an email: great for stores and local businesses.',
    goal: 'Coupon claims', theme: { primary: '#dc2626', font: 'Poppins', headingFont: 'Poppins', surface: '#fef2f2' },
    steps: () => [
      { name: 'Claim coupon', slug: 'claim', type: 'optin', blocks: [
        B('hero', { eyebrow: 'LIMITED TIME', headline: 'Unlock **20% OFF** Your First Order', subheadline: 'Enter your email and we will reveal your code instantly.', buttonText: '' }, { padY: 72, bg: '#fef2f2' }),
        B('form', { buttonText: 'Reveal my code', fields: [{ name: 'email', label: 'Email', type: 'email', required: true }] }, { bg: '#fef2f2', padY: 8 }),
        B('countdown', { label: 'Offer ends in', mode: 'evergreen', minutes: 60 }, { padY: 40 }),
        B('footer')
      ] },
      { name: 'Your code', slug: 'code', type: 'thankyou', blocks: [
        B('heading', { sub: 'YOUR DISCOUNT CODE', text: 'WELCOME20', level: 'h1' }, { padY: 80 }),
        B('text', { text: 'Use it at checkout. Valid for 7 days.' }),
        B('button', { text: 'Shop now', action: { type: 'url', target: 'https://example.com/shop' } }),
        B('footer')
      ] }
    ]
  },
  {
    id: 'blank', name: 'Blank Funnel', category: 'Start from scratch', icon: '＋',
    description: 'A two-step funnel (page + thank you) with nothing on it. Build anything.',
    goal: 'Anything', theme: {},
    steps: () => [
      { name: 'Landing page', slug: 'home', type: 'optin', blocks: [B('heading', { text: 'Your headline', level: 'h1' }, { padY: 80 }), B('form')] },
      { name: 'Thank you', slug: 'thank-you', type: 'thankyou', blocks: [B('heading', { text: 'Thank you!', level: 'h1' }, { padY: 80 })] }
    ]
  }
];

// Sample pictures for the formats' pages, so each funnel shows its layout before you add your own
const FORMAT_PICS = { 'lead-magnet': 'book', webinar: 'stage', 'webinar-call': 'portrait', launch: 'stage', vsl: 'stage', 'vsl-call': 'portrait', bridge: 'journey', 'bridge-call': 'portrait',
  sales: 'product', tripwire: 'product', application: 'portrait', quiz: 'journey', consultation: 'portrait', waitlist: 'product', challenge: 'community', coupon: 'product' };
const COL_PICS = ['stage', 'journey', 'product', 'community'];
FORMATS.forEach(f => {
  const pic = FORMAT_PICS[f.id]; if (!pic) return;
  const src = '/samples/' + pic + '.svg', orig = f.steps;
  f.steps = () => orig().map((st, si) => {
    st.blocks.forEach(b => {
      if (b.type === 'hero' && !b.props.image && si === 0) { b.props.image = src; b.props.layout = 'split'; b.style.width = 'wide'; }
      if (b.type === 'video' && !b.props.url && !b.props.poster) b.props.poster = src;
      if (b.type === 'columns' && b.props.items.length >= 3 && !b.props.items.some(i => i.image)) b.props.items.forEach((i, k) => { i.image = '/samples/' + COL_PICS[k % 4] + '.svg'; });
    });
    return st;
  });
});

// Single-page "step templates" for adding a step to an existing funnel
const STEP_TEMPLATES = {
  blank: { name: 'Blank page', type: 'page', blocks: () => [] },
  optin: { name: 'Opt-in page', type: 'optin', blocks: () => [B('hero', { buttonText: '' }), B('form'), B('footer')] },
  thankyou: { name: 'Thank you page', type: 'thankyou', blocks: () => [B('heading', { text: 'Thank you! 🎉', level: 'h1' }, { padY: 80 }), B('text', { text: 'Check your inbox for the next steps.' }), B('footer')] },
  sales: { name: 'Sales page', type: 'sales', blocks: () => [B('hero'), B('video'), B('features'), B('testimonials'), B('pricing'), B('guarantee'), B('faq'), B('footer')] },
  quiz: { name: 'Quiz page', type: 'quiz', blocks: () => [B('quiz')] },
  application: { name: 'Application form', type: 'application', blocks: () => [B('progress'), B('heading', { text: 'Tell us about you' }), B('form', { fields: [
    { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'goal', label: 'What is your main goal?', type: 'textarea', required: true }
  ] })] },
  webinar: { name: 'Webinar / video page', type: 'webinar', blocks: () => [B('heading', { text: 'Watch the training', level: 'h1' }), B('video'), B('button'), B('footer')] },
  booking: { name: 'Booking page', type: 'booking', blocks: () => [B('heading', { text: 'Pick a time that works for you' }), B('embed'), B('footer')] },
  upsell: { name: 'Upsell / one-time offer', type: 'sales', blocks: () => [B('heading', { sub: 'WAIT!', text: 'Special one-time offer', level: 'h1' }), B('countdown'), B('checklist'), B('button', { text: 'Yes, add this to my order' }), B('button', { text: 'No thanks', variant: 'outline', size: 'md' }), B('footer')] }
};


// ---------- Page types & page design library (Funnelr-style "Add → Page") ----------
const PAGE_TYPES = [
  { id: 'optin', name: 'Opt-in', icon: '👤', help: 'Capture a name and email' },
  { id: 'form', name: 'Form', icon: '📝', help: 'Longer forms, surveys and quizzes' },
  { id: 'webinar', name: 'Webinar', icon: '📡', help: 'Registration, waiting room, replay' },
  { id: 'launch', name: 'Launch', icon: '🚀', help: 'Pre-launch video series' },
  { id: 'bridge', name: 'Bridge', icon: '🔗', help: 'Warm visitors up before an offer' },
  { id: 'sales', name: 'Sales', icon: '💲', help: 'Sell a product or program' },
  { id: 'checkout', name: 'Checkout', icon: '🛒', help: 'Collect order details, link to payment' },
  { id: 'upsell', name: 'Upsell', icon: '⬆️', help: 'One-time offer after purchase' },
  { id: 'booking', name: 'Booking', icon: '📅', help: 'Book a call or appointment' },
  { id: 'thankyou', name: 'Thank you', icon: '✅', help: 'Confirm and point to the next step' },
  { id: 'custom', name: 'Custom', icon: '📄', help: 'Start from a blank page' }
];
const soon = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 16);
const D = (id, type, name, blocks, category) => ({ id, type, name, category: category || type, blocks });
const PAGE_DESIGNS = [
  // Opt-in
  D('optin-classic', 'optin', 'Classic centered', () => [B('hero', { buttonText: '' }, { padY: 64 }), B('form'), B('checklist'), B('footer')]),
  D('optin-split', 'optin', 'Split with columns', () => [
    B('heading', { sub: 'FREE GUIDE', text: 'Get the guide that shows you exactly what to do next', level: 'h1' }, { align: 'left', padY: 56, width: 'wide' }),
    B('columns', { valign: 'center', items: [
      { image: '', heading: 'What you will get', text: '✓ The step-by-step framework\n✓ Real examples you can copy\n✓ A 1-page checklist', buttonText: '' },
      { image: '/samples/book.svg', heading: '', text: '', buttonText: '' }] }),
    B('form', { title: 'Send me the guide' }), B('testimonials'), B('footer')]),
  D('optin-dark', 'optin', 'Bold dark', () => [B('hero', { eyebrow: 'FREE TRAINING', buttonText: '' }, dark('#0f172a')), B('form', {}, { bg: '#0f172a', padY: 8 }), B('stats', {}, { padY: 48 }), B('footer')]),
  D('optin-minimal', 'optin', 'Minimal one-field', () => [B('heading', { text: 'Join 10,000+ subscribers', level: 'h1' }, { padY: 96 }), B('text', { text: 'One email a week. Practical, short, useful.' }), B('form', { card: false, buttonText: 'Subscribe', fields: [{ name: 'email', label: '', type: 'email', required: true, placeholder: 'you@example.com' }] })]),
  // Form
  D('form-application', 'form', 'Application form', () => [B('progress'), B('heading', { text: 'Tell us about you' }), B('form', { buttonText: 'Continue →', privacy: '', fields: [
    { name: 'name', label: 'Full name', type: 'text', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'phone', label: 'Phone', type: 'tel', required: true },
    { name: 'goal', label: 'What is your main goal?', type: 'textarea', required: true }, { name: 'budget', label: 'Budget', type: 'select', required: false, options: 'Under $1k\n$1k–$5k\n$5k+' }] })]),
  D('form-quiz', 'form', 'Scored quiz', () => [B('quiz', { onComplete: { type: 'score' } }, { padY: 64 })]),
  D('form-survey', 'form', 'Survey', () => [B('heading', { sub: 'QUICK SURVEY', text: 'Help us help you', level: 'h1' }, { padY: 56 }), B('quiz', { questions: [{ q: 'What do you need most right now?', options: 'More leads\nMore sales\nMore time' }, { q: 'How did you hear about us?', options: 'Social media\nA friend\nSearch' }] })]),
  // Webinar
  D('webinar-register', 'webinar', 'Registration', () => [B('hero', { eyebrow: 'FREE LIVE TRAINING', buttonText: '' }, dark('#111827')), B('countdown', { label: 'Starts in', mode: 'date', date: soon(5) }, { padY: 32 }), B('checklist'), B('form', { title: 'Save my seat', buttonText: 'Register now →' }), B('footer')]),
  D('webinar-waiting', 'webinar', 'Waiting room', () => [B('heading', { sub: 'WAITING ROOM', text: 'The training starts soon. Stay on this page.', level: 'h1' }, { padY: 64 }), B('countdown', { label: 'We go live in', mode: 'date', date: soon(1) }), B('video', { caption: 'Watch this while you wait' }), B('checklist', { title: 'Get ready:', items: 'Grab a notebook\nClose other tabs\nStay to the end for the bonus' })], 'Webinar waiting room'),
  D('webinar-replay', 'webinar', 'Replay', () => [B('heading', { sub: 'REPLAY', text: 'Watch the replay', level: 'h1' }, { padY: 48 }), B('video'), B('countdown', { label: 'Replay disappears in', mode: 'evergreen', minutes: 2880 }), B('pricing'), B('guarantee'), B('footer')], 'Webinar replay'),
  D('webinar-late', 'webinar', 'Missed it / late', () => [B('heading', { text: 'You just missed the live session', level: 'h1' }, { padY: 80 }), B('text', { text: 'Good news: the replay is available for a limited time.' }), B('button', { text: 'Watch the replay →' }), B('footer')], 'Webinar late'),
  // Launch
  D('launch-video', 'launch', 'Launch video', () => [B('progress', { label: 'Video 1 of 3', percent: 33 }, { padY: 32 }), B('heading', { text: 'Video 1: The opportunity', level: 'h1' }), B('video'), B('text', { text: 'Leave a comment below with your biggest takeaway.' }), B('button', { text: 'Unlock video 2 →' }), B('footer')]),
  D('launch-cards', 'launch', 'Video series hub', () => [B('heading', { sub: 'FREE VIDEO SERIES', text: 'Watch all 3 videos', level: 'h1' }, { padY: 56 }), B('video'), B('columns', { card: true, items: [
    { heading: 'Video 1', text: 'The opportunity', buttonText: 'Watch' }, { heading: 'Video 2', text: 'The method', buttonText: 'Watch' }, { heading: 'Video 3', text: 'The plan', buttonText: 'Watch' }] }), B('footer')]),
  // Bridge
  D('bridge-video', 'bridge', 'Video bridge', () => [B('heading', { sub: 'BEFORE YOU GO…', text: 'Watch this 3-minute video first', level: 'h1' }, { padY: 56 }), B('video'), B('button', { text: 'Yes, show me the offer →', size: 'xl' }), B('footer')]),
  D('bridge-story', 'bridge', 'Story bridge', () => [B('heading', { text: 'How I went from stuck to fully booked', level: 'h1' }, { padY: 64 }),
    B('text', { text: 'Two years ago I was exactly where you are now…\n\nThen I found a simple system that changed everything. Here is what happened next.', size: 'lg' }), B('image', { src: '/samples/journey.svg' }), B('button', { text: 'Show me the system →' }), B('footer')]),
  // Sales
  D('sales-long', 'sales', 'Long-form sales', () => [B('hero', { eyebrow: 'NEW PROGRAM' }, { padY: 80 }), B('video'), B('features'), B('testimonials'), B('pricing'), B('guarantee'), B('faq'), B('button', { text: 'Get instant access →', size: 'xl' }), B('footer')]),
  D('sales-vsl', 'sales', 'Short video sales letter', () => [B('heading', { text: 'Watch this short video to see how it works', level: 'h1' }, { padY: 48 }), B('video'), B('button', { text: 'Buy now: $47', size: 'xl', sub: 'Instant access · 30-day guarantee' }), B('guarantee'), B('footer')]),
  D('sales-product', 'sales', 'Product with columns', () => [B('columns', { valign: 'center', items: [
    { image: '/samples/product.svg', heading: 'The Complete Toolkit', text: 'Everything you need to launch in 30 days.\n\n**$97** one-time', buttonText: 'Buy now →', action: { type: 'next' } },
    { image: '', heading: '', text: '' }] }, { padY: 64 }), B('features'), B('testimonials'), B('faq'), B('footer')]),
  // Checkout
  D('checkout-simple', 'checkout', 'Order form', () => [B('progress', { label: 'Step 2 of 3 · Your details', percent: 66 }, { padY: 32 }), B('heading', { text: 'Complete your order' }),
    B('form', { buttonText: 'Continue to secure payment →', onSubmit: { type: 'url', target: 'https://buy.stripe.com/test_yourlink' }, privacy: 'Payments are processed securely by Stripe.', fields: [
      { name: 'name', label: 'Full name', type: 'text', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'phone', label: 'Phone', type: 'tel', required: false }] }), B('guarantee'), B('footer')]),
  D('checkout-summary', 'checkout', 'Order summary + form', () => [B('heading', { text: 'Checkout', level: 'h1' }, { padY: 40 }), B('columns', { card: true, items: [
    { heading: 'Your order', text: '**The Complete Toolkit**\nLifetime access\n\nTotal: **$97**', buttonText: '' }, { heading: 'What happens next', text: 'Enter your details, pay securely, and get instant access by email.', buttonText: '' }] }),
    B('form', { buttonText: 'Pay now →', onSubmit: { type: 'url', target: 'https://buy.stripe.com/test_yourlink' } }), B('footer')]),
  // Upsell
  D('upsell-oto', 'upsell', 'One-time offer', () => [B('progress', { label: 'Wait! Your order is not complete…', percent: 80 }, { padY: 24 }), B('heading', { sub: 'ONE-TIME OFFER', text: 'Add the Pro Pack for just $27', level: 'h1' }), B('countdown', { mode: 'evergreen', minutes: 15 }), B('checklist'),
    B('button', { text: 'Yes, add it to my order', size: 'xl', action: { type: 'url', target: 'https://buy.stripe.com/test_yourlink' } }), B('button', { text: 'No thanks', variant: 'outline', size: 'md' }, { padY: 0 }), B('footer')]),
  D('upsell-downsell', 'upsell', 'Downsell', () => [B('heading', { text: 'Not ready? Get the lite version for $9', level: 'h1' }, { padY: 64 }), B('checklist', { items: 'The core templates\nThe quick-start video' }), B('button', { text: 'Yes, I want the lite version', action: { type: 'url', target: 'https://buy.stripe.com/test_yourlink' } }), B('button', { text: 'No thanks', variant: 'outline', size: 'md' }, { padY: 0 }), B('footer')]),
  // Booking
  D('booking-calendar', 'booking', 'Calendar embed', () => [B('heading', { sub: 'RESERVE YOUR SPOT', text: 'Book a call', level: 'h1' }, { padY: 56 }), B('text', { text: 'Pick a time that works for you.' }), B('embed', { html: '<!-- Paste your Calendly / Cal.com embed code here -->\n<div style="padding:60px;border:2px dashed #cbd5e1;border-radius:12px;color:#64748b">Booking calendar goes here</div>' }), B('footer')]),
  D('booking-request', 'booking', 'Request a call', () => [B('hero', { eyebrow: 'FREE CONSULTATION', headline: 'Book your free strategy call', buttonText: '' }, { padY: 56 }), B('form', { buttonText: 'Request my call', fields: [
    { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'phone', label: 'Phone', type: 'tel', required: true },
    { name: 'time', label: 'Best time to call', type: 'radio', required: true, options: 'Morning\nAfternoon\nEvening' }] }), B('testimonials'), B('footer')]),
  // Thank you
  D('thankyou-simple', 'thankyou', 'Simple', () => [B('heading', { text: 'Thank you! 🎉', level: 'h1' }, { padY: 96 }), B('text', { text: 'Check your inbox for the next steps.' }), B('footer')]),
  D('thankyou-steps', 'thankyou', 'Next steps', () => [B('heading', { text: 'You are in! Do these 3 things now', level: 'h1' }, { padY: 64 }), B('columns', { card: true, items: [
    { heading: '1. Check your email', text: 'Your access link is on its way.' }, { heading: '2. Join the community', text: 'Meet others on the same journey.', buttonText: 'Join', action: { type: 'url', target: 'https://example.com' } }, { heading: '3. Book onboarding', text: 'Get set up in 15 minutes.', buttonText: 'Book', action: { type: 'url', target: 'https://calendly.com' } }] }), B('footer')]),
  D('thankyou-download', 'thankyou', 'Download', () => [B('heading', { text: 'Your download is ready', level: 'h1' }, { padY: 80 }), B('button', { text: '⬇ Download now', size: 'xl', action: { type: 'url', target: 'https://example.com/file.pdf' } }), B('video', { caption: 'A quick welcome message' }), B('footer')]),
  // Custom
  D('custom-blank', 'custom', 'Blank page', () => []),
  D('custom-starter', 'custom', 'Starter layout', () => [B('heading', { text: 'Your headline', level: 'h1' }, { padY: 80 }), B('text'), B('button'), B('footer')])
];
// Sample pictures (original FunnelForge illustrations in public/samples) so designs show their layout
const S = n => '/samples/' + n + '.svg';
const REVIEW = { quote: '[Paste a real reader review here]', name: '[Reader name]', role: '[Where they left it, e.g. Amazon]', avatar: '' };
const BUY = { type: 'url', target: 'https://YOUR-LINK' };
const MORE_DESIGNS = [
  // Opt-in
  D('optin-photo', 'optin', 'Photo split', () => [B('hero', { eyebrow: 'FREE CHEAT SHEET', headline: 'The 5-minute plan that gets you unstuck', layout: 'split', image: S('portrait'), buttonText: '' }, { padY: 64, width: 'wide' }), B('form', { title: 'Where should I send it?' }), B('checklist'), B('footer')]),
  D('optin-book', 'optin', 'Free chapter (book cover)', () => [B('hero', { eyebrow: 'READ THE FIRST CHAPTER FREE', headline: 'Start the story tonight', subheadline: 'Enter your email and the opening chapter lands in your inbox in a minute.', layout: 'split', image: S('book'), buttonText: '' }, Object.assign(dark('#141416'), { padY: 64, width: 'wide' })), B('form', { title: 'Send me the free chapter', buttonText: 'Send it now →' }, { bg: '#141416', padY: 8 }), B('testimonials', { items: [REVIEW, REVIEW] }), B('footer')]),
  D('optin-community', 'optin', 'Join the community', () => [B('image', { src: S('community'), maxWidth: 960 }, { padY: 0, width: 'wide' }), B('heading', { sub: 'FREE MEMBERSHIP', text: 'Join people who are doing the work together', level: 'h1' }, { padY: 40 }), B('form', { buttonText: 'Join free →' }), B('stats'), B('footer')]),
  // Form
  D('form-split', 'form', 'Form with photo', () => [B('columns', { valign: 'center', items: [
    { image: S('portrait'), heading: '', text: '' }, { heading: 'Tell us a little about you', text: 'It takes under a minute and helps us send you the right thing.' }] }, { padY: 56, width: 'wide' }),
    B('form', { buttonText: 'Send →', fields: [{ name: 'name', label: 'Name', type: 'text', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'message', label: 'How can we help?', type: 'textarea', required: false }] }), B('footer')]),
  D('form-contact', 'form', 'Contact form', () => [B('heading', { sub: 'GET IN TOUCH', text: 'Send us a message', level: 'h1' }, { padY: 64 }), B('form', { buttonText: 'Send message', onSubmit: { type: 'message' }, message: 'Thanks! We will reply within one working day.', fields: [
    { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'topic', label: 'Topic', type: 'select', required: false, options: 'Question\nPartnership\nMedia' }, { name: 'message', label: 'Message', type: 'textarea', required: true }] }), B('footer')]),
  D('form-reader', 'form', 'Reader survey', () => [B('image', { src: S('book'), maxWidth: 220 }, { padY: 40 }), B('heading', { text: 'Which part of the story matters most to you?', level: 'h1' }), B('quiz', { showProgress: true, questions: [
    { q: 'What brought you here?', options: 'The films\nThe people behind them\nThe comeback story' }, { q: 'How do you like to read?', options: 'Ebook\nPaperback\nAudiobook' }] }), B('footer')]),
  // Webinar
  D('webinar-live', 'webinar', 'Live room', () => [B('heading', { sub: '● LIVE NOW', text: 'Welcome! We are live', level: 'h1' }, Object.assign(dark('#0b0d14'), { padY: 40 })), B('image', { src: S('stage'), maxWidth: 960, rounded: true }, { bg: '#0b0d14', padY: 8, width: 'wide' }),
    B('text', { text: 'Replace the picture above with your live stream (Video or Embed block). Offers appear below.' }, { bg: '#0b0d14', textColor: '#cbd5e1' }), B('pricing'), B('footer')]),
  D('webinar-split', 'webinar', 'Registration with host photo', () => [B('hero', { eyebrow: 'FREE LIVE TRAINING · LIMITED SEATS', headline: 'How to [get the result] without [the pain]', layout: 'split', image: S('stage'), buttonText: '' }, Object.assign(dark('#111827'), { padY: 64, width: 'wide' })),
    B('countdown', { label: 'Starts in', mode: 'webinar' }, { padY: 32 }), B('columns', { valign: 'center', items: [{ image: S('portrait'), heading: '' }, { heading: 'Your host', text: '[Your name] has [one honest line about your experience]. In this session you will learn the exact steps.' }] }), B('form', { title: 'Save my seat', buttonText: 'Register free →' }), B('footer')]),
  D('webinar-author', 'webinar', 'Author event', () => [B('hero', { eyebrow: 'LIVE AUTHOR EVENT', headline: 'The story behind the book', subheadline: 'Join the author live for stories, pictures and a reader Q&A.', layout: 'split', image: S('author'), buttonText: '' }, Object.assign(dark('#141416'), { padY: 64, width: 'wide' })),
    B('checklist', { title: 'In this session:', items: 'Stories that did not make the book\nRare pictures and behind-the-scenes moments\nLive Q&A with readers' }), B('form', { title: 'Reserve my seat', buttonText: 'Count me in →' }), B('footer')]),
  // Launch
  D('launch-poster', 'launch', 'Video with cover', () => [B('progress', { label: 'Video 2 of 3', percent: 66 }, { padY: 32 }), B('heading', { text: 'Video 2: The method', level: 'h1' }), B('video', { poster: S('stage') }), B('checklist', { title: 'In this video:', items: 'The 3 steps\nA real example\nWhat to do tonight' }), B('button', { text: 'Unlock video 3 →' }), B('footer')]),
  D('launch-waitlist', 'launch', 'Doors open soon', () => [B('hero', { eyebrow: 'DOORS OPEN SOON', headline: 'Get notified the moment enrolment opens', layout: 'split', image: S('product'), buttonText: '' }, { padY: 64, width: 'wide' }), B('countdown', { label: 'Doors open in', mode: 'date', date: soon(7) }), B('form', { buttonText: 'Put me on the list' }), B('footer')]),
  D('launch-open', 'launch', 'Cart open', () => [B('heading', { sub: 'ENROLMENT IS OPEN', text: 'Join before the doors close', level: 'h1' }, Object.assign(dark('#0f172a'), { padY: 56 })), B('countdown', { label: 'Doors close in', mode: 'date', date: soon(3) }, { bg: '#0f172a', textColor: '#fff' }), B('image', { src: S('product'), maxWidth: 640 }), B('pricing'), B('faq'), B('footer')]),
  D('launch-recap', 'launch', 'Series recap', () => [B('heading', { text: 'Missed a video? Catch up here', level: 'h1' }, { padY: 56 }), B('columns', { card: true, items: [
    { image: S('stage'), heading: 'Video 1', text: 'The opportunity', buttonText: 'Watch' }, { image: S('journey'), heading: 'Video 2', text: 'The method', buttonText: 'Watch' }, { image: S('product'), heading: 'Video 3', text: 'The plan', buttonText: 'Watch' }] }, { width: 'wide' }), B('footer')]),
  // Bridge
  D('bridge-author', 'bridge', 'Author story', () => [B('columns', { valign: 'center', items: [{ image: S('author') }, { heading: 'Why I wrote this book', text: '[Two or three honest sentences on what pushed you to write it.]\n\nHere is the part most people never hear.', buttonText: 'Read the story →', action: { type: 'next' } }] }, { padY: 64, width: 'wide' }), B('footer')]),
  D('bridge-review', 'bridge', 'Recommendation', () => [B('heading', { sub: 'MY HONEST RECOMMENDATION', text: 'The one tool I use every single day', level: 'h1' }, { padY: 56 }), B('image', { src: S('product'), maxWidth: 640 }), B('checklist', { title: 'Why I recommend it:', items: 'It saves me hours every week\nIt is simple to set up\nThere is a free trial' }), B('button', { text: 'Try it free →', action: BUY }), B('footer')]),
  D('bridge-gift', 'bridge', 'Thank-you gift', () => [B('heading', { text: 'Thanks for signing up! Here is a little extra', level: 'h1' }, { padY: 64 }), B('video', { poster: S('gloves') }), B('text', { text: 'Watch this short message. There is a special offer for new members underneath.' }), B('button', { text: 'See the offer →' }), B('footer')]),
  D('bridge-dark', 'bridge', 'Cinematic dark', () => [B('hero', { eyebrow: 'ONE MORE THING', headline: 'Before you go, watch this', buttonText: '', layout: 'stacked' }, Object.assign(dark('#0b0d14'), { padY: 56 })), B('video', { poster: S('gloves') }, { bg: '#0b0d14' }), B('button', { text: 'Continue →', size: 'xl' }, { bg: '#0b0d14', padY: 40 }), B('footer')]),
  // Sales
  D('sales-book', 'sales', 'Book sales page', () => [B('hero', { eyebrow: 'NEW EDITION', headline: '[Book title]', subheadline: '[One line on what the reader gets from this book.]', layout: 'split', image: S('book'), buttonText: 'Get the ebook', action: BUY }, Object.assign(dark('#141416'), { padY: 72, width: 'wide' })),
    B('checklist', { title: 'Inside the book:', items: '[Chapter or theme 1]\n[Chapter or theme 2]\n[Chapter or theme 3]' }), B('testimonials', { items: [REVIEW, REVIEW, REVIEW] }), B('columns', { valign: 'center', items: [{ image: S('author') }, { heading: 'About the author', text: '[Short, true bio.]' }] }, { width: 'wide' }),
    B('pricing', { plans: [{ name: 'Ebook', price: '$12.99', period: '', features: 'Instant download\nRead on any device', buttonText: 'Buy the ebook', link: 'https://YOUR-LINK', highlight: false }, { name: 'Bundle', price: '$19.99', period: '', features: 'Both books\nAll bonuses', buttonText: 'Get the bundle', link: 'https://YOUR-LINK', highlight: true }] }), B('footer')]),
  D('sales-course', 'sales', 'Course sales page', () => [B('hero', { eyebrow: 'ONLINE COURSE', layout: 'split', image: S('product') }, { padY: 72, width: 'wide' }), B('features'), B('columns', { card: true, items: [
    { image: S('stage'), heading: 'Module 1', text: 'Foundations' }, { image: S('journey'), heading: 'Module 2', text: 'The system' }, { image: S('community'), heading: 'Module 3', text: 'Community and support' }] }, { width: 'wide' }), B('pricing'), B('guarantee'), B('faq'), B('footer')]),
  D('sales-coach', 'sales', 'Coaching offer', () => [B('columns', { valign: 'center', items: [{ heading: 'Work with me 1-to-1', text: 'A 12-week coaching programme for [who it is for].', buttonText: 'Apply now →', action: { type: 'next' } }, { image: S('portrait') }] }, { padY: 72, width: 'wide' }), B('checklist'), B('testimonials'), B('faq'), B('footer')]),
  // Checkout
  D('checkout-product', 'checkout', 'Product image checkout', () => [B('columns', { valign: 'center', items: [{ image: S('product') }, { heading: 'The Complete Toolkit', text: 'Lifetime access · instant download\n\nTotal today: **$97**' }] }, { padY: 48, width: 'wide' }),
    B('form', { buttonText: 'Continue to secure payment →', onSubmit: BUY, privacy: 'Payment is handled by your payment provider.', fields: [{ name: 'name', label: 'Full name', type: 'text', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }] }), B('guarantee'), B('footer')]),
  D('checkout-book', 'checkout', 'Choose your store', () => [B('image', { src: S('book'), maxWidth: 260 }, { padY: 48 }), B('heading', { text: 'Where would you like to buy?', level: 'h1' }), B('columns', { card: true, items: [
    { heading: 'Amazon', text: 'Kindle and paperback', buttonText: 'Buy on Amazon', action: BUY }, { heading: 'Direct', text: 'Instant ebook download', buttonText: 'Buy direct', action: BUY }] }), B('footer')]),
  D('checkout-two-step', 'checkout', 'Two-step order', () => [B('progress', { label: 'Step 1 of 2 · Where should we send it?', percent: 50 }, { padY: 32 }), B('columns', { valign: 'center', items: [{ image: S('product') }, { heading: 'You are almost done', text: '✓ Instant access\n✓ 30-day guarantee\n✓ Secure checkout' }] }, { width: 'wide' }),
    B('form', { buttonText: 'Go to step 2 →', fields: [{ name: 'name', label: 'Name', type: 'text', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }] }), B('footer')]),
  // Upsell
  D('upsell-bundle', 'upsell', 'Bundle upgrade', () => [B('progress', { label: 'Wait! One more thing…', percent: 80 }, { padY: 24 }), B('heading', { sub: 'UPGRADE TO THE BUNDLE', text: 'Get both books and all bonuses', level: 'h1' }), B('image', { src: S('book'), maxWidth: 300 }), B('checklist', { items: '[Book 2]\n[Bonus 1]\n[Bonus 2]' }),
    B('button', { text: 'Yes, upgrade me', size: 'xl', action: BUY }), B('button', { text: 'No thanks', variant: 'outline', size: 'md' }, { padY: 0 }), B('footer')]),
  D('upsell-video', 'upsell', 'Video upsell', () => [B('heading', { text: 'Your order is confirmed. Watch this before you go', level: 'h1' }, { padY: 48 }), B('video', { poster: S('stage') }), B('button', { text: 'Add it for $27 →', size: 'xl', action: BUY }), B('button', { text: 'No thanks', variant: 'outline', size: 'md' }, { padY: 0 }), B('footer')]),
  D('upsell-split', 'upsell', 'Product split', () => [B('columns', { valign: 'center', items: [{ image: S('product') }, { heading: 'Add the Pro Pack: $27', text: 'Only available on this page.', buttonText: 'Add to my order', action: BUY }] }, { padY: 64, width: 'wide' }), B('countdown', { mode: 'evergreen', minutes: 15, label: 'This offer ends in' }), B('button', { text: 'No thanks', variant: 'outline', size: 'md' }), B('footer')]),
  D('upsell-dark', 'upsell', 'Bold dark offer', () => [B('heading', { sub: 'ONE-TIME OFFER', text: 'Go further with the VIP upgrade', level: 'h1' }, Object.assign(dark('#0f172a'), { padY: 64 })), B('image', { src: S('community'), maxWidth: 760 }, { bg: '#0f172a' }), B('button', { text: 'Yes, upgrade me', size: 'xl', action: BUY }, { bg: '#0f172a', padY: 40 }), B('footer')]),
  // Booking
  D('booking-host', 'booking', 'Meet your host', () => [B('columns', { valign: 'center', items: [{ image: S('portrait') }, { heading: 'Book a free 20-minute call', text: 'We will look at where you are now and the one next step that matters.' }] }, { padY: 56, width: 'wide' }), B('embed', { html: CAL }), B('footer')]),
  D('booking-dark', 'booking', 'Premium session', () => [B('heading', { sub: 'BY APPLICATION', text: 'Book your strategy session', level: 'h1' }, Object.assign(dark('#111827'), { padY: 64 })), B('embed', { html: CAL }, { bg: '#111827' }), B('faq'), B('footer')]),
  D('booking-event', 'booking', 'Event / signing', () => [B('image', { src: S('author'), maxWidth: 320 }, { padY: 48 }), B('heading', { text: 'Book a signing or a talk', level: 'h1' }), B('form', { buttonText: 'Send request', fields: [{ name: 'name', label: 'Name', type: 'text', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'event', label: 'Event and date', type: 'textarea', required: true }] }), B('footer')]),
  D('booking-steps', 'booking', 'How it works + calendar', () => [B('heading', { text: 'Pick a time in 3 easy steps', level: 'h1' }, { padY: 56 }), B('features', { items: [{ icon: '📅', title: 'Pick a time', text: 'Choose a slot that suits you.' }, { icon: '📝', title: 'Answer 3 questions', text: 'So we can prepare.' }, { icon: '📞', title: 'Talk', text: 'We call you at the time you chose.' }] }), B('embed', { html: CAL }), B('footer')]),
  // Thank you
  D('thankyou-video', 'thankyou', 'Welcome video', () => [B('heading', { text: 'You are in! Watch this first', level: 'h1' }, { padY: 56 }), B('video', { poster: S('gloves'), caption: 'A quick welcome message' }), B('checklist', { title: 'Next:', items: 'Check your inbox\nAdd us to your contacts\nJoin the community' }), B('footer')]),
  D('thankyou-community', 'thankyou', 'Join the community', () => [B('heading', { text: 'Thank you! One last step', level: 'h1' }, { padY: 56 }), B('image', { src: S('community'), maxWidth: 760 }), B('button', { text: 'Join the free group →', size: 'xl', action: BUY }), B('footer')]),
  D('thankyou-book', 'thankyou', 'Enjoy the book', () => [B('columns', { valign: 'center', items: [{ image: S('book') }, { heading: 'Your book is on its way', text: 'Check your inbox for the download link. While you wait, the paperback is also available.', buttonText: 'Get the paperback', action: BUY }] }, { padY: 64, width: 'wide' }), B('footer')]),
  // Custom
  D('custom-about', 'custom', 'About me', () => [B('columns', { valign: 'center', items: [{ image: S('portrait') }, { heading: 'Hi, I am [your name]', text: '[A short, true story about who you are and who you help.]', buttonText: 'Work with me', action: { type: 'next' } }] }, { padY: 72, width: 'wide' }), B('stats'), B('footer')]),
  D('custom-links', 'custom', 'Link in bio', () => [B('image', { src: S('author'), maxWidth: 160 }, { padY: 48 }), B('heading', { text: '[Your name]', level: 'h2' }), B('button', { text: 'Free chapter', fullWidth: true }), B('button', { text: 'Upcoming webinar', fullWidth: true, variant: 'outline' }, { padY: 4 }), B('button', { text: 'Buy the book', fullWidth: true, variant: 'outline', action: BUY }, { padY: 4 }), B('footer')]),
  D('custom-soon', 'custom', 'Coming soon', () => [B('hero', { eyebrow: 'COMING SOON', headline: 'Something new is on the way', layout: 'stacked', buttonText: '' }, Object.assign(dark('#0b0d14'), { padY: 96 })), B('countdown', { mode: 'date', date: soon(14), label: 'Launching in' }), B('form', { buttonText: 'Notify me', fields: [{ name: 'email', label: '', type: 'email', required: true, placeholder: 'you@example.com' }] }), B('footer')])
];
const TYPE_ORDER = PAGE_TYPES.map(t => t.id);
MORE_DESIGNS.forEach(d => PAGE_DESIGNS.push(d));
PAGE_DESIGNS.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));
function getDesign(id) { return PAGE_DESIGNS.find(d => d.id === id) || null; }
function listDesigns() { return PAGE_DESIGNS.map(d => ({ id: d.id, type: d.type, name: d.name, category: d.category, blocks: d.blocks() })); }

function listFormats() {
  return FORMATS.map(f => {
    const steps = f.steps();
    return { id: f.id, name: f.name, category: f.category, icon: f.icon, description: f.description, goal: f.goal, theme: f.theme,
      steps: steps.map(s => ({ name: s.name, type: s.type })), preview: steps[0] };
  });
}
function getFormat(id) { return FORMATS.find(f => f.id === id); }

module.exports = { FORMATS, STEP_TEMPLATES, PAGE_TYPES, PAGE_DESIGNS, getDesign, listDesigns, listFormats, getFormat };
