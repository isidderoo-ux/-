// 3D 결과 모드 공통 엔진 (경마·수영·눈썰매가 함께 씁니다)
//  · cfg.hq 를 켜면 고화질판(mode3d-hq.js): 실제 하늘, 부드러운 그림자, 색 보정, 화질 자동 조절
//  · 카운트다운 → 20초 레이스 → 결승 정지 → 마무리 → 결과 화면
//  · 실시간 순위판, 역전 배너, 이름표, 사건 팝업, 중계 카메라 전환
//  · 각 모드는 경기장(build), 선수 배치(place), 카메라 위치(shots)만 만들면 됩니다
import * as THREE from "./lib/three.min.js";
import { setupQuality, faceSprite, headShadow } from "./mode3d-hq.js?v=20261217hq2";
export { THREE };

// ---------------------------------------------------------------- 도우미
export function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
export function faceTexture(i) {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = STORIES[i].color; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(128, 128, 106, 0, 7); g.clip(); g.drawImage(faces[i], 22, 22, 212, 212); g.restore();
  });
}
// 간판 글씨
export function signTex(text, { w = 1024, h = 220, size = 120, fg = "#fde047", bg = "#0f172a", border = "#fde047" } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 40); g.fill();
    if (border) { g.strokeStyle = border; g.lineWidth = 10; g.stroke(); }
    g.fillStyle = fg; g.font = `${size}px Jua, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, w / 2, h / 2 + 6, w - 60);
  });
}
export function numTex(i, bg = "#fff") {
  return canvasTex(64, 64, (g) => { g.fillStyle = bg; g.fillRect(0, 0, 64, 64); g.fillStyle = "#111"; g.font = "46px Jua, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(STORIES[i].id, 32, 36); });
}
export const mat = (c, r = 0.6, m = 0, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...extra });
export const glow = (c, o = 0.9) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
export const rnd = (a, b) => a + Math.random() * (b - a);
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// 관절 있는 졸라맨 (앞 = +x, 엉덩이가 원점). 얼굴은 항상 카메라를 보는 스프라이트
export function makeStick(i, opt = {}) {
  if (opt.hq) return makeStickHQ(i, opt);
  const { hip = 0.2, head = 2.3, shirt } = opt;
  const black = mat(0x111827, 0.6), cloth = mat(new THREE.Color(shirt || STORIES[i].color), 0.5);
  const body = new THREE.Group();
  const limb = (r, len, m) => { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), m); c.position.y = -len / 2; g.add(c); return g; };
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 1.5, 10), cloth); torso.position.y = 0.75; body.add(torso);
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const thigh = limb(0.13, 1.0, black); thigh.position.set(0, 0, s * hip); body.add(thigh);
    const shin = limb(0.12, 1.0, black); shin.position.y = -1.0; thigh.add(shin);
    legs.push({ thigh, shin });
    const up = limb(0.11, 0.75, black); up.position.set(0, 1.35, s * 0.36); body.add(up);
    const fore = limb(0.1, 0.7, black); fore.position.y = -0.75; up.add(fore);
    arms.push({ up, fore });
  }
  const face = new THREE.Sprite(new THREE.SpriteMaterial({ map: faceTexture(i) }));
  face.scale.set(head, head, 1); face.position.y = 1.5 + head * 0.5; body.add(face);
  return { body, legs, arms, face };
}
// 고화질 졸라맨: 매끈한 캡슐 팔다리, 관절, 광택 있는 옷, 그림자
function makeStickHQ(i, { hip = 0.2, head = 2.3, shirt } = {}) {
  const black = mat(0x1f2937, 0.45);
  const cloth = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(shirt || STORIES[i].color), roughness: 0.6, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff) });
  const body = new THREE.Group();
  const joint = (r, m) => { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), m); s.castShadow = true; return s; };
  const limb = (r, len, m) => { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - r * 2, 4, 10), m); c.position.y = -len / 2; c.castShadow = true; g.add(c); return g; };
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.95, 6, 14), cloth); torso.position.y = 0.78; torso.castShadow = true; body.add(torso);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.3, 8), black); neck.position.y = 1.55; body.add(neck);
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const thigh = limb(0.14, 1.0, black); thigh.position.set(0, 0, s * hip); body.add(thigh);
    const knee = joint(0.13, black); knee.position.y = -1.0; thigh.add(knee);
    const shin = limb(0.12, 1.0, black); shin.position.y = -1.0; thigh.add(shin);
    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 4, 8), mat(0xf8fafc, 0.4)); foot.rotation.z = Math.PI / 2; foot.position.set(0.12, -1.0, 0); foot.castShadow = true; shin.add(foot);
    legs.push({ thigh, shin });
    const up = limb(0.11, 0.75, black); up.position.set(0, 1.35, s * 0.36); body.add(up);
    up.add(joint(0.15, cloth));
    const elbow = joint(0.1, black); elbow.position.y = -0.75; up.add(elbow);
    const fore = limb(0.1, 0.7, black); fore.position.y = -0.75; up.add(fore);
    const hand = joint(0.12, black); hand.position.y = -0.72; fore.add(hand);
    arms.push({ up, fore });
  }
  const face = faceSprite(i, head); face.position.y = 1.5 + head * 0.5; body.add(face);
  const hs = headShadow(head * 0.4); hs.position.copy(face.position); body.add(hs);
  return { body, legs, arms, face };
}
// 만세
export function cheer(s, t, k = 0) {
  s.arms.forEach((A, j) => { A.up.rotation.z = Math.PI - 0.4 + Math.sin(t * 12 + j * 2 + k) * 0.25; A.up.rotation.x = j ? 0.45 : -0.45; A.fore.rotation.z = 0.1; });
}

// 연기·물보라·눈가루 알갱이
export function makePuffs(scene, n = 200, { toneMapped = true } = {}) {
  const tex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const pool = [];
  for (let k = 0; k < n; k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped }));
    s.visible = false; scene.add(s); pool.push({ s, life: 0 });
  }
  return {
    spawn(x, y, z, o = {}) {
      const p = pool.find((q) => q.life <= 0); if (!p) return;
      p.life = p.max = o.life || 0.8; p.s.visible = true; p.s.position.set(x, y, z);
      p.v = [o.vx || 0, o.vy || 0, o.vz || 0]; p.g = o.gravity || 0; p.grow = o.grow ?? 2; p.op = o.op ?? 0.5; p.size = o.size || 1;
      p.s.material.color.set(o.color ?? 0xffffff);
    },
    update(dt) {
      pool.forEach((p) => {
        if (p.life <= 0) return;
        p.life -= dt; p.v[1] -= p.g * dt;
        p.s.position.x += p.v[0] * dt; p.s.position.y += p.v[1] * dt; p.s.position.z += p.v[2] * dt;
        const age = 1 - p.life / p.max, s = p.size * (1 + age * p.grow);
        p.s.scale.set(s, s, 1); p.s.material.opacity = Math.max(0, 1 - age) * p.op;
        if (p.life <= 0) p.s.visible = false;
      });
    },
    clear() { pool.forEach((p) => { p.life = 0; p.s.visible = false; }); },
  };
}

// 관중 (InstancedMesh). seats: [[x,y,z], ...]
export function makeCrowd(scene, seats) {
  const crowd = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 8, 6), mat(0xffffff, 0.7), seats.length);
  const palette = ["#f87171", "#fbbf24", "#60a5fa", "#f472b6", "#ffffff", "#34d399", "#a78bfa", "#fb923c"].map((c) => new THREE.Color(c));
  seats.forEach((_, k) => crowd.setColorAt(k, palette[(k * 7) % palette.length]));
  scene.add(crowd);
  const m4 = new THREE.Matrix4();
  return {
    mesh: crowd,
    jump(t, hype) { seats.forEach(([x, y, z], k) => { m4.makeTranslation(x, y + Math.max(0, Math.sin(t * 9 + k * 1.7)) * 0.45 * hype, z); crowd.setMatrixAt(k, m4); }); crowd.instanceMatrix.needsUpdate = true; },
  };
}

// ---------------------------------------------------------------- 모드 등록
export function registerRace(cfg) {
  let renderer = null, scene, camera, glCanvas, world = null, st = null, q = null;
  const C = Object.assign({
    limBase: 1.035, limStep: 0.004, finishAt: 0.86, shotLen: 3.2, swapShot: "side",
    goText: "출발!", freezeText: "📸 결승!", lastText: "🔥 결승선이 코앞! 🔥", stages: [],
  }, cfg);

  function findEvents(plan) {
    const ev = [];
    for (let i = 0; i < N; i++) {
      const f = plan.f[i] || 1;
      let lastSlow = -1, lastFast = -1, n = 0;
      for (let u = 0.06; u < 0.95; u += 0.004) {
        const a = speed(plan, i, u - 0.004), b = speed(plan, i, u), c = speed(plan, i, u + 0.004);
        if (b < a && b <= c && b < 0.8 * f && u - lastSlow > 0.15 && n < 3) { ev.push({ type: "slow", i, u: Math.max(0.06, u - 0.03) }); lastSlow = u; n++; }
        if (b > a && b >= c && b > 1.25 * f && u - lastFast > 0.12) { ev.push({ type: "fast", i, u: Math.max(0.04, u - 0.04) }); lastFast = u; }
      }
    }
    return ev;
  }
  function ensure() {
    if (renderer) return;
    glCanvas = document.createElement("canvas");
    glCanvas.style.cssText = "position:fixed;display:none;";
    document.body.insertBefore(glCanvas, document.getElementById("cv"));
    renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: "high-performance" });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    if (C.shadows) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(50, W / H, 0.3, C.hq ? 6000 : 2000);
    // 고화질판: 실제 하늘·그림자·후처리 (화질 "보통"이면 후처리 없이)
    if (C.hq) q = setupQuality(renderer, scene, camera, C.label3);
    world = C.build(scene, camera, renderer, q);
    if (q) q.sun = world.sun || null;
  }
  function start(votes, final) {
    ensure();
    const plan = makePlan(votes);
    st = {
      plan, final, events: findEvents(plan), phase: "count", t: -3.4, p: STORIES.map(() => 0), order: STORIES.map((_, i) => i),
      leader: -1, lastSwap: -9, banner: null, pops: [], slow: STORIES.map(() => -9), fast: STORIES.map(() => -9), slot: STORIES.map((_, i) => i),
      countShown: 4, frozen: 0, after: 0, flash: 0, beatT: 0, done: false, lastLap: false, stage: 0, finT: -1,
      shot: { type: C.startShot, since: -3.4, fixed: null }, camPos: V(), look: V(), cut: true,
    };
    C.reset(world, st);
    q?.reset();
    glCanvas.style.display = "block";
    return st;
  }
  function stop() { if (glCanvas) glCanvas.style.display = "none"; }

  function update(dt) {
    const T = RACE_SECONDS;
    if (st.phase === "count") {
      st.t += dt;
      const c = Math.ceil(-st.t);
      if (c < st.countShown && c >= 1 && st.t > -3) { st.countShown = c; sfx.count(); }
      if (st.t >= 0) { st.phase = "race"; st.t = 0; sfx.go(); C.onGo?.(world, st); st.banner = { text: C.goText, t: 0, color: "#fde047" }; }
    } else if (st.phase === "race") {
      st.t += dt;
      const u = Math.min(1, st.t / T);
      for (let i = 0; i < N; i++) st.p[i] = progress(st.plan, i, u);
      st.events.forEach((e) => {
        if (e.done || u < e.u) return;
        e.done = true;
        const d = C[e.type];
        st[e.type][e.i] = st.t;
        st.pops.push({ text: d.text, i: e.i, color: d.color, t: 0 });
        d.sound?.();
        C.onEvent?.(world, st, e);
      });
      st.beatT -= dt;
      if (st.beatT <= 0) { sfx.beat(u > 0.8); st.beatT = 0.5 - 0.32 * u; }
      const lp = st.p[st.order[0]];
      if (st.stage < C.stages.length && lp > C.stages[st.stage][0]) {
        const [, text, color] = C.stages[st.stage++];
        if (!st.banner || st.banner.t > 0.8) st.banner = { text, t: 0, color };
      }
      if (u > C.finishAt && !st.lastLap) { st.lastLap = true; st.banner = { text: C.lastText, t: 0, color: "#fb923c" }; }
      if (u >= 1) { st.phase = "freeze"; st.frozen = 0; st.flash = 1; st.finT = 0; sfx.finish(); C.onFinish?.(world, st); }
    } else if (st.phase === "freeze") {
      st.frozen += dt;
      if (st.frozen > 1.1) { st.phase = "after"; st.after = 0; }
    } else if (st.phase === "after") {
      st.after += dt;
      for (let i = 0; i < N; i++) {
        const lim = C.limBase - st.final.indexOf(i) * C.limStep;
        const v = Math.max(speed(st.plan, i, 1), (lim + 0.01 - st.plan.f[i]) / (2.0 / T)) / T;
        st.p[i] = Math.min(lim, st.p[i] + v * dt * (st.p[i] > 1 ? Math.max(0.05, (lim - st.p[i]) / 0.05) : 1));
      }
      if (st.after > 2.8) st.done = true;
    }
    if (st.finT >= 0) st.finT += dt;
    if (st.phase === "race" || st.phase === "count") st.order = STORIES.map((_, i) => i).sort((a, b) => st.p[b] - st.p[a] || a - b);
    else st.order = st.final.slice();
    const lead = st.order[0];
    if (st.phase === "race" && st.t > 1.5 && lead !== st.leader && (st.leader < 0 || st.p[lead] - st.p[st.leader] > 0.002)) {
      if (st.leader >= 0 && st.t - st.lastSwap > 0.8) {
        st.banner = { text: `역전! ${STORIES[lead].name} 선두!`, t: 0, color: STORIES[lead].color }; sfx.swap();
        if (!st.lastLap && st.t - st.shot.since > 1.2 && C.swapShot) setShot(C.swapShot);
      }
      st.leader = lead; st.lastSwap = st.t;
    }
    st.pops.forEach((p) => (p.t += dt)); st.pops = st.pops.filter((p) => p.t < 1.2);
  }

  function setShot(type) { st.shot = { type, since: st.t, fixed: null }; st.cut = true; }
  function camera3(dt) {
    const u = st.t / RACE_SECONDS;
    if (st.phase === "race") {
      if (u > C.finishAt && st.shot.type !== C.finishShot) setShot(C.finishShot);
      else if (st.shot.type === C.startShot && st.t > (C.startLen || 1.6)) setShot(C.firstShot || C.shotCycle[0]);
      else if (![C.finishShot, C.startShot].includes(st.shot.type) && st.t - st.shot.since > C.shotLen) {
        const next = C.shotCycle.filter((s) => s !== st.shot.type && (!C.shotOK || C.shotOK(s, world, st)));
        setShot(next[Math.floor(Math.random() * next.length)]);
      }
    }
    const s = C.shots[st.shot.type](world, st, camera);
    const fov = s.fov || 50;
    if (camera.fov !== fov) { camera.fov += (fov - camera.fov) * (st.cut ? 1 : Math.min(1, dt * 4)); camera.updateProjectionMatrix(); }
    st.camPos.lerp(s.pos, st.cut ? 1 : 1 - Math.exp(-dt * 5)); st.look.lerp(s.look, st.cut ? 1 : 1 - Math.exp(-dt * 7));
    st.cut = false;
    camera.position.copy(st.camPos); camera.lookAt(st.look);
    C.afterCamera?.(world, st, camera);
  }

  function project(v) {
    const p = v.clone().project(camera);
    return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H, ok: p.z < 1 && p.z > -1 };
  }
  function drawHUD(dt) {
    ctx.textBaseline = "middle";
    if (st.phase === "race") STORIES.forEach((_, i) => {
      const s = project(C.label(world, st, i));
      if (!s.ok || s.x < -50 || s.x > W + 50 || s.y < -30 || s.y > H + 30) return;
      const rk = st.order.indexOf(i), label = `${rk + 1}위 ${STORIES[i].name}`;
      ctx.font = "24px Jua"; const w = ctx.measureText(label).width + 22;
      ctx.fillStyle = rk === 0 ? "rgba(250,204,21,.95)" : "rgba(17,24,39,.75)"; roundRect(ctx, s.x - w / 2, s.y - 17, w, 34, 17); ctx.fill();
      ctx.fillStyle = rk === 0 ? "#111827" : "#fff"; ctx.textAlign = "center"; ctx.fillText(label, s.x, s.y + 1);
    });
    st.pops.forEach((p) => {
      const s = project(C.label(world, st, p.i).add(V(0, 1.6, 0)));
      if (!s.ok) return;
      ctx.save(); ctx.globalAlpha = Math.min(1, 2 * (1.2 - p.t)); bigText(ctx, p.text, s.x, s.y - 30 - p.t * 50, 44, p.color, 10); ctx.restore();
    });
    const x0 = 24, top = 120;
    ctx.fillStyle = "rgba(15,23,42,.72)"; roundRect(ctx, x0, top - 70, 370, 7 * 96 + 90, 26); ctx.fill();
    ctx.fillStyle = "#fde047"; ctx.font = "34px Jua"; ctx.textAlign = "left"; ctx.fillText(`${C.icon} 실시간 순위`, x0 + 24, top - 30);
    for (let i = 0; i < N; i++) {
      const r = st.order.indexOf(i);
      st.slot[i] += (r - st.slot[i]) * Math.min(1, dt * 7);
      const y = top + 45 + st.slot[i] * 96;
      ctx.fillStyle = r === 0 ? "rgba(253,224,71,.25)" : "rgba(255,255,255,.08)"; roundRect(ctx, x0 + 12, y - 42, 346, 84, 20); ctx.fill();
      ctx.fillStyle = r === 0 ? "#fde047" : "#fff"; ctx.font = "38px Jua"; ctx.textAlign = "center"; ctx.fillText(r + 1, x0 + 50, y + 2);
      drawFace(ctx, i, x0 + 120, y, 31, 5);
      ctx.fillStyle = "#fff"; ctx.font = "28px Jua"; ctx.textAlign = "left"; ctx.fillText(STORIES[i].name, x0 + 164, y - 10, 180);
      ctx.fillStyle = "rgba(255,255,255,.65)"; ctx.font = "18px Jua"; ctx.fillText(STORIES[i].title, x0 + 164, y + 20, 180);
    }
    const left = Math.max(0, RACE_SECONDS - Math.max(0, st.t));
    ctx.fillStyle = "rgba(15,23,42,.72)"; roundRect(ctx, W / 2 - 270, 22, 540, 70, 35); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.2)"; roundRect(ctx, W / 2 - 240, 64, 480, 12, 6); ctx.fill();
    ctx.fillStyle = "#4ade80"; roundRect(ctx, W / 2 - 240, 64, Math.max(12, 480 * Math.min(1, Math.max(0, st.t) / RACE_SECONDS)), 12, 6); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "30px Jua"; ctx.textAlign = "center";
    ctx.fillText(st.phase === "race" ? `${C.icon} ${C.title} · ${left.toFixed(1)}초` : st.phase === "count" ? `${C.icon} ${C.title} · 준비` : "🏁 결승!", W / 2, 44);
    if (st.phase === "count" && st.t > -3) {
      const c = Math.ceil(-st.t), frac = (-st.t) % 1;
      ctx.save(); ctx.translate(W / 2 + 180, H / 2); ctx.scale(1 + frac * .5, 1 + frac * .5); bigText(ctx, c, 0, 0, 240, "#fde047", 18); ctx.restore();
    }
    if (st.banner) {
      const b = st.banner; b.t += dt;
      const a = b.t < 0.15 ? b.t / 0.15 : Math.max(0, 1 - (b.t - 0.9) / 0.4);
      if (a <= 0) st.banner = null;
      else { ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2 + 180, 220); const sc = b.t < 0.15 ? 0.6 + b.t / 0.15 * 0.6 : 1.2 - Math.min(0.2, b.t - 0.15); ctx.scale(sc, sc); bigText(ctx, b.text, 0, 0, 100, b.color, 16); ctx.restore(); }
    }
    if (st.phase === "freeze") {
      if (C.photoFinish) { ctx.fillStyle = "rgba(120,80,30,.28)"; ctx.fillRect(0, 0, W, H); }
      bigText(ctx, C.freezeText, W / 2 + 180, 220, 120, "#fde047", 18);
    }
    if (st.lastLap && st.phase === "race") {
      const pulse = (Math.sin(st.t * 14) + 1) / 2;
      ctx.save(); ctx.lineWidth = 26; ctx.strokeStyle = `rgba(239,68,68,${0.2 + pulse * 0.3})`; ctx.strokeRect(0, 0, W, H); ctx.restore();
    }
    if (st.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${st.flash})`; ctx.fillRect(0, 0, W, H); st.flash = Math.max(0, st.flash - dt * 2.5); }
  }

  function fitCanvas() {
    const w = Math.round(W * view.s), h = Math.round(H * view.s), pr = q ? q.pixelRatio(view.dpr) : Math.min(view.dpr, 1.5);
    const key = `${w}x${h}x${pr}${q ? q.key() : ""}`;
    if (glCanvas.dataset.size !== key) {
      glCanvas.dataset.size = key;
      if (q) q.resize(w, h, pr); else { renderer.setPixelRatio(pr); renderer.setSize(w, h, false); }
      Object.assign(glCanvas.style, { left: view.x + "px", top: view.y + "px", width: w + "px", height: h + "px" });
    }
  }
  function frame(dt) {
    q?.watch(dt, st.phase === "count" && st.t > -2.6);
    update(dt); C.place(world, st, dt); camera3(dt); fitCanvas();
    if (q) q.render(dt); else renderer.render(scene, camera);
    drawHUD(dt);
    return st.done;
  }

  const glOK = (() => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) { return false; } })();
  if (glOK) {
    MODES[C.key] = { label: C.label3, desc: C.desc, transparent: true, start, frame, stop };
    renderModes();
  }
}
