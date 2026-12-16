// 결과 발표 모드: 용암 서바이벌 (race.html 이 불러옵니다)
//  · 7명이 용암 위 돌기둥에 서 있고, 스포트라이트 룰렛이 멈춘 사람이 한 명씩 떨어집니다 (7위 → 2위)
//  · 마지막 두 명은 1:1 결승. 남은 한 명이 우승!
(() => {
  const LAVA_Y = 905, PW = 158, S = 1.5;
  const px = (i) => W / 2 + (i - 3) * 252;
  const ptop = (i) => 600 + Math.abs(i - 3) * 22;
  let st = null, bg = null;

  function makeBg() {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#0f0524"); sky.addColorStop(0.55, "#3b0a2e"); sky.addColorStop(0.85, "#7c1d0b"); sky.addColorStop(1, "#c2410c");
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 160; k++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.7})`;
      g.beginPath(); g.arc(Math.random() * W, Math.random() * H * 0.5, Math.random() * 1.8, 0, 7); g.fill();
    }
    // 먼 화산
    const mount = (x0, w, h, col) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(x0 - w, LAVA_Y);
      g.lineTo(x0 - w * 0.18, LAVA_Y - h); g.lineTo(x0 + w * 0.18, LAVA_Y - h); g.lineTo(x0 + w, LAVA_Y); g.fill();
    };
    mount(300, 420, 330, "#1c0a1f"); mount(1650, 480, 380, "#1c0a1f"); mount(980, 600, 230, "#2a0f22");
    const glow = g.createRadialGradient(1650, LAVA_Y - 390, 5, 1650, LAVA_Y - 390, 160);
    glow.addColorStop(0, "rgba(251,146,60,.8)"); glow.addColorStop(1, "rgba(251,146,60,0)");
    g.fillStyle = glow; g.fillRect(1450, LAVA_Y - 560, 400, 360);
    return c;
  }

  // 스포트라이트가 멈추기까지의 깜빡임 순서 (점점 느려지다가 마지막에 target)
  function hops(t0, dur, alive, target, first = 0.07, grow = 1.17) {
    const times = [];
    let t = 0, iv = first;
    while (t < dur) { times.push(t); t += iv; iv *= grow; }
    const out = []; let next = target;
    for (let k = times.length - 1; k >= 0; k--) {
      out.unshift({ t: t0 + times[k], i: next });
      const opts = alive.filter((x) => x !== next);
      next = opts.length ? opts[Math.floor(Math.random() * opts.length)] : next;
    }
    return { list: out, end: t0 + times[times.length - 1] };
  }

  function start(votes, final) {
    if (!bg) bg = makeBg();
    const rankOf = (i) => 1 + votes.filter((v) => v > votes[i]).length;
    const tie = (i) => votes.filter((v) => v === votes[i]).length > 1;
    const alive = STORIES.map((_, i) => i);
    const rounds = [];
    let t = 2.6;
    const durs = [1.4, 1.5, 1.7, 2.0, 2.3];
    for (let r = 0; r < 5; r++) {
      const loser = final[6 - r];
      const h = hops(t, durs[r], alive.slice(), loser);
      rounds.push({ loser, hops: h.list, t0: t, land: h.end, fall: h.end + 0.55, label: (tie(loser) ? "공동 " : "") + rankOf(loser) + "위" });
      alive.splice(alive.indexOf(loser), 1);
      t = h.end + 0.55 + 1.25;
    }
    // 결승: 두 명 사이를 오가다가, 1위에서 한참 멈칫 → 반대쪽으로
    const [w, l] = [final[0], final[1]];
    const coWin = votes[w] === votes[l];
    const dh = hops(t + 1.2, 3.0, [w, l], w, 0.08, 1.14);
    const duel = { t0: t, hops: dh.list, land: dh.end + 1.1, fall: dh.end + 1.75, w, l, coWin, label: (tie(l) ? "공동 " : "") + rankOf(l) + "위" };
    if (!coWin) duel.hops.push({ t: dh.end + 1.1, i: l });
    duel.end = duel.fall + (coWin ? 0.4 : 1.4);
    st = {
      t: 0, votes, rounds, duel, cam: { x: W / 2, y: 560, z: 0.82 },
      fig: STORIES.map((_, i) => ({ state: "stand", y: 0, vy: 0, rot: 0, vx: 0, splashed: false })),
      pillar: STORIES.map((_, i) => ({ shake: 0, broken: false, sink: 0, cracks: makeCracks() })),
      parts: [], embers: [], signs: [], spot: { x: W / 2, on: 0, target: -1 }, banner: null, done: false,
      fired: new Set(), celebrate: -1, dim: 0,
    };
    return st;
  }
  function makeCracks() {
    const out = [];
    for (let k = 0; k < 4; k++) {
      const pts = []; let x = (Math.random() - .5) * PW * 0.6, y = 40 + Math.random() * 200;
      for (let j = 0; j < 4; j++) { pts.push([x, y]); x += (Math.random() - .5) * 30; y += 20 + Math.random() * 30; }
      out.push(pts);
    }
    return out;
  }
  const once = (key, fn) => { if (!st.fired.has(key)) { st.fired.add(key); fn(); } };
  const banner = (text, color = "#fde047", sub = "") => (st.banner = { text, sub, color, t: 0 });

  function crumble(i) {
    const x = px(i), y = ptop(i);
    for (let k = 0; k < 26; k++) st.parts.push({
      kind: "rock", x: x + (Math.random() - .5) * PW, y: y + Math.random() * 30, vx: (Math.random() - .5) * 300, vy: -100 - Math.random() * 250,
      r: 6 + Math.random() * 14, rot: Math.random() * 6, vr: (Math.random() - .5) * 10, life: 3,
    });
  }
  function splash(x) {
    for (let k = 0; k < 40; k++) st.parts.push({
      kind: "lava", x: x + (Math.random() - .5) * 60, y: LAVA_Y, vx: (Math.random() - .5) * 500, vy: -300 - Math.random() * 600, r: 5 + Math.random() * 10, life: 1.6,
    });
    for (let k = 0; k < 14; k++) st.parts.push({
      kind: "smoke", x: x + (Math.random() - .5) * 80, y: LAVA_Y - 10, vx: (Math.random() - .5) * 60, vy: -60 - Math.random() * 80, r: 20 + Math.random() * 25, life: 2.2,
    });
  }

  function update(dt) {
    st.t += dt;
    const t = st.t, R = st.rounds, D = st.duel;
    st.spot.on = 0; st.dim = Math.max(0, st.dim - dt * 2);
    let camT = { x: W / 2, y: 560, z: 1 };
    if (t < 2.6) {
      camT = { x: W / 2, y: 560, z: 1 };
      once("intro", () => { banner("🔥 최후의 1인은 누구? 🔥", "#fde047"); sfx.go(); });
    }
    // 일반 라운드
    for (const r of R) {
      if (t >= r.t0 && t < r.fall + 1.25) {
        once("r" + r.loser, () => { banner(`탈락할 ${r.label}는…?`, "#fff"); });
        if (t < r.fall) {
          st.dim = Math.min(1, st.dim + dt * 6);
          const cur = [...r.hops].reverse().find((h) => h.t <= t);
          if (cur) {
            st.spot.on = 1; st.spot.target = cur.i;
            once("h" + r.loser + "_" + cur.t, () => tone(cur.t === r.land ? 220 : 1100, cur.t === r.land ? 0.4 : 0.05, "square", 0.12));
          }
          if (t >= r.land) {
            st.pillar[r.loser].shake = 1;
            camT = { x: px(r.loser), y: ptop(r.loser) - 60, z: 1.35 };
          }
        } else {
          once("f" + r.loser, () => {
            const f = st.fig[r.loser]; f.state = "fall"; f.vy = -380; f.vx = (r.loser < 3 ? -1 : 1) * 60; f.rot = 0;
            st.pillar[r.loser].broken = true; crumble(r.loser);
            noise(0.6, 0.4, 200); tone(900, 1.0, "triangle", 0.15, 0, 120);
            banner(`${r.label} · ${STORIES[r.loser].name}`, STORIES[r.loser].color);
          });
          camT = { x: px(r.loser), y: Math.min(LAVA_Y - 150, ptop(r.loser) + st.fig[r.loser].y * 0.6), z: 1.2 };
        }
      }
    }
    // 결승
    if (t >= D.t0) {
      const alive2 = [D.w, D.l];
      const mid = (px(D.w) + px(D.l)) / 2, span = Math.abs(px(D.w) - px(D.l));
      once("duel", () => { banner("⚔️ 최후의 2인! ⚔️", "#fb923c"); sfx.swap(); });
      if (t < D.fall) {
        camT = { x: mid, y: 560, z: Math.min(1.6, 1400 / (span + 600)) };
        const cur = [...D.hops].reverse().find((h) => h.t <= t);
        if (cur) {
          st.dim = Math.min(1, st.dim + dt * 6);
          st.spot.on = 1; st.spot.target = cur.i;
          once("dh" + cur.t, () => tone(1100, 0.05, "square", 0.12));
        }
        st.beat = (st.beat || 0) - dt;
        if (st.beat <= 0 && t > D.t0 + 1.2) { sfx.beat(true); st.beat = Math.max(0.22, 0.55 - (t - D.t0) * 0.06); }
        if (t >= D.land) alive2.forEach((i) => (st.pillar[i].shake = i === D.l || D.coWin ? 1 : 0.2));
        if (t >= D.land && !D.coWin) camT = { x: px(D.l), y: ptop(D.l) - 60, z: 1.5 };
      } else {
        if (!D.coWin) once("dfall", () => {
          const f = st.fig[D.l]; f.state = "fall"; f.vy = -420; f.vx = (D.l < D.w ? -1 : 1) * 80;
          st.pillar[D.l].broken = true; crumble(D.l);
          noise(0.6, 0.4, 200); tone(900, 1.0, "triangle", 0.15, 0, 120);
          banner(`${D.label} · ${STORIES[D.l].name}`, STORIES[D.l].color);
        });
        if (t >= D.end - (D.coWin ? 0.4 : 0.2)) {
          once("win", () => {
            st.celebrate = t; sfx.fanfare();
            banner(D.coWin ? `👑 공동 우승! ${STORIES[D.w].name} · ${STORIES[D.l].name}` : `👑 우승! ${STORIES[D.w].name} 👑`, "#fde047");
          });
          camT = { x: D.coWin ? mid : px(D.w), y: ptop(D.w) - 120, z: D.coWin ? 1.3 : 1.6 };
        } else camT = { x: px(D.l), y: Math.min(LAVA_Y - 150, ptop(D.l) + st.fig[D.l].y * 0.6), z: 1.2 };
        if (st.celebrate > 0 && t > st.celebrate + 3.2) st.done = true;
      }
    }

    // 카메라
    const k = Math.min(1, dt * 3.2);
    st.cam.x += (camT.x - st.cam.x) * k; st.cam.y += (camT.y - st.cam.y) * k; st.cam.z += (camT.z - st.cam.z) * k;
    // 스포트라이트 이동
    if (st.spot.target >= 0) st.spot.x += (px(st.spot.target) - st.spot.x) * Math.min(1, dt * 22);

    // 떨어지는 사람
    st.fig.forEach((f, i) => {
      if (f.state !== "fall") return;
      f.vy += 1500 * dt; f.y += f.vy * dt; f.rot += dt * 5 * Math.sign(f.vx || 1);
      if (!f.splashed && ptop(i) + f.y > LAVA_Y + 20) {
        f.splashed = true; splash(px(i) + f.vx * 0.8); noise(0.8, 0.5, 150); f.state = "gone";
        const lbl = (st.rounds.find((r) => r.loser === i) || st.duel).label;
        f.signAt = st.t + 0.35; f.label = lbl;
      }
    });
    st.pillar.forEach((p, i) => {
      p.shake = Math.max(0, p.shake - dt * (st.fig[i].state === "stand" ? 0.3 : 3));
      if (p.broken) p.sink = Math.min(330, p.sink + dt * (p.sink < 40 ? 40 : 160));
    });
    for (let k2 = st.parts.length - 1; k2 >= 0; k2--) {
      const p = st.parts[k2];
      p.life -= dt;
      if (p.kind === "smoke") { p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 20; }
      else { p.vy += 1300 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.rot !== undefined) p.rot += p.vr * dt; }
      if (p.life <= 0 || (p.kind !== "smoke" && p.y > LAVA_Y + 30 && p.vy > 0)) st.parts.splice(k2, 1);
    }
    if (Math.random() < 0.6) st.embers.push({ x: Math.random() * W * 1.4 - W * 0.2, y: LAVA_Y, vy: -40 - Math.random() * 90, life: 2 + Math.random() * 2, w: Math.random() * 6 });
    for (let k2 = st.embers.length - 1; k2 >= 0; k2--) {
      const e = st.embers[k2]; e.life -= dt; e.y += e.vy * dt; e.x += Math.sin(st.t * 2 + e.w) * 20 * dt;
      if (e.life <= 0) st.embers.splice(k2, 1);
    }
    st.fig.forEach((f, i) => { if (f.signAt && st.t >= f.signAt) { st.signs.push({ i, label: f.label, t: 0 }); f.signAt = 0; } });
    st.signs.forEach((s) => (s.t += dt));
  }

  const lavaY = (x, t) => LAVA_Y + Math.sin(x * 0.01 + t * 2) * 6 + Math.sin(x * 0.023 - t * 1.3) * 4;

  function drawPillar(i) {
    const p = st.pillar[i];
    const sh = p.shake * (Math.random() - .5) * 10;
    const x = px(i) + sh, top = ptop(i) + p.sink;
    ctx.save();
    const gr = ctx.createLinearGradient(x - PW / 2, 0, x + PW / 2, 0);
    gr.addColorStop(0, "#78716c"); gr.addColorStop(0.35, "#57534e"); gr.addColorStop(1, "#1c1917");
    ctx.fillStyle = gr;
    ctx.beginPath();
    if (p.broken) {
      ctx.moveTo(x - PW / 2, top + 30);
      for (let k = 0; k <= 6; k++) ctx.lineTo(x - PW / 2 + (PW / 6) * k, top + 30 + (k % 2 ? 22 : 0));
    } else { ctx.moveTo(x - PW / 2, top); ctx.lineTo(x + PW / 2, top); }
    ctx.lineTo(x + PW / 2 - 10, H + 40); ctx.lineTo(x - PW / 2 + 10, H + 40); ctx.closePath(); ctx.fill();
    // 금
    ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 3;
    p.cracks.forEach((c) => { ctx.beginPath(); c.forEach(([cx, cy], k) => (k ? ctx.lineTo(x + cx, top + cy) : ctx.moveTo(x + cx, top + cy))); ctx.stroke(); });
    // 금 사이로 용암 빛 (흔들릴 때)
    if (p.shake > 0.05 && !p.broken) {
      ctx.strokeStyle = `rgba(251,146,60,${p.shake})`; ctx.lineWidth = 4;
      p.cracks.forEach((c) => { ctx.beginPath(); c.forEach(([cx, cy], k) => (k ? ctx.lineTo(x + cx, top + cy) : ctx.moveTo(x + cx, top + cy))); ctx.stroke(); });
    }
    if (!p.broken) {
      ctx.fillStyle = "#a8a29e"; roundRect(ctx, x - PW / 2 - 12, top - 6, PW + 24, 26, 10); ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.fillRect(x - PW / 2 - 6, top + 16, PW + 12, 5);
    }
    // 이름표
    const ny = top + 80;
    ctx.fillStyle = STORIES[i].color; ctx.beginPath(); ctx.arc(x, ny, 24, 0, 7); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = "30px Jua"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(STORIES[i].id, x, ny + 2);
    ctx.font = "28px Jua"; ctx.fillText(STORIES[i].name, x, ny + 50, PW - 10);
    ctx.restore();
  }

  function frame(dt) {
    update(dt);
    const t = st.t, c = st.cam;
    ctx.drawImage(bg, 0, 0);
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.scale(c.z, c.z); ctx.translate(-c.x, -c.y);

    // 용암 빛
    const glow = ctx.createLinearGradient(0, LAVA_Y - 260, 0, LAVA_Y);
    glow.addColorStop(0, "rgba(249,115,22,0)"); glow.addColorStop(1, "rgba(249,115,22,.35)");
    ctx.fillStyle = glow; ctx.fillRect(-W, LAVA_Y - 260, W * 3, 260);

    for (let i = 0; i < N; i++) drawPillar(i);

    // 사람들
    const D = st.duel;
    for (let i = 0; i < N; i++) {
      const f = st.fig[i];
      if (f.state === "gone") continue;
      const p = st.pillar[i];
      const spotted = st.spot.on && st.spot.target === i;
      const winner = st.celebrate > 0 && (i === D.w || (D.coWin && i === D.l));
      let x = px(i), foot = ptop(i) + p.sink - 6 + Math.sin(t * 3 + i) * 1.5;
      const o = { s: S, phase: t * 9 };
      if (f.state === "fall") { x += f.vx * (f.y / 400); foot += f.y; o.rot = f.rot; o.arms = 1; o.kick = 1; o.noShadow = true; }
      else if (winner) { const j = Math.abs(Math.sin((t - st.celebrate) * 7)); foot -= j * 50; o.arms = 1; o.glow = true; }
      else if (t < 2.6) { o.arms = 0.5 + 0.5 * Math.sin(t * 8 + i); }
      else if (p.shake > 0.3) { x += (Math.random() - .5) * 6; o.arms = 0.7; o.kick = 0.25; o.phase = t * 30; }
      else if (spotted) { x += (Math.random() - .5) * 3; o.arms = 0.3; }
      const head = drawFigure(ctx, i, x, foot, o);
      if (spotted || p.shake > 0.3) { // 식은땀
        ctx.fillStyle = "#7dd3fc"; ctx.beginPath(); ctx.ellipse(head.hx + head.r * 0.95, head.hy - head.r * 0.5 + ((t * 60) % 20), 6, 9, 0, 0, 7); ctx.fill();
      }
      if (winner) {
        ctx.font = `${head.r * 1.5}px Jua`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("👑", head.hx, head.hy - head.r * 1.45);
      }
    }

    // 돌 부스러기
    st.parts.forEach((p) => {
      if (p.kind !== "rock") return;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = "#78716c"; ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 0.8); ctx.restore();
    });

    // 용암 (앞)
    const lg = ctx.createLinearGradient(0, LAVA_Y - 10, 0, H + 100);
    lg.addColorStop(0, "#fde047"); lg.addColorStop(0.08, "#fb923c"); lg.addColorStop(0.4, "#dc2626"); lg.addColorStop(1, "#7f1d1d");
    ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(-W, H + 300);
    for (let x = -W; x <= W * 2; x += 20) ctx.lineTo(x, lavaY(x, t));
    ctx.lineTo(W * 2, H + 300); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(254,240,138,.8)"; ctx.lineWidth = 4; ctx.beginPath();
    for (let x = -W; x <= W * 2; x += 20) (x === -W ? ctx.moveTo(x, lavaY(x, t)) : ctx.lineTo(x, lavaY(x, t)));
    ctx.stroke();
    // 거품
    for (let k = 0; k < 14; k++) {
      const bx = ((k * 397 + t * 30) % (W + 400)) - 200, ph = (t * 0.9 + k * 0.37) % 1;
      ctx.fillStyle = `rgba(254,215,170,${0.7 * (1 - ph)})`;
      ctx.beginPath(); ctx.arc(bx, LAVA_Y + 25 + (k % 4) * 30, 4 + ph * 14, 0, 7); ctx.fill();
    }

    // 튀는 용암, 연기, 불씨
    st.parts.forEach((p) => {
      if (p.kind === "lava") { ctx.fillStyle = p.life > 1 ? "#fde047" : "#f97316"; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
      if (p.kind === "smoke") { ctx.fillStyle = `rgba(68,64,60,${Math.min(0.6, p.life / 2.2 * 0.6)})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
    });
    st.embers.forEach((e) => { ctx.fillStyle = `rgba(253,186,116,${Math.min(1, e.life / 2)})`; ctx.fillRect(e.x, e.y, 3, 3); });

    // 탈락 팻말
    st.signs.forEach((s) => {
      const x = px(s.i), y = LAVA_Y - 70 + Math.sin(t * 2 + s.i) * 5;
      const sc = Math.min(1, s.t * 4) * (1 + Math.max(0, 0.3 - s.t) );
      ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc); ctx.rotate(Math.sin(t * 1.5 + s.i) * 0.04);
      ctx.fillStyle = "#4c1d95"; ctx.fillRect(-4, 20, 8, 60);
      ctx.fillStyle = "#fef3c7"; roundRect(ctx, -105, -36, 210, 72, 14); ctx.fill();
      ctx.strokeStyle = STORIES[s.i].color; ctx.lineWidth = 6; ctx.stroke();
      drawFace(ctx, s.i, -66, 0, 24, 4);
      ctx.fillStyle = "#7c2d12"; ctx.font = "34px Jua"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(s.label, -34, -12, 130);
      ctx.fillStyle = "#374151"; ctx.font = "22px Jua"; ctx.fillText(STORIES[s.i].name, -34, 20, 130);
      ctx.restore();
    });

    // 어둡게 + 스포트라이트
    if (st.dim > 0) {
      ctx.fillStyle = `rgba(0,0,0,${0.45 * st.dim})`; ctx.fillRect(-W, -H, W * 3, H * 3);
      if (st.spot.on) {
        const sx = st.spot.x, sy = ptop(st.spot.target);
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        const cg2 = ctx.createLinearGradient(0, -100, 0, sy + 30);
        cg2.addColorStop(0, "rgba(255,255,200,0)"); cg2.addColorStop(1, "rgba(255,250,200,.32)");
        ctx.fillStyle = cg2; ctx.beginPath(); ctx.moveTo(sx - 30, -200); ctx.lineTo(sx + 30, -200); ctx.lineTo(sx + 130, sy + 20); ctx.lineTo(sx - 130, sy + 20); ctx.fill();
        ctx.fillStyle = "rgba(255,250,200,.35)"; ctx.beginPath(); ctx.ellipse(sx, sy + 10, 130, 22, 0, 0, 7); ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();

    // ---------- 화면 고정 글씨 ----------
    const aliveN = st.fig.filter((f) => f.state === "stand").length;
    ctx.font = "44px Jua"; ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillStyle = "#fff";
    ctx.fillText("🔥 용암 서바이벌", 30, 48);
    ctx.textAlign = "right"; ctx.fillStyle = "#fde047"; ctx.fillText(`생존 ${aliveN}명`, W - 30, 48);
    if (st.banner) {
      const b = st.banner; b.t += dt;
      const a = Math.min(1, b.t / 0.15);
      const sc = b.t < 0.2 ? 0.6 + (b.t / 0.2) * 0.5 : 1.1 - Math.min(0.1, (b.t - 0.2) * 0.3);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, 170); ctx.scale(sc, sc);
      bigText(ctx, b.text, 0, 0, 92, b.color, 16);
      ctx.restore();
    }
    return st.done;
  }

  MODES.survival = { label: "🌋 용암 서바이벌", desc: "7위부터 한 명씩 탈락!", start, frame };
})();
