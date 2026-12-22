// 결과 발표 모드: 3D 경마 — 고화질판 (race.html 이 불러옵니다)
//  · 타원형 경마장 한 바퀴. 출발 게이트가 열리면 7마리가 동시에 뛰쳐나갑니다
//  · 졸라맨 기수가 말을 타고, "휘청!"·"채찍질!"로 순위가 바뀌고
//  · 마지막 직선에서 사진 판정과 함께 실제 득표 순서대로 결승선을 통과합니다
import { THREE, registerRace, canvasTex, signTex, numTex, mat, rnd, V, makeStick, cheer, makePuffs } from "./mode3d-engine.js?v=20261217rb";
import { sunDir, addSky, addSun, grassMaterial, bumpy, makeStand, leafTrees, shadows } from "./mode3d-hq.js?v=20261217rb";

const L = 110, R = 38, LANE = 2.5, R0 = R + 2;              // 직선 길이, 안쪽 반지름, 레인 폭
const TOTAL = 2 * L + 2 * Math.PI * R;                      // 한 바퀴 (안쪽 기준)
const XF = L / 2 - 22;                                      // 결승선 x (홈 직선)
const DF = XF + L / 2;                                      // 결승선까지 거리
const rOf = (i) => R0 + i * LANE;

// 거리 d(한 바퀴 기준), 반지름 r → 위치·진행 방향
function at(d, r, out = V()) {
  d = ((d % TOTAL) + TOTAL) % TOTAL;
  const C = Math.PI * R;
  let x, z, dx, dz;
  if (d < L) { x = -L / 2 + d; z = -r; dx = 1; dz = 0; }
  else if (d < L + C) { const a = -Math.PI / 2 + (d - L) / R; x = L / 2 + r * Math.cos(a); z = r * Math.sin(a); dx = -Math.sin(a); dz = Math.cos(a); }
  else if (d < 2 * L + C) { x = L / 2 - (d - L - C); z = r; dx = -1; dz = 0; }
  else { const a = Math.PI / 2 + (d - 2 * L - C) / R; x = -L / 2 + r * Math.cos(a); z = r * Math.sin(a); dx = -Math.sin(a); dz = Math.cos(a); }
  out.set(x, 0, z); out.heading = Math.atan2(-dz, dx);
  return out;
}
const dOf = (p) => DF + p * TOTAL;

// ---------------------------------------------------------------- 경마장
const SUN = sunDir(42, 20);   // 관중석(-z) 쪽을 보는 카메라 뒤에서 비추도록
function build(scene, camera, renderer, q) {
  addSky(scene, renderer, SUN, { fog: [0xaec4da, 320, 1300] });
  const sun = addSun(scene, SUN, { half: [42, 32], high: q.high });

  const grass = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), grassMaterial([110, 110]));
  grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true; scene.add(grass);

  // 흙 주로 (안쪽 R ~ 바깥 R0+7레인+2): 고운 흙 + 발굽 자국 + 요철
  const RO = rOf(N) + 1.5, pts = 160;
  const shape = new THREE.Shape(), hole = new THREE.Path(), p = V();
  for (let k = 0; k <= pts; k++) { at(TOTAL * k / pts, RO, p); k ? shape.lineTo(p.x, -p.z) : shape.moveTo(p.x, -p.z); }
  for (let k = pts; k >= 0; k--) { at(TOTAL * k / pts, R, p); k === pts ? hole.moveTo(p.x, -p.z) : hole.lineTo(p.x, -p.z); }
  shape.holes.push(hole);
  const dirtTex = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = "#8a5a2b"; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 40000; k++) { g.fillStyle = Math.random() < .5 ? `rgba(40,20,5,${Math.random() * 0.2})` : `rgba(230,190,140,${Math.random() * 0.16})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(50,28,10,${rnd(0.08, 0.2)})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, rnd(4, 8), rnd(3, 5), rnd(0, 3), 0, 7); g.fill(); }
  }, [1 / 12, 1 / 12]);
  const dirt = new THREE.Mesh(new THREE.ShapeGeometry(shape, 1), new THREE.MeshStandardMaterial({ map: dirtTex, normalMap: bumpy(256, 8000, 0.7, 1.4, 3, [1 / 6, 1 / 6]), roughness: 0.97 }));
  dirt.rotation.x = -Math.PI / 2; dirt.position.y = 0.05; dirt.receiveShadow = true; scene.add(dirt);
  // 결승선
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.6, RO - R), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }));
  fl.rotation.x = -Math.PI / 2; fl.position.set(XF, 0.08, -(R + RO) / 2); fl.receiveShadow = true; scene.add(fl);

  // 흰 난간 (안쪽, 바깥): 광택 페인트
  const railMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  for (const r of [R - 0.4, RO + 0.4]) {
    const cp = []; for (let k = 0; k < 120; k++) { at(TOTAL * k / 120, r, p); cp.push(V(p.x, 1.2, p.z)); }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cp, true), 300, 0.1, 8, true), railMat); tube.castShadow = true; scene.add(tube);
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 8), railMat, 160), m4 = new THREE.Matrix4();
    for (let k = 0; k < 160; k++) { at(TOTAL * k / 160, r, p); m4.makeTranslation(p.x, 0.6, p.z); posts.setMatrixAt(k, m4); }
    posts.castShadow = true; scene.add(posts);
  }
  // 결승 기둥 (빨강·흰 원판)
  for (const r of [R - 0.6, RO + 0.6]) {
    at(DF, r, p);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 6, 12), mat(0xf8fafc, 0.3, 0.2)); pole.position.set(p.x, 3, p.z); pole.castShadow = true; scene.add(pole);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.12, 32), new THREE.MeshStandardMaterial({ roughness: 0.4, map: canvasTex(64, 64, (g) => { g.fillStyle = "#dc2626"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#fff"; g.fillRect(28, 0, 8, 64); g.fillRect(0, 28, 64, 8); }) }));
    disc.rotation.z = Math.PI / 2; disc.position.set(p.x, 6.2, p.z); disc.castShadow = true; scene.add(disc);
  }

  // 관중석 (홈 직선 바깥): 계단·의자·사람·지붕
  const zS = -(RO + 7);
  const stand = makeStand(L + 30, { rows: 8, seatColor: 0x15803d });
  stand.group.rotation.y = Math.PI; stand.group.position.set(0, 0, zS); scene.add(stand.group);

  // 안쪽: 전광판, 연못, 나무
  const frameM = mat(0x18181b, 0.5, 0.6);
  const screen = new THREE.MeshBasicMaterial({ map: signTex(`🐎 ${ITEM} 경마 대회`, { size: 130 }), toneMapped: false });
  const board = new THREE.Mesh(new THREE.BoxGeometry(40, 9, 0.6), [frameM, frameM, frameM, frameM, screen, screen]);
  board.position.set(-10, 14, 6); board.castShadow = true; scene.add(board);
  for (const x of [-26, 6]) { const pl = new THREE.Mesh(new THREE.BoxGeometry(0.8, 14, 0.8), frameM); pl.position.set(x, 7, 6.5); pl.castShadow = true; scene.add(pl); }
  const pond = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshPhysicalMaterial({ color: 0x1e6b8a, roughness: 0.05, metalness: 0.1, clearcoat: 1 }));
  pond.rotation.x = -Math.PI / 2; pond.scale.set(1.6, 1, 1); pond.position.set(30, 0.06, 14); pond.receiveShadow = true; scene.add(pond);
  const trees = [];
  for (let k = 0; k < 40; k++) { const x = rnd(-L / 2 - 10, L / 2 + 10), z = rnd(-R + 28, R - 22); if (Math.hypot(x - 30, (z - 14) * 1.6) < 22 || (Math.abs(x + 10) < 24 && Math.abs(z - 6) < 6)) continue; trees.push([x, 0, z, rnd(0.8, 1.3)]); }
  for (let k = 0; k < 160; k++) { const a = rnd(0, Math.PI * 2), d = rnd(RO + L / 2 + 30, 330); const x = Math.cos(a) * d, z = Math.sin(a) * d * 0.8; if (z < -RO - 10 && Math.abs(x) < L) continue; trees.push([x, 0, z, rnd(1, 1.8)]); }
  leafTrees(scene, trees);
  // 먼 언덕
  const hillMat = mat(0x5b7a4a, 1);
  for (let k = 0; k < 18; k++) { const a = rnd(0, Math.PI * 2), d = rnd(420, 520); const hl = new THREE.Mesh(new THREE.SphereGeometry(rnd(50, 90), 16, 10), hillMat); hl.scale.y = rnd(0.25, 0.4); hl.position.set(Math.cos(a) * d, -5, Math.sin(a) * d); scene.add(hl); }

  // 출발 게이트 (출발하면 땅속으로 내려감)
  const gate = new THREE.Group(), gm = new THREE.MeshPhysicalMaterial({ color: 0x15803d, roughness: 0.4, metalness: 0.3, clearcoat: 0.6 }), doors = [];
  const g0 = at(DF, 0);
  for (let i = 0; i <= N; i++) { const wall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 0.2), gm); wall.position.set(0, 1.7, -(R0 - LANE / 2 + i * LANE)); gate.add(wall); }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.6, LANE * N + 0.6), gm); beam.position.set(0, 3.6, -(R0 + (N - 1) * LANE / 2)); gate.add(beam);
  for (let i = 0; i < N; i++) {
    const pivot = new THREE.Group(); pivot.position.set(1.7, 0, -(R0 - LANE / 2 + i * LANE)); gate.add(pivot);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, LANE - 0.3), mat(0xfacc15, 0.4, 0.2)); door.position.set(0, 1.5, -(LANE - 0.3) / 2 - 0.15); pivot.add(door);
    doors.push(pivot);
  }
  shadows(gate, true, false);
  for (let i = 0; i < N; i++) { const n = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: numTex(i), roughness: 0.6 })); n.position.set(1.81, 3.6, -(R0 + i * LANE)); n.rotation.y = Math.PI / 2; gate.add(n); }
  gate.position.x = g0.x + 1.0; scene.add(gate);

  return { crowd: stand.crowd, gate, doors, dust: makePuffs(scene, 220), horses: [], sun };
}

// ---------------------------------------------------------------- 말 + 졸라맨 기수
const COATS = ["#7c4a2d", "#3f2a1d", "#a0522d", "#d2b48c", "#5b3a29", "#f5f5f4", "#2b1d14", "#8b6b4a"];
function makeHorse(scene, i) {
  const coat = new THREE.MeshPhysicalMaterial({ color: COATS[i % COATS.length], roughness: 0.45, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color(0xffe8cc) }), dark = mat(0x1c1917, 0.8);
  const root = new THREE.Group(), horse = new THREE.Group(); root.add(horse);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.75, 2.2, 6, 12), coat); body.rotation.z = Math.PI / 2; body.scale.set(1, 1, 0.85); body.position.y = 2.45; horse.add(body);
  const neckG = new THREE.Group(); neckG.position.set(1.35, 2.75, 0); horse.add(neckG);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.55, 1.8, 10), coat); neck.position.set(0.35, 0.75, 0); neck.rotation.z = -0.55; neckG.add(neck);
  const head = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.5), coat); head.position.set(1.05, 1.45, 0); head.rotation.z = -0.45; neckG.add(head);
  const mane = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.7, 0.16), dark); mane.position.set(0.1, 0.9, 0); mane.rotation.z = -0.55; neckG.add(mane);
  for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.35, 6), coat); ear.position.set(0.6, 1.85, s * 0.15); neckG.add(ear); }
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.2, 1.5, 6), dark); tail.position.set(-1.9, 2.3, 0); tail.rotation.z = -0.9; horse.add(tail);
  const legs = [];
  for (const [x, z, ph] of [[1.0, 0.35, 0], [1.0, -0.35, 0.6], [-1.0, 0.35, Math.PI], [-1.0, -0.35, Math.PI + 0.6]]) {
    const up = new THREE.Group(); up.position.set(x, 2.1, z); horse.add(up);
    const a = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 1.1, 8), coat); a.position.y = -0.55; up.add(a);
    const low = new THREE.Group(); low.position.y = -1.1; up.add(low);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.95, 8), coat); b.position.y = -0.47; low.add(b);
    const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.24), dark); hoof.position.y = -0.95; low.add(hoof);
    legs.push({ up, low, ph, front: x > 0 });
  }
  // 안장 천 (사연 색 + 번호)
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 1.75), mat(new THREE.Color(STORIES[i].color), 0.6)); cloth.position.set(0, 3.12, 0); horse.add(cloth);
  for (const s of [-1, 1]) { const n = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: numTex(i), toneMapped: false })); n.position.set(0, 2.75, s * 0.68); n.rotation.y = s > 0 ? 0 : Math.PI; horse.add(n); }
  // 기수
  shadows(horse, true, false);
  const j = makeStick(i, { hip: 0.62, head: 2.6, hq: true });
  j.body.position.set(-0.1, 3.3, 0); j.body.scale.setScalar(0.72); horse.add(j.body);
  // 바람 줄 (채찍질)
  const lines = new THREE.Group();
  for (let k = 0; k < 5; k++) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 })); l.position.set(-2.6 - rnd(0, 1.2), 1.6 + k * 0.6, rnd(-0.6, 0.6)); lines.add(l); }
  lines.visible = false; horse.add(lines);
  scene.add(root);
  return { root, horse, neckG, tail, legs, j, lines };
}

function reset(world, st) {
  world.horses.forEach((h) => h.root.parent.remove(h.root));
  world.horses = STORIES.map((_, i) => makeHorse(world.gate.parent, i));
  world.gate.position.y = 0; world.gate.visible = true; world.doors.forEach((d) => (d.rotation.y = 0));
  world.dust.clear();
}

function place(world, st, dt) {
  const t = st.t, running = st.phase !== "count";
  if (running) { const k = Math.min(1, t * 4); world.doors.forEach((d) => (d.rotation.y = -k * 1.9)); }
  if (st.phase === "race" && t > 3) world.gate.position.y = -Math.min(5, (t - 3) * 2);
  world.gate.visible = world.gate.position.y > -4.9;
  const p = V();
  world.horses.forEach((h, i) => {
    const d = dOf(st.p[i]);
    at(d, rOf(i), p);
    const slowAge = t - st.slow[i], fastAge = t - st.fast[i];
    const stumble = slowAge >= 0 && slowAge < 1 ? Math.sin(Math.PI * slowAge) : 0;
    const whip = running && fastAge >= 0 && fastAge < 1.3;
    const done = st.phase === "after" && st.p[i] > 1.0;
    const gait = running ? (done ? Math.max(0.3, 1 - st.after * 0.3) : 1) : 0;
    const ph = d * 0.55;
    const bob = Math.abs(Math.sin(ph)) * 0.28 * gait;
    h.root.position.set(p.x, bob, p.z);
    h.root.rotation.y = p.heading;
    h.horse.rotation.z = -stumble * 0.3 + Math.sin(ph) * 0.05 * gait;
    h.neckG.rotation.z = -stumble * 0.6 + Math.sin(ph + 1) * 0.12 * gait;
    h.tail.rotation.x = Math.sin(t * 6 + i) * 0.3;
    h.legs.forEach((L) => {
      const s = Math.sin(ph + L.ph);
      L.up.rotation.z = gait ? s * 0.65 * gait : 0.05;
      L.low.rotation.z = gait ? (L.front ? -Math.max(0, -Math.cos(ph + L.ph)) * 1.3 : Math.max(0, Math.cos(ph + L.ph)) * 1.1) * gait : 0;
    });
    // 기수 자세: 앞으로 웅크리고 고삐, 채찍질, 들어오면 만세
    const J = h.j;
    J.body.rotation.z = done ? -0.2 : -0.75 + stumble * 0.5;
    J.body.position.y = 3.3 + bob * 0.5 + stumble * 0.7;
    J.legs.forEach((Lg) => { Lg.thigh.rotation.z = 1.2; Lg.shin.rotation.z = -1.9; Lg.thigh.rotation.x = 0; });
    if (done || (st.phase === "freeze" && st.p[i] >= 1)) cheer(J, t, i);
    else J.arms.forEach((A, k) => {
      A.up.rotation.x = 0;
      if (whip && k === 1) { A.up.rotation.z = 2.4 + Math.sin(t * 30) * 0.9; A.fore.rotation.z = 0.3; }
      else if (stumble) { A.up.rotation.z = 2 + Math.sin(t * 25 + k) * 1.0; A.fore.rotation.z = 0.5; }
      else { A.up.rotation.z = 1.25 + Math.sin(ph) * 0.15; A.fore.rotation.z = 0.9; }
    });
    h.lines.visible = whip;
    if (running && gait > 0.4 && Math.random() < 0.35) {
      const back = at(d - 2.2, rOf(i) + rnd(-0.5, 0.5));
      world.dust.spawn(back.x, 0.4, back.z, { life: 0.7, vy: 1, grow: 2.5, color: 0xd6b98a, op: stumble ? 0.8 : 0.45, size: stumble ? 1.6 : 1 });
    }
  });
  world.dust.update(dt);
  world.crowd.jump(t, st.lastLap || st.phase !== "race" ? 1 : 0.35);
  // 그림자가 선수들 근처에서 선명하도록 해가 무리를 따라감
  const c = at(st.order.slice(0, 4).reduce((a, i) => a + dOf(st.p[i]), 0) / 4, RM);
  world.sun.follow(c.x, 0, c.z);
}

// ---------------------------------------------------------------- 중계 카메라
const packD = (st) => st.order.slice(0, 4).reduce((a, i) => a + dOf(st.p[i]), 0) / 4;
const lead = (st) => dOf(st.p[st.order[0]]);
const RM = R0 + LANE * 3;
const lift = (v, y) => (v.y = y, v);
const shots = {
  gate: (w, st) => { const k = Math.max(0, st.t); return { pos: V(XF + 16 + k * 10, 4.5, -(rOf(N) + 4)), look: V(XF + k * 12, 2.2, -RM), fov: 50 }; },
  side: (w, st) => { const d = (packD(st) + lead(st)) / 2; return { pos: lift(at(d - 3, R - 20), 9), look: lift(at(d, RM), 2.5), fov: 44 }; },
  front: (w, st) => { const d = lead(st); return { pos: lift(at(d + 17, RM - 2), 4.5), look: lift(at(d - 5, RM), 2.5), fov: 46 }; },
  heli: (w, st) => { const d = packD(st); return { pos: lift(at(d - 10, R - 26), 42), look: lift(at(d + 6, RM), 0), fov: 50 }; },
  behind: (w, st) => { const d = packD(st); return { pos: lift(at(d - 19, RM), 8), look: lift(at(d + 14, RM), 2), fov: 50 }; },
  rail: (w, st) => {
    if (!st.shot.fixed) st.shot.fixed = lift(at(lead(st) + 34, R - 1.5), 1.6);
    return { pos: st.shot.fixed, look: lift(at(lead(st), RM), 2.5), fov: 48 };
  },
  finish: (w, st) => {
    const race = st.phase === "race", L0 = at(lead(st), RM);
    return { pos: V(XF + 6, 5, -(R - 12)), look: race ? V(Math.min(XF, L0.x), 2.5, -RM) : V(XF + 3, 2.5, -RM), fov: race ? 40 : 42 };
  },
};

registerRace({
  key: "horse3d", label3: "🐎 3D 경마", desc: "고화질! 한 바퀴 승부, 사진 판정까지!", hq: true, icon: "🐎", title: `${ITEM} 경마`,
  build, reset, place, shots,
  startShot: "gate", startLen: 2.4, firstShot: "side", finishShot: "finish", shotCycle: ["side", "front", "heli", "behind", "rail"],
  label: (w, st, i) => { const h = w.horses[i]; const p = h.root.position; return V(p.x, p.y + 7.4, p.z); },
  goText: "출발! 게이트 오픈!", lastText: "🔥 마지막 직선! 🔥", freezeText: "📸 사진 판정!", photoFinish: true,
  stages: [[0.25, "1코너 진입!", "#e0f2fe"], [0.6, "3코너! 승부처!", "#fde68a"]],
  slow: { text: "휘청!", color: "#f87171", sound: () => { noise(0.3, 0.3, 400); tone(300, 0.3, "triangle", 0.1, 0, 150); } },
  fast: { text: "채찍질!", color: "#38bdf8", sound: () => { noise(0.08, 0.4, 3000); noise(0.08, 0.4, 3000, 0.15); tone(500, 0.4, "sawtooth", 0.05, 0, 900); } },
  onGo: () => { noise(0.5, 0.4, 900); },
  limBase: 1.04, limStep: 0.005,
});
