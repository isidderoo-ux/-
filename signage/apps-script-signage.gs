/**
 * 층별 PC 사이니지용 Apps Script (출석·투표 시트와 별도)
 *
 * [설정 방법]
 * 1. 구글 드라이브에서 새 구글 시트를 만듭니다. (예: "사이니지") — 시트 자체는 비어 있어도 됩니다.
 * 2. 상단 메뉴 [확장 프로그램] > [Apps Script] 를 엽니다.
 * 3. 기본 코드를 지우고 이 파일 내용을 전부 붙여넣습니다.
 * 4. ★ 아래 ADMIN_PIN 을 나만 아는 번호로 바꾸고 저장합니다. (관리 페이지에 들어갈 때 넣는 번호)
 *    이 번호는 공개 저장소(GitHub)에 올리지 말고 Apps Script 편집기에서만 바꾸세요.
 * 5. 편집기 위쪽에서 함수 "setup" 을 골라 [실행] → 권한 승인
 *    (드라이브에 "사이니지 미디어" 폴더가 만들어지고, 기본 화면 7개가 등록됩니다)
 * 6. [배포] > [새 배포] > 톱니바퀴에서 유형 "웹 앱"
 *      - 다음 사용자 인증 정보로 실행: 나
 *      - 액세스 권한이 있는 사용자: 모든 사용자
 *    → [배포] 후 나오는 "웹 앱 URL"(…/exec)을 signage/common.js 의 SIGNAGE_URL 에 넣습니다.
 *
 * [동작]
 *  - 각 PC의 송출 화면(…/signage/?s=화면ID)이 5초마다 "지금 뭘 틀지"를 물어봅니다.
 *  - 관리 페이지(…/signage/admin.html)에서 화면을 골라 송출하면 몇 초 안에 바뀝니다.
 *  - 관리 페이지에서 올린 파일은 내 드라이브의 "사이니지 미디어" 폴더에
 *    "링크가 있는 모든 사용자 보기" 로 저장됩니다. (송출 화면이 로그인 없이 열 수 있도록)
 *
 * ※ 코드를 고친 뒤에는 [배포] > [배포 관리] > 수정(연필) > 버전 "새 버전" 으로 다시 배포해야 반영됩니다.
 */

const ADMIN_PIN = "0000"; // ★ 꼭 바꾸세요
const DEFAULT_SCREENS = 7; // 처음 만들 화면 수 (관리 페이지에서 언제든 추가·삭제)
const FOLDER_NAME = "사이니지 미디어";
const MAX_UPLOAD_MB = 30; // 관리 페이지에서 바로 올릴 수 있는 파일 크기 (더 큰 영상은 드라이브에 직접 올리고 링크로 추가)
const MEDIA_TYPES = ["image", "video", "web", "youtube"];
// 분할 화면 모양별 칸 수 (signage/common.js 의 SG_LAYOUTS 와 맞춰 주세요)
const LAYOUT_ZONES = { full: 1, lr: 2, tb: 2, c3: 3, l3: 3, g4: 4 };

function doGet() {
  return json({ ok: true, app: "signage" });
}

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    // 송출 화면용 (번호 없이)
    if (d.action === "poll") return json(poll(d));
    if (d.action === "screens") return json({ ok: true, screens: getState().screens });

    // 여기부터 관리 페이지용 (관리자 번호 필요)
    const lockMsg = pinLocked();
    if (lockMsg) return json({ ok: false, error: "locked" });
    if (String(d.pin || "") !== ADMIN_PIN) {
      pinFail();
      return json({ ok: false, error: "pin" });
    }
    if (d.action === "check") return json({ ok: true });
    if (d.action === "state") return json(adminState());
    if (d.action === "send") return json(withLock(() => send(d)));
    if (d.action === "command") return json(withLock(() => command(d)));
    if (d.action === "saveScreens") return json(withLock(() => saveScreens(d)));
    if (d.action === "addMedia") return json(withLock(() => addMedia(d)));
    if (d.action === "updateMedia") return json(withLock(() => updateMedia(d)));
    if (d.action === "deleteMedia") return json(withLock(() => deleteMedia(d)));
    if (d.action === "upload") return json(upload(d));
    return json({ ok: false, error: "unknown" });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

/** 편집기에서 한 번 실행: 권한 승인 + 폴더·기본 화면 만들기 */
function setup() {
  getFolder();
  const st = getState();
  Logger.log("화면 " + st.screens.length + "개, 미디어 " + st.media.length + "개");
}

// ---------------------------------------------------------------------
//  저장: 스크립트 속성(값 하나 9KB 제한 → 잘라서 저장) + 캐시(빠른 읽기)
// ---------------------------------------------------------------------
function props() { return PropertiesService.getScriptProperties(); }
function cache() { return CacheService.getScriptCache(); }

function saveBig(key, obj) {
  const s = JSON.stringify(obj);
  const p = props();
  const old = Number(p.getProperty(key + "_n") || "0");
  const parts = {};
  let n = 0;
  for (let i = 0; i < s.length; i += 2500) parts[key + "_" + n++] = s.slice(i, i + 2500);
  parts[key + "_n"] = String(n);
  p.setProperties(parts);
  for (let i = n; i < old; i++) p.deleteProperty(key + "_" + i);
}
function loadBig(key, fallback) {
  const p = props();
  const n = Number(p.getProperty(key + "_n") || "0");
  if (!n) return fallback;
  let s = "";
  for (let i = 0; i < n; i++) s += p.getProperty(key + "_" + i) || "";
  try { return JSON.parse(s); } catch (e) { return fallback; }
}

function getState() {
  const c = cache().get("sg_state");
  if (c) {
    try { return JSON.parse(c); } catch (e) {}
  }
  let st = loadBig("sg", null);
  if (!st) {
    st = { rev: 1, screens: [], media: [], assign: {} };
    for (let i = 1; i <= DEFAULT_SCREENS; i++) st.screens.push({ id: "s" + i, name: i + "번 화면" });
    saveBig("sg", st);
  }
  putCache(st);
  return st;
}
function saveState(st) {
  saveBig("sg", st);
  putCache(st);
}
function putCache(st) {
  const s = JSON.stringify(st);
  if (s.length < 90000) cache().put("sg_state", s, 21600);
  else cache().remove("sg_state");
}
function nextRev(st) {
  st.rev = Number(st.rev || 1) + 1;
  return st.rev;
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: "busy" };
  try {
    cache().remove("sg_state"); // 다른 요청이 막 바꾼 내용을 확실히 읽도록
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------
//  관리자 번호: 10번 연속 틀리면 10분 잠금
// ---------------------------------------------------------------------
function pinLocked() {
  return Number(cache().get("sg_pinfail") || "0") >= 10;
}
function pinFail() {
  const n = Number(cache().get("sg_pinfail") || "0") + 1;
  cache().put("sg_pinfail", String(n), 600);
}

// ---------------------------------------------------------------------
//  송출 화면
// ---------------------------------------------------------------------
function poll(d) {
  const st = getState();
  const id = String(d.screen || "");
  const scr = st.screens.filter((s) => s.id === id)[0];
  if (!scr) return { ok: false, error: "noscreen", screens: st.screens };

  const now = Date.now();
  const seen = { t: now, rev: Number(d.playing) || 0, idx: Number(d.idx) || 0, idxs: (Array.isArray(d.idxs) ? d.idxs : []).slice(0, 4).map((x) => Number(x) || 0), err: safe(d.err, 120), w: Number(d.w) || 0, h: Number(d.h) || 0 };
  cache().put("sg_seen_" + id, JSON.stringify(seen), 21600);
  // 캐시가 지워져도 "마지막 접속"을 알 수 있게 10분에 한 번만 속성에도 남김
  if (!cache().get("sg_pseen_" + id)) {
    props().setProperty("sg_lastseen_" + id, String(now));
    cache().put("sg_pseen_" + id, "1", 600);
  }

  const a = st.assign[id] || { rev: 0 };
  const out = { ok: true, name: scr.name, rev: a.rev || 0, cmd: a.cmd || null, now: now };
  if (Number(d.rev) === Number(a.rev || 0) && d.rev !== undefined && d.rev !== null) out.same = true;
  else out.show = resolve(a, st.media);
  return out;
}

/** 화면 하나의 칸 목록. 분할 기능 전에 저장된 내용(items)은 전체 화면 한 칸으로 */
function zonesOf(a) {
  if (Array.isArray(a.zones) && a.zones.length) return a.zones;
  return [{ items: a.items || [] }];
}

function resolve(a, media) {
  const byId = {};
  media.forEach((m) => (byId[m.id] = m));
  const zones = zonesOf(a).map((z) => ({
    items: (z.items || [])
      .map((it) => {
        const m = byId[it.m];
        return m ? { id: m.id, name: m.name, type: m.type, url: m.url, sec: Number(it.sec) || 0 } : null;
      })
      .filter(Boolean),
  }));
  const layout = LAYOUT_ZONES[a.layout] ? a.layout : "full";
  return { layout: layout, zones: zones, items: zones[0].items, fit: a.fit === "cover" ? "cover" : "contain", sound: !!a.sound, off: !!a.off };
}

// ---------------------------------------------------------------------
//  관리 페이지
// ---------------------------------------------------------------------
function adminState() {
  const st = getState();
  const keys = st.screens.map((s) => "sg_seen_" + s.id);
  const got = cache().getAll(keys);
  const seen = {};
  st.screens.forEach((s) => {
    const v = got["sg_seen_" + s.id];
    if (v) {
      try { seen[s.id] = JSON.parse(v); return; } catch (e) {}
    }
    const t = Number(props().getProperty("sg_lastseen_" + s.id) || "0");
    if (t) seen[s.id] = { t: t, old: true };
  });
  return { ok: true, screens: st.screens, media: st.media, assign: st.assign, seen: seen, now: Date.now(), maxUploadMb: MAX_UPLOAD_MB };
}

function screenIds(st, d) {
  const all = st.screens.map((s) => s.id);
  return (Array.isArray(d.screens) ? d.screens : []).map(String).filter((id) => all.indexOf(id) >= 0);
}

function send(d) {
  const st = getState();
  const ids = screenIds(st, d);
  if (!ids.length) return { ok: false, error: "noscreen" };
  const mediaIds = st.media.map((m) => m.id);
  const cleanItems = (list) => (Array.isArray(list) ? list : [])
    .slice(0, 50)
    .map((it) => ({ m: String(it && it.m), sec: Math.max(0, Math.min(86400, Math.round(Number(it && it.sec) || 0))) }))
    .filter((it) => mediaIds.indexOf(it.m) >= 0);
  const layout = LAYOUT_ZONES[d.layout] ? d.layout : "full";
  const given = Array.isArray(d.zones) ? d.zones : [{ items: d.items }];
  const zones = [];
  for (let i = 0; i < LAYOUT_ZONES[layout]; i++) zones.push({ items: d.off ? [] : cleanItems((given[i] || {}).items) });
  const rev = nextRev(st);
  ids.forEach((id) => {
    const old = st.assign[id] || {};
    st.assign[id] = {
      layout: layout,
      zones: zones,
      fit: d.fit === "cover" ? "cover" : "contain",
      sound: !!d.sound,
      off: !!d.off,
      rev: rev,
      cmd: old.cmd || null,
      at: Date.now(),
    };
  });
  saveState(st);
  return adminState();
}

function command(d) {
  const st = getState();
  const ids = screenIds(st, d);
  const type = ["reload", "identify"].indexOf(d.type) >= 0 ? d.type : "";
  if (!ids.length || !type) return { ok: false, error: "bad" };
  const cmd = { id: Date.now(), type: type };
  ids.forEach((id) => {
    st.assign[id] = st.assign[id] || { zones: [{ items: [] }], rev: 0 };
    st.assign[id].cmd = cmd;
  });
  saveState(st);
  return { ok: true };
}

function saveScreens(d) {
  const st = getState();
  const list = Array.isArray(d.list) ? d.list.slice(0, 60) : [];
  const used = {};
  const screens = [];
  list.forEach((s) => {
    const name = safe(s && s.name, 30);
    if (!name) return;
    let id = String((s && s.id) || "");
    if (!/^[a-z0-9]{1,12}$/.test(id) || used[id]) id = newId("s", st.screens.concat(screens));
    used[id] = 1;
    screens.push({ id: id, name: name });
  });
  if (!screens.length) return { ok: false, error: "empty" };
  Object.keys(st.assign).forEach((id) => {
    if (!used[id]) delete st.assign[id];
  });
  st.screens = screens;
  saveState(st);
  return adminState();
}

function cleanMedia(d) {
  const type = MEDIA_TYPES.indexOf(d.type) >= 0 ? d.type : "";
  const url = String(d.url || "").trim().slice(0, 1000);
  const name = safe(d.name, 60) || "이름 없음";
  if (!type) return { error: "type" };
  if (!/^https:\/\/[^\s"'<>]+$/.test(url)) return { error: "url" };
  return { type: type, url: url, name: name };
}

function addMedia(d) {
  const st = getState();
  if (st.media.length >= 300) return { ok: false, error: "full" };
  const m = cleanMedia(d);
  if (m.error) return { ok: false, error: m.error };
  m.id = newId("m", st.media);
  m.at = Date.now();
  if (d.drive && /^[A-Za-z0-9_-]{10,}$/.test(String(d.drive))) m.drive = String(d.drive);
  st.media.unshift(m);
  saveState(st);
  return Object.assign(adminState(), { added: m.id });
}

function updateMedia(d) {
  const st = getState();
  const m = st.media.filter((x) => x.id === String(d.id))[0];
  if (!m) return { ok: false, error: "nomedia" };
  const c = cleanMedia({ type: d.type || m.type, url: d.url || m.url, name: d.name || m.name });
  if (c.error) return { ok: false, error: c.error };
  const changed = c.url !== m.url || c.type !== m.type || c.name !== m.name;
  Object.assign(m, c);
  if (changed) bumpUsing(st, m.id);
  saveState(st);
  return adminState();
}

function deleteMedia(d) {
  const st = getState();
  const id = String(d.id);
  const m = st.media.filter((x) => x.id === id)[0];
  if (!m) return adminState();
  st.media = st.media.filter((x) => x.id !== id);
  bumpUsing(st, id);
  Object.keys(st.assign).forEach((k) => {
    const a = st.assign[k];
    a.zones = zonesOf(a).map((z) => ({ items: (z.items || []).filter((it) => it.m !== id) }));
    delete a.items;
  });
  if (m.drive) {
    try { DriveApp.getFileById(m.drive).setTrashed(true); } catch (e) {}
  }
  saveState(st);
  return adminState();
}

/** 이 미디어를 틀고 있는 화면은 다시 불러오도록 */
function bumpUsing(st, mediaId) {
  let rev = 0;
  Object.keys(st.assign).forEach((k) => {
    const a = st.assign[k];
    if (zonesOf(a).some((z) => (z.items || []).some((it) => it.m === mediaId))) {
      if (!rev) rev = nextRev(st);
      a.rev = rev;
    }
  });
}

function upload(d) {
  const mime = String(d.mime || "");
  const type = /^image\//.test(mime) ? "image" : /^video\//.test(mime) ? "video" : "";
  if (!type) return { ok: false, error: "type" };
  const bytes = Utilities.base64Decode(String(d.data || ""));
  if (!bytes.length) return { ok: false, error: "empty" };
  if (bytes.length > MAX_UPLOAD_MB * 1024 * 1024) return { ok: false, error: "big" };
  const name = safe(d.name, 100) || "파일";
  const file = getFolder().createFile(Utilities.newBlob(bytes, mime, name));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const fid = file.getId();
  const url = type === "image"
    ? "https://lh3.googleusercontent.com/d/" + fid
    : "https://drive.usercontent.google.com/download?id=" + fid + "&export=download&confirm=t";
  return withLock(() => addMedia({ name: name.replace(/\.[^.]+$/, ""), type: type, url: url, drive: fid }));
}

function getFolder() {
  const id = props().getProperty("sg_folder");
  if (id) {
    try {
      const f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) {}
  }
  const f = DriveApp.createFolder(FOLDER_NAME);
  props().setProperty("sg_folder", f.getId());
  return f;
}

// ---------------------------------------------------------------------
function newId(prefix, list) {
  const have = {};
  list.forEach((x) => (have[x.id] = 1));
  for (;;) {
    const id = prefix + Math.random().toString(36).slice(2, 8);
    if (!have[id]) return id;
  }
}
function safe(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);
}
function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
