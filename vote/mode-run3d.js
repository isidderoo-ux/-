// 결과 발표 모드: 3D 장애물 달리기 — 고화질판 (race.html 이 불러옵니다)
//  · 경기장 직선 7레인, 허들 5줄. 졸라맨들이 허들을 넘으며 달립니다
//  · 허들에 걸려 넘어지는 "꽈당!", 치고 나가는 "전력질주!"로 순위가 바뀌고
//  · 실제 득표 순서대로 결승 테이프를 끊습니다
//  · 화질: 실제 대기 하늘(Sky)·환경 반사·부드러운 그림자·질감·색 보정
//    "보통" 화질이거나 컴퓨터가 느리면 후처리 없이 가볍게 그립니다
import * as THREE from "./lib/three.min.js";
import { EffectComposer, RenderPass, OutputPass, SMAAPass, ShaderPass, Sky } from "./lib/three-addons.min.js";

const LEN = 150, LANE = 2.6;                       // 트랙 길이, 레인 폭
const HURDLES = [0.17, 0.34, 0.51, 0.68, 0.84];     // 허들 위치 (진행률)
const laneZ = (i) => (i - (N - 1) / 2) * LANE;
const xOf = (p) => p * LEN;
const SUN_DIR = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 40), THREE.MathUtils.degToRad(135));

let renderer = null, scene, camera, glCanvas, world = null, st = null, fx = null, high = true;

// ---------------------------------------------------------------- 도우미
function canvasTex(w, h, draw, repeat, srgb = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
// 높이(밝기) 무늬 → 노멀맵
function normalTex(size, drawHeight, strength, repeat) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"); drawHeight(g, size);
  const src = g.getImageData(0, 0, size, size).data, out = g.createImageData(size, size), d = out.data;
  const h = (x, y) => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (h(x - 1, y) - h(x + 1, y)) * strength, dy = (h(x, y - 1) - h(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1), k = (y * size + x) * 4;
    d[k] = (dx / l * 0.5 + 0.5) * 255; d[k + 1] = (dy / l * 0.5 + 0.5) * 255; d[k + 2] = (1 / l * 0.5 + 0.5) * 255; d[k + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); t.anisotropy = 8;
  return t;
}
const speckle = (g, s, n, a, r = 1.6) => { for (let k = 0; k < n; k++) { const v = Math.random() * 255 | 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; g.beginPath(); g.arc(Math.random() * s, Math.random() * s, Math.random() * r + 0.4, 0, 7); g.fill(); } };
function faceTexture(i) {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = STORIES[i].color; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(128, 128, 106, 0, 7); g.clip(); g.drawImage(faces[i], 22, 22, 212, 212);
    // 살짝 입체감 (위는 밝게, 아래는 그늘)
    const sh = g.createLinearGradient(0, 22, 0, 234); sh.addColorStop(0, "rgba(255,255,255,.10)"); sh.addColorStop(0.55, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,.18)");
    g.fillStyle = sh; g.fillRect(0, 0, 256, 256); g.restore();
  });
}
const mat = (c, r = 0.6, m = 0, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...extra });
const rnd = (a, b) => a + Math.random() * (b - a);
function makeSky() {
  const sky = new Sky(); sky.scale.setScalar(4000);
  const u = sky.material.uniforms;
  u.turbidity.value = 5.5; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.85;
  u.sunPosition.value.copy(SUN_DIR);
  return sky;
}

// ---------------------------------------------------------------- 경기장
function buildWorld() {
  scene = new THREE.Scene();
  // 실제 대기 산란 하늘 + 그 하늘로 만든 환경 조명/반사
  const sky = makeSky(); sky.position.x = LEN / 2; scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
  envScene.add(makeSky());
  scene.environment = pmrem.fromScene(envScene, 0.02).texture; scene.environmentIntensity = 0.12;
  pmrem.dispose();
  scene.fog = new THREE.Fog(0xaec4da, 300, 1100);

  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x4d5a2a, 0.45));
  const sun = new THREE.DirectionalLight(0xfff1dc, 4.2);
  sun.castShadow = true; sun.shadow.mapSize.set(high ? 4096 : 2048, high ? 4096 : 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 30, bottom: -30, near: 10, far: 260 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  const tw = LANE * N + 3;
  // 잔디: 잎 질감 + 깎은 줄무늬 + 노멀맵
  const grassMap = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#3f6d1a"; g.fillRect(0, 0, w, h); g.fillStyle = "#4b7d20"; g.fillRect(0, 0, w / 2, h);
    for (let k = 0; k < 9000; k++) { const v = Math.random(); g.strokeStyle = `rgba(${40 + v * 60},${90 + v * 70},${20 + v * 30},.55)`; g.lineWidth = 1; const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-1.5, 1.5), y - rnd(2, 6)); g.stroke(); }
  }, [70, 45]);
  const grassN = normalTex(256, (g, s) => { g.fillStyle = "#808080"; g.fillRect(0, 0, s, s); speckle(g, s, 5000, 0.5, 1.2); }, 2.2, [280, 180]);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(900, 600), new THREE.MeshStandardMaterial({ map: grassMap, normalMap: grassN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.95 }));
  grass.rotation.x = -Math.PI / 2; grass.position.x = LEN / 2; grass.receiveShadow = true; scene.add(grass);

  // 트랙: 고무 알갱이 질감, 선명한 흰 선, 레인 번호
  const trackMap = canvasTex(4096, 1024, (g, w, h) => {
    g.fillStyle = "#a6402a"; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 60000; k++) { const v = Math.random(); g.fillStyle = v < 0.5 ? `rgba(60,15,8,${Math.random() * 0.25})` : `rgba(230,140,110,${Math.random() * 0.18})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(0,0,0,${rnd(0.02, 0.06)})`; g.fillRect(Math.random() * w, 0, rnd(80, 400), h); }   // 닳은 자국
    g.fillStyle = "#f8fafc";
    const lane = h * (LANE / tw), off = h * (1.5 / tw);
    for (let k = 0; k <= N; k++) g.fillRect(0, off + k * lane - 4, w, 8);
    const sx = w * (30 / (LEN + 60)), fx = w * ((30 + LEN) / (LEN + 60));
    g.fillRect(sx - 7, off, 14, lane * N);
    const sq = lane * N / 14;
    for (let r = 0; r < 14; r++) for (let c = 0; c < 3; c++) { g.fillStyle = (r + c) % 2 ? "#111" : "#f8fafc"; g.fillRect(fx - sq * 1.5 + c * sq, off + r * sq, sq, sq); }
    g.font = `${lane * 0.6}px Jua, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    for (let k = 0; k < N; k++) { g.save(); g.translate(sx - lane * 0.9, off + (k + 0.5) * lane); g.rotate(Math.PI / 2); g.fillStyle = "#f8fafc"; g.fillText(STORIES[k].id, 0, 0); g.restore(); }
    // 허들 자리 표시
    HURDLES.forEach((hp) => { const x = w * ((30 + hp * LEN) / (LEN + 60)); for (let k = 0; k < N; k++) { g.fillStyle = "#facc15"; g.fillRect(x - 4, off + k * lane + 6, 8, 14); g.fillRect(x - 4, off + (k + 1) * lane - 20, 8, 14); } });
  });
  const trackN = normalTex(256, (g, s) => { g.fillStyle = "#808080"; g.fillRect(0, 0, s, s); speckle(g, s, 9000, 0.7, 1.0); }, 3.0, [70, 7]);
  const track = new THREE.Mesh(new THREE.PlaneGeometry(LEN + 60, tw), new THREE.MeshStandardMaterial({ map: trackMap, normalMap: trackN, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.88 }));
  track.rotation.x = -Math.PI / 2; track.position.set(LEN / 2, 0.04, 0); track.receiveShadow = true; scene.add(track);
  for (const s of [-1, 1]) { const curb = new THREE.Mesh(new THREE.BoxGeometry(LEN + 60, 0.12, 0.25), mat(0xe5e7eb, 0.6)); curb.position.set(LEN / 2, 0.06, s * (tw / 2 + 0.12)); curb.receiveShadow = true; scene.add(curb); }

  // 허들 (레인마다 따로 — 걸려서 넘어질 수 있게)
  const hurdles = [];
  const barTex = canvasTex(256, 32, (g, w, h) => { for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? "#f8fafc" : "#dc2626"; g.fillRect(k * 32, 0, 32, h); } });
  const barMat = new THREE.MeshPhysicalMaterial({ map: barTex, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15 });
  const legMat = mat(0xd4d4d8, 0.25, 1.0), footMat = mat(0x27272a, 0.5, 0.6);
  const legGeo = new THREE.CylinderGeometry(0.045, 0.045, 1.15, 10), footGeo = new THREE.BoxGeometry(0.9, 0.06, 0.1), barGeo = new THREE.BoxGeometry(0.06, 0.3, LANE * 0.82);
  HURDLES.forEach((hp) => {
    hurdles.push(STORIES.map((_, i) => {
      const g = new THREE.Group();
      const bar = new THREE.Mesh(barGeo, barMat); bar.position.y = 1.1; bar.castShadow = true; g.add(bar);
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, legMat); leg.position.set(0, 0.58, s * LANE * 0.39); leg.castShadow = true; g.add(leg);
        const foot = new THREE.Mesh(footGeo, footMat); foot.position.set(-0.35, 0.03, s * LANE * 0.39); foot.castShadow = true; g.add(foot);
      }
      g.position.set(xOf(hp), 0.04, laneZ(i)); scene.add(g);
      return { g, fall: 0 };
    }));
  });

  // 관중석: 콘크리트 계단, 의자, 사람(몸+머리), 금속 지붕
  const stand = new THREE.Group(), concrete = mat(0x9ca3af, 0.9), seatsPos = [];
  const SW = LEN + 50;
  for (let r = 0; r < 9; r++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(SW, 1.1 + r * 1.1, 2.0), concrete);
    step.position.set(0, (1.1 + r * 1.1) / 2, r * 2.0); step.receiveShadow = true; step.castShadow = true; stand.add(step);
    for (let c = 0; c < 140; c++) seatsPos.push([-(SW - 4) / 2 + c * ((SW - 4) / 140), 1.1 + r * 1.1, r * 2.0]);
  }
  const seat = new THREE.InstancedMesh(new THREE.BoxGeometry(0.75, 0.5, 0.7), mat(0x1d4ed8, 0.45), seatsPos.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sv = new THREE.Vector3();
  seatsPos.forEach(([x, y, z], k) => { m4.makeTranslation(x, y + 0.25, z + 0.35); seat.setMatrixAt(k, m4); });
  seat.receiveShadow = true; stand.add(seat);
  const people = seatsPos.filter(() => Math.random() < 0.82);
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28, 0.55, 4, 8), mat(0xffffff, 0.8), people.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 10, 8), mat(0xffffff, 0.6), people.length);
  const shirts = ["#ef4444", "#f59e0b", "#3b82f6", "#ec4899", "#f8fafc", "#10b981", "#8b5cf6", "#f97316", "#111827", "#facc15"].map((c) => new THREE.Color(c));
  const skins = ["#f1c27d", "#e0ac69", "#c68642", "#ffdbac", "#8d5524"].map((c) => new THREE.Color(c));
  people.forEach((_, k) => { bodies.setColorAt(k, shirts[(k * 7 + (k >> 3)) % shirts.length]); heads.setColorAt(k, skins[(k * 3) % skins.length]); });
  bodies.castShadow = true; stand.add(bodies, heads);
  const roofMat = mat(0xe5e7eb, 0.3, 0.9);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(SW + 4, 0.4, 13), roofMat); roof.position.set(0, 15, 9); roof.rotation.x = -0.06; roof.castShadow = true; stand.add(roof);
  for (let k = 0; k <= 8; k++) { const col = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 15, 10), roofMat); col.position.set(-SW / 2 + k * SW / 8, 7.5, 17.5); col.castShadow = true; stand.add(col); }
  stand.position.set(LEN / 2, 0, tw / 2 + 6); scene.add(stand);
  const fan = { bodies, heads, people, ox: LEN / 2, oz: tw / 2 + 6 };

  // 전광판 (빛 번짐)
  const boardTex = canvasTex(1024, 270, (g, w, h) => { g.fillStyle = "#020617"; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4) { g.fillStyle = "rgba(255,255,255,.03)"; g.fillRect(0, y, w, 1); } g.fillStyle = "#fde047"; g.font = "110px Jua, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("🏃 사연 장애물 달리기", w / 2, h / 2 + 6); });
  const screen = new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false });
  const frameM = mat(0x18181b, 0.5, 0.6);
  const board = new THREE.Mesh(new THREE.BoxGeometry(34, 9, 0.6), [frameM, frameM, frameM, frameM, frameM, screen]);
  board.position.set(LEN / 2, 24, tw / 2 + 28); board.rotation.y = Math.PI; board.castShadow = true; scene.add(board);
  for (const x of [LEN / 2 - 14, LEN / 2 + 14]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 20, 0.8), frameM); p.position.set(x, 10, tw / 2 + 28.5); scene.add(p); }
  // 조명탑
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff7d6, toneMapped: false });
  for (const [x, z] of [[-30, tw / 2 + 30], [LEN + 30, tw / 2 + 30], [-30, -tw / 2 - 40], [LEN + 30, -tw / 2 - 40]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 36, 12), mat(0x9ca3af, 0.4, 0.8)); pole.position.set(x, 18, z); pole.castShadow = true; scene.add(pole);
    const head = new THREE.Group(); head.position.set(x, 37, z); head.lookAt(LEN / 2, 0, 0); scene.add(head);
    head.add(new THREE.Mesh(new THREE.BoxGeometry(8, 5, 0.6), frameM));
    for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.6, 16), lampMat); l.position.set(-2.8 + a * 1.85, -1.5 + b * 1.5, 0.31); head.add(l); }
  }

  // 반대편: LED 광고판
  const adTex = canvasTex(2048, 64, (g, w, h) => { const cs = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#0ea5e9", "#6366f1", "#d946ef"]; for (let k = 0; k < 14; k++) { g.fillStyle = cs[k % 7]; g.fillRect(k * w / 14, 0, w / 14, h); g.fillStyle = "#fff"; g.font = "36px Jua, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("화이팅!", (k + 0.5) * w / 14, h / 2 + 2); } }, [2, 1]);
  const adMat = new THREE.MeshBasicMaterial({ map: adTex, toneMapped: false });
  const ads = new THREE.Mesh(new THREE.BoxGeometry(LEN + 60, 1.4, 0.3), [frameM, frameM, frameM, frameM, adMat, adMat]);
  ads.position.set(LEN / 2, 0.75, -tw / 2 - 9); ads.castShadow = true; scene.add(ads);

  // 나무: 여러 덩이 잎으로 둥글게
  const trees = [];
  for (let k = 0; k < 80; k++) trees.push([Math.random() * (LEN + 160) - 80, -tw / 2 - 26 - Math.random() * 80, 0.9 + Math.random() * 0.9]);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.45, 3, 7), mat(0x5b3a1e, 0.9), trees.length);
  const leaf = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.6, 1), mat(0xffffff, 0.85), trees.length * 4);
  const greens = ["#2f5d1c", "#3a6b22", "#264d17", "#46772a"].map((c) => new THREE.Color(c));
  trees.forEach(([x, z, s], k) => {
    m4.compose(v.set(x, 1.5 * s, z), q.identity(), sv.set(s, s, s)); trunk.setMatrixAt(k, m4);
    for (let j = 0; j < 4; j++) {
      m4.compose(v.set(x + rnd(-1.2, 1.2) * s, (3.6 + rnd(0, 2.2)) * s, z + rnd(-1.2, 1.2) * s), q.random(), sv.setScalar(s * rnd(0.9, 1.4)));
      leaf.setMatrixAt(k * 4 + j, m4); leaf.setColorAt(k * 4 + j, greens[(k + j) % 4]);
    }
  });
  trunk.castShadow = leaf.castShadow = true; scene.add(trunk, leaf);
  // 먼 언덕
  const hillMat = mat(0x5b7a4a, 1);
  for (let k = 0; k < 14; k++) { const hl = new THREE.Mesh(new THREE.SphereGeometry(rnd(40, 80), 16, 10), hillMat); hl.scale.y = rnd(0.25, 0.4); hl.position.set(rnd(-150, LEN + 150), -5, -rnd(230, 320)); scene.add(hl); }

  // 결승 테이프 (두 쪽으로 끊어짐)
  const tapeMat = mat(0xfef08a, 0.5);
  const tape = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(LEN, 1.6, s * (tw / 2 - 0.3));
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, tw / 2 - 0.3), tapeMat); m.position.z = -s * (tw / 2 - 0.3) / 2; m.castShadow = true; pivot.add(m);
    scene.add(pivot); return pivot;
  });
  for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 12), mat(0xe5e7eb, 0.3, 0.8)); post.position.set(LEN, 1.1, s * (tw / 2)); post.castShadow = true; scene.add(post); }

  // 먼지
  const puffTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const puffs = [];
  for (let k = 0; k < 90; k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: 0xe8b79a, transparent: true, opacity: 0, depthWrite: false }));
    s.visible = false; scene.add(s); puffs.push({ s, life: 0 });
  }
  return { hurdles, fan, tape, puffs, runners: [], tw, sun };
}

// ---------------------------------------------------------------- 졸라맨 (매끈한 관절 3D)
function makeRunner(i) {
  const black = mat(0x1f2937, 0.45), shirt = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(STORIES[i].color), roughness: 0.6, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff) });
  const shorts = mat(0x111827, 0.7), shoe = mat(0xf8fafc, 0.4), sole = mat(new THREE.Color(STORIES[i].color), 0.5);
  const root = new THREE.Group();
  const body = new THREE.Group(); body.position.y = 2.0; root.add(body);
  const joint = (r, m) => { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), m); s.castShadow = true; return s; };
  const limb = (r, len, m) => { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - r * 2, 4, 10), m); c.position.y = -len / 2; c.castShadow = true; g.add(c); return g; };
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.95, 6, 14), shirt); torso.position.y = 0.78; torso.castShadow = true; body.add(torso);
  const hipM = new THREE.Mesh(new THREE.CapsuleGeometry(0.29, 0.1, 4, 12), shorts); hipM.rotation.x = Math.PI / 2; hipM.position.y = 0.08; hipM.castShadow = true; body.add(hipM);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.3, 8), black); neck.position.y = 1.55; body.add(neck);
  const bib = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.36), new THREE.MeshStandardMaterial({ roughness: 0.7, map: canvasTex(64, 64, (g) => { g.fillStyle = "#fff"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#111"; g.font = "44px Jua, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(STORIES[i].id, 32, 36); }) }));
  bib.position.set(0.31, 0.85, 0); bib.rotation.y = Math.PI / 2; body.add(bib);
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const thigh = limb(0.14, 1.0, black); thigh.position.set(0, 0, s * 0.18); body.add(thigh);
    const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.4, 10), shorts); shortLeg.position.y = -0.18; thigh.add(shortLeg);
    const knee = joint(0.13, black); knee.position.y = -1.0; thigh.add(knee);
    const shin = limb(0.12, 1.0, black); shin.position.y = -1.0; thigh.add(shin);
    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 4, 8), shoe); foot.rotation.z = Math.PI / 2; foot.position.set(0.12, -1.0, 0); foot.castShadow = true; shin.add(foot);
    const so = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.2), sole); so.position.set(0.12, -1.1, 0); shin.add(so);
    legs.push({ thigh, shin });
    const up = limb(0.11, 0.75, black); up.position.set(0, 1.35, s * 0.38); body.add(up);
    up.add(joint(0.15, shirt));
    const elbow = joint(0.1, black); elbow.position.y = -0.75; up.add(elbow);
    const fore = limb(0.1, 0.7, black); fore.position.y = -0.75; up.add(fore);
    const hand = joint(0.12, black); hand.position.y = -0.72; fore.add(hand);
    arms.push({ up, fore });
  }
  const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: faceTexture(i), toneMapped: false }));
  head.scale.set(2.1, 2.1, 1); head.position.y = 2.65; body.add(head);
  // 얼굴 스프라이트는 그림자가 없어서, 보이지 않는 공으로 머리 그림자를 만듦
  const headShadow = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  headShadow.position.y = 2.65; headShadow.castShadow = true; body.add(headShadow);
  // 전력질주 바람 줄
  const lines = new THREE.Group();
  for (let k = 0; k < 5; k++) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(1.6 + Math.random(), 0.04, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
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
        let best = -1, bu = 0;
        HURDLES.forEach((hp, h) => { const uh = uAt(i, hp); if (!used.has(h) && Math.abs(uh - u) < 0.09 && (best < 0 || Math.abs(uh - u) < Math.abs(bu - u))) { best = h; bu = uh; } });
        if (best >= 0) { used.add(best); ev.push({ type: "trip", i, u: bu, h: best }); }
      }
      if (b > a && b >= c && b > 1.28 * f && u - lastBoost > 0.12) { ev.push({ type: "boost", i, u: Math.max(0.04, u - 0.04) }); lastBoost = u; }
    }
  }
  return ev;
}

// ---------------------------------------------------------------- 렌더러와 후처리
const GradeShader = {   // 비네트 + 살짝 따뜻하고 또렷한 색 보정
  uniforms: { tDiffuse: { value: null }, amount: { value: 0.32 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      c.rgb = mix(c.rgb, c.rgb * vec3(1.04, 1.0, 0.95), 0.6);
      c.rgb = (c.rgb - 0.5) * 1.06 + 0.5;
      float d = distance(vUv, vec2(0.5)); c.rgb *= 1.0 - amount * smoothstep(0.35, 0.85, d);
      gl_FragColor = c; }`,
};
function ensureRenderer() {
  if (renderer) return;
  high = (localStorage.getItem("vote.quality") || "high") === "high";
  glCanvas = document.createElement("canvas");
  glCanvas.style.cssText = "position:fixed;display:none;";
  document.body.insertBefore(glCanvas, document.getElementById("cv"));
  renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.55;
  camera = new THREE.PerspectiveCamera(45, W / H, 0.3, 6000);
  world = buildWorld();
  if (high) setupFX();
}
function setupFX() {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new OutputPass());
  // 색감 보정(비네팅·따뜻한 톤) + 계단 현상 제거
  composer.addPass(new ShaderPass(GradeShader));
  composer.addPass(new SMAAPass());
  fx = { composer };
}
// 느린 컴퓨터면 후처리를 끄고 가볍게
function lowerQuality() {
  if (!high) return;
  high = false; fx = null;
  world.sun.shadow.mapSize.set(2048, 2048); world.sun.shadow.map?.dispose(); world.sun.shadow.map = null;
  glCanvas.dataset.size = "";
  console.info("[3D 장애물 달리기] 화면이 느려서 보통 화질로 바꿨어요");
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
    perf: { n: 0, sum: 0 },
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

const M4 = new THREE.Matrix4();
function placeAll(dt) {
  const t = st.t;
  const moving = st.phase === "race" || st.phase === "after";
  world.runners.forEach((r, i) => {
    const x = xOf(st.p[i]);
    const tripAge = t - st.trip[i];
    const fall = tripAge >= 0 && tripAge < 1.0 ? (tripAge < 0.25 ? tripAge / 0.25 : tripAge > 0.7 ? (1 - tripAge) / 0.3 : 1) : 0;
    let jump = 0;
    if (!fall) HURDLES.forEach((hp, h) => {
      const d = x - xOf(hp);
      if (d > -2.4 && d < 2.0 && world.hurdles[h][i].fall === 0) { const k = (d + 2.4) / 4.4; jump = Math.max(jump, Math.sin(Math.PI * k)); }
    });
    const y = jump * 1.7;
    const finished = st.phase === "after" && st.p[i] > 1.025;
    const winner = (st.phase === "after" || st.phase === "freeze") && st.p[i] > 1.01;
    r.root.position.set(x, moving && !fall ? y + Math.abs(Math.sin(st.p[i] * LEN * 1.1)) * 0.12 : fall ? 0.3 : y, laneZ(i));
    pose(r, { ph: st.p[i] * LEN * 1.1, run: moving && !finished, jump, fall, cheer: winner });
    r.lines.visible = moving && t - st.boost[i] >= 0 && t - st.boost[i] < 1.3;
    if (moving && !finished && Math.random() < (fall ? 1 : 0.3)) {
      const p = world.puffs.find((q) => q.life <= 0);
      if (p) { p.life = 0.6; p.s.visible = true; p.s.position.set(x - 0.6, 0.3, laneZ(i) + (Math.random() - .5) * 0.6); }
    }
  });
  world.puffs.forEach((p) => {
    if (p.life <= 0) return;
    p.life -= dt; p.s.position.y += dt; const s = 0.8 + (0.6 - p.life) * 3; p.s.scale.set(s, s, 1);
    p.s.material.opacity = Math.max(0, p.life / 0.6) * 0.45; if (p.life <= 0) p.s.visible = false;
  });
  world.hurdles.forEach((row) => row.forEach((h) => { if (h.fall > 0 && h.fall < 1) { h.fall = Math.min(1, h.fall + dt * 3); h.g.rotation.z = -h.fall * Math.PI / 2; } }));
  if (st.tapeT >= 0) { const a = Math.min(1, st.tapeT * 2.5) * 1.3; world.tape[0].rotation.y = a; world.tape[1].rotation.y = -a; }
  // 관중: 몸과 머리가 같이 들썩
  const F = world.fan, hype = st.phase !== "race" || st.lastLap ? 1 : 0.35;
  F.people.forEach(([x, y, z], k) => {
    const j = Math.max(0, Math.sin(t * 9 + k * 1.7)) * 0.4 * hype;
    M4.makeTranslation(x, y + 0.85 + j, z + 0.4); F.bodies.setMatrixAt(k, M4);
    M4.makeTranslation(x, y + 1.55 + j, z + 0.4); F.heads.setMatrixAt(k, M4);
  });
  F.bodies.instanceMatrix.needsUpdate = F.heads.instanceMatrix.needsUpdate = true;
  // 그림자가 선수들 근처에서 선명하도록 해를 따라 움직임
  const cx = st.order.slice(0, 4).reduce((a, i) => a + xOf(st.p[i]), 0) / 4;
  world.sun.target.position.set(cx, 0, 0); world.sun.position.copy(SUN_DIR).multiplyScalar(150).add(world.sun.target.position);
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
  let pos, look, fov = 40;
  switch (st.shot.type) {
    case "start": {
      const k = Math.max(0, st.t + 3.4);
      pos = new THREE.Vector3(10 + Math.max(0, st.t) * 6, 3.0, -14 + k * 1.2); look = new THREE.Vector3(Math.max(0, st.t) * 6, 2.6, 0); fov = 44; break;
    }
    case "side":
      pos = new THREE.Vector3((pc + Lx) / 2 - 2, 7, -28); look = new THREE.Vector3((pc + Lx) / 2 - 2, 2, 0); fov = Math.min(50, 28 + (Lx - tail) * 0.32); break;
    case "front":
      pos = new THREE.Vector3(Lx + 18, 3.8, -6); look = new THREE.Vector3(Lx - 3, 2.4, 0); fov = 38; break;
    case "behind":
      pos = new THREE.Vector3(pc - 18, 8, -3); look = new THREE.Vector3(pc + 10, 1.5, 0); fov = 42; break;
    case "crane":
      pos = new THREE.Vector3(pc - 6, 26, 24); look = new THREE.Vector3(pc + 4, 0, -2); fov = 44; break;
    case "hurdle": {
      if (!st.shot.fixed) { const hp = HURDLES.find((h) => xOf(h) > Lx + 8) ?? HURDLES[HURDLES.length - 1]; st.shot.fixed = new THREE.Vector3(xOf(hp) + 7, 1.4, -world.tw / 2 + 0.4); }
      pos = st.shot.fixed; look = new THREE.Vector3(Lx, 2, 0); fov = 44; break;
    }
    case "finish":
      pos = new THREE.Vector3(LEN + 24, 3.6, -world.tw / 2 - 5); look = new THREE.Vector3(st.phase === "race" ? Lx : LEN, 2.4, 0); fov = st.phase === "race" ? 28 : 36; break;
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
  const left = Math.max(0, RACE_SECONDS - Math.max(0, st.t));
  ctx.fillStyle = "rgba(15,23,42,.72)"; roundRect(ctx, W / 2 - 270, 22, 540, 70, 35); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.2)"; roundRect(ctx, W / 2 - 240, 64, 480, 12, 6); ctx.fill();
  ctx.fillStyle = "#4ade80"; roundRect(ctx, W / 2 - 240, 64, Math.max(12, 480 * Math.min(1, Math.max(0, st.t) / RACE_SECONDS)), 12, 6); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "30px Jua"; ctx.textAlign = "center";
  ctx.fillText(st.phase === "race" ? `🏃 사연 장애물 달리기 · ${left.toFixed(1)}초` : st.phase === "count" ? "🏃 사연 장애물 달리기 · 준비" : "🏁 결승!", W / 2, 44);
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
  const w = Math.round(W * view.s), h = Math.round(H * view.s), pr = Math.min(view.dpr, high ? 1.5 : 1.25);
  const key = `${w}x${h}x${pr}x${high}`;
  if (glCanvas.dataset.size !== key) {
    glCanvas.dataset.size = key;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    if (fx) { fx.composer.setPixelRatio(pr); fx.composer.setSize(w, h); }
    Object.assign(glCanvas.style, { left: view.x + "px", top: view.y + "px", width: w + "px", height: h + "px" });
  }
}
function frame(dt) {
  // 카운트다운 동안 속도를 재서 너무 느리면(초당 24장 미만) 보통 화질로
  if (high && st.phase === "count" && st.t > -2.6 && dt > 0) {
    st.perf.n++; st.perf.sum += dt;
    if (st.perf.n >= 30 && st.perf.sum / st.perf.n > 1 / 24 && !window.__noAutoQuality) lowerQuality();
  }
  update(dt); placeAll(dt); camera3(dt); fitCanvas();
  if (fx) fx.composer.render(dt); else renderer.render(scene, camera);
  drawHUD(dt);
  return st.done;
}

const glOK = (() => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) { return false; } })();
if (glOK) {
  MODES.run3d = { label: "🏃 3D 장애물 달리기", desc: "고화질! 허들 넘고 꽈당!", transparent: true, start, frame, stop };
  renderModes();
}
