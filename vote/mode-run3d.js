// 결과 발표 모드: 3D 장애물 달리기 (race.html 이 불러옵니다)
//  · 경기장 직선 7레인, 허들 5줄. 졸라맨들이 허들을 넘으며 달립니다
//  · 허들에 걸려 넘어지는 "꽈당!", 치고 나가는 "전력질주!"로 순위가 바뀌고
//  · 실제 득표 순서대로 결승 테이프를 끊습니다
import * as THREE from "./lib/three.min.js";

const LEN = 150, LANE = 2.6;                       // 트랙 길이, 레인 폭
const HURDLES = [0.17, 0.34, 0.51, 0.68, 0.84];     // 허들 위치 (진행률)
const laneZ = (i) => (i - (N - 1) / 2) * LANE;
const xOf = (p) => p * LEN;

let renderer = null, scene, camera, glCanvas, world = null, st = null;

// ---------------------------------------------------------------- 도우미
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function faceTexture(i) {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = STORIES[i].color; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(128, 128, 106, 0, 7); g.clip(); g.drawImage(faces[i], 22, 22, 212, 212); g.restore();
  });
}
const mat = (c, r = 0.6, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });

// ---------------------------------------------------------------- 경기장
function buildWorld() {
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcfe3fb, 140, 330);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), new THREE.MeshBasicMaterial({
    side: THREE.BackSide, fog: false,
    map: canvasTex(16, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#1e40af"); gr.addColorStop(0.42, "#60a5fa"); gr.addColorStop(0.5, "#e0f2fe"); gr.addColorStop(1, "#e0f2fe"); g.fillStyle = gr; g.fillRect(0, 0, w, h); }),
  }));
  sky.position.x = LEN / 2; scene.add(sky);
  scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 1.5));
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.7);
  sun.position.set(LEN / 2 - 40, 120, -60); sun.target.position.set(LEN / 2, 0, 0); scene.add(sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 50, bottom: -50, near: 10, far: 320 });
  sun.shadow.bias = -0.0005; scene.add(sun);

  // 잔디와 트랙
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(800, 500), new THREE.MeshStandardMaterial({ roughness: 1,
    map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#4d7c0f"; g.fillRect(0, 0, w, h); g.fillStyle = "#5a8f14"; g.fillRect(0, 0, w / 2, h); }, [60, 40]) }));
  grass.rotation.x = -Math.PI / 2; grass.position.x = LEN / 2; grass.receiveShadow = true; scene.add(grass);
  const tw = LANE * N + 3;
  const track = new THREE.Mesh(new THREE.PlaneGeometry(LEN + 60, tw), new THREE.MeshStandardMaterial({ roughness: 0.9,
    map: canvasTex(2048, 512, (g, w, h) => {
      g.fillStyle = "#c2410c"; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 2500; k++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
      g.fillStyle = "#fff";
      const lane = h * (LANE / tw), off = h * (1.5 / tw);
      for (let k = 0; k <= N; k++) g.fillRect(0, off + k * lane - 3, w, 6);
      // 출발선·결승선
      const sx = w * (30 / (LEN + 60)), fx = w * ((30 + LEN) / (LEN + 60));
      g.fillRect(sx - 5, off, 10, lane * N);
      const sq = lane * N / 14;
      for (let r = 0; r < 14; r++) for (let c = 0; c < 3; c++) { g.fillStyle = (r + c) % 2 ? "#111" : "#fff"; g.fillRect(fx - sq * 1.5 + c * sq, off + r * sq, sq, sq); }
      // 레인 번호
      g.font = `${lane * 0.6}px Jua, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      for (let k = 0; k < N; k++) {
        g.save(); g.translate(sx - lane * 0.9, off + (k + 0.5) * lane); g.rotate(Math.PI / 2);
        g.fillStyle = "#fff"; g.fillText(STORIES[k].id, 0, 0); g.restore();
      }
    }) }));
  track.rotation.x = -Math.PI / 2; track.position.set(LEN / 2, 0.04, 0); track.receiveShadow = true; scene.add(track);

  // 허들 (레인마다 따로 — 걸려서 넘어질 수 있게)
  const hurdles = [];
  const barTex = canvasTex(128, 16, (g, w, h) => { for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? "#fff" : "#dc2626"; g.fillRect(k * 16, 0, 16, h); } });
  const barMat = new THREE.MeshStandardMaterial({ map: barTex, roughness: 0.5 }), legMat = mat(0xd1d5db, 0.4, 0.5);
  HURDLES.forEach((hp, h) => {
    hurdles.push(STORIES.map((_, i) => {
      const g = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.35, LANE * 0.8), barMat); bar.position.y = 1.15; bar.castShadow = true; g.add(bar);
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.2, 0.1), legMat); leg.position.set(0, 0.6, s * LANE * 0.38); leg.castShadow = true; g.add(leg);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.12), legMat); foot.position.set(-0.35, 0.04, s * LANE * 0.38); g.add(foot);
      }
      g.position.set(xOf(hp), 0, laneZ(i)); scene.add(g);
      return { g, fall: 0 };
    }));
  });

  // 관중석 (반대편 직선 쪽) + 전광판
  const stand = new THREE.Group(), standMat = mat(0x334155, 0.8);
  const seats = [];
  for (let r = 0; r < 7; r++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(LEN + 50, 1.3 + r * 1.3, 2.2), standMat);
    step.position.set(0, (1.3 + r * 1.3) / 2, r * 2.2); step.receiveShadow = true; stand.add(step);
    for (let c = 0; c < 120; c++) seats.push([-(LEN + 46) / 2 + c * ((LEN + 46) / 120) + (Math.random() - .5) * 0.4, 1.3 + r * 1.3 + 0.55, r * 2.2]);
  }
  const crowd = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 8, 6), mat(0xffffff, 0.7), seats.length);
  const palette = ["#f87171", "#fbbf24", "#60a5fa", "#f472b6", "#ffffff", "#34d399", "#a78bfa", "#fb923c"].map((c) => new THREE.Color(c));
  seats.forEach((_, k) => crowd.setColorAt(k, palette[(k * 7) % palette.length]));
  stand.add(crowd);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(LEN + 54, 0.5, 9), mat(0x1d4ed8, 0.5)); roof.position.set(0, 12.5, 8); stand.add(roof);
  stand.position.set(LEN / 2, 0, tw / 2 + 6); scene.add(stand);
  const board = new THREE.Mesh(new THREE.BoxGeometry(34, 9, 0.6), [mat(0x111827), mat(0x111827), mat(0x111827), mat(0x111827), mat(0x111827),
    new THREE.MeshBasicMaterial({ map: canvasTex(1024, 270, (g, w, h) => { g.fillStyle = "#0f172a"; g.fillRect(0, 0, w, h); g.fillStyle = "#fde047"; g.font = "110px Jua, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("🏃 사연 장애물 달리기", w / 2, h / 2 + 6); }) })]);
  board.position.set(LEN / 2, 22, tw / 2 + 26); board.rotation.y = Math.PI; scene.add(board);
  for (const x of [LEN / 2 - 14, LEN / 2 + 14]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 18, 0.8), mat(0x475569)); p.position.set(x, 9, tw / 2 + 26.5); scene.add(p); }

  // 반대편: 광고판과 나무
  const ad = canvasTex(1024, 64, (g, w, h) => { const cs = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#0ea5e9", "#6366f1", "#d946ef"]; for (let k = 0; k < 7; k++) { g.fillStyle = cs[k]; g.fillRect(k * w / 7, 0, w / 7, h); g.fillStyle = "#fff"; g.font = "36px Jua, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("화이팅!", (k + 0.5) * w / 7, h / 2 + 2); } }, [4, 1]);
  const ads = new THREE.Mesh(new THREE.BoxGeometry(LEN + 60, 1.4, 0.3), new THREE.MeshStandardMaterial({ map: ad }));
  ads.position.set(LEN / 2, 0.7, -tw / 2 - 9); ads.castShadow = true; scene.add(ads);
  const trees = [];
  for (let k = 0; k < 90; k++) trees.push([Math.random() * (LEN + 140) - 70, -tw / 2 - 30 - Math.random() * 90, 0.9 + Math.random() * 0.9]);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6), mat(0x78350f), trees.length);
  const leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(2.8, 7, 8), mat(0x15803d, 0.9), trees.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sv = new THREE.Vector3();
  trees.forEach(([x, z, s], k) => {
    m4.compose(v.set(x, 1.2 * s, z), q, sv.set(s, s, s)); trunk.setMatrixAt(k, m4);
    m4.compose(v.set(x, (2.4 + 3.5) * s, z), q, sv.set(s, s, s)); leaves.setMatrixAt(k, m4);
  });
  trunk.castShadow = leaves.castShadow = true; scene.add(trunk, leaves);

  // 결승 테이프 (두 쪽으로 끊어짐)
  const tapeMat = mat(0xfef08a, 0.5);
  const tape = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(LEN, 1.6, s * (tw / 2 - 0.3));
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, tw / 2 - 0.3), tapeMat); m.position.z = -s * (tw / 2 - 0.3) / 2; pivot.add(m);
    scene.add(pivot); return pivot;
  });
  for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 2.2, 8), mat(0xe5e7eb)); post.position.set(LEN, 1.1, s * (tw / 2)); scene.add(post); }

  // 먼지
  const puffTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const puffs = [];
  for (let k = 0; k < 90; k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: 0xfed7aa, transparent: true, opacity: 0, depthWrite: false }));
    s.visible = false; scene.add(s); puffs.push({ s, life: 0 });
  }
  return { hurdles, crowd, seats, tape, puffs, runners: [], tw };
}

// ---------------------------------------------------------------- 졸라맨 (관절 있는 3D)
function makeRunner(i) {
  const black = mat(0x111827, 0.6), shirt = mat(new THREE.Color(STORIES[i].color), 0.5);
  const root = new THREE.Group();      // 발 위치
  const body = new THREE.Group();      // 엉덩이 기준 (기울기·넘어짐)
  body.position.y = 2.0; root.add(body);
  const limb = (r, len, m) => { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), m); c.position.y = -len / 2; c.castShadow = true; g.add(c); return g; };
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 1.5, 10), shirt); torso.position.y = 0.75; torso.castShadow = true; body.add(torso);
  const bib = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.45), new THREE.MeshStandardMaterial({ map: canvasTex(64, 64, (g) => { g.fillStyle = "#fff"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#111"; g.font = "44px Jua, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(STORIES[i].id, 32, 36); }) }));
  bib.position.set(0.31, 0.85, 0); bib.rotation.y = Math.PI / 2; body.add(bib);
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const thigh = limb(0.13, 1.0, black); thigh.position.set(0, 0, s * 0.2); body.add(thigh);
    const shin = limb(0.12, 1.0, black); shin.position.y = -1.0; thigh.add(shin);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.2), black); foot.position.set(0.12, -1.0, 0); shin.add(foot);
    legs.push({ thigh, shin });
    const up = limb(0.11, 0.75, black); up.position.set(0, 1.35, s * 0.36); body.add(up);
    const fore = limb(0.1, 0.7, black); fore.position.y = -0.75; up.add(fore);
    arms.push({ up, fore });
  }
  const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: faceTexture(i) }));
  head.scale.set(2.1, 2.1, 1); head.position.y = 2.55; body.add(head);
  // 전력질주 바람 줄
  const lines = new THREE.Group();
  for (let k = 0; k < 5; k++) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(1.6 + Math.random(), 0.05, 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
    l.position.set(-1.6 - Math.random() * 1.2, 0.4 + k * 0.5, (Math.random() - .5) * 0.8); lines.add(l);
  }
  lines.visible = false; body.add(lines);
  root.position.z = laneZ(i);
  scene.add(root);
  return { root, body, legs, arms, head, lines };
}
function pose(r, o) {
  // o: { ph(달리기 위상), run, jump(0~1), fall(0~1), cheer }
  const s = Math.sin(o.ph), c = Math.cos(o.ph);
  r.legs.forEach((L, k) => {
    const d = k ? 1 : -1;
    let th = o.run ? s * 0.9 * d : 0.05 * d, kn = o.run ? -(0.2 + 1.1 * Math.max(0, d > 0 ? c : -c)) : -0.05;
    if (o.jump) { th = th * (1 - o.jump) + (d > 0 ? 1.3 : -0.4) * o.jump; kn = kn * (1 - o.jump) + (d > 0 ? -1.5 : -0.9) * o.jump; }
    L.thigh.rotation.z = th; L.shin.rotation.z = kn;
  });
  r.arms.forEach((A, k) => {
    const d = k ? 1 : -1;
    let th = o.run ? -s * 0.9 * d : 0.15 * d, fo = o.run ? 1.4 : 0.2;
    if (o.cheer) { th = Math.PI - 0.4 + Math.sin(o.ph * 2 + k) * 0.25; fo = 0.1; }
    if (o.jump) { th = th * (1 - o.jump) + (d > 0 ? 2.2 : -1.2) * o.jump; }
    if (o.fall) { th = th * (1 - o.fall) + 2.6 * o.fall; fo = fo * (1 - o.fall); }
    A.up.rotation.z = th; A.fore.rotation.z = fo;
    A.up.rotation.x = o.cheer ? (k ? 0.4 : -0.4) : 0;
  });
  r.body.rotation.z = (o.run ? -0.18 : 0) * (1 - (o.fall || 0)) - 1.45 * (o.fall || 0);
}

// ---------------------------------------------------------------- 사건: 허들 꽈당, 전력질주
function findEvents(plan) {
  const ev = [];
  const uAt = (i, p) => { let lo = 0, hi = 1; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (progress(plan, i, m) < p) lo = m; else hi = m; } return hi; };
  for (let i = 0; i < N; i++) {
    const f = plan.f[i] || 1;
    const used = new Set();
    let lastBoost = -1;
    for (let u = 0.05; u < 0.95; u += 0.004) {
      const a = speed(plan, i, u - 0.004), b = speed(plan, i, u), c = speed(plan, i, u + 0.004);
      if (b < a && b <= c && b < 0.78 * f) {
        // 가장 가까운 허들에서 넘어지기
        let best = -1, bu = 0;
        HURDLES.forEach((hp, h) => { const uh = uAt(i, hp); if (!used.has(h) && Math.abs(uh - u) < 0.09 && (best < 0 || Math.abs(uh - u) < Math.abs(bu - u))) { best = h; bu = uh; } });
        if (best >= 0) { used.add(best); ev.push({ type: "trip", i, u: bu, h: best }); }
      }
      if (b > a && b >= c && b > 1.28 * f && u - lastBoost > 0.12) { ev.push({ type: "boost", i, u: Math.max(0.04, u - 0.04) }); lastBoost = u; }
    }
  }
  return ev;
}

// ---------------------------------------------------------------- 시작/종료
function ensureRenderer() {
  if (renderer) return;
  glCanvas = document.createElement("canvas");
  glCanvas.style.cssText = "position:fixed;display:none;";
  document.body.insertBefore(glCanvas, document.getElementById("cv"));
  renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  camera = new THREE.PerspectiveCamera(45, W / H, 0.3, 900);
  world = buildWorld();
}
function start(votes, final) {
  ensureRenderer();
  world.runners.forEach((r) => scene.remove(r.root));
  world.runners = STORIES.map((_, i) => makeRunner(i));
  world.hurdles.forEach((row) => row.forEach((h) => { h.fall = 0; h.g.rotation.z = 0; }));
  world.tape.forEach((t) => (t.rotation.y = 0));
  const plan = makePlan(votes);
  st = {
    plan, final, events: findEvents(plan), phase: "count", t: -3.4, p: STORIES.map(() => 0), order: STORIES.map((_, i) => i),
    leader: -1, lastSwap: -9, banner: null, pops: [], trip: STORIES.map(() => -9), boost: STORIES.map(() => -9), slot: STORIES.map((_, i) => i),
    countShown: 4, frozen: 0, after: 0, flash: 0, beatT: 0, done: false, lastLap: false, tapeT: -1,
    shot: { type: "start", since: -3.4, fixed: null }, camPos: new THREE.Vector3(), look: new THREE.Vector3(), cut: true,
  };
  glCanvas.style.display = "block";
  return st;
}
function stop() { if (glCanvas) glCanvas.style.display = "none"; }

// ---------------------------------------------------------------- 진행
function update(dt) {
  const T = RACE_SECONDS;
  if (st.phase === "count") {
    st.t += dt;
    const c = Math.ceil(-st.t);
    if (c < st.countShown && c >= 1 && st.t > -3) { st.countShown = c; sfx.count(); }
    if (st.t >= 0) { st.phase = "race"; st.t = 0; sfx.go(); st.banner = { text: "탕! 출발!", t: 0, color: "#fde047" }; }
  } else if (st.phase === "race") {
    st.t += dt;
    const u = Math.min(1, st.t / T);
    for (let i = 0; i < N; i++) st.p[i] = progress(st.plan, i, u);
    st.events.forEach((e) => {
      if (e.done || u < e.u) return;
      e.done = true;
      if (e.type === "trip") {
        st.trip[e.i] = st.t; world.hurdles[e.h][e.i].fall = 0.001;
        st.pops.push({ text: "꽈당!", i: e.i, color: "#f87171", t: 0 }); noise(0.35, 0.4, 300); tone(500, 0.4, "triangle", 0.12, 0, 120);
      } else { st.boost[e.i] = st.t; st.pops.push({ text: "전력질주!", i: e.i, color: "#38bdf8", t: 0 }); tone(300, 0.5, "sawtooth", 0.07, 0, 1100); }
    });
    st.beatT -= dt;
    if (st.beatT <= 0) { sfx.beat(u > 0.8); st.beatT = 0.5 - 0.32 * u; }
    if (u > 0.86 && !st.lastLap) { st.lastLap = true; st.banner = { text: "🔥 결승선이 코앞! 🔥", t: 0, color: "#fb923c" }; }
    if (u >= 1) { st.phase = "freeze"; st.frozen = 0; st.flash = 1; st.tapeT = 0; sfx.finish(); }
  } else if (st.phase === "freeze") {
    st.frozen += dt;
    if (st.frozen > 1.1) { st.phase = "after"; st.after = 0; }
  } else if (st.phase === "after") {
    st.after += dt;
    for (let i = 0; i < N; i++) {
      const v = Math.max(speed(st.plan, i, 1), (1.02 - st.plan.f[i]) / (2.0 / T)) / T;
      const lim = 1.035 - st.final.indexOf(i) * 0.004;
      st.p[i] = Math.min(lim, st.p[i] + v * dt * (st.p[i] > 1 ? Math.max(0, (lim - st.p[i]) / 0.06) : 1));
    }
    if (st.after > 2.8) st.done = true;
  }
  if (st.tapeT >= 0) st.tapeT += dt;
  if (st.phase === "race" || st.phase === "count") st.order = STORIES.map((_, i) => i).sort((a, b) => st.p[b] - st.p[a] || a - b);
  else st.order = st.final.slice();
  const lead = st.order[0];
  if (st.phase === "race" && st.t > 1.5 && lead !== st.leader && (st.leader < 0 || st.p[lead] - st.p[st.leader] > 0.002)) {
    if (st.leader >= 0 && st.t - st.lastSwap > 0.8) {
      st.banner = { text: `역전! ${STORIES[lead].name} 선두!`, t: 0, color: STORIES[lead].color }; sfx.swap();
      if (!st.lastLap && st.t - st.shot.since > 1.2) setShot("side");
    }
    st.leader = lead; st.lastSwap = st.t;
  }
  st.pops.forEach((p) => (p.t += dt)); st.pops = st.pops.filter((p) => p.t < 1.2);
}

function placeAll(dt) {
  const t = st.t;
  const moving = st.phase === "race" || st.phase === "after";
  world.runners.forEach((r, i) => {
    const x = xOf(st.p[i]);
    const tripAge = t - st.trip[i];
    const fall = tripAge >= 0 && tripAge < 1.0 ? (tripAge < 0.25 ? tripAge / 0.25 : tripAge > 0.7 ? (1 - tripAge) / 0.3 : 1) : 0;
    // 허들 넘기 (넘어지는 허들은 빼고)
    let jump = 0, y = 0;
    if (!fall) HURDLES.forEach((hp, h) => {
      const d = x - xOf(hp);
      if (d > -2.4 && d < 2.0 && world.hurdles[h][i].fall === 0) { const k = (d + 2.4) / 4.4; jump = Math.max(jump, Math.sin(Math.PI * k)); }
    });
    y = jump * 1.7;
    const finished = st.phase === "after" && st.p[i] > 1.025;
    const winner = (st.phase === "after" || st.phase === "freeze") && st.p[i] > 1.01; // 들어온 사람은 만세
    r.root.position.set(x, moving && !fall ? y + Math.abs(Math.sin(st.p[i] * LEN * 1.1)) * 0.12 : fall ? 0.3 : y, laneZ(i));
    pose(r, { ph: st.p[i] * LEN * 1.1, run: moving && !finished, jump, fall, cheer: winner && st.p[i] > 1.01 });
    r.lines.visible = moving && t - st.boost[i] >= 0 && t - st.boost[i] < 1.3;
    if (moving && !finished && Math.random() < (fall ? 1 : 0.3)) {
      const p = world.puffs.find((q) => q.life <= 0);
      if (p) { p.life = 0.6; p.s.visible = true; p.s.position.set(x - 0.6, 0.3, laneZ(i) + (Math.random() - .5) * 0.6); }
    }
  });
  world.puffs.forEach((p) => {
    if (p.life <= 0) return;
    p.life -= dt; p.s.position.y += dt; const s = 0.8 + (0.6 - p.life) * 3; p.s.scale.set(s, s, 1);
    p.s.material.opacity = Math.max(0, p.life / 0.6) * 0.55; if (p.life <= 0) p.s.visible = false;
  });
  world.hurdles.forEach((row) => row.forEach((h) => { if (h.fall > 0 && h.fall < 1) { h.fall = Math.min(1, h.fall + dt * 3); h.g.rotation.z = -h.fall * Math.PI / 2; } }));
  if (st.tapeT >= 0) { const a = Math.min(1, st.tapeT * 2.5) * 1.3; world.tape[0].rotation.y = a; world.tape[1].rotation.y = -a; }
  const m4 = new THREE.Matrix4();
  const hype = st.phase !== "race" || st.lastLap ? 1 : 0.35;
  world.seats.forEach(([x, y, z], k) => { m4.makeTranslation(x, y + Math.max(0, Math.sin(t * 9 + k * 1.7)) * 0.45 * hype, z); world.crowd.setMatrixAt(k, m4); });
  world.crowd.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- 중계 카메라
const SHOTS = ["side", "front", "hurdle", "crane", "behind"];
function setShot(type) { st.shot = { type, since: st.t, fixed: null }; st.cut = true; }
function camera3(dt) {
  const u = st.t / RACE_SECONDS;
  if (st.phase === "race") {
    if (u > 0.85 && st.shot.type !== "finish") setShot("finish");
    else if (st.shot.type === "start" && st.t > 1.3) setShot("side");
    else if (!["finish", "start"].includes(st.shot.type) && st.t - st.shot.since > 3.2) {
      let next = SHOTS.filter((s) => s !== st.shot.type);
      const Lx = xOf(st.p[st.order[0]]);
      if (!HURDLES.some((hp) => xOf(hp) > Lx + 8 && xOf(hp) < Lx + 40)) next = next.filter((s) => s !== "hurdle");
      setShot(next[Math.floor(Math.random() * next.length)]);
    }
  }
  const lead = st.order[0], Lx = xOf(st.p[lead]);
  const pc = st.order.slice(0, 4).reduce((a, i) => a + xOf(st.p[i]), 0) / 4;
  const tail = xOf(st.p[st.order[N - 1]]);
  let pos, look, fov = 45;
  switch (st.shot.type) {
    case "start": { // 출발선 앞 낮은 곳에서 선수들 얼굴
      const k = Math.max(0, st.t + 3.4);
      pos = new THREE.Vector3(10 + Math.max(0, st.t) * 6, 3.2, -14 + k * 1.2); look = new THREE.Vector3(Math.max(0, st.t) * 6, 2.6, 0); fov = 50; break;
    }
    case "side": // 정통 중계: 옆에서 나란히
      pos = new THREE.Vector3((pc + Lx) / 2 - 2, 7, -26); look = new THREE.Vector3((pc + Lx) / 2 - 2, 2, 0); fov = Math.min(55, 32 + (Lx - tail) * 0.35); break;
    case "front": // 선두 앞에서 뒤를 보며
      pos = new THREE.Vector3(Lx + 16, 4.5, -6); look = new THREE.Vector3(Lx - 4, 2.2, 0); fov = 48; break;
    case "behind":
      pos = new THREE.Vector3(pc - 18, 9, -3); look = new THREE.Vector3(pc + 10, 1.5, 0); break;
    case "crane": // 관중석 쪽 높은 곳
      pos = new THREE.Vector3(pc - 6, 26, 24); look = new THREE.Vector3(pc + 4, 0, -2); fov = 50; break;
    case "hurdle": { // 다음 허들 옆 바닥에서 넘는 순간
      if (!st.shot.fixed) { const hp = HURDLES.find((h) => xOf(h) > Lx + 8) ?? HURDLES[HURDLES.length - 1]; st.shot.fixed = new THREE.Vector3(xOf(hp) + 7, 1.6, -world.tw / 2 + 0.4); }
      pos = st.shot.fixed; look = new THREE.Vector3(Lx, 2, 0); fov = 50; break;
    }
    case "finish": // 결승선 너머에서 들어오는 선수들
      pos = new THREE.Vector3(LEN + 24, 4, -world.tw / 2 - 5); look = new THREE.Vector3(st.phase === "race" ? Lx : LEN, 2.4, 0); fov = st.phase === "race" ? 32 : 40; break;
  }
  if (camera.fov !== fov) { camera.fov += (fov - camera.fov) * (st.cut ? 1 : Math.min(1, dt * 4)); camera.updateProjectionMatrix(); }
  st.camPos.lerp(pos, st.cut ? 1 : 1 - Math.exp(-dt * 5)); st.look.lerp(look, st.cut ? 1 : 1 - Math.exp(-dt * 7));
  st.cut = false;
  camera.position.copy(st.camPos); camera.lookAt(st.look);
}

// ---------------------------------------------------------------- 2D 글씨
function project(x, y, z) {
  const v = new THREE.Vector3(x, y, z).project(camera);
  return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, ok: v.z < 1 && v.z > -1 };
}
function drawHUD(dt) {
  ctx.textBaseline = "middle";
  if (st.phase === "race") STORIES.forEach((_, i) => {
    const r = world.runners[i].root.position, s = project(r.x, 6.3, r.z);
    if (!s.ok || s.x < -50 || s.x > W + 50) return;
    const rk = st.order.indexOf(i), label = `${rk + 1}위 ${STORIES[i].name}`;
    ctx.font = "24px Jua"; const w = ctx.measureText(label).width + 22;
    ctx.fillStyle = rk === 0 ? "rgba(250,204,21,.95)" : "rgba(17,24,39,.75)"; roundRect(ctx, s.x - w / 2, s.y - 17, w, 34, 17); ctx.fill();
    ctx.fillStyle = rk === 0 ? "#111827" : "#fff"; ctx.textAlign = "center"; ctx.fillText(label, s.x, s.y + 1);
  });
  st.pops.forEach((p) => {
    const r = world.runners[p.i].root.position, s = project(r.x, 7.5, r.z);
    if (!s.ok) return;
    ctx.save(); ctx.globalAlpha = Math.min(1, 2 * (1.2 - p.t)); bigText(ctx, p.text, s.x, s.y - p.t * 50, 44, p.color, 10); ctx.restore();
  });
  // 왼쪽 실시간 순위
  const x0 = 24, top = 120;
  ctx.fillStyle = "rgba(15,23,42,.72)"; roundRect(ctx, x0, top - 70, 370, 7 * 96 + 90, 26); ctx.fill();
  ctx.fillStyle = "#fde047"; ctx.font = "34px Jua"; ctx.textAlign = "left"; ctx.fillText("🏃 실시간 순위", x0 + 24, top - 30);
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
  // 위쪽 시간
  const left = Math.max(0, RACE_SECONDS - Math.max(0, st.t));
  ctx.fillStyle = "rgba(15,23,42,.72)"; roundRect(ctx, W / 2 - 270, 22, 540, 70, 35); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.2)"; roundRect(ctx, W / 2 - 240, 64, 480, 12, 6); ctx.fill();
  ctx.fillStyle = "#4ade80"; roundRect(ctx, W / 2 - 240, 64, Math.max(12, 480 * Math.min(1, Math.max(0, st.t) / RACE_SECONDS)), 12, 6); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "30px Jua"; ctx.textAlign = "center";
  ctx.fillText(st.phase === "race" ? `🏃 사연 장애물 달리기 · ${left.toFixed(1)}초` : st.phase === "count" ? "🏃 사연 장애물 달리기 · 준비" : "🏁 결승!", W / 2, 44);
  // 카운트다운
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
  if (st.phase === "freeze") bigText(ctx, "📸 결승!", W / 2 + 180, 220, 130, "#fde047", 18);
  if (st.lastLap && st.phase === "race") {
    const pulse = (Math.sin(st.t * 14) + 1) / 2;
    ctx.save(); ctx.lineWidth = 26; ctx.strokeStyle = `rgba(239,68,68,${0.2 + pulse * 0.3})`; ctx.strokeRect(0, 0, W, H); ctx.restore();
  }
  if (st.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${st.flash})`; ctx.fillRect(0, 0, W, H); st.flash = Math.max(0, st.flash - dt * 2.5); }
}

function fitCanvas() {
  const w = Math.round(W * view.s), h = Math.round(H * view.s), pr = Math.min(view.dpr, 1.5);
  if (glCanvas.dataset.size !== `${w}x${h}x${pr}`) {
    glCanvas.dataset.size = `${w}x${h}x${pr}`;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    Object.assign(glCanvas.style, { left: view.x + "px", top: view.y + "px", width: w + "px", height: h + "px" });
  }
}
function frame(dt) {
  update(dt); placeAll(dt); camera3(dt); fitCanvas();
  renderer.render(scene, camera);
  drawHUD(dt);
  return st.done;
}

const glOK = (() => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) { return false; } })();
if (glOK) {
  MODES.run3d = { label: "🏃 3D 장애물 달리기", desc: "허들 넘고 꽈당! 경기장 승부", transparent: true, start, frame, stop };
  renderModes();
}
