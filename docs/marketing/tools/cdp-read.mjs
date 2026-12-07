const list = await (await fetch('http://127.0.0.1:9333/json/list')).json();
const t = list.find(x => x.type === 'page' && x.url.includes('/publishing'));
const ws = new WebSocket(t.webSocketDebuggerUrl); let id = 0; const send = (m, p) => new Promise(r => { const i = ++id; ws.addEventListener('message', function h(e) { const d = JSON.parse(e.data); if (d.id === i) { ws.removeEventListener('message', h); r(d.result); } }); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
await new Promise(r => ws.onopen = r);
await send('Page.reload', {}); await new Promise(r => setTimeout(r, 9000));
const res = await send('Runtime.evaluate', { expression: "document.body.innerText.replace(/\\s+/g,' ').slice(0,1800)", returnByValue: true });
console.log(res.result.value); ws.close();
