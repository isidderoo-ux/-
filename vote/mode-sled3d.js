// 결과 발표 모드: 3D 눈썰매 — 고화질판 (race.html 이 불러옵니다)
//  · 눈 덮인 산꼭대기에서 꼬불꼬불 얼음 코스를 7대가 나란히 내려옵니다
//  · 커브에서는 코스가 기울어 벽을 타고, 눈사람에 "퍽!" 부딪히면 빙글, "얼음 가속!"으로 치고 나가며
//  · 실제 득표 순서대로 산 아래 결승 아치를 통과합니다
import { THREE, registerRace, canvasTex, signTex, mat, rnd, V, makeStick, cheer, makePuffs } from "./mode3d-engine.js?v=20261217rb";
import { sunDir, addSky, addSun, bumpy, makePeople, shadows } from "./mode3d-hq.js?v=20261217rb";

let LW = 2.8; // 레인 폭: 인원이 많으면 코스 안에 들어가게 build 에서 줄여요
const HALF = 13.5, WALL = 17, S0 = 0.035, S1 = 0.95, NS = 700;
const CTRL = [[-30, 132, 0], [0, 128, 0], [60, 116, 12], [120, 100, -26], [180, 84, 16], [240, 68, -22], [300, 50, 20], [360, 33, -12], [420, 18, 12], [480, 7, 0], [530, 2, 0], [580, 0, 0]];
const laneO = (i) => (i - (N - 1) / 2) * LW;
let SM = null;   // 코스 샘플: 위치, 진행 방향, 옆(기울어진), 위(기울어진)

function buildSamples() {
  const curve = new THREE.CatmullRomCurve3(CTRL.map(([x, y, z]) => V(x, y, z)), false, "centripetal");
  const P = curve.getSpacedPoints(NS - 1), T = [], S = [], U = [], SF = [], len = curve.getLength();
  const up = V(0, 1, 0);
  for (let k = 0; k < NS; k++) T.push(curve.getTangentAt(k / (NS - 1)).normalize());
  const bank = [];
  for (let k = 0; k < NS; k++) {
    const a = T[Math.max(0, k - 3)], b = T[Math.min(NS - 1, k + 3)];
    const side = V().crossVectors(T[k], up).normalize();
    const turn = V().subVectors(b, a).dot(side) / (6 * len / NS);   // + 이면 오른쪽으로 꺾임
    bank.push(-Math.max(-0.5, Math.min(0.5, turn * 30)));
  }
  for (let k = 0; k < NS; k++) {   // 기울기 부드럽게
    let s = 0, n = 0; for (let j = -8; j <= 8; j++) { const q = bank[k + j]; if (q !== undefined) { s += q; n++; } }
    const b = s / n, side = V().crossVectors(T[k], up).normalize();
    const Sb = side.clone().multiplyScalar(Math.cos(b)).addScaledVector(up, Math.sin(b));
    S.push(Sb); U.push(V().crossVectors(Sb, T[k]).normalize()); SF.push(side);
  }
  return { P, T, S, U, SF, len };
}
// 진행 위치 u(0~1), 옆으로 o, 위로 h → 월드 좌표 (+ 방향들)
function at(u, o = 0, h = 0, out = V()) {
  const f = Math.max(0, Math.min(NS - 1.001, u * (NS - 1))), k = Math.floor(f), a = f - k;
  out.lerpVectors(SM.P[k], SM.P[k + 1], a).addScaledVector(SM.S[k], o).addScaledVector(SM.U[k], h);
  out.k = k;
  return out;
}
const uOf = (p) => S0 + p * (S1 - S0);
// 기울기 없이 수평으로 옆 (카메라용)
function atFlat(u, o = 0, h = 0) {
  const f = Math.max(0, Math.min(NS - 1.001, u * (NS - 1))), k = Math.floor(f);
  return V().lerpVectors(SM.P[k], SM.P[k + 1], f - k).addScaledVector(SM.SF[k], o).add(V(0, h, 0));
}

// 지형 높이: 가장 가까운 코스 지점 기준으로 눈벽 → 비탈
function terrainY(x, z) {
  let best = 1e9, bk = 0;
  for (let k = 0; k < NS; k += 3) { const P = SM.P[k], d = (P.x - x) ** 2 + (P.z - z) ** 2; if (d < best) { best = d; bk = k; } }
  const P = SM.P[bk], d = Math.sqrt(best);
  let y = d < WALL - 1 ? P.y - 1.5 : P.y + 3.2 + Math.max(0, d - WALL) * 0.32;
  if (d >= WALL - 1 && d < WALL + 2) y = P.y + 3.2 * Math.min(1, (d - WALL + 1) / 3) - 0.5;
  y += Math.max(0, -x - 20) * 0.6 + Math.sin(x * 0.05) * Math.cos(z * 0.06) * 2 * Math.min(1, Math.max(0, d - WALL - 5) / 20);
  return y;
}

// ---------------------------------------------------------------- 눈 덮인 산
const SUN = sunDir(36, -60);   // 산 위쪽(-x)에서 비스듬히: 눈 언덕에 긴 그림자
function build(scene, camera, renderer, quality) {
  LW = Math.min(2.8, 24 / N);
  SM = buildSamples();
  addSky(scene, renderer, SUN, { at: [280, 0, 0], fog: [0xc3d3e4, 260, 1000] });
  const sun = addSun(scene, SUN, { half: [48, 36], dist: 220, far: 460, high: quality.high, hemi: [0xe0f2fe, 0x8aa0b8, 0.5], intensity: 3.6 });

  // 얼음 코스 (가운데 얼음, 양쪽 눈벽)
  const iceTex = canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = "#f8fafc"; g.fillRect(0, 0, w, h);
    const a = w * 0.1, b = w * 0.9;
    const gr = g.createLinearGradient(a, 0, b, 0); gr.addColorStop(0, "#bae6fd"); gr.addColorStop(0.5, "#e0f2fe"); gr.addColorStop(1, "#bae6fd");
    g.fillStyle = gr; g.fillRect(a, 0, b - a, h);
    for (let k = 0; k < 120; k++) { g.strokeStyle = `rgba(255,255,255,${rnd(.2, .6)})`; g.lineWidth = rnd(1, 3); const x = rnd(a, b); g.beginPath(); g.moveTo(x, rnd(0, h)); g.lineTo(x + rnd(-6, 6), rnd(0, h)); g.stroke(); }
    g.fillStyle = "rgba(37,99,235,.35)";
    for (let k = 0; k <= N; k++) { const o = (k - N / 2) * LW; g.fillRect(a + (o + HALF) / (2 * HALF) * (b - a) - 1.5, 0, 3, h); }
    g.fillStyle = "rgba(14,165,233,.5)"; g.fillRect(a - 4, 0, 8, h); g.fillRect(b - 4, 0, 8, h);
  });
  iceTex.wrapT = THREE.RepeatWrapping;
  const cols = [[-WALL - 6, -2, 0], [-WALL, 3.2, 0], [-HALF, 0, 0.1], [HALF, 0, 0.9], [WALL, 3.2, 1], [WALL + 6, -2, 1]], NC = cols.length;
  const pos = [], uv = [], idx = [];
  let dist = 0;
  for (let k = 0; k < NS; k++) {
    if (k) dist += SM.P[k].distanceTo(SM.P[k - 1]);
    cols.forEach(([o, h, u]) => { const v = V().copy(SM.P[k]).addScaledVector(SM.S[k], o).addScaledVector(SM.U[k], h); pos.push(v.x, v.y, v.z); uv.push(u, dist / 24); });
    if (k) for (let c = 0; c < NC - 1; c++) { const a = (k - 1) * NC + c, b = k * NC + c; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); tg.setIndex(idx); tg.computeVertexNormals();
  const ice = new THREE.Mesh(tg, new THREE.MeshPhysicalMaterial({ map: iceTex, normalMap: bumpy(256, 3000, 0.35, 1.2, 1.5, [6, 40]), normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide }));
  ice.receiveShadow = true; scene.add(ice);

  // 눈 지형
  const gx = 150, gz = 90, X0 = -120, X1 = 680, Z0 = -230, Z1 = 230;
  const geo = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, gx, gz); geo.rotateX(-Math.PI / 2);
  const pa = geo.attributes.position, colors = [];
  for (let k = 0; k < pa.count; k++) {
    const x = pa.getX(k) + (X0 + X1) / 2, z = pa.getZ(k);
    const y = terrainY(x, z); pa.setXYZ(k, x, y, z);
    const s = 0.93 + Math.random() * 0.07; colors.push(s, s, Math.min(1, s + 0.05));
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3)); geo.computeVertexNormals();
  // 눈: 반짝이는 결정 + 바람 자국 요철
  const snowN = bumpy(256, 7000, 0.6, 1.6, 2.4, [90, 50]);
  const snowGround = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: snowN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.82 }));
  snowGround.receiveShadow = true; scene.add(snowGround);

  // 소나무
  const trees = [];
  for (let k = 0; k < 320; k++) {
    const u = Math.random(), side = Math.random() < 0.5 ? -1 : 1, o = side * rnd(WALL + 12, 110);
    const p = at(u, 0, 0); const x = p.x + SM.S[p.k].x * o + rnd(-6, 6), z = p.z + SM.S[p.k].z * o + rnd(-6, 6);
    trees.push([x, terrainY(x, z), z, rnd(0.8, 1.6)]);
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.45, 2, 8), mat(0x4a2c17, 0.9), trees.length);
  const pine = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 7.5, 12), mat(0x1d3b24, 0.85), trees.length);
  const cap = new THREE.InstancedMesh(new THREE.ConeGeometry(1.5, 2.6, 12), mat(0xf8fafc, 0.7), trees.length);
  trunk.castShadow = pine.castShadow = cap.castShadow = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = V(), sv = V();
  trees.forEach(([x, y, z, s], k) => {
    m4.compose(v.set(x, y + 1 * s, z), q, sv.set(s, s, s)); trunk.setMatrixAt(k, m4);
    m4.compose(v.set(x, y + 5 * s, z), q, sv.set(s, s, s)); pine.setMatrixAt(k, m4);
    m4.compose(v.set(x, y + 8.2 * s, z), q, sv.set(s, s, s)); cap.setMatrixAt(k, m4);
  });
  scene.add(trunk, pine, cap);

  // 기문 깃발
  for (let k = 0; k < 22; k++) {
    const u = 0.06 + k * 0.04, side = k % 2 ? 1 : -1;
    const p = at(u, side * (WALL - 0.5), 3.2);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3, 8), mat(0xf8fafc, 0.3)); pole.position.set(p.x, p.y + 1.5, p.z); pole.castShadow = true; scene.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1), new THREE.MeshStandardMaterial({ color: k % 4 < 2 ? 0xdc2626 : 0x2563eb, roughness: 0.7, side: THREE.DoubleSide }));
    flag.castShadow = true;
    flag.position.set(p.x, p.y + 2.5, p.z); flag.lookAt(at(u, 0, 3.2)); flag.rotateY(Math.PI / 2); flag.translateX(-0.7); scene.add(flag);
  }
  // 출발·결승 아치
  const arch = (u, text, color) => {
    const g = new THREE.Group(), pm = mat(0xffffff, 0.4);
    for (const s of [-1, 1]) { const p = at(u, s * (WALL - 0.3), 3.2); const c = new THREE.Mesh(new THREE.BoxGeometry(1, 11, 1), pm); c.position.set(p.x, p.y + 5.5, p.z); c.castShadow = true; g.add(c); }
    const c = at(u, 0, 12.5);
    const face = new THREE.MeshBasicMaterial({ map: signTex(text, { w: 1024, h: 120, size: 90, bg: color }), toneMapped: false }), dk = mat(0x111827);
    const ban = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.2, 2 * WALL), [face, face, dk, dk, dk, dk]);
    ban.position.copy(c);
    // 넓은 면(x)이 진행 방향을 보도록
    const T = SM.T[c.k]; ban.rotation.set(0, Math.atan2(-T.z, T.x), 0);
    ban.castShadow = true; g.add(ban); scene.add(g); return g;
  };
  arch(S0 + 0.006, "🛷 START", "#1d4ed8");
  arch(S1, "🏁 FINISH 🏁", "#b91c1c");
  // 결승선 체커
  {
    const n = 16, g = new THREE.Group();
    for (let k = 0; k < n; k++) for (let r = 0; r < 2; r++) {
      const p = at(S1 + (r - 0.5) * 0.0016, -HALF + (k + 0.5) * (2 * HALF / n), 0.06);
      const sq = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2 * HALF / n), new THREE.MeshStandardMaterial({ color: (k + r) % 2 ? 0x111827 : 0xf8fafc, roughness: 0.5, side: THREE.DoubleSide }));
      sq.receiveShadow = true; sq.position.copy(p); sq.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(SM.T[p.k], SM.S[p.k], SM.U[p.k].clone().negate())); g.add(sq);
    }
    scene.add(g);
  }
  // 결승 근처 관중과 오두막
  const seats = [];
  for (let k = 0; k < 220; k++) { const u = rnd(S1 - 0.09, S1 + 0.02), s = Math.random() < 0.5 ? -1 : 1, p = at(u, s * rnd(WALL + 1.5, WALL + 7)); seats.push([p.x, terrainY(p.x, p.z) - 0.4, p.z]); }
  const crowd = makePeople(scene, seats, { fill: 1, scale: 1.25 });
  for (const [u, o] of [[0.985, 32], [0.99, -36], [0.02, -30]]) {
    const p = at(u, o); const y = terrainY(p.x, p.z);
    const hut = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 7), new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvasTex(128, 128, (g) => { g.fillStyle = "#7c3f16"; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 128; y += 16) { g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, y, 128, 2); } }) }));
    hut.position.set(p.x, y + 2.5, p.z); hut.castShadow = hut.receiveShadow = true; scene.add(hut);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(7, 4, 4), mat(0xf8fafc, 0.8)); roof.rotation.y = Math.PI / 4; roof.position.set(p.x, y + 7, p.z); roof.castShadow = true; scene.add(roof);
  }
  // 내리는 눈
  const flakes = new Float32Array(2400 * 3);
  for (let k = 0; k < flakes.length; k += 3) { flakes[k] = rnd(-60, 60); flakes[k + 1] = rnd(-30, 40); flakes[k + 2] = rnd(-60, 60); }
  const fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.BufferAttribute(flakes, 3));
  const snow = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
  scene.add(snow);

  return { scene, crowd, snow, puffs: makePuffs(scene, 260), sleds: [], snowmen: [], sun };
}

// ---------------------------------------------------------------- 썰매 + 졸라맨
function makeSled(scene, i) {
  const color = new THREE.Color(STORIES[i].color);
  const root = new THREE.Group(), sled = new THREE.Group(); root.add(sled);
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 }), steel = mat(0xcbd5e1, 0.2, 1.0);
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 1.2), paint); board.position.y = 0.45; sled.add(board);
  const curl = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 1.2), paint); curl.position.set(1.5, 0.7, 0); curl.rotation.z = 0.85; sled.add(curl);
  for (const s of [-1, 1]) {
    const run = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.08, 0.1), steel); run.position.set(0.1, 0.1, s * 0.5); sled.add(run);
    for (const x of [-0.8, 0.8]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.08), steel); st.position.set(x, 0.27, s * 0.5); sled.add(st); }
  }
  shadows(sled, true, false);
  const r = makeStick(i, { head: 2.7, hq: true });
  r.body.position.set(-0.55, 0.6, 0); sled.add(r.body);
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.18, 0.12), mat(0xfde047, 0.8)); scarf.castShadow = true; scarf.position.set(-0.6, 1.4, 0); r.body.add(scarf);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.9, 10), mat(color, 0.7)); hat.position.set(0, 1.5 + 2.7 + 0.1, 0); hat.visible = false; r.body.add(hat);
  scene.add(root);
  return { root, sled, r, scarf };
}
function makeSnowman(scene) {
  const g = new THREE.Group(), w = mat(0xffffff, 0.9), black = mat(0x111827);
  [[1.1, 1.0], [0.8, 2.6], [0.55, 3.75]].forEach(([r, y]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), w); b.position.y = y; g.add(b); });
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.6, 8), mat(0xf97316)); nose.rotation.z = -Math.PI / 2; nose.position.set(-0.75, 3.75, 0); g.add(nose);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), black); e.position.set(-0.48, 3.95, s * 0.2); g.add(e); }
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.7, 12), black); hat.position.y = 4.5; g.add(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.08, 12), black); brim.position.y = 4.18; g.add(brim);
  shadows(g, true, false); scene.add(g); return g;
}

function reset(world, st) {
  world.sleds.forEach((s) => world.scene.remove(s.root));
  world.snowmen.forEach((s) => world.scene.remove(s.g));
  world.sleds = STORIES.map((_, i) => makeSled(world.scene, i));
  world.snowmen = st.events.filter((e) => e.type === "slow").map((e) => {
    const g = makeSnowman(world.scene), u = uOf(progress(st.plan, e.i, e.u)) + 2.6 / SM.len;
    const p = at(u, laneO(e.i), 0); g.position.copy(p); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(SM.T[p.k], SM.U[p.k], SM.S[p.k]));
    return { g, e, hit: false };
  });
  world.puffs.clear();
}

const basis = new THREE.Matrix4(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), yAxis = V(0, 1, 0);
function place(world, st, dt) {
  const t = st.t, moving = st.phase !== "count";
  world.sleds.forEach((s, i) => {
    const u = uOf(st.p[i]), o = laneO(i);
    const p = at(u, o, 0), k = p.k;
    const slowAge = t - st.slow[i], fastAge = t - st.fast[i];
    const spin = slowAge >= 0 && slowAge < 0.9 ? slowAge / 0.9 : 0;
    const fast = moving && fastAge >= 0 && fastAge < 1.3;
    const done = st.phase !== "race" && st.phase !== "count" && st.p[i] > 1.0;
    s.root.position.copy(p);
    basis.makeBasis(SM.T[k], SM.U[k], SM.S[k]); qa.setFromRotationMatrix(basis);
    s.root.quaternion.copy(qa);
    s.sled.rotation.set(0, spin ? -spin * Math.PI * 2 : Math.sin(t * 2 + i) * 0.06 * (moving ? 1 : 0), Math.sin(spin * Math.PI) * 0.3);
    s.sled.position.y = Math.sin(spin * Math.PI) * 0.6;
    const R = s.r, B = R.body;
    B.rotation.z = fast ? 0.85 : 0.12;
    R.legs.forEach((L, j) => { L.thigh.rotation.z = 1.45; L.shin.rotation.z = -0.15; L.thigh.rotation.x = j ? 0.1 : -0.1; });
    if (done || spin || fast) cheer(R, t, i);
    else R.arms.forEach((A, j) => { A.up.rotation.z = 1.15 + Math.sin(t * 3 + j) * 0.08; A.up.rotation.x = j ? 0.3 : -0.3; A.fore.rotation.z = 0.5; });
    if (spin) R.arms.forEach((A, j) => { A.up.rotation.z = 2 + Math.sin(t * 25 + j * 2) * 1.0; });
    s.scarf.rotation.y = Math.sin(t * 15 + i) * 0.3;
    // 눈가루
    if (moving && !done && Math.random() < 0.7) {
      const b = at(u - 1.6 / SM.len, o + rnd(-0.6, 0.6), 0.2);
      world.puffs.spawn(b.x, b.y, b.z, { life: 0.6, vy: 1.2, grow: 2, color: fast ? 0xbae6fd : 0xffffff, op: 0.7, size: fast ? 1.1 : 0.8 });
    }
    if (fast && Math.random() < 0.6) { const b = at(u - 2.5 / SM.len, o + rnd(-1, 1), rnd(0.3, 1.5)); world.puffs.spawn(b.x, b.y, b.z, { life: 0.4, grow: 0.2, color: 0x7dd3fc, op: 1, size: 0.35 }); }
  });
  world.snowmen.forEach((sm) => {
    if (!sm.hit && sm.e.done) {
      sm.hit = true; sm.g.visible = false;
      for (let k = 0; k < 26; k++) world.puffs.spawn(sm.g.position.x + rnd(-1, 1), sm.g.position.y + rnd(0.5, 4), sm.g.position.z + rnd(-1, 1), { life: 1.0, vx: rnd(-5, 5), vy: rnd(2, 8), vz: rnd(-5, 5), gravity: 12, grow: 1.5, op: 0.95, size: 0.9 });
    }
    if (!sm.e.done) { sm.g.visible = true; sm.hit = false; }
  });
  world.puffs.update(dt);
  // 내리는 눈은 카메라를 따라다님
  const a = world.snow.geometry.attributes.position, arr = a.array;
  for (let k = 0; k < arr.length; k += 3) { arr[k + 1] -= dt * 4; arr[k] += Math.sin(t + k) * dt * 0.5; if (arr[k + 1] < -30) arr[k + 1] += 70; }
  a.needsUpdate = true;
  world.crowd.jump(t, st.lastLap || st.phase !== "race" ? 1 : 0.3);
  // 그림자가 선수들 근처에서 선명하도록 해가 무리를 따라감
  const c = at(uPack(st), 0, 0); world.sun.follow(c.x, c.y, c.z);
}

// ---------------------------------------------------------------- 중계 카메라
const uPack = (st) => uOf(st.order.slice(0, 4).reduce((a, i) => a + st.p[i], 0) / 4);
const uLead = (st) => uOf(st.p[st.order[0]]);
const shots = {
  start: (w, st) => { const k = Math.max(0, st.t); return { pos: at(S0 - 0.02 + k * 0.004, 0, 8), look: at(S0 + 0.02 + k * 0.006, 0, 1), fov: 55 }; },
  chase: (w, st) => ({ pos: at(uPack(st) - 0.032, 0, 8), look: at(uPack(st) + 0.012, 0, 1.5), fov: 52 }),
  front: (w, st) => ({ pos: at(uLead(st) + 0.032, 3, 4.5), look: at(uLead(st), 0, 1.6), fov: 48 }),
  heli: (w, st) => { const u = uPack(st); return { pos: atFlat(u, -34, 55), look: at(u + 0.012, 0, 0), fov: 50 }; },
  side: (w, st) => {
    if (!st.shot.fixed) { const u = uLead(st) + 0.05; st.shot.fixed = atFlat(u, (Math.random() < 0.5 ? -1 : 1) * 10, 12); }
    return { pos: st.shot.fixed, look: at(uLead(st), 0, 1.5), fov: 48 };
  },
  finish: (w, st) => ({ pos: atFlat(S1 + 0.025, 20, 9), look: st.phase === "race" ? at(Math.min(S1, (uLead(st) + S1) / 2), 0, 1.5) : at(S1 + 0.012, 0, 1.5), fov: 46 }),
};

registerRace({
  key: "sled3d", label3: "🛷 3D 눈썰매", desc: "고화질! 눈 덮인 산을 쌩쌩 내려와요", hq: true, icon: "🛷", title: `${ITEM} 눈썰매`,
  build, reset, place, shots,
  startShot: "start", startLen: 2.0, firstShot: "chase", finishShot: "finish", shotCycle: ["chase", "front", "heli", "side"],
  label: (w, st, i) => { return at(uOf(st.p[i]), laneO(i), 6.3); },
  goText: "출발! 쌩~", lastText: "🔥 결승 아치가 보인다! 🔥",
  stages: [[0.45, "❄️ 급커브 구간!", "#e0f2fe"]],
  slow: { text: "퍽! 눈사람", color: "#f87171", sound: () => { noise(0.35, 0.45, 500); tone(350, 0.35, "triangle", 0.1, 0, 120); } },
  fast: { text: "얼음 가속!", color: "#38bdf8", sound: () => { tone(400, 0.5, "sawtooth", 0.06, 0, 1400); noise(0.4, 0.15, 3000); } },
  afterCamera: (w, st, cam) => { w.snow.position.copy(cam.position); },
  limBase: 1.04, limStep: 0.005,
});
