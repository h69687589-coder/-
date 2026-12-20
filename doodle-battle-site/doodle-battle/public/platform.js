// 독립 웹사이트용 연결층: 서버의 AI 분석과 방 중계를 게임이 쓰는 모양으로 맞춰 준다.
(() => {
  const post = async (url, body, signal) => {
    let r; try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal }); } catch (e) { throw { code: signal?.aborted ? 'cancelled' : 'upstream_error' }; }
    const v = await r.json().catch(() => null); if (!r.ok || !v) throw { code: v?.error || 'upstream_error' }; return v;
  };
  const b64 = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.onerror = no; f.readAsDataURL(b); });
  const info = fetch('/api/info').then(r => r.json()).catch(() => ({}));
  const sample = { limits: async () => ({ images: { maxCount: 1 } }), json: async (_, o) => o.images ? post('/api/analyze', { image: await b64(o.images[0]) }, o.signal) : post('/api/rival', { name: o.char.name, type: o.char.type, look: o.char.look }, o.signal) };

  let id = null, token = null, mine = {}, others = new Map(), hs = [], queued = false, sending = false, dirty = false;
  const peers = () => [...(id ? [{ peer: id, sameTab: true, isMe: true, kind: 'viewer', presence: mine }] : []), ...[...others].map(([peer, presence]) => ({ peer, sameTab: false, isMe: false, kind: 'viewer', presence }))];
  const fire = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; for (const h of hs) h({ peers: peers() }); }, 16); };
  const flush = async () => { if (sending || !token) return; sending = true; while (dirty && token) { dirty = false; try { await post('/api/presence', { token, p: mine }); } catch (e) { if (e.code !== 'gone') { dirty = true; await new Promise(r => setTimeout(r, 700)); } } await new Promise(r => setTimeout(r, 40)); } sending = false; };
  const connect = () => new Promise(ok => {
    let key = null; const open = () => {
      const es = new EventSource('/api/live' + (key ? '?key=' + key : ''));
      es.onmessage = e => { const m = JSON.parse(e.data); if (m.hi) { id = m.hi; token = key = m.token; dirty = Object.keys(mine).length > 0; flush(); ok(); } else if (m.peers) others = new Map(m.peers); fire(); };
      // 잠깐 끊겨도 같은 자리로 돌아오도록 열쇠를 들고 다시 잇는다
      es.onerror = () => { es.close(); setTimeout(open, 1000); };
    }; open();
  });
  const live = connect(); // 접속은 한 번만 하고 계속 이어 쓴다
  const room = { peers, onPeers(h) { hs.push(h); fire(); }, async presence(patch) { mine = { ...mine, ...patch }; for (const k in mine) if (mine[k] === null) delete mine[k]; dirty = true; fire(); flush(); } };
  window.SITE = { code: async () => (await post('/api/code', {})).code };
  window.claude = { use: async n => n === 'sample' ? (await info).ai ? sample : null : n === 'room' ? (await live, room) : null };
})();
