// Install Waves MCP (wide, ~64s): a step-by-step tutorial for the /mcp page.
// Copy the address, add a custom connector in Claude, approve on the real Waves
// consent screen (apps/web/src/app/oauth/consent, en strings in apps/web/src/i18n.ts),
// ask, the Claude Code one-liner, then Connected apps (view only / disconnect).
// Third-party apps are plain generic windows with their name as text: no logos, no chrome.
// Every scene starts on the 100 BPM beat grid (0.6 s), and so does every press:
// install-score.mjs puts its hits at the same times (HITS below).
const DUR = 64.2;
const LOOP = false; // a tutorial ends on its end card, no whip back to the start
const INK = '#14142B',
  MUTED = '#6B7280',
  LINE = '#E5EAF2',
  WASH = '#EAF2FB',
  POS = '#2BD38A';
const URL_ = 'https://app.wavs.co.in/api/mcp';
const MONO = 'ui-monospace,SFMono-Regular,Menlo,monospace';
const SEND = 'M4 12l16-8-6 16-2-6z',
  COPY = 'M9 9h10v10H9zM5 15V5h10',
  BOLT = 'M13 3L4 14h7l-1 7 9-11h-7z',
  SHIELD = 'M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6z';

// Presses (time, x, y) on the stage: drawn as rings and heard as clicks.
const HITS = [];
const hit = (at, x, y) => (HITS.push(at), [at, x, y]);

/** Text typed in at `cps`, with a caret while typing. */
function typed(t, at, s, cps = 30, caret = ACC) {
  const n = Math.floor(clamp((t - at) * cps, 0, s.length));
  const c =
    t >= at && n < s.length
      ? `<i style="display:inline-block;width:3px;height:1em;background:${caret};vertical-align:-0.12em;margin-left:2px"></i>`
      : '';
  return s.slice(0, n) + c;
}

/** A plain window that springs in from the right. `dark` for a terminal. */
function win(t, at, title, inner, { x = 860, y = 140, w = 940, h = 800, dark = false } = {}) {
  const k = back(seg(t, at, 0.5));
  const kk = Math.min(k, 1);
  return `<div class="abs" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;transform:translateX(${(1 - kk) * 700}px) rotate(${(1 - kk) * 3}deg);opacity:${k > 0 ? 1 : 0};border-radius:26px;overflow:hidden;background:${dark ? '#0B1220' : '#fff'};color:${dark ? '#E6EDF7' : INK};box-shadow:0 40px 90px rgba(0,0,0,.55)">
    <div style="height:62px;display:flex;align-items:center;gap:10px;padding:0 24px;background:${dark ? '#152036' : '#F1F4F9'};border-bottom:1px solid ${dark ? '#22304A' : LINE}">
      ${[0, 1, 2].map(() => `<i style="width:14px;height:14px;border-radius:7px;background:${dark ? '#33415C' : '#CBD3DF'}"></i>`).join('')}
      <span style="margin-left:18px;font-size:22px;font-weight:700;color:${dark ? '#8FA3C0' : MUTED}">${title}</span></div>
    <div style="position:relative;height:${h - 62}px">${inner}</div></div>`;
}

/** The mouse pointer, gliding between keyframes [time, x, y]. */
function pointer(t, keys) {
  if (t < keys[0][0] - 0.3) return '';
  let x = keys[0][1],
    y = keys[0][2];
  for (let i = 1; i < keys.length; i++) {
    const [t0, x0, y0] = keys[i - 1],
      [t1, x1, y1] = keys[i];
    if (t >= t0) {
      const k = eio(seg(t, t0 + 0.05, Math.max(0.1, t1 - t0 - 0.35)));
      x = x0 + (x1 - x0) * k;
      y = y0 + (y1 - y0) * k;
    }
  }
  const down = keys.some(([at]) => t >= at && t < at + 0.15);
  return `<svg class="abs" style="left:${x - 6}px;top:${y - 4}px;transform:scale(${down ? 0.86 : 1});transform-origin:6px 4px" width="44" height="54" viewBox="0 0 22 27"><path d="M2 2v20l5.5-5 3.5 8 3.5-1.6-3.4-7.8H19z" fill="#fff" stroke="#06142B" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}

/** A caption kept clear of the window on the right (the shared `sub` runs 900px wide). */
const cap = (t, at, s, x, y) => {
  const k = eo(seg(t, at, 0.4));
  return `<div class="abs" style="left:${x}px;top:${y + (1 - k) * 20}px;opacity:${k};font-size:38px;font-weight:600;color:#C9DBF2;width:680px;line-height:1.35">${s}</div>`;
};

/** Step label, headline and caption on the left of the stage. */
function step(t, at, n, lines, hi, caption, caption2, at2) {
  const k = back(seg(t, at, 0.4));
  return (
    (n
      ? `<div class="abs" style="left:120px;top:170px;display:flex;align-items:center;gap:16px;font-size:30px;font-weight:800;color:#A8C4E6;transform:translateY(${(1 - Math.min(k, 1)) * 30}px);opacity:${k > 0 ? 1 : 0}"><span style="width:58px;height:58px;border-radius:29px;background:${ACC};color:#fff;display:flex;align-items:center;justify-content:center;font-size:30px">${n}</span>Step ${n} of 4</div>`
      : '') +
    head(t, at + 0.1, lines, 120, 260, 112, hi) +
    cap(t, at + 0.5, caption, 120, 300 + lines.length * 108) +
    (caption2 ? cap(t, at2, caption2, 120, 300 + lines.length * 108 + 250) : '')
  );
}

const button = (label, { bg = ACC, fg = '#fff', w = 'auto', h = 64, fs = 26 } = {}) =>
  `<span style="display:inline-flex;align-items:center;justify-content:center;gap:10px;height:${h}px;min-width:${w}px;padding:0 28px;border-radius:${h / 2}px;background:${bg};color:${fg};font-size:${fs}px;font-weight:800">${label}</span>`;

const bubble = (html) =>
  `<div style="display:flex;justify-content:flex-end"><div style="max-width:680px;padding:20px 26px;border-radius:30px 30px 8px 30px;background:${ACC};color:#fff;font-size:32px;font-weight:700;line-height:1.3">${html}</div></div>`;
const toolChip = (t, at, name) => {
  const q = back(seg(t, at, 0.3));
  return `<span style="display:inline-flex;align-items:center;gap:10px;height:50px;padding:0 20px;border-radius:25px;background:${WASH};color:${ACC};font-family:${MONO};font-size:24px;font-weight:700;transform:scale(${Math.min(q, 1.06)});opacity:${q > 0 ? 1 : 0}">${ic(BOLT, ACC, 22)}${name}</span>`;
};
/** A generic assistant chat: ask types in, tools light, reply lands. */
function chatBody(t, at, ask, tools, reply) {
  const done = at + ask.length / 30;
  const r = eo(seg(t, done + 0.4 + tools.length * 0.3, 0.4));
  return `<div style="padding:36px 40px">
    ${bubble(typed(t, at, ask, 30, '#fff') || '&nbsp;')}
    <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:26px;min-height:50px">${tools.map((n, i) => toolChip(t, done + 0.3 + i * 0.3, n)).join('')}</div>
    <div style="margin-top:22px;font-size:32px;font-weight:700;line-height:1.4;opacity:${r};transform:translateY(${(1 - r) * 20}px)">${reply}</div></div>
    <div class="abs" style="left:40px;right:40px;bottom:34px;height:76px;border-radius:38px;border:2px solid ${LINE};display:flex;align-items:center;justify-content:space-between;padding:0 14px 0 30px;font-size:26px;color:#9AA3B2">Reply…<span style="width:52px;height:52px;border-radius:26px;background:${ACC};display:flex;align-items:center;justify-content:center">${ic(SEND, '#fff', 24)}</span></div>`;
}

// ---------- A: hook (0 – 4.8)
function sceneA(t) {
  return (
    slab(t, 0, 660) +
    head(t, 0.05, ['Waves, inside', 'your AI', 'assistant.'], 120, 230, 116, ['assistant.']) +
    cap(t, 1.6, 'Set it up in about a minute. Here is how.', 120, 650) +
    win(
      t,
      0.3,
      'Your AI assistant',
      chatBody(
        t,
        0.9,
        'Who owes me in Lisbon Trip?',
        ['get_balances'],
        `Sam owes you <b style="color:${ACC}">$60</b> and Maya <b style="color:${ACC}">$40</b>.`,
      ),
      { x: 920, w: 880 },
    )
  );
}

// ---------- B: copy the address (4.8 – 10.8)
const B_COPY = hit(7.8, 1650, 604);
function sceneB(t) {
  const copied = t >= B_COPY[0];
  const flash = copied ? 1 - seg(t, B_COPY[0], 0.6) : 0;
  const inner = `<div style="padding:44px 48px">
    <div style="font-size:22px;font-weight:800;letter-spacing:.08em;color:${ACC}">AI ASSISTANT · MCP</div>
    <div class="h" style="margin-top:14px;font-size:64px;line-height:1">Connect your AI assistant <span style="color:${ACC}">to Waves</span></div>
    <div style="margin-top:22px;font-size:24px;color:${MUTED};line-height:1.45">Use the Waves MCP server to let your AI assistant read your groups and add expenses for you, as you.</div>
    <div style="margin-top:34px;border-radius:22px;border:2px solid ${copied ? ACC : LINE};background:rgba(10,102,194,${0.12 * flash});padding:20px 24px">
      <div style="font-size:20px;font-weight:700;color:${MUTED}">Server address</div>
      <div style="margin-top:10px;font-family:${MONO};font-size:30px;font-weight:700">${URL_}</div></div></div>
    <div class="abs" style="left:715px;top:372px">${button(copied ? ic(CHECK, ACC, 24, 3) + 'Copied' : ic(COPY, '#fff', 24) + 'Copy', copied ? { bg: WASH, fg: ACC, h: 60, fs: 24 } : { h: 60, fs: 24 })}</div>`;
  return (
    slab(t, 4.8, 120, 8) +
    step(
      t,
      4.85,
      1,
      ['Copy the', 'address.'],
      ['address.'],
      'Open wavs.co.in/mcp and copy the server address.',
    ) +
    win(t, 5.0, 'wavs.co.in/en/mcp', inner) +
    press(t, B_COPY[0], B_COPY[1], B_COPY[2]) +
    pointer(t, [[6.0, 1500, 900], B_COPY, [9.6, 1660, 620]])
  );
}

// ---------- C: add a custom connector in Claude (10.8 – 22.8)
const C_NAV = hit(12.6, 1000, 390),
  C_ADD = hit(14.4, 1335, 406),
  C_PASTE = hit(16.8, 1346, 574),
  C_SAVE = hit(18.6, 1624, 663),
  C_CONNECT = hit(21.0, 1625, 430);
function sceneC(t) {
  const onConn = t >= C_NAV[0];
  const dlg = t >= C_ADD[0] + 0.1 && t < C_SAVE[0] + 0.15;
  const dk = back(seg(t, C_ADD[0] + 0.1, 0.35));
  const added = t >= C_SAVE[0] + 0.15;
  const ak = back(seg(t, C_SAVE[0] + 0.3, 0.4));
  const connected = t >= C_CONNECT[0] + 0.1;
  const field = (label, value, focus) =>
    `<div style="margin-top:18px;font-size:20px;font-weight:700;color:${MUTED}">${label}</div><div style="margin-top:8px;height:64px;border-radius:14px;border:2px solid ${focus ? ACC : LINE};display:flex;align-items:center;padding:0 18px;font-size:24px;font-weight:600;${value.startsWith('http') ? `font-family:${MONO};font-size:21px` : ''}">${value}</div>`;
  const nav = ['General', 'Account', 'Connectors', 'Privacy']
    .map(
      (n) =>
        `<div style="height:58px;display:flex;align-items:center;padding:0 20px;border-radius:14px;font-size:24px;font-weight:700;${n === 'Connectors' && onConn ? `background:${WASH};color:${ACC}` : `color:${MUTED}`}">${n}</div>`,
    )
    .join('');
  const main = onConn
    ? `<div style="font-size:36px;font-weight:800">Connectors</div>
       <div style="margin-top:10px;font-size:21px;color:${MUTED};max-width:360px;line-height:1.4">Let your assistant use other apps and services.</div>
       ${
         added
           ? `<div style="margin-top:34px;display:flex;align-items:center;gap:16px;padding:18px 20px;border-radius:18px;border:2px solid ${connected ? POS : LINE};transform:scale(${Math.min(ak, 1.03)});transform-origin:0 50%"><span style="width:48px;height:48px;border-radius:12px;background:${ACC};color:#fff;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:800">W</span><span style="flex:1"><div style="font-size:26px;font-weight:800">Waves</div><div style="font-size:18px;color:${MUTED}">Custom</div></span></div>`
           : ''
       }`
    : '';
  const inner = `<div class="abs" style="left:0;top:0;bottom:0;width:270px;padding:28px 18px;border-right:1px solid ${LINE};display:grid;align-content:start;gap:6px">${nav}</div>
    <div class="abs" style="left:310px;top:34px;right:40px">${main}</div>
    ${onConn && !added ? `<div class="abs" style="left:310px;top:174px">${button('Add custom connector', { h: 60, fs: 22 })}</div>` : ''}
    ${added ? `<div class="abs" style="left:690px;top:202px;opacity:${ak > 0 ? 1 : 0}">${connected ? button(ic(CHECK, '#0E7A4B', 22, 3) + 'Connected', { bg: '#DDF7EA', fg: '#0E7A4B', h: 56, fs: 22 }) : button('Connect', { h: 56, fs: 22 })}</div>` : ''}
    ${
      dlg
        ? `<div class="abs" style="inset:0;background:rgba(6,20,43,${0.35 * Math.min(dk, 1)})"></div>
      <div class="abs" style="left:150px;top:90px;width:700px;padding:34px 36px;border-radius:24px;background:#fff;box-shadow:0 30px 70px rgba(0,0,0,.35);transform:scale(${0.9 + 0.1 * Math.min(dk, 1)});opacity:${Math.min(dk, 1)}">
        <div style="font-size:32px;font-weight:800">Add custom connector</div>
        ${field('Name', typed(t, C_ADD[0] + 0.6, 'Waves', 8), t < C_PASTE[0])}
        ${field('Remote MCP server URL', t >= C_PASTE[0] ? `<span style="background:rgba(10,102,194,${0.25 * (1 - seg(t, C_PASTE[0], 0.8))})">${URL_}</span>` : '', t >= C_PASTE[0])}
        <div style="margin-top:28px;display:flex;justify-content:flex-end;gap:14px">${button('Cancel', { bg: '#F1F4F9', fg: INK, h: 58, fs: 22 })}${button('Add', { h: 58, fs: 22 })}</div></div>`
        : ''
    }`;
  return (
    slab(t, 10.8, 700, -10) +
    step(
      t,
      10.85,
      2,
      ['Add a custom', 'connector.'],
      ['connector.'],
      'In Claude, desktop or claude.ai: Settings, Connectors, Add custom connector. Paste the address and press Add.',
      'Then press Connect.',
      C_SAVE[0] + 0.3,
    ) +
    win(t, 11.0, 'Claude · Settings', inner) +
    [C_NAV, C_ADD, C_PASTE, C_SAVE, C_CONNECT].map(([a, x, y]) => press(t, a, x, y)).join('') +
    (t >= C_PASTE[0] - 0.05 && t < C_PASTE[0] + 0.9
      ? `<div class="abs" style="left:${C_PASTE[1] - 60}px;top:${C_PASTE[2] - 120}px;padding:10px 18px;border-radius:14px;background:${INK};color:#fff;font-size:22px;font-weight:800;opacity:${1 - seg(t, C_PASTE[0] + 0.6, 0.3)}">Paste</div>`
      : '') +
    pointer(t, [[11.6, 1300, 900], C_NAV, C_ADD, C_PASTE, C_SAVE, C_CONNECT])
  );
}

// ---------- D: approve on the Waves consent screen (22.8 – 34.8)
// Company access sits above Approve on the real page, and Approve stays disabled
// until it is chosen, so the film says so (27.6), picks it (28.2, 29.4), then approves (30.6).
const D_PICK = hit(28.2, 1240, 713),
  D_CHOOSE = hit(29.4, 1180, 886),
  D_APPROVE = hit(30.6, 983, 868);
function sceneD(t) {
  const lit = (from, to) => (t >= from && t < to ? `background:${WASH};` : '');
  const row = (s) =>
    `<div style="display:flex;align-items:center;gap:16px;padding:8px 0;font-size:24px;font-weight:700"><span style="width:44px;height:44px;border-radius:12px;background:${WASH};display:flex;align-items:center;justify-content:center;flex:none">${ic(CHECK, ACC, 24, 2.6)}</span>${s}</div>`;
  const busy = t >= D_APPROVE[0] && t < D_APPROVE[0] + 0.9;
  const open = t >= D_PICK[0] + 0.1 && t < D_CHOOSE[0] + 0.1;
  const picked = t >= D_CHOOSE[0] + 0.1;
  const ok_ = picked ? 1 : 0.45; // Approve is disabled until a company access option is chosen
  const dk = eo(seg(t, D_PICK[0] + 0.1, 0.25));
  const opt = (s, on, grey) =>
    `<div style="height:56px;display:flex;align-items:center;padding:0 20px;font-size:23px;font-weight:700;${on ? `background:${ACC};color:#fff` : grey ? `color:#9AA3B2` : ''}">${s}</div>`;
  const chev = `<svg width="22" height="22" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" fill="none" stroke="${MUTED}" stroke-width="2.6" stroke-linecap="round"/></svg>`;
  const inner = `<div style="padding:28px 44px;font-size:22px;line-height:1.35">
    <div style="font-size:40px;font-weight:800">Approve access</div>
    <div style="margin-top:10px;font-size:30px;font-weight:800">Claude would like to act for you</div>
    <div style="margin-top:6px;color:${MUTED};padding:2px 10px;margin-left:-10px;border-radius:10px;${lit(24.6, 25.8)}">Waves has not verified this application. · Signed in as you@example.com</div>
    <div style="margin-top:12px;font-size:26px;font-weight:800">If you approve, it will be able to:</div>
    <div style="padding:0 10px;margin-left:-10px;border-radius:12px;${lit(25.8, 27.0)}">${row('Read your groups, expenses, balances and the people you split with')}${row('Add expenses, create groups and record settlements')}</div>
    <div style="margin-top:6px;color:${MUTED};padding:4px 10px;margin-left:-10px;border-radius:10px;${lit(27.0, 28.2)}">It acts as you. It can reach exactly what you can reach, and nothing else.<br>It cannot move money. Settlements are recorded; paying stays something you do yourself.</div>
    <div style="margin-top:14px;padding:6px 10px 8px;margin-left:-10px;border-radius:12px;${lit(28.2, 30.0)}">
      <div style="font-size:24px;font-weight:800">Company access</div>
      <div style="margin-top:6px;width:520px;height:58px;border-radius:14px;border:2px solid ${open || (picked && t < D_APPROVE[0]) ? ACC : LINE};background:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 18px;font-size:24px;font-weight:700;${picked ? '' : `color:${MUTED}`}">${picked ? 'Sunrise Interiors' : '—'}${chev}</div>
      <div style="margin-top:6px;color:${MUTED};font-size:20px">This assistant will work in one company only. The company owner can switch it off at any time.</div></div></div>
    <div class="abs" style="left:44px;top:676px;display:flex;gap:14px"><span style="opacity:${ok_}">${button(busy ? 'Approving…' : 'Approve', { h: 60, fs: 24 })}</span>${button('Deny', { bg: '#F1F4F9', fg: INK, h: 60, fs: 24 })}</div>
    ${
      open
        ? `<div class="abs" style="left:44px;top:${584 + (1 - dk) * -12}px;width:520px;border-radius:14px;overflow:hidden;background:#fff;border:2px solid ${LINE};box-shadow:0 20px 50px rgba(6,20,43,.28);opacity:${dk}">${opt('—', false, true)}${opt('No company (personal groups only)', false)}${opt('Sunrise Interiors', t >= D_CHOOSE[0] - 0.5)}</div>`
        : ''
    }`;
  const ok = back(seg(t, D_APPROVE[0] + 0.9, 0.45));
  return (
    slab(t, 22.8, 160, 10) +
    flood(t, D_APPROVE[0] + 0.8, 1330, 540) +
    step(
      t,
      22.85,
      3,
      ['Approve', 'in Waves.'],
      ['Waves.'],
      'A Waves page opens in your browser. Sign in and read what it may do.',
      'Using Waves for a company? Pick it under Company access first, then press Approve.',
      D_PICK[0] - 0.6, // the instruction lands before the picker is touched
    ) +
    win(t, 23.0, 'app.wavs.co.in/oauth/consent', inner, { y: 100, h: 860 }) +
    (ok > 0
      ? `<div class="abs" style="left:1130px;top:340px;width:400px;height:400px;border-radius:200px;background:${POS};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#06142B;transform:scale(${ok});box-shadow:0 30px 80px rgba(0,0,0,.45)">${ic(CHECK, '#06142B', 120, 3)}<div style="font-size:40px;font-weight:800">Connected</div></div>`
      : '') +
    [D_PICK, D_CHOOSE, D_APPROVE].map(([a, x, y]) => press(t, a, x, y)).join('') +
    pointer(t, [[24.0, 1500, 950], [27.4, 1400, 860], D_PICK, D_CHOOSE, D_APPROVE])
  );
}

// ---------- E: ask (34.8 – 42.0)
function sceneE(t) {
  return (
    slab(t, 34.8, 640) +
    step(
      t,
      34.85,
      4,
      ['Just ask.'],
      ['ask.'],
      'Your assistant uses Waves as you, with the same access you have in the app.',
    ) +
    win(
      t,
      35.0,
      'Claude',
      chatBody(
        t,
        35.7,
        'Add $80 cab to Lisbon Trip, split 4 ways',
        ['list_members', 'add_expense'],
        `Added <b>Cab · $80</b> to Lisbon Trip, paid by you.<br><span style="color:${ACC}">$20 each</span> for 4 people.`,
      ),
    )
  );
}

// ---------- F: Claude Code one-liner (42.0 – 52.8)
function sceneF(t) {
  const cmd = `claude mcp add --transport http waves ${URL_}`;
  const at2 = 46.8;
  const inner = `<div style="padding:34px 40px;font-family:${MONO};font-size:30px;line-height:1.7">
    <div><span style="color:${POS}">$</span> ${typed(t, 43.2, cmd, 34, POS)}</div>
    ${t >= at2 ? `<div style="margin-top:26px;color:#8FA3C0">Then, inside Claude Code:</div><div><span style="color:${POS}">&gt;</span> ${typed(t, at2 + 0.6, '/mcp', 8, POS)}</div>` : ''}
    ${t >= 49.2 ? `<div style="margin-top:6px;color:#E6EDF7;opacity:${eo(seg(t, 49.2, 0.4))}">Choose <b style="color:#fff">waves</b>, then approve in the browser.</div>` : ''}</div>`;
  return (
    slab(t, 42.0, 140, 8) +
    head(t, 42.1, ['Claude Code?', 'One line.'], 120, 150, 112, ['One']) +
    win(t, 42.3, 'Terminal', inner, { x: 120, y: 450, w: 1680, h: 470, dark: true })
  );
}

// ---------- G: Connected apps (52.8 – 59.4)
const G_VIEW = hit(55.8, 1017, 545);
function sceneG(t) {
  const v = t >= G_VIEW[0];
  const inner = `<div style="padding:36px 44px">
    <div style="font-size:40px;font-weight:800">Connected apps</div>
    <div style="margin-top:10px;font-size:22px;color:${MUTED};line-height:1.45">AI assistants you have allowed to use your Waves. Disconnect one and it loses access straight away.</div>
    <div style="margin-top:30px;display:flex;align-items:center;gap:18px;padding:20px 22px;border-radius:20px;border:2px solid ${LINE}">
      <span style="width:56px;height:56px;border-radius:28px;background:${WASH};display:flex;align-items:center;justify-content:center">${ic(SHIELD, ACC, 28)}</span>
      <span style="flex:1"><div style="font-size:28px;font-weight:800">Claude ${v ? `<span style="margin-left:8px;padding:4px 12px;border-radius:10px;background:${WASH};color:${ACC};font-size:18px;vertical-align:middle;display:inline-block;transform:scale(${Math.min(back(seg(t, G_VIEW[0], 0.35)), 1.1)})">View only</span>` : ''}</div><div style="font-size:20px;color:${MUTED}">Connected today</div></span></div>
    <div style="margin-top:18px;display:flex;gap:14px">${button(v ? 'Allow changes' : 'Make view only', { bg: '#F1F4F9', fg: INK, h: 58, fs: 22 })}${button('Disconnect', { bg: '#FDECEC', fg: '#C0262D', h: 58, fs: 22 })}</div></div>`;
  return (
    slab(t, 52.8, 700, -8) +
    head(t, 52.9, ['You stay', 'in control.'], 120, 220, 112, ['control.']) +
    cap(
      t,
      53.4,
      'Settings, Connected apps: make it view only, or disconnect it any time.',
      120,
      470,
    ) +
    cap(t, 56.4, 'And it can never move money.', 120, 620) +
    win(t, 53.0, 'Waves · Settings', inner) +
    press(t, G_VIEW[0], G_VIEW[1], G_VIEW[2]) +
    pointer(t, [[54.0, 1500, 900], G_VIEW, [58.8, 1500, 700]])
  );
}

// ---------- H: end card (59.4 – 64.2)
function sceneH(t) {
  const k = back(seg(t, 59.45, 0.45));
  const chips = ['Claude', 'ChatGPT', 'Cursor', 'VS Code', 'Any MCP client']
    .map((c, i) => {
      const q = back(seg(t, 60.0 + i * 0.08, 0.35));
      return `<span style="display:inline-flex;align-items:center;gap:12px;height:66px;padding:0 28px;border-radius:33px;background:#0F2A4F;font-size:28px;font-weight:700;transform:translateY(${(1 - Math.min(q, 1)) * 60}px);opacity:${q > 0 ? 1 : 0}"><i style="width:12px;height:12px;border-radius:6px;background:${ACC}"></i>${c}</span>`;
    })
    .join('');
  return (
    flood(t, 59.4, 960, 540) +
    `<div class="abs" style="left:0;right:0;top:250px;display:flex;flex-direction:column;align-items:center;gap:34px">
    <div style="display:flex;align-items:center;gap:34px;transform:scale(${k})"><span style="width:150px;height:150px;border-radius:42px;background:${ACC};display:flex;align-items:center;justify-content:center;font-size:75px;font-weight:800">W</span><span class="h" style="font-size:190px">Waves</span></div>
    <div style="font-size:44px;font-weight:800;opacity:${eo(seg(t, 59.8, 0.3))}">Full setup for every client: <span style="color:#7FB6EE">wavs.co.in/mcp</span></div>
    <div style="display:flex;gap:16px">${chips}</div></div>`
  );
}

const SCENES = [
  [0, sceneA],
  [4.8, sceneB],
  [10.8, sceneC],
  [22.8, sceneD],
  [34.8, sceneE],
  [42.0, sceneF],
  [52.8, sceneG],
  [59.4, sceneH],
];
window.HITS = HITS;
window.DUR = DUR;
window.CUTS = SCENES.slice(1).map((s) => s[0]);
