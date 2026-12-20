// 낙서 대전 서버. 외부 패키지 없이 Node 20 이상에서 돈다.
// 하는 일: 게임 파일 보내기, 방 중계, AI 분석 대신 부르기. 그림과 캐릭터는 저장하지 않는다.
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm'), { randomBytes, randomInt } = require('crypto');
const env = process.env, KEY = env.ANTHROPIC_API_KEY || '', MODEL = env.MODEL || 'claude-sonnet-5-5', API = env.ANTHROPIC_URL || 'https://api.anthropic.com/v1/messages';
const DAILY = Number(env.DAILY_AI_LIMIT ?? 200), PER_IP = Number(env.HOURLY_AI_PER_VISITOR ?? 15), MAX_LIVE = 500;
const PUB = path.join(__dirname, 'public'), read = f => fs.readFileSync(path.join(PUB, f));
const AI = vm.runInNewContext(read('engine.js') + '\n' + read('prompts.js') + '\n;({ analyzePrompt, rivalPrompt, norm })', {});
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const FILES = Object.fromEntries(fs.readdirSync(PUB).filter(f => MIME[path.extname(f)]).map(f => ['/' + f, { type: MIME[path.extname(f)], body: read(f) }])); FILES['/'] = FILES['/index.html'];
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'" };
const fail = (status, code) => Object.assign(Error(code), { status, code });
const json = (res, status, v) => { res.writeHead(status, { ...SAFE, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); };
const body = (req, max) => new Promise((ok, no) => { const b = []; let n = 0, over = false; req.on('data', c => { n += c.length; if (n > max) { over = true; b.length = 0; } else if (!over) b.push(c); }); req.on('end', () => { if (over) return no(fail(413, 'invalid_request')); try { const v = JSON.parse(Buffer.concat(b)); if (!v || typeof v !== 'object') throw 0; ok(v); } catch { no(fail(400, 'invalid_request')); } }); req.on('error', no); });

// ── AI ──
let day = '', used = 0; const hits = new Map();
setInterval(() => hits.clear(), 3600e3).unref();
function spend(req) {
  if (!KEY) throw fail(503, 'sampling_disabled');
  const d = new Date().toISOString().slice(0, 10); if (d !== day) { day = d; used = 0; }
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim(), n = hits.get(ip) || 0;
  if (used >= DAILY) throw fail(429, 'daily_limit'); if (n >= PER_IP) throw fail(429, 'rate_limited'); used++; hits.set(ip, n + 1);
}
async function ask(content, max_tokens, signal) {
  let r; try { r = await fetch(API, { method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(180e3)]), headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: MODEL, max_tokens, messages: [{ role: 'user', content }] }) }); } catch { throw fail(502, 'upstream_error'); }
  if (!r.ok) { console.error('AI 오류', r.status, (await r.text()).slice(0, 300)); throw fail(502, r.status === 429 || r.status === 529 ? 'rate_limited' : r.status === 401 || r.status === 403 ? 'sampling_disabled' : 'upstream_error'); }
  const v = await r.json(); if (v.stop_reason === 'refusal') throw fail(422, 'refused');
  const t = (v.content || []).filter(x => x.type === 'text').map(x => x.text).join('');
  try { const o = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); if (!o.name) throw 0; return o; } catch { throw fail(502, 'invalid_json'); }
}

// ── 방 중계 ── 같은 방에 있는 사람에게만 서로의 상태를 보낸다
const live = new Map(), byToken = new Map(), reserved = new Map();
const write = (c, v) => { if (c.res && !c.res.writableEnded) c.res.write(`data: ${JSON.stringify(v)}\n\n`); };
const tell = rm => { if (!rm) return; const in_ = [...live.values()].filter(c => c.p.rm === rm); for (const c of in_) write(c, { peers: in_.filter(x => x !== c).map(x => [x.id, x.p]) }); };
const drop = c => { live.delete(c.id); byToken.delete(c.token); tell(c.p.rm); };
setInterval(() => { const n = Date.now(); for (const [k, t] of reserved) if (n - t > 60e3) reserved.delete(k); for (const c of live.values()) if (c.res) c.res.write(': \n\n'); }, 20e3).unref();

async function handle(req, res) {
  const url = new URL(req.url, 'http://x'), at = url.pathname;
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (at === '/api/info') return json(res, 200, { ai: !!KEY });
    if (at === '/api/live') {
      let c = byToken.get(url.searchParams.get('key'));
      if (c) { clearTimeout(c.bye); c.res?.end(); } else { if (live.size >= MAX_LIVE) throw fail(503, 'rate_limited'); c = { id: randomBytes(6).toString('hex'), token: randomBytes(18).toString('hex'), p: {} }; live.set(c.id, c); byToken.set(c.token, c); }
      res.writeHead(200, { ...SAFE, 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' }); c.res = res;
      write(c, { hi: c.id, token: c.token }); tell(c.p.rm);
      res.on('close', () => { if (c.res === res) { c.res = null; c.bye = setTimeout(() => drop(c), 4000); } }); return;
    }
    const f = FILES[at]; if (!f) throw fail(404, 'not_found');
    res.writeHead(200, { ...SAFE, 'content-type': f.type, 'cache-control': 'no-cache' }); return res.end(req.method === 'HEAD' ? undefined : f.body);
  }
  if (req.method !== 'POST') throw fail(405, 'invalid_request');
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw fail(415, 'invalid_request');
  if (at === '/api/presence') {
    const v = await body(req, 8192), c = byToken.get(v.token); if (!c) throw fail(410, 'gone'); const p = v.p;
    if (!p || typeof p !== 'object' || Array.isArray(p) || (p.rm != null && !/^\d{4}$/.test(p.rm))) throw fail(400, 'invalid_request');
    const old = c.p.rm; c.p = p; if (old && old !== p.rm) tell(old); if (!p.rm && old) write(c, { peers: [] }); tell(p.rm); return json(res, 200, { ok: 1 });
  }
  if (at === '/api/code') { const busy = new Set([...live.values()].map(c => c.p.rm)); for (let i = 0; i < 200; i++) { const code = String(randomInt(1000, 10000)); if (!busy.has(code) && !reserved.has(code)) { reserved.set(code, Date.now()); return json(res, 200, { code }); } } throw fail(503, 'rate_limited'); }
  if (at === '/api/analyze' || at === '/api/rival') {
    const ctl = new AbortController(); res.on('close', () => ctl.abort());
    if (at === '/api/analyze') {
      const v = await body(req, 1.5e6); if (typeof v.image !== 'string' || !/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(v.image)) throw fail(400, 'invalid_request'); spend(req);
      return json(res, 200, await ask([{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: v.image } }, { type: 'text', text: AI.analyzePrompt() }], 8000, ctl.signal));
    }
    const m = AI.norm(await body(req, 4096)); spend(req); return json(res, 200, await ask([{ type: 'text', text: AI.rivalPrompt(m) }], 16000, ctl.signal));
  }
  throw fail(404, 'not_found');
}
const server = http.createServer((req, res) => handle(req, res).catch(e => { if (!e.status) console.error(e); if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.code : 'upstream_error' }); else res.end(); }));
server.listen(Number(env.PORT) || 3000, '0.0.0.0', () => console.log(`낙서 대전: http://localhost:${server.address().port}  AI 분석 ${KEY ? '켜짐' : '꺼짐 (ANTHROPIC_API_KEY 없음)'}`));
