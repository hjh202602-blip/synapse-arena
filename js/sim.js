/* 시냅스 아레나 — 시뮬레이션 엔진
 * 화면(DOM)과 상관없는 순수 로직이다. 브라우저와 Node(테스트) 양쪽에서 돌아간다.
 * 같은 뇌 + 같은 실험이면 결과가 언제나 같다(결정론). 무작위가 필요한 곳은 시드 난수만 쓴다.
 */
(function () {
  'use strict';
  const SA = (globalThis.SA = globalThis.SA || {});

  // ---- 세계 상수 -------------------------------------------------------
  // 튜닝 가능한 상수(테스트에서 바꿔 볼 수 있게 객체로 묶었다)
  const P = {
    BODY_R: 13,
    MAX_SPEED: 110,     // 바퀴 출력 1일 때 초당 이동 거리(px)
    TURN_GAIN: 4.2,     // 바퀴 출력 차이 1당 초당 회전(rad) ≈ 최고 속도 / 바퀴 간격
    EYE_ANG: 0.8,       // 눈이 바라보는 방향(정면에서 좌우로)
    EYE_POW: 2,         // 눈의 방향 민감도(클수록 옆을 덜 본다)
    FEEL_ANG: 0.9,      // 더듬이 방향
    WHISK_ANG: 0.5,     // 수염 방향
    WHISK_LEN: 95,      // 수염 길이(몸 중심에서)
    FOOD_R: 9,
    EAT_R: 28,          // 입이 닿는 거리(몸 중심 ~ 먹이 중심)
    R_LIGHT: 250,       // 빛이 절반으로 약해지는 거리
    R_DANGER: 70,       // 위험 신호가 절반으로 약해지는 거리(가시 표면에서)
    FEEL_LEN: 1e9,      // 더듬이가 닿는 최대 거리(지금은 제한 없음)
    CHARGE_RATE: 0.25,  // 표식 위에서 초당 충전량
    CHARGE_DECAY: 0.2,  // 표식 밖에서 초당 방전량
    MARK_GAIN: 1.6,     // 표식의 밝기
    MARK_R_LIGHT: 80,   // 표식 빛이 절반으로 약해지는 거리(가까이서 확 밝아진다)
  };
  const W = 900, H = 600;
  const DT = 1 / 60;

  const SENSORS = [
    { id: 'bias',   name: '상시',     group: 'bias',   desc: '언제나 1로 켜져 있는 뉴런. 아무것도 보지 않아도 신호를 보낸다.' },
    { id: 'eyeL',   name: '왼눈',     group: 'eye',    desc: '왼쪽 앞의 빛(먹이·표식·미끼)이 가깝고 밝을수록 1에 가까워진다.' },
    { id: 'eyeR',   name: '오른눈',   group: 'eye',    desc: '오른쪽 앞의 빛이 가깝고 밝을수록 1에 가까워진다.' },
    { id: 'feelL',  name: '왼 더듬이', group: 'danger', desc: '왼쪽 가까이에 가시나 포식자가 있으면 커진다. 멀리는 못 느낀다.' },
    { id: 'feelR',  name: '오른 더듬이', group: 'danger', desc: '오른쪽 가까이에 가시나 포식자가 있으면 커진다.' },
    { id: 'whiskL', name: '왼 수염',   group: 'wall',   desc: '왼쪽 앞에 벽이 가까울수록 커진다. 수염 길이 밖은 0.' },
    { id: 'whiskR', name: '오른 수염', group: 'wall',   desc: '오른쪽 앞에 벽이 가까울수록 커진다.' },
    { id: 'inA',    name: '입력 A',   group: 'input',  desc: '진리표의 A 칸. 0(꺼짐) 아니면 1(켜짐).' },
    { id: 'inB',    name: '입력 B',   group: 'input',  desc: '진리표의 B 칸. 0(꺼짐) 아니면 1(켜짐).' },
    { id: 'inC',    name: '입력 C',   group: 'input',  desc: '진리표의 C 칸. 0(꺼짐) 아니면 1(켜짐).' },
    { id: 'inX',    name: 'x 좌표',   group: 'input',  desc: '점의 가로 위치. 왼쪽 끝 0 ~ 오른쪽 끝 1.' },
    { id: 'inY',    name: 'y 좌표',   group: 'input',  desc: '점의 세로 위치. 아래 끝 0 ~ 위 끝 1.' },
    { id: 'inD',    name: '입력 D',   group: 'input',  desc: '진리표의 D 칸. 0(꺼짐) 아니면 1(켜짐).' },
    { id: 'mem1',   name: '기억 1',   group: 'memory', desc: '히든 1이 바로 전 칸(한 순간 전)에 낸 값. 뇌가 자기 생각을 다음 순간의 자신에게 돌려보내는 되먹임이다.' },
    { id: 'mem2',   name: '기억 2',   group: 'memory', desc: '히든 2가 바로 전 칸에 낸 값.' },
    { id: 'memO',   name: '출력 기억', group: 'memory', desc: '출력이 바로 전 칸에 낸 값. 출력이 자기 자신에게 되돌아온다.' },
  ];
  const MOTORS = [
    { id: 'motorL', name: '왼바퀴', desc: '값이 클수록 왼쪽 바퀴가 빨리 돈다. 왼쪽이 더 빠르면 오른쪽으로 돈다.' },
    { id: 'motorR', name: '오른바퀴', desc: '값이 클수록 오른쪽 바퀴가 빨리 돈다. 오른쪽이 더 빠르면 왼쪽으로 돈다.' },
    { id: 'out', name: '출력', desc: '뇌의 답. 0.5 이상이면 1(켜짐), 0.5 아래면 0(꺼짐)으로 읽는다.' },
    { id: 'out2', name: '출력 2', desc: '두 번째 답. 읽는 법은 출력과 같다.' },
    { id: 'out3', name: '출력 3', desc: '세 번째 답. 읽는 법은 출력과 같다.' },
    { id: 'out4', name: '출력 4', desc: '네 번째 답. 읽는 법은 출력과 같다.' },
  ];
  const OUT_IDS = ['out', 'out2', 'out3', 'out4'];
  const SENSOR_IDS = SENSORS.map((s) => s.id);
  const MAX_SYNAPSE_W = 3;
  // 바퀴 뉴런은 1을 넘을 수 있다. 실제 속도는 두 바퀴의 비율을 지킨 채 최고 속도(1)에 맞춘다.
  const MOTOR_MAX = 3;

  // ---- 작은 도구들 -----------------------------------------------------
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function angDiff(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  }
  // 문자열 시드로 만드는 난수(mulberry32)
  function makeRng(seed) {
    let h = 1779033703 ^ String(seed).length;
    for (const ch of String(seed)) {
      h = Math.imul(h ^ ch.charCodeAt(0), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    let a = h >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- 뇌 ---------------------------------------------------------------
  // brain = { hidden: [{id, x, y}], synapses: [{from, to, w}], fn: {뉴런 id: 함수 이름} }
  // 함수를 정하지 않은 뉴런은 기본값: 들어온 신호의 합을 0~1로 자른다(바퀴는 0~3).
  // 활성화 함수와 논리 게이트. kind: 'act' = 합에 함수를 씌움, 'gate' = 들어온 신호마다 켜짐(≥0.5)을 봄
  const FUNCS = {
    clamp:   { name: '0~1 자르기', short: '',     kind: 'act',  desc: '기본 함수. 들어온 합이 0보다 작으면 0, 1보다 크면 1로 자른다.' },
    relu:    { name: 'ReLU',       short: 'ReLU', kind: 'act',  desc: '0보다 작으면 0, 크면 그대로 보낸다(최대 10). 요즘 신경망에서 가장 많이 쓰는 함수다.' },
    linear:  { name: '선형',        short: '선형',  kind: 'act',  desc: '합을 그대로 보낸다(-10~10). 선형 뉴런만 여러 층 쌓으면 결국 층 하나와 같아진다.' },
    step:    { name: '계단',        short: '계단',  kind: 'act',  desc: '합이 0.5 이상이면 1, 아니면 0. 1958년 처음 퍼셉트론이 쓴 함수다.' },
    sigmoid: { name: '시그모이드',   short: 'σ',    kind: 'act',  desc: '어떤 합이든 0~1 사이의 부드러운 S자 곡선으로 바꾼다. 합이 0이면 0.5다.' },
    tanh:    { name: 'tanh',       short: 'tanh', kind: 'act',  desc: '-1~1 사이의 S자 곡선. 시그모이드와 비슷하지만 음수도 낼 수 있다.' },
    and:     { name: 'AND 게이트',  short: 'AND',  kind: 'gate', desc: '들어온 신호(보낸 값 × 가중치)가 모두 0.5 이상이면 1, 아니면 0.' },
    or:      { name: 'OR 게이트',   short: 'OR',   kind: 'gate', desc: '들어온 신호 중 하나라도 0.5 이상이면 1.' },
    not:     { name: 'NOT 게이트',  short: 'NOT',  kind: 'gate', desc: '들어온 신호가 하나도 0.5 이상이 아니면 1. 신호가 켜지면 0.' },
    xor:     { name: 'XOR 게이트',  short: 'XOR',  kind: 'gate', desc: '0.5 이상인 신호가 홀수 개면 1.' },
    mul:     { name: '곱(×)',       short: '×',    kind: 'act',  desc: '들어온 신호(보낸 값 × 가중치)를 모두 곱한다. 하나라도 0이면 0이 되므로 신호를 통과시키거나 막는 "문(게이트)"이 된다.' },
    softmax: { name: '소프트맥스',   short: 'soft', kind: 'group', desc: '소프트맥스로 정한 뉴런끼리 값을 나눠 가져서 합이 1이 된다(확률처럼). 바퀴 두 개에 쓰면 속도를 나눠 가진다.' },
  };
  const FUNC_IDS = Object.keys(FUNCS);
  function applyFn(fn, sum, list, act, isMotor) {
    switch (fn) {
      case 'relu': return sum < 0 ? 0 : sum > 10 ? 10 : sum;
      case 'linear': return sum < -10 ? -10 : sum > 10 ? 10 : sum;
      case 'step': return sum >= 0.5 ? 1 : 0;
      case 'sigmoid': return 1 / (1 + Math.exp(-sum));
      case 'tanh': return Math.tanh(sum);
      case 'and': case 'or': case 'not': case 'xor': {
        let on = 0;
        for (let k = 0; k < list.length; k++) if (act[list[k][0]] * list[k][1] >= 0.5) on++;
        if (fn === 'and') return list.length && on === list.length ? 1 : 0;
        if (fn === 'or') return on > 0 ? 1 : 0;
        if (fn === 'not') return on === 0 ? 1 : 0;
        return on % 2;
      }
      case 'mul': {
        if (!list.length) return 0;
        let p = 1;
        for (let k = 0; k < list.length; k++) p *= act[list[k][0]] * list[k][1];
        return p < -10 ? -10 : p > 10 ? 10 : p;
      }
      default: { const hi = isMotor ? MOTOR_MAX : 1; return sum < 0 ? 0 : sum > hi ? hi : sum; }
    }
  }
  function compileBrain(brain) {
    const hidden = (brain && brain.hidden ? brain.hidden : []).map((h) => h.id);
    const outs = hidden.concat(['motorL', 'motorR'], OUT_IDS);
    const fnMap = Object.create(null);
    for (const id of outs) { const f = brain && brain.fn && brain.fn[id]; fnMap[id] = FUNCS[f] ? f : 'clamp'; }
    const soft = outs.filter((id) => fnMap[id] === 'softmax');
    const act = Object.create(null);
    for (const id of SENSOR_IDS) act[id] = 0;
    for (const id of outs) act[id] = 0;
    const inc = Object.create(null);
    for (const id of outs) inc[id] = [];
    const sources = new Set(SENSOR_IDS.concat(hidden));
    for (const s of (brain && brain.synapses) || []) {
      if (!sources.has(s.from) || !inc[s.to] || s.from === s.to) continue;
      const w = clamp(Number(s.w) || 0, -MAX_SYNAPSE_W, MAX_SYNAPSE_W);
      inc[s.to].push([s.from, w]);
    }
    const next = Object.create(null);
    const sums = Object.create(null);
    return {
      act,
      step(inputs) {
        for (const id of SENSOR_IDS) act[id] = inputs[id] || 0;
        // 4번 되풀이해서 층이 여러 겹이어도 한 틱 안에 신호가 끝까지 닿게 한다
        for (let it = 0; it < 4; it++) {
          for (const id of outs) {
            let sum = 0;
            const list = inc[id];
            for (let k = 0; k < list.length; k++) sum += act[list[k][0]] * list[k][1];
            sums[id] = sum;
            next[id] = fnMap[id] === 'softmax' ? 0 : applyFn(fnMap[id], sum, list, act, id === 'motorL' || id === 'motorR');
          }
          if (soft.length) {
            let m = -Infinity;
            for (const id of soft) m = Math.max(m, sums[id]);
            let z = 0;
            for (const id of soft) z += Math.exp(sums[id] - m);
            for (const id of soft) next[id] = Math.exp(sums[id] - m) / z;
          }
          for (const id of outs) act[id] = next[id];
        }
      },
    };
  }

  // 좌우를 뒤집은 뇌(거울 속의 나)
  function mirrorBrain(brain) {
    const swap = (id) => {
      if (/L$/.test(id) && (SENSOR_IDS.includes(id) || id === 'motorL')) return id.slice(0, -1) + 'R';
      if (/R$/.test(id) && (SENSOR_IDS.includes(id) || id === 'motorR')) return id.slice(0, -1) + 'L';
      return id;
    };
    return {
      hidden: (brain.hidden || []).map((h) => ({ id: h.id, x: h.x, y: 1 - h.y })),
      synapses: (brain.synapses || []).map((s) => ({ from: swap(s.from), to: swap(s.to), w: s.w })),
      fn: Object.fromEntries(Object.entries(brain.fn || {}).map(([k, v]) => [swap(k), v])),
    };
  }

  // ---- 세계 만들기 --------------------------------------------------------
  function createWorld(cfg, brains) {
    const w = {
      cfg, t: 0, steps: 0, status: 'running', reason: '', winner: null,
      rng: makeRng(cfg.seed || cfg.id || 'seed'),
      allow: new Set(cfg.sensors || SENSOR_IDS),
      lightR: cfg.lightR || P.R_LIGHT,
      walls: (cfg.walls || []).map(([x, y, ww, hh]) => ({ x, y, w: ww, h: hh })),
      hazards: (cfg.hazards || []).map(([x, y, r]) => ({ x, y, r })),
      marks: (cfg.marks || []).map(([x, y, r]) => ({ x, y, r, charge: 0, done: false })),
      decoys: (cfg.decoys || []).map(([x, y, g]) => ({ x, y, g: g || 1.4 })),
      foods: [],
      foodQueue: (cfg.foodQueue || []).map((p) => p.slice()),
      foodTotal: 0,
      predators: (cfg.predators || []).map((p) => Object.assign({}, p, { x0: p.x, y0: p.y, a: p.a || 0, a0: p.a || 0, wp: 0, mode: 'patrol' })),
      creatures: [],
      events: [],
    };
    for (const f of cfg.foods || []) addFood(w, f[0], f[1]);
    if (!w.foods.length && w.foodQueue.length) spawnQueued(w);
    const starts = cfg.starts || [cfg.start];
    brains.forEach((b, i) => {
      const s = starts[i % starts.length];
      w.creatures.push({
        i, x: s.x, y: s.y, a: s.a, sx: s.x, sy: s.y, sa: s.a,
        brain: compileBrain(b), inputs: {}, vl: 0, vr: 0, eaten: 0, dist: 0, hits: 0, stun: 0, trail: [],
      });
    });
    return w;
  }

  function addFood(w, x, y) {
    w.foods.push({ x, y, born: w.t });
    w.foodTotal++;
  }
  function spawnQueued(w) {
    const p = w.foodQueue.shift();
    if (p) addFood(w, p[0], p[1]);
  }
  // 대결·연구실용: 먹이가 줄면 점대칭 위치에 한 쌍씩 새로 생긴다(공평하게)
  function spawnPair(w) {
    const margin = 50;
    for (let tries = 0; tries < 40; tries++) {
      const x = margin + w.rng() * (W - 2 * margin);
      const y = margin + w.rng() * (H - 2 * margin);
      const mx = W - x, my = H - y;
      if (Math.hypot(x - mx, y - my) < 80) continue;
      if (!spotFree(w, x, y) || !spotFree(w, mx, my)) continue;
      addFood(w, x, y);
      addFood(w, mx, my);
      return true;
    }
    return false;
  }
  function spotFree(w, x, y) {
    for (const r of w.walls) if (circleRectDist(x, y, r) < 28) return false;
    for (const h of w.hazards) if (Math.hypot(x - h.x, y - h.y) < h.r + 40) return false;
    for (const c of w.creatures) if (Math.hypot(x - c.x, y - c.y) < 90) return false;
    for (const f of w.foods) if (Math.hypot(x - f.x, y - f.y) < 60) return false;
    return true;
  }

  // ---- 감각 ---------------------------------------------------------------
  function lurePos(p) { return { x: p.x + Math.cos(p.a) * p.lure, y: p.y + Math.sin(p.a) * p.lure }; }

  function lightSources(w) {
    const L = [];
    const R = w.lightR;
    for (const f of w.foods) L.push(f.x, f.y, 1, R);
    for (const m of w.marks) if (!m.done) L.push(m.x, m.y, P.MARK_GAIN, P.MARK_R_LIGHT);
    for (const d of w.decoys) L.push(d.x, d.y, d.g, R);
    for (const p of w.predators) { const lp = lurePos(p); L.push(lp.x, lp.y, p.lureGain || 1.35, R); }
    return L;
  }
  function dangerSources(w) {
    const D = [];
    for (const h of w.hazards) D.push(h.x, h.y, h.r);
    for (const p of w.predators) D.push(p.x, p.y, p.r);
    return D;
  }

  function eyeValue(w, c, axis, L) {
    let best = 0;
    for (let k = 0; k < L.length; k += 4) {
      const dx = L[k] - c.x, dy = L[k + 1] - c.y;
      const d = Math.hypot(dx, dy) / L[k + 3];
      const dir = Math.pow((1 + Math.cos(angDiff(Math.atan2(dy, dx), axis))) / 2, P.EYE_POW);
      const v = (L[k + 2] * dir) / (1 + d * d);
      if (v > best) best = v;
    }
    return best > 1 ? 1 : best;
  }
  function feelValue(c, axis, D) {
    let best = 0;
    for (let k = 0; k < D.length; k += 3) {
      const dx = D[k] - c.x, dy = D[k + 1] - c.y;
      const d = Math.max(0, Math.hypot(dx, dy) - D[k + 2] - P.BODY_R);
      const dir = (1 + Math.cos(angDiff(Math.atan2(dy, dx), axis))) / 2;
      if (d >= P.FEEL_LEN) continue;
      // 가까울수록 세지고, 더듬이 길이(FEEL_LEN) 밖은 0
      const q = d / P.R_DANGER, qe = P.FEEL_LEN / P.R_DANGER;
      const tail = 1 / (1 + qe * qe);
      const v = (dir * (1 / (1 + q * q) - tail)) / (1 - tail);
      if (v > best) best = v;
    }
    return best > 1 ? 1 : best;
  }
  function rayRect(x, y, dx, dy, r) {
    let tmin = -Infinity, tmax = Infinity;
    if (Math.abs(dx) < 1e-9) { if (x < r.x || x > r.x + r.w) return null; }
    else {
      let t1 = (r.x - x) / dx, t2 = (r.x + r.w - x) / dx;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    }
    if (Math.abs(dy) < 1e-9) { if (y < r.y || y > r.y + r.h) return null; }
    else {
      let t1 = (r.y - y) / dy, t2 = (r.y + r.h - y) / dy;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    }
    if (tmax < Math.max(tmin, 0)) return null;
    return tmin >= 0 ? tmin : 0;
  }
  function rayDist(w, x, y, ang, maxLen) {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    let t = maxLen;
    if (dx > 1e-9) t = Math.min(t, (W - x) / dx); else if (dx < -1e-9) t = Math.min(t, -x / dx);
    if (dy > 1e-9) t = Math.min(t, (H - y) / dy); else if (dy < -1e-9) t = Math.min(t, -y / dy);
    for (const r of w.walls) {
      const hit = rayRect(x, y, dx, dy, r);
      if (hit !== null && hit < t) t = hit;
    }
    return Math.max(0, t);
  }
  function whiskValue(w, c, axis) {
    const d = rayDist(w, c.x, c.y, axis, P.WHISK_LEN);
    return clamp(1 - (d - P.BODY_R) / (P.WHISK_LEN - P.BODY_R), 0, 1);
  }

  function sense(w, c) {
    const inp = c.inputs;
    const L = lightSources(w), D = dangerSources(w);
    inp.bias = 1;
    inp.eyeL = eyeValue(w, c, c.a - P.EYE_ANG, L);
    inp.eyeR = eyeValue(w, c, c.a + P.EYE_ANG, L);
    inp.feelL = feelValue(c, c.a - P.FEEL_ANG, D);
    inp.feelR = feelValue(c, c.a + P.FEEL_ANG, D);
    inp.whiskL = whiskValue(w, c, c.a - P.WHISK_ANG);
    inp.whiskR = whiskValue(w, c, c.a + P.WHISK_ANG);
    for (const id of SENSOR_IDS) if (!w.allow.has(id)) inp[id] = 0;
    return inp;
  }

  // ---- 충돌 ---------------------------------------------------------------
  function circleRectDist(x, y, r) {
    const cx = clamp(x, r.x, r.x + r.w), cy = clamp(y, r.y, r.y + r.h);
    return Math.hypot(x - cx, y - cy);
  }
  // 벽 밖으로 밀어내고, 부딪힌 면의 바깥쪽 방향(법선)을 합쳐서 돌려준다
  const _n = { x: 0, y: 0, hit: false };
  function pushOut(o, rad, w) {
    _n.x = 0; _n.y = 0; _n.hit = false; _n.edge = false;
    for (const r of w.walls) {
      const cx = clamp(o.x, r.x, r.x + r.w), cy = clamp(o.y, r.y, r.y + r.h);
      const dx = o.x - cx, dy = o.y - cy;
      const d = Math.hypot(dx, dy);
      if (d >= rad) continue;
      _n.hit = true;
      if (d > 1e-6) { o.x = cx + (dx / d) * rad; o.y = cy + (dy / d) * rad; _n.x += dx / d; _n.y += dy / d; }
      else {
        // 중심이 벽 안에 들어간 경우: 가장 가까운 면으로 밀어낸다
        const left = o.x - r.x, right = r.x + r.w - o.x, top = o.y - r.y, bottom = r.y + r.h - o.y;
        const m = Math.min(left, right, top, bottom);
        if (m === left) { o.x = r.x - rad; _n.x -= 1; } else if (m === right) { o.x = r.x + r.w + rad; _n.x += 1; }
        else if (m === top) { o.y = r.y - rad; _n.y -= 1; } else { o.y = r.y + r.h + rad; _n.y += 1; }
      }
    }
    // 바깥 수조 벽(유리)은 미끄럽다: 법선은 이것만 모은다. 안쪽 바위벽은 미끄러지지 않는다.
    let ex = 0, ey = 0;
    if (o.x < rad) { o.x = rad; ex += 1; } else if (o.x > W - rad) { o.x = W - rad; ex -= 1; }
    if (o.y < rad) { o.y = rad; ey += 1; } else if (o.y > H - rad) { o.y = H - rad; ey -= 1; }
    if (ex || ey) { _n.hit = true; _n.edge = true; _n.ex = ex; _n.ey = ey; }
    return _n;
  }
  // 벽에 박히면 몸이 벽을 따라 미끄러지도록 머리 방향을 벽과 나란하게 돌린다
  function slideAlong(c, n) {
    const len = Math.hypot(n.x, n.y);
    if (len < 1e-9) return;
    const nx = n.x / len, ny = n.y / len;
    const dx = Math.cos(c.a), dy = Math.sin(c.a);
    const dot = dx * nx + dy * ny;
    if (dot >= 0) return;
    let tx = dx - dot * nx, ty = dy - dot * ny;
    if (Math.hypot(tx, ty) < 1e-3) { tx = -ny; ty = nx; }
    c.a = Math.atan2(ty, tx);
  }

  // ---- 포식자(아귀) ----------------------------------------------------------
  function movePredator(w, p) {
    let target = null, best = Infinity;
    for (const c of w.creatures) {
      if (c.stun > 0) continue;
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < best) { best = d; target = c; }
    }
    let tx, ty, speed;
    if (target && best < p.sense) { p.mode = 'chase'; tx = target.x; ty = target.y; speed = p.chase; }
    else {
      p.mode = 'patrol';
      const wp = p.path[p.wp];
      tx = wp[0]; ty = wp[1]; speed = p.patrol;
      if (Math.hypot(tx - p.x, ty - p.y) < 14) p.wp = (p.wp + 1) % p.path.length;
    }
    const want = Math.atan2(ty - p.y, tx - p.x);
    const maxTurn = p.turn * DT;
    p.a += clamp(angDiff(want, p.a), -maxTurn, maxTurn);
    p.x += Math.cos(p.a) * speed * DT;
    p.y += Math.sin(p.a) * speed * DT;
    pushOut(p, p.r, w);
  }

  // ---- 한 틱 -----------------------------------------------------------------
  function hit(w, c, kind) {
    const mode = w.cfg.hazardMode || 'fail';
    w.events.push({ type: 'hit', kind, x: c.x, y: c.y, i: c.i });
    if (mode === 'fail') {
      finish(w, 'fail', kind === 'predator' ? '아귀에게 잡아먹혔어요' : '가시에 찔렸어요');
      return;
    }
    if (mode === 'count') {
      // 보상 실험용: 찔린 횟수만 세고 그 자리에서 계속 간다(시간 손해가 없어서 벌점이 없으면 가시를 신경 쓰지 않는다)
      c.hits++;
      c.hitCool = 0.8;
      return;
    }
    // 'stun': 출발점으로 돌아가 1초 동안 멈춘다
    c.hits++;
    c.x = c.sx; c.y = c.sy; c.a = c.sa; c.stun = 1;
    c.trail.length = 0;
    if (kind === 'predator') for (const p of w.predators) { p.x = p.x0; p.y = p.y0; p.a = p.a0; p.wp = 0; }
  }

  function step(w) {
    if (w.status !== 'running') return;
    w.t += DT;
    w.steps++;
    for (const p of w.predators) movePredator(w, p);
    for (const c of w.creatures) {
      sense(w, c);
      c.brain.step(c.inputs);
      if (c.stun > 0) { c.stun -= DT; continue; }
      let vl = Math.max(0, c.brain.act.motorL), vr = Math.max(0, c.brain.act.motorR); // 바퀴는 뒤로 돌지 않는다
      const top = vl > vr ? vl : vr;
      if (top > 1) { vl /= top; vr /= top; }
      c.vl = vl; c.vr = vr;
      const v = ((vl + vr) / 2) * P.MAX_SPEED;
      c.a += (vl - vr) * P.TURN_GAIN * DT;
      if (c.a > Math.PI) c.a -= 2 * Math.PI; else if (c.a < -Math.PI) c.a += 2 * Math.PI;
      const ox = c.x, oy = c.y;
      c.x += Math.cos(c.a) * v * DT;
      c.y += Math.sin(c.a) * v * DT;
      const n = pushOut(c, P.BODY_R, w);
      if (n.hit) c.bump = (c.bump || 0) + 1;
      if (n.edge) slideAlong(c, { x: n.ex, y: n.ey });
      c.dist += Math.hypot(c.x - ox, c.y - oy);
      if (w.steps % 5 === 0) { c.trail.push(c.x, c.y); if (c.trail.length > 240) c.trail.splice(0, 2); }

      for (let k = w.foods.length - 1; k >= 0; k--) {
        const f = w.foods[k];
        if (Math.hypot(f.x - c.x, f.y - c.y) < P.EAT_R) {
          w.foods.splice(k, 1);
          c.eaten++;
          w.events.push({ type: 'eat', x: f.x, y: f.y, i: c.i });
          if (w.foodQueue.length) spawnQueued(w);
          else if (w.cfg.respawn && w.foods.length <= (w.cfg.respawn.min || 2)) spawnPair(w);
        }
      }
      for (const m of w.marks) {
        if (m.done) continue;
        const inside = Math.hypot(m.x - c.x, m.y - c.y) < m.r;
        m.charge = clamp(m.charge + (inside ? P.CHARGE_RATE : -P.CHARGE_DECAY) * DT, 0, 1);
        if (m.charge >= 1) { m.done = true; w.events.push({ type: 'charged', x: m.x, y: m.y, i: c.i }); }
      }
      if (c.hitCool > 0) c.hitCool -= DT;
      else for (const h of w.hazards) {
        if (Math.hypot(h.x - c.x, h.y - c.y) < h.r + P.BODY_R * 0.8) { hit(w, c, 'hazard'); break; }
      }
      if (w.status !== 'running') return;
      for (const p of w.predators) {
        if (Math.hypot(p.x - c.x, p.y - c.y) < p.r + P.BODY_R * 0.8) { hit(w, c, 'predator'); break; }
      }
      if (w.status !== 'running') return;
    }
    checkGoal(w);
  }

  function finish(w, status, reason) {
    if (w.status !== 'running') return;
    w.status = status;
    w.reason = reason || '';
    w.events.push({ type: 'finish', status });
  }

  function checkGoal(w) {
    const g = w.cfg.goal || { type: 'free' };
    const c = w.creatures[0];
    if (g.type === 'eat' && c.eaten >= g.n) return finish(w, 'success');
    if (g.type === 'charge' && w.marks.length && w.marks.every((m) => m.done)) return finish(w, 'success');
    if (w.t >= w.cfg.timeLimit - 1e-9) {
      if (g.type === 'versus') {
        const [a, b] = w.creatures;
        w.winner = a.eaten > b.eaten ? 0 : b.eaten > a.eaten ? 1 : -1;
        return finish(w, 'done');
      }
      if (g.type === 'free') return finish(w, 'done');
      return finish(w, 'fail', '시간이 다 됐어요');
    }
  }

  // 화면 없이 끝까지 돌려 본다(테스트·대결 미리 계산용)
  function runHeadless(cfg, brains, maxSeconds) {
    const w = createWorld(cfg, brains);
    const limit = Math.ceil((maxSeconds || cfg.timeLimit + 1) / DT);
    for (let i = 0; i < limit && w.status === 'running'; i++) { step(w); w.events.length = 0; }
    return w;
  }

  // ---- 강화학습: 사람이 정한 보상으로 시행착오 학습 --------------------------------
  // 보상 = Σ (사건 점수 × 사건 횟수). 사건은 아래 6가지. 점수는 실험 화면에서 사람이 정한다.
  const REWARD_EVENTS = {
    eat:   { name: '먹이를 먹으면',      unit: '1개마다',   desc: '먹이를 하나 먹을 때마다.' },
    near:  { name: '먹이에 가까워지면',  unit: '100px마다', desc: '가장 가까운 먹이와의 거리가 100px 줄어들 때마다.' },
    hit:   { name: '가시에 찔리면',      unit: '1번마다',   desc: '가시에 닿아 출발점으로 돌아갈 때마다.' },
    move:  { name: '움직이면',          unit: '100px마다', desc: '어느 쪽으로든 100px 움직일 때마다.' },
    bump:  { name: '벽에 부딪히면',      unit: '1번마다',   desc: '벽이나 수조 가장자리에 새로 닿을 때마다.' },
    alive: { name: '시간이 지나면',      unit: '1초마다',   desc: '1초가 지날 때마다(그냥 살아 있기만 해도).' },
  };
  // 학습하는 뇌의 모양: 쓸 수 있는 감각 → 두 바퀴, 모두 잇는다. theta는 그 가중치들.
  function rlPairs(sensors) {
    const out = [];
    for (const sId of sensors) for (const m of ['motorL', 'motorR']) out.push([sId, m]);
    return out;
  }
  function rlBrain(sensors, theta) {
    return { hidden: [], synapses: rlPairs(sensors).map(([from, to], k) => ({ from, to, w: Math.round((theta[k] || 0) * 100) / 100 })) };
  }
  function nearestFoodDist(w, c) {
    let best = null;
    for (const f of w.foods) { const d = Math.hypot(f.x - c.x, f.y - c.y); if (best === null || d < best) best = d; }
    return best;
  }
  // 한 판 돌려서 사건 횟수와 보상을 센다. objective=true면 진짜 목표(먹이 n개)로 끝낸다.
  function runEpisode(cfg, brain, rw, objective) {
    const ecfg = Object.assign({}, cfg, { hazardMode: 'count', goal: objective ? cfg.goal : { type: 'free' } });
    const w = createWorld(ecfg, [brain]);
    const c = w.creatures[0];
    let near = 0, bumps = 0, lastBump = 0, touching = false, prevD = nearestFoodDist(w, c), prevEat = 0;
    const limit = Math.ceil(cfg.timeLimit / DT);
    for (let i = 0; i < limit && w.status === 'running'; i++) {
      step(w);
      w.events.length = 0;
      const d = nearestFoodDist(w, c);
      if (c.eaten !== prevEat || c.stun > 0) { prevD = d; prevEat = c.eaten; }
      else if (d !== null && prevD !== null) { if (d < prevD) near += prevD - d; prevD = d; }
      const b = c.bump || 0, now = b > lastBump;
      if (now && !touching) bumps++;
      touching = now; lastBump = b;
    }
    const stats = { eat: c.eaten, near: near / 100, hit: c.hits, move: c.dist / 100, bump: bumps, alive: w.t };
    let reward = 0;
    for (const k in rw) reward += (rw[k] || 0) * (stats[k] || 0);
    return { reward, stats, world: w };
  }
  function objectiveOk(cfg, ep) {
    return ep.world.status === 'success' && (cfg.maxHits == null || ep.stats.hit <= cfg.maxHits);
  }
  // 시행착오 1세대: 지금 뇌를 조금씩 흔든 후보 K개를 시험해서, 보상이 더 큰 것이 있으면 바꾼다.
  // 학습할 뇌 만들기: 정해 둔 모양(rlTemplate: 사람이 이은 선)이 있으면 그 선들의 가중치만 학습하고,
  // 없으면 감각 → 두 바퀴를 모두 이은 모양을 쓴다.
  function rlBuild(cfg, theta) {
    if (!cfg.rlTemplate) return rlBrain(cfg.sensors, theta);
    const t = cfg.rlTemplate;
    const b = { hidden: (t.hidden || []).map((h) => Object.assign({}, h)), synapses: t.synapses.map((x, k) => ({ from: x.from, to: x.to, w: Math.round((theta[k] || 0) * 100) / 100 })) };
    if (t.fn) b.fn = Object.assign({}, t.fn);
    return b;
  }
  function rlInit(cfg) {
    if (cfg.rlTemplate) return { theta: cfg.rlTemplate.synapses.map((x) => Number(x.w) || 0), bestR: null, gen: 0, history: [], seed: cfg.id };
    const n = rlPairs(cfg.sensors).length;
    return { theta: new Array(n).fill(0), bestR: null, gen: 0, history: [], seed: cfg.id };
  }
  // 후보 하나를 출발 방향 두 개로 시험해 평균 보상을 낸다(한 번의 운에 덜 휘둘리게)
  function rlScore(cfg, theta, rw) {
    const brain = rlBuild(cfg, theta);
    let sum = 0;
    for (const da of [-0.25, 0.25]) {
      const c2 = Object.assign({}, cfg, { start: Object.assign({}, cfg.start, { a: cfg.start.a + da }) });
      sum += runEpisode(c2, brain, rw).reward;
    }
    return sum / 2;
  }
  function rlGeneration(cfg, st, rw, sigma) {
    const K = cfg.children || 6;
    if (st.bestR === null) st.bestR = rlScore(cfg, st.theta, rw);
    const rng = makeRng(st.seed + ':' + st.gen + ':' + sigma);
    let bestR = st.bestR, bestT = st.theta, improved = false;
    for (let k = 0; k < K; k++) {
      const cand = st.theta.map((v) => {
        const u = Math.max(1e-9, rng()), v2 = rng();
        const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v2);
        return clamp(v + sigma * z, -MAX_SYNAPSE_W, MAX_SYNAPSE_W);
      });
      const r = rlScore(cfg, cand, rw);
      if (r > bestR + 1e-9) { bestR = r; bestT = cand; improved = true; }
    }
    st.theta = bestT; st.bestR = bestR; st.gen++;
    st.history.push(bestR);
    return improved;
  }

  // ---- 그림을 보는 뇌(합성곱) -----------------------------------------------------
  // 그림 = 문자열 줄 목록('#' = 켜진 칸). 필터 = 3×3 가중치 9개(w) + 편향(b).
  // 특징 맵의 한 칸 = 필터를 그림 위 3×3 자리에 겹쳐 놓고 (칸 값 × 가중치)를 모두 더한 값 + 편향, 0~1로 자른다.
  function parseImg(rows) {
    const h = rows.length, w = rows[0].length, px = [];
    for (const r of rows) for (const ch of r) px.push(ch === '#' ? 1 : 0);
    return { w, h, px };
  }
  function convMap(img, f) {
    const mw = img.w - 2, mh = img.h - 2, vals = [];
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      let sum = f.b || 0;
      for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) sum += img.px[(y + dy) * img.w + (x + dx)] * (f.w[dy * 3 + dx] || 0);
      vals.push(clamp(sum, 0, 1));
    }
    return { w: mw, h: mh, vals };
  }
  const maxPool = (map) => map.vals.reduce((m, v) => (v > m ? v : m), 0);
  // 실험 한 판 채점. mode 'map': 특징 맵의 켜짐/꺼짐이 목표와 같아야 함. mode 'class': 풀링 → 출력이 정답과 같아야 함.
  function evalVision(cfg, design) {
    const imgs = cfg.images.map(parseImg);
    const items = imgs.map((img, k) => {
      if (cfg.mode === 'class') {
        const maps = design.filters.map((f) => convMap(img, f));
        const pools = maps.map(maxPool);
        const o = design.out || { w: [], b: 0 };
        const y = clamp(pools.reduce((a, v, i) => a + v * (o.w[i] || 0), o.b || 0), 0, 1);
        return { img, maps, pools, y, ok: (y >= 0.5 ? 1 : 0) === cfg.labels[k] };
      }
      const map = convMap(img, design.filters[0]);
      const target = convMap(img, cfg.reference.filters[0]).vals.map((v) => (v >= 0.5 ? 1 : 0));
      const ok = map.vals.every((v, i) => (v >= 0.5 ? 1 : 0) === target[i]);
      return { img, maps: [map], target, ok };
    });
    return { items, ok: items.every((it) => it.ok) };
  }
  function visionStats(design) {
    const ws = [].concat(...design.filters.map((f) => f.w));
    return { cells: ws.filter((v) => v).length, unitFilter: ws.every((v) => v === 0 || Math.abs(v) === 1) };
  }

  // 별 조건 계산: [성공, 조건2, 조건3]
  function evalStars(stage, world, brain) {
    const ok = world.status === 'success';
    const res = [ok];
    for (const cond of stage.stars || []) res.push(ok && checkCond(cond, world, brain));
    return res;
  }
  // 실제로 "거쳐 간" 히든 뉴런 수: 들어오는 선과 나가는 선이 모두 있는 것만 센다
  // 기억 실험에서는 히든 뉴런의 값이 기억 뉴런(되먹임)으로 나가는 것도 "나가는 선"으로 친다
  function usedHidden(brain) {
    const syn = brain.synapses || [];
    const outOf = (id) => syn.some((s) => s.from === id || (MEM_SRC_OF[s.from] === id));
    return (brain.hidden || []).filter((h) => syn.some((s) => s.to === h.id) && outOf(h.id)).length;
  }
  const MEM_SRC_OF = { mem1: 'h1', mem2: 'h2' };
  function checkCond(cond, world, brain) {
    const syn = (brain.synapses || []).length, hid = usedHidden(brain);
    if (cond.type === 'synapses') return syn <= cond.max;
    if (cond.type === 'time') return world.t <= cond.max + 1e-9;
    if (cond.type === 'hidden') return hid >= cond.min;
    if (cond.type === 'noHidden') return hid === 0;
    if (cond.type === 'epochs') return world.epochs <= cond.max;
    if (cond.type === 'epochsAtLeast') return world.epochs >= cond.min;
    if (cond.type === 'rates') return (world.rates || 0) >= cond.min;
    if (cond.type === 'unitWeights') return (brain.synapses || []).every((s) => Math.abs(Math.abs(s.w) - 1) < 1e-9);
    if (cond.type === 'gens') return world.gens <= cond.max;
    if (cond.type === 'rules') return (world.rules || 0) <= cond.max;
    if (cond.type === 'testAcc') return (world.testAcc || 0) >= cond.min - 1e-9;
    if (cond.type === 'cells') return (world.cells || 0) <= cond.max;
    if (cond.type === 'unitFilter') return !!world.unitFilter;
    if (cond.type === 'inertia') return world.inertia != null && world.inertia <= cond.max + 1e-9;
    if (cond.type === 'kmSteps') return (world.steps || 0) <= cond.max;
    if (cond.type === 'kTried') return (world.kTried || 0) >= cond.min;
    if (cond.type === 'steps') return (world.steps || 0) <= cond.max;
    if (cond.type === 'sweeps') return (world.sweeps || 0) <= cond.max;
    if (cond.type === 'episodes') return (world.episodes || 0) <= cond.max;
    if (cond.type === 'gammaMax') return world.gamma != null && world.gamma <= cond.max + 1e-9;
    if (cond.type === 'confidence') return (world.confidence || 0) >= cond.min - 1e-9;
    if (cond.type === 'optimizer') return world.opt === cond.opt;
    if (cond.type === 'startFixed') return !world.startMoved;
    if (cond.type === 'dataPoints') return (world.dataPoints || 0) <= cond.max;
    if (cond.type === 'badFlips') return (world.badFlips || 0) <= cond.max;
    if (cond.type === 'allFixed') return !!world.allFixed;
    if (cond.type === 'sizesTried') return (world.sizesTried || 0) >= cond.min;
    if (cond.type === 'dataSize') return (world.dataSize || 0) <= cond.max;
    if (cond.type === 'runs') return (world.runs || 0) <= cond.max;
    if (cond.type === 'botCrash') return world.botCrash != null && world.botCrash <= cond.max;
    if (cond.type === 'keptGood') return !!world.keptGood;
    if (cond.type === 'noFeats') return !!world.feats && cond.ids.every((f) => !world.feats.includes(f));
    if (cond.type === 'featMax') return !!world.feats && world.feats.length <= cond.max;
    return false;
  }
  function condText(cond) {
    if (cond.type === 'synapses') return `시냅스 ${cond.max}개 이하`;
    if (cond.type === 'time') return `${cond.max}초 안에`;
    if (cond.type === 'hidden') return `히든 뉴런 ${cond.min}개 이상 거치기`;
    if (cond.type === 'noHidden') return '히든 뉴런 없이';
    if (cond.type === 'epochs') return `${cond.max}번 안에 배우기`;
    if (cond.type === 'epochsAtLeast') return `${cond.min}번 이상 학습시켜 보기`;
    if (cond.type === 'rates') return `학습률을 ${cond.min}가지 이상 써 보기`;
    if (cond.type === 'unitWeights') return '가중치는 +1과 -1만 쓰기';
    if (cond.type === 'gens') return `${cond.max}세대 안에 배우기`;
    if (cond.type === 'rules') return `점수 규칙 ${cond.max}개 이하로`;
    if (cond.type === 'testAcc') return `시험 데이터 ${Math.round(cond.min * 100)}% 맞히기`;
    if (cond.type === 'cells') return `필터 칸 ${cond.max}개 이하로 쓰기`;
    if (cond.type === 'unitFilter') return '필터 값은 +1·-1만 쓰기';
    if (cond.type === 'inertia') return `거리 합 ${cond.max.toFixed(2)} 이하로 묶기`;
    if (cond.type === 'kmSteps') return cond.max === 0 ? '한 걸음 버튼 없이 손으로만' : `${cond.max}걸음 안에`;
    if (cond.type === 'kTried') return `무리 수를 ${cond.min}가지 이상 써 보기`;
    if (cond.type === 'steps') return `${cond.max}걸음 안에 바닥에 닿기`;
    if (cond.type === 'sweeps') return `퍼뜨리기 ${cond.max}번 이하`;
    if (cond.type === 'episodes') return `${cond.max}판 안에 배우기`;
    if (cond.type === 'gammaMax') return `할인율 γ를 ${cond.max} 이하로`;
    if (cond.type === 'confidence') return `정답 확률 평균 ${Math.round(cond.min * 100)}% 이상`;
    if (cond.type === 'optimizer') return `${{ gd: '경사 하강', momentum: '모멘텀', adam: 'Adam' }[cond.opt]}으로 풀기`;
    if (cond.type === 'startFixed') return '출발점을 옮기지 않고';
    if (cond.type === 'dataPoints') return `점 ${cond.max}개 이하로 가르치기`;
    if (cond.type === 'badFlips') return '맞는 이름표는 건드리지 않기';
    if (cond.type === 'allFixed') return '잘못 붙은 이름표를 모두 고치기';
    if (cond.type === 'sizesTried') return `데이터 수를 ${cond.min}가지 이상 써 보기`;
    if (cond.type === 'dataSize') return `데이터 ${cond.max}개 이하로 배우기`;
    if (cond.type === 'runs') return `기록 ${cond.max}판 이하로`;
    if (cond.type === 'botCrash') return cond.max === 0 ? '봇이 한 번도 안 부딪히기' : `봇이 ${cond.max}번 이하로 부딪히기`;
    if (cond.type === 'keptGood') return '잘한 기록은 지우지 않기';
    if (cond.type === 'noFeats') return '쓸데없는 특징(하늘 색 · 줄 번호) 빼기';
    if (cond.type === 'featMax') return `특징 ${cond.max}개 이하로`;
    return '';
  }

  // ---- 진리표(논리 실험) ----------------------------------------------------
  // rows: [[A, B, 목표], ...]. 출력 0.5 이상이면 1로 읽는다.
  // 한 줄 = [입력들..., 목표들...]. 입력은 cfg.inputs(기본 A, B), 목표는 cfg.outputs(기본 출력 하나) 순서.
  function evalRow(brain, row, cfg) {
    const ins = (cfg && cfg.inputs) || ['inA', 'inB'];
    const outs = (cfg && cfg.outputs) || ['out'];
    const rt = typeof brain.step === 'function' ? brain : compileBrain(brain);
    const inp = { bias: 1 };
    ins.forEach((id, k) => { inp[id] = row[k]; });
    rt.step(inp);
    const ys = outs.map((id) => rt.act[id]);
    if (cfg && cfg.classes) {
      // 여러 갈래 분류: 한 줄 = [입력들..., 정답 번호]. 가장 큰 출력의 번호가 답
      let pred = 0;
      ys.forEach((y, k) => { if (y > ys[pred] + 1e-12) pred = k; });
      const target = row[ins.length];
      return { y: ys[0], ys, ok: pred === target, pred, p: ys[target], act: Object.assign({}, rt.act) };
    }
    const ok = ys.every((y, k) => (y >= 0.5 ? 1 : 0) === row[ins.length + k]);
    return { y: ys[0], ys, ok, act: Object.assign({}, rt.act) };
  }
  function evalLogic(cfg, brain) {
    const rows = cfg.rows.map((r) => Object.assign({ row: r }, evalRow(brain, r, cfg)));
    return { rows, ok: rows.every((r) => r.ok) };
  }

  // ---- 학습(스스로 배우는 뉴런) ------------------------------------------------
  // 오차 = 목표 - 출력. 각 시냅스는 "학습률 × 오차 × 그 시냅스로 들어온 신호"만큼 바뀐다(델타 규칙).
  // 히든 뉴런이 있으면 오차를 거꾸로 나눠 보낸다(역전파). 활성 함수는 0~1 자르기라서
  // 0과 1 사이에 있을 때만 기울기가 1이다.
  function trainEpoch(cfg, brain, lr) {
    if (cfg.loss === 'ce') return trainEpochCE(cfg, brain, lr);
    const hidden = (brain.hidden || []).map((h) => h.id);
    let loss = 0;
    const ins = cfg.inputs || ['inA', 'inB'];
    const outs = cfg.outputs || ['out'];
    for (const row of cfg.rows) {
      const inp = { bias: 1 };
      ins.forEach((id, k) => { inp[id] = row[k]; });
      // 앞으로 계산
      const act = Object.assign({}, inp);
      const sumOf = (id) => brain.synapses.filter((s) => s.to === id).reduce((a, s) => a + (act[s.from] || 0) * s.w, 0);
      const pre = {};
      for (const h of hidden) { pre[h] = sumOf(h); act[h] = clamp(pre[h], 0, 1); }
      // 뒤로: 출력마다 오차를 구해 히든 뉴런에 나눠 준다(출력은 잘려도 학습 신호는 흘려 보낸다)
      const delta = {};
      outs.forEach((o, k) => {
        pre[o] = sumOf(o);
        act[o] = clamp(pre[o], 0, 1);
        const err = row[ins.length + k] - act[o];
        loss += err * err;
        delta[o] = err;
      });
      for (const h of hidden) {
        const back = brain.synapses.filter((s) => s.from === h && delta[s.to] !== undefined && outs.includes(s.to)).reduce((a, s) => a + s.w * delta[s.to], 0);
        delta[h] = pre[h] > 0 && pre[h] < 1 ? back : 0;
      }
      for (const s of brain.synapses) {
        const d = delta[s.to];
        if (d) s.w = clamp(s.w + lr * d * (act[s.from] || 0), -MAX_SYNAPSE_W, MAX_SYNAPSE_W);
      }
    }
    return loss / (cfg.rows.length * outs.length);
  }
  // 소프트맥스 + 교차 엔트로피: 출력 k의 오차 신호는 (확률 - 정답), 손실은 -log(정답의 확률)
  function trainEpochCE(cfg, brain, lr) {
    const ins = cfg.inputs, outs = cfg.outputs;
    let loss = 0;
    for (const row of cfg.rows) {
      const act = { bias: 1 };
      ins.forEach((id, k) => { act[id] = row[k]; });
      const z = outs.map((o) => brain.synapses.filter((s) => s.to === o).reduce((a, s) => a + (act[s.from] || 0) * s.w, 0));
      const m = Math.max(...z), e = z.map((v) => Math.exp(v - m)), sum = e.reduce((a, v) => a + v, 0);
      const p = e.map((v) => v / sum), target = row[ins.length];
      loss -= Math.log(Math.max(1e-12, p[target]));
      const dz = {};
      outs.forEach((o, k) => { dz[o] = p[k] - (k === target ? 1 : 0); });
      for (const s of brain.synapses) {
        if (dz[s.to] === undefined) continue;
        s.w = clamp(s.w - lr * dz[s.to] * (act[s.from] || 0), -MAX_SYNAPSE_W, MAX_SYNAPSE_W);
      }
    }
    return loss / cfg.rows.length;
  }
  function lossOf(cfg, brain) {
    if (cfg.loss === 'ce') return cfg.rows.reduce((a, r) => a - Math.log(Math.max(1e-12, evalRow(brain, r, cfg).p)), 0) / cfg.rows.length;
    const k = (cfg.inputs || ['inA', 'inB']).length, outs = cfg.outputs || ['out'];
    return cfg.rows.reduce((a, r) => { const ys = evalRow(brain, r, cfg).ys; return a + ys.reduce((b, y, j) => b + (r[k + j] - y) ** 2, 0); }, 0) / (cfg.rows.length * outs.length);
  }

  // ---- 시간 순서(기억 실험, 순환 신경망) ------------------------------------------
  // seqs: [{ x: [입력...], t: [목표...] }]. 칸마다 기억 뉴런에 바로 전 칸의 값을 넣는다.
  // 목표가 null인 칸은 채점하지 않는다.
  const MEM_SRC = { mem1: 'h1', mem2: 'h2', memO: 'out' };
  function evalSeq(cfg, brain) {
    const rt = compileBrain(brain);
    const seqs = cfg.seqs.map((sq) => {
      for (const id in rt.act) rt.act[id] = 0; // 새 순서: 기억을 비우고 시작
      const ins = cfg.seqInputs || ['inA'];
      const steps = sq.x.map((x, t) => {
        const inp = { bias: 1 };
        ins.forEach((id, k) => { inp[id] = Array.isArray(x) ? x[k] : x; });
        for (const m in MEM_SRC) inp[m] = rt.act[MEM_SRC[m]] || 0;
        rt.step(inp);
        const y = rt.act.out, target = sq.t[t];
        // tol이 있으면 값이 목표와 tol 안으로 가까워야 맞다(0.5 문턱 대신)
        const ok = target == null || (cfg.tol != null ? Math.abs(y - target) <= cfg.tol + 1e-9 : (y >= 0.5 ? 1 : 0) === target);
        return { x, y, target, ok, act: Object.assign({}, rt.act) };
      });
      return { steps, ok: steps.every((st) => st.ok) };
    });
    return { seqs, ok: seqs.every((q) => q.ok) };
  }


  // ---- 오차 지형(최적화): 가중치 두 개(w1, w2)를 오차가 낮은 쪽으로 옮긴다 ----------------
  const FIT_X = [0, 1, 2, 3], FIT_Y = [1, 3, 5, 7]; // y = 2x + 1을 맞히는 뉴런 하나
  const SURFACES = {
    fit: (w, b) => FIT_X.reduce((a, x, i) => a + (w * x + b - FIT_Y[i]) ** 2, 0) / FIT_X.length,
    valley: (a, b) => 0.04 * (a - 1) ** 2 + 2.5 * (b - 0.5) ** 2,
    bumpy: (a, b) => 1.4 - 1.2 * Math.exp(-((a - 1.6) ** 2 + (b - 1.4) ** 2) / 1.0) - 0.3 * Math.exp(-((a + 1.4) ** 2 + (b + 1.2) ** 2) / 0.3) + 0.03 * (a * a + b * b),
    scales: (a, b) => 4 * (a - 1) ** 2 + 0.004 * (b - 2) ** 2,
  };
  const descF = (cfg, w) => SURFACES[cfg.surface](w[0], w[1]);
  function descGrad(cfg, w) {
    const h = 1e-5, f = SURFACES[cfg.surface];
    return [(f(w[0] + h, w[1]) - f(w[0] - h, w[1])) / (2 * h), (f(w[0], w[1] + h) - f(w[0], w[1] - h)) / (2 * h)];
  }
  function descInit(start) { return { w: start.slice(), v: [0, 0], m: [0, 0], q: [0, 0], t: 0, last: Infinity, path: [start.slice()] }; }
  // 한 걸음: 경사 하강 / 모멘텀(속도를 기억) / Adam(가중치마다 걸음 크기를 따로 맞춤)
  function descStep(cfg, s, o) {
    const g = descGrad(cfg, s.w);
    s.t++;
    let d;
    if (o.opt === 'adam') {
      const b1 = 0.9, b2 = 0.999;
      s.m = s.m.map((m, i) => b1 * m + (1 - b1) * g[i]);
      s.q = s.q.map((q, i) => b2 * q + (1 - b2) * g[i] * g[i]);
      d = s.m.map((m, i) => (o.lr * (m / (1 - b1 ** s.t))) / (Math.sqrt(s.q[i] / (1 - b2 ** s.t)) + 1e-8));
    } else if (o.opt === 'momentum') {
      s.v = s.v.map((v, i) => o.beta * v + g[i]);
      d = s.v.map((v) => o.lr * v);
    } else d = g.map((x) => o.lr * x);
    s.w = s.w.map((w, i) => w - d[i]);
    s.last = Math.hypot(d[0], d[1]);
    s.path.push(s.w.slice());
  }
  // 성공 = 공이 바닥(금색 원) 안에서 거의 멈춤. 실패 = 지형 밖으로 튀어 나감
  const descDiverged = (cfg, s) => !Number.isFinite(s.w[0] + s.w[1]) || Math.abs(s.w[0]) > 40 || Math.abs(s.w[1]) > 40;
  const descArrived = (cfg, s) => Math.hypot(s.w[0] - cfg.min[0], s.w[1] - cfg.min[1]) <= cfg.goalR && s.last < 0.03;
  function descRun(cfg, o, start, max) {
    const s = descInit(start || cfg.start);
    for (let i = 0; i < (max || cfg.maxSteps); i++) {
      descStep(cfg, s, o);
      if (descDiverged(cfg, s)) return { ok: false, diverged: true, steps: s.t, s };
      if (descArrived(cfg, s)) return { ok: true, steps: s.t, s };
    }
    return { ok: false, steps: s.t, s };
  }

  // ---- 격자 세상(가치와 Q러닝) ------------------------------------------------
  // 칸: '#' 벽, 'S' 출발, '.' 빈칸, 그 밖의 글자는 끝나는 칸(보상은 cfg.rewards[글자])
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 위, 오른쪽, 아래, 왼쪽
  function gridOf(cfg) {
    const rows = cfg.grid, H = rows.length, W = rows[0].length;
    let start = 0;
    const cell = [];
    rows.forEach((r, y) => [...r].forEach((ch, x) => { cell.push(ch); if (ch === 'S') start = y * W + x; }));
    const terminal = (i) => cfg.rewards[cell[i]] !== undefined;
    return { W, H, cell, start, terminal, N: W * H };
  }
  function gridMove(g, i, a) {
    const x = i % g.W, y = Math.floor(i / g.W), nx = x + DIRS[a][0], ny = y + DIRS[a][1];
    if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) return i;
    const j = ny * g.W + nx;
    return g.cell[j] === '#' ? i : j;
  }
  // 한 번 움직였을 때 받는 보상: 끝나는 칸에 들어가면 그 칸의 보상, 아니면 걸음 보상(보통 0)
  const gridReward = (cfg, g, j) => (g.terminal(j) ? cfg.rewards[g.cell[j]] : cfg.stepReward || 0);
  // 가치 퍼뜨리기(벨만): 모든 칸에서 "한 걸음 보상 + γ × 다음 칸의 가치" 중 가장 큰 값
  function valueSweep(cfg, g, V, gamma) {
    return V.map((v, i) => {
      if (g.cell[i] === '#' || g.terminal(i)) return 0;
      let best = -Infinity;
      for (let a = 0; a < 4; a++) { const j = gridMove(g, i, a); best = Math.max(best, gridReward(cfg, g, j) + (g.terminal(j) ? 0 : gamma * V[j])); }
      return best;
    });
  }
  // 어떤 칸에서 각 행동의 값: 가치 퍼뜨리기는 V로, Q러닝은 Q표로 바로
  const vActionValues = (cfg, g, V, gamma, i) => [0, 1, 2, 3].map((a) => { const j = gridMove(g, i, a); return gridReward(cfg, g, j) + (g.terminal(j) ? 0 : gamma * V[j]); });
  // Q러닝 한 판: ε 확률로 아무 방향(탐험), 아니면 Q가 가장 큰 방향(같으면 무작위)
  function qEpisode(cfg, g, Q, o, rng) {
    let i = g.start, t = 0, total = 0;
    const path = [i];
    for (; t < (cfg.maxT || 60); t++) {
      const q = Q[i];
      let a;
      if (rng() < o.eps) a = Math.floor(rng() * 4);
      else { const m = Math.max(...q); const best = [0, 1, 2, 3].filter((k) => q[k] >= m - 1e-12); a = best[Math.floor(rng() * best.length)]; }
      const j = gridMove(g, i, a), r = gridReward(cfg, g, j);
      const target = r + (g.terminal(j) ? 0 : o.gamma * Math.max(...Q[j]));
      q[a] += o.alpha * (target - q[a]);
      total += r;
      i = j;
      path.push(i);
      if (g.terminal(i)) break;
    }
    return { path, total, end: i };
  }
  // 지금 배운 대로(가장 좋은 쪽만) 걸었을 때의 길. 같은 칸을 다시 밟으면 갇힌 것
  function greedyPath(cfg, g, valuesAt) {
    let i = g.start;
    const path = [i], seen = new Set([i]);
    for (let t = 0; t < 60; t++) {
      const q = valuesAt(i);
      const m = Math.max(...q);
      if (m <= 1e-12 && Math.min(...q) >= -1e-12) return { path, end: i, stuck: true }; // 아직 아무것도 모름
      const a = q.indexOf(m);
      const j = gridMove(g, i, a);
      path.push(j);
      if (g.terminal(j)) return { path, end: j, stuck: false };
      if (seen.has(j)) return { path, end: j, stuck: true };
      seen.add(j);
      i = j;
    }
    return { path, end: i, stuck: true };
  }
  // 출발에서 각 칸까지 가장 짧은 걸음 수(벽은 못 지나감, 끝나는 칸은 들어가면 끝)
  function gridShortest(cfg, g, ch) {
    const dist = new Array(g.N).fill(Infinity);
    dist[g.start] = 0;
    const qu = [g.start];
    while (qu.length) {
      const i = qu.shift();
      if (g.terminal(i)) continue;
      for (let a = 0; a < 4; a++) { const j = gridMove(g, i, a); if (dist[j] === Infinity) { dist[j] = dist[i] + 1; qu.push(j); } }
    }
    return Math.min(...g.cell.map((c, i) => (c === ch ? dist[i] : Infinity)));
  }

  // ---- 무리 짓기(비지도 학습, k-평균) -------------------------------------------
  // 점 = [x, y, 진짜 무리 번호]. 진짜 무리 번호는 채점에만 쓰고 화면에는 보여 주지 않는다.
  const d2 = (p, c) => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2;
  function kmAssign(pts, cs) {
    return pts.map((p) => { let b = 0, bd = Infinity; cs.forEach((c, k) => { const d = d2(p, c); if (d < bd - 1e-12) { bd = d; b = k; } }); return b; });
  }
  // 한 걸음 = 묶기(가장 가까운 중심) → 옮기기(자기 무리의 평균으로). 점이 하나도 없는 중심은 그대로.
  function kmStep(pts, cs) {
    const a = kmAssign(pts, cs);
    return cs.map((c, k) => {
      const mine = pts.filter((_, i) => a[i] === k);
      if (!mine.length) return c.slice();
      return [mine.reduce((s, p) => s + p[0], 0) / mine.length, mine.reduce((s, p) => s + p[1], 0) / mine.length];
    });
  }
  function kmInertia(pts, cs) {
    const a = kmAssign(pts, cs);
    return pts.reduce((s, p, i) => s + d2(p, cs[a[i]]), 0);
  }
  const kmConverged = (pts, cs) => kmStep(pts, cs).every((c, k) => Math.abs(c[0] - cs[k][0]) < 1e-4 && Math.abs(c[1] - cs[k][1]) < 1e-4);
  // 진짜 무리와 같게 나뉘었나(번호는 달라도 된다): 진짜 무리 ↔ 중심이 한 쌍씩 맞아야 한다
  function kmMatches(pts, cs) {
    const a = kmAssign(pts, cs);
    const groups = new Set(pts.map((p) => p[2]));
    if (groups.size !== cs.length) return false;
    const map = new Map(), used = new Map();
    for (let i = 0; i < pts.length; i++) {
      const t = pts[i][2];
      if (!map.has(t)) { if (used.has(a[i])) return false; map.set(t, a[i]); used.set(a[i], t); } else if (map.get(t) !== a[i]) return false;
    }
    return true;
  }
  // 멈출 때까지 걷기(최대 50걸음)
  function kmRun(pts, cs, max = 50) {
    let c = cs.map((x) => x.slice()), n = 0;
    while (n < max && !kmConverged(pts, c)) { c = kmStep(pts, c); n++; }
    return { centers: c, steps: n };
  }
  // 진짜 무리의 평균에 중심을 두었을 때의 거리 합(가장 잘 묶은 값의 기준)
  function kmBest(pts) {
    const ids = [...new Set(pts.map((p) => p[2]))];
    const cs = ids.map((g) => { const m = pts.filter((p) => p[2] === g); return [m.reduce((s, p) => s + p[0], 0) / m.length, m.reduce((s, p) => s + p[1], 0) / m.length]; });
    return kmInertia(pts, kmRun(pts, cs).centers);
  }

  // ===================================================================
  // 16장 데이터를 만드는 사람
  //  ① 점 데이터: 내가 만든(고친) 점으로 고정된 학습기(로지스틱 회귀)를 가르치고 시험 데이터로 잰다
  //  ② 따라 하기(모방 학습): 피하기 게임을 내가 한 기록 → 봇(소프트맥스 회귀)이 배워서 시험 길을 달린다
  // ===================================================================
  const sig = (z) => 1 / (1 + Math.exp(-z));
  // 점 [[x, y, 색(0·1)], ...] → 가중치 [wx, wy, b]. 언제나 같은 결과가 나오게 0에서 시작해 정해진 횟수만 배운다
  function dataFit(pts, epochs = 400, lr = 4) {
    const w = [0, 0, 0];
    if (!pts.length) return w;
    for (let e = 0; e < epochs; e++) {
      const g = [0, 0, 0];
      for (const p of pts) { const d = sig(w[0] * p[0] + w[1] * p[1] + w[2]) - p[2]; g[0] += d * p[0]; g[1] += d * p[1]; g[2] += d; }
      for (let k = 0; k < 3; k++) w[k] -= (lr * g[k]) / pts.length;
    }
    return w;
  }
  const dataProb = (w, x, y) => sig(w[0] * x + w[1] * y + w[2]);
  // 점들 중 맞힌 비율(점이 없으면 0)
  function dataAcc(w, pts) {
    if (!pts.length) return 0;
    return pts.filter((p) => (dataProb(w, p[0], p[1]) >= 0.5 ? 1 : 0) === p[2]).length / pts.length;
  }

  // ---- 피하기 게임: 줄 3개, 장애물이 한 줄씩 내려온다 ----
  // 길 = 줄마다 막힌 칸 목록. kind: 'mixed'(어느 칸이든, 가끔 양쪽 끝 둘), 'noLeft'(왼쪽 끝 칸에는 장애물이 오지 않음)
  function cloneCourse(seed, n, kind = 'mixed') {
    const rng = makeRng('course' + seed);
    const rows = [[], [], []];
    while (rows.length < n) {
      let b;
      if (kind === 'noLeft') b = [rng() < 0.5 ? 1 : 2];
      else b = rng() < 0.2 ? [0, 2] : [Math.floor(rng() * 3)];
      rows.push(b);
      const gap = rng() < 0.5 ? 1 : 2;
      for (let i = 0; i < gap && rows.length < n; i++) rows.push([]);
    }
    // 하늘 색(어두움 0·1)과 시간(짝수 줄)은 피하기와 상관없는 "쓸데없는 특징"이다
    const sky = rows.map(() => (rng() < 0.5 ? 1 : 0));
    return { rows: rows.slice(0, n), sky, kind, seed };
  }
  const CLONE_FEATS = [
    { id: 'ahead1', name: '내 앞 1칸 막힘' },
    { id: 'ahead2', name: '내 앞 2칸 막힘' },
    { id: 'leftBlock', name: '왼쪽 칸 막힘' },
    { id: 'rightBlock', name: '오른쪽 칸 막힘' },
    { id: 'leftWall', name: '왼쪽이 벽' },
    { id: 'rightWall', name: '오른쪽이 벽' },
    { id: 'sky', name: '하늘이 어두움' },
    { id: 'clock', name: '짝수 번째 줄' },
  ];
  const CLONE_ACTS = [-1, 0, 1]; // 왼쪽 · 그대로 · 오른쪽
  // 지금 줄 p, 지금 칸 lane에서 봇(또는 내)가 보는 것
  function cloneSense(course, p, lane) {
    const R = (i) => course.rows[i] || [];
    const has = (i, l) => R(i).includes(l);
    return {
      ahead1: has(p + 1, lane) ? 1 : 0,
      ahead2: has(p + 2, lane) ? 1 : 0,
      leftBlock: lane > 0 && has(p + 1, lane - 1) ? 1 : 0,
      rightBlock: lane < 2 && has(p + 1, lane + 1) ? 1 : 0,
      leftWall: lane === 0 ? 1 : 0,
      rightWall: lane === 2 ? 1 : 0,
      sky: course.sky[p] || 0,
      clock: p % 2 === 0 ? 1 : 0,
    };
  }
  // 한 칸 움직이고 한 줄 내려간다. 부딪혔는지 돌려준다
  function cloneMove(course, p, lane, a) {
    const l2 = Math.max(0, Math.min(2, lane + a));
    return { lane: l2, p: p + 1, hit: (course.rows[p + 1] || []).includes(l2) };
  }
  // 정답 같은 사람: 앞이 막히면 비어 있는 옆 칸으로(왼쪽 먼저), 아니면 그대로
  function cloneExpert(s) {
    if (!s.ahead1) return 0;
    if (!s.leftWall && !s.leftBlock) return -1;
    if (!s.rightWall && !s.rightBlock) return 1;
    return 0;
  }
  // 기록 한 판 만들기(사람 대신 정책으로). 기록 = [{s: 본 것, a: 한 행동}]
  function clonePlay(course, policy, opt = {}) {
    let p = 0, lane = 1, hits = 0;
    const samples = [], trace = [{ p, lane, hit: false }];
    while (p < course.rows.length - 1) {
      const s = cloneSense(course, p, lane);
      const a = policy(s, p, lane);
      samples.push({ s, a });
      const r = cloneMove(course, p, lane, a);
      p = r.p; lane = r.lane;
      if (r.hit) hits++;
      trace.push({ p, lane, hit: r.hit });
    }
    return { samples, hits, trace };
  }
  // 봇 학습: 고른 특징 + 상시(1)를 받아 세 행동의 점수를 내는 뉴런 3개(소프트맥스). 0에서 시작해 정해진 만큼만 배운다
  function cloneFit(samples, feats, epochs = 300, lr = 1.5) {
    const W = CLONE_ACTS.map(() => Object.fromEntries(feats.concat(['bias']).map((f) => [f, 0])));
    if (!samples.length) return { W, feats };
    for (let e = 0; e < epochs; e++) {
      const G = CLONE_ACTS.map(() => Object.fromEntries(feats.concat(['bias']).map((f) => [f, 0])));
      for (const { s, a } of samples) {
        const x = Object.assign({ bias: 1 }, s);
        const z = W.map((w) => feats.reduce((t, f) => t + w[f] * x[f], w.bias));
        const m = Math.max(...z), ex = z.map((v) => Math.exp(v - m)), sum = ex.reduce((t, v) => t + v, 0);
        ex.forEach((v, k) => {
          const d = v / sum - (CLONE_ACTS[k] === a ? 1 : 0);
          for (const f of feats.concat(['bias'])) G[k][f] += d * x[f];
        });
      }
      W.forEach((w, k) => { for (const f in w) w[f] -= (lr * G[k][f]) / samples.length; });
    }
    return { W, feats };
  }
  function cloneScores(bot, s) {
    const x = Object.assign({ bias: 1 }, s);
    return bot.W.map((w) => bot.feats.reduce((t, f) => t + w[f] * x[f], w.bias));
  }
  function cloneAct(bot, s) {
    const z = cloneScores(bot, s);
    let k = 1; // 점수가 같으면 그대로 간다
    z.forEach((v, i) => { if (v > z[k] + 1e-9) k = i; });
    return CLONE_ACTS[k];
  }
  // 봇이 시험 길을 달린 결과
  function cloneTest(course, bot) {
    return clonePlay(course, (s) => cloneAct(bot, s));
  }

  SA.sim = {
    P, W, H, DT, MAX_SYNAPSE_W, MOTOR_MAX, FUNCS, FUNC_IDS,
    SENSORS, MOTORS, SENSOR_IDS,
    clamp, angDiff, makeRng,
    compileBrain, mirrorBrain, createWorld, step, runHeadless, lurePos,
    evalStars, condText, checkCond, usedHidden,
    evalRow, evalLogic, trainEpoch, lossOf, OUT_IDS, MEM_SRC, evalSeq,
    kmAssign, kmStep, kmInertia, kmConverged, kmMatches, kmRun, kmBest,
    SURFACES, descF, descGrad, descInit, descStep, descDiverged, descArrived, descRun,
    DIRS, gridOf, gridMove, gridReward, valueSweep, vActionValues, qEpisode, greedyPath, gridShortest,
    parseImg, convMap, maxPool, evalVision, visionStats,
    dataFit, dataProb, dataAcc, cloneCourse, CLONE_FEATS, CLONE_ACTS, cloneSense, cloneMove, cloneExpert, clonePlay, cloneFit, cloneScores, cloneAct, cloneTest,
    REWARD_EVENTS, rlPairs, rlBrain, rlBuild, runEpisode, objectiveOk, rlInit, rlGeneration,
  };
})();
