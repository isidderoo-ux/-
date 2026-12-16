// 결과 발표 모드: 3D 로켓 레이스 (race.html 이 불러옵니다)
//  · 발사대에서 7대의 로켓이 동시에 솟아오릅니다. 로켓 위에는 졸라맨이 타고 있어요
//  · 새·구름 → 열기구·비행기 → 인공위성·운석 → UFO 를 휙휙 피하며 하늘에서 우주로
//  · 장애물에 "쾅!" 부딪히면 휘청, "부스터 점화!"로 치고 나가며 순위가 바뀌고
//  · 실제 득표 순서대로 우주의 결승 게이트를 통과합니다
import * as THREE from "./lib/three.min.js";

const ALT = 240, LX = 5.2, BASE = 3;   // 결승 고도, 로켓 간격, 발사대 높이
const laneX = (i) => (i - (N - 1) / 2) * LX;
const yOf = (p) => BASE + p * ALT;
const GATE = BASE + ALT + 6;           // 결승 게이트 높이 (조종사 머리 근처)

let renderer = null, scene, camera, glCanvas, world = null, st = null;

// ---------------------------------------------------------------- 도우미
function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function faceTexture(i) {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = STORIES[i].color; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(128, 128, 106, 0, 7); g.clip(); g.drawImage(faces[i], 22, 22, 212, 212); g.restore();
  });
}
const mat = (c, r = 0.6, m = 0, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...extra });
const glow = (c, o = 0.9) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 고도별 하늘색: 파란 하늘 → 보랏빛 성층권 → 깜깜한 우주
const SKY = [[0, "#8fd3fe"], [0.3, "#3b82f6"], [0.55, "#3730a3"], [0.75, "#0f0c3a"], [0.95, "#03040c"]].map(([a, c]) => [a, new THREE.Color(c)]);
function skyColor(a, out) {
  for (let k = 1; k < SKY.length; k++) if (a <= SKY[k][0]) return out.copy(SKY[k - 1][1]).lerp(SKY[k][1], (a - SKY[k - 1][0]) / (SKY[k][0] - SKY[k - 1][0]));
  return out.copy(SKY[SKY.length - 1][1]);
}

// ---------------------------------------------------------------- 세상
function buildWorld() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY[0][1]);
  scene.fog = new THREE.Fog(scene.background.clone(), 160, 520);
  const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x365314, 1.6); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.6); sun.position.set(-60, 160, -120); scene.add(sun);

  // 땅: 잔디, 발사장, 멀리 도시
  const grass = new THREE.Mesh(new THREE.CircleGeometry(700, 48), mat(0x4d7c0f, 1));
  grass.rotation.x = -Math.PI / 2; scene.add(grass);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(LX * N + 14, 0.4, 26), mat(0x9ca3af, 0.95));
  apron.position.set(0, 0.2, 4); scene.add(apron);
  const padMat = mat(0x6b7280, 0.8), towerMat = mat(0xdc2626, 0.5, 0.3), steel = mat(0x9ca3af, 0.4, 0.6);
  for (let i = 0; i < N; i++) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, BASE - 0.4, 16), padMat); pad.position.set(laneX(i), (BASE - 0.4) / 2 + 0.4, 0); scene.add(pad);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.9, 15, 0.9), towerMat); tower.position.set(laneX(i), 7.5, 3.2); scene.add(tower);
    for (let k = 0; k < 4; k++) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 2.2), steel); arm.position.set(laneX(i), 4 + k * 3, 2.1); scene.add(arm); }
  }
  // 응원하는 관중 (발사장 뒤)
  const seats = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 70; c++) seats.push([-50 + c * (100 / 70) + rnd(-.3, .3), 0.6 + r * 0.25, 24 + r * 1.6]);
  const crowd = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 8, 6), mat(0xffffff, 0.7), seats.length);
  const palette = ["#f87171", "#fbbf24", "#60a5fa", "#f472b6", "#ffffff", "#34d399", "#a78bfa", "#fb923c"].map((c) => new THREE.Color(c));
  seats.forEach((_, k) => crowd.setColorAt(k, palette[(k * 7) % palette.length]));
  scene.add(crowd);
  // 도시
  const city = [];
  for (let k = 0; k < 140; k++) { const a = rnd(0, Math.PI * 2), d = rnd(160, 330); city.push([Math.cos(a) * d, Math.sin(a) * d, rnd(4, 14), rnd(8, 40)]); }
  const bld = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0xcbd5e1, 0.8), city.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sv = new THREE.Vector3();
  const bcol = ["#cbd5e1", "#94a3b8", "#e2e8f0", "#a5b4fc", "#fecaca"].map((c) => new THREE.Color(c));
  city.forEach(([x, z, w, h], k) => { m4.compose(v.set(x, h / 2, z), q, sv.set(w, h, w)); bld.setMatrixAt(k, m4); bld.setColorAt(k, bcol[k % bcol.length]); });
  scene.add(bld);

  // 구름층 (레인 밖, 뒤쪽과 양옆)
  const puffs = [];
  for (let k = 0; k < 70; k++) {
    const side = Math.random() < 0.6;
    const x = side ? rnd(-160, 160) : (Math.random() < 0.5 ? -1 : 1) * rnd(30, 120);
    const z = side ? rnd(30, 180) : rnd(-20, 80);
    const y = rnd(ALT * 0.18, ALT * 0.4), cx = rnd(2, 5);
    for (let j = 0; j < 5; j++) puffs.push([x + rnd(-cx, cx) * 2, y + rnd(-1.5, 1.5), z + rnd(-cx, cx), rnd(3, 7)]);
  }
  const cloud = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), mat(0xffffff, 1, 0, { transparent: true, opacity: 0.92 }), puffs.length);
  puffs.forEach(([x, y, z, s], k) => { m4.compose(v.set(x, y, z), q, sv.set(s * 1.4, s * 0.8, s)); cloud.setMatrixAt(k, m4); });
  scene.add(cloud);

  // 별 (우주로 갈수록 나타남)
  const sp = [];
  for (let k = 0; k < 2200; k++) {
    const u = rnd(-1, 1), a = rnd(0, Math.PI * 2), r = 600, s = Math.sqrt(1 - u * u);
    sp.push(Math.cos(a) * s * r, ALT * 0.8 + u * r, Math.sin(a) * s * r);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);
  // 달과 고리 행성
  const moon = new THREE.Mesh(new THREE.SphereGeometry(36, 32, 16), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 1, emissive: 0x334155, fog: false,
    map: canvasTex(256, 128, (g, w, h) => { g.fillStyle = "#e5e7eb"; g.fillRect(0, 0, w, h); for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(100,116,139,${rnd(.15, .4)})`; g.beginPath(); g.arc(rnd(0, w), rnd(0, h), rnd(3, 14), 0, 7); g.fill(); } }) }));
  moon.position.set(90, ALT + 70, 300); scene.add(moon);
  const planet = new THREE.Group();
  planet.add(new THREE.Mesh(new THREE.SphereGeometry(22, 32, 16), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.8, emissive: 0x7c2d12, emissiveIntensity: 0.5, fog: false })));
  const ring = new THREE.Mesh(new THREE.RingGeometry(28, 42, 48), new THREE.MeshBasicMaterial({ color: 0xfde68a, side: THREE.DoubleSide, transparent: true, opacity: 0.6, fog: false }));
  ring.rotation.x = 1.2; planet.add(ring);
  planet.position.set(-150, ALT + 20, 260); planet.rotation.z = 0.3; scene.add(planet);

  // 결승 게이트: 양 끝 신호탑 + 체커 레이저 띠 + 간판
  const gate = new THREE.Group(); gate.position.y = GATE;
  const span = LX * N + 8;
  const band = new THREE.Mesh(new THREE.BoxGeometry(span, 0.7, 0.3), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false,
    map: canvasTex(1024, 32, (g, w, h) => { const sq = h / 2; for (let c = 0; c < w / sq; c++) for (let r = 0; r < 2; r++) { g.fillStyle = (c + r) % 2 ? "#111827" : "#ffffff"; g.fillRect(c * sq, r * sq, sq, sq); } }) }));
  gate.add(band);
  const beacons = [];
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 8, 12), mat(0xe5e7eb, 0.3, 0.7)); post.position.set(s * span / 2, 0, 0); gate.add(post);
    const b = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 10), glow(0xfde047, 1)); b.position.set(s * span / 2, 4.6, 0); gate.add(b); beacons.push(b);
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(26, 5), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide,
    map: canvasTex(1024, 200, (g, w, h) => { g.fillStyle = "rgba(15,23,42,.85)"; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 40); g.fill(); g.strokeStyle = "#fde047"; g.lineWidth = 8; g.stroke(); g.fillStyle = "#fde047"; g.font = "110px Jua, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("🏁 결승 게이트 🏁", w / 2, h / 2 + 6); }) }));
  sign.position.set(0, 15, 0.5); sign.rotation.y = Math.PI; gate.add(sign);
  scene.add(gate);

  // 연기·불꽃 알갱이
  const puffTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const smoke = [];
  for (let k = 0; k < 260; k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    s.visible = false; scene.add(s); smoke.push({ s, life: 0, max: 1, vx: 0, vy: 0, vz: 0, grow: 1, op: 0.5 });
  }
  return { crowd, seats, stars, gate, band, beacons, smoke, hemi, rockets: [], obstacles: [] };
}

// ---------------------------------------------------------------- 로켓 + 졸라맨 조종사
function makeRocket(i) {
  const color = new THREE.Color(STORIES[i].color);
  const root = new THREE.Group();   // 로켓 바닥 중심
  const ship = new THREE.Group(); root.add(ship);
  const white = mat(0xf8fafc, 0.35, 0.3), paint = mat(color, 0.4, 0.2), dark = mat(0x374151, 0.5, 0.6);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 5, 20), white); body.position.y = 2.5; ship.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.1, 20), paint); nose.position.y = 6.05; ship.add(nose);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.07, 1.07, 0.55, 20), paint); band.position.y = 1.0; ship.add(band);
  for (let k = 0; k < 3; k++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.8, 1.3), paint);
    const a = k * Math.PI * 2 / 3 + Math.PI / 2;
    fin.position.set(Math.cos(a) * 1.25, 0.7, Math.sin(a) * 1.25); fin.rotation.y = -a; ship.add(fin);
  }
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.8, 0.6, 16), dark); nozzle.position.y = -0.3; ship.add(nozzle);
  // 번호판 (카메라 쪽 = -z)
  const num = new THREE.Mesh(new THREE.CircleGeometry(0.62, 24), new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g) => { g.fillStyle = "#fff"; g.beginPath(); g.arc(32, 32, 32, 0, 7); g.fill(); g.fillStyle = STORIES[i].color; g.font = "46px Jua, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(STORIES[i].id, 32, 36); }) }));
  num.position.set(0, 3.2, -1.0); num.rotation.y = Math.PI; ship.add(num);
  // 불꽃
  const flame = new THREE.Group(); flame.position.y = -0.6; ship.add(flame);
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.75, 3.2, 14), glow(0xff7a18, 0.9)); outer.rotation.x = Math.PI; outer.position.y = -1.6; flame.add(outer);
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.0, 12), glow(0xfff3b0, 1)); inner.rotation.x = Math.PI; inner.position.y = -1.0; flame.add(inner);
  const boostRing = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.12, 8, 24), glow(0x38bdf8, 0.9)); boostRing.rotation.x = Math.PI / 2; boostRing.position.y = -2.4; boostRing.visible = false; flame.add(boostRing);

  // 졸라맨: 코 위에 걸터앉아 카메라(-z) 쪽을 봄
  const black = mat(0x111827, 0.6), shirt = mat(color, 0.5);
  const rider = new THREE.Group(); rider.position.y = 6.9; rider.rotation.y = Math.PI / 2; rider.scale.setScalar(0.82); ship.add(rider);
  const limb = (r, len, m) => { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), m); c.position.y = -len / 2; g.add(c); return g; };
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 1.5, 10), shirt); torso.position.y = 0.75; rider.add(torso);
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const thigh = limb(0.13, 1.0, black); thigh.position.set(0, 0, s * 0.25); rider.add(thigh);
    const shin = limb(0.12, 1.0, black); shin.position.y = -1.0; thigh.add(shin);
    legs.push({ thigh, shin });
    const up = limb(0.11, 0.75, black); up.position.set(0, 1.35, s * 0.36); rider.add(up);
    const fore = limb(0.1, 0.7, black); fore.position.y = -0.75; up.add(fore);
    arms.push({ up, fore });
  }
  const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: faceTexture(i) }));
  head.scale.set(3.0, 3.0, 1); head.position.y = 2.75; rider.add(head);
  // 목도리 (바람에 날림)
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 1.3), mat(0xfde047, 0.6)); scarf.position.set(0.15, 1.45, 0); rider.add(scarf);

  root.position.set(laneX(i), BASE, 0);
  scene.add(root);
  return { root, ship, flame, outer, inner, boostRing, rider, legs, arms, scarf, dodge: 0 };
}
function riderPose(r, o) {
  // o: { t, flail(0~1), cheer, boost }
  r.legs.forEach((L, k) => {
    const sw = Math.sin(o.t * 6 + k * 2) * 0.25;
    L.thigh.rotation.z = 1.35 + sw * 0.4; L.shin.rotation.z = -1.5 + sw;
  });
  r.arms.forEach((A, k) => {
    const d = k ? 1 : -1;
    let th = 1.0 + Math.sin(o.t * 4 + k) * 0.15, fo = 0.5;
    if (o.boost || o.cheer) { th = Math.PI - 0.4 + Math.sin(o.t * 12 + k * 2) * 0.25; fo = 0.1; }
    if (o.flail) { th = th * (1 - o.flail) + (1.6 + Math.sin(o.t * 30 + k * 3) * 1.2) * o.flail; fo = Math.sin(o.t * 25) * o.flail; }
    A.up.rotation.z = th; A.fore.rotation.z = fo;
    A.up.rotation.x = (o.boost || o.cheer) ? d * 0.45 : d * 0.15;
  });
  r.scarf.rotation.y = Math.sin(o.t * 15) * 0.25;
  r.scarf.position.x = -0.2;
}

// ---------------------------------------------------------------- 장애물
function makeObstacle(a) {
  const g = new THREE.Group(); let spin = 0, flap = null, kind;
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  kind = a < 0.22 ? pick(["bird", "bird", "cloud"]) : a < 0.45 ? pick(["balloon", "plane", "cloud"]) : a < 0.72 ? pick(["satellite", "rock"]) : pick(["rock", "ufo", "rock"]);
  if (kind === "bird") {
    const m = mat(0x1f2937, 0.7);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), m); body.scale.set(1.6, 0.8, 0.8); g.add(body);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.5, 6), mat(0xf59e0b)); beak.rotation.z = -Math.PI / 2; beak.position.x = 1.05; g.add(beak);
    flap = [-1, 1].map((s) => { const p = new THREE.Group(); const w = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 1.8), m); w.position.z = s * 0.9; p.add(w); g.add(p); return { p, s }; });
    g.scale.setScalar(1.4);
  } else if (kind === "cloud") {
    const m = mat(0xffffff, 1);
    for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(rnd(1.1, 1.7), 10, 8), m); b.position.set(rnd(-1.6, 1.6), rnd(-0.4, 0.5), rnd(-0.6, 0.6)); g.add(b); }
  } else if (kind === "balloon") {
    const c = new THREE.Color().setHSL(Math.random(), 0.8, 0.55);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1.9, 16, 12), mat(c, 0.5)); ball.scale.y = 1.15; ball.position.y = 1.2; g.add(ball);
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.8), mat(0x92400e, 0.9)); basket.position.y = -1.6; g.add(basket);
  } else if (kind === "plane") {
    const w = mat(0xf1f5f9, 0.4, 0.3), b = mat(0x2563eb, 0.5);
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 4.2, 12), w); fus.rotation.z = Math.PI / 2; g.add(fus);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 4.6), b); g.add(wing);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 0.12), b); tail.position.set(-1.9, 0.55, 0); g.add(tail);
  } else if (kind === "satellite") {
    const core = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), mat(0xfbbf24, 0.3, 0.8)); g.add(core);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 1.1), mat(0x1d4ed8, 0.3, 0.5)); p.position.x = s * 2.0; g.add(p); }
    const dish = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.4, 12, 1, true), mat(0xe5e7eb, 0.4, 0.5)); dish.position.y = 0.8; g.add(dish);
    spin = 0.6;
  } else if (kind === "rock") {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rnd(1.2, 1.8), 0), mat(0x78716c, 0.95, 0, { flatShading: true })); rock.scale.set(1, rnd(0.7, 1), rnd(0.8, 1.2)); g.add(rock);
    spin = rnd(0.8, 1.8);
  } else {
    const disk = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 1.2, 0.5, 20), mat(0x94a3b8, 0.3, 0.8)); g.add(disk);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x67e8f9, 0.1, 0.2, { transparent: true, opacity: 0.8 })); dome.position.y = 0.2; g.add(dome);
    for (let k = 0; k < 6; k++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), glow(k % 2 ? 0xf472b6 : 0x4ade80, 1)); const a = k / 6 * Math.PI * 2; l.position.set(Math.cos(a) * 1.7, -0.05, Math.sin(a) * 1.7); g.add(l); }
    spin = 1.2;
  }
  scene.add(g);
  return { g, spin, flap, kind, hit: -1, vel: new THREE.Vector3(), home: new THREE.Vector3() };
}

// ---------------------------------------------------------------- 사건: 충돌 쾅!, 부스터 점화
function findEvents(plan) {
  const ev = [];
  for (let i = 0; i < N; i++) {
    const f = plan.f[i] || 1;
    let lastHit = -1, lastBoost = -1, hits = 0;
    for (let u = 0.06; u < 0.95; u += 0.004) {
      const a = speed(plan, i, u - 0.004), b = speed(plan, i, u), c = speed(plan, i, u + 0.004);
      if (b < a && b <= c && b < 0.8 * f && u - lastHit > 0.15 && hits < 3) { ev.push({ type: "hit", i, u: Math.max(0.06, u - 0.03) }); lastHit = u; hits++; }
      if (b > a && b >= c && b > 1.25 * f && u - lastBoost > 0.12) { ev.push({ type: "boost", i, u: Math.max(0.04, u - 0.04) }); lastBoost = u; }
    }
  }
  return ev;
}
function placeObstacles(plan, events) {
  world.obstacles.forEach((o) => scene.remove(o.g));
  world.obstacles = [];
  // 부딪힐 장애물: 그 순간 로켓 코끝 바로 위
  events.filter((e) => e.type === "hit").forEach((e) => {
    const p = progress(plan, e.i, e.u);
    const o = makeObstacle(p);
    o.home.set(laneX(e.i), yOf(p) + 8.2, 0); o.g.position.copy(o.home); o.lane = e.i; o.ev = e; o.dodge = false;
    world.obstacles.push(o);
  });
  // 피해 갈 장애물: 레인마다 몇 개씩
  for (let i = 0; i < N; i++) {
    const mine = world.obstacles.filter((o) => o.lane === i).map((o) => (o.home.y - BASE) / ALT);
    let tries = 0, made = 0;
    while (made < 4 && tries++ < 40) {
      const a = rnd(0.1, 0.93);
      if (mine.some((m) => Math.abs(m - a) < 0.07)) continue;
      mine.push(a);
      const o = makeObstacle(a);
      o.home.set(laneX(i) + rnd(-0.4, 0.4), yOf(a) + 8, rnd(-0.5, 0.5)); o.g.position.copy(o.home);
      o.lane = i; o.dodge = true; o.side = Math.random() < 0.5 ? -1 : 1; o.whoosh = false;
      world.obstacles.push(o); made++;
    }
  }
}

// ---------------------------------------------------------------- 시작/종료
function ensureRenderer() {
  if (renderer) return;
  glCanvas = document.createElement("canvas");
  glCanvas.style.cssText = "position:fixed;display:none;";
  document.body.insertBefore(glCanvas, document.getElementById("cv"));
  renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  camera = new THREE.PerspectiveCamera(50, W / H, 0.3, 1600);
  world = buildWorld();
}
function start(votes, final) {
  ensureRenderer();
  world.rockets.forEach((r) => scene.remove(r.root));
  world.rockets = STORIES.map((_, i) => makeRocket(i));
  world.smoke.forEach((p) => { p.life = 0; p.s.visible = false; });
  const plan = makePlan(votes), events = findEvents(plan);
  placeObstacles(plan, events);
  st = {
    plan, final, events, phase: "count", t: -3.4, p: STORIES.map(() => 0), order: STORIES.map((_, i) => i),
    leader: -1, lastSwap: -9, banner: null, pops: [], hit: STORIES.map(() => -9), boost: STORIES.map(() => -9), slot: STORIES.map((_, i) => i),
    countShown: 4, frozen: 0, after: 0, flash: 0, beatT: 0, done: false, lastLap: false, gateT: -1, stage: 0, rumble: 0,
    shot: { type: "launch", since: -3.4, fixed: null }, camPos: new THREE.Vector3(), look: new THREE.Vector3(), cut: true,
  };
  glCanvas.style.display = "block";
  return st;
}
function stop() { if (glCanvas) glCanvas.style.display = "none"; }

// ---------------------------------------------------------------- 진행
const STAGES = [[0.3, "☁️ 구름 위로!", "#e0f2fe"], [0.58, "🌌 성층권 돌파!", "#c4b5fd"], [0.78, "🪐 우주 진입!", "#fde047"]];
function update(dt) {
  const T = RACE_SECONDS;
  if (st.phase === "count") {
    st.t += dt;
    const c = Math.ceil(-st.t);
    if (c < st.countShown && c >= 1 && st.t > -3) { st.countShown = c; sfx.count(); }
    if (st.t >= 0) { st.phase = "race"; st.t = 0; sfx.go(); noise(1.6, 0.5, 200); st.banner = { text: "3, 2, 1… 발사!", t: 0, color: "#fde047" }; }
  } else if (st.phase === "race") {
    st.t += dt;
    const u = Math.min(1, st.t / T);
    for (let i = 0; i < N; i++) st.p[i] = progress(st.plan, i, u);
    st.events.forEach((e) => {
      if (e.done || u < e.u) return;
      e.done = true;
      if (e.type === "hit") {
        st.hit[e.i] = st.t;
        const o = world.obstacles.find((x) => x.ev === e);
        if (o) { o.hit = st.t; o.vel.set((Math.random() < 0.5 ? -1 : 1) * rnd(10, 16), rnd(4, 10), rnd(-10, -4)); }
        st.pops.push({ text: "쾅!", i: e.i, color: "#f87171", t: 0 }); noise(0.4, 0.45, 250); tone(420, 0.4, "triangle", 0.12, 0, 90);
      } else { st.boost[e.i] = st.t; st.pops.push({ text: "부스터 점화!", i: e.i, color: "#38bdf8", t: 0 }); tone(220, 0.6, "sawtooth", 0.07, 0, 1200); noise(0.5, 0.2, 500); }
    });
    st.beatT -= dt;
    if (st.beatT <= 0) { sfx.beat(u > 0.8); st.beatT = 0.5 - 0.32 * u; }
    const lp = st.p[st.order[0]];
    if (st.stage < STAGES.length && lp > STAGES[st.stage][0]) {
      const [, text, color] = STAGES[st.stage++];
      if (!st.banner || st.banner.t > 0.8) st.banner = { text, t: 0, color };
    }
    if (u > 0.86 && !st.lastLap) { st.lastLap = true; st.banner = { text: "🔥 결승 게이트가 코앞! 🔥", t: 0, color: "#fb923c" }; }
    if (u >= 1) { st.phase = "freeze"; st.frozen = 0; st.flash = 1; st.gateT = 0; sfx.finish(); }
  } else if (st.phase === "freeze") {
    st.frozen += dt;
    if (st.frozen > 1.1) { st.phase = "after"; st.after = 0; }
  } else if (st.phase === "after") {
    st.after += dt;
    for (let i = 0; i < N; i++) {
      const v = Math.max(speed(st.plan, i, 1), (1.03 - st.plan.f[i]) / (2.0 / T)) / T;
      const lim = 1.07 - st.final.indexOf(i) * 0.009;
      st.p[i] = Math.min(lim, st.p[i] + v * dt * (st.p[i] > 1 ? Math.max(0, (lim - st.p[i]) / 0.05) : 1));
    }
    if (st.after > 2.8) st.done = true;
  }
  if (st.gateT >= 0) st.gateT += dt;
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

function puff(x, y, z, o) {
  const p = world.smoke.find((q) => q.life <= 0);
  if (!p) return;
  p.life = p.max = o.life; p.s.visible = true; p.s.position.set(x, y, z);
  p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.grow = o.grow || 3; p.op = o.op ?? 0.5; p.size = o.size || 1;
  p.s.material.color.set(o.color || 0xffffff);
}

function placeAll(dt) {
  const t = st.t, racing = st.phase === "race" || st.phase === "after" || st.phase === "freeze";
  const ign = st.phase === "count" ? smooth(-1.4, 0, t) * 0.35 : 1;
  world.rockets.forEach((r, i) => {
    const y = yOf(st.p[i]);
    const hitAge = t - st.hit[i], boostAge = t - st.boost[i];
    const hitK = hitAge >= 0 && hitAge < 1.1 ? 1 - hitAge / 1.1 : 0;
    const boosting = racing && boostAge >= 0 && boostAge < 1.3;
    // 피하기: 앞에 있는 장애물 옆으로 휙
    let dodge = 0;
    world.obstacles.forEach((o) => {
      if (!o.dodge || o.lane !== i) return;
      const d = o.home.y - (y + 7.5);
      if (d < 9 && d > -5) {
        const k = d > 0 ? 1 - d / 9 : 1 + d / 5;
        dodge += o.side * 2.7 * Math.sin(Math.PI / 2 * Math.max(0, k));
        if (!o.whoosh && d < 4 && st.phase === "race") { o.whoosh = true; if (Math.random() < 0.25) tone(900, 0.18, "sine", 0.04, 0, 300); }
      }
    });
    r.dodge += (dodge - r.dodge) * Math.min(1, dt * 10);
    const finished = st.phase === "after" && st.p[i] > 1.0;
    const wob = racing ? Math.sin(t * 3 + i * 1.7) * 0.25 : 0;
    const shake = st.phase === "count" && t > -1.4 ? rnd(-0.04, 0.04) : 0;
    r.root.position.set(laneX(i) + r.dodge + wob + shake, y, 0);
    r.ship.rotation.z = -r.dodge * 0.12 + Math.sin(hitAge * 26) * 0.5 * hitK;
    r.ship.rotation.y = hitK > 0 ? (1 - hitK) * Math.PI * 4 : Math.sin(t * 0.7 + i) * 0.15;
    // 불꽃
    const fl = (0.85 + Math.random() * 0.3) * ign * (boosting ? 1.9 : 1) * (hitK > 0.4 ? 0.35 : 1) * (st.phase === "after" && st.p[i] > 1.0 ? 0.6 : 1);
    r.flame.scale.set(boosting ? 1.3 : 1, Math.max(0.01, fl), boosting ? 1.3 : 1);
    r.flame.visible = fl > 0.02;
    r.outer.material.color.set(boosting ? 0x60a5fa : 0xff7a18);
    r.boostRing.visible = boosting; if (boosting) r.boostRing.scale.setScalar(1 + ((boostAge * 3) % 1) * 1.2);
    riderPose(r, { t: t + i, flail: hitK, boost: boosting, cheer: (st.phase === "after" || st.phase === "freeze") && st.p[i] > 1.0 });
    // 연기
    const alt = st.p[i];
    if (ign > 0.1 && Math.random() < (racing ? 0.9 : 0.5)) {
      const space = smooth(0.55, 0.85, alt);
      puff(r.root.position.x + rnd(-.3, .3), y - 2.4, rnd(-.3, .3), {
        life: racing ? 1.1 : 0.8, vx: rnd(-1, 1), vy: racing ? -6 : 1.5, vz: rnd(-1, 1), grow: racing ? 3.2 : 4,
        color: boosting ? 0x93c5fd : 0xfff7ed, op: (racing ? 0.55 : 0.7) * (1 - space * 0.6), size: 1.4,
      });
    }
    if (st.phase === "count" && t > -1.2 && Math.random() < 0.8) puff(laneX(i) + rnd(-3, 3), 0.8, rnd(-2, 2), { life: 1.6, vx: rnd(-4, 4), vy: 1, vz: rnd(-3, 3), grow: 5, color: 0xf1f5f9, op: 0.6, size: 2 });
    if (hitK > 0.3 && Math.random() < 0.7) puff(r.root.position.x, y + 6, 0, { life: 0.9, vx: rnd(-3, 3), vy: rnd(-1, 2), vz: rnd(-3, 3), grow: 4, color: 0x374151, op: 0.6, size: 1.5 });
    if (finished && Math.random() < 0.25) {
      const c = new THREE.Color().setHSL(Math.random(), 1, 0.6);
      puff(r.root.position.x + rnd(-4, 4), y + rnd(10, 16), rnd(-3, 3), { life: 0.9, vx: rnd(-6, 6), vy: rnd(-2, 6), vz: rnd(-4, 4), grow: 1, color: c, op: 1, size: 0.8 });
    }
  });
  world.smoke.forEach((p) => {
    if (p.life <= 0) return;
    p.life -= dt;
    p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
    const age = 1 - p.life / p.max, s = p.size * (1 + age * p.grow);
    p.s.scale.set(s, s, 1); p.s.material.opacity = Math.max(0, 1 - age) * p.op;
    if (p.life <= 0) p.s.visible = false;
  });
  // 장애물
  world.obstacles.forEach((o) => {
    if (o.spin) { o.g.rotation.y += o.spin * dt; o.g.rotation.x += o.spin * 0.5 * dt; }
    if (o.flap) o.flap.forEach(({ p, s }) => (p.rotation.x = s * Math.sin(t * 14 + o.home.y) * 0.7));
    if (o.hit >= 0) {
      const a = t - o.hit;
      o.g.position.copy(o.home).addScaledVector(o.vel, a); o.g.position.y -= 6 * a * a;
      o.g.rotation.z += dt * 8; o.g.scale.setScalar(Math.max(0.01, 1 - a * 0.5));
      o.g.visible = a < 2;
    } else {
      o.g.position.set(o.home.x + Math.sin(t * 0.8 + o.home.y) * 0.4, o.home.y + Math.sin(t * 1.3 + o.home.y) * 0.3, o.home.z);
      if (o.kind === "bird" || o.kind === "plane") o.g.rotation.y = Math.sin(t * 0.5 + o.home.y) * 0.4;
      o.g.visible = true; o.g.scale.setScalar(o.kind === "bird" ? 1.4 : 1);
    }
  });
  // 게이트
  world.beacons.forEach((b, k) => b.material.opacity = 0.5 + 0.5 * Math.abs(Math.sin(t * 6 + k)));
  if (st.gateT >= 0) world.band.material.color.setHSL((st.gateT * 0.8) % 1, 1, 0.7); else world.band.material.color.set(0xffffff);
  // 관중
  const m4 = new THREE.Matrix4();
  const hype = st.phase === "count" || st.t < 2 ? 1 : 0.3;
  world.seats.forEach(([x, y, z], k) => { m4.makeTranslation(x, y + Math.max(0, Math.sin(t * 9 + k * 1.7)) * 0.45 * hype, z); world.crowd.setMatrixAt(k, m4); });
  world.crowd.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- 중계 카메라
const SHOTS = ["side", "above", "below", "leader", "orbit"];
function setShot(type) { st.shot = { type, since: st.t, fixed: null }; st.cut = true; }
function camera3(dt) {
  const u = st.t / RACE_SECONDS;
  if (st.phase === "race") {
    if (u > 0.86 && st.shot.type !== "finish") setShot("finish");
    else if (st.shot.type === "launch" && st.t > 2.2) setShot("side");
    else if (!["finish", "launch"].includes(st.shot.type) && st.t - st.shot.since > 3.0) {
      const next = SHOTS.filter((s) => s !== st.shot.type);
      setShot(next[Math.floor(Math.random() * next.length)]);
    }
  }
  const lead = st.order[0], Ly = yOf(st.p[lead]) + 5, Lx = world.rockets[lead].root.position.x;
  const pc = st.order.slice(0, 4).reduce((a, i) => a + yOf(st.p[i]), 0) / 4 + 5;
  const tail = yOf(st.p[st.order[N - 1]]) + 5;
  let pos, look, fov = 50;
  switch (st.shot.type) {
    case "launch": { // 발사대 앞 낮은 곳에서 올려다보며 따라 올라감
      const k = Math.max(0, st.t);
      pos = new THREE.Vector3(14 - Math.min(10, (st.t + 3.4) * 2), 3 + k * k * 1.6, -30); look = new THREE.Vector3(0, 7 + k * k * 2.6, 0); fov = 55; break;
    }
    case "side": { // 정면: 7대가 나란히
      const span = Math.max(18, (Ly - tail) + 14);
      pos = new THREE.Vector3(0, (pc + Ly) / 2 + 2, -Math.max(40, span / (2 * Math.tan(25 * Math.PI / 180)) + 4)); look = new THREE.Vector3(0, (pc + Ly) / 2, 0); break;
    }
    case "above": // 위에서 내려다보기: 다가오는 장애물과 얼굴
      pos = new THREE.Vector3(5, Ly + 34, -20); look = new THREE.Vector3(0, pc - 4, 0); fov = 55; break;
    case "below": // 아래에서 올려다보기: 불꽃과 연기
      pos = new THREE.Vector3(-10, tail - 22, -26); look = new THREE.Vector3(0, Ly + 6, 0); fov = 55; break;
    case "leader": // 선두 클로즈업
      pos = new THREE.Vector3(Lx + 9, Ly + 6, -17); look = new THREE.Vector3(Lx, Ly + 4, 0); fov = 45; break;
    case "orbit": { // 무리 주위를 빙글
      const a = -Math.PI / 2 + Math.sin((st.t - st.shot.since) * 0.45) * 1.0;
      pos = new THREE.Vector3(Math.cos(a) * 46, pc + 8, Math.sin(a) * 46); look = new THREE.Vector3(0, pc + 2, 0); break;
    }
    case "finish": // 게이트 위에서 올라오는 로켓들
      pos = new THREE.Vector3(12, GATE + 1, -46); look = new THREE.Vector3(0, st.phase === "race" ? Math.min(GATE - 2, (Ly + GATE) / 2) : GATE + 4, 0); fov = 46; break;
  }
  if (camera.fov !== fov) { camera.fov += (fov - camera.fov) * (st.cut ? 1 : Math.min(1, dt * 4)); camera.updateProjectionMatrix(); }
  st.camPos.lerp(pos, st.cut ? 1 : 1 - Math.exp(-dt * 5)); st.look.lerp(look, st.cut ? 1 : 1 - Math.exp(-dt * 7));
  st.cut = false;
  camera.position.copy(st.camPos); camera.lookAt(st.look);
  // 고도에 따라 하늘색, 별
  const a = Math.max(0, camera.position.y - BASE) / ALT;
  skyColor(a, scene.background); scene.fog.color.copy(scene.background);
  world.stars.material.opacity = smooth(0.45, 0.85, a);
  world.hemi.intensity = 1.6 - smooth(0.5, 0.9, a) * 0.6;
}

// ---------------------------------------------------------------- 2D 글씨
function project(x, y, z) {
  const v = new THREE.Vector3(x, y, z).project(camera);
  return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, ok: v.z < 1 && v.z > -1 };
}
function drawHUD(dt) {
  ctx.textBaseline = "middle";
  if (st.phase === "race") STORIES.forEach((_, i) => {
    const r = world.rockets[i].root.position, s = project(r.x, r.y + 12.3, r.z);
    if (!s.ok || s.x < -50 || s.x > W + 50 || s.y < -30 || s.y > H + 30) return;
    const rk = st.order.indexOf(i), label = `${rk + 1}위 ${STORIES[i].name}`;
    ctx.font = "24px Jua"; const w = ctx.measureText(label).width + 22;
    ctx.fillStyle = rk === 0 ? "rgba(250,204,21,.95)" : "rgba(17,24,39,.75)"; roundRect(ctx, s.x - w / 2, s.y - 17, w, 34, 17); ctx.fill();
    ctx.fillStyle = rk === 0 ? "#111827" : "#fff"; ctx.textAlign = "center"; ctx.fillText(label, s.x, s.y + 1);
  });
  st.pops.forEach((p) => {
    const r = world.rockets[p.i].root.position, s = project(r.x, r.y + 14, r.z);
    if (!s.ok) return;
    ctx.save(); ctx.globalAlpha = Math.min(1, 2 * (1.2 - p.t)); bigText(ctx, p.text, s.x, s.y - p.t * 50, 44, p.color, 10); ctx.restore();
  });
  // 왼쪽 실시간 순위 + 고도계
  const x0 = 24, top = 120;
  ctx.fillStyle = "rgba(15,23,42,.72)"; roundRect(ctx, x0, top - 70, 370, 7 * 96 + 90, 26); ctx.fill();
  ctx.fillStyle = "#fde047"; ctx.font = "34px Jua"; ctx.textAlign = "left"; ctx.fillText("🚀 실시간 순위", x0 + 24, top - 30);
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
  // 오른쪽 고도계
  const gx = W - 70, gy0 = H - 120, gy1 = 150;
  ctx.fillStyle = "rgba(15,23,42,.6)"; roundRect(ctx, gx - 34, gy1 - 50, 68, gy0 - gy1 + 90, 20); ctx.fill();
  const grad = ctx.createLinearGradient(0, gy0, 0, gy1); grad.addColorStop(0, "#38bdf8"); grad.addColorStop(0.55, "#6366f1"); grad.addColorStop(1, "#0f172a");
  ctx.fillStyle = grad; roundRect(ctx, gx - 6, gy1, 12, gy0 - gy1, 6); ctx.fill();
  ctx.font = "26px Jua"; ctx.textAlign = "center"; ctx.fillText("🏁", gx, gy1 - 24);
  ctx.fillText("🌍", gx, gy0 + 26);
  st.order.slice().reverse().forEach((i) => drawFace(ctx, i, gx, gy0 - (gy0 - gy1) * Math.min(1, st.p[i]), 17, 3));
  // 위쪽 시간
  const left = Math.max(0, RACE_SECONDS - Math.max(0, st.t));
  ctx.fillStyle = "rgba(15,23,42,.72)"; roundRect(ctx, W / 2 - 270, 22, 540, 70, 35); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.2)"; roundRect(ctx, W / 2 - 240, 64, 480, 12, 6); ctx.fill();
  ctx.fillStyle = "#4ade80"; roundRect(ctx, W / 2 - 240, 64, Math.max(12, 480 * Math.min(1, Math.max(0, st.t) / RACE_SECONDS)), 12, 6); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "30px Jua"; ctx.textAlign = "center";
  ctx.fillText(st.phase === "race" ? `🚀 사연 로켓 레이스 · ${left.toFixed(1)}초` : st.phase === "count" ? "🚀 사연 로켓 레이스 · 발사 준비" : "🏁 결승!", W / 2, 44);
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
  MODES.rocket3d = { label: "🚀 3D 로켓 레이스", desc: "장애물 피해 우주 결승선까지!", transparent: true, start, frame, stop };
  renderModes();
}
