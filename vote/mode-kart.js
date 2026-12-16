// 결과 발표 모드: 위에서 보는 카트 레이스 한 바퀴 (race.html 이 불러옵니다)
//  · 순위가 바뀌는 이유: 바나나 밟고 미끄덩(스핀), 부스터로 쭉 치고 나가기
//  · 실제 득표 순서대로 결승선을 통과합니다
(() => {
  const PTS = [
    [700, 955], [1150, 945], [1385, 850], [1410, 650], [1260, 525], [1010, 565], [830, 650], [630, 575],
    [690, 385], [1000, 330], [1290, 295], [1390, 190], [1150, 130], [600, 140], [250, 195], [120, 400], [170, 660], [180, 860], [330, 945],
  ];
  const TW = 150; // 트랙 폭
  let path = null, trackImg = null, st = null;

  function buildPath() {
    const n = PTS.length, pts = [];
    const cr = (p0, p1, p2, p3, t) => {
      const t2 = t * t, t3 = t2 * t;
      return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    };
    for (let k = 0; k < n; k++) {
      const a = PTS[(k - 1 + n) % n], b = PTS[k], c = PTS[(k + 1) % n], d = PTS[(k + 2) % n];
      for (let j = 0; j < 60; j++) { const t = j / 60; pts.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t)]); }
    }
    const len = [0];
    for (let k = 1; k <= pts.length; k++) {
      const a = pts[k - 1], b = pts[k % pts.length];
      len.push(len[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    return { pts, len, L: len[len.length - 1] };
  }
  // 진행률 p(0~1=한 바퀴) → 위치, 방향
  function at(p, off = 0) {
    const { pts, len, L } = path;
    let s = (((p % 1) + 1) % 1) * L;
    let lo = 0, hi = len.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] <= s) lo = m; else hi = m; }
    const a = pts[lo], b = pts[(lo + 1) % pts.length];
    const f = (s - len[lo]) / (len[lo + 1] - len[lo] || 1);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    return { x: a[0] + (b[0] - a[0]) * f - Math.sin(ang) * off, y: a[1] + (b[1] - a[1]) * f + Math.cos(ang) * off, a: ang };
  }

  function makeTrack() {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    g.fillStyle = "#4d7c0f"; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 24; k++) { g.fillStyle = k % 2 ? "rgba(255,255,255,.04)" : "rgba(0,0,0,.04)"; g.fillRect(k * 80, 0, 80, H); }
    const trace = () => { g.beginPath(); path.pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
    g.lineJoin = "round"; g.lineCap = "round";
    // 그림자, 연석(빨강/흰색), 아스팔트
    g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = TW + 34; g.save(); g.translate(4, 6); trace(); g.stroke(); g.restore();
    g.strokeStyle = "#fff"; g.lineWidth = TW + 22; trace(); g.stroke();
    g.strokeStyle = "#dc2626"; g.setLineDash([26, 26]); trace(); g.stroke(); g.setLineDash([]);
    const asp = g.createLinearGradient(0, 0, W, H); asp.addColorStop(0, "#52525b"); asp.addColorStop(1, "#3f3f46");
    g.strokeStyle = asp; g.lineWidth = TW; trace(); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 3; g.setLineDash([30, 30]); trace(); g.stroke(); g.setLineDash([]);
    // 결승선
    const s0 = at(0);
    g.save(); g.translate(s0.x, s0.y); g.rotate(s0.a);
    const sq = 15;
    for (let r = 0; r < TW / sq; r++) for (let q = 0; q < 2; q++) { g.fillStyle = (r + q) % 2 ? "#111" : "#fff"; g.fillRect(-sq + q * sq, -TW / 2 + r * sq, sq, sq); }
    g.restore();
    // 관중석
    g.fillStyle = "#1e293b"; g.fillRect(470, 1030, 760, 50);
    for (let k = 0; k < 260; k++) {
      g.fillStyle = ["#f87171", "#fbbf24", "#60a5fa", "#f472b6", "#fff", "#34d399"][k % 6];
      g.beginPath(); g.arc(480 + Math.random() * 740, 1040 + Math.random() * 34, 5, 0, 7); g.fill();
    }
    // 나무
    const near = (x, y) => path.pts.some(([px2, py2], k) => k % 6 === 0 && Math.hypot(px2 - x, py2 - y) < TW / 2 + 55);
    for (let k = 0; k < 140; k++) {
      const x = 30 + Math.random() * 1440, y = 60 + Math.random() * 960;
      if (near(x, y) || (y > 1000 && x > 440 && x < 1260)) continue;
      const r = 18 + Math.random() * 16;
      g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.arc(x + 6, y + 8, r, 0, 7); g.fill();
      g.fillStyle = "#166534"; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.fillStyle = "#22c55e"; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.55, 0, 7); g.fill();
    }
    return c;
  }

  // 속도가 크게 떨어지는 순간 = 바나나, 크게 오르는 순간 = 부스터
  function findEvents(plan) {
    const ev = [];
    for (let i = 0; i < N; i++) {
      const f = plan.f[i] || 1;
      let lastSpin = -1, lastBoost = -1;
      for (let u = 0.06; u < 0.95; u += 0.004) {
        const a = speed(plan, i, u - 0.004), b = speed(plan, i, u), c = speed(plan, i, u + 0.004);
        if (b < a && b <= c && b < 0.72 * f && u - lastSpin > 0.12) { ev.push({ type: "spin", i, u: Math.max(0.04, u - 0.012) }); lastSpin = u; }
        if (b > a && b >= c && b > 1.3 * f && u - lastBoost > 0.12) { ev.push({ type: "boost", i, u: Math.max(0.04, u - 0.05) }); lastBoost = u; }
      }
    }
    return ev;
  }

  function start(votes, final) {
    if (!path) path = buildPath();
    if (!trackImg) trackImg = makeTrack();
    const plan = makePlan(votes);
    const events = findEvents(plan);
    st = {
      plan, final, events, phase: "count", t: -3.4, p: STORIES.map(() => 0), order: STORIES.map((_, i) => i),
      leader: -1, lastSwap: -9, banner: null, pops: [], puffs: [], spin: STORIES.map(() => -9), boost: STORIES.map(() => -9),
      bananas: [], slot: STORIES.map((_, i) => i), frozen: 0, after: 0, flash: 0, beatT: 0, lights: 0, cam: { x: 750, y: H / 2, z: 1 }, done: false,
    };
    // 바나나는 처음부터 트랙 위에 놓여 있어요
    events.filter((e) => e.type === "spin").forEach((e) => {
      st.bananas.push({ p: progress(plan, e.i, e.u), off: laneOff(e.i, e.u * RACE_SECONDS), hit: false, fly: 0 });
    });
    return st;
  }
  const grid = (i) => Math.floor(i / 2) * 0.014 + 0.006;
  const laneOff = (i, t) => (i % 2 ? 34 : -34) * Math.max(0, 1 - t / 3) + Math.sin(t * 0.8 + i * 1.9) * 38 * Math.min(1, t / 3);
  function shown(i) { const u = Math.max(0, Math.min(1, st.t / RACE_SECONDS)); return st.p[i] - grid(i) * Math.pow(1 - u, 3); }
  const pop = (text, i, color = "#fde047") => st.pops.push({ text, i, color, t: 0 });

  function update(dt, now) {
    const T = RACE_SECONDS;
    if (st.phase === "count") {
      st.t += dt;
      const lit = Math.min(3, Math.floor(st.t + 3.4));
      if (lit > st.lights && lit >= 1) { st.lights = lit; sfx.count(); }
      if (st.t >= 0) { st.phase = "race"; st.t = 0; sfx.go(); st.banner = { text: "GO!", t: 0, color: "#4ade80" }; }
    } else if (st.phase === "race") {
      st.t += dt;
      const u = Math.min(1, st.t / T);
      for (let i = 0; i < N; i++) st.p[i] = progress(st.plan, i, u);
      st.events.forEach((e) => {
        if (e.done || u < e.u) return;
        e.done = true;
        if (e.type === "spin") {
          st.spin[e.i] = st.t; pop("미끄덩!", e.i, "#facc15"); noise(0.4, 0.3, 700); tone(700, 0.5, "triangle", 0.12, 0, 150);
          let best = null;
          st.bananas.forEach((b) => { if (!b.hit && (!best || Math.abs(b.p - st.p[e.i]) < Math.abs(best.p - st.p[e.i]))) best = b; });
          if (best) best.hit = true;
        } else { st.boost[e.i] = st.t; pop("부스터!", e.i, "#38bdf8"); tone(300, 0.6, "sawtooth", 0.08, 0, 1200); }
      });
      st.beatT -= dt;
      if (st.beatT <= 0) { sfx.beat(u > 0.8); st.beatT = 0.5 - 0.32 * u; }
      if (u > 0.86) st.lastLap = true;
      if (u >= 1) { st.phase = "freeze"; st.frozen = 0; st.flash = 1; sfx.finish(); }
    } else if (st.phase === "freeze") {
      st.frozen += dt;
      if (st.frozen > 1.1) { st.phase = "after"; st.after = 0; }
    } else if (st.phase === "after") {
      st.after += dt;
      for (let i = 0; i < N; i++) {
        const v = Math.max(speed(st.plan, i, 1), (1.02 - st.plan.f[i]) / (2.0 / T)) / T;
        const lim = 1.05 - st.final.indexOf(i) * 0.006;
        st.p[i] = Math.min(lim, st.p[i] + v * dt * (st.p[i] > 1 ? Math.max(0, (lim - st.p[i]) / 0.05) : 1));
      }
      if (st.after > 2.6) st.done = true;
    }
    if (st.phase === "race" || st.phase === "count") st.order = STORIES.map((_, i) => i).sort((a, b) => shown(b) - shown(a) || a - b);
    else st.order = st.final.slice();
    const lead = st.order[0];
    if (st.phase === "race" && st.t > 1.5 && lead !== st.leader && (st.leader < 0 || st.p[lead] - st.p[st.leader] > 0.002)) {
      if (st.leader >= 0 && st.t - st.lastSwap > 0.8) { st.banner = { text: `역전! ${STORIES[lead].name} 선두!`, t: 0, color: STORIES[lead].color }; sfx.swap(); }
      st.leader = lead; st.lastSwap = st.t;
    }
    // 카메라: 마지막 구간엔 선두 그룹을 따라가며 확대
    let tgt = { x: 750, y: H / 2, z: 1 };
    if ((st.phase === "race" && st.t / T > 0.86) || st.phase === "freeze") {
      const top = st.order.slice(0, 3).map((i) => at(shown(i), laneOff(i, st.t)));
      tgt = { x: top.reduce((a, q) => a + q.x, 0) / 3, y: top.reduce((a, q) => a + q.y, 0) / 3, z: 1.7 };
    }
    const k = Math.min(1, dt * 2.5);
    st.cam.z += (tgt.z - st.cam.z) * k;
    const hx = 750 / st.cam.z, hy = (H / 2) / st.cam.z;
    tgt.x = Math.min(1500 - hx, Math.max(hx, tgt.x)); tgt.y = Math.min(H - hy, Math.max(hy, tgt.y));
    st.cam.x += (tgt.x - st.cam.x) * k; st.cam.y += (tgt.y - st.cam.y) * k;
    st.pops.forEach((p) => (p.t += dt)); st.pops = st.pops.filter((p) => p.t < 1.2);
    st.bananas.forEach((b) => b.hit && (b.fly += dt));
  }

  function drawKart(i, pos, rank) {
    const t = st.t, spinAge = t - st.spin[i], boostAge = t - st.boost[i];
    const spinning = spinAge >= 0 && spinAge < 0.8, boosting = boostAge >= 0 && boostAge < 1.2;
    const rot = pos.a + (spinning ? (spinAge / 0.8) * Math.PI * 4 : 0);
    ctx.save(); ctx.translate(pos.x, pos.y);
    ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.beginPath(); ctx.ellipse(5, 9, 46, 28, rot, 0, 7); ctx.fill();
    ctx.save(); ctx.rotate(rot); ctx.scale(1.35, 1.35);
    if (boosting || (st.phase === "race" && Math.random() < 0.02)) {
      const fl = 30 + Math.random() * 25;
      ctx.fillStyle = boosting ? "#38bdf8" : "#f97316"; ctx.beginPath(); ctx.moveTo(-26, -9); ctx.lineTo(-26 - fl, 0); ctx.lineTo(-26, 9); ctx.fill();
      ctx.fillStyle = "#fef08a"; ctx.beginPath(); ctx.moveTo(-26, -5); ctx.lineTo(-26 - fl * 0.55, 0); ctx.lineTo(-26, 5); ctx.fill();
    }
    ctx.fillStyle = "#111827";
    for (const [wx, wy] of [[-17, -19], [-17, 19], [16, -18], [16, 18]]) roundRect(ctx, wx - 8, wy - 5, 16, 10, 3), ctx.fill();
    ctx.fillStyle = STORIES[i].color; roundRect(ctx, -28, -15, 56, 30, 11); ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.beginPath(); ctx.moveTo(28, -10); ctx.lineTo(36, 0); ctx.lineTo(28, 10); ctx.fill();
    ctx.fillStyle = "#111827"; ctx.fillRect(-32, -17, 7, 34);
    ctx.restore();
    const fr = 21;
    drawFace(ctx, i, -Math.cos(rot) * 8, -Math.sin(rot) * 8 - 6, fr, 4, rank === 0 && st.phase === "race");
    if (spinning) { ctx.font = "26px Jua"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("💫", Math.cos(t * 12) * 18, -40 + Math.sin(t * 12) * 5); }
    if (st.phase === "race") {
      ctx.fillStyle = rank === 0 ? "#fde047" : "#111827"; ctx.beginPath(); ctx.arc(26, -30, 14, 0, 7); ctx.fill();
      ctx.fillStyle = rank === 0 ? "#111827" : "#fff"; ctx.font = "20px Jua"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(rank + 1, 26, -28);
    }
    ctx.restore();
  }

  function drawPanel(dt) {
    const x0 = 1500;
    ctx.fillStyle = "rgba(15,23,42,.92)"; ctx.fillRect(x0, 0, W - x0, H);
    ctx.fillStyle = "#fde047"; ctx.font = "44px Jua"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText("🏎️ 실시간 순위", x0 + 28, 60);
    const left = Math.max(0, RACE_SECONDS - Math.max(0, st.t));
    ctx.fillStyle = "rgba(255,255,255,.2)"; roundRect(ctx, x0 + 28, 108, 364, 16, 8); ctx.fill();
    ctx.fillStyle = "#4ade80"; roundRect(ctx, x0 + 28, 108, Math.max(16, 364 * Math.min(1, Math.max(0, st.t) / RACE_SECONDS)), 16, 8); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "26px Jua"; ctx.textAlign = "right";
    ctx.fillText(st.phase === "race" ? `${left.toFixed(1)}초` : st.phase === "count" ? "준비" : "결승!", W - 28, 150);
    ctx.textAlign = "left"; ctx.fillText(st.lastLap && st.phase === "race" ? "🔥 마지막 구간!" : "1바퀴 레이스", x0 + 28, 150);
    for (let i = 0; i < N; i++) {
      const r = st.order.indexOf(i);
      st.slot[i] += (r - st.slot[i]) * Math.min(1, dt * 7);
      const y = 230 + st.slot[i] * 118;
      ctx.fillStyle = r === 0 ? "rgba(253,224,71,.22)" : "rgba(255,255,255,.07)"; roundRect(ctx, x0 + 18, y - 50, 384, 100, 22); ctx.fill();
      ctx.fillStyle = r === 0 ? "#fde047" : "#fff"; ctx.font = "44px Jua"; ctx.textAlign = "center"; ctx.fillText(r + 1, x0 + 62, y + 2);
      drawFace(ctx, i, x0 + 142, y, 36, 5);
      ctx.fillStyle = "#fff"; ctx.font = "32px Jua"; ctx.textAlign = "left"; ctx.fillText(STORIES[i].name, x0 + 192, y - 12, 200);
      ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.font = "20px Jua"; ctx.fillText(STORIES[i].title, x0 + 192, y + 22, 200);
    }
  }

  function frame(dt, now) {
    update(dt, now);
    const c = st.cam;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, 1500, H); ctx.clip();
    ctx.translate(750, H / 2); ctx.scale(c.z, c.z); ctx.translate(-c.x, -c.y);
    ctx.drawImage(trackImg, 0, 0);
    // 바나나
    st.bananas.forEach((b) => {
      if (b.fly > 1) return;
      const q = at(b.p, b.off);
      ctx.save(); ctx.translate(q.x, q.y - b.fly * 160); ctx.rotate(b.fly * 12); ctx.globalAlpha = 1 - b.fly;
      ctx.strokeStyle = "#facc15"; ctx.lineWidth = 9; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(0, -6, 14, 0.3, Math.PI - 0.3); ctx.stroke();
      ctx.strokeStyle = "#713f12"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(-15, 4); ctx.stroke();
      ctx.restore();
    });
    // 카트 (뒤에 있는 카트부터)
    const draw = STORIES.map((_, i) => i).sort((a, b) => shown(a) - shown(b));
    draw.forEach((i) => drawKart(i, at(shown(i), laneOff(i, Math.max(0, st.t))), st.order.indexOf(i)));
    // 말풍선
    st.pops.forEach((p) => {
      const q = at(shown(p.i), laneOff(p.i, st.t));
      ctx.save(); ctx.globalAlpha = Math.min(1, 2 * (1.2 - p.t)); bigText(ctx, p.text, q.x, q.y - 60 - p.t * 40, 38, p.color, 9); ctx.restore();
    });
    ctx.restore();

    // 출발 신호등
    if (st.phase === "count" || (st.phase === "race" && st.t < 0.8)) {
      const go = st.phase === "race";
      ctx.fillStyle = "#111827"; roundRect(ctx, 750 - 190, 380, 380, 140, 30); ctx.fill();
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = go ? "#4ade80" : k < st.lights ? "#ef4444" : "#374151";
        ctx.beginPath(); ctx.arc(750 - 115 + k * 115, 450, 44, 0, 7); ctx.fill();
      }
    }
    drawPanel(dt);
    ctx.font = "40px Jua"; ctx.textAlign = "left"; ctx.textBaseline = "middle"; bigText(ctx, "🏁 사연 카트 레이스", 250, 50, 40, "#fff", 10);

    if (st.banner) {
      const b = st.banner; b.t += dt;
      const a = b.t < 0.15 ? b.t / 0.15 : Math.max(0, 1 - (b.t - 0.8) / 0.4);
      if (a <= 0) st.banner = null;
      else { ctx.save(); ctx.globalAlpha = a; ctx.translate(750, 300); const sc = b.t < 0.15 ? 0.6 + b.t / 0.15 * 0.6 : 1.2 - Math.min(0.2, b.t - 0.15); ctx.scale(sc, sc); bigText(ctx, b.text, 0, 0, 96, b.color, 16); ctx.restore(); }
    }
    if (st.phase === "freeze") bigText(ctx, "📸 결승!", 750, 300, 120, "#fde047", 18);
    if (st.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${st.flash})`; ctx.fillRect(0, 0, W, H); st.flash = Math.max(0, st.flash - dt * 2.5); }
    return st.done;
  }

  MODES.kart = { label: "🏎️ 카트 레이스", desc: "바나나·부스터 한 바퀴 승부", start, frame };
})();
