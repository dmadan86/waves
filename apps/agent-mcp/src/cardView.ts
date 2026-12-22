/**
 * The one HTML page behind all three cards (MCP Apps, `text/html;profile=mcp-app`).
 * No network, no external scripts, no innerHTML: every value from a tool result
 * reaches the page through textContent, so a group named "<img onerror=...>" is
 * only text. It speaks the MCP Apps postMessage JSON-RPC dialect directly.
 */

import { MINOR_UNIT_EXPONENTS } from './currency';

export const CARDS_URI = 'ui://waves/cards.html';
export const CARDS_MIME = 'text/html;profile=mcp-app';

/** Pure helpers first so a test can run them without a DOM. */
export const CARD_SCRIPT = String.raw`
var EXPONENTS = ${JSON.stringify(MINOR_UNIT_EXPONENTS)};
function formatMinor(minor, currency) {
  // The ledger's decimals, never Intl's: browsers show PKR, IDR and others with none.
  var digits = Object.prototype.hasOwnProperty.call(EXPONENTS, currency) ? EXPONENTS[currency] : 2;
  var fmt;
  try {
    fmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
  } catch (e) { return minor + ' ' + currency; }
  var neg = String(minor).charAt(0) === '-';
  var s = String(minor).replace('-', '');
  while (s.length <= digits) s = '0' + s;
  var whole = s.slice(0, s.length - digits), frac = s.slice(s.length - digits);
  var n = Number(whole + (digits ? '.' + frac : ''));
  // Number is exact below 2^53 major units; beyond that show digits unformatted.
  if (!Number.isSafeInteger(Number(whole))) return (neg ? '-' : '') + whole + (digits ? '.' + frac : '') + ' ' + currency;
  return fmt.format(neg ? -n : n);
}
if (typeof document !== 'undefined') (function () {
  var pending = {}, nextId = 1, data = null, root = document.getElementById('root');
  function send(msg) { window.parent.postMessage(msg, '*'); }
  function request(method, params) {
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending[id] = { resolve: resolve, reject: reject };
      send({ jsonrpc: '2.0', id: id, method: method, params: params });
    });
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function button(label, onClick) {
    var b = el('button', 'btn', label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  function status(text, isError) {
    var s = el('p', isError ? 'status err' : 'status', text);
    s.setAttribute('role', isError ? 'alert' : 'status');
    return s;
  }
  function who(p) { return p.isYou ? p.name + ' (you)' : p.name; }

  function balances(d) {
    var box = el('section');
    box.setAttribute('aria-label', 'Balances');
    box.appendChild(el('h1', null, 'Balances'));
    if (d.settled) box.appendChild(el('p', 'muted', 'Everyone is settled up.'));
    d.currencies.forEach(function (c) {
      var ul = el('ul', 'list');
      ul.setAttribute('aria-label', 'Balances in ' + c.currency);
      c.rows.forEach(function (r) {
        var li = el('li', 'row');
        li.appendChild(el('span', 'name', who(r)));
        var amt = el('span', 'amt ' + r.direction, (r.direction === 'owed' ? 'is owed ' : 'owes ') + formatMinor(r.minor, c.currency));
        li.appendChild(amt);
        ul.appendChild(li);
      });
      box.appendChild(ul);
    });
    return box;
  }

  function pay(t, out) {
    var args = { rail: t.to.rail, amount: t.minor, currency: t.currency, payeeName: t.to.name };
    if (t.to.rail === 'upi') args.payeeVpa = t.to.handle; else args.payeeHandle = t.to.handle;
    out.textContent = 'Opening your payment app. Nothing is paid until you confirm there.';
    request('tools/call', { name: 'payment_link', arguments: args }).then(function (res) {
      var info = res && res.content && res.content[0] ? JSON.parse(res.content[0].text) : null;
      if (!info || !info.uri) throw new Error('no link');
      return request('ui/open-link', { url: info.uri }).catch(function () {
        out.textContent = 'Your host could not open the link. Copy it: ' + info.uri;
      });
    }).catch(function () { out.textContent = 'Could not build the payment link. Pay from the Waves app instead.'; });
  }

  function plan(d) {
    var box = el('section');
    box.setAttribute('aria-label', 'Settle-up plan');
    box.appendChild(el('h1', null, 'Settle up'));
    if (d.settled) box.appendChild(el('p', 'muted', 'Nothing to pay. Everyone is settled up.'));
    var out = status('');
    var ul = el('ul', 'list');
    d.transfers.forEach(function (t) {
      var li = el('li', 'row');
      var text = who(t.from) + ' pays ' + who(t.to);
      li.appendChild(el('span', 'name', text));
      li.appendChild(el('span', 'amt', formatMinor(t.minor, t.currency)));
      if (t.from.isYou && t.to.rail && t.to.handle) {
        var b = button('Pay ' + t.to.name, function () { pay(t, out); });
        b.setAttribute('aria-label', 'Open payment app to pay ' + t.to.name + ' ' + formatMinor(t.minor, t.currency));
        li.appendChild(b);
      }
      ul.appendChild(li);
    });
    if (d.transfers.length) box.appendChild(ul);
    if (d.pending) box.appendChild(el('p', 'muted', d.pending + ' payment(s) already recorded and waiting for confirmation are not counted.'));
    box.appendChild(out);
    return box;
  }

  function confirm(d) {
    var box = el('section');
    box.setAttribute('aria-label', 'Expense');
    box.appendChild(el('h1', null, d.status === 'added' ? 'Expense added' : 'Confirm expense'));
    var dl = el('dl', 'facts');
    function fact(k, v) { dl.appendChild(el('dt', null, k)); dl.appendChild(el('dd', null, v)); }
    fact('For', d.description);
    fact('Amount', formatMinor(d.minor, d.currency));
    fact('Group', d.group);
    fact('Paid by', d.payer);
    if (d.split.shares) fact('Split', d.split.shares.map(function (s) { return s.name + ' ' + formatMinor(s.minor, d.currency); }).join(', '));
    else fact('Split', d.split.kind === 'equal' ? 'Equally' + (d.people.length ? ' between ' + d.people.join(', ') : '') : d.split.kind);
    if (d.date) fact('Date', d.date);
    box.appendChild(dl);
    if (d.status === 'pending' && d.args) {
      var out = status('');
      var b = button('Confirm and add', function () {
        b.disabled = true; // one tap, one expense: a second tap would add it twice
        out.textContent = 'Adding...';
        request('tools/call', { name: 'add_expense', arguments: d.args }).then(function (res) {
          if (res && res.isError) { out.className = 'status err'; out.setAttribute('role', 'alert'); out.textContent = (res.content && res.content[0] && res.content[0].text) || 'Could not add the expense.'; b.disabled = false; return; }
          out.textContent = 'Added.';
          b.hidden = true;
        }).catch(function () { out.className = 'status err'; out.setAttribute('role', 'alert'); out.textContent = 'Could not add the expense.'; b.disabled = false; });
      });
      box.appendChild(b);
      box.appendChild(out);
    }
    return box;
  }

  function render() {
    root.textContent = '';
    var views = { balances: balances, plan: plan, confirm: confirm };
    if (data && views[data.card]) root.appendChild(views[data.card](data));
    else root.appendChild(el('p', 'muted', 'Waiting for data...'));
    size();
  }
  function size() { send({ jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight } }); }

  function theme(ctx) {
    if (!ctx) return;
    if (ctx.theme === 'light' || ctx.theme === 'dark') document.documentElement.style.colorScheme = ctx.theme;
    var vars = ctx.styles && ctx.styles.variables;
    if (vars) Object.keys(vars).forEach(function (k) {
      if (/^--[a-z0-9-]+$/.test(k) && typeof vars[k] === 'string') document.documentElement.style.setProperty(k, vars[k]);
    });
  }
  function fromResult(r) {
    if (r && r.structuredContent && r.structuredContent.card) return r.structuredContent;
    return null;
  }

  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent) return;
    var m = ev.data;
    if (!m || m.jsonrpc !== '2.0') return;
    if (m.id !== undefined && !m.method) {
      var p = pending[m.id]; delete pending[m.id];
      if (p) { if (m.error) p.reject(m.error); else p.resolve(m.result); }
      return;
    }
    if (m.method === 'ui/notifications/tool-result') { data = fromResult(m.params); render(); }
    else if (m.method === 'ui/notifications/host-context-changed') theme(m.params);
    else if (m.method === 'ui/resource-teardown' && m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, result: {} });
  });

  request('ui/initialize', { protocolVersion: '2026-01-26', appInfo: { name: 'waves-cards', version: '1.0.0' }, appCapabilities: {} }).then(function (res) {
    theme(res && res.hostContext);
    send({ jsonrpc: '2.0', method: 'ui/notifications/initialized' });
  }).catch(function () {});
  render();
})();
`;

export const CARDS_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Waves</title>
<style>
:root { color-scheme: light dark; --bg: var(--color-background-primary, light-dark(#ffffff, #1b1b1f)); --fg: var(--color-text-primary, light-dark(#1a1a1a, #f2f2f2)); --muted: var(--color-text-secondary, light-dark(#505050, #b4b4b4)); --line: var(--color-border-primary, light-dark(#d0d0d0, #3a3a40)); --accent: var(--color-background-inverse, light-dark(#1a1a1a, #f2f2f2)); --on-accent: var(--color-text-inverse, light-dark(#ffffff, #1a1a1a)); --pos: light-dark(#0b6b2e, #6fdc8c); --neg: light-dark(#a3260f, #ff9d8a); --radius: var(--border-radius-md, 8px); }
* { box-sizing: border-box; }
body { margin: 0; padding: 12px; background: var(--bg); color: var(--fg); font: 14px/1.4 var(--font-sans, system-ui, sans-serif); }
h1 { font-size: 15px; margin: 0 0 8px; }
.muted { color: var(--muted); margin: 4px 0; }
.list { list-style: none; margin: 0 0 8px; padding: 0; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 8px 0; border-top: 1px solid var(--line); }
.name { flex: 1 1 140px; overflow-wrap: anywhere; }
.amt { font-variant-numeric: tabular-nums; font-weight: 600; }
.amt.owed { color: var(--pos); } .amt.owes { color: var(--neg); }
.facts { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; margin: 0 0 12px; }
.facts dt { color: var(--muted); } .facts dd { margin: 0; overflow-wrap: anywhere; }
.btn { font: inherit; font-weight: 600; min-height: 36px; padding: 6px 14px; border: 0; border-radius: var(--radius); background: var(--accent); color: var(--on-accent); cursor: pointer; }
.btn:disabled { opacity: .6; cursor: default; }
.btn:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.status { margin: 8px 0 0; } .status.err { color: var(--neg); }
</style>
</head>
<body>
<main id="root" aria-live="polite"></main>
<script>${CARD_SCRIPT}</script>
</body>
</html>`;
