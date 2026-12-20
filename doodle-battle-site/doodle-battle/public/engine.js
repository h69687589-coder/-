// 규칙 엔진: 화면과 무관한 순수 함수. 양쪽 플레이어가 같은 입력으로 같은 결과를 계산한다.
const TYPES = ['불', '풀', '바위', '번개', '물']; // 각 속성은 바로 다음 속성에 강하다 (물은 불에 강함)
const TCOL = { 불: '#ff7a4d', 풀: '#6fd06a', 바위: '#d6b184', 번개: '#ffd83d', 물: '#63b8ff' };
const KINDS = {
  strike: { n: '강타', cost: 2, pow: 20, d: '큰 피해' },
  heavy:  { n: '필살', cost: 3, pow: 33, acc: .82, d: '아주 큰 피해, 가끔 빗나감' },
  pierce: { n: '관통', cost: 2, pow: 16, d: '방어를 뚫는 피해' },
  drain:  { n: '흡수', cost: 3, pow: 19, d: '피해를 주고 절반 회복' },
  burn:   { n: '지속', cost: 2, pow: 10, d: '피해를 주고 3턴 동안 추가 피해' },
  sap:    { n: '방해', cost: 2, pow: 11, d: '피해를 주고 기력 2 깎기' },
  heal:   { n: '회복', cost: 2, pow: 0, d: '체력 회복' },
  rage:   { n: '강화', cost: 2, pow: 0, d: '3턴 동안 공격력 상승' },
};
const STATS = ['hp', 'atk', 'def', 'spd'], SUM = 24, MAXEN = 5;
const clip = (s, n, d) => { const v = [...String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, ' ').trim()].slice(0, n).join('').trim(); return v || d; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// AI나 다른 플레이어가 보낸 값을 안전하고 공평한 캐릭터로 정리한다. 두 번 적용해도 결과가 같다.
function norm(o) {
  o = o && typeof o === 'object' ? o : {};
  const s = {}, src = o.stats && typeof o.stats === 'object' ? o.stats : {};
  for (const k of STATS) { const v = Math.round(Number(src[k])); s[k] = clamp(Number.isFinite(v) ? v : 6, 2, 10); }
  for (let g = 0; g < 60; g++) {
    const t = STATS.reduce((a, k) => a + s[k], 0); if (t === SUM) break;
    const up = t < SUM, ks = STATS.filter(k => up ? s[k] < 10 : s[k] > 2);
    const k = ks[g % ks.length]; // 골고루 올리거나 내려 높낮이 차이를 지킨다
    s[k] += up ? 1 : -1;
  }
  const used = new Set(), sk = [];
  for (const x of Array.isArray(o.skills) ? o.skills : []) {
    const kind = x && Object.hasOwn(KINDS, x.kind) ? x.kind : null;
    if (!kind || used.has(kind) || sk.length === 3) continue;
    used.add(kind); sk.push({ name: clip(x.name, 12, KINDS[kind].n), kind });
  }
  for (const k of ['strike', 'burn', 'heal', 'pierce']) if (sk.length < 3 && !used.has(k)) { used.add(k); sk.push({ name: KINDS[k].n, kind: k }); }
  if (!sk.some(x => KINDS[x.kind].pow)) sk[0] = { name: '온몸 박치기', kind: 'strike' };
  return {
    name: clip(o.name, 12, '이름 없는 낙서'), type: TYPES.includes(o.type) ? o.type : '바위',
    look: clip(o.look, 70, ''), cry: clip(o.cry, 24, '덤벼라!'),
    face: o.face === 'left' ? 'left' : 'right', stats: s, skills: sk,
  };
}
const rng = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const typeMul = (a, b) => { const i = TYPES.indexOf(a), j = TYPES.indexOf(b); return (i + 1) % 5 === j ? 1.15 : (j + 1) % 5 === i ? .9 : 1; };
const fresh = C => ({ t: 1, p: C.map(c => { const m = 70 + c.stats.hp * 6; return { hp: m, max: m, en: 2, burn: 0, rage: 0, tired: false }; }) });
// 수: 0 기본 공격, 1~3 기술, 4 방어
const moveOf = (c, m) => m === 0 ? { name: '기본 공격', kind: 'basic', cost: 0, pow: 11 } : m === 4 ? { name: '방어', kind: 'guard', cost: 0, pow: 0 } : { ...KINDS[c.skills[m - 1].kind], ...c.skills[m - 1] };
const can = (c, p, m) => p.en >= moveOf(c, m).cost;

function step(st, C, mv, seed) {
  const s = { t: st.t, p: st.p.map(p => ({ ...p })) }, ev = [], r = rng(seed + st.t * 7919);
  const M = mv.map((m, i) => { m = Number.isInteger(m) && m >= 0 && m <= 4 && can(C[i], s.p[i], m) ? m : 0; return moveOf(C[i], m); });
  const snap = () => s.p.map(p => ({ ...p }));
  M.forEach((m, i) => s.p[i].en -= m.cost);
  const a = C[0].stats.spd + r() * 4, b = C[1].stats.spd + r() * 4, order = a >= b ? [0, 1] : [1, 0];
  const guard = M.map((m, i) => m.kind !== 'guard' ? 1 : s.p[i].tired ? .65 : .3);
  for (const i of order) if (M[i].kind === 'guard') { s.p[i].en = Math.min(MAXEN, s.p[i].en + 1); ev.push({ who: i, m: M[i], weak: s.p[i].tired, s: snap() }); }
  for (const i of order) {
    const m = M[i], me = s.p[i], fo = s.p[1 - i]; if (m.kind === 'guard' || me.hp <= 0) continue;
    const e = { who: i, m };
    if (m.kind === 'heal') { const h = Math.min(me.max - me.hp, 24); me.hp += h; e.heal = h; }
    else if (m.kind === 'rage') me.rage = 4;
    else if (m.acc && r() > m.acc) e.miss = true;
    else {
      const tm = typeMul(C[i].type, C[1 - i].type), crit = r() < .06 + C[i].stats.spd * .01;
      let d = m.pow * (.7 + C[i].stats.atk * .05) * (1.3 - C[1 - i].stats.def * .05) * tm * (.92 + r() * .16);
      if (crit) d *= 1.5; if (me.rage > 0) d *= 1.4; if (s.t > 10) d *= 1 + (s.t - 10) * .12;
      const g = m.kind === 'pierce' ? 1 : guard[1 - i]; d = Math.max(1, Math.round(d * g)); d = Math.min(d, fo.hp);
      fo.hp -= d; Object.assign(e, { dmg: d, crit, tm, blocked: g < 1 });
      if (m.kind === 'drain') { const h = Math.min(me.max - me.hp, Math.round(d / 2)); me.hp += h; e.heal = h; }
      if (m.kind === 'burn') fo.burn = 3;
      if (m.kind === 'sap') fo.en = Math.max(0, fo.en - 2);
    }
    e.s = snap(); ev.push(e);
  }
  for (const i of order) {
    const p = s.p[i]; if (s.p.some(x => x.hp <= 0)) break;
    if (p.burn > 0) { p.burn--; const d = Math.min(5, p.hp); p.hp -= d; ev.push({ who: i, tick: d, s: snap() }); }
  }
  s.p.forEach((p, i) => { p.tired = M[i].kind === 'guard'; if (p.rage > 0) p.rage--; p.en = Math.min(MAXEN, p.en + 1); });
  s.t++;
  return { s, ev };
}
// 컴퓨터 상대: 상대가 낼 수 있는 수마다 결과를 미리 돌려 보고 고른다.
function think(st, C, i, level, rand = Math.random) {
  const j = 1 - i, mine = [0, 1, 2, 3, 4].filter(m => can(C[i], st.p[i], m)), his = [0, 1, 2, 3, 4].filter(m => can(C[j], st.p[j], m));
  if (rand() < [.8, .35, 0][level]) return mine[Math.floor(rand() * mine.length)];
  const val = s => { const a = s.p[i], b = s.p[j]; return (b.hp <= 0 ? 80 : 0) - (a.hp <= 0 ? 80 : 0) + a.hp - b.hp + a.en * 3 - b.en * 3 + a.rage * 3 - b.rage * 3 + b.burn * 4 - a.burn * 4; };
  let best = 0, bv = -1e9;
  for (const m of mine) {
    let v = 0; for (const h of his) for (let k = 0; k < 3; k++) { const mv = []; mv[i] = m; mv[j] = h; v += val(step(st, C, mv, Math.floor(rand() * 1e6)).s); }
    v = v / his.length / 3 + rand() * (level === 2 ? 5 : 18); if (v > bv) { bv = v; best = m; }
  }
  return best;
}
// 견본 상대들. 모양: e 타원, b 둥근 덩어리, p 다각형, l 선 (0~100 좌표, 왼쪽을 봄)
const K = '#1c1a2b', eye = (x, y, r = 4) => [['e', x, y, r, r * 1.2, '#ffffff'], ['e', x - r * .3, y + r * .2, r * .45, r * .55, K]];
const FOES = [
  { name: '감자대왕', type: '바위', look: '왕관을 쓴 고집 센 감자', cry: '감히 짐에게!', stats: { hp: 9, atk: 5, def: 7, spd: 3 }, skills: [{ name: '구르기', kind: 'strike' }, { name: '낮잠', kind: 'heal' }, { name: '대왕 깔아뭉개기', kind: 'heavy' }],
    art: [['l', [38, 82, 36, 96, 28, 96], 6, '#8a5a2b'], ['l', [62, 82, 64, 96, 56, 96], 6, '#8a5a2b'], ['l', [78, 58, 92, 50, 95, 40], 6, '#8a5a2b'], ['b', [30, 30, 55, 22, 78, 36, 84, 64, 68, 88, 38, 88, 18, 68, 18, 46], '#d9a05b'], ['l', [22, 60, 8, 66, 5, 76], 6, '#8a5a2b'], ['p', [30, 28, 26, 6, 40, 17, 50, 2, 59, 16, 73, 5, 72, 28, 50, 22], '#ffcf33'], ['e', 50, 19, 3, 3, '#ff4a2e'], ...eye(34, 48, 6), ...eye(54, 48, 6), ['l', [26, 37, 39, 41], 3.5, K], ['l', [61, 37, 49, 41], 3.5, K], ['b', [34, 64, 46, 60, 58, 64, 46, 72], '#7b2d26'], ['e', 70, 60, 2.5, 2, '#a8702f'], ['e', 66, 76, 3, 2, '#a8702f'], ['e', 28, 72, 2, 2, '#a8702f']] },
  { name: '선인장 검객', type: '풀', look: '밀짚모자에 장검을 든 선인장', cry: '가시 조심하시오', stats: { hp: 5, atk: 8, def: 4, spd: 7 }, skills: [{ name: '가시 찌르기', kind: 'pierce' }, { name: '회오리 베기', kind: 'strike' }, { name: '독가시', kind: 'burn' }],
    art: [['l', [30, 60, 4, 20], 4, '#dfe6f2'], ['b', [68, 44, 86, 46, 90, 30, 82, 24, 78, 38, 66, 40], '#3fa650'], ['b', [38, 30, 50, 20, 64, 30, 68, 60, 66, 90, 50, 96, 36, 90, 34, 60], '#4fbf5f'], ['l', [44, 46, 43, 86], 2, '#2c7a3b'], ['l', [58, 46, 59, 86], 2, '#2c7a3b'], ['l', [36, 66, 26, 66, 30, 58], 7, '#3fa650'], ['p', [22, 66, 36, 54, 39, 58, 25, 70], '#8a3ffc'], ['p', [14, 32, 50, 6, 88, 32, 50, 28], '#f2c14e'], ['l', [28, 28, 50, 24, 74, 28], 3, '#ff4a2e'], ...eye(42, 42, 4.5), ...eye(56, 42, 4.5), ['l', [42, 56, 50, 54, 56, 56], 3, K], ['e', 64, 20, 5, 5, '#ff7ab8']] },
  { name: '찌릿 해파리', type: '번개', look: '장화를 신은 전기 해파리', cry: '찌릿찌릿!', stats: { hp: 5, atk: 6, def: 4, spd: 9 }, skills: [{ name: '정전', kind: 'sap' }, { name: '감전', kind: 'burn' }, { name: '벼락 폭발', kind: 'heavy' }],
    art: [['l', [32, 52, 24, 66, 34, 76, 26, 88], 5, '#a55bff'], ['l', [68, 52, 78, 64, 68, 74, 78, 84], 5, '#a55bff'], ['l', [43, 54, 42, 86], 6, '#c48bff'], ['l', [58, 54, 60, 86], 6, '#c48bff'], ['b', [34, 84, 48, 84, 49, 97, 26, 97, 28, 91], '#ff4a2e'], ['b', [53, 84, 67, 84, 69, 97, 46, 97, 48, 91], '#ff4a2e'], ['b', [16, 50, 18, 26, 36, 8, 64, 8, 82, 26, 84, 50, 66, 58, 50, 52, 34, 58], '#ffe14a'], ['e', 62, 22, 7, 4, '#fff7c4'], ...eye(34, 36, 6), ...eye(54, 36, 6), ['e', 43, 47, 4, 3, '#7b2d26'], ['p', [88, 2, 78, 16, 86, 16, 80, 30, 97, 12, 89, 12], '#2b55f5']] },
  { name: '빗방울 기사', type: '물', look: '우산 방패를 든 물방울', cry: '비가 온다', stats: { hp: 7, atk: 5, def: 8, spd: 4 }, skills: [{ name: '물벼락', kind: 'strike' }, { name: '빨아들이기', kind: 'drain' }, { name: '단비', kind: 'heal' }],
    art: [['l', [46, 84, 44, 96, 36, 96], 5, '#1d4fa8'], ['l', [66, 84, 68, 96, 60, 96], 5, '#1d4fa8'], ['b', [56, 4, 64, 26, 82, 50, 80, 76, 56, 90, 34, 76, 32, 50, 48, 26], '#58b4ff'], ['b', [68, 56, 74, 62, 70, 74, 62, 78, 66, 68], '#c8e8ff'], ...eye(46, 50, 5.5), ...eye(62, 50, 5.5), ['l', [46, 66, 54, 69, 62, 65], 3, K], ['l', [34, 66, 14, 58], 5, '#1d4fa8'], ['b', [20, 24, 6, 36, 2, 56, 8, 76, 22, 88, 17, 56], '#ff4a2e'], ['l', [5, 42, 19, 44], 2.5, '#fff'], ['l', [5, 70, 19, 68], 2.5, '#fff']] },
  { name: '화산 냄비', type: '불', look: '끓어 넘치기 직전의 분노한 냄비', cry: '뚜껑 열린다!', stats: { hp: 6, atk: 9, def: 5, spd: 4 }, skills: [{ name: '열 받기', kind: 'rage' }, { name: '용암 국물', kind: 'burn' }, { name: '뚜껑 폭발', kind: 'heavy' }],
    art: [['b', [24, 40, 20, 18, 32, 26, 38, 2, 50, 20, 62, 4, 66, 24, 82, 14, 78, 42], '#ff7a1f'], ['b', [36, 42, 36, 26, 46, 30, 52, 16, 60, 32, 68, 28, 66, 42], '#ffd83d'], ['l', [34, 82, 32, 96, 24, 96], 6, '#3a3550'], ['l', [66, 82, 68, 96, 60, 96], 6, '#3a3550'], ['l', [84, 54, 96, 54, 95, 64, 84, 64], 5, '#3a3550'], ['l', [16, 54, 4, 54, 5, 64, 16, 64], 5, '#3a3550'], ['b', [16, 42, 84, 42, 84, 74, 74, 88, 26, 88, 16, 74], '#c22f2f'], ['p', [12, 38, 88, 38, 88, 46, 12, 46], '#5b5575'], ['p', [24, 52, 42, 58, 40, 68, 28, 66], '#fff'], ['p', [66, 52, 48, 58, 50, 68, 62, 66], '#fff'], ['e', 35, 62, 3, 3.5, K], ['e', 55, 62, 3, 3.5, K], ['p', [30, 75, 60, 75, 56, 82, 50, 77, 44, 82, 38, 77, 34, 82], '#fff']] },
];
if (typeof module !== 'undefined') module.exports = { norm, step, fresh, think, FOES, TYPES, KINDS };
