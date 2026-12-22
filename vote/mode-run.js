// 결과 발표 모드: 졸라맨 달리기 (race.html 이 불러옵니다)
(() => {
// =====================================================================
//  모드 1: 달리기 — 그리기
// =====================================================================
const TRACK_TOP = 205, START_X = 200, FINISH_X = 1760;
let LANE_H = 122; // 후보가 많으면 화면 안에 들어가게 줄여요 (start 에서)
const laneY = (i) => TRACK_TOP + LANE_H * i + LANE_H * 0.9; // 발 위치
const posX = (p) => START_X + (FINISH_X - START_X) * p;

function drawTrack(t) {
  // 하늘/관중석
  const sky = ctx.createLinearGradient(0, 0, 0, TRACK_TOP);
  sky.addColorStop(0, "#1e3a8a"); sky.addColorStop(1, "#3b82f6");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, TRACK_TOP);
  // 트랙
  for (let i = 0; i < N; i++) {
    ctx.fillStyle = i % 2 ? "#c2410c" : "#d9480f";
    ctx.fillRect(0, TRACK_TOP + LANE_H * i, W, LANE_H);
  }
  ctx.fillStyle = "#15803d"; ctx.fillRect(0, TRACK_TOP + LANE_H * N, W, H - TRACK_TOP - LANE_H * N);
  ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 4;
  for (let i = 0; i <= N; i++) { const y = TRACK_TOP + LANE_H * i; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // 거리 표시
  ctx.save(); ctx.globalAlpha = .18; ctx.lineWidth = 3; ctx.setLineDash([14, 14]);
  for (let q = 1; q < 4; q++) { const x = posX(q / 4); ctx.beginPath(); ctx.moveTo(x, TRACK_TOP); ctx.lineTo(x, TRACK_TOP + LANE_H * N); ctx.stroke(); }
  ctx.restore();
  // 출발선
  ctx.fillStyle = "#fff"; ctx.fillRect(START_X - 4, TRACK_TOP, 8, LANE_H * N);
  // 결승선 (체크무늬)
  const sq = 15;
  for (let y = TRACK_TOP, r = 0; y < TRACK_TOP + LANE_H * N; y += sq, r++)
    for (let c = 0; c < 3; c++) { ctx.fillStyle = (r + c) % 2 ? "#111" : "#fff"; ctx.fillRect(FINISH_X - 22 + c * sq, y, sq, sq); }
  // 레인 번호
  for (let i = 0; i < N; i++) {
    const y = TRACK_TOP + LANE_H * i + LANE_H / 2;
    ctx.fillStyle = STORIES[i].color; ctx.beginPath(); ctx.arc(46, y, 30, 0, 7); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = "36px Jua"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(STORIES[i].id, 46, y + 2);
  }
}

function drawRunner(i, x, foot, phase, run, rankTxt, glow) {
  const s = STORIES[i];
  const bob = run ? -Math.abs(Math.sin(phase)) * 7 : 0;
  const lean = run ? 0.22 : 0;
  const hipX = x, hipY = foot - 40 + bob;
  const shX = hipX + Math.sin(lean) * 30, shY = hipY - Math.cos(lean) * 30;
  const headR = 31, hx = shX + Math.sin(lean) * (headR + 4), hy = shY - Math.cos(lean) * (headR + 4);

  // 그림자
  ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.beginPath(); ctx.ellipse(x, foot + 2, 34, 7, 0, 0, 7); ctx.fill();
  ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#111827"; ctx.lineWidth = 7;
  const limb = (ax, ay, a1, l1, a2, l2) => {
    const kx = ax + Math.sin(a1) * l1, ky = ay + Math.cos(a1) * l1;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(kx, ky); ctx.lineTo(kx + Math.sin(a2) * l2, ky + Math.cos(a2) * l2); ctx.stroke();
  };
  const sw = run ? Math.sin(phase) : 0;
  // 다리 (허벅지 각도, 무릎은 뒤로 접힘)
  for (const d of [1, -1]) {
    const th = sw * 0.85 * d;
    const knee = run ? 0.25 + 0.95 * Math.max(0, Math.cos(phase + (d > 0 ? 0 : Math.PI))) : 0;
    limb(hipX, hipY, th, 21, th - knee, 21);
  }
  // 몸통 (사연 색 티셔츠)
  ctx.strokeStyle = s.color; ctx.lineWidth = 13;
  ctx.beginPath(); ctx.moveTo(hipX, hipY); ctx.lineTo(shX, shY); ctx.stroke();
  ctx.strokeStyle = "#111827"; ctx.lineWidth = 7;
  // 팔 (다리와 반대로)
  for (const d of [1, -1]) {
    const th = -sw * 1.0 * d + (run ? 0.1 : 0);
    limb(shX, shY + 4, th, 18, th + (run ? 1.5 : 0.2), 16);
  }
  // 머리 = 얼굴 사진
  if (glow) { ctx.save(); ctx.shadowColor = "#fde047"; ctx.shadowBlur = 30; }
  ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(hx, hy, headR + 5, 0, 7); ctx.fill();
  if (glow) ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, headR, 0, 7); ctx.clip();
  ctx.drawImage(faces[i], hx - headR, hy - headR, headR * 2, headR * 2); ctx.restore();

  // 순위·이름표 (뒤쪽에)
  if (rankTxt) {
    ctx.font = "26px Jua"; ctx.textBaseline = "middle"; ctx.textAlign = "left";
    const label = `${rankTxt}  ${s.name}`;
    const w = Math.min(ctx.measureText(label).width, 230) + 24;
    const lx = Math.max(84, hx - headR - 12 - w), ly = hy - 2;
    ctx.fillStyle = "rgba(17,24,39,.78)"; roundRect(ctx, lx, ly - 19, w, 38, 19); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillText(label, lx + 12, ly + 2, 230);
  }
}

// 상단: 실시간 순위 띠 (자리 바뀜이 부드럽게 보이도록)
const slots = []; // 시작할 때 후보 수만큼 채움 (주제마다 후보 수가 달라요)
function drawHUD(st) {
  ctx.textBaseline = "middle";
  ctx.font = "44px Jua"; ctx.textAlign = "left"; ctx.fillStyle = "#fff";
  ctx.fillText(`🏁 ${ITEM} 레이스`, 30, 44);
  // 남은 시간
  const left = Math.max(0, RACE_SECONDS - st.t);
  ctx.textAlign = "right"; ctx.font = "44px Jua";
  ctx.fillStyle = left < 4 && st.phase === "race" ? (Math.floor(st.t * 4) % 2 ? "#fde047" : "#f87171") : "#fff";
  ctx.fillText(st.phase === "race" ? left.toFixed(1) + "초" : st.phase === "count" ? "준비" : "결승!", W - 30, 44);
  // 진행 막대
  ctx.fillStyle = "rgba(255,255,255,.25)"; roundRect(ctx, 330, 34, 1260, 18, 9); ctx.fill();
  const pr = Math.min(1, st.t / RACE_SECONDS);
  const lead = st.order[0];
  ctx.fillStyle = STORIES[lead].color; roundRect(ctx, 330, 34, Math.max(18, 1260 * pr), 18, 9); ctx.fill();

  // 순위 띠
  const x0 = 330, gap = Math.min(180, 1500 / N), y = 135; // 인원이 많으면 간격을 좁혀요
  ctx.font = "24px Jua"; ctx.textAlign = "center";
  for (let i = 0; i < N; i++) {
    const target = st.order.indexOf(i);
    slots[i] += (target - slots[i]) * Math.min(1, st.dt * 7);
    const x = x0 + slots[i] * gap + 30;
    const r = target === 0 ? 38 : 30;
    ctx.fillStyle = STORIES[i].color; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip(); ctx.drawImage(faces[i], x - r, y - r, r * 2, r * 2); ctx.restore();
    ctx.fillStyle = "#fde047"; ctx.font = "28px Jua"; ctx.fillText(target + 1 + "위", x + 62, y - 14);
    ctx.fillStyle = "#fff"; ctx.font = "20px Jua"; ctx.fillText(STORIES[i].name, x + 62, y + 18, Math.min(90, gap - 66));
  }
  ctx.font = "30px Jua"; ctx.textAlign = "left"; ctx.fillStyle = "#fde047"; ctx.fillText("실시간", 200, y - 16);
  ctx.fillText("순위", 200, y + 20);
}

// =====================================================================
//  레이스 진행
// =====================================================================
let st = null;
const dust = [];

function start(votes, final) {
  LANE_H = Math.min(122, Math.floor((H - TRACK_TOP - 20) / N));
  const plan = makePlan(votes);
  st = {
    plan, votes, final, phase: "count", t: -3.2, dt: 0, last: performance.now(),
    p: STORIES.map(() => 0), order: STORIES.map((_, i) => i), leader: -1, lastSwap: -9, banner: null,
    beatT: 0, countShown: 4, frozen: 0, after: 0, flash: 0, doneAt: null,
  };
  STORIES.forEach((_, i) => (slots[i] = i));
  dust.length = 0;
  return st;
}

function frame(dt) {
  st.dt = dt;
  const T = RACE_SECONDS;

  if (st.phase === "count") {
    st.t += dt;
    const c = Math.ceil(-st.t);
    if (c < st.countShown && c >= 1) { st.countShown = c; sfx.count(); }
    if (st.t >= 0) { st.phase = "race"; st.t = 0; sfx.go(); st.banner = { text: "출발!", t: 0, color: "#fde047" }; }
  } else if (st.phase === "race") {
    st.t += dt;
    const u = Math.min(1, st.t / T);
    for (let i = 0; i < N; i++) st.p[i] = progress(st.plan, i, u);
    // 북소리: 막판으로 갈수록 빨라짐
    st.beatT -= dt;
    if (st.beatT <= 0) { sfx.beat(u > 0.8); st.beatT = 0.5 - 0.32 * u; }
    if (u >= 1) { st.phase = "freeze"; st.frozen = 0; st.flash = 1; sfx.finish(); }
  } else if (st.phase === "freeze") {
    st.frozen += dt;
    if (st.frozen > 1.1) { st.phase = "after"; st.after = 0; }
  } else if (st.phase === "after") {
    // 나머지 주자들도 결승선까지
    st.after += dt;
    for (let i = 0; i < N; i++) {
      const v = Math.max(speed(st.plan, i, 1), (1.02 - st.plan.f[i]) / (2.0 / T)) / T;
      const lim = 1.06 - st.final.indexOf(i) * 0.004;
      st.p[i] = Math.min(lim, st.p[i] + v * dt * (st.p[i] > 1 ? Math.max(0, (lim - st.p[i]) / 0.06) : 1));
    }
    if (st.after > 2.6) st.done = true;
  }

  // 현재 순위
  if (st.phase === "race" || st.phase === "count") {
    st.order = STORIES.map((_, i) => i).sort((a, b) => st.p[b] - st.p[a] || a - b);
  } else st.order = st.final.slice();
  const lead = st.order[0];
  if (st.phase === "race" && st.t > 1.2 && lead !== st.leader) {
    const gapOk = st.p[lead] - st.p[st.leader] > 0.002 || st.leader < 0;
    if (gapOk) {
      if (st.leader >= 0 && st.t - st.lastSwap > 0.7) {
        st.banner = { text: `역전! ${STORIES[lead].name} 선두!`, t: 0, color: STORIES[lead].color };
        sfx.swap();
      }
      st.leader = lead; st.lastSwap = st.t;
    }
  } else if (st.phase === "race" && st.leader < 0 && st.t > 0.6) st.leader = lead;

  // ---------- 그리기 ----------
  // 막판 카메라 살짝 흔들림
  const u = Math.max(0, st.t / T);
  if (st.phase === "race" && u > 0.85) ctx.translate((Math.random() - .5) * 4 * (u - .85) / .15, (Math.random() - .5) * 4 * (u - .85) / .15);
  drawTrack(st.t);

  // 먼지
  for (let i = 0; i < N; i++) {
    if (st.phase !== "race" && st.phase !== "after") break;
    if (Math.random() < 0.5) dust.push({ x: posX(st.p[i]) - 18, y: laneY(i) - 2, vx: -60 - Math.random() * 80, vy: -20 - Math.random() * 30, life: .5 });
  }
  for (let k = dust.length - 1; k >= 0; k--) {
    const d = dust[k];
    if (st.phase !== "freeze") { d.x += d.vx * dt; d.y += d.vy * dt; d.life -= dt; }
    if (d.life <= 0) { dust.splice(k, 1); continue; }
    ctx.fillStyle = `rgba(254,215,170,${d.life})`; ctx.beginPath(); ctx.arc(d.x, d.y, 6 + (0.5 - d.life) * 14, 0, 7); ctx.fill();
  }

  const running = st.phase === "race" || st.phase === "after";
  for (let i = 0; i < N; i++) {
    const rank = st.order.indexOf(i);
    const ph = st.p[i] * 2 * Math.PI * 34;
    const rk = st.phase === "count" ? "" : (st.phase === "race" ? rank + 1 + "위" : "");
    drawRunner(i, posX(st.p[i]), laneY(i), ph, running && st.p[i] < 1.055, rk, rank === 0 && st.phase === "race");
  }

  drawHUD(st);

  // 카운트다운 숫자
  if (st.phase === "count" && st.t > -3) {
    const c = Math.ceil(-st.t), frac = (-st.t) % 1;
    ctx.save(); ctx.translate(W / 2, H / 2 + 60); ctx.scale(1 + frac * .6, 1 + frac * .6);
    ctx.font = "260px Jua"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 16; ctx.strokeStyle = "#111827"; ctx.strokeText(c, 0, 0);
    ctx.fillStyle = "#fde047"; ctx.fillText(c, 0, 0); ctx.restore();
  }
  // 배너 (출발 / 역전)
  if (st.banner) {
    const b = st.banner; b.t += dt;
    const a = b.t < 0.15 ? b.t / 0.15 : Math.max(0, 1 - (b.t - 0.8) / 0.4);
    if (a <= 0) st.banner = null;
    else {
      ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, 560);
      const sc = b.t < 0.15 ? 0.6 + b.t / 0.15 * 0.6 : 1.2 - Math.min(0.2, (b.t - 0.15));
      ctx.scale(sc, sc); ctx.rotate(-0.04);
      ctx.font = "110px Jua"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.lineWidth = 18; ctx.strokeStyle = "#111827"; ctx.strokeText(b.text, 0, 0);
      ctx.fillStyle = b.color; ctx.fillText(b.text, 0, 0);
      ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.strokeText(b.text, 0, 0);
      ctx.restore();
    }
  }
  // 막판 긴장감
  if (st.phase === "race" && u > 0.8) {
    const pulse = (Math.sin(st.t * 14) + 1) / 2;
    ctx.save(); ctx.lineWidth = 30; ctx.strokeStyle = `rgba(239,68,68,${0.25 + pulse * 0.35})`; ctx.strokeRect(0, 0, W, H); ctx.restore();
    if (u > 0.86 && !st.banner) {
      ctx.save(); ctx.globalAlpha = 0.6 + pulse * 0.4; ctx.font = "64px Jua"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.lineWidth = 12; ctx.strokeStyle = "#111827"; ctx.strokeText("🔥 결승선이 코앞! 🔥", W / 2, 560);
      ctx.fillStyle = "#fff"; ctx.fillText("🔥 결승선이 코앞! 🔥", W / 2, 560); ctx.restore();
    }
  }
  // 결승 순간 사진 판정
  if (st.phase === "freeze") {
    ctx.save(); ctx.font = "120px Jua"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 18; ctx.strokeStyle = "#111827"; ctx.strokeText("📸 결승!", W / 2, 560);
    ctx.fillStyle = "#fde047"; ctx.fillText("📸 결승!", W / 2, 560); ctx.restore();
  }
  if (st.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${st.flash})`; ctx.fillRect(0, 0, W, H);
    st.flash = Math.max(0, st.flash - dt * 2.5);
  }
  return st.done;
}


MODES.run = { label: "🏃 2D 달리기", desc: "가벼운 버전 (느린 컴퓨터용)", start, frame };
})();
