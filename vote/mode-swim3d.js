// 결과 발표 모드: 3D 수영 대회 — 고화질판 (race.html 이 불러옵니다)
//  · 야외 수영장 7레인, 한 번 왕복. 출발대에서 "풍덩!" 다이빙으로 시작합니다
//  · 자유형으로 물살을 가르다 반대편 벽에서 턴, "쥐 났다!"·"돌핀킥!"으로 순위가 바뀌고
//  · 실제 득표 순서대로 출발 벽을 터치합니다
import { THREE, registerRace, signTex, numTex, mat, rnd, V, makeStick, makePuffs } from "./mode3d-engine.js?v=20261217rb";
import { sunDir, addSky, addSun, canvasTex, normalTex, bumpy, grassMaterial, makeStand, shadows } from "./mode3d-hq.js?v=20261217rb";

const PL = 60, LW = 3, DEPTH = 3, M = 3.0;   // 풀 길이·레인 폭·깊이·벽 여유
let PW = LW * 7 + 2;                         // 풀 폭: 레인 수에 맞춰 build 에서 다시 정해요
const zOf = (i) => (i - (N - 1) / 2) * LW;
// 진행률 → 엉덩이 x, 방향(+1 갈 때, -1 올 때)
function swimX(p) {
  const s = p < 0.5 ? p * 2 : Math.max(0, 2 - p * 2);
  return { x: M + s * (PL - 2 * M), dir: p < 0.5 ? 1 : -1 };
}

// ---------------------------------------------------------------- 수영장
const SUN = sunDir(46, 200);   // 관중석 반대편(-z) 카메라 뒤에서 비추도록
function build(scene, camera, renderer, quality) {
  PW = LW * N + 2;
  addSky(scene, renderer, SUN, { at: [PL / 2, 0, 0], fog: [0xaec4da, 300, 1100] });
  const sun = addSun(scene, SUN, { half: [36, 26], high: quality.high });

  // 바닥 타일 (줄눈 요철) + 일렁이는 물빛 무늬(코스틱)
  const tile = canvasTex(2048, 1024, (g, w, h) => {
    g.fillStyle = "#5fd3e8"; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) for (let y = 0; y < h; y += 16) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`; g.fillRect(x, y, 16, 16); }
    g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2;
    for (let x = 0; x < w; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = "#1e3a8a";
    for (let k = 0; k < N; k++) {
      const y = h * (1 + k * LW + LW / 2) / PW;
      g.fillRect(w * 0.06, y - 10, w * 0.88, 20);
      g.fillRect(w * 0.06 - 6, y - 40, 12, 80); g.fillRect(w * 0.94 - 6, y - 40, 12, 80);
    }
  });
  const grout = normalTex(256, (g, s) => { g.fillStyle = "#fff"; g.fillRect(0, 0, s, s); g.fillStyle = "#555"; for (let k = 0; k < s; k += 16) { g.fillRect(k, 0, 2, s); g.fillRect(0, k, s, 2); } }, 2, [PL / 4, PW / 4]);
  const caustic = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineCap = "round";
    for (let k = 0; k < 260; k++) { g.lineWidth = rnd(1.5, 4); g.beginPath(); const x = Math.random() * w, y = Math.random() * h, r = rnd(14, 34); g.arc(x, y, r, rnd(0, 6), rnd(0, 6) + rnd(0.6, 1.6)); g.stroke(); }
  }, [PL / 10, PW / 10], false);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(PL, PW), new THREE.MeshPhysicalMaterial({ map: tile, normalMap: grout, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.3, clearcoat: 0.6, emissive: 0xbfefff, emissiveIntensity: 0.35, emissiveMap: caustic }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(PL / 2, -DEPTH, 0); floor.receiveShadow = true; scene.add(floor);
  const wallMat = new THREE.MeshPhysicalMaterial({ color: 0x9fe8f5, roughness: 0.3, clearcoat: 0.6, normalMap: grout, normalScale: new THREE.Vector2(0.5, 0.5), side: THREE.DoubleSide });
  for (const [w, x, z, ry] of [[PL, PL / 2, -PW / 2, 0], [PL, PL / 2, PW / 2, 0], [PW, 0, 0, Math.PI / 2], [PW, PL, 0, Math.PI / 2]]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, DEPTH), wallMat); wall.position.set(x, -DEPTH / 2, z); wall.rotation.y = ry; wall.receiveShadow = true; scene.add(wall);
  }
  // 물: 하늘이 비치는 투명한 수면 + 흐르는 물결(노멀맵)
  const waves = normalTex(512, (g, s) => {
    g.fillStyle = "#808080"; g.fillRect(0, 0, s, s);
    for (let k = 0; k < 900; k++) { const v = Math.random() * 255 | 0, x = Math.random() * s, y = Math.random() * s, r = rnd(6, 26); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${v},${v},${v},.35)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  }, 4, [6, 2.5]);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(PL, PW), new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, normalMap: waves, normalScale: new THREE.Vector2(0.6, 0.6), transparent: true, opacity: 0.55, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5, depthWrite: false, side: THREE.DoubleSide }));
  water.rotation.x = -Math.PI / 2; water.position.set(PL / 2, 0, 0); water.renderOrder = 2; scene.add(water);
  // 데크: 미끄럼 방지 석재 타일
  const deckMap = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#e7e2d8"; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 20000; k++) { g.fillStyle = Math.random() < .5 ? `rgba(120,110,95,${Math.random() * 0.18})` : `rgba(255,255,255,${Math.random() * 0.2})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = "rgba(90,85,75,.45)"; for (let k = 0; k <= 4; k++) { g.fillRect(k * w / 4 - 1, 0, 3, h); g.fillRect(0, k * h / 4 - 1, w, 3); }
  }, [1, 1]);
  const deckN = bumpy(256, 6000, 0.6, 1.2, 2.5, [1, 1]);
  for (const [w, d, x, z] of [[PL + 40, 14, PL / 2, -PW / 2 - 7], [PL + 40, 14, PL / 2, PW / 2 + 7], [20, PW, -10, 0], [20, PW, PL + 10, 0]]) {
    const m = new THREE.MeshStandardMaterial({ map: deckMap.clone(), normalMap: deckN.clone(), roughness: 0.85 });
    m.map.repeat.set(w / 6, d / 6); m.normalMap.repeat.set(w / 6, d / 6); m.map.needsUpdate = m.normalMap.needsUpdate = true;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.8, d), m); deck.position.set(x, 0, z); deck.receiveShadow = true; scene.add(deck);
  }
  // 풀 가장자리 (둥근 코핑)
  const coping = mat(0xf8fafc, 0.5);
  for (const [w, x, z, ry] of [[PL + 0.6, PL / 2, -PW / 2, 0], [PL + 0.6, PL / 2, PW / 2, 0], [PW, 0, 0, Math.PI / 2], [PW, PL, 0, Math.PI / 2]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, w, 12), coping); c.rotation.set(0, ry, Math.PI / 2); c.position.set(x, 0.4, z); c.receiveShadow = true; scene.add(c);
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), grassMaterial([110, 110])); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.5; ground.receiveShadow = true; scene.add(ground);

  // 레인 로프 (벽 근처 빨강, 가운데 파랑·흰색)
  const floats = [], step = 0.55;
  for (let k = 0; k <= N; k++) for (let x = 0.3; x < PL; x += step) floats.push([x, k * LW - PW / 2 + 1, x < 5 || x > PL - 5 ? 0 : Math.floor(x / step) % 2 ? 1 : 2]);
  const fl = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 1 }), floats.length);
  const fc = [new THREE.Color("#ef4444"), new THREE.Color("#2563eb"), new THREE.Color("#ffffff")], m4 = new THREE.Matrix4();
  floats.forEach(([x, z, c], k) => { m4.makeScale(1.4, 1, 1); m4.setPosition(x, 0.05, z); fl.setMatrixAt(k, m4); fl.setColorAt(k, fc[c]); });
  fl.castShadow = true; scene.add(fl);
  // 배영 깃발 줄
  for (const x of [5, PL - 5]) {
    for (const s of [-1, 1]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3, 8), mat(0xe5e7eb, 0.3, 0.8)); pole.position.set(x, 1.5, s * (PW / 2 + 0.5)); pole.castShadow = true; scene.add(pole); }
    const flags = new THREE.InstancedMesh(new THREE.ConeGeometry(0.3, 0.7, 3), mat(0xffffff, 0.6), 30);
    for (let k = 0; k < 30; k++) { m4.makeRotationX(Math.PI); m4.setPosition(x, 2.6, -PW / 2 + (k + 0.5) * PW / 30); flags.setMatrixAt(k, m4); flags.setColorAt(k, fc[k % 3]); }
    flags.castShadow = true; scene.add(flags);
  }
  // 출발대 (x=0 쪽)
  for (let i = 0; i < N; i++) {
    const blk = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 1.2), new THREE.MeshPhysicalMaterial({ color: 0xe5e7eb, roughness: 0.4, clearcoat: 0.5 })); blk.position.set(-0.7, 0.8, zOf(i)); blk.rotation.z = -0.15; blk.castShadow = blk.receiveShadow = true; scene.add(blk);
    const n = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: numTex(i), toneMapped: false })); n.position.set(-1.31, 0.7, zOf(i)); n.rotation.y = -Math.PI / 2; scene.add(n);
  }
  // 관중석 (+z 쪽) 과 전광판
  const stand = makeStand(PL + 20, { rows: 7 });
  stand.group.position.set(PL / 2, 0, PW / 2 + 15); scene.add(stand.group);
  const frameM = mat(0x18181b, 0.5, 0.6);
  const screen = new THREE.MeshBasicMaterial({ map: signTex(`🏊 ${ITEM} 수영 대회`, { size: 130 }), toneMapped: false });
  const board = new THREE.Mesh(new THREE.BoxGeometry(30, 7, 0.5), [frameM, frameM, frameM, frameM, screen, frameM]);
  board.position.set(PL + 24, 9, 0); board.rotation.y = -Math.PI / 2; board.castShadow = true; scene.add(board);
  for (const z of [-10, 10]) { const pl = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9, 0.6), frameM); pl.position.set(PL + 24.4, 4.5, z); pl.castShadow = true; scene.add(pl); }
  // 야자수
  const bark = mat(0x8b5a2b, 0.95), frond = new THREE.MeshStandardMaterial({ color: 0x2f7a2a, roughness: 0.7, side: THREE.DoubleSide });
  const leafGeo = new THREE.PlaneGeometry(4.4, 1.0, 6, 1); { const a = leafGeo.attributes.position; for (let k = 0; k < a.count; k++) { const x = a.getX(k) + 2.2; a.setZ(k, -0.05 * x * x); a.setY(k, a.getY(k) * (1 - x / 5.2)); } leafGeo.translate(2.2, 0, 0); leafGeo.computeVertexNormals(); }
  const palm = (x, z, s) => {
    const g = new THREE.Group();
    for (let k = 0; k < 6; k++) { const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.42, 1.6, 9), bark); seg.position.set(k * 0.18, 0.8 + k * 1.5, 0); seg.rotation.z = -0.12; g.add(seg); }
    for (let k = 0; k < 9; k++) { const leaf = new THREE.Mesh(leafGeo, frond); leaf.position.set(1.0, 9.3, 0); leaf.rotation.set(-Math.PI / 2 + 0.5, k * 0.7, 0, "YXZ"); g.add(leaf); }
    shadows(g, true, false); g.position.set(x, 0, z); g.scale.setScalar(s); scene.add(g);
  };
  for (let k = 0; k < 12; k++) palm(rnd(-30, PL + 40), (k % 2 ? 1 : -1) * rnd(PW / 2 + 32, 70), rnd(0.9, 1.3));
  [[-20, -16], [-24, 12], [PL + 18, -16], [PL + 34, 14]].forEach(([x, z]) => palm(x, z, 1.1));

  return { crowd: stand.crowd, water, waterTex: waves, caustic, splash: makePuffs(scene, 260, { toneMapped: false }), swimmers: [], sun };
}

// ---------------------------------------------------------------- 졸라맨 수영 선수
function makeSwimmer(scene, i) {
  const root = new THREE.Group();
  const s = makeStick(i, { head: 2.5, hq: true });
  root.add(s.body);
  scene.add(root);
  return { root, s };
}
function reset(world, st) {
  world.swimmers.forEach((w) => w.root.parent.remove(w.root));
  world.swimmers = STORIES.map((_, i) => makeSwimmer(world.water.parent, i));
  world.splash.clear();
}

function place(world, st, dt) {
  const t = st.t;
  world.waterTex.offset.x = t * 0.03; world.waterTex.offset.y = Math.sin(t * 0.5) * 0.03;
  world.caustic.offset.x = t * 0.015; world.caustic.offset.y = Math.sin(t * 0.7) * 0.02;
  world.swimmers.forEach((w, i) => {
    const B = w.s.body, z = zOf(i);
    const { x, dir } = swimX(st.p[i]);
    const slowAge = t - st.slow[i], fastAge = t - st.fast[i];
    const cramp = slowAge >= 0 && slowAge < 1.2 ? Math.sin(Math.PI * slowAge / 1.2) : 0;
    const kick = st.phase === "race" && fastAge >= 0 && fastAge < 1.0 ? Math.sin(Math.PI * fastAge) : 0;
    const touched = st.phase !== "race" && st.phase !== "count" && st.p[i] >= 0.999;
    if (st.phase === "count") {
      // 출발대 위에서 웅크리기
      w.root.position.set(-0.7, 1.2, z); w.root.rotation.set(0, 0, 0);
      B.rotation.z = -0.9; B.position.set(0, 1.5, 0);
      w.s.legs.forEach((L) => { L.thigh.rotation.z = 1.0; L.shin.rotation.z = -1.4; });
      w.s.arms.forEach((A) => { A.up.rotation.z = 0.4; A.up.rotation.x = 0; A.fore.rotation.z = 0; });
      return;
    }
    if (touched) {
      // 벽 터치 후 물 위로 상체 들고 만세
      w.root.position.set(1.6, -0.9, z); w.root.rotation.set(0, Math.PI, 0);
      B.rotation.z = -0.15; B.position.set(0, 0, 0);
      const rk = st.final.indexOf(i);
      w.s.arms.forEach((A, k) => { A.up.rotation.z = k === 1 || rk === 0 ? Math.PI - 0.4 + Math.sin(t * 10 + k) * 0.3 : 0.6; A.up.rotation.x = k ? 0.4 : -0.4; A.fore.rotation.z = 0.1; });
      w.s.legs.forEach((L, k) => { L.thigh.rotation.z = Math.sin(t * 5 + k) * 0.4; L.shin.rotation.z = -0.3; });
      if (Math.random() < 0.15) world.splash.spawn(1.6 + rnd(-1, 1), 0.1, z + rnd(-1, 1), { life: 0.6, vy: 2, gravity: 6, grow: 1.5, op: 0.7, size: 0.6 });
      return;
    }
    // 다이빙 (출발 후 0.7초)
    const dive = Math.min(1, t / 0.7);
    const ph = st.p[i] * 260 + i;
    let y = -0.35 - kick * 1.1;
    let yaw = dir > 0 ? 0 : Math.PI, hx = x;
    // 턴: 반환점 근처에서 몸을 돌림
    const pTurn = Math.abs(st.p[i] - 0.5);
    if (pTurn < 0.012) { yaw = Math.PI * smoothT((st.p[i] - 0.488) / 0.024); y -= 0.6 * (1 - pTurn / 0.012); }
    if (dive < 1) {
      const k = dive;
      hx = -0.7 + (x + 0.7) * k; y = 1.2 * (1 - k) + 1.6 * Math.sin(Math.PI * k) * (1 - k) + y * k;
    }
    w.root.position.set(hx, y, z);
    w.root.rotation.set(0, yaw, 0);
    B.position.set(0, 0, 0);
    const lie = dive < 1 ? -0.9 - dive * 0.7 : -Math.PI / 2;
    B.rotation.z = lie + cramp * 1.0 + Math.sin(ph * 0.5) * 0.05;
    B.rotation.x = Math.sin(ph * 0.5) * 0.25 * (1 - cramp);
    if (dive < 1) {
      w.s.arms.forEach((A) => { A.up.rotation.z = Math.PI; A.up.rotation.x = 0; A.fore.rotation.z = 0; });
      w.s.legs.forEach((L) => { L.thigh.rotation.z = 0; L.shin.rotation.z = 0; });
    } else if (cramp) {
      w.s.arms.forEach((A, k) => { A.up.rotation.z = 2.2 + Math.sin(t * 22 + k * 2) * 1.0; A.up.rotation.x = k ? 0.5 : -0.5; A.fore.rotation.z = Math.sin(t * 18) * 0.8; });
      w.s.legs.forEach((L, k) => { L.thigh.rotation.z = Math.sin(t * 15 + k) * 0.6; L.shin.rotation.z = -0.8; });
    } else if (kick) {
      w.s.arms.forEach((A) => { A.up.rotation.z = Math.PI; A.up.rotation.x = 0; A.fore.rotation.z = 0; });
      w.s.legs.forEach((L) => { L.thigh.rotation.z = Math.sin(t * 16) * 0.5; L.shin.rotation.z = -0.2; });
    } else {
      // 자유형: 팔은 풍차, 발은 물장구
      w.s.arms.forEach((A, k) => { A.up.rotation.z = Math.PI + ph * 0.5 + k * Math.PI; A.up.rotation.x = k ? 0.25 : -0.25; A.fore.rotation.z = 0.2; });
      w.s.legs.forEach((L, k) => { L.thigh.rotation.z = Math.sin(ph * 2.2 + k * Math.PI) * 0.35; L.shin.rotation.z = -0.25; });
    }
    // 물보라
    if (dive >= 1 && Math.random() < (cramp ? 1 : 0.7)) {
      const back = -dir * rnd(1.5, 3.2);
      world.splash.spawn(x + back, 0.15, z + rnd(-0.6, 0.6), { life: 0.6, vx: rnd(-1, 1), vy: rnd(2, 4), vz: rnd(-1, 1), gravity: 9, grow: 1.6, op: cramp ? 0.9 : 0.75, size: cramp ? 0.9 : 0.6 });
    }
    if (kick && Math.random() < 0.6) world.splash.spawn(x + rnd(-2, 2), -0.8, z + rnd(-0.4, 0.4), { life: 0.8, vy: 1.6, grow: 0.3, color: 0xe0f2fe, op: 0.9, size: 0.35 });
    if (st.phase === "race" && dive >= 0.95 && t < 1.0) for (let k = 0; k < 4; k++) world.splash.spawn(x + rnd(-1.5, 1.5), 0.2, z + rnd(-0.8, 0.8), { life: 0.9, vx: rnd(-2, 2), vy: rnd(4, 7), vz: rnd(-2, 2), gravity: 12, grow: 1.5, op: 0.9, size: 0.8 });
  });
  world.splash.update(dt);
  world.crowd.jump(t, st.lastLap || st.phase !== "race" ? 1 : 0.35);
  // 그림자가 선수들 근처에서 선명하도록 해가 무리를 따라감
  world.sun.follow(packX(st), 0, 0);
}
function smoothT(x) { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); }

// ---------------------------------------------------------------- 중계 카메라
const packX = (st) => st.order.slice(0, 4).reduce((a, i) => a + swimX(st.p[i]).x, 0) / 4;
const leadX = (st) => swimX(st.p[st.order[0]]);
const shots = {
  blocks: (w, st) => { const k = Math.max(0, st.t); return { pos: V(-9 + k * 4, 4.5, -19), look: V(3 + k * 6, 0.6, 0), fov: 50 }; },
  side: (w, st) => { const x = (packX(st) + leadX(st).x) / 2; return { pos: V(x, 11, -30), look: V(x, -0.5, 0), fov: 45 }; },
  over: (w, st) => { const L = leadX(st); return { pos: V(packX(st) - L.dir * 8, 24, -7), look: V(packX(st) + L.dir * 6, -0.5, 0), fov: 50 }; },
  under: (w, st) => { const L = leadX(st); return { pos: V(L.x + L.dir * 9, -1.8, -9.8), look: V(L.x - L.dir * 2, -0.8, 0), fov: 55 }; },
  front: (w, st) => { const L = leadX(st); return { pos: V(L.x + L.dir * 14, 3.2, -5), look: V(L.x, 0, 0), fov: 48 }; },
  finish: (w, st) => ({ pos: V(-7, 6, -15), look: V(st.phase === "race" ? Math.max(6, Math.min(20, leadX(st).x)) : 3, -0.3, 0), fov: 46 }),
};
const fogAir = new THREE.Color(0xaec4da), fogWater = new THREE.Color(0x0e7490);

registerRace({
  key: "swim3d", label3: "🏊 3D 수영 대회", desc: "고화질! 풍덩! 왕복 자유형 승부", hq: true, icon: "🏊", title: `${ITEM} 수영 대회`,
  build, reset, place, shots,
  startShot: "blocks", startLen: 1.8, firstShot: "side", finishShot: "finish", shotCycle: ["side", "over", "under", "front"],
  label: (w, st, i) => { const p = w.swimmers[i].root.position; return V(p.x, Math.max(0, p.y) + 3.6, p.z); },
  goText: "삐익! 출발!", lastText: "🔥 마지막 스퍼트! 🔥", freezeText: "📸 터치!",
  stages: [[0.5, "🔄 턴!", "#e0f2fe"]],
  slow: { text: "쥐 났다!", color: "#f87171", sound: () => { noise(0.4, 0.3, 1500); tone(700, 0.35, "triangle", 0.1, 0, 300); } },
  fast: { text: "돌핀킥!", color: "#38bdf8", sound: () => { noise(0.3, 0.3, 800); tone(250, 0.5, "sine", 0.1, 0, 900); } },
  onGo: () => { tone(1400, 0.5, "square", 0.12); noise(0.8, 0.4, 1200, 0.5); },
  afterCamera: (w, st, cam) => {
    const under = cam.position.y < 0;
    const sc = w.water.parent;
    sc.fog.color.copy(under ? fogWater : fogAir); sc.fog.near = under ? 2 : 300; sc.fog.far = under ? 45 : 1100;
  },
  limBase: 1.0, limStep: 0,
});
