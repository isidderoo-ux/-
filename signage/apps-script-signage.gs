/**
 * 동해 PC 사이니지용 Apps Script (출석·투표 시트와 별도)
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
 * 8. (선택) 사이트 로그인 원격: 관리 페이지 › PC 설치에서 받은 시작 파일에 PC 프로그램이 들어 있어요.
 *    관리 페이지 홈의 화면 카드에서 [원격 로그인]을 누르면 그 PC 크롬 화면을 보며 로그인할 수 있어요.
 * 7. (선택) 텔레그램으로 관리하려면 파일 맨 아래 "텔레그램 봇 + 미니앱" 설명을 따라 setupTelegram 을 실행하세요.
 *
 * [동작]
 *  - 각 PC의 송출 화면(…/signage/?s=화면ID)이 5초마다 "지금 뭘 틀지"를 물어봅니다.
 *  - 관리 페이지(…/signage/admin.html)에서 화면을 골라 송출하면 몇 초 안에 바뀝니다.
 *  - 관리 페이지에서 올린 파일은 내 드라이브의 "사이니지 미디어" 폴더에
 *    "링크가 있는 모든 사용자 보기" 로 저장됩니다. (송출 화면이 로그인 없이 열 수 있도록)
 *
 * ※ 코드를 고친 뒤에는 [배포] > [배포 관리] > 수정(연필) > 버전 "새 버전" 으로 다시 배포해야 반영됩니다.
 *    ("새 배포"를 만들면 주소가 바뀌니 꼭 "배포 관리"에서 수정하세요)
 * ※ 드라이브 영상 중계(외부 주소 읽기) 권한이 추가됐어요. 새 코드를 붙여넣은 뒤 "setup" 을 한 번 [실행]해서
 *    권한을 다시 승인해 주세요. 승인 창이 안 뜨면 프로젝트 설정에서 "appsscript.json 표시"를 켜고
 *    그 파일에 아래를 넣은 뒤 다시 [실행]하세요.
 *      "oauthScopes": ["https://www.googleapis.com/auth/script.external_request",
 *                      "https://www.googleapis.com/auth/drive"],
 */

const ADMIN_PIN = "0000"; // ★ 꼭 바꾸세요
const DEFAULT_SCREENS = 7; // 처음 만들 화면 수 (관리 페이지에서 언제든 추가·삭제)
const TIMEZONE = "Asia/Seoul"; // 예약 시각 기준
const MAX_SCHEDULES = 100;
// 화면에서 내용이 나오는 영역: full 전체 / square 가운데 정사각형 / wide 가운데 16:9 (세로형 모니터용)
const FRAMES = ["full", "square", "wide"];
const FOLDER_NAME = "사이니지 미디어";
const MAX_UPLOAD_MB = 30; // 한 번에 보내는 작은 파일 크기 (이보다 크면 조각으로 나눠 올림)
const MAX_BIG_MB = 2000; // 조각으로 나눠 올릴 수 있는 파일 크기
const UP_CHUNK = 8 * 1024 * 1024; // 큰 파일 한 조각 (256KB의 배수여야 함)
const MEDIA_TYPES = ["image", "video", "web", "youtube"];
// 분할 화면 모양별 칸 수 (signage/common.js 의 SG_LAYOUTS 와 맞춰 주세요)
const LAYOUT_ZONES = { full: 1, lr: 2, tb: 2, c3: 3, l3: 3, g4: 4 };

function doGet() {
  return json({ ok: true, app: "signage" });
}

function doPost(e) {
  if (e && e.parameter && e.parameter.tg) return tgWebhook(e); // 텔레그램 봇이 보내는 알림
  try {
    const d = JSON.parse(e.postData.contents);
    // 송출 화면용 (번호 없이)
    if (d.action === "poll") return json(poll(d));
    if (d.action === "screens") return json({ ok: true, screens: getState().screens });
    if (d.action === "chunk") return json(chunk(d));
    if (d.action === "agent") return json(agentPoll(d)); // PC 프로그램 (원격 로그인)

    // 여기부터 관리 페이지용 (관리자 번호 필요)
    const lockMsg = pinLocked();
    if (lockMsg) return json({ ok: false, error: "locked" });
    let who = "";
    if (d.tg) {
      // 텔레그램 미니앱: 텔레그램이 서명한 사용자 정보로 확인 (등록된 사람만)
      who = tgVerify(d.tg);
      if (!who) { pinFail(); return json({ ok: false, error: "tgauth" }); }
    } else if (String(d.pin || "") !== ADMIN_PIN) {
      pinFail();
      return json({ ok: false, error: "pin" });
    }
    if (d.action === "check") return json({ ok: true });
    if (d.action === "state") return json(adminState());
    if (d.action === "send") return json(withLock(() => send(d)));
    if (d.action === "saveSchedule") return json(withLock(() => saveSchedule(d)));
    if (d.action === "deleteSchedule") return json(withLock(() => deleteSchedule(d)));
    if (d.action === "runSchedule") return json(withLock(() => runSchedule(d)));
    if (d.action === "command") return json(withLock(() => command(d)));
    if (d.action === "saveScreens") return json(withLock(() => saveScreens(d)));
    if (d.action === "addMedia") return json(withLock(() => addMedia(d)));
    if (d.action === "updateMedia") return json(withLock(() => updateMedia(d)));
    if (d.action === "deleteMedia") return json(withLock(() => deleteMedia(d)));
    if (d.action === "deleteMedias") return json(withLock(() => deleteMedias(d)));
    if (d.action === "upload") return json(upload(d));
    if (d.action === "upStart") return json(upStart(d));
    if (d.action === "upChunk") return json(upChunk(d));
    if (d.action === "tgAdded") return json(tgAdded(d, who));
    if (d.action === "thumbs") return json(agentThumbs(d));
    if (d.action === "recoverDrive") return json(withLock(() => recoverDrive()));
    if (d.action === "backups") return json(listBackups());
    if (d.action === "restoreBackup") return json(withLock(() => restoreBackup(d)));
    if (d.action === "backupNow") return json(backupState(true));
    if (d.action === "tgRemove") return json(withLock(() => tgRemove(d)));
    if (d.action === "moveInto") return json(withLock(() => moveInto(d.src, d.dst)));
    if (d.action === "setSlot") return json(withLock(() => setSlot(d)));
    if (d.action === "rcView") return json(rcView(d));
    if (d.action === "rcInput") return json(rcInput(d));
    if (d.action === "rcStop") return json(rcStop(d));
    if (d.action === "setQrDevice") return json(withLock(() => setQrDevice(d)));
    if (d.action === "agentSend") return json(agentSend(d));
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

/**
 * 큰 값 저장: 조각을 새 "세대" 이름으로 다 써 둔 뒤, 마지막에 목차(_meta) 하나만 바꿔서 한 번에 넘어감.
 * 쓰는 도중에 다른 요청이 읽어도 예전 세대를 온전히 읽어요. (예전엔 읽다 깨지면 빈 설정으로 덮어써 버렸음)
 */
function saveBig(key, obj) {
  const s = JSON.stringify(obj);
  const p = props();
  let meta = null;
  try { meta = JSON.parse(p.getProperty(key + "_meta") || "null"); } catch (e) {}
  const gen = ((meta && Number(meta.g)) || 0) + 1;
  const parts = {};
  let n = 0;
  for (let i = 0; i < s.length; i += 2500) parts[key + "_g" + gen + "_" + n++] = s.slice(i, i + 2500); // 한 값 9KB 제한 (한글 3바이트)
  p.setProperties(parts);
  p.setProperty(key + "_meta", JSON.stringify({ g: gen, n: n, len: s.length }));
  // 예전 세대·예전 방식 조각 정리
  if (meta) for (let i = 0; i < Number(meta.n || 0); i++) p.deleteProperty(key + "_g" + meta.g + "_" + i);
  const legacy = Number(p.getProperty(key + "_n") || "0");
  if (legacy) { for (let i = 0; i < legacy; i++) p.deleteProperty(key + "_" + i); p.deleteProperty(key + "_n"); }
}
/** 큰 값 읽기. 아예 없으면 undefined, 읽다 깨지면 몇 번 다시 읽고 그래도 안 되면 오류 (절대 빈 값으로 덮어쓰지 않게) */
function loadBig(key) {
  const p = props();
  for (let t = 0; t < 4; t++) {
    const all = p.getProperties();
    let s = null;
    if (all[key + "_meta"]) {
      try {
        const m = JSON.parse(all[key + "_meta"]);
        s = "";
        for (let i = 0; i < m.n; i++) s += all[key + "_g" + m.g + "_" + i] || "";
        if (m.len && s.length !== m.len) s = null;
      } catch (e) { s = null; }
    } else {
      const n = Number(all[key + "_n"] || "0");
      if (!n) return undefined;
      s = "";
      for (let i = 0; i < n; i++) s += all[key + "_" + i] || "";
    }
    if (s !== null) { try { return JSON.parse(s); } catch (e) {} }
    Utilities.sleep(300 * (t + 1));
  }
  throw new Error("state unreadable");
}

function getState() {
  const c = cache().get("sg_state");
  if (c) {
    try { return JSON.parse(c); } catch (e) {}
  }
  let st = loadBig("sg"); // 읽다 깨지면 오류를 내고 끝 (빈 설정을 저장하지 않음)
  if (st === undefined || st === null) {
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
  runDueSchedules();
  const st = getState();
  const id = String(d.screen || "");
  const scr = st.screens.filter((s) => s.id === id)[0];
  if (!scr) return { ok: false, error: "noscreen", screens: st.screens };

  const now = Date.now();
  const seen = { t: now, rev: Number(d.playing) || 0, idx: Number(d.idx) || 0, idxs: (Array.isArray(d.idxs) ? d.idxs : []).slice(0, 4).map((x) => Number(x) || 0), err: safe(d.err, 120), dl: safe(d.dl, 60), w: Number(d.w) || 0, h: Number(d.h) || 0 };
  cache().put("sg_seen_" + id, JSON.stringify(seen), 21600);
  // 캐시가 지워져도 "마지막 접속"을 알 수 있게 10분에 한 번만 속성에도 남김
  if (!cache().get("sg_pseen_" + id)) {
    props().setProperty("sg_lastseen_" + id, String(now));
    cache().put("sg_pseen_" + id, "1", 600);
  }

  try { tgPull(); } catch (e) {} // 텔레그램 새 메시지 확인 (8초에 한 번)
  const a = st.assign[id] || { rev: 0 };
  const out = { ok: true, name: scr.name, frame: scr.frame || "full", winsq: !!scr.winsq, rev: a.rev || 0, cmd: a.cmd || null, now: now };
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
        return m ? { id: m.id, name: m.name, type: m.type, url: m.url, sec: Number(it.sec) || 0, win: !!(m.win && m.type === "web") } : null;
      })
      .filter(Boolean),
  }));
  const layout = LAYOUT_ZONES[a.layout] ? a.layout : "full";
  return { layout: layout, zones: zones, items: zones[0].items, fit: a.fit === "cover" ? "cover" : "contain", sound: !!a.sound, off: !!a.off };
}

// ---------------------------------------------------------------------
//  드라이브 영상 중계
//   드라이브는 다른 사이트(송출 화면) 안의 영상 플레이어가 직접 받는 것을 막아요(403).
//   서버에서 받는 건 허용해서, 여기서 조각(6MB)씩 받아 송출 화면에 넘겨줍니다.
//   송출 화면은 조각을 모아 PC에 저장해 두고 그 파일로 틀어요. (처음 한 번만 받음)
//   미디어 목록에 등록된 드라이브 영상만 받을 수 있어요.
// ---------------------------------------------------------------------
const CHUNK_MAX = 8 * 1024 * 1024;

function driveIdOf(url) {
  const m = String(url).match(/(?:\/file\/d\/|[?&]id=|lh3\.googleusercontent\.com\/d\/)([A-Za-z0-9_-]{10,})/);
  return m ? m[1] : "";
}

function chunk(d) {
  const st = getState();
  const m = st.media.filter((x) => x.id === String(d.m || ""))[0];
  if (!m || m.type !== "video") return { ok: false, error: "nomedia" };
  const fid = m.drive || driveIdOf(m.url);
  if (!fid) return { ok: false, error: "notdrive" };
  const start = Math.max(0, Math.floor(Number(d.start) || 0));
  const len = Math.max(1, Math.min(CHUNK_MAX, Math.floor(Number(d.len) || CHUNK_MAX)));
  const url = "https://drive.usercontent.google.com/download?id=" + encodeURIComponent(fid) + "&export=download&confirm=t";
  const res = UrlFetchApp.fetch(url, { headers: { Range: "bytes=" + start + "-" + (start + len - 1) }, muteHttpExceptions: true, followRedirects: true });
  const code = res.getResponseCode();
  const h = res.getAllHeaders();
  const type = String(h["Content-Type"] || h["content-type"] || "");
  if ((code !== 206 && code !== 200) || /text\/html/i.test(type)) return { ok: false, error: "drive" + code };
  const range = String(h["Content-Range"] || h["content-range"] || "");
  const bytes = res.getContent();
  let total = Number((range.match(/\/(\d+)$/) || [])[1] || 0);
  if (!total && code === 200) total = bytes.length;
  return { ok: true, start: start, size: bytes.length, total: total, type: type, data: Utilities.base64Encode(bytes) };
}

// ---------------------------------------------------------------------
//  관리 페이지
// ---------------------------------------------------------------------
function adminState() {
  runDueSchedules();
  try { tgPull(); } catch (e) {}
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
  return { ok: true, screens: st.screens, media: st.media, assign: st.assign, seen: seen, now: Date.now(), maxUploadMb: MAX_UPLOAD_MB, maxBigMb: MAX_BIG_MB,
    tg: tgInfo(), schedules: st.schedules || [], slot: slotMedia(st) ? st.slot : "", agents: agentInfo(st), agentKey: agentKey(), qrdev: st.qrdev || {}, offQuiet: st.offQuiet || {}, bkAt: Number(props().getProperty("sg_bk_at") || 0), clock: Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd HH:mm"), tz: TIMEZONE };
}

function screenIds(st, d) {
  const all = st.screens.map((s) => s.id);
  return (Array.isArray(d.screens) ? d.screens : []).map(String).filter((id) => all.indexOf(id) >= 0);
}

function send(d) {
  const st = getState();
  const ids = screenIds(st, d);
  if (!ids.length) return { ok: false, error: "noscreen" };
  applyShow(st, ids, cleanShow(st, d));
  saveState(st);
  return adminState();
}

/** 보낼 내용 정리: { layout, zones, fit, sound, off } */
function cleanShow(st, d) {
  const mediaIds = st.media.map((m) => m.id);
  const cleanItems = (list) => (Array.isArray(list) ? list : [])
    .slice(0, 50)
    .map((it) => ({ m: String(it && it.m), sec: Math.max(0, Math.min(86400, Math.round(Number(it && it.sec) || 0))) }))
    .filter((it) => mediaIds.indexOf(it.m) >= 0);
  const layout = LAYOUT_ZONES[d.layout] ? d.layout : "full";
  const given = Array.isArray(d.zones) ? d.zones : [{ items: d.items }];
  const zones = [];
  for (let i = 0; i < LAYOUT_ZONES[layout]; i++) zones.push({ items: d.off ? [] : cleanItems((given[i] || {}).items) });
  return { layout: layout, zones: zones, fit: d.fit === "cover" ? "cover" : "contain", sound: !!d.sound, off: !!d.off };
}

function applyShow(st, ids, show) {
  const rev = nextRev(st);
  ids.forEach((id) => {
    const old = st.assign[id] || {};
    st.assign[id] = {
      layout: show.layout,
      zones: JSON.parse(JSON.stringify(show.zones)),
      fit: show.fit,
      sound: show.sound,
      off: show.off,
      rev: rev,
      cmd: old.cmd || null,
      at: Date.now(),
    };
  });
}

// ---------------------------------------------------------------------
//  예약: 정한 시각에 정한 화면으로 자동 송출
//   - 송출 화면이 5초마다 물어볼 때(또는 관리 페이지가 열려 있을 때) 1분에 한 번 확인합니다.
//   - PC가 꺼져 있다 켜져도 지난 24시간 안에 놓친 예약은 시간 순서대로 적용돼서, 지금 나와야 할 화면이 나옵니다.
//   - 예약 뒤에 관리 페이지에서 직접 송출하면 다음 예약 시각까지는 직접 보낸 내용이 유지됩니다.
//   - 끝나는 시각(end)이 있으면 그 시각에 예약 전에 나오던 화면으로 되돌립니다.
//     (그사이 직접 다른 걸 보낸 화면은 그대로 둡니다)
// ---------------------------------------------------------------------
function nowParts(msAgo) {
  const dt = new Date(Date.now() - (msAgo || 0));
  return {
    date: Utilities.formatDate(dt, TIMEZONE, "yyyy-MM-dd"),
    time: Utilities.formatDate(dt, TIMEZONE, "HH:mm"),
    dow: Number(Utilities.formatDate(dt, TIMEZONE, "u")) % 7, // 0=일 … 6=토
  };
}

/** 이 예약이 지금(now) 이전에 마지막으로 돌아왔어야 할 시각 "yyyy-MM-dd HH:mm" (24시간 안, 없으면 "") */
function lastOccurrence(sc, nowStr, time) {
  for (let k = 0; k <= 1; k++) {
    const p = nowParts(k * 86400000);
    const ok = sc.date ? sc.date === p.date : (sc.days || []).indexOf(p.dow) >= 0;
    const occ = p.date + " " + (time || sc.time);
    if (ok && occ <= nowStr) return occ;
  }
  return "";
}

function runDueSchedules() {
  const p = nowParts();
  const nowStr = p.date + " " + p.time;
  if (cache().get("sg_schedmin") === nowStr) return; // 1분에 한 번만
  cache().put("sg_schedmin", nowStr, 120);
  let st = getState();
  if (!(st.schedules || []).some((sc) => sc.on)) return;
  const due = dueList(st, nowStr);
  if (!due.length) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    cache().remove("sg_state");
    st = getState();
    const list = dueList(st, nowStr);
    list.forEach((x) => {
      if (x.end) { endSched(st, x.sc); x.sc.lastEnd = x.occ; }
      else { startSched(st, x.sc); x.sc.last = x.occ; }
    });
    if (list.length) saveState(st);
  } finally {
    lock.releaseLock();
  }
}

function dueList(st, nowStr) {
  const out = [];
  (st.schedules || []).filter((sc) => sc.on).forEach((sc) => {
    const occ = lastOccurrence(sc, nowStr);
    if (occ && occ > (sc.last || "") && occ >= (sc.from || "")) out.push({ sc: sc, occ: occ, end: false });
    if (sc.end) {
      const e = lastOccurrence(sc, nowStr, sc.end);
      if (e && e > (sc.lastEnd || "") && e >= (sc.from || "")) out.push({ sc: sc, occ: e, end: true });
    }
  });
  // 오래된 것부터 → 가장 최근 예약이 마지막에 덮어씀. 같은 시각이면 끝나는 예약 먼저
  return out.sort((a, b) => (a.occ < b.occ ? -1 : a.occ > b.occ ? 1 : (b.end ? 1 : 0) - (a.end ? 1 : 0)));
}

/** 화면에 지금 나오는 내용 (끝나는 시각에 되돌릴 용도) */
function snapShow(a) {
  a = a || {};
  return { layout: LAYOUT_ZONES[a.layout] ? a.layout : "full", zones: JSON.parse(JSON.stringify(zonesOf(a))), fit: a.fit === "cover" ? "cover" : "contain", sound: !!a.sound, off: !!a.off };
}

/** 예약 시작: 끝나는 시각이 있으면 원래 화면을 기억해 두고 송출 */
function startSched(st, sc) {
  const ids = screenIds(st, { screens: sc.screens });
  if (!ids.length) return;
  if (sc.end) {
    sc.prev = sc.prev || {};
    sc.revs = sc.revs || {};
    ids.forEach((id) => {
      const a = st.assign[id];
      const mine = a && sc.revs[id] && a.rev === sc.revs[id]; // 이미 이 예약 내용이 나오는 중이면 원래 화면을 덮어쓰지 않음
      if (!mine) sc.prev[id] = snapShow(a);
    });
  }
  applyShow(st, ids, sc.show);
  if (sc.end) ids.forEach((id) => (sc.revs[id] = st.assign[id].rev));
}

/** 예약 끝: 아직 이 예약 내용이 나오는 화면만 원래대로 */
function endSched(st, sc) {
  const revs = sc.revs || {}, prev = sc.prev || {};
  Object.keys(revs).forEach((id) => {
    const a = st.assign[id];
    if (a && a.rev === revs[id] && prev[id]) applyShow(st, [id], prev[id]);
  });
  sc.revs = {};
  sc.prev = {};
}

function saveSchedule(d) {
  const st = getState();
  st.schedules = st.schedules || [];
  const ids = screenIds(st, d);
  if (!ids.length) return { ok: false, error: "noscreen" };
  const time = String(d.time || "");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { ok: false, error: "time" };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "")) ? String(d.date) : "";
  const days = date ? [] : (Array.isArray(d.days) ? d.days : []).map(Number).filter((x, i, a) => x >= 0 && x <= 6 && a.indexOf(x) === i).sort();
  if (!date && !days.length) return { ok: false, error: "days" };
  const end = String(d.end || "");
  if (end && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(end) || end <= time)) return { ok: false, error: "end" };
  const show = cleanShow(st, d);
  if (!show.off && !show.zones.some((z) => z.items.length)) return { ok: false, error: "empty" };
  const p = nowParts();
  let sc = st.schedules.filter((x) => x.id === String(d.id || ""))[0];
  if (!sc) {
    if (st.schedules.length >= MAX_SCHEDULES) return { ok: false, error: "full" };
    sc = { id: newId("r", st.schedules) };
    st.schedules.push(sc);
  }
  Object.assign(sc, {
    name: safe(d.name, 40),
    screens: ids,
    time: time,
    end: end,
    days: days,
    date: date,
    show: show,
    on: d.on !== false,
    from: p.date + " " + p.time, // 저장한 뒤부터 돌아오는 시각만 (저장하자마자 지난 시각이 적용되지 않게)
    last: "",
    lastEnd: "",
  });
  // 끝나는 시각이 있고 지금이 그 시간 안이면 바로 시작 (예: 10시에 "09:00~14:00" 저장 → 곧바로 적용)
  const today = date ? date === p.date : days.indexOf(p.dow) >= 0;
  const inWin = !!end && sc.on && today && time <= p.time && p.time < end;
  if (inWin) sc.from = p.date + " " + time;
  else endSched(st, sc); // 진행 중이던 예약을 끄거나 시간 밖으로 고치면 원래 화면으로
  cache().remove("sg_schedmin"); // 다음 확인 때 바로 반영
  st.schedules.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  saveState(st);
  return adminState();
}

function deleteSchedule(d) {
  const st = getState();
  const sc = (st.schedules || []).filter((x) => x.id === String(d.id))[0];
  if (sc) endSched(st, sc); // 진행 중이던 예약이면 원래 화면으로
  st.schedules = (st.schedules || []).filter((x) => x.id !== String(d.id));
  saveState(st);
  return adminState();
}

/** 예약 내용을 지금 바로 송출 (미리 확인용) */
function runSchedule(d) {
  const st = getState();
  const sc = (st.schedules || []).filter((x) => x.id === String(d.id))[0];
  if (!sc) return { ok: false, error: "nosched" };
  const ids = screenIds(st, { screens: sc.screens });
  if (!ids.length) return { ok: false, error: "noscreen" };
  startSched(st, sc);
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
    const row = { id: id, name: name, frame: FRAMES.indexOf(s && s.frame) > 0 ? s.frame : "full" };
    if (s && s.noalert) row.noalert = true; // PC 꺼짐 알림 안 받음
    if (s && s.winsq) row.winsq = true; // 별도 창(로그인 사이트)을 모니터 가운데 정사각형으로 (세로형 모니터)
    screens.push(row);
  });
  if (!screens.length) return { ok: false, error: "empty" };
  if (d.quiet) {
    const hm = (x) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(x || "")) ? String(x) : "");
    st.offQuiet = { from: hm(d.quiet.from), to: hm(d.quiet.to) };
  }
  Object.keys(st.assign).forEach((id) => {
    if (!used[id]) delete st.assign[id];
  });
  st.screens = screens;
  Object.keys(st.qrdev || {}).forEach((id) => { if (!used[id]) delete st.qrdev[id]; });
  (st.schedules || []).forEach((sc) => (sc.screens = sc.screens.filter((id) => used[id])));
  saveState(st);
  return adminState();
}

function cleanMedia(d) {
  const type = MEDIA_TYPES.indexOf(d.type) >= 0 ? d.type : "";
  const url = String(d.url || "").trim().slice(0, 1000);
  const name = safe(d.name, 60) || "이름 없음";
  if (!type) return { error: "type" };
  if (!/^https:\/\/[^\s"'<>]+$/.test(url)) return { error: "url" };
  const out = { type: type, url: url, name: name };
  if (type === "web" && d.win) out.win = true; // 별도 창으로 열기 (로그인이 필요한 사이트)
  return out;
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
  const c = cleanMedia({ type: d.type || m.type, url: d.url || m.url, name: d.name || m.name, win: d.win === undefined ? m.win : d.win });
  if (c.error) return { ok: false, error: c.error };
  const changed = c.url !== m.url || c.type !== m.type || c.name !== m.name || !!c.win !== !!m.win;
  delete m.win;
  Object.assign(m, c);
  if (changed) bumpUsing(st, m.id);
  saveState(st);
  return adminState();
}

/** 미디어 › 안 쓰는 미디어 정리: 여러 개 한 번에 지움 */
function deleteMedias(d) {
  const ids = (Array.isArray(d.ids) ? d.ids : []).slice(0, 200).map(String);
  ids.forEach((id) => deleteMedia({ id: id }));
  return Object.assign(adminState(), { deleted: ids.length });
}
function deleteMedia(d) {
  const st = getState();
  const id = String(d.id);
  const m = st.media.filter((x) => x.id === id)[0];
  if (!m) return adminState();
  st.media = st.media.filter((x) => x.id !== id);
  if (st.slot === id) delete st.slot;
  bumpUsing(st, id);
  Object.keys(st.assign).forEach((k) => {
    const a = st.assign[k];
    a.zones = zonesOf(a).map((z) => ({ items: (z.items || []).filter((it) => it.m !== id) }));
    delete a.items;
  });
  (st.schedules || []).forEach((sc) => {
    sc.show.zones = sc.show.zones.map((z) => ({ items: z.items.filter((it) => it.m !== id) }));
  });
  if (m.drive) {
    try { DriveApp.getFileById(m.drive).setTrashed(true); } catch (e) {}
  }
  saveState(st);
  return adminState();
}

/** 미디어 내용을 새 파일로 바꿈. 미디어 id 가 그대로라 틀고 있는 화면·예약에 자동 반영 (예: 매주 바뀌는 QR) */
function replaceInto(st, m, type, url, drive) {
  const oldDrive = m.drive;
  m.type = type;
  m.url = url;
  m.at = Date.now();
  if (drive) m.drive = drive; else delete m.drive;
  delete m.win;
  bumpUsing(st, m.id);
  if (oldDrive && oldDrive !== drive && !st.media.some((x) => x.drive === oldDrive)) {
    try { DriveApp.getFileById(oldDrive).setTrashed(true); } catch (e) {} // 예전 파일은 휴지통으로
  }
}
/** 이 미디어를 쓰는 화면 수·예약 수 */
function usageOf(st, id) {
  const has = (zones) => (zones || []).some((z) => (z.items || []).some((it) => it.m === id));
  return {
    screens: st.screens.filter((s) => has(zonesOf(st.assign[s.id] || {}))).length,
    schedules: (st.schedules || []).filter((sc) => has(sc.show && sc.show.zones)).length,
  };
}
function replaceMedia(id, type, url, drive) {
  const st = getState();
  const m = st.media.filter((x) => x.id === String(id))[0];
  if (!m) return addMedia({ name: "교체된 파일", type: type, url: url, drive: drive });
  replaceInto(st, m, type, url, drive);
  saveState(st);
  return Object.assign(adminState(), { added: m.id, replaced: m.id, usage: usageOf(st, m.id) });
}
/** 방금 올린 미디어(src)의 파일을 기존 미디어(dst)에 넣고, src 는 목록에서 뺌 */
function moveInto(srcId, dstId) {
  const st = getState();
  const src = st.media.filter((x) => x.id === String(srcId))[0];
  const dst = st.media.filter((x) => x.id === String(dstId))[0];
  if (!src || !dst || src === dst) return { ok: false, error: "nomedia" };
  st.media = st.media.filter((x) => x !== src);
  if (st.slot === src.id) st.slot = dst.id;
  replaceInto(st, dst, src.type, src.url, src.drive);
  saveState(st);
  return Object.assign(adminState(), { replaced: dst.id, usage: usageOf(st, dst.id) });
}

/** "QR 자리": 새 사진을 올릴 때 한 번에 바꿀 수 있게 정해 둔 이미지 미디어 (예: 매번 바뀌는 QR) */
function slotMedia(st) {
  return st.slot ? st.media.filter((x) => x.id === st.slot && x.type === "image")[0] || null : null;
}
function setSlot(d) {
  const st = getState();
  const id = String(d.id || "");
  if (id && !st.media.some((x) => x.id === id && x.type === "image")) return { ok: false, error: "nomedia" };
  if (id) st.slot = id; else delete st.slot;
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
  return saveFile(bytes, mime, type, safe(d.name, 100) || "파일", d.replace);
}

// ---------------------------------------------------------------------
//  큰 파일 올리기: 서버가 드라이브에 "이어 올리기(resumable)" 자리를 만들고
//   1) 브라우저가 그 자리로 직접 올림 (빠름, 관리 페이지 주소를 Origin 으로 등록해서 허용)
//   2) 브라우저가 직접 못 보내면 8MB씩 서버를 거쳐 이어 붙임 (느리지만 확실)
// ---------------------------------------------------------------------
function hdr(res, name) {
  const h = res.getAllHeaders();
  for (const k in h) if (k.toLowerCase() === name) return String(h[k]);
  return "";
}
function upStart(d) {
  const mime = String(d.mime || "");
  const type = /^image\//.test(mime) ? "image" : /^video\//.test(mime) ? "video" : "";
  const size = Math.floor(Number(d.size) || 0);
  if (!type) return { ok: false, error: "type" };
  if (size <= 0 || size > MAX_BIG_MB * 1024 * 1024) return { ok: false, error: "big" };
  const name = safe(d.name, 100) || "파일";
  const headers = { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "X-Upload-Content-Type": mime, "X-Upload-Content-Length": String(size) };
  const origin = String(d.origin || "");
  if (/^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(origin)) headers.Origin = origin; // 이 주소의 브라우저가 직접 올릴 수 있게
  const res = UrlFetchApp.fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id", {
    method: "post", contentType: "application/json; charset=UTF-8",
    headers: headers,
    payload: JSON.stringify({ name: name, parents: [getFolder().getId()] }), muteHttpExceptions: true,
  });
  const uri = hdr(res, "location");
  if (res.getResponseCode() !== 200 || !uri) return { ok: false, error: "upfail: " + res.getResponseCode() };
  const id = Utilities.getUuid();
  cache().put("sg_up_" + id, JSON.stringify({ uri: uri, size: size, mime: mime, type: type, name: name, replace: safe(d.replace, 20) }), 21600);
  // uri: 이 파일 하나만 올릴 수 있는 자리 (드라이브의 다른 파일엔 접근 못 함, 1주일 뒤 만료)
  return { ok: true, id: id, chunk: UP_CHUNK, uri: uri };
}
function upChunk(d) {
  const v = cache().get("sg_up_" + String(d.id || ""));
  if (!v) return { ok: false, error: "upgone" };
  const up = JSON.parse(v);
  if (d.probe) {
    // 연결이 끊겼을 때: 드라이브가 어디까지 받았는지 물어봄
    const pr = UrlFetchApp.fetch(up.uri, { method: "put", payload: "", muteHttpExceptions: true, headers: { "Content-Range": "bytes */" + up.size } });
    if (pr.getResponseCode() === 308) {
      const m = /bytes=0-(\d+)/.exec(hdr(pr, "range"));
      return { ok: true, next: m ? Number(m[1]) + 1 : 0 };
    }
    if (pr.getResponseCode() !== 200 && pr.getResponseCode() !== 201) return { ok: false, error: "upfail: " + pr.getResponseCode() };
    return upDone(up, d.id, JSON.parse(pr.getContentText()).id); // 사실 다 받았음
  }
  const start = Math.floor(Number(d.start) || 0);
  const bytes = Utilities.base64Decode(String(d.data || ""));
  if (!bytes.length || start + bytes.length > up.size) return { ok: false, error: "bad" };
  const res = UrlFetchApp.fetch(up.uri, {
    method: "put", contentType: up.mime, payload: bytes, muteHttpExceptions: true,
    headers: { "Content-Range": "bytes " + start + "-" + (start + bytes.length - 1) + "/" + up.size },
  });
  const code = res.getResponseCode();
  if (code === 308) {
    const m = /bytes=0-(\d+)/.exec(hdr(res, "range"));
    return { ok: true, next: m ? Number(m[1]) + 1 : 0 };
  }
  if (code !== 200 && code !== 201) return { ok: false, error: "upfail: " + code };
  return upDone(up, d.id, JSON.parse(res.getContentText()).id);
}
function upDone(up, id, fid) {
  cache().remove("sg_up_" + id);
  DriveApp.getFileById(fid).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  if (up.replace) return withLock(() => replaceMedia(up.replace, up.type, driveUrl(up.type, fid), fid));
  return withLock(() => addMedia({ name: up.name.replace(/\.[^.]+$/, ""), type: up.type, url: driveUrl(up.type, fid), drive: fid }));
}
function driveUrl(type, fid) {
  return type === "image"
    ? "https://lh3.googleusercontent.com/d/" + fid
    : "https://drive.usercontent.google.com/download?id=" + fid + "&export=download&confirm=t";
}

/** 파일을 드라이브 "사이니지 미디어" 폴더에 저장하고 미디어로 등록 */
function saveFile(bytes, mime, type, name, replaceId) {
  const file = getFolder().createFile(Utilities.newBlob(bytes, mime, name));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const fid = file.getId();
  if (replaceId) return withLock(() => replaceMedia(replaceId, type, driveUrl(type, fid), fid));
  return withLock(() => addMedia({ name: name.replace(/\.[^.]+$/, ""), type: type, url: driveUrl(type, fid), drive: fid }));
}

// ---------------------------------------------------------------------
//  백업·되살리기
//   - 설정 전체(화면·미디어 목록·예약·QR 단말)를 바뀌었을 때만 1시간마다 드라이브 "사이니지 미디어/백업" 폴더에 저장 (14일 보관)
//   - 관리 페이지 › 화면 관리 › [백업에서 되살리기]
//   - 미디어 › [드라이브에서 되살리기]: 목록에 없는 드라이브 파일을 미디어로 다시 넣음
// ---------------------------------------------------------------------
const BACKUP_DAYS = 14;
function backupFolder() {
  const root = getFolder();
  const it = root.getFoldersByName("백업");
  return it.hasNext() ? it.next() : root.createFolder("백업");
}
function backupState(force) {
  const p = props(), c = cache();
  if (!force && c.get("sg_bk_wait")) return { ok: true, skipped: true };
  c.put("sg_bk_wait", "1", 3600);
  const st = getState();
  if (!force && p.getProperty("sg_bk_rev") === String(st.rev)) return { ok: true, skipped: true };
  if (!st.media.length && !(st.schedules || []).length) return { ok: true, skipped: true }; // 빈 설정은 백업하지 않음
  const f = backupFolder();
  const name = "signage-backup-" + Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd_HH-mm") + ".json";
  f.createFile(name, JSON.stringify(st), "application/json");
  p.setProperty("sg_bk_rev", String(st.rev));
  p.setProperty("sg_bk_at", String(Date.now()));
  const old = Date.now() - BACKUP_DAYS * 86400000;
  const files = f.getFiles();
  while (files.hasNext()) { const x = files.next(); if (x.getDateCreated().getTime() < old) x.setTrashed(true); }
  return { ok: true, name: name };
}
function listBackups() {
  const out = [];
  const files = backupFolder().getFiles();
  while (files.hasNext()) {
    const x = files.next();
    if (/^signage-backup-.*\.json$/.test(x.getName())) out.push({ id: x.getId(), name: x.getName(), t: x.getDateCreated().getTime(), size: x.getSize() });
  }
  out.sort((a, b) => b.t - a.t);
  return { ok: true, backups: out.slice(0, 80) };
}
function restoreBackup(d) {
  const files = backupFolder().getFiles();
  let file = null;
  while (files.hasNext()) { const x = files.next(); if (x.getId() === String(d.id || "")) { file = x; break; } }
  if (!file) return { ok: false, error: "nobackup" };
  let b;
  try { b = JSON.parse(file.getBlob().getDataAsString()); } catch (e) { return { ok: false, error: "badbackup" }; }
  if (!b || !Array.isArray(b.screens) || !Array.isArray(b.media) || !b.screens.length) return { ok: false, error: "badbackup" };
  const cur = getState();
  b.rev = Math.max(Number(cur.rev) || 1, Number(b.rev) || 1) + 1;
  b.assign = b.assign || {};
  Object.keys(b.assign).forEach((k) => (b.assign[k].rev = nextRev(b))); // 송출 화면이 새 내용으로 다시 불러오게
  saveState(b);
  return Object.assign(adminState(), { restored: file.getName() });
}
function recoverDrive() {
  const st = getState();
  const have = {};
  st.media.forEach((m) => { if (m.drive) have[m.drive] = 1; });
  const add = [];
  const it = getFolder().getFiles();
  while (it.hasNext()) {
    const f = it.next();
    try { if (f.isTrashed()) continue; } catch (e) {}
    const id = f.getId();
    if (have[id]) continue;
    const mime = String(f.getMimeType() || "");
    const type = /^image\//.test(mime) ? "image" : /^video\//.test(mime) ? "video" : "";
    if (!type) continue;
    add.push({ id: id, type: type, name: String(f.getName()).replace(/\.[^.]+$/, ""), at: f.getDateCreated().getTime() });
  }
  let n = 0;
  add.sort((a, b) => b.at - a.at).forEach((x) => {
    if (st.media.length >= 300) return;
    st.media.push({ id: newId("m", st.media), type: x.type, url: driveUrl(x.type, x.id), name: safe(x.name, 60) || "파일", drive: x.id, at: x.at });
    n++;
  });
  st.media.sort((a, b) => (b.at || 0) - (a.at || 0));
  if (n) saveState(st);
  return Object.assign(adminState(), { recovered: n });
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

// =====================================================================
//  사이트 로그인 원격 (PC 프로그램 signage/agent.ps1)
//   - 각 PC의 프로그램이 이 서버에 10초마다 상태(지금 연 사이트, 로그인 필요 여부, 만료 예상)를 알려요.
//   - 관리 페이지에서 [원격 로그인]을 열면 그동안 PC가 크롬 화면을 계속 보내고,
//     관리 페이지에서 누른 곳·입력한 글자를 받아 그 PC 크롬에 그대로 넣어요.
//   - 입력한 글자(비밀번호, 인증번호)는 서버 캐시에 잠깐만 있다가 PC가 가져가면 바로 지워져요.
// =====================================================================
const AGENT_EVERY_SEC = 10;
const RC_IDLE_SEC = 60; // 관리 페이지가 이 시간 동안 안 보면 원격 화면 보내기를 멈춤
const RC_PART = 90000; // 캐시 한 칸 크기 (100KB 제한)

function agentKey() {
  let k = props().getProperty("ag_key");
  if (!k) { k = Utilities.getUuid().replace(/-/g, ""); props().setProperty("ag_key", k); }
  return k;
}
function agentInfo(st) {
  const got = cache().getAll(st.screens.map((x) => "ag_" + x.id));
  const out = {};
  st.screens.forEach((x) => {
    const v = got["ag_" + x.id];
    if (v) try { out[x.id] = JSON.parse(v); } catch (e) {}
    const pr = props().getProperty("prep_res_" + x.id);
    if (out[x.id] && pr) try { out[x.id].prepRes = JSON.parse(pr); } catch (e) {}
  });
  return out;
}

function agentPoll(d) {
  const sid = String(d.screen || "");
  const st = getState();
  const scr = st.screens.filter((x) => x.id === sid)[0];
  if (!scr || String(d.key || "") !== agentKey()) return { ok: false, error: "agentkey" };
  const c = cache();
  const s = d.st || {};
  const info = { t: Date.now(), site: !!s.site, url: safe(s.url, 300), title: safe(s.title, 100), need: !!s.need,
    exp: Number(s.exp) || 0, ver: safe(s.ver, 20), made: !!s.made, cred: !!s.cred, auto: safe(s.auto, 20),
    devices: Array.isArray(s.devices) ? s.devices.slice(0, 30).map((x) => safe(x, 40)).filter(String) : undefined, prep: !!s.prep,
    qr: s.qr === true ? true : s.qr === false ? false : undefined };
  const prep = prepFor(st, sid);
  if (info.prep && prep) info.prepAt = prep.occ.slice(11);
  const prevRaw = c.get("ag_" + sid);
  const prev = prevRaw ? JSON.parse(prevRaw) : {};
  if (!info.devices && prev.devices) info.devices = prev.devices; // 목록 화면을 벗어나도 단말 이름은 기억
  if (d.thumb && d.thumb.img && String(d.thumb.img).length < 95000) {
    // 카드에 보여 줄 실제 PC 화면 (작은 사진, 1분마다)
    c.put("th_" + sid, JSON.stringify({ img: String(d.thumb.img), t: Date.now() }), 900);
    info.th = Date.now();
  } else if (prev.th) info.th = prev.th;
  c.put("ag_" + sid, JSON.stringify(info), 21600);
  agentNotify(scr, info);
  prepResult(scr, s.prepRes);
  qrWatch(scr, info);
  const otpGo = otpTurn(scr, info, prev);
  const on = !!c.get("rc_on_" + sid);
  if (on && d.shot && d.shot.img) {
    const img = String(d.shot.img);
    const parts = {};
    let n = 0;
    for (let i = 0; i < img.length; i += RC_PART) parts["rc_f_" + sid + "_" + n++] = img.slice(i, i + RC_PART);
    parts["rc_m_" + sid] = JSON.stringify({ seq: Date.now(), n: n, w: Number(d.shot.w) || 0, h: Number(d.shot.h) || 0 });
    c.putAll(parts, 120);
  }
  let inputs = [];
  {
    const v = c.get("rc_in_" + sid);
    if (v) {
      const lock = LockService.getScriptLock();
      if (lock.tryLock(5000)) {
        try { inputs = JSON.parse(c.get("rc_in_" + sid) || "[]"); c.remove("rc_in_" + sid); } catch (e) {} finally { lock.releaseLock(); }
      }
    }
  }
  return { ok: true, on: on, inputs: inputs, every: AGENT_EVERY_SEC, otpGo: otpGo, device: (st.qrdev || {})[sid] || "",
    prep: prep ? prep.url : "", prepKey: prep ? prep.occ : "" };
}

/**
 * 미리 로그인이 어떻게 끝났는지 기억해서 카드에 보여 주고, 못 끝냈으면 텔레그램으로 알림.
 * ok 로그인됨 · already 이미 로그인돼 있었음 · fail 자동 로그인 실패 · manual 자동 로그인 정보 없음
 * open 예약 시각까지 못 끝냄 · timeout 40분 안에 못 끝냄 · end/gone 중간에 멈춤
 */
const PREP_BAD = { fail: "자동 로그인이 안 됐어요", manual: "이 PC에 자동 로그인 정보가 없어요", open: "예약 시각까지 못 끝냈어요",
  timeout: "시간 안에 못 끝냈어요", end: "중간에 멈췄어요", gone: "로그인 탭이 닫혔어요" };
const PREP_STAGE = { login: "아이디·비밀번호 단계", method: "인증번호 받기 단계", otp: "인증번호 넣기 단계", list: "단말 고르기 단계" };
const PREP_WAIT = { "login-turn": "다른 PC 로그인을 기다리다", "otp-turn": "다른 PC 로그인을 기다리다" };
function prepResult(scr, r) {
  if (!r || !r.key || !r.res) return;
  const pr = { occ: safe(r.key, 20), res: safe(r.res, 12), stage: safe(r.stage, 12), auto: safe(r.auto, 20) };
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(pr.occ)) return;
  const p = props(), k = "prep_res_" + scr.id;
  let old = null;
  try { old = JSON.parse(p.getProperty(k) || "null"); } catch (e) {}
  if (old && old.occ === pr.occ && old.res === pr.res) return;
  pr.t = Date.now();
  p.setProperty(k, JSON.stringify(pr));
  if (!PREP_BAD[pr.res]) return;
  p.deleteProperty("ag_need_" + scr.id); // 예약 시각에 다시 로그인할 때 알림이 다시 오도록
  if (!tgToken()) return;
  const at = pr.occ.slice(11);
  tgBroadcast("⚠ " + scr.name + " PC: " + at + " 예약 전 미리 로그인을 끝내지 못했어요 — " + PREP_BAD[pr.res] + (PREP_WAIT[pr.auto] ? " (" + PREP_WAIT[pr.auto] + " 멈춤)" : PREP_STAGE[pr.stage] ? " (" + PREP_STAGE[pr.stage] + "에서 멈춤)" : "") + ".\n" +
    (pr.res === "open" ? "지금 송출 창에서 이어서 로그인해요. 인증번호를 물어보면 숫자만 보내 주세요."
      : "아래 [원격 로그인]으로 마무리하거나, " + at + "에 다시 로그인할 때 인증번호를 물어보면 숫자만 보내 주세요."),
    [[{ text: "🔑 원격 로그인", web_app: { url: ADMIN_PAGE + "?rc=" + scr.id } }]]);
}

/**
 * 미리 로그인: 이 화면에 PREP_MIN 분 안에 시작하는 예약이 있고 그 예약에 별도 창(로그인 사이트)이 있으면
 * 그 주소를 도우미에게 알려 줌. 도우미는 보이지 않는 뒤쪽 탭에서 미리 로그인해 두고, 예약 시각엔 QR이 바로 뜸.
 */
const PREP_MIN = 30;
function prepFor(st, sid, mins) {
  const p = nowParts(), f = nowParts(-(mins || PREP_MIN) * 60000);
  const nowStr = p.date + " " + p.time, futStr = f.date + " " + f.time;
  const byId = {};
  st.media.forEach((m) => (byId[m.id] = m));
  const winUrls = (a) => zonesOf(a || {}).reduce((acc, z) => acc.concat(z.items || []), [])
    .map((it) => byId[it.m]).filter((m) => m && m.win && m.type === "web").map((m) => m.url);
  const showing = st.assign[sid] && !st.assign[sid].off ? winUrls(st.assign[sid]) : [];
  let best = null;
  (st.schedules || []).filter((sc) => sc.on && (sc.screens || []).indexOf(sid) >= 0 && sc.show && !sc.show.off).forEach((sc) => {
    [p, f].forEach((q) => {
      const ok = sc.date ? sc.date === q.date : (sc.days || []).indexOf(q.dow) >= 0;
      const occ = q.date + " " + sc.time;
      if (!ok || occ <= nowStr || occ > futStr) return;
      const url = winUrls(sc.show).filter((u) => showing.indexOf(u) < 0)[0];
      if (url && (!best || occ < best.occ)) best = { occ: occ, url: url };
    });
  });
  return best;
}

/**
 * QR이 끊겼는지 지켜봄: QR 단말이 정해진 PC가 로그인된 사이트 창을 띄우고 있는데 QR(정사각형 그림)이
 * 2분 넘게 안 보이면 텔레그램으로 그 화면 사진과 [새로고침]·[원격 로그인] 버튼을 보냄. 다시 보이면 알려 줌.
 * (도우미가 먼저 한 번 스스로 새로 고침해 봄)
 */
const QR_GONE_SEC = 120;
function qrWatch(scr, info) {
  const st = getState();
  if (!tgToken() || !(st.qrdev || {})[scr.id]) return;
  const c = cache(), p = props();
  const kAt = "qr_gone_" + scr.id, kSent = "qr_alert_" + scr.id;
  const watching = info.site && !info.need && !info.prep && (!info.auto || info.auto === "qr");
  if (!watching || info.qr !== false) {
    c.remove(kAt);
    if (p.getProperty(kSent) && watching && info.qr === true) {
      p.deleteProperty(kSent);
      tgBroadcast("✅ " + scr.name + " PC: QR이 다시 보여요.");
    } else if (p.getProperty(kSent) && !info.site) p.deleteProperty(kSent); // 창이 닫힘 (예약 끝)
    return;
  }
  const since = Number(c.get(kAt) || 0);
  if (!since) { c.put(kAt, String(Date.now()), 3600); return; }
  if (Date.now() - since < QR_GONE_SEC * 1000 || p.getProperty(kSent)) return;
  p.setProperty(kSent, "1");
  const kb = [[{ text: "🔄 새로고침", callback_data: "qrl|" + scr.id }, { text: "🔑 원격 로그인", web_app: { url: ADMIN_PAGE + "?rc=" + scr.id } }]];
  const text = "⚠ " + scr.name + " PC: QR이 2분 넘게 안 보여요.\n아래 화면을 확인하고 [🔄 새로고침]을 누르거나, 로그인이 풀렸으면 [🔑 원격 로그인]으로 다시 로그인하세요.";
  const th = c.get("th_" + scr.id);
  Object.keys(tgUsers()).forEach((uid) => {
    try {
      if (th) tgPhoto(uid, JSON.parse(th).img, text, kb);
      else tgSend(uid, text, kb);
    } catch (e) {}
  });
}
/** 사진(base64 jpeg)과 설명을 텔레그램으로 */
function tgPhoto(chat, b64, caption, kb) {
  const payload = { chat_id: String(chat), caption: caption, photo: Utilities.newBlob(Utilities.base64Decode(b64), "image/jpeg", "screen.jpg") };
  if (kb) payload.reply_markup = JSON.stringify({ inline_keyboard: kb });
  const r = UrlFetchApp.fetch("https://api.telegram.org/bot" + tgToken() + "/sendPhoto", { method: "post", payload: payload, muteHttpExceptions: true });
  try { return JSON.parse(r.getContentText()); } catch (e) { return { ok: false }; }
}
/** 관리 페이지 › 카드에 보여 줄 실제 PC 화면 */
function agentThumbs(d) {
  const ids = (Array.isArray(d.screens) ? d.screens : []).slice(0, 30).map(String);
  const out = {};
  ids.forEach((id) => { const v = cache().get("th_" + id); if (v) out[id] = JSON.parse(v); });
  return { ok: true, thumbs: out };
}

/** 관리 페이지 › 화면별 QR 단말 이름 (QR 사이트 목록에서 이 PC가 [QR 송출]을 누를 줄) */
function setQrDevice(d) {
  const st = getState();
  const sid = String(d.screen || "");
  if (!st.screens.some((x) => x.id === sid)) return { ok: false, error: "noscreen" };
  st.qrdev = st.qrdev || {};
  const name = safe(d.device, 40);
  if (name) st.qrdev[sid] = name; else delete st.qrdev[sid];
  saveState(st);
  return adminState();
}

/** 도우미에게 보낼 것을 줄에 넣음 (원격 입력, 텔레그램 인증번호, 자동 로그인 정보) */
function agentQueue(sid, ev) {
  const c = cache();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return false;
  try {
    const q = JSON.parse(c.get("rc_in_" + sid) || "[]");
    q.push(ev);
    c.put("rc_in_" + sid, JSON.stringify(q.slice(-30)), 60); // 비밀번호·인증번호가 있을 수 있어 짧게만 둠
  } finally { lock.releaseLock(); }
  return true;
}
/** 관리 페이지 › 자동 로그인 정보 저장/지우기 (PC 안에만 Windows 암호화로 저장, 서버에는 남기지 않음) */
function agentSend(d) {
  const st = getState();
  const ids = (Array.isArray(d.screens) ? d.screens : []).map(String).filter((id) => st.screens.some((x) => x.id === id));
  const e = d.ev || {};
  let ev = null;
  if (e.type === "cred" && e.u && e.p) ev = { type: "cred", u: String(e.u).slice(0, 100), p: String(e.p).slice(0, 100) };
  else if (e.type === "credClear") ev = { type: "credClear" };
  else if (e.type === "otpResend") ev = { type: "otpResend" };
  if (!ids.length || !ev) return { ok: false, error: "bad" };
  ids.forEach((id) => agentQueue(id, ev));
  return { ok: true, n: ids.length };
}

/** 같은 휴대폰으로 인증 문자가 오니, 인증번호 요청은 PC 한 대씩 차례로 */
const OTP_SEC = 600;
// 여러 PC가 동시에 인증번호를 기다리면 이 순서로 (화면 ID: 관리 페이지 › 화면 관리). 없는 화면은 그 뒤에 화면 관리 순서로
// s1 단봉성전 광고판 → s4 홍보관 광고판 → s2 단봉성전 방송실 → s3 단봉성전 로비
const OTP_ORDER = ["s1", "s4", "s2", "s3"];
const OTP_SETTLE_MS = 10 * 1000;
const OTP_GAP_MS = 70 * 1000; // 사이트가 1분 안에 다시 요청하면 막아서, PC 사이 요청 간격을 70초 이상 둠
/** 지금 차례를 기다리는 PC들 (30초 안에 "기다려요"라고 알린 PC) */
function otpWaiting(sid, waiting) {
  const c = cache();
  let w = {};
  try { w = JSON.parse(c.get("otp_waiting") || "{}"); } catch (e) {}
  const now = Date.now();
  // [처음 기다리기 시작한 때, 마지막으로 물은 때]
  Object.keys(w).forEach((k) => { if (typeof w[k] === "number") w[k] = [w[k], w[k]]; if (now - w[k][1] > 30000) delete w[k]; });
  if (waiting) w[sid] = [w[sid] ? w[sid][0] : now, now]; else delete w[sid];
  c.put("otp_waiting", JSON.stringify(w), 600);
  return w;
}
function otpTurn(scr, info, prev) {
  const c = cache();
  const sid = scr.id;
  const turn = c.get("otp_turn");
  // 로그인 차례: 한 PC가 아이디·비밀번호부터 인증번호까지 다 마쳐야 다음 PC가 시작 (같은 계정이 동시에 로그인하지 않게)
  const asking = info.auto === "otp-turn" || info.auto === "login-turn";
  const waiting = otpWaiting(sid, asking);
  const holding = /^otp/.test(info.auto) || info.auto === "login-turn" || info.auto === "login-sent";
  if (turn === sid && !holding) {
    c.remove("otp_turn"); // 로그인을 마침 (또는 실패) → 다음 PC 차례 ("다시 로그인됐어요" 알림은 agentNotify 가 보냄)
    return false;
  }
  if (asking && (!turn || turn === sid)) {
    if (turn !== sid && Date.now() - Number(c.get("otp_last") || 0) < OTP_GAP_MS) return false; // 앞 요청과 70초 띄우기
    if (turn !== sid) {
      // 막 기다리기 시작했으면 다른 PC들도 줄을 설 수 있게 잠깐 기다림 (먼저 물은 PC가 아니라 순서대로)
      if (Date.now() - waiting[sid][0] < OTP_SETTLE_MS) return false;
      // 여러 PC가 같이 기다리면 OTP_ORDER 순서로 (없는 화면은 화면 관리 순서로 그 뒤에)
      const order = OTP_ORDER.concat(getState().screens.map((x) => x.id).filter((id) => OTP_ORDER.indexOf(id) < 0));
      const first = Object.keys(waiting).sort((a, b) => order.indexOf(a) - order.indexOf(b))[0];
      if (first && first !== sid) return false;
    }
    c.put("otp_turn", sid, OTP_SEC + 60);
    return true;
  }
  if (turn === sid) {
    if (info.auto === "otp-wait" && prev.auto !== "otp-wait" && prev.auto !== "otp-bad") {
      c.put("otp_last", String(Date.now()), 3600); // 방금 인증번호를 요청함
      tgBroadcast("📩 " + scr.name + " PC가 인증번호를 요청했어요.\n방금 온 문자의 숫자만 이 채팅에 보내 주세요. (10분 안에)",
        [[{ text: "🔁 인증번호 다시 받기", callback_data: "or|" + sid }, { text: "🔑 원격 로그인", web_app: { url: ADMIN_PAGE + "?rc=" + sid } }]]);
    } else if (info.auto === "otp-bad" && prev.auto !== "otp-bad") {
      tgBroadcast("❌ " + scr.name + " PC: 인증번호가 맞지 않은 것 같아요. 다시 보내 주세요.", [[{ text: "🔁 인증번호 다시 받기", callback_data: "or|" + sid }]]);
    } else if (info.auto === "otp-expired" && prev.auto !== "otp-expired") {
      tgBroadcast("⌛ " + scr.name + " PC: 인증 시간이 지났어요.", [[{ text: "🔁 인증번호 다시 받기", callback_data: "or|" + sid }]]);
    }
    return true;
  }
  return false;
}
/** 텔레그램에 숫자만 보내면 → 지금 인증번호를 기다리는 PC에 입력 */
function tgOtp(chat, code) {
  const sid = cache().get("otp_turn");
  const scr = sid ? getState().screens.filter((x) => x.id === sid)[0] : null;
  if (!scr) return tgSend(chat, "지금 인증번호를 기다리는 PC가 없어요.");
  agentQueue(sid, { type: "otp", code: code });
  return tgSend(chat, "⌨ " + scr.name + " PC에 인증번호를 넣는 중이에요. 10~20초 뒤 결과를 알려 드릴게요.");
}

/** 로그인이 풀리면, 곧 만료되면 텔레그램으로 알림 */
function agentNotify(scr, info) {
  if (!tgToken()) return;
  const p = props();
  const key = "ag_need_" + scr.id;
  const was = p.getProperty(key) === "1";
  const need = info.site && info.need;
  const kb = [[{ text: "🔑 원격 로그인", web_app: { url: ADMIN_PAGE + "?rc=" + scr.id } }]];
  if (need && !was) {
    p.setProperty(key, "1");
    if (info.prep) tgBroadcast("🔑 " + scr.name + " PC: " + (info.prepAt ? info.prepAt + " " : "") + "QR 예약 전에 화면 뒤에서 미리 로그인하는 중이에요." + (info.cred ? " 곧 인증번호를 물어볼게요." : ""), kb);
    else tgBroadcast(info.cred ? "⚠ " + scr.name + " PC: 사이트 로그인이 풀려서 자동으로 다시 로그인하는 중이에요. 곧 인증번호를 물어볼게요."
      : "⚠ " + scr.name + " PC: 사이트 로그인이 풀렸어요.\n아래 버튼을 눌러 그 PC 화면을 보면서 다시 로그인하세요.", kb);
  } else if (!need && was && info.site) {
    p.deleteProperty(key);
    if (info.prep) tgBroadcast("✅ " + scr.name + " PC: 미리 로그인됐어요. " + (info.prepAt ? info.prepAt + " " : "") + "예약 시각에 QR이 바로 떠요.");
    else tgBroadcast("✅ " + scr.name + " PC: 다시 로그인됐어요." + ((getState().qrdev || {})[scr.id] ? " QR 송출 화면으로 넘어가요." : ""));
  }
  // 만료 30분 전 한 번 알림
  if (!need && info.exp && info.exp - Date.now() < 30 * 60000 && info.exp > Date.now()) {
    const k2 = "ag_soon_" + scr.id;
    if (p.getProperty(k2) !== String(info.exp)) {
      p.setProperty(k2, String(info.exp));
      tgBroadcast("⏰ " + scr.name + " PC: 사이트 로그인이 " + Math.max(1, Math.round((info.exp - Date.now()) / 60000)) + "분 뒤 만료될 것 같아요.", kb);
    }
  }
}
function tgBroadcast(text, kb) {
  Object.keys(tgUsers()).forEach((uid) => { try { tgSend(uid, text, kb); } catch (e) {} });
}

function rcScreen(d) {
  const sid = String(d.screen || "");
  return getState().screens.some((x) => x.id === sid) ? sid : "";
}
/** 관리 페이지: 원격 화면 보기 (보는 동안 PC가 화면을 계속 보냄) */
function rcView(d) {
  const sid = rcScreen(d);
  if (!sid) return { ok: false, error: "noscreen" };
  const c = cache();
  c.put("rc_on_" + sid, "1", RC_IDLE_SEC);
  const ag = c.get("ag_" + sid);
  const out = { ok: true, agent: ag ? JSON.parse(ag) : null, now: Date.now() };
  const m = c.get("rc_m_" + sid);
  if (m) {
    const meta = JSON.parse(m);
    out.seq = meta.seq; out.w = meta.w; out.h = meta.h;
    if (meta.seq !== Number(d.seq)) {
      const keys = [];
      for (let i = 0; i < meta.n; i++) keys.push("rc_f_" + sid + "_" + i);
      const got = c.getAll(keys);
      if (keys.every((k) => got[k])) out.img = keys.map((k) => got[k]).join("");
    }
  }
  return out;
}
const RC_KEYS = ["Enter", "Backspace", "Tab", "Escape"];
function rcInput(d) {
  const sid = rcScreen(d);
  if (!sid) return { ok: false, error: "noscreen" };
  const e = d.ev || {};
  let ev = null;
  const num = (v) => Math.min(1, Math.max(0, Number(v) || 0));
  if (e.type === "click") ev = { type: "click", x: num(e.x), y: num(e.y) };
  else if (e.type === "text") ev = { type: "text", t: String(e.t || "").slice(0, 200) };
  else if (e.type === "key" && RC_KEYS.indexOf(e.k) >= 0) ev = { type: "key", k: e.k };
  else if (e.type === "wheel") ev = { type: "wheel", dy: Math.max(-2000, Math.min(2000, Number(e.dy) || 0)) };
  else if (e.type === "nav" && /^https:\/\//.test(String(e.url || ""))) ev = { type: "nav", url: String(e.url).slice(0, 1000) };
  else if (["back", "reload", "close"].indexOf(e.type) >= 0) ev = { type: e.type };
  if (!ev || (ev.type === "text" && !ev.t)) return { ok: false, error: "bad" };
  cache().put("rc_on_" + sid, "1", RC_IDLE_SEC);
  return agentQueue(sid, ev) ? { ok: true } : { ok: false, error: "busy" };
}
function rcStop(d) {
  const sid = rcScreen(d);
  if (sid) cache().removeAll(["rc_on_" + sid, "rc_in_" + sid]);
  return { ok: true };
}

// =====================================================================
//  텔레그램 봇 + 미니앱
//   - 봇에게 사진·영상을 보내면 미디어에 추가되고 "어느 화면에 띄울까요?" 버튼이 나옵니다.
//   - 화면 상태 보기, 화면 끄기, 새로 고침, 미디어 골라 띄우기도 버튼으로.
//   - 채팅 아래 [관리] 버튼은 관리 페이지를 텔레그램 안에서 엽니다 (번호 입력 없이).
//   - 봇은 "/login 관리자번호" 로 등록한 사람만 쓸 수 있어요. (관리 페이지 › PC 설치에서 해제)
//   - 출결봇이 보낸 전도단 QR은 ⭐ QR 자리에 자동으로 들어갑니다. (자리를 안 정했으면 미디어 "전도단 QR")
//     signage/attend-qr.gs 를 Apps Script 에 새 파일로 추가해 주세요. (이 파일만 다시 붙여넣을 땐 그대로 두면 됩니다)
//   - 텔레그램이 이 서버로 직접 보내는 방식(웹훅)은 Apps Script 응답 방식(302) 때문에 실패로 처리돼서,
//     서버가 텔레그램에 새 메시지를 물어보는 방식으로 받아요.
//     송출 화면·관리 페이지가 켜져 있으면 몇 초(약 8초) 안에, 다 꺼져 있어도 1분 안에 처리돼요.
//
//  [연결 방법]
//   1. 텔레그램에서 @BotFather → /newbot → 이름 정하기 → 받은 토큰을 아래 TELEGRAM_TOKEN 에 넣고 저장
//      (토큰은 GitHub에 올리지 마세요. setupTelegram 을 한 번 실행하면 스크립트 안에 저장되니,
//       실행한 뒤에는 "" 로 지워도 되고 코드를 새로 붙여넣어도 그대로 유지됩니다)
//   2. 프로젝트 설정에서 "appsscript.json 표시"를 켜고, appsscript.json 의 oauthScopes 에
//        "https://www.googleapis.com/auth/script.scriptapp"  (1분마다 확인하는 트리거용) 을 추가하고 저장
//   3. 함수 "setupTelegram" 을 골라 [실행] → 권한 승인 → 로그에 "봇 @이름 연결" 이 나오면 끝
//   4. 텔레그램에서 내 봇을 열고 /login 관리자번호 를 보내면 등록됩니다.
// =====================================================================
const TELEGRAM_TOKEN = ""; // ★ 봇 토큰 (GitHub에 올리지 마세요)
const ADMIN_PAGE = "https://event.beommy.com/signage/admin.html";
const TG_MAX_MB = 20; // 텔레그램 봇이 내려받을 수 있는 파일 크기 한도

function tgToken() { return props().getProperty("tg_token") || TELEGRAM_TOKEN; }

function tgApi(method, payload) {
  const r = UrlFetchApp.fetch("https://api.telegram.org/bot" + tgToken() + "/" + method, {
    method: "post", contentType: "application/json", payload: JSON.stringify(payload || {}), muteHttpExceptions: true,
  });
  try { return JSON.parse(r.getContentText()); } catch (e) { return { ok: false }; }
}

/** 편집기에서 한 번 실행: 봇 연결 */
function setupTelegram() {
  const token = TELEGRAM_TOKEN || props().getProperty("tg_token");
  if (!token) throw new Error("먼저 TELEGRAM_TOKEN 에 봇 토큰을 넣고 저장한 뒤 실행하세요.");
  props().setProperty("tg_token", token);
  const me = tgApi("getMe");
  if (!me.ok) throw new Error("봇 토큰이 맞지 않아요: " + JSON.stringify(me));
  // 웹훅은 끄고(서버가 물어보는 방식), 1분마다 확인하는 트리거를 만듦
  const wh = tgApi("deleteWebhook", { drop_pending_updates: false });
  if (!wh.ok) throw new Error("연결 실패: " + JSON.stringify(wh));
  props().deleteProperty("tg_secret");
  props().setProperty("tg_mode", "poll");
  ScriptApp.getProjectTriggers().forEach((t) => { if (t.getHandlerFunction() === "tgCron") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("tgCron").timeBased().everyMinutes(1).create();
  tgApi("setMyCommands", { commands: [
    { command: "menu", description: "메뉴" },
    { command: "screens", description: "화면 상태" },
    { command: "login", description: "관리자 번호로 등록" },
    { command: "logout", description: "등록 해제" },
  ] });
  tgApi("setChatMenuButton", { menu_button: { type: "web_app", text: "관리", web_app: { url: ADMIN_PAGE } } });
  props().setProperty("tg_bot", me.result.username || "");
  Logger.log("봇 @" + me.result.username + " 연결됐어요. 텔레그램에서 봇에게 /login 관리자번호 를 보내세요.");
}

/** 연결 상태 확인용 (편집기에서 실행) */
function checkTelegram() {
  Logger.log(JSON.stringify(tgApi("getWebhookInfo")));
  Logger.log("방식: " + (props().getProperty("tg_mode") || "웹훅") + ", 트리거 " +
    ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === "tgCron").length + "개");
}

// ---- 새 메시지 가져오기 (서버가 물어보는 방식) ----
const TG_PULL_SEC = 8; // 송출 화면·관리 페이지가 물어올 때 텔레그램을 확인하는 최소 간격
function tgCron() { // 1분마다 (아무 화면도 안 켜져 있을 때 대비)
  try { offWatch(); } catch (e) {}
  try { backupState(false); } catch (e) {}
  try { qrDevWatch(); } catch (e) {}
  tgPull(true);
}

/**
 * PC 꺼짐 알림: 송출 화면이 OFF_MIN 분 넘게 연결이 없으면 텔레그램으로 알리고, 다시 켜지면 또 알림.
 * 화면 관리에서 화면마다 끌 수 있고, "알림 쉬는 시간"(예: 22:00~07:00)엔 보내지 않음 (그 뒤에도 꺼져 있으면 그때 보냄).
 */
/**
 * QR 단말명 빠짐 알림: 1시간 안에 로그인 사이트(별도 창) 예약이 있는데 그 PC의 QR 단말명이 비어 있으면
 * 미리 로그인(30분 전)보다 먼저 텔레그램으로 알림. 예약 한 번에 한 번만.
 */
const QRDEV_WARN_MIN = 60;
function qrDevWatch() {
  if (!tgToken()) return;
  const st = getState(), p = props();
  st.screens.forEach((s) => {
    if ((st.qrdev || {})[s.id]) return;
    const b = prepFor(st, s.id, QRDEV_WARN_MIN);
    if (!b) return;
    const k = "qd_warn_" + s.id;
    if (p.getProperty(k) === b.occ) return;
    p.setProperty(k, b.occ);
    tgBroadcast("⚠ " + s.name + " PC: " + b.occ.slice(11) + " QR 예약이 있는데 이 PC의 QR 단말명이 비어 있어요.\n" +
      "이대로면 로그인한 뒤 [QR 송출]을 자동으로 못 눌러요. 아래 [원격 로그인]을 눌러 \"이 PC의 QR 단말\"을 넣어 주세요.",
      [[{ text: "🔑 원격 로그인", web_app: { url: ADMIN_PAGE + "?rc=" + s.id } }]]);
  });
}
const OFF_MIN = 10;
function offWatch() {
  if (!tgToken()) return;
  const st = getState(), p = props(), c = cache();
  const q = st.offQuiet || {};
  const hm = nowParts().time, now = Date.now();
  const quiet = !!(q.from && q.to && q.from !== q.to && (q.from < q.to ? hm >= q.from && hm < q.to : hm >= q.from || hm < q.to));
  st.screens.forEach((s) => {
    const k = "off_alert_" + s.id;
    if (s.noalert) { p.deleteProperty(k); return; }
    let t = 0;
    const v = c.get("sg_seen_" + s.id);
    if (v) try { t = JSON.parse(v).t; } catch (e) {}
    if (!t) t = Number(p.getProperty("sg_lastseen_" + s.id) || 0);
    if (!t) return; // 한 번도 안 켜진 화면
    const off = now - t > OFF_MIN * 60000, sent = !!p.getProperty(k);
    if (off && !sent && !quiet) {
      p.setProperty(k, "1");
      const min = Math.round((now - t) / 60000);
      tgBroadcast("📴 " + s.name + " PC가 " + (min >= 120 ? Math.floor(min / 60) + "시간" : min + "분") + "째 연결이 끊겼어요.\nPC 전원, 인터넷, 사이니지 크롬 창이 켜져 있는지 확인해 주세요.");
    } else if (!off && sent) {
      p.deleteProperty(k);
      tgBroadcast("✅ " + s.name + " PC가 다시 연결됐어요.");
    }
  });
}
function tgPull(force) {
  if (props().getProperty("tg_mode") !== "poll" || !tgToken()) return;
  const c = cache();
  const now = Date.now();
  if (!force && now - Number(c.get("tg_pull") || 0) < TG_PULL_SEC * 1000) return;
  c.put("tg_pull", String(now), 600);
  let offset = Number(props().getProperty("tg_offset") || "0");
  const r = tgApi("getUpdates", { offset: offset, timeout: 0, limit: 20, allowed_updates: ["message", "callback_query"] });
  if (!r.ok || !r.result) return;
  r.result.forEach((up) => {
    offset = up.update_id + 1;
    props().setProperty("tg_offset", String(offset)); // 처리 전에 넘겨서, 오류가 나도 같은 메시지를 계속 붙잡지 않게
    const k = "tg_u_" + up.update_id;
    if (c.get(k)) return;
    c.put(k, "1", 21600);
    try {
      if (up.message) tgOnMessage(up.message);
      else if (up.callback_query) tgOnCallback(up.callback_query);
    } catch (err) {
      console.log("tg error " + err);
    }
  });
}

// ---- 등록된 사용자 ----
function tgUsers() { try { return JSON.parse(props().getProperty("tg_users") || "{}"); } catch (e) { return {}; } }
function tgSaveUsers(u) { props().setProperty("tg_users", JSON.stringify(u)); }
function tgInfo() {
  const u = tgUsers();
  return { on: !!tgToken(), bot: props().getProperty("tg_bot") || "",
    users: Object.keys(u).map((id) => ({ id: id, name: u[id].name, at: u[id].at })) };
}
function tgRemove(d) {
  const u = tgUsers();
  delete u[String(d.id)];
  tgSaveUsers(u);
  return adminState();
}
function tgName(f) {
  return safe(((f.first_name || "") + " " + (f.last_name || "")).trim() || (f.username ? "@" + f.username : String(f.id)), 40);
}

/** 미니앱이 보낸 initData 확인 → 등록된 사용자 id (아니면 "") */
function tgVerify(initData) {
  const token = tgToken();
  if (!token) return "";
  const params = {};
  String(initData).split("&").forEach((kv) => {
    const i = kv.indexOf("=");
    if (i > 0) params[decodeURIComponent(kv.slice(0, i).replace(/\+/g, "%20"))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, "%20"));
  });
  const hash = params.hash;
  if (!hash) return "";
  delete params.hash;
  const check = Object.keys(params).sort().map((k) => k + "=" + params[k]).join("\n");
  const bytes = (str) => Utilities.newBlob(str).getBytes();
  const key = Utilities.computeHmacSha256Signature(bytes(token), bytes("WebAppData"));
  const sig = Utilities.computeHmacSha256Signature(bytes(check), key)
    .map((b) => ("0" + ((b + 256) % 256).toString(16)).slice(-2)).join("");
  if (sig !== hash) return "";
  if (Date.now() / 1000 - Number(params.auth_date || 0) > 7 * 86400) return ""; // 1주일 지난 서명은 안 받음
  let user = {};
  try { user = JSON.parse(params.user || "{}"); } catch (e) {}
  const id = String(user.id || "");
  return id && tgUsers()[id] ? id : "";
}

// ---- 봇 알림 처리 ----
function tgWebhook(e) {
  try {
    if (!props().getProperty("tg_secret") || e.parameter.tg !== props().getProperty("tg_secret")) return json({ ok: false });
    const up = JSON.parse(e.postData.contents);
    // 같은 알림이 두 번 와도 한 번만 처리
    const k = "tg_u_" + up.update_id;
    if (cache().get(k)) return json({ ok: true });
    cache().put(k, "1", 21600);
    if (up.message) tgOnMessage(up.message);
    else if (up.callback_query) tgOnCallback(up.callback_query);
  } catch (err) {
    console.log("tg error " + err);
  }
  return json({ ok: true });
}

function tgSend(chat, text, kb) {
  const p = { chat_id: chat, text: text };
  if (kb) p.reply_markup = { inline_keyboard: kb };
  return tgApi("sendMessage", p);
}
function tgEdit(chat, msgId, text, kb) {
  const p = { chat_id: chat, message_id: msgId, text: text, reply_markup: { inline_keyboard: kb || [] } };
  return tgApi("editMessageText", p);
}

function tgOnMessage(m) {
  if (!m.chat || m.chat.type !== "private" || !m.from) return; // 1:1 채팅만
  if (m.from.is_bot) return tgOnAttendBot(m); // 출결봇의 QR 받기, 다른 봇은 무시 (signage/attend-qr.gs)
  const chat = m.chat.id;
  const uid = String(m.from.id);
  const text = String(m.text || "").trim();
  if (/^\/login(@\w+)?(\s|$)/.test(text)) {
    tgApi("deleteMessage", { chat_id: chat, message_id: m.message_id }); // 번호가 채팅에 남지 않게
    if (pinLocked()) return tgSend(chat, "번호를 여러 번 틀려서 10분간 잠겼어요. 잠시 뒤 다시 해 주세요.");
    if (text.split(/\s+/)[1] !== ADMIN_PIN) { pinFail(); return tgSend(chat, "관리자 번호가 틀렸어요. /login 관리자번호 형식으로 보내 주세요."); }
    withLock(() => { const u = tgUsers(); u[uid] = { name: tgName(m.from), at: Date.now() }; tgSaveUsers(u); return {}; });
    tgSend(chat, "✅ 등록됐어요, " + tgName(m.from) + "님.\n사진·영상을 보내면 화면에 띄울 수 있어요. (" + TG_MAX_MB + "MB까지, 큰 영상은 드라이브 공유 링크를 보내 주세요)");
    return tgMenu(chat);
  }
  if (!tgUsers()[uid]) return tgSend(chat, "동해 PC 사이니지 봇이에요.\n쓰려면 먼저 등록해 주세요:  /login 관리자번호");
  if (/^\d{4,8}$/.test(text)) return tgOtp(chat, text);
  if (/^\/logout/.test(text)) {
    withLock(() => { const u = tgUsers(); delete u[uid]; tgSaveUsers(u); return {}; });
    return tgSend(chat, "등록을 해제했어요.");
  }
  if (/^\/screens/.test(text)) return tgSend(chat, tgStatusText(), [[{ text: "↻ 다시 보기", callback_data: "st" }, { text: "☰ 메뉴", callback_data: "menu" }]]);
  if (m.photo || m.video || m.animation || m.document) return tgOnFile(m);
  const link = (text.match(/https:\/\/\S+/) || [])[0];
  if (link) return tgOnLink(chat, link, text.replace(link, "").trim());
  return tgMenu(chat);
}

function tgMenuKb() {
  return [
    [{ text: "📺 화면 상태", callback_data: "st" }],
    [{ text: "🖼 미디어 골라 띄우기", callback_data: "ml|0" }],
    [{ text: "⬛ 화면 끄기", callback_data: "pk|off" }, { text: "🔄 새로 고침", callback_data: "pk|rl" }],
    [{ text: "📱 관리 페이지 열기", web_app: { url: ADMIN_PAGE } }],
  ];
}
function tgMenu(chat, msgId) {
  const t = "동해 PC 사이니지\n사진·영상을 이 채팅에 보내면 바로 화면에 띄울 수 있어요.";
  return msgId ? tgEdit(chat, msgId, t, tgMenuKb()) : tgSend(chat, t, tgMenuKb());
}

function tgIsOnline(id) {
  const v = cache().get("sg_seen_" + id);
  if (!v) return false;
  try { return Date.now() - JSON.parse(v).t < 25000; } catch (e) { return false; }
}
function tgStatusText() {
  runDueSchedules();
  const st = getState();
  const byId = {};
  st.media.forEach((m) => (byId[m.id] = m));
  const lines = st.screens.map((s) => {
    const a = st.assign[s.id] || {};
    const names = [];
    zonesOf(a).forEach((z) => (z.items || []).forEach((it) => { if (byId[it.m] && names.indexOf(byId[it.m].name) < 0) names.push(byId[it.m].name); }));
    let err = "";
    try { err = (JSON.parse(cache().get("sg_seen_" + s.id) || "{}").err) || ""; } catch (e) {}
    const what = a.off ? "⬛ 꺼짐" : names.length ? names.slice(0, 3).join(", ") + (names.length > 3 ? " 외 " + (names.length - 3) : "") : "-";
    return (tgIsOnline(s.id) ? "🟢 " : "⚪ ") + s.name + "\n    " + what + (err ? "\n    ⚠ " + err : "");
  });
  return "📺 화면 상태 (" + Utilities.formatDate(new Date(), TIMEZONE, "HH:mm") + ")\n🟢 켜짐  ⚪ 꺼짐·연결 안 됨\n\n" + lines.join("\n");
}

/** 화면 고르기 버튼. act: go(미디어 띄우기) / off(끄기) / rl(새로 고침) */
function tgScreenKb(act, arg) {
  const st = getState();
  const rows = [];
  st.screens.forEach((s, i) => {
    const b = { text: (tgIsOnline(s.id) ? "🟢 " : "⚪ ") + s.name, callback_data: act + "|" + (arg || "") + "|" + s.id };
    if (i % 2 === 0) rows.push([b]); else rows[rows.length - 1].push(b);
  });
  rows.push([{ text: "모든 화면", callback_data: act + "|" + (arg || "") + "|all" }, { text: "닫기", callback_data: "x" }]);
  return rows;
}

function tgOnFile(m) {
  const chat = m.chat.id;
  let f = null, mime = "", type = "", name = "";
  if (m.photo) { f = m.photo[m.photo.length - 1]; mime = "image/jpeg"; type = "image"; }
  else if (m.video || m.animation) { f = m.video || m.animation; mime = f.mime_type || "video/mp4"; type = "video"; name = f.file_name || ""; }
  else if (m.document) {
    f = m.document; mime = f.mime_type || ""; name = f.file_name || "";
    type = /^image\//.test(mime) ? "image" : /^video\//.test(mime) ? "video" : "";
    if (!type) return tgSend(chat, "이미지나 영상 파일만 띄울 수 있어요.");
  }
  if (f.file_size && f.file_size > TG_MAX_MB * 1024 * 1024) {
    const mb = Math.round(f.file_size / 104857.6) / 10;
    const q = "?up=1&mb=" + mb + (name ? "&n=" + encodeURIComponent(name.slice(0, 80)) : "");
    return tgSend(chat, "텔레그램 봇은 " + TG_MAX_MB + "MB까지만 받을 수 있어요. (텔레그램 규칙)\n아래 [⬆ 이 영상 올리기]를 누르고 같은 파일을 한 번 더 골라 주세요. 다 올라가면 이 채팅으로 돌아와요.",
      [[{ text: "⬆ 이 영상 올리기", web_app: { url: ADMIN_PAGE + q } }]]);
  }
  const stamp = Utilities.formatDate(new Date(), TIMEZONE, "MM-dd HH:mm");
  const cap = safe(m.caption, 60);
  name = cap || (name ? name.replace(/\.[^.]+$/, "") : (type === "image" ? "사진 " : "영상 ") + stamp);
  // 설명(캡션)이 기존 이미지·영상 이름과 같으면 그 미디어를 새 파일로 교체 (예: 매주 바뀌는 QR)
  const same = cap ? getState().media.filter((x) => x.name === cap && (x.type === "image" || x.type === "video"))[0] : null;
  const wait = tgSend(chat, "⏳ 받는 중… " + name);
  const msgId = wait && wait.result ? wait.result.message_id : 0;
  const fileInfo = tgApi("getFile", { file_id: f.file_id });
  if (!fileInfo.ok) return msgId ? tgEdit(chat, msgId, "파일을 받지 못했어요. 다시 보내 주세요.") : null;
  const r = UrlFetchApp.fetch("https://api.telegram.org/file/bot" + tgToken() + "/" + fileInfo.result.file_path, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return msgId ? tgEdit(chat, msgId, "파일을 받지 못했어요. 다시 보내 주세요.") : null;
  const ext = (String(fileInfo.result.file_path).match(/\.[A-Za-z0-9]+$/) || [""])[0];
  const res = saveFile(r.getContent(), mime, type, name + ext, same ? same.id : "");
  if (!res.ok) return tgEdit(chat, msgId, "미디어에 추가하지 못했어요: " + (res.error || ""));
  if (res.replaced) return tgEdit(chat, msgId, tgReplacedText(name, res.usage), tgScreenKb("go", res.replaced));
  tgAddedReply(chat, msgId, res.added, type, name);
}
/** 새 미디어가 들어왔을 때 채팅에 보내는 안내와 버튼 (채팅으로 받은 파일, 큰 영상 올리기 화면에서 올린 파일) */
function tgAddedReply(chat, msgId, id, type, name) {
  const out = (t, kb) => (msgId ? tgEdit(chat, msgId, t, kb) : tgSend(chat, t, kb));
  const kb = tgScreenKb("go", id);
  kb.splice(kb.length - 1, 0, [{ text: "🔁 기존 미디어와 바꾸기", callback_data: "rp|" + id }]);
  const slot = type === "image" ? slotMedia(getState()) : null;
  if (slot) {
    kb.unshift([{ text: "⭐ QR 자리 바꾸기: " + slot.name, callback_data: "rw|" + id + "|" + slot.id }]);
    return out("✅ 받았어요: " + name + "\nQR이면 맨 위 [⭐ QR 자리 바꾸기]를 누르세요. 예약과 화면에 그대로 들어가요.\n다른 사진이면 띄울 화면을 고르세요.", kb);
  }
  return out("✅ 미디어에 추가했어요: " + name + "\n어느 화면에 띄울까요? (여러 개 눌러도 돼요)\n예전 QR처럼 기존 것을 바꾸려면 [🔁 기존 미디어와 바꾸기]", kb);
}
/** 텔레그램 "큰 영상 올리기" 화면에서 다 올린 뒤: 올린 사람 채팅에 평소처럼 안내와 버튼을 보냄 */
function tgAdded(d, who) {
  const m = getState().media.filter((x) => x.id === String(d.id || ""))[0];
  if (!m) return { ok: false, error: "nomedia" };
  if (who && tgToken()) tgAddedReply(who, 0, m.id, m.type, m.name);
  return { ok: true };
}
function tgReplacedText(name, u) {
  u = u || { screens: 0, schedules: 0 };
  return "🔁 \"" + name + "\" 을(를) 새 파일로 바꿨어요.\n" +
    (u.screens ? "지금 틀고 있는 화면 " + u.screens + "곳은 5초 안에 바뀌고, " : "") +
    (u.schedules ? "예약 " + u.schedules + "개에도 자동으로 들어가요." : "예약에 넣어 두면 다음부터 새 파일로 나와요.") +
    "\n다른 화면에도 띄우려면 아래에서 고르세요.";
}

function tgOnLink(chat, url, name) {
  const yt = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/.exec(url);
  const did = driveIdOf(url);
  const path = url.split(/[?#]/)[0].toLowerCase();
  let type = yt ? "youtube" : did ? "" : /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/.test(path) ? "image" : /\.(mp4|webm|m4v|mov|ogv)$/.test(path) ? "video" : "web";
  name = safe(name, 60) || (type === "youtube" ? "유튜브 " : "링크 ") + Utilities.formatDate(new Date(), TIMEZONE, "MM-dd HH:mm");
  if (!type) {
    // 드라이브 링크는 종류를 알 수 없어서 물어봄
    cache().put("tg_link_" + chat, JSON.stringify({ url: url, name: name }), 3600);
    return tgSend(chat, "구글 드라이브 링크예요. 어떤 파일인가요?\n(파일은 \"링크가 있는 모든 사용자\"로 공유돼 있어야 해요)",
      [[{ text: "🖼 이미지", callback_data: "ty|image" }, { text: "🎬 영상", callback_data: "ty|video" }]]);
  }
  return tgAddLink(chat, url, type, name, 0);
}
function tgAddLink(chat, url, type, name, msgId) {
  const did = driveIdOf(url);
  if (did && type === "image") url = "https://lh3.googleusercontent.com/d/" + did;
  if (did && type === "video") url = "https://drive.usercontent.google.com/download?id=" + did + "&export=download&confirm=t";
  const res = withLock(() => addMedia({ name: name, type: type, url: url }));
  if (!res.ok) return tgSend(chat, "추가하지 못했어요: " + (res.error || ""));
  const t = "✅ 미디어에 추가했어요: " + name + (did && type === "video" ? "\n(드라이브 영상은 각 PC가 처음 한 번 받아 저장한 뒤 틀어요)" : "") + "\n어느 화면에 띄울까요?";
  return msgId ? tgEdit(chat, msgId, t, tgScreenKb("go", res.added)) : tgSend(chat, t, tgScreenKb("go", res.added));
}

function tgOnCallback(q) {
  const chat = q.message && q.message.chat && q.message.chat.id;
  const msgId = q.message && q.message.message_id;
  const answer = (text) => tgApi("answerCallbackQuery", { callback_query_id: q.id, text: text || "" });
  if (!chat || !tgUsers()[String(q.from.id)]) return answer("먼저 /login 관리자번호 로 등록해 주세요.");
  const p = String(q.data || "").split("|");
  const act = p[0];
  if (act === "x") { answer(); return tgApi("deleteMessage", { chat_id: chat, message_id: msgId }); }
  if (act === "menu") { answer(); return tgMenu(chat, msgId); }
  if (act === "st") { answer("새로 봤어요"); return tgEdit(chat, msgId, tgStatusText(), [[{ text: "↻ 다시 보기", callback_data: "st" }, { text: "☰ 메뉴", callback_data: "menu" }]]); }
  if (act === "pk") {
    answer();
    return tgEdit(chat, msgId, p[1] === "off" ? "어느 화면을 끌까요? (검은 화면)" : "어느 화면을 새로 고칠까요?", tgScreenKb(p[1] === "off" ? "off" : "rl"));
  }
  if (act === "ml") {
    answer();
    const st = getState();
    const page = Math.max(0, Number(p[1]) || 0), per = 8;
    const list = st.media.slice(page * per, page * per + per);
    const icon = { image: "🖼", video: "🎬", youtube: "▶️", web: "🌐" };
    const kb = list.map((m) => [{ text: (icon[m.type] || "") + " " + m.name, callback_data: "mp|" + m.id }]);
    const nav = [];
    if (page > 0) nav.push({ text: "◀ 이전", callback_data: "ml|" + (page - 1) });
    if ((page + 1) * per < st.media.length) nav.push({ text: "다음 ▶", callback_data: "ml|" + (page + 1) });
    if (nav.length) kb.push(nav);
    kb.push([{ text: "☰ 메뉴", callback_data: "menu" }]);
    return tgEdit(chat, msgId, st.media.length ? "띄울 미디어를 고르세요 (최근 것부터)" : "미디어가 없어요. 사진·영상을 이 채팅에 보내 주세요.", kb);
  }
  if (act === "mp") {
    answer();
    const m = getState().media.filter((x) => x.id === p[1])[0];
    if (!m) return tgEdit(chat, msgId, "지워진 미디어예요.", [[{ text: "☰ 메뉴", callback_data: "menu" }]]);
    return tgEdit(chat, msgId, "\"" + m.name + "\" 을(를) 어느 화면에 띄울까요? (여러 개 눌러도 돼요)", tgScreenKb("go", m.id));
  }
  if (act === "rp") {
    // 방금 올린 파일로 바꿀 기존 미디어 고르기 (이미지·영상만)
    answer();
    const st = getState();
    const src = st.media.filter((x) => x.id === p[1])[0];
    if (!src) return tgEdit(chat, msgId, "지워진 미디어예요.", [[{ text: "☰ 메뉴", callback_data: "menu" }]]);
    const list = st.media.filter((x) => x.id !== src.id && (x.type === "image" || x.type === "video"))
      .sort((a, b) => (a.id === st.slot ? -1 : 0) - (b.id === st.slot ? -1 : 0) || (a.type === src.type ? 0 : 1) - (b.type === src.type ? 0 : 1)).slice(0, 12);
    const kb = list.map((x) => {
      const u = usageOf(st, x.id);
      return [{ text: (x.id === st.slot ? "⭐ " : x.type === "image" ? "🖼 " : "🎬 ") + x.name + (u.screens || u.schedules ? "  (화면 " + u.screens + " · 예약 " + u.schedules + ")" : ""), callback_data: "rw|" + src.id + "|" + x.id }];
    });
    kb.push([{ text: "취소", callback_data: "mp|" + src.id }]);
    return tgEdit(chat, msgId, list.length ? "어떤 미디어를 방금 올린 \"" + src.name + "\" 로 바꿀까요?\n(그 미디어를 틀던 화면·예약에 그대로 반영돼요)" : "바꿀 이미지·영상이 없어요.", kb);
  }
  if (act === "rw") {
    const res = withLock(() => moveInto(p[1], p[2]));
    if (!res.ok) return answer("바꾸지 못했어요: " + (res.error || ""));
    answer("바꿨어요");
    const dst = res.media.filter((x) => x.id === res.replaced)[0];
    const kb = tgScreenKb("go", dst.id);
    if (dst.type === "image" && res.slot !== dst.id) kb.splice(kb.length - 1, 0, [{ text: "⭐ 이걸 QR 자리로 정하기", callback_data: "sl|" + dst.id }]);
    return tgEdit(chat, msgId, tgReplacedText(dst.name, res.usage), kb);
  }
  if (act === "qrl") {
    agentQueue(p[1], { type: "reload" });
    return answer("새로 고칠게요. 10~20초 뒤 화면을 확인해 주세요.");
  }
  if (act === "or") {
    agentQueue(p[1], { type: "otpResend" });
    return answer("인증번호를 다시 요청할게요. 새 문자의 숫자를 보내 주세요.");
  }
  if (act === "sl") {
    const res = withLock(() => setSlot({ id: p[1] }));
    if (!res.ok) return answer("정하지 못했어요");
    answer("QR 자리로 정했어요");
    const m = res.media.filter((x) => x.id === p[1])[0];
    return tgEdit(chat, msgId, "⭐ \"" + m.name + "\" 을(를) QR 자리로 정했어요.\n앞으로 사진을 보내면 맨 위에 [⭐ QR 자리 바꾸기] 버튼이 나와요. 한 번 누르면 예약과 화면에 그대로 들어가요.", tgScreenKb("go", m.id));
  }
  if (act === "ty") {
    const v = cache().get("tg_link_" + chat);
    if (!v) { answer("시간이 지났어요. 링크를 다시 보내 주세요."); return; }
    cache().remove("tg_link_" + chat);
    answer();
    const l = JSON.parse(v);
    return tgAddLink(chat, l.url, p[1] === "video" ? "video" : "image", l.name, msgId);
  }
  if (act === "go" || act === "off" || act === "rl") {
    const st = getState();
    const ids = p[2] === "all" ? st.screens.map((s) => s.id) : st.screens.filter((s) => s.id === p[2]).map((s) => s.id);
    if (!ids.length) return answer("없는 화면이에요.");
    const label = p[2] === "all" ? "모든 화면" : st.screens.filter((s) => s.id === p[2])[0].name;
    let res, done;
    if (act === "go") {
      const m = st.media.filter((x) => x.id === p[1])[0];
      if (!m) return answer("지워진 미디어예요.");
      res = withLock(() => send({ screens: ids, layout: "full", zones: [{ items: [{ m: m.id, sec: 0 }] }] }));
      done = "▶ " + label + "에 띄웠어요";
    } else if (act === "off") {
      res = withLock(() => send({ screens: ids, off: true, zones: [{ items: [] }] }));
      done = "⬛ " + label + " 껐어요";
    } else {
      res = withLock(() => command({ screens: ids, type: "reload" }));
      done = "🔄 " + label + " 새로 고침";
    }
    if (!res.ok) return answer("실패했어요: " + (res.error || ""));
    answer(done + " (5초 안에 바뀌어요)");
    const old = String((q.message && q.message.text) || "");
    return tgEdit(chat, msgId, (old.indexOf("\n✓") >= 0 ? old : old + "\n") + "\n✓ " + done, q.message.reply_markup ? q.message.reply_markup.inline_keyboard : []);
  }
  return answer();
}
