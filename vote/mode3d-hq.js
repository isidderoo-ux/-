// 3D 결과 모드 고화질 도구 (장애물 달리기 고화질판에서 맞춘 설정을 함께 씁니다)
//  · 실제 대기 하늘(Sky) + 그 하늘로 만든 환경 조명, 해를 따라가는 부드러운 그림자
//  · 노멀맵 질감, 관중(몸+머리), 둥근 나무
//  · 후처리(색 보정·비네팅·SMAA)와 "보통" 화질/느린 컴퓨터 자동 전환
import * as THREE from "./lib/three.min.js";
import { EffectComposer, RenderPass, OutputPass, SMAAPass, ShaderPass, Sky } from "./lib/three-addons.min.js";

export const EXPOSURE = 0.55;
export const isHigh = () => (localStorage.getItem("vote.quality") || "high") === "high";
export const sunDir = (elev, azim) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elev), THREE.MathUtils.degToRad(azim));
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- 하늘·빛
function makeSky(dir) {
  const sky = new Sky(); sky.scale.setScalar(4000);
  const u = sky.material.uniforms;
  u.turbidity.value = 5.5; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.85;
  u.sunPosition.value.copy(dir);
  return sky;
}
// 하늘 + 환경 조명 + 안개
export function addSky(scene, renderer, dir, { at = [0, 0, 0], fog = [0xaec4da, 300, 1100], env = 0.12 } = {}) {
  const sky = makeSky(dir); sky.position.set(...at); scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
  envScene.add(makeSky(dir));
  scene.environment = pmrem.fromScene(envScene, 0.02).texture; scene.environmentIntensity = env;
  pmrem.dispose();
  if (fog) scene.fog = new THREE.Fog(...fog);
  scene.background = null;
  return sky;
}
// 해(그림자) + 하늘빛. follow(x,y,z)로 선수 근처를 따라가며 그림자를 선명하게
export function addSun(scene, dir, { half = [45, 30], dist = 150, far = 300, high = true, hemi = [0xdbeafe, 0x4d5a2a, 0.45], intensity = 4.2 } = {}) {
  scene.add(new THREE.HemisphereLight(...hemi));
  const sun = new THREE.DirectionalLight(0xfff1dc, intensity);
  sun.castShadow = true; sun.shadow.mapSize.set(high ? 4096 : 2048, high ? 4096 : 2048);
  Object.assign(sun.shadow.camera, { left: -half[0], right: half[0], top: half[1], bottom: -half[1], near: 5, far });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  sun.follow = (x, y, z) => { sun.target.position.set(x, y, z); sun.position.copy(dir).multiplyScalar(dist).add(sun.target.position); };
  sun.follow(0, 0, 0);
  return sun;
}

// ---------------------------------------------------------------- 질감
export function canvasTex(w, h, draw, repeat, srgb = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
// 높이(밝기) 무늬 → 노멀맵
export function normalTex(size, drawHeight, strength, repeat) {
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
export const speckle = (g, s, n, a, r = 1.6) => { for (let k = 0; k < n; k++) { const v = Math.random() * 255 | 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; g.beginPath(); g.arc(Math.random() * s, Math.random() * s, Math.random() * r + 0.4, 0, 7); g.fill(); } };
export const bumpy = (size, n, a, r, strength, repeat) => normalTex(size, (g, s) => { g.fillStyle = "#808080"; g.fillRect(0, 0, s, s); speckle(g, s, n, a, r); }, strength, repeat);

// 깎은 잔디 (줄무늬 + 풀잎 + 요철)
export function grassMaterial(repeat = [70, 45]) {
  const map = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#3f6d1a"; g.fillRect(0, 0, w, h); g.fillStyle = "#4b7d20"; g.fillRect(0, 0, w / 2, h);
    for (let k = 0; k < 9000; k++) { const v = Math.random(); g.strokeStyle = `rgba(${40 + v * 60},${90 + v * 70},${20 + v * 30},.55)`; g.lineWidth = 1; const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-1.5, 1.5), y - rnd(2, 6)); g.stroke(); }
  }, repeat);
  return new THREE.MeshStandardMaterial({ map, normalMap: bumpy(256, 5000, 0.5, 1.2, 2.2, [repeat[0] * 4, repeat[1] * 4]), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.95 });
}

// 얼굴: 사진 + 살짝 입체감. 톤매핑을 받지 않아 사진 색 그대로
export function faceTextureHQ(i) {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = STORIES[i].color; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(128, 128, 106, 0, 7); g.clip(); g.drawImage(faces[i], 22, 22, 212, 212);
    const sh = g.createLinearGradient(0, 22, 0, 234); sh.addColorStop(0, "rgba(255,255,255,.10)"); sh.addColorStop(0.55, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,.18)");
    g.fillStyle = sh; g.fillRect(0, 0, 256, 256); g.restore();
  });
}
export function faceSprite(i, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: faceTextureHQ(i), toneMapped: false, alphaTest: 0.5 }));
  s.scale.set(size, size, 1);
  return s;
}
// 스프라이트는 그림자가 없어서, 보이지 않는 공으로 머리 그림자
export function headShadow(r) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  m.castShadow = true; return m;
}

// ---------------------------------------------------------------- 관중 (몸 + 머리, 함께 들썩)
// seats: [[x,y,z], ...] 앉는 자리(바닥 높이). parent 의 좌표계 기준
export function makePeople(parent, seats, { fill = 0.85, scale = 1 } = {}) {
  const people = seats.filter(() => Math.random() < fill);
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28 * scale, 0.55 * scale, 4, 8), new THREE.MeshStandardMaterial({ roughness: 0.8 }), people.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22 * scale, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.6 }), people.length);
  const shirts = ["#ef4444", "#f59e0b", "#3b82f6", "#ec4899", "#f8fafc", "#10b981", "#8b5cf6", "#f97316", "#111827", "#facc15"].map((c) => new THREE.Color(c));
  const skins = ["#f1c27d", "#e0ac69", "#c68642", "#ffdbac", "#8d5524"].map((c) => new THREE.Color(c));
  people.forEach((_, k) => { bodies.setColorAt(k, shirts[(k * 7 + (k >> 3)) % shirts.length]); heads.setColorAt(k, skins[(k * 3) % skins.length]); });
  bodies.castShadow = true; parent.add(bodies, heads);
  const m4 = new THREE.Matrix4();
  const crowd = {
    jump(t, hype) {
      people.forEach(([x, y, z], k) => {
        const j = Math.max(0, Math.sin(t * 9 + k * 1.7)) * 0.4 * hype;
        m4.makeTranslation(x, y + 0.85 * scale + j, z); bodies.setMatrixAt(k, m4);
        m4.makeTranslation(x, y + 1.55 * scale + j, z); heads.setMatrixAt(k, m4);
      });
      bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
    },
  };
  crowd.jump(0, 0);
  return crowd;
}
// 관중석: 콘크리트 계단 + 파란 의자 + 사람 + 금속 지붕. 길이 w, 앞쪽 = -z, 계단은 +z 로 올라감
export function makeStand(w, { rows = 8, roof = true, seatColor = 0x1d4ed8, perRow } = {}) {
  const g = new THREE.Group(), concrete = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 }), seatsPos = [];
  const n = perRow || Math.floor(w / 1.05);
  for (let r = 0; r < rows; r++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(w, 1.1 + r * 1.1, 2.0), concrete);
    step.position.set(0, (1.1 + r * 1.1) / 2, r * 2.0); step.receiveShadow = step.castShadow = true; g.add(step);
    for (let c = 0; c < n; c++) seatsPos.push([-(w - 4) / 2 + c * ((w - 4) / n), 1.1 + r * 1.1, r * 2.0]);
  }
  const seat = new THREE.InstancedMesh(new THREE.BoxGeometry(0.75, 0.5, 0.7), new THREE.MeshStandardMaterial({ color: seatColor, roughness: 0.45 }), seatsPos.length);
  const m4 = new THREE.Matrix4();
  seatsPos.forEach(([x, y, z], k) => { m4.makeTranslation(x, y + 0.25, z + 0.35); seat.setMatrixAt(k, m4); });
  seat.receiveShadow = true; g.add(seat);
  const crowd = makePeople(g, seatsPos.map(([x, y, z]) => [x, y, z + 0.4]), { fill: 0.82 });
  if (roof) {
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.3, metalness: 0.9 }), H = 4 + rows * 1.2;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 4, 0.4, rows * 2 - 3), roofMat); top.position.set(0, H, rows - 1); top.rotation.x = -0.06; top.castShadow = true; g.add(top);
    for (let k = 0; k <= 8; k++) { const col = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, H, 10), roofMat); col.position.set(-w / 2 + k * w / 8, H / 2, rows * 2 - 0.5); col.castShadow = true; g.add(col); }
  }
  return { group: g, crowd };
}

// 둥근 활엽수 (잎 덩이 4개). trees: [[x, y, z, s], ...]
export function leafTrees(scene, trees, greens = ["#2f5d1c", "#3a6b22", "#264d17", "#46772a"]) {
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.45, 3, 7), new THREE.MeshStandardMaterial({ color: 0x5b3a1e, roughness: 0.9 }), trees.length);
  const leaf = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.6, 1), new THREE.MeshStandardMaterial({ roughness: 0.85 }), trees.length * 4);
  const cs = greens.map((c) => new THREE.Color(c)), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sv = new THREE.Vector3();
  trees.forEach(([x, y, z, s], k) => {
    m4.compose(v.set(x, y + 1.5 * s, z), q.identity(), sv.set(s, s, s)); trunk.setMatrixAt(k, m4);
    for (let j = 0; j < 4; j++) {
      m4.compose(v.set(x + rnd(-1.2, 1.2) * s, y + (3.6 + rnd(0, 2.2)) * s, z + rnd(-1.2, 1.2) * s), q.random(), sv.setScalar(s * rnd(0.9, 1.4)));
      leaf.setMatrixAt(k * 4 + j, m4); leaf.setColorAt(k * 4 + j, cs[(k + j) % cs.length]);
    }
  });
  trunk.castShadow = leaf.castShadow = true; scene.add(trunk, leaf);
  return { trunk, leaf };
}
// 그림자 켜기 (무리 전체)
export function shadows(obj, cast = true, receive = false) { obj.traverse((o) => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } }); return obj; }

// ---------------------------------------------------------------- 후처리 + 화질 자동 조절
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
// 렌더러 설정 + 후처리. q.render(dt), q.resize(w,h,pr), q.watch(dt, counting) 를 씁니다
export function setupQuality(renderer, scene, camera, name) {
  const q = { high: isHigh(), fx: null, perf: { n: 0, sum: 0 }, sun: null };
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = EXPOSURE;
  if (q.high) {
    const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new OutputPass());
    composer.addPass(new ShaderPass(GradeShader));
    composer.addPass(new SMAAPass());
    q.fx = composer;
  }
  q.pixelRatio = (dpr) => Math.min(dpr, q.high ? 1.5 : 1.25);
  q.key = () => (q.high ? "h" : "n");
  q.resize = (w, h, pr) => { renderer.setPixelRatio(pr); renderer.setSize(w, h, false); if (q.fx) { q.fx.setPixelRatio(pr); q.fx.setSize(w, h); } };
  q.render = (dt) => { if (q.fx) q.fx.render(dt); else renderer.render(scene, camera); };
  q.reset = () => { q.perf.n = 0; q.perf.sum = 0; };
  // 카운트다운 동안 속도를 재서 너무 느리면(초당 24장 미만) 보통 화질로
  q.watch = (dt, counting) => {
    if (!q.high || !counting || !(dt > 0)) return false;
    q.perf.n++; q.perf.sum += dt;
    if (q.perf.n >= 30 && q.perf.sum / q.perf.n > 1 / 24 && !window.__noAutoQuality) {
      q.high = false; q.fx = null;
      if (q.sun) { q.sun.shadow.mapSize.set(2048, 2048); q.sun.shadow.map?.dispose(); q.sun.shadow.map = null; }
      console.info(`[${name}] 화면이 느려서 보통 화질로 바꿨어요`);
      return true;
    }
    return false;
  };
  return q;
}
