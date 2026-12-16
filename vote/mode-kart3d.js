// 결과 발표 모드: 3D 카트 레이스 (race.html 이 불러옵니다)
//  · Three.js 로 그린 트랙을 한 바퀴. 카트 운전석에 사연자 얼굴
//  · 바나나 스핀, 부스터로 순위가 바뀌고, 중계 카메라가 여러 각도로 잡아줍니다
//  · 실제 득표 순서대로 결승선을 통과합니다
import * as THREE from "./lib/three.min.js";

const SC = 0.1, OX = 760, OY = 540; // 2D 설계 좌표(px) → 3D 좌표
const TW = 15;                         // 트랙 폭
const PTS = [
  [700, 955], [1150, 945], [1385, 860], [1420, 660], [1270, 530], [1010, 565], [830, 650], [630, 575],
  [690, 385], [1000, 330], [1260, 320], [1420, 230], [1330, 120], [1080, 115], [600, 140], [250, 195], [120, 400], [170, 660], [180, 860], [330, 945],
];

let renderer = null, scene, camera, glCanvas, world = null, st = null;
let path = null;

// ---------------------------------------------------------------- 트랙 경로
function buildPath() {
  const n = PTS.length, pts = [];
  const cr = (p0, p1, p2, p3, t) => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
  for (let k = 0; k < n; k++) {
    const a = PTS[(k - 1 + n) % n], b = PTS[k], c = PTS[(k + 1) % n], d = PTS[(k + 2) % n];
    for (let j = 0; j < 40; j++) {
      const t = j / 40;
      pts.push([(cr(a[0], b[0], c[0], d[0], t) - OX) * SC, (cr(a[1], b[1], c[1], d[1], t) - OY) * SC]);
    }
  }
  const len = [0];
  for (let k = 1; k <= pts.length; k++) {
    const a = pts[k - 1], b = pts[k % pts.length];
    len.push(len[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { pts, len, L: len[len.length - 1] };
}
// 진행률 p (0~1 = 한 바퀴) → 위치·방향. off: 진행 방향 기준 오른쪽(+)/왼쪽(-) 거리
function at(p, off = 0) {
  const { pts, len, L } = path;
  const s = (((p % 1) + 1) % 1) * L;
  let lo = 0, hi = len.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] <= s) lo = m; else hi = m; }
  const a = pts[lo], b = pts[(lo + 1) % pts.length];
  const f = (s - len[lo]) / (len[lo + 1] - len[lo] || 1);
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  return { x: a[0] + (b[0] - a[0]) * f - Math.sin(ang) * off, z: a[1] + (b[1] - a[1]) * f + Math.cos(ang) * off, a: ang };
}

// ---------------------------------------------------------------- 텍스처 도우미
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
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

// ---------------------------------------------------------------- 장면 만들기 (처음 한 번)
function ribbon(off0, off1, y, colorFn, step = 1) {
  const pos = [], col = [], n = path.pts.length;
  const c = new THREE.Color();
  for (let k = 0; k < n; k += step) {
    const p0 = k / n, p1 = Math.min(k + step, n) / n;
    const a0 = at(p0, off0), b0 = at(p0, off1), a1 = at(p1, off0), b1 = at(p1, off1);
    const color = colorFn(k / step);
    if (!color) continue;
    c.set(color);
    pos.push(a0.x, y, a0.z, b0.x, y, b0.z, a1.x, y, a1.z, b0.x, y, b0.z, b1.x, y, b1.z, a1.x, y, a1.z);
    for (let v = 0; v < 6; v++) col.push(c.r, c.g, c.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  // 법선이 아래를 향하면 뒤집기
  const nrm = geo.attributes.normal;
  for (let v = 0; v < nrm.count; v++) if (nrm.getY(v) < 0) nrm.setXYZ(v, 0, 1, 0);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
  m.receiveShadow = true;
  return m;
}

function makeKart(i) {
  const color = new THREE.Color(STORIES[i].color);
  const g = new THREE.Group();
  const mat = (c, r = 0.45, m = 0.15) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const box = (w, h, d, x, y, z, material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
  };
  const body = mat(color), dark = mat(0x1f2937, 0.7, 0), light = mat(color.clone().lerp(new THREE.Color(0xffffff), 0.35));
  box(4.0, 0.7, 2.3, 0, 0.75, 0, body);
  box(1.5, 0.45, 1.7, 2.45, 0.6, 0, body);
  box(0.5, 0.35, 2.7, 3.2, 0.45, 0, dark);           // 앞 범퍼
  box(2.2, 0.55, 0.45, -0.2, 0.7, 1.35, light);      // 옆 포드
  box(2.2, 0.55, 0.45, -0.2, 0.7, -1.35, light);
  box(0.9, 1.0, 1.5, -1.0, 1.4, 0, dark);            // 등받이
  box(0.35, 0.12, 2.9, -2.15, 1.85, 0, body);         // 스포일러
  box(0.15, 0.7, 0.15, -2.1, 1.45, 0.9, dark);
  box(0.15, 0.7, 0.15, -2.1, 1.45, -0.9, dark);
  const wheels = [];
  const wGeo = new THREE.CylinderGeometry(0.58, 0.58, 0.55, 18); wGeo.rotateX(Math.PI / 2);
  const wMat = mat(0x111111, 0.9, 0), hub = mat(0xd1d5db, 0.3, 0.6);
  for (const [x, z] of [[1.5, 1.4], [1.5, -1.4], [-1.45, 1.45], [-1.45, -1.45]]) {
    const w = new THREE.Mesh(wGeo, wMat); w.position.set(x, 0.58, z); w.castShadow = true; g.add(w); wheels.push(w);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.6, 10).rotateX(Math.PI / 2), hub); h.position.copy(w.position); g.add(h);
  }
  // 운전사: 몸통 + 얼굴(항상 카메라를 보는 스프라이트)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 1.3, 12), light); torso.position.set(-0.25, 1.75, 0); torso.castShadow = true; g.add(torso);
  const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: faceTexture(i) }));
  head.scale.set(2.6, 2.6, 1); head.position.set(-0.25, 3.45, 0); g.add(head);
  // 부스터 불꽃
  const flame = new THREE.Group();
  const cone = (r, l, c, o) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r, l, 12).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); m.position.x = -l / 2; return m; };
  flame.add(cone(0.55, 2.6, 0x38bdf8, 0.85), cone(0.3, 1.6, 0xfef9c3, 0.95));
  flame.position.set(-2.1, 0.8, 0); flame.visible = false; g.add(flame);
  return { g, wheels, head, flame, roll: 0 };
}

function buildWorld() {
  path = buildPath();
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xbfdbfe, 120, 320);
  // 하늘
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.MeshBasicMaterial({
    side: THREE.BackSide, fog: false,
    map: canvasTex(16, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#1d4ed8"); gr.addColorStop(0.45, "#60a5fa"); gr.addColorStop(0.5, "#dbeafe"); gr.addColorStop(1, "#dbeafe"); g.fillStyle = gr; g.fillRect(0, 0, w, h); }),
  }));
  scene.add(sky);
  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x3f6212, 1.6));
  const sun = new THREE.DirectionalLight(0xfff7e6, 2.6);
  sun.position.set(50, 110, 35); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 75, bottom: -75, near: 10, far: 300 });
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // 잔디
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({
    roughness: 1, map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#4d7c0f"; g.fillRect(0, 0, w, h); g.fillStyle = "#559113"; g.fillRect(0, 0, w / 2, h); }, [70, 70]),
  }));
  grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true; scene.add(grass);

  // 트랙: 아스팔트, 연석, 가운데 점선
  scene.add(ribbon(-TW / 2, TW / 2, 0.05, () => "#4b5563", 2));
  scene.add(ribbon(TW / 2, TW / 2 + 1.4, 0.07, (k) => (k % 2 ? "#ffffff" : "#dc2626"), 3));
  scene.add(ribbon(-TW / 2 - 1.4, -TW / 2, 0.07, (k) => (k % 2 ? "#ffffff" : "#dc2626"), 3));
  scene.add(ribbon(-0.15, 0.15, 0.08, (k) => (k % 2 ? null : "#e5e7eb"), 6));

  // 결승선 바닥 + 게이트
  const s0 = at(0);
  const checker = canvasTex(64, 512, (g) => { for (let r = 0; r < 16; r++) for (let c = 0; c < 2; c++) { g.fillStyle = (r + c) % 2 ? "#111" : "#fff"; g.fillRect(c * 32, r * 32, 32, 32); } });
  const line = new THREE.Mesh(new THREE.PlaneGeometry(2.2, TW), new THREE.MeshStandardMaterial({ map: checker, roughness: 0.8 }));
  line.rotation.x = -Math.PI / 2; line.rotation.z = -s0.a; line.position.set(s0.x, 0.1, s0.z); line.receiveShadow = true; scene.add(line);
  const gate = new THREE.Group();
  const gm = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.6 });
  for (const side of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(1, 10, 1), gm); post.position.set(0, 5, side * (TW / 2 + 2.2)); post.castShadow = true; gate.add(post); }
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.6, TW + 5.4), [gm, gm, gm, gm,
    new THREE.MeshStandardMaterial({ map: canvasTex(1024, 128, (g, w, h) => { g.fillStyle = "#111827"; g.fillRect(0, 0, w, h); for (let k = 0; k < 32; k++) { g.fillStyle = k % 2 ? "#fff" : "#111"; g.fillRect(k * 32, 0, 32, 16); g.fillStyle = k % 2 ? "#111" : "#fff"; g.fillRect(k * 32, h - 16, 32, 16); } g.fillStyle = "#fde047"; g.font = "64px Jua, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("FINISH · 사연 카트 레이스", w / 2, h / 2 + 4); }) }),
    new THREE.MeshStandardMaterial({ map: canvasTex(1024, 128, (g, w, h) => { g.fillStyle = "#111827"; g.fillRect(0, 0, w, h); g.fillStyle = "#fde047"; g.font = "64px Jua, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("🏁 START", w / 2, h / 2 + 4); }) }),
  ]);
  banner.position.set(0, 9.5, 0); banner.castShadow = true; gate.add(banner);
  gate.position.set(s0.x, 0, s0.z); gate.rotation.y = -s0.a; scene.add(gate);

  // 관중석 (출발 직선 바깥쪽)
  const stand = new THREE.Group();
  const standMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  const crowdGeo = new THREE.SphereGeometry(0.45, 8, 6);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  const seats = [];
  for (let r = 0; r < 5; r++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(70, 1.2 + r * 1.2, 2), standMat);
    step.position.set(0, (1.2 + r * 1.2) / 2, r * 2); step.castShadow = step.receiveShadow = true; stand.add(step);
    for (let c = 0; c < 64; c++) seats.push([-33 + c * 1.05 + (Math.random() - .5) * 0.3, 1.2 + r * 1.2 + 0.5, r * 2]);
  }
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, seats.length);
  const palette = ["#f87171", "#fbbf24", "#60a5fa", "#f472b6", "#ffffff", "#34d399", "#a78bfa", "#fb923c"].map((c) => new THREE.Color(c));
  seats.forEach((s, k) => crowd.setColorAt(k, palette[k % palette.length]));
  stand.add(crowd);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(72, 0.4, 12), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 }));
  roof.position.set(0, 9.5, 4); roof.castShadow = true; stand.add(roof);
  for (const x of [-34, 34]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9.5, 0.6), standMat); p.position.set(x, 4.75, 9); stand.add(p); }
  const sp = at(0.97, TW / 2 + 9.5);
  stand.position.set(sp.x + 6, 0, sp.z); stand.rotation.y = -at(0.97).a; scene.add(stand);

  // 나무
  const far = (x, z, d) => path.pts.every(([px, pz], k) => k % 4 || Math.hypot(px - x, pz - z) > d);
  const trees = [];
  for (let k = 0; k < 600 && trees.length < 170; k++) {
    const x = (Math.random() - 0.5) * 220, z = (Math.random() - 0.5) * 170;
    if (!far(x, z, TW / 2 + 16)) continue;
    if (Math.hypot(x - stand.position.x, z - stand.position.z) < 42) continue;
    trees.push([x, z, 0.8 + Math.random() * 0.8]);
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6), new THREE.MeshStandardMaterial({ color: 0x78350f }), trees.length);
  const leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 6.5, 8), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9 }), trees.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sv = new THREE.Vector3();
  trees.forEach(([x, z, s], k) => {
    m4.compose(v.set(x, 1.2 * s, z), q, sv.set(s, s, s)); trunk.setMatrixAt(k, m4);
    m4.compose(v.set(x, (2.4 + 3.25) * s, z), q, sv.set(s, s, s)); leaves.setMatrixAt(k, m4);
    leaves.setColorAt(k, new THREE.Color().setHSL(0.3 + Math.random() * 0.06, 0.6, 0.25 + Math.random() * 0.12));
  });
  trunk.castShadow = leaves.castShadow = true;
  scene.add(trunk, leaves);

  // 트랙 옆 깃발
  for (let k = 1; k < 14; k++) { // 결승선 근처는 비워서 결승 카메라를 가리지 않게
    const p = at(k / 14 + 0.035, (k % 2 ? 1 : -1) * (TW / 2 + 4));
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 6), new THREE.MeshStandardMaterial({ color: 0xe5e7eb }));
    pole.position.set(p.x, 3, p.z); scene.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshStandardMaterial({ color: new THREE.Color(STORIES[k % N].color), side: THREE.DoubleSide }));
    flag.position.set(p.x + 1.2, 5.2, p.z); scene.add(flag);
  }

  // 먼지 입자
  const puffTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const puffs = [];
  for (let k = 0; k < 90; k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: 0xe7e5e4, transparent: true, opacity: 0, depthWrite: false }));
    s.visible = false; scene.add(s); puffs.push({ s, life: 0 });
  }
  return { crowd, seats, puffs, karts: [], bananas: [] };
}

// ---------------------------------------------------------------- 레이스
const grid = (i) => Math.floor(i / 2) * 0.016 + 0.008;
const laneOff = (i, t) => (i % 2 ? 2.4 : -2.4) * Math.max(0, 1 - t / 3) + Math.sin(t * 0.8 + i * 1.9) * 4.2 * Math.min(1, t / 3);
function shown(i) { const u = Math.max(0, Math.min(1, st.t / RACE_SECONDS)); return st.p[i] - grid(i) * Math.pow(1 - u, 3); }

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

function ensureRenderer() {
  if (renderer) return true;
  try {
    glCanvas = document.createElement("canvas");
    glCanvas.id = "gl";
    glCanvas.style.cssText = "position:fixed;display:none;";
    document.body.insertBefore(glCanvas, document.getElementById("cv"));
    renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: "high-performance" });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    camera = new THREE.PerspectiveCamera(50, W / H, 0.5, 900);
    world = buildWorld();
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
}

function start(votes, final) {
  ensureRenderer();
  // 카트 다시 만들기 (얼굴 사진이 바뀌었을 수 있어서)
  world.karts.forEach((k) => scene.remove(k.g));
  world.karts = STORIES.map((_, i) => { const k = makeKart(i); scene.add(k.g); return k; });
  world.bananas.forEach((b) => scene.remove(b.m));
  world.bananas = [];
  const plan = makePlan(votes);
  const events = findEvents(plan);
  const bGeo = new THREE.TorusGeometry(0.75, 0.28, 8, 18, Math.PI * 1.1), bMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
  events.filter((e) => e.type === "spin").forEach((e) => {
    const q = at(progress(plan, e.i, e.u), laneOff(e.i, e.u * RACE_SECONDS) + 1.2);
    const m = new THREE.Mesh(bGeo, bMat); m.position.set(q.x, 0.35, q.z); m.rotation.set(Math.PI / 2, 0, Math.random() * 6); m.castShadow = true;
    scene.add(m); world.bananas.push({ m, i: e.i, u: e.u, hit: 0 });
  });
  st = {
    plan, final, events, phase: "count", t: -3.4, p: STORIES.map(() => 0), order: STORIES.map((_, i) => i), leader: -1, lastSwap: -9,
    banner: null, pops: [], spin: STORIES.map(() => -9), boost: STORIES.map(() => -9), slot: STORIES.map((_, i) => i), lights: 0,
    frozen: 0, after: 0, flash: 0, beatT: 0, done: false, lastLap: false,
    shot: { type: "drone", since: 0, fixed: null }, camPos: new THREE.Vector3(), look: new THREE.Vector3(), cut: true, prevPos: STORIES.map(() => null),
  };
  glCanvas.style.display = "block";
  startEngine();
  return st;
}
function stop() {
  if (glCanvas) glCanvas.style.display = "none";
  stopEngine();
}

// 엔진 소리
let engine = null;
function startEngine() {
  stopEngine();
  if (!soundOn) return;
  try {
    const a = audio(), o = a.createOscillator(), f = a.createBiquadFilter(), g = a.createGain();
    o.type = "sawtooth"; o.frequency.value = 55; f.type = "lowpass"; f.frequency.value = 400; g.gain.value = 0.0001;
    o.connect(f).connect(g).connect(a.destination); o.start();
    engine = { o, g, a };
  } catch (e) {}
}
function stopEngine() {
  if (!engine) return;
  try { engine.g.gain.setTargetAtTime(0.0001, engine.a.currentTime, 0.1); engine.o.stop(engine.a.currentTime + 0.5); } catch (e) {}
  engine = null;
}

function kartPos(i) { return at(shown(i), laneOff(i, Math.max(0, st.t))); }

function update(dt) {
  const T = RACE_SECONDS;
  if (st.phase === "count") {
    st.t += dt;
    const lit = Math.min(3, Math.floor(st.t + 3.4));
    if (lit > st.lights && lit >= 1) { st.lights = lit; sfx.count(); }
    if (st.t >= 0) { st.phase = "race"; st.t = 0; sfx.go(); st.banner = { text: "GO!", t: 0, color: "#4ade80" }; if (engine) engine.g.gain.setTargetAtTime(0.05, engine.a.currentTime, 0.2); }
  } else if (st.phase === "race") {
    st.t += dt;
    const u = Math.min(1, st.t / T);
    for (let i = 0; i < N; i++) st.p[i] = progress(st.plan, i, u);
    st.events.forEach((e) => {
      if (e.done || u < e.u) return;
      e.done = true;
      if (e.type === "spin") {
        st.spin[e.i] = st.t; st.pops.push({ text: "미끄덩!", i: e.i, color: "#facc15", t: 0 });
        noise(0.4, 0.3, 700); tone(700, 0.5, "triangle", 0.12, 0, 150);
        const b = world.bananas.find((x) => x.i === e.i && x.u === e.u); if (b) b.hit = 0.001;
      } else { st.boost[e.i] = st.t; st.pops.push({ text: "부스터!", i: e.i, color: "#38bdf8", t: 0 }); tone(300, 0.6, "sawtooth", 0.08, 0, 1200); }
    });
    st.beatT -= dt;
    if (st.beatT <= 0) { sfx.beat(u > 0.8); st.beatT = 0.5 - 0.32 * u; }
    if (engine) engine.o.frequency.setTargetAtTime(55 + 60 * u, engine.a.currentTime, 0.3);
    if (u > 0.85 && !st.lastLap) { st.lastLap = true; st.banner = { text: "🔥 마지막 직선! 🔥", t: 0, color: "#fb923c" }; }
    if (u >= 1) { st.phase = "freeze"; st.frozen = 0; st.flash = 1; sfx.finish(); stopEngine(); }
  } else if (st.phase === "freeze") {
    st.frozen += dt;
    if (st.frozen > 1.1) { st.phase = "after"; st.after = 0; }
  } else if (st.phase === "after") {
    st.after += dt;
    for (let i = 0; i < N; i++) {
      const v = Math.max(speed(st.plan, i, 1), (1.02 - st.plan.f[i]) / (2.0 / T)) / T;
      const lim = 1.04 - st.final.indexOf(i) * 0.005;
      st.p[i] = Math.min(lim, st.p[i] + v * dt * (st.p[i] > 1 ? Math.max(0, (lim - st.p[i]) / 0.04) : 1));
    }
    if (st.after > 2.8) st.done = true;
  }
  if (st.phase === "race" || st.phase === "count") st.order = STORIES.map((_, i) => i).sort((a, b) => shown(b) - shown(a) || a - b);
  else st.order = st.final.slice();
  const lead = st.order[0];
  if (st.phase === "race" && st.t > 1.5 && lead !== st.leader && (st.leader < 0 || st.p[lead] - st.p[st.leader] > 0.002)) {
    if (st.leader >= 0 && st.t - st.lastSwap > 0.8) {
      st.banner = { text: `역전! ${STORIES[lead].name} 선두!`, t: 0, color: STORIES[lead].color }; sfx.swap();
      if (!st.lastLap && st.t - st.shot.since > 1.2) setShot("chase");
    }
    st.leader = lead; st.lastSwap = st.t;
  }
  st.pops.forEach((p) => (p.t += dt)); st.pops = st.pops.filter((p) => p.t < 1.2);
}

// ---------------------------------------------------------------- 카트·물체 배치
function placeKarts(dt) {
  const t = st.t;
  world.karts.forEach((k, i) => {
    const q = kartPos(i);
    const spinAge = t - st.spin[i], boostAge = t - st.boost[i];
    const spin = spinAge >= 0 && spinAge < 0.8 ? (spinAge / 0.8) * Math.PI * 4 : 0;
    const prev = st.prevPos[i];
    let turn = 0;
    if (prev) { let d = q.a - prev; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; turn = d / Math.max(dt, 0.001); }
    st.prevPos[i] = q.a;
    k.roll += (Math.max(-0.12, Math.min(0.12, turn * 0.05)) - k.roll) * Math.min(1, dt * 6);
    const moving = st.phase === "race" || st.phase === "after";
    k.g.position.set(q.x, moving ? Math.abs(Math.sin(t * 18 + i)) * 0.06 : 0, q.z);
    k.g.rotation.set(0, -q.a - spin, 0);
    k.g.rotateX(k.roll);
    k.wheels.forEach((w) => (w.rotation.z -= (moving ? 14 : 0) * dt));
    k.flame.visible = boostAge >= 0 && boostAge < 1.2;
    if (k.flame.visible) k.flame.scale.set(0.8 + Math.random() * 0.5, 1, 1);
    k.head.position.y = 3.45 + (spinAge >= 0 && spinAge < 0.8 ? Math.sin(spinAge * 20) * 0.2 : 0);
    // 먼지
    if (moving && Math.random() < (k.flame.visible ? 0.9 : 0.35)) {
      const p = world.puffs.find((x) => x.life <= 0);
      if (p) {
        p.life = 0.7; p.s.visible = true;
        p.s.position.set(q.x - Math.cos(q.a) * 2.4 + (Math.random() - .5), 0.6, q.z - Math.sin(q.a) * 2.4 + (Math.random() - .5));
        p.s.material.color.set(k.flame.visible ? 0x93c5fd : 0xe7e5e4);
      }
    }
  });
  world.puffs.forEach((p) => {
    if (p.life <= 0) return;
    p.life -= dt; p.s.position.y += dt * 1.5;
    const s = 1 + (0.7 - p.life) * 3; p.s.scale.set(s, s, 1);
    p.s.material.opacity = Math.max(0, p.life / 0.7) * 0.6;
    if (p.life <= 0) p.s.visible = false;
  });
  world.bananas.forEach((b) => {
    if (!b.hit) { b.m.rotation.z += dt * 0.5; return; }
    b.hit += dt; b.m.position.y = 0.35 + b.hit * 12 - b.hit * b.hit * 15; b.m.rotation.x += dt * 14;
    if (b.hit > 1) b.m.visible = false;
  });
  // 관중 들썩
  const m4 = new THREE.Matrix4();
  const hype = st.phase === "freeze" || st.phase === "after" || st.lastLap ? 1 : 0.35;
  world.seats.forEach(([x, y, z], k) => { m4.makeTranslation(x, y + Math.max(0, Math.sin(t * 9 + k * 1.3)) * 0.4 * hype, z); world.crowd.setMatrixAt(k, m4); });
  world.crowd.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- 중계 카메라
const SHOTS = ["side", "heli", "trackside", "chase", "front"];
function setShot(type) { st.shot = { type, since: st.t, fixed: null }; st.cut = true; }
function packCenter(n = 3) {
  const top = st.order.slice(0, n).map(kartPos);
  return { x: top.reduce((a, q) => a + q.x, 0) / top.length, z: top.reduce((a, q) => a + q.z, 0) / top.length, a: top[0].a };
}
function camera3(dt) {
  const u = st.t / RACE_SECONDS;
  if (st.phase === "race") {
    if (u > 0.84 && st.shot.type !== "finish") setShot("finish");
    else if (st.shot.type === "drone" && st.t > 0.1) setShot("chase");
    else if (st.shot.type !== "finish" && st.t - st.shot.since > 3.4) {
      const opts = SHOTS.filter((s) => s !== st.shot.type);
      setShot(opts[Math.floor(Math.random() * opts.length)]);
    }
  }
  const L = kartPos(st.order[0]);
  const dir = { x: Math.cos(L.a), z: Math.sin(L.a) };
  const pc = packCenter();
  let pos, look;
  switch (st.shot.type) {
    case "drone": {
      // 안쪽(관중석 반대편) 하늘에서 출발선을 크게 돌며 내려다보기
      const g = at(-0.02), ang = Math.PI + 0.7 + (st.t + 3.4) * 0.38;
      pos = new THREE.Vector3(g.x + Math.cos(ang) * 30, 15 - (st.t + 3.4) * 1.5, g.z + Math.sin(ang) * 30); look = new THREE.Vector3(g.x, 1, g.z); break;
    }
    case "chase":
      // 선두 뒤 높은 곳 (뒤 카트들이 렌즈를 가리지 않게)
      pos = new THREE.Vector3(L.x - dir.x * 15, 9, L.z - dir.z * 15); look = new THREE.Vector3(L.x + dir.x * 9, 1.5, L.z + dir.z * 9); break;
    case "front":
      // 선두 앞에서 뒤를 돌아보며 쫓아오는 카트들까지
      pos = new THREE.Vector3(L.x + dir.x * 15, 5, L.z + dir.z * 15); look = new THREE.Vector3(L.x - dir.x * 6, 1.5, L.z - dir.z * 6); break;
    case "side":
      pos = new THREE.Vector3(pc.x - Math.sin(pc.a) * 17, 4.5, pc.z + Math.cos(pc.a) * 17); look = new THREE.Vector3(pc.x, 1.5, pc.z); break;
    case "heli":
      pos = new THREE.Vector3(pc.x - Math.cos(pc.a) * 14, 34, pc.z - Math.sin(pc.a) * 14); look = new THREE.Vector3(pc.x + Math.cos(pc.a) * 6, 0, pc.z + Math.sin(pc.a) * 6); break;
    case "trackside": {
      if (!st.shot.fixed) { const q = at(shown(st.order[0]) + 0.05, TW / 2 + 7); st.shot.fixed = new THREE.Vector3(q.x, 2.6, q.z); }
      pos = st.shot.fixed; look = new THREE.Vector3(L.x, 1.8, L.z); break;
    }
    case "finish": {
      if (!st.shot.fixed) { const q = at(0.07, -(TW / 2 + 4)); st.shot.fixed = new THREE.Vector3(q.x, 4, q.z); }
      pos = st.shot.fixed;
      const tgt = st.phase === "race" ? L : at(0.0);
      look = new THREE.Vector3(tgt.x, 1.8, tgt.z); break;
    }
  }
  const fov = st.shot.type === "finish" ? 30 : st.shot.type === "trackside" ? 40 : 50;
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  const k = st.cut ? 1 : 1 - Math.exp(-dt * 5);
  st.camPos.lerp(pos, k); st.look.lerp(look, st.cut ? 1 : 1 - Math.exp(-dt * 7));
  st.cut = false;
  camera.position.copy(st.camPos); camera.lookAt(st.look);
}

// ---------------------------------------------------------------- 2D 글씨 (점수판·자막)
function project(x, y, z) {
  const v = new THREE.Vector3(x, y, z).project(camera);
  return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, ok: v.z < 1 && v.z > -1 };
}
function drawHUD(dt) {
  // 카트 위 이름표
  ctx.textBaseline = "middle";
  STORIES.forEach((_, i) => {
    if (st.phase !== "race") return;
    const k = world.karts[i].g.position;
    const s = project(k.x, 5.4, k.z);
    if (!s.ok || s.x < -50 || s.x > W + 50) return;
    const r = st.order.indexOf(i), label = `${r + 1}위 ${STORIES[i].name}`;
    ctx.font = "24px Jua";
    const w = ctx.measureText(label).width + 22;
    ctx.fillStyle = r === 0 ? "rgba(250,204,21,.95)" : "rgba(17,24,39,.75)"; roundRect(ctx, s.x - w / 2, s.y - 17, w, 34, 17); ctx.fill();
    ctx.fillStyle = r === 0 ? "#111827" : "#fff"; ctx.textAlign = "center"; ctx.fillText(label, s.x, s.y + 1);
  });
  st.pops.forEach((p) => {
    const k = world.karts[p.i].g.position, s = project(k.x, 7, k.z);
    if (!s.ok) return;
    ctx.save(); ctx.globalAlpha = Math.min(1, 2 * (1.2 - p.t)); bigText(ctx, p.text, s.x, s.y - p.t * 50, 44, p.color, 10); ctx.restore();
  });

  // 왼쪽 실시간 순위
  const x0 = 24, top = 120;
  ctx.fillStyle = "rgba(15,23,42,.72)"; roundRect(ctx, x0, top - 70, 370, 7 * 96 + 90, 26); ctx.fill();
  ctx.fillStyle = "#fde047"; ctx.font = "34px Jua"; ctx.textAlign = "left"; ctx.fillText("🏎️ 실시간 순위", x0 + 24, top - 30);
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
  ctx.fillStyle = "rgba(15,23,42,.72)"; roundRect(ctx, W / 2 - 260, 22, 520, 70, 35); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.2)"; roundRect(ctx, W / 2 - 230, 64, 460, 12, 6); ctx.fill();
  ctx.fillStyle = "#4ade80"; roundRect(ctx, W / 2 - 230, 64, Math.max(12, 460 * Math.min(1, Math.max(0, st.t) / RACE_SECONDS)), 12, 6); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "30px Jua"; ctx.textAlign = "center";
  ctx.fillText(st.phase === "race" ? `🏁 사연 카트 레이스 · ${left.toFixed(1)}초` : st.phase === "count" ? "🏁 사연 카트 레이스 · 준비" : "🏁 결승!", W / 2, 44);

  // 출발 신호등
  if (st.phase === "count" || (st.phase === "race" && st.t < 0.8)) {
    const go = st.phase === "race";
    ctx.fillStyle = "#111827"; roundRect(ctx, W / 2 - 210, 380, 420, 150, 34); ctx.fill();
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = go ? "#4ade80" : k < st.lights ? "#ef4444" : "#374151";
      ctx.beginPath(); ctx.arc(W / 2 - 125 + k * 125, 455, 48, 0, 7); ctx.fill();
    }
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
  const w = Math.round(W * view.s), h = Math.round(H * view.s);
  const pr = Math.min(view.dpr, 1.5);
  if (glCanvas.dataset.size !== `${w}x${h}x${pr}`) {
    glCanvas.dataset.size = `${w}x${h}x${pr}`;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    Object.assign(glCanvas.style, { left: view.x + "px", top: view.y + "px", width: w + "px", height: h + "px" });
  }
}

function frame(dt) {
  update(dt);
  placeKarts(dt);
  camera3(dt);
  fitCanvas();
  renderer.render(scene, camera);
  drawHUD(dt);
  return st.done;
}

// WebGL 을 못 쓰는 컴퓨터면 이 모드는 목록에 나오지 않아요 (달리기만 남음)
const glOK = (() => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) { return false; } })();
if (glOK) {
  MODES.kart = { label: "🏎️ 3D 카트 레이스", desc: "바나나·부스터 한 바퀴 승부", transparent: true, start, frame, stop };
  renderModes();
}
