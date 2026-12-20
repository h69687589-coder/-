{
const $ = id => document.getElementById(id), all = (q, r = document) => [...r.querySelectorAll(q)];
const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('doodle.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('doodle.' + k, JSON.stringify(v)); return true; } catch { return false; } } };

// ── 소리 ──
let sound = store.get('sound', true), ac;
const beep = (f, f2, d = .15, type = 'square', v = .06) => {
  if (!sound) return;
  try { ac ||= new AudioContext(); if (ac.state === 'suspended') ac.resume().catch(() => {}); const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0005, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d); } catch {}
};
const sndUI = () => { $('snd').textContent = sound ? '소리 켜짐' : '소리 꺼짐'; $('snd').setAttribute('aria-pressed', sound); };
$('snd').onclick = () => { sound = !sound; store.set('sound', sound); sndUI(); beep(500, 800); }; sndUI();

// ── 그림판 ──
const pad = $('pad'), px = pad.getContext('2d', { willReadFrequently: true }), N = 480;
const COLS = ['#1c1a2b', '#ffffff', '#ff4a2e', '#ff8a1f', '#ffd83d', '#4fbf5f', '#2b9fff', '#2b55f5', '#a55bff', '#ff7ab8', '#8a5a2b', '#9a98aa'];
const NAMES = ['검정', '하양', '빨강', '주황', '노랑', '초록', '하늘', '파랑', '보라', '분홍', '갈색', '회색'];
const SIZES = [['얇게', 5], ['중', 11], ['굵게', 24]];
let col = COLS[0], tool = 'pen', sz = 1, undo = [], redo = [], stroke = null;
$('colors').append(...COLS.map((c, i) => { const b = el('button', null, 'sw'); b.style.background = c; b.ariaLabel = NAMES[i]; b.setAttribute('aria-pressed', !i); b.onclick = () => { col = c; if (tool === 'erase') setTool('pen'); all('.sw').forEach(x => x.setAttribute('aria-pressed', x === b)); }; return b; }));
const setTool = t => { tool = t; all('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t)); };
all('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
$('size').onclick = () => { sz = (sz + 1) % 3; $('size').textContent = '굵기 ' + SIZES[sz][0]; };
const grab = () => px.getImageData(0, 0, N, N);
const blank = () => !grab().data.some((v, i) => i % 4 === 3 && v > 40);
const keep = () => { undo.push(grab()); if (undo.length > 25) undo.shift(); redo = []; };
const changed = () => { const b = blank(); $('hint').hidden = !b; $('undo').disabled = !undo.length; $('redo').disabled = !redo.length; store.set('draft', b ? null : pad.toDataURL()); };
const swap = (a, b) => { if (!a.length) return; b.push(grab()); px.putImageData(a.pop(), 0, 0); changed(); };
$('undo').onclick = () => swap(undo, redo); $('redo').onclick = () => swap(redo, undo);
$('wipe').onclick = () => { if (blank()) return; keep(); px.clearRect(0, 0, N, N); changed(); };
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && $('fight').hidden && e.target.tagName !== 'INPUT') { e.preventDefault(); e.shiftKey ? swap(redo, undo) : swap(undo, redo); } });
const at = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * N / r.width, (e.clientY - r.top) * N / r.height]; };
function bucket(x, y) {
  x |= 0; y |= 0; if (x < 0 || y < 0 || x >= N || y >= N) return;
  const im = grab(), d = im.data, o = (y * N + x) * 4, t = [d[o], d[o + 1], d[o + 2], d[o + 3]], seen = new Uint8Array(N * N), st = [y * N + x];
  const n = parseInt(col.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255];
  const same = i => { i *= 4; return t[3] < 40 ? d[i + 3] < 130 : Math.abs(d[i] - t[0]) + Math.abs(d[i + 1] - t[1]) + Math.abs(d[i + 2] - t[2]) + Math.abs(d[i + 3] - t[3]) < 110; };
  while (st.length) { const i = st.pop(); if (seen[i] || !same(i)) continue; seen[i] = 1; const X = i % N; if (X) st.push(i - 1); if (X < N - 1) st.push(i + 1); if (i >= N) st.push(i - N); if (i < N * N - N) st.push(i + N); }
  // 선의 부드러운 가장자리 밑까지 한 칸 더 칠해 흰 틈을 없앤다
  for (let i = 0; i < N * N; i++) {
    const X = i % N, edge = !seen[i] && d[i * 4 + 3] < 250 && ((X && seen[i - 1]) || (X < N - 1 && seen[i + 1]) || seen[i - N] || seen[i + N]);
    if (seen[i]) { d.set([...c, 255], i * 4); } else if (edge) { const a = d[i * 4 + 3] / 255; for (let k = 0; k < 3; k++) d[i * 4 + k] = d[i * 4 + k] * a + c[k] * (1 - a); d[i * 4 + 3] = 255; }
  }
  px.putImageData(im, 0, 0);
}
pad.onpointerdown = e => {
  if (stroke || e.button) return; e.preventDefault(); keep(); const p = at(e);
  if (tool === 'fill') { bucket(...p); changed(); return; }
  try { pad.setPointerCapture(e.pointerId); } catch {}
  stroke = { id: e.pointerId, p, m: p }; $('hint').hidden = true; seg(p, p, p);
};
const seg = (a, c, b) => { px.save(); px.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over'; px.strokeStyle = col; px.lineWidth = SIZES[sz][1] * (tool === 'erase' ? 2 : 1); px.lineCap = px.lineJoin = 'round'; px.beginPath(); px.moveTo(...a); px.quadraticCurveTo(...c, b[0] + .01, b[1]); px.stroke(); px.restore(); };
pad.onpointermove = e => { if (!stroke || e.pointerId !== stroke.id) return; for (const v of (e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e])) { const q = at(v), m = [(q[0] + stroke.p[0]) / 2, (q[1] + stroke.p[1]) / 2]; seg(stroke.m, stroke.p, m); stroke.p = q; stroke.m = m; } };
pad.onpointerup = pad.onpointercancel = e => { if (stroke && e.pointerId === stroke.id) { seg(stroke.m, stroke.p, stroke.p); stroke = null; changed(); } };

// ── 그림 → 종이 인형 ──
const mk = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
// 바깥과 이어지지 않은 빈 곳은 흰 종이로 채우고, 여백을 잘라 작은 그림으로 만든다
function cutout(src) {
  const w = src.width, h = src.height, c = mk(w, h), x = c.getContext('2d'); x.drawImage(src, 0, 0);
  const im = x.getImageData(0, 0, w, h), d = im.data, out = new Uint8Array(w * h), st = [];
  for (let i = 0; i < w; i++) st.push(i, (h - 1) * w + i); for (let i = 0; i < h; i++) st.push(i * w, i * w + w - 1);
  while (st.length) { const i = st.pop(); if (out[i] || d[i * 4 + 3] > 60) continue; out[i] = 1; const X = i % w; if (X) st.push(i - 1); if (X < w - 1) st.push(i + 1); if (i >= w) st.push(i - w); if (i < w * h - w) st.push(i + w); }
  let a = w, b = h, r = -1, q = -1;
  for (let i = 0; i < w * h; i++) if (!out[i]) { const X = i % w, Y = i / w | 0, A = d[i * 4 + 3] / 255; for (let k = 0; k < 3; k++) d[i * 4 + k] = d[i * 4 + k] * A + 255 * (1 - A); d[i * 4 + 3] = 255; a = Math.min(a, X); r = Math.max(r, X); b = Math.min(b, Y); q = Math.max(q, Y); }
  if (r < 0) return null;
  x.putImageData(im, 0, 0); const W = r - a + 1, H = q - b + 1, k = Math.min(1, 220 / Math.max(W, H)), o = mk(Math.max(8, W * k | 0), Math.max(8, H * k | 0)), y = o.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, a, b, W, H, 0, 0, o.width, o.height);
  const webp = o.toDataURL('image/webp', .85); return webp.startsWith('data:image/webp') ? webp : o.toDataURL('image/png');
}
const IMG = /^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/;
// 흰 테두리와 그림자를 둘러 오려 낸 스티커처럼 만든다
async function puppet(url) {
  if (typeof url !== 'string' || url.length > 160000 || !IMG.test(url)) throw Error('img');
  const i = new Image(); i.src = url; await i.decode(); if (i.width > 512 || i.height > 512) throw Error('size');
  const g = 7, c = mk(i.width + g * 2, i.height + g * 2), x = c.getContext('2d'), sil = mk(c.width, c.height), s = sil.getContext('2d'), tint = (cl, R) => { s.globalCompositeOperation = 'source-over'; s.clearRect(0, 0, sil.width, sil.height); for (let a = 0; a < 24; a++) s.drawImage(i, g + Math.cos(a * Math.PI / 12) * R, g + Math.sin(a * Math.PI / 12) * R); s.globalCompositeOperation = 'source-in'; s.fillStyle = cl; s.fillRect(0, 0, sil.width, sil.height); x.drawImage(sil, 0, 0); };
  tint('#1c1a2b', 6.5); tint('#ffffff', 5); x.drawImage(i, g, g);
  const w = mk(c.width, c.height), z = w.getContext('2d'); z.drawImage(c, 0, 0); z.globalCompositeOperation = 'source-in'; z.fillStyle = '#fff'; z.fillRect(0, 0, w.width, w.height);
  return { c, white: w, w: c.width, h: c.height };
}
const HEX = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i, num = (v, a = -10, b = 110) => clamp(Number(v) || 0, a, b);
function paint(art) { // 견본과 AI 라이벌이 쓰는 도형 그림
  const c = mk(480, 480), x = c.getContext('2d'); x.setTransform(4.4, 0, 0, 4.4, 20, 20); x.lineJoin = x.lineCap = 'round';
  for (const s of (Array.isArray(art) ? art : []).slice(0, 60)) {
    if (!Array.isArray(s)) continue; const fill = v => HEX.test(v) ? v : '#cccccc'; x.beginPath();
    if (s[0] === 'e') { x.ellipse(num(s[1]), num(s[2]), num(s[3], .3, 60), num(s[4], .3, 60), 0, 0, 7); x.fillStyle = fill(s[5]); x.fill(); if (s[3] > 2.6) { x.strokeStyle = K; x.lineWidth = 1.6; x.stroke(); } continue; }
    const p = (Array.isArray(s[1]) ? s[1] : []).slice(0, 80).map(v => num(v)), n = p.length >> 1; if (n < 2) continue;
    if (s[0] === 'l') { x.moveTo(p[0], p[1]); for (let i = 1; i < n; i++) x.lineTo(p[i * 2], p[i * 2 + 1]); const w = num(s[2], .5, 14); if (w > 3.6) { x.lineWidth = w + 3; x.strokeStyle = K; x.stroke(); } x.lineWidth = w; x.strokeStyle = fill(s[3]); x.stroke(); continue; }
    if (s[0] === 'p') { x.moveTo(p[0], p[1]); for (let i = 1; i < n; i++) x.lineTo(p[i * 2], p[i * 2 + 1]); }
    else if (s[0] === 'b') { const P = i => [p[(i % n) * 2], p[(i % n) * 2 + 1]], M = i => { const a = P(i), b = P(i + 1); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }; x.moveTo(...M(0)); for (let i = 1; i <= n; i++) x.quadraticCurveTo(...P(i), ...M(i)); }
    else continue;
    x.closePath(); x.fillStyle = fill(s[2]); x.fill(); x.strokeStyle = K; x.lineWidth = 1.8; x.stroke();
  }
  return c;
}
const build = async (meta, img) => ({ ...norm(meta), img, S: await puppet(img) });
const CAST = Promise.all(FOES.map(f => build({ ...f, face: 'left' }, cutout(paint(f.art)))));

// 한 장의 그림을 가로 띠로 나눠 흔들고 기울여 살아 있는 것처럼 그린다
function act(x, S, cx, gy, size, o = {}) {
  const k = size / Math.max(S.h, S.w * .85), H = S.h * k * (o.sy ?? 1), W = S.w * k * (o.sx ?? 1), n = 64, t = o.t || 0, flip = o.flip ? -1 : 1;
  x.save(); x.fillStyle = 'rgba(28,26,43,.28)'; x.beginPath(); x.ellipse(cx, gy + 3, W * .42, size * .05, 0, 0, 7); x.fill();
  x.translate(cx, gy - (o.up || 0)); x.rotate(o.rot || 0); x.globalAlpha = o.alpha ?? 1;
  const br = 1 + Math.sin(t * 2.6) * .022;
  for (let i = 0; i < n; i++) {
    const h0 = 1 - i / n, sh = S.h / n, y = -H * br * h0, dx = ((o.lean || 0) * h0 ** 1.6 + Math.sin(t * 2.6 - h0 * 2.2) * .018 * h0) * H;
    const src = o.flash ? S.white : S.c, dh = H * br / n + .7;
    if (o.walk && h0 < .24) for (const L of [0, 1]) { const lift = Math.max(0, Math.sin(t * 14 + L * Math.PI)) * size * .05; x.save(); x.scale(flip, 1); x.drawImage(src, L * S.w / 2, i * sh, S.w / 2, sh, -W / 2 + L * W / 2, y - lift, W / 2 + .5, dh); x.restore(); }
    else { x.save(); x.translate(dx, 0); x.scale(flip, 1); x.drawImage(src, 0, i * sh, S.w, sh, -W / 2, y, W, dh); x.restore(); }
  }
  x.restore();
}
const fit = c => { const r = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (c.width !== (w * r | 0) || c.height !== (h * r | 0)) { c.width = w * r | 0; c.height = h * r | 0; } const x = c.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, w, h); return [x, w, h]; };
const SKY = { 불: ['#ffb27a', '#ff6f4d', '#d94734', '#8f2f3d'], 풀: ['#bdf0ff', '#7fd67a', '#4bb35c', '#2d8a4b'], 바위: ['#ffe9b8', '#e3b878', '#c48f55', '#8c5f3c'], 번개: ['#7d6bff', '#5742d9', '#ffcf33', '#d99a14'], 물: ['#c9f1ff', '#6cc3ff', '#3d8df5', '#2456c7'] };
function scene(x, w, h, t, type) {
  const c = SKY[type] || SKY.풀, g = h * .8, layer = (f, col) => { x.save(); x.shadowColor = 'rgba(20,15,50,.28)'; x.shadowOffsetY = -3; x.shadowBlur = 0; x.fillStyle = col; x.beginPath(); x.moveTo(-9, h + 9); for (let i = 0; i <= 40; i++) x.lineTo(i / 40 * w, f(i / 40 * w)); x.lineTo(w + 9, h + 9); x.fill(); x.restore(); };
  x.fillStyle = c[0]; x.fillRect(0, 0, w, h);
  const sx = w * .5, sy = h * .34, R = Math.min(h * .2, w * .13); x.save(); x.translate(sx, sy); x.rotate(t * .06); x.fillStyle = 'rgba(255,255,255,.28)'; for (let i = 0; i < 14; i++) { x.rotate(Math.PI / 7); x.beginPath(); x.moveTo(-R * .16, -R * 1.25); x.lineTo(0, -R * 3.6); x.lineTo(R * .16, -R * 1.25); x.fill(); } x.restore();
  x.fillStyle = 'rgba(28,26,43,.15)'; x.beginPath(); x.arc(sx + 4, sy + 5, R, 0, 7); x.fill(); x.fillStyle = '#fff7cf'; x.beginPath(); x.arc(sx, sy, R, 0, 7); x.fill();
  for (const [a, b, s, v] of [[.12, .2, 1, 5], [.78, .14, 1.25, 7], [.55, .3, .7, 4]]) { const X = ((a * w + t * v) % (w + 160)) - 80, Y = b * h; for (const [dy, f] of [[4, 'rgba(28,26,43,.15)'], [0, '#fff']]) { x.fillStyle = f; x.beginPath(); x.arc(X, Y + dy, 17 * s, 0, 7); x.arc(X + 22 * s, Y - 7 * s + dy, 22 * s, 0, 7); x.arc(X + 46 * s, Y + dy, 16 * s, 0, 7); x.rect(X, Y + dy, 46 * s, 16 * s); x.fill(); } }
  layer(X => g - h * .17 - Math.sin(X / w * 7 + 1) * h * .07, c[1]); layer(X => g - h * .06 - Math.sin(X / w * 10 + 3) * h * .03, c[2]); layer(X => g - Math.sin(X / w * 3.1) * h * .02, c[3]);
  x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = 3; x.lineCap = 'round'; for (let i = 0; i < 9; i++) { const X = (i * 137 % 100) / 100 * w, Y = g + h * .05 + (i * 53 % 10) / 10 * h * .12; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + 22, Y); x.stroke(); }
  return g + h * .07;
}

// ── 내 캐릭터 ──
let roster = [], cur = -1;
const save = () => store.set('roster', roster.map(({ S, ...c }) => c)) || say('mkmsg', '브라우저 저장 공간이 없어 이 캐릭터는 창을 닫으면 사라져요.');
const me = () => roster[cur];
const say = (id, t) => { $(id).textContent = t; };
const badge = t => { const b = el('span', t, 'ty'); b.style.background = TCOL[t]; return b; };
function show() {
  const c = me(), box = $('has'); $('none').hidden = !!c; box.hidden = !c; $('solo').disabled = $('multi').disabled = !c; $('rwrap').hidden = !roster.length;
  if (c) {
    const h = el('h2', c.name); h.append(badge(c.type)); const look = el('p', c.look); look.style.margin = '4px 0 0';
    const st = el('div', null, 'st'); for (const [k, n] of [['hp', '체력'], ['atk', '공격'], ['def', '방어'], ['spd', '속도']]) { const b = el('div', null, 'bar'), i = el('i'); i.style.width = c.stats[k] * 10 + '%'; b.append(i); st.append(el('span', n), b, el('b', c.stats[k])); }
    const ul = el('ul', null, 'sk'); for (const s of c.skills) { const li = el('li'), q = KINDS[s.kind]; li.append(el('b', s.name), el('small', `${q.n} · 기력 ${q.cost} · ${q.d}`)); ul.append(li); }
    const row = el('div', null, 'row'); row.style.marginTop = '12px'; const del = el('button', '캐릭터 지우기', 't'); del.onclick = () => { if (del.dataset.sure) { roster.splice(cur, 1); cur = Math.min(cur, roster.length - 1); save(); show(); } else { del.dataset.sure = 1; del.textContent = '한 번 더 누르면 지워요'; } };
    row.append(el('span', `${c.win || 0}승 ${c.lose || 0}패`, 'disp'), del); box.replaceChildren(h, look, st, ul, row);
  }
  $('roster').replaceChildren(...roster.map((r, i) => { const b = el('button'), im = el('img'); im.src = r.img; im.alt = ''; b.append(im, el('span', r.name)); b.setAttribute('aria-pressed', i === cur); b.onclick = () => { cur = i; store.set('cur', i); show(); }; return b; }));
}
const add = c => { roster.unshift(c); if (roster.length > 30) roster.pop(); cur = 0; store.set('cur', 0); save(); show(); };
$('trial').onclick = async () => { const c = (await CAST)[2]; add({ ...c, name: '견본 해파리' }); };

// ── AI 분석 ──
let sample = null, canSee = false, busy = null;
const useAI = (async () => { try { sample = await window.claude?.use('sample') || null; canSee = !!(sample && (await sample.limits()).images); } catch { canSee = false; } })();
const failText = e => ({ not_granted: 'AI 사용이 허용되지 않았어요.', sampling_disabled: '이 계정에서는 AI 분석을 쓸 수 없어요.', daily_limit: '오늘 쓸 수 있는 AI 분석을 모두 썼어요. 간단 분석으로 만들거나 내일 다시 해 주세요.', rate_limited: '지금은 AI를 더 부를 수 없어요. 잠시 뒤에 다시 해 주세요.', refused: 'AI가 이 그림은 캐릭터로 만들지 않겠다고 했어요. 다른 그림을 그려 주세요.', session_expired: '로그인이 풀렸어요. 다시 로그인해 주세요.' })[e?.code] || 'AI 분석이 중간에 끊겼어요. 다시 눌러 주세요.';
// AI를 쓸 수 없을 때: 색, 크기, 모양으로 계산한다
function guess() {
  const d = grab().data, sum = {}; let ink = 0, a = N, b = N, r = 0, q = 0, edge = 0;
  for (let y = 0; y < N; y += 2) for (let x = 0; x < N; x += 2) { const i = (y * N + x) * 4; if (d[i + 3] < 60) { if (x && d[i - 8 + 3] >= 60) edge++; continue; } ink++; a = Math.min(a, x); r = Math.max(r, x); b = Math.min(b, y); q = Math.max(q, y); const [R, G, B] = [d[i], d[i + 1], d[i + 2]], M = Math.max(R, G, B), m = Math.min(R, G, B); let t = '바위'; if (M - m > 60) t = R === M ? G > 185 ? '번개' : G > 110 && B < 90 && R < 200 ? '바위' : '불' : G === M ? '풀' : '물'; else if (M < 70 || m > 225) continue; sum[t] = (sum[t] || 0) + 1; }
  const type = Object.entries(sum).sort((x, y) => y[1] - x[1])[0]?.[0] || TYPES[ink % 5], w = r - a + 1, h = q - b + 1, full = ink * 4 / (w * h), big = w * h / (N * N), kinds = Object.keys(KINDS), seed = rng(ink * 31 + edge), bag = kinds.filter(k => KINDS[k].pow), s1 = bag.splice(seed() * bag.length | 0, 1)[0], s2 = bag.splice(seed() * bag.length | 0, 1)[0], s3 = [...bag, 'heal', 'rage'][seed() * (bag.length + 2) | 0];
  const P = { 불: '이글이글', 풀: '파릇파릇', 바위: '단단한', 번개: '찌릿찌릿', 물: '촉촉한' };
  return { name: P[type] + ' 낙서', type, look: `${type} 기운이 도는 낙서. 간단 분석으로 만들었어요.`, cry: '나도 싸울 수 있어!', stats: { hp: 3 + big * 8, atk: 3 + edge / Math.max(1, h) * 2.4, def: 2 + full * 8, spd: 9 - big * 6 }, skills: [s1, s2, s3].map(k => ({ kind: k, name: `${P[type]} ${KINDS[k].n}` })) };
}
const idle = () => { busy = null; $('make').disabled = false; $('make').textContent = '캐릭터로 만들기'; $('mkstop').hidden = true; };
async function create(local) {
  if (busy) return; if (blank()) return say('mkmsg', '먼저 그림을 그려 주세요.');
  const img = cutout(pad); $('mklocal').hidden = true; busy = new AbortController(); const my = busy; $('make').disabled = true; $('make').textContent = 'AI가 그림을 보는 중'; $('mkstop').hidden = !!local;
  try {
    let meta;
    if (local) meta = guess();
    else {
      say('mkmsg', 'AI가 생김새를 살펴 능력치와 기술을 정하고 있어요. 1분쯤 걸릴 수 있어요.'); await useAI; if (my.signal.aborted) return;
      if (!canSee) { say('mkmsg', '여기서는 AI 분석을 쓸 수 없어요. 간단 분석으로 만들 수 있어요.'); $('mklocal').hidden = false; return; }
      const c = mk(N, N), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, N, N); x.drawImage(pad, 0, 0); const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      meta = await sample.json(analyzePrompt(), { images: [blob], signal: my.signal });
      if (!meta || typeof meta !== 'object' || !meta.name) throw { code: 'invalid_json' };
    }
    const c = await build(meta, img); if (my.signal.aborted) return; add(c); say('mkmsg', `${c.name} 탄생! "${c.cry}"`); beep(400, 1200, .4, 'triangle', .1);
    all('.hero')[0].scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'nearest' });
  } catch (e) { if (e?.code === 'cancelled') say('mkmsg', ''); else { say('mkmsg', failText(e)); $('mklocal').hidden = e?.code === 'refused'; } }
  finally { if (busy === my) idle(); }
}
$('make').onclick = () => create(false); $('mklocal').onclick = () => create(true);
$('mkstop').onclick = () => { busy?.abort(); say('mkmsg', ''); idle(); };

// ── 혼자 하기 ──
all('[data-x]').forEach(b => b.onclick = () => b.closest('dialog').close());
let level = 1; all('#diff button').forEach(b => b.onclick = () => { level = +b.dataset.d; all('#diff button').forEach(x => x.setAttribute('aria-pressed', x === b)); });
const hint = (a, b) => { const m = typeMul(a, b); return m > 1 ? '상성 유리' : m < 1 ? '상성 불리' : '상성 보통'; };
const foeBtn = c => { const b = el('button'), i = el('img'); i.src = c.img; i.alt = ''; b.append(i, c.name, el('small', `${c.type} · ${hint(me().type, c.type)}`)); b.onclick = () => { $('dsolo').close(); begin({ mode: 'solo', C: [me(), c], me: 0, seed: Math.random() * 1e9 | 0, lv: [1, level] }); }; return b; };
$('solo').onclick = async () => { const L = await CAST; $('foes').replaceChildren(...L.map(foeBtn)); say('rvmsg', ''); $('dsolo').showModal(); await useAI; $('rival').hidden = !sample; };
let rctl = null; $('dsolo').addEventListener('close', () => rctl?.abort());
$('rival').onclick = async () => {
  const my = rctl = new AbortController(); $('rival').disabled = true; say('rvmsg', 'AI가 라이벌을 그리고 있어요. 1분쯤 걸릴 수 있어요.');
  try {
    const m = me(), o = await sample.json(rivalPrompt(m), { signal: my.signal, cache: false, ...(window.SITE && { char: m }) });
    const img = cutout(paint(o?.art)); if (!img) throw { code: 'invalid_json' };
    const c = await build({ ...o, face: 'left' }, img); if (my.signal.aborted) return; $('foes').prepend(foeBtn(c)); say('rvmsg', `${c.name} 등장! "${c.cry}" 맨 앞 카드를 누르면 싸움이 시작돼요.`);
    $('foes').firstChild.scrollIntoView({ block: 'nearest' });
  } catch (e) { if (e?.code !== 'cancelled') say('rvmsg', failText(e)); } finally { if (rctl === my) $('rival').disabled = false; }
};

// ── 내 캐릭터끼리 ──
let duo = [];
function drawDuo() {
  $('mine').replaceChildren(...roster.map(c => { const b = el('button'), i = el('img'), k = duo.indexOf(c); i.src = c.img; i.alt = ''; b.append(i, c.name, el('small', `${c.type} · ${c.win || 0}승 ${c.lose || 0}패`)); if (k >= 0) b.append(el('em', k ? '오른쪽' : '왼쪽')); b.setAttribute('aria-pressed', k >= 0); b.onclick = () => { k >= 0 ? duo.splice(k, 1) : duo.length < 2 ? duo.push(c) : duo[1] = c; const n = roster.indexOf(c); drawDuo(); $('mine').children[n].focus(); }; return b; }));
  $('owngo').disabled = duo.length < 2; say('vs', duo.length === 2 ? `${duo[0].name} 대 ${duo[1].name}` : duo.length ? '상대를 한 명 더 골라 주세요.' : '두 명을 골라 주세요.');
}
$('own').onclick = () => { if (roster.length < 2) return say('ownmsg', '캐릭터가 둘 있어야 해요. 그림을 하나 더 그려 주세요.'); say('ownmsg', ''); duo = [me()]; if (roster.length === 2) duo.push(roster[1 - cur]); drawDuo(); $('down').showModal(); };
$('owngo').onclick = () => begin({ mode: 'own', C: [...duo], me: 0, seed: Math.random() * 1e9 | 0, lv: [1, 1] });

// ── 대전 화면 ──
let F = null; const D = i => F.me === i ? 0 : 1; // 내 캐릭터는 늘 왼쪽
function begin(o) {
  F?.stop?.(); F = { ...o, st: fresh(o.C), A: [{ x: -.4 }, { x: 1.4 }], fx: [], num: [], shake: 0, done: false, T0: performance.now() };
  all('dialog[open]').forEach(d => d.close()); $('home').hidden = true; $('fight').hidden = false; $('end').hidden = true; $('quit').hidden = false; $('skip').disabled = false; hud(F.st.p); moves();
  const f = F; intro(f);
}
async function intro(f) {
  const C = f.C, t0 = performance.now(); say('log', `${C[f.me].name}: "${C[f.me].cry}"`); f.A.forEach(a => a.walk = true);
  while (f === F) { const k = Math.min(1, (performance.now() - t0) / (f.skip ? 1 : 900 / speed)), e = 1 - (1 - k) ** 2; f.A[0].x = -.2 + e * .45; f.A[1].x = 1.2 - e * .45; if (k >= 1) break; await wait(16); }
  f.A.forEach(a => a.walk = false); await nap(700); if (f !== F) return; say('log', `${C[1 - f.me].name}: "${C[1 - f.me].cry}"`); await nap(1100); if (f === F) auto(f);
}
function hud(p) {
  [0, 1].forEach(i => { const c = F.C[i], s = p[i], h = $('h' + D(i)), nm = el('div', null, 'nm'); nm.append(el('span', c.name), badge(c.type));
    let hp = h.querySelector('.hp'); if (!hp || h.dataset.f !== String(F.T0)) { h.dataset.f = F.T0; hp = el('div', null, 'hp'); hp.append(el('i')); h.replaceChildren(nm, hp, el('div', null, 'en')); }
    const q = s.hp / s.max, b = hp.firstChild; b.style.width = q * 100 + '%'; b.className = q < .3 ? 'low' : '';
    const en = h.querySelector('.en'); en.replaceChildren(...Array.from({ length: MAXEN }, (_, k) => el('i', null, k < s.en ? 'on' : '')), el('span', [s.burn ? '지속' : '', s.rage ? '강화' : ''].filter(Boolean).join(' ')), el('b', s.hp)); });
}
// 두 캐릭터의 기술 이름표. 방금 쓴 기술에 불이 들어온다
function moves(who = -1, name) {
  $('mv').replaceChildren(...[F.me, 1 - F.me].map(i => { const d = el('div'); d.append(...[1, 2, 3, 0, 4].map(m => { const v = moveOf(F.C[i], m), b = el('span', v.name); if (i === who && v.name === name) b.className = 'on'; return b; })); return d; }));
}
let speed = store.get('speed', 1); const spdUI = () => { $('speed').textContent = `속도 ${speed}배`; };
$('speed').onclick = () => { speed = speed === 1 ? 2 : speed === 2 ? 3 : 1; store.set('speed', speed); spdUI(); }; spdUI();
$('skip').onclick = () => { if (F) F.skip = true; $('skip').disabled = true; };
const nap = ms => wait(F?.skip ? 0 : ms / speed);
// 두 캐릭터 모두 스스로 수를 고른다. 판의 시드로만 정하므로 방 대전에서도 양쪽 화면의 싸움이 똑같다
async function auto(f) {
  for (;;) {
    const R = rng(f.seed + f.st.t * 104729), mv = [0, 1].map(i => think(f.st, f.C, i, f.lv[i], R)), { s, ev } = step(f.st, f.C, mv, f.seed);
    for (const e of ev) { if (!f.skip) await playEv(f, e); if (f !== F) return; }
    f.st = s; hud(s.p); const dead = s.p.findIndex(p => p.hp <= 0);
    if (dead >= 0) { [0, 1].forEach(d => Object.assign(f.A[d], { x: d ? .75 : .25, lean: 0, sx: 1, sy: 1, up: 0, walk: false })); f.fx = []; return finish(f, dead !== f.me); }
    moves(); await nap(250); if (f !== F) return;
  }
}
const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 ? (c % 28 ? a : b) : b); };
async function playEv(f, e) {
  const i = D(e.who), A = f.A[i], B = f.A[1 - i], c = f.C[e.who], dir = i ? -1 : 1, alive = () => f === F;
  const tween = async (ms, fn) => { const t = performance.now(); for (;;) { const k = Math.min(1, (performance.now() - t) / (f.skip ? 1 : ms / speed)); fn(k); if (k >= 1 || !alive()) return; await wait(14); } };
  const pop = (d, txt, col, big) => f.num.push({ d, txt, col, big, t: performance.now() });
  if (e.tick) { say('log', `${josa(c.name, '이', '가')} 지속 피해를 입었어요`); burst(f, i, '#ff7a1f', 14); pop(i, e.tick, '#ff7a1f'); A.flash = performance.now() + 90; hud(e.s); beep(200, 90, .2, 'sawtooth'); await nap(650); return; }
  const m = e.m; moves(e.who, m.name); say('log', `${c.name}의 ${m.name}!`);
  if (m.kind === 'guard') { f.fx.push({ k: 'shield', d: i, t: performance.now() }); beep(300, 500, .2, 'triangle', .1); await nap(600); return; }
  if (m.kind === 'heal' || m.kind === 'rage') { await tween(500, k => { A.up = Math.sin(k * Math.PI) * 26; }); burst(f, i, m.kind === 'heal' ? '#4fdc7a' : '#ff4a2e', 22, true); pop(i, m.kind === 'heal' ? '+' + e.heal : '공격 상승', m.kind === 'heal' ? '#2fbf5d' : '#ff4a2e'); beep(400, 900, .35, 'triangle', .1); hud(e.s); await nap(650); return; }
  const x0 = i ? .75 : .25, near = i ? .42 : .58, col = TCOL[c.type];
  await tween(260, k => { A.lean = -dir * .22 * k; A.sy = 1 - .1 * k; });
  if (m.kind === 'basic' || m.kind === 'strike' || m.kind === 'heavy') { A.walk = true; await tween(190, k => { A.x = x0 + (near - x0) * k * k; A.lean = dir * .3; A.sy = 1; A.up = m.kind === 'heavy' ? Math.sin(k * Math.PI) * 90 : 0; }); A.walk = false; }
  else { A.lean = dir * .2; A.sy = 1; beep(700, 200, .25, 'sawtooth', .04); const p = { k: 'shot', d: i, col, x: x0, t: performance.now(), type: c.type }; f.fx.push(p); await tween(330, k => { p.x = x0 + (1 - 2 * x0) * k; }); p.dead = true; }
  if (!alive()) return;
  if (e.miss) { pop(1 - i, '빗나감', '#ffffff'); beep(500, 300, .12, 'sine'); await tween(240, k => { B.x = (i ? .25 : .75) - -dir * Math.sin(k * Math.PI) * .06; }); }
  else {
    const big = e.crit || e.dmg > 25; burst(f, 1 - i, e.blocked ? '#dfe6ff' : col, big ? 34 : 18); f.shake = calm ? 0 : big ? 13 : 6; B.flash = performance.now() + 110; beep(big ? 160 : 240, 50, big ? .35 : .18, 'square', .12);
    pop(1 - i, e.dmg, e.crit ? '#ffd83d' : '#ffffff', big); const tag = [e.crit && '급소!', e.blocked && '막았다', e.tm > 1 && '효과가 굉장해!', e.tm < 1 && '효과가 약해']; const tx = tag.filter(Boolean).join(' '); if (tx) say('log', `${c.name}의 ${m.name}! ${tx}`);
    if (e.heal) pop(i, '+' + e.heal, '#4fdc7a'); hud(e.s);
    await tween(260, k => { B.lean = dir * .35 * (1 - k); B.sx = 1 + .18 * (1 - k); B.sy = 1 - .16 * (1 - k); });
  }
  await tween(240, k => { A.x = A.x + (x0 - A.x) * k; A.lean = dir * .2 * (1 - k); A.up = 0; }); Object.assign(A, { x: x0, lean: 0, sy: 1 }); Object.assign(B, { lean: 0, sx: 1, sy: 1, x: 1 - x0 }); await nap(420);
}
function finish(f, win) {
  if (f.done) return; f.done = true; $('skip').disabled = true; moves(); const L = f.A[win ? 1 : 0], W = f.A[win ? 0 : 1]; L.fall = performance.now(); W.joy = true;
  const c = f.C[f.me], own = f.mode === 'own', up = win || own;
  f.C.forEach((x, i) => { if (roster.includes(x)) { const k = (i === f.me) === win ? 'win' : 'lose'; x[k] = (x[k] || 0) + 1; } }); save();
  [0, 1, 2, 3].forEach(i => setTimeout(() => beep(up ? 400 + i * 150 : 400 - i * 70, up ? 450 + i * 150 : 300 - i * 60, .18, 'triangle', .1), i * 150));
  setTimeout(() => { if (f !== F) return; say('et', own ? `${f.C[win ? 0 : 1].name} 승리!` : win ? '승리!' : '패배'); say('es', own ? `${josa(f.C[win ? 1 : 0].name, '은', '는')} 다음을 노려요.` : (win ? `${josa(c.name, '이', '가')} 무대를 지켰어요.` : `${josa(f.C[1 - f.me].name, '이', '가')} 더 강했어요.`) + (f.gone ? ' ' + f.gone : '')); $('again').hidden = !!f.gone; $('again').disabled = false; $('again').textContent = '한 번 더'; $('end').hidden = false; $('quit').hidden = true; }, f.skip ? 700 : 1300);
}
$('again').onclick = () => { if (F.mode !== 'net') begin({ mode: F.mode, C: F.C, me: 0, lv: F.lv, seed: Math.random() * 1e9 | 0 }); else { $('again').disabled = true; $('again').textContent = '상대를 기다리는 중'; net.rematch(); } };
const home = () => { F = null; $('fight').hidden = true; $('home').hidden = false; show(); };
$('out').onclick = $('quit').onclick = () => { if (F?.mode === 'net') net.leave(); home(); };
function burst(f, d, col, n, up) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, v = 60 + Math.random() * 190; f.fx.push({ k: 'bit', d, col: i % 4 ? col : '#ffffff', vx: Math.cos(a) * v * (up ? .4 : 1), vy: up ? -Math.random() * 220 : Math.sin(a) * v - 60, r: 4 + Math.random() * 7, t: performance.now(), sq: i % 2 }); } }
function drawFight(now) {
  const f = F, [x, w, h] = fit($('arena')), t = now / 1000, size = Math.min(h * .56, w * .34); x.save();
  if (f.shake > .3) { x.translate((Math.random() - .5) * f.shake, (Math.random() - .5) * f.shake); f.shake *= .9; }
  const g = scene(x, w, h, t, f.C[1 - f.me].type), pos = d => [f.A[d].x * w, g];
  for (const d of [1, 0]) { const A = f.A[d], c = f.C[d ? 1 - f.me : f.me], o = { t: t + d * 1.3, flip: (c.face === 'right') === (d === 1), lean: A.lean, sx: A.sx, sy: A.sy, up: A.up, walk: A.walk, flash: A.flash > now }; if (A.fall) { const k = Math.min(1, (now - A.fall) / 600); o.rot = (d ? 1 : -1) * k * k * 1.45; o.alpha = 1 - k * .35; } if (A.joy && !calm) o.up = Math.abs(Math.sin(t * 6)) * 34; act(x, c.S, A.x * w, g, size, o); }
  for (const p of f.fx) {
    const a = (now - p.t) / 1000, [X, Y] = pos(p.d), cy = Y - size * .5;
    if (p.k === 'bit') { const k = a / .7; if (k > 1) { p.dead = 1; continue; } x.fillStyle = p.col; x.strokeStyle = K; x.lineWidth = 1.5; x.globalAlpha = 1 - k * k; x.save(); x.translate(X + p.vx * a, cy + p.vy * a + 300 * a * a); x.rotate(a * 8); x.beginPath(); p.sq ? x.rect(-p.r / 2, -p.r / 2, p.r, p.r) : x.arc(0, 0, p.r / 2, 0, 7); x.fill(); x.stroke(); x.restore(); x.globalAlpha = 1; }
    if (p.k === 'shield') { const k = a / .9; if (k > 1) { p.dead = 1; continue; } x.globalAlpha = (1 - k) * .85; x.lineWidth = 7; x.strokeStyle = '#fff'; x.fillStyle = 'rgba(120,170,255,.45)'; x.beginPath(); x.arc(X, cy, size * (.55 + k * .12), 0, 7); x.fill(); x.stroke(); x.globalAlpha = 1; }
    if (p.k === 'shot') { const R = size * .13; for (let i = 4; i >= 0; i--) { x.globalAlpha = 1 - i * .2; x.fillStyle = i ? p.col : '#fff'; x.beginPath(); const sx = p.x * w - (p.d ? -1 : 1) * i * R * .7; for (let q = 0; q < 10; q++) { const r = R * (1 - i * .13) * (q % 2 ? .6 : 1.15), an = q * Math.PI / 5 + t * 9; x.lineTo(sx + Math.cos(an) * r, cy + Math.sin(an) * r); } x.closePath(); x.fill(); x.lineWidth = 3; x.strokeStyle = i ? 'transparent' : p.col; x.stroke(); } x.globalAlpha = 1; }
  }
  f.fx = f.fx.filter(p => !p.dead);
  x.textAlign = 'center'; x.lineJoin = 'round'; f.num = f.num.filter(n => now - n.t < 1000); for (const n of f.num) { const k = (now - n.t) / 1000, [X, Y] = pos(n.d), s = (n.big ? 54 : 36) * (k < .12 ? .5 + k * 5 : 1); x.font = `${s}px Jua,sans-serif`; x.globalAlpha = k > .7 ? (1 - k) / .3 : 1; x.lineWidth = 8; x.strokeStyle = K; const y = Math.max(50, Y - size * 1.02 - k * 34); x.strokeText(n.txt, X, y); x.fillStyle = n.col; x.fillText(n.txt, X, y); x.globalAlpha = 1; }
  x.restore();
}

// ── 방 대전 ── 각자 자기 상태(presence)만 올리고, 같은 규칙 엔진으로 같은 결과를 계산한다
const net = {
  room: null, on: false, code: null, role: null, opp: null, gm: 0, seed: 0, re: 0, chunks: [], got: [], foe: null, meta: null,
  async init() { try { this.room = await window.claude?.use('room') || null; } catch {} if (!this.room) return; this.room.onPeers(() => this.sync(), () => { this.room = null; this.lost('방 기능 연결이 끊겼어요.'); }); this.sync(); },
  put(p) { this.room?.presence(p).catch(e => console.warn('presence', e?.code)); },
  peers() { return this.room ? this.room.peers().filter(p => p.kind === 'viewer') : []; },
  my() { return this.peers().find(p => p.sameTab)?.peer; },
  open(role, code) {
    const { name, type, look, cry, face, stats, skills, img } = me(); Object.assign(this, { role, code, opp: null, gm: 0, re: 0, got: [], foe: null, ok: null, sent: -1, char: me(), chunks: img.match(/[^]{1,2200}/g), since: Date.now() });
    this.put({ rm: code, role, nm: name, ch: { name, type, look, cry, face, stats, skills }, op: null, ic: null, ia: 0, gm: 0, sd: 0, re: 0 });
    $('lob').hidden = true; $('wait').hidden = false; say('big', code); say('rmmsg', ''); say('wmsg', role === 'h' ? '이 번호를 친구에게 알려 주세요. 들어오면 바로 시작해요.' : '방을 찾는 중이에요.'); this.sync();
  },
  leave() { if (!this.code) return; this.code = this.role = this.opp = null; this.put({ rm: null, role: null, nm: null, ch: null, op: null, ic: null, ia: null, gm: null, sd: null, re: null }); $('lob').hidden = false; $('wait').hidden = true; this.sync(); },
  lost(msg) {
    const had = this.code, host = this.role === 'h', f = F?.mode === 'net' ? F : null; if (!had) { say('rmmsg', msg); return; }
    if (f && !f.done) f.gone = msg; // 결과는 이미 정해져 있으니 끝까지 보여 준다
    else if (f) { say('es', msg); $('again').hidden = true; }
    if (f || !host || !this.room) { this.leave(); say('rmmsg', msg); }
    else { Object.assign(this, { opp: null, gm: 0, got: [], foe: null, ok: null, sent: -1, re: 0, since: Date.now() }); this.put({ op: null, ic: null, ia: 0, gm: 0, re: 0 }); say('wmsg', '들어왔던 친구가 나갔어요. 다시 기다리는 중이에요.'); }
  },
  sync() {
    const ps = this.peers(); if ($('droom').open) this.list(ps); if (!this.code || !this.room) return;
    const my = this.my(), want = this.role === 'h' ? 'g' : 'h', mates = ps.filter(p => p.peer !== my && p.presence.rm === this.code && p.presence.role === want);
    if (!this.opp) {
      const q = mates[0]; if (!q) { if (this.role === 'g' && Date.now() - this.since > 7000) { this.leave(); say('rmmsg', '그 번호의 방을 찾지 못했어요. 번호를 확인해 주세요.'); } return; }
      if (this.role === 'g') { if (q.presence.op && q.presence.op !== my) { this.leave(); return say('rmmsg', '이미 두 명이 싸우고 있는 방이에요.'); } if (q.presence.op !== my) return; }
      this.opp = q.peer; say('wmsg', '친구를 만났어요. 캐릭터를 주고받는 중이에요.'); this.put({ op: q.peer });
    }
    const o = mates.find(p => p.peer === this.opp); if (!o) return this.lost('상대가 방을 나갔어요.');
    const p = o.presence; if (p.op !== my) { if (this.role === 'g' || this.gm) this.lost('상대가 방을 나갔어요.'); return; }
    // 그림 조각 주고받기: 상대가 받은 개수(ia)를 보고 다음 조각을 올린다
    const ack = clamp(p.ia | 0, 0, this.chunks.length); if (ack !== this.sent) { this.sent = ack; this.put({ ic: ack < this.chunks.length ? [ack, this.chunks.length, this.chunks[ack]] : null }); }
    const c = p.ic; if (!this.foe && Array.isArray(c) && c[0] === this.got.length && c[1] <= 75 && typeof c[2] === 'string' && c[2].length <= 2200) { this.got.push(c[2]); this.put({ ia: this.got.length }); if (this.got.length === c[1]) { const code = this.code, opp = this.opp; this.foe = build(p.ch, this.got.join('')).then(v => { if (this.code === code && this.opp === opp) { this.F = v; this.ok = opp; this.sync(); } }, () => this.lost('상대 캐릭터를 읽지 못했어요.')); } }
    if (this.ok !== this.opp || ack < this.chunks.length) return;
    // 시작과 재대결: 방장이 판 번호와 시드를 정한다
    if (this.role === 'h') { if (!this.gm || (this.re === this.gm + 1 && p.re === this.gm + 1)) { this.gm++; this.seed = Math.random() * 1e9 | 0; this.put({ gm: this.gm, sd: this.seed }); this.start(); return; } }
    else if ((p.gm | 0) > this.gm) { this.gm = p.gm | 0; this.seed = p.sd | 0; this.put({ gm: this.gm }); this.start(); return; }
    if (F?.mode === 'net' && F.done && p.re === this.gm + 1 && this.re !== this.gm + 1) say('es', '상대가 한 번 더 하자고 해요!');
  },
  start() { const h = this.role === 'h'; begin({ mode: 'net', C: h ? [this.char, this.F] : [this.F, this.char], me: h ? 0 : 1, seed: this.seed, lv: [1, 1] }); },
  rematch() { this.re = this.gm + 1; this.put({ re: this.re }); this.sync(); },
  list(ps) {
    const open = ps.filter(p => !p.sameTab && p.presence.role === 'h' && /^\d{4}$/.test(p.presence.rm) && !p.presence.op), key = this.room ? open.map(p => p.presence.rm + p.presence.nm).join('|') || '-' : 'x'; if (key === this.key) return; this.key = key;
    $('rooms').replaceChildren(...(open.length ? open.map(p => { const b = el('button', `${p.presence.rm}번 방 · ${clip(p.presence.nm, 12, '이름 없음')}`); b.onclick = () => this.open('g', p.presence.rm); return b; }) : [el('p', window.SITE ? this.room ? '친구가 만든 방 번호를 위에 넣으면 들어갈 수 있어요.' : '서버에 연결하는 중이에요.' : this.room ? '지금은 기다리는 방이 없어요. 새 방을 만들어 보세요.' : '방 기능에 연결하지 못했어요. 로그인한 상태로 초대받은 링크에서 열면 쓸 수 있어요.')]));
    $('mkroom').disabled = !this.room;
  },
};
$('multi').onclick = () => { $('droom').showModal(); net.key = null; say('rmmsg', ''); net.list(net.peers()); };
$('mkroom').onclick = () => { const used = new Set(net.peers().map(p => p.presence.rm)); let c; do c = String(1000 + Math.random() * 9000 | 0); while (used.has(c)); if (window.SITE) return SITE.code().then(v => net.open('h', v), () => say('rmmsg', '서버에 연결하지 못했어요. 잠시 뒤에 다시 해 주세요.')); net.open('h', c); };
$('jf').onsubmit = e => { e.preventDefault(); const c = $('code').value.trim(); if (!net.room) return say('rmmsg', '방 기능에 연결하지 못했어요.'); /^\d{4}$/.test(c) ? net.open('g', c) : say('rmmsg', '방 번호 네 자리를 넣어 주세요.'); };
$('leave').onclick = () => net.leave(); $('droom').addEventListener('close', () => { if (F?.mode !== 'net') net.leave(); });
setInterval(() => { if (net.code) net.sync(); }, 1000); net.init();

// ── 그리기 반복 ──
let cast = null; CAST.then(c => cast = c);
function loop(now) {
  requestAnimationFrame(loop); const t = calm ? 0 : now / 1000;
  if (F) return drawFight(now); if (document.hidden) return;
  const [p, pw] = fit($('peek')); if (cast) cast.forEach((c, i) => { if (pw < 420 && i > 2) return; const n = pw < 420 ? 3 : 5; act(p, c.S, pw * (i + .5) / n, 74 + 34, 92, { t: t + i * 1.7, up: calm ? 0 : Math.max(0, Math.sin(t * 1.1 + i * 2.1)) * 12, flip: i < n / 2 }); });
  const [x, w, h] = fit($('stage')), c = me(), g = scene(x, w, h, t, c?.type || '풀'); if (c) act(x, c.S, w / 2, g, h * .72, { t, flip: c.face === 'left', up: calm ? 0 : Math.max(0, Math.sin(t * 1.6)) ** 8 * 22 });
  else { x.strokeStyle = '#fff'; x.lineWidth = 4; x.setLineDash([9, 10]); x.beginPath(); x.ellipse(w / 2, g - h * .3, h * .2, h * .28, 0, 0, 7); x.stroke(); x.setLineDash([]); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `${h * .22}px Jua,sans-serif`; x.fillText('?', w / 2, g - h * .22); }
}
(async () => {
  show(); for (const r of store.get('roster', [])) try { roster.push({ ...(await build(r, r.img)), win: r.win | 0, lose: r.lose | 0 }); } catch {}
  cur = roster.length ? clamp(store.get('cur', 0) | 0, 0, roster.length - 1) : -1; show();
  const d = store.get('draft', null); if (d && IMG.test(d) && blank()) { const i = new Image(); i.src = d; try { await i.decode(); if (blank()) px.drawImage(i, 0, 0); } catch {} } changed();
  requestAnimationFrame(loop);
})();
}
