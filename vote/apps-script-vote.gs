/**
 * 사연 투표용 Apps Script (출석·카드 시트와 별도)
 *
 * [설정 방법]
 * 1. 구글 드라이브에서 새 구글 시트를 만듭니다. (예: "사연 투표")
 * 2. 상단 메뉴 [확장 프로그램] > [Apps Script] 를 엽니다.
 * 3. 기본 코드를 지우고 이 파일 내용을 전부 붙여넣습니다.
 * 4. ★ 아래 ADMIN_PIN 을 원하는 숫자로 바꾸고 저장합니다. (결과 화면에서 입력하는 관리자 번호 = 모든 주제의 마스터 키)
 *    ★ CREATE_CODE 도 바꿉니다. 다른 사람에게 알려주는 "주제 만들기 코드"예요.
 *       이 코드로는 새 주제만 만들 수 있고, 각 주제는 만들 때 정한 "주제 비번"으로만 관리됩니다.
 *    이 번호는 공개 저장소에 올리지 말고 Apps Script 편집기에서만 바꾸세요.
 * 5. 편집기 위쪽에서 함수 "setup" 을 골라 [실행] → 권한 승인 → "투표", "투표 요약" 탭이 만들어집니다.
 * 6. [배포] > [새 배포] > 톱니바퀴에서 유형 "웹 앱"
 *      - 다음 사용자 인증 정보로 실행: 나
 *      - 액세스 권한이 있는 사용자: 모든 사용자
 *    → [배포] 후 나오는 "웹 앱 URL"(…/exec)을 vote/data.js 의 VOTE_URL 에 넣습니다.
 *
 * [규칙]
 *  - 폰(기기)마다 1표. 같은 기기에서 다시 누르면 처음 표만 인정됩니다.
 *  - 결과 화면에서 [레이스 시작]을 누르면 투표가 자동으로 마감됩니다. (관리자 번호 필요)
 *  - 리허설 후에는 결과 화면의 [🗑️ 투표 초기화] 버튼(관리자 번호 필요)을 누르거나
 *    편집기에서 "resetVotes" 를 실행하면 기록이 지워지고 투표가 다시 열립니다.
 *  - 주제를 여러 개 만들어 동시에 투표할 수 있습니다. 결과 화면의 [➕ 새 주제] (만들기 코드 + 주제 비번)
 *    주제마다 투표 주소(…/vote/?t=주제코드)·QR·표·사연이 따로이고, 시트에는 "투표_코드", "사연_코드" 탭이 생깁니다.
 *    주소에 ?t= 가 없으면 지금까지 쓰던 기본 주제("투표", "사연" 탭)입니다.
 *  - 사연(이름/제목/내용)은 결과 화면의 [✏️ 사연 수정] 버튼(관리자 번호 필요)이나
 *    시트의 "사연" 탭에서 고칠 수 있습니다. 투표 화면은 열릴 때마다 최신 사연을 불러옵니다.
 *
 * ※ 코드를 고친 뒤에는 [배포] > [배포 관리] > 수정(연필) > 버전 "새 버전" 으로 다시 배포해야 반영됩니다.
 */

const ADMIN_PIN = "0000"; // ★ 꼭 바꾸세요 (나만 아는 마스터 키)
const CREATE_CODE = "1111"; // ★ 꼭 바꾸세요 (다른 사람에게 알려주는 주제 만들기 코드)
const VOTE_SHEET = "투표";
const VOTE_HEADERS = ["시간", "사연번호", "기기ID", "회차"];
const STORY_COUNT = 8; // 기본 주제의 처음 사연 수 (결과 화면 [✏️ 사연 수정]에서 2~10명으로 바꿀 수 있어요)
const MAX_COUNT = 10;
const STORY_SHEET = "사연";
const STORY_HEADERS = ["번호", "이름", "제목", "내용"];
const MAX_TOPICS = 30;

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.action === "topics") return json({ ok: true, topics: topics().map(pub) });
    if (d.action === "createTopic") return json(createTopic(d));
    const t = topicOf(d);
    if (!t) return json({ ok: false, error: "notopic" });
    if (d.action === "vote") return json(castVote(t, d));
    if (d.action === "status") return json(status(t));
    if (d.action === "stats") return json(stats(t, d));
    if (d.action === "saveStories") return json(saveStories(t, d));
    if (d.action === "close" || d.action === "open") return json(setOpen(t, d, d.action === "open"));
    if (d.action === "reset") return json(resetFromScreen(t, d));
    if (d.action === "deleteTopic") return json(deleteTopic(t, d));
    return json({ ok: false, error: "unknown" });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

// ---------------------------------------------------------------------
//  주제: 기본 주제는 id "" (예전 시트 그대로), 나머지는 소문자·숫자 코드
// ---------------------------------------------------------------------
function props() { return PropertiesService.getScriptProperties(); }
function topics() {
  try { return JSON.parse(props().getProperty("topics") || "[]"); } catch (e) { return []; }
}
function saveTopicList(list) { props().setProperty("topics", JSON.stringify(list)); }
function topicOf(d) {
  const id = String(d.topic || "");
  if (!id) return { id: "", count: Number(props().getProperty("count")) || STORY_COUNT };
  if (!/^[a-z0-9]{1,12}$/.test(id)) return null;
  return topics().filter((x) => x.id === id)[0] || null;
}
const sfx = (t) => (t.id ? "_" + t.id : "");
function round(t) { return Number(props().getProperty("round" + sfx(t)) || "1"); }
function isOpen(t) { return props().getProperty("closed" + sfx(t)) !== "1"; }
const validCount = (n) => n >= 2 && n <= MAX_COUNT && n % 1 === 0;
const pinOk = (d) => String(d.pin || "") === ADMIN_PIN;
/** 이 주제를 관리할 수 있나: 관리자 번호(전체) 또는 그 주제의 비번 */
function canManage(t, d) {
  if (pinOk(d)) return true;
  return !!(t.id && t.ph && d.pin && hashPin(t.salt, String(d.pin)) === t.ph);
}
function hashPin(salt, pin) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ":" + pin, Utilities.Charset.UTF_8)
    .map((b) => ((b + 256) % 256).toString(16).padStart(2, "0")).join("");
}
/** 화면에 보내는 주제 정보 (비번 해시는 빼고) */
const pub = (t) => ({ id: t.id, title: t.title, sub: t.sub, count: t.count });

function createTopic(d) {
  const code = String(d.code || "");
  if (code !== CREATE_CODE && code !== ADMIN_PIN) return { ok: false, error: "code" };
  const title = safeText(d.title, 40), sub = safeText(d.sub, 80), count = Number(d.count);
  const topicPin = String(d.topicPin || "");
  if (!title || !validCount(count)) return { ok: false, error: "invalid" };
  if (topicPin.length < 4 || topicPin.length > 30) return { ok: false, error: "topicPin" };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: "busy" };
  try {
    const list = topics();
    if (list.length >= MAX_TOPICS) return { ok: false, error: "full" };
    let id;
    do { id = Utilities.getUuid().replace(/[^a-z0-9]/g, "").slice(0, 6); } while (!/^[a-z]/.test(id) || list.some((x) => x.id === id));
    const salt = Utilities.getUuid();
    const t = { id: id, title: title, sub: sub, count: count, salt: salt, ph: hashPin(salt, topicPin) };
    list.push(t);
    saveTopicList(list);
    return { ok: true, topic: pub(t), topics: list.map(pub) };
  } finally {
    lock.releaseLock();
  }
}

/** 주제 삭제: 목록에서 빼고 그 주제의 탭과 설정을 지웁니다 (기본 주제는 삭제 불가) */
function deleteTopic(t, d) {
  if (!canManage(t, d)) return { ok: false, error: "pin" };
  if (!t.id) return { ok: false, error: "main" };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: "busy" };
  try {
    saveTopicList(topics().filter((x) => x.id !== t.id));
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    [VOTE_SHEET + sfx(t), STORY_SHEET + sfx(t)].forEach((n) => { const sh = ss.getSheetByName(n); if (sh) ss.deleteSheet(sh); });
    props().deleteProperty("round" + sfx(t));
    props().deleteProperty("closed" + sfx(t));
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove("stories" + sfx(t));
  return { ok: true, topics: topics().map(pub) };
}

function status(t) {
  const out = { ok: true, open: isOpen(t), round: round(t), count: t.count, stories: readStories(t) };
  if (t.id) out.topic = pub(t);
  return out;
}

/** "사연" 탭 읽기 (30초 캐시). 비어 있으면 null → 화면은 기본값을 씁니다 */
function readStories(t) {
  const cache = CacheService.getScriptCache();
  const key = "stories" + sfx(t);
  const hit = cache.get(key);
  if (hit) return hit === "none" ? null : JSON.parse(hit);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(STORY_SHEET + sfx(t));
  let list = null;
  if (sheet && sheet.getLastRow() > 1) {
    list = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getDisplayValues()
      .map((r) => ({ id: Number(r[0]), name: r[1], title: r[2], text: r[3] }))
      .filter((s) => s.id >= 1 && s.id <= t.count && (s.name || s.title || s.text));
    if (!list.length) list = null;
  }
  const str = list ? JSON.stringify(list) : "none";
  if (str.length < 90000) cache.put(key, str, 30);
  return list;
}

/** 결과 화면에서 사연 저장 (관리자 번호 필요). 인원 수(count)를 바꾸거나, 새 주제는 제목·안내 문구도 함께 */
function saveStories(t, d) {
  if (!canManage(t, d)) return { ok: false, error: "pin" };
  const list = Array.isArray(d.stories) ? d.stories : [];
  const count = d.count === undefined ? t.count : Number(d.count);
  if (!validCount(count)) return { ok: false, error: "invalid" };
  const rows = [];
  for (let i = 1; i <= count; i++) {
    const s = list.filter((x) => Number(x && x.id) === i)[0];
    if (!s) return { ok: false, error: "invalid" };
    rows.push([i, safeText(s.name, 20), safeText(s.title, 40), safeText(s.text, 1500)]);
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: "busy" };
  try {
    const sheet = getStorySheet(t);
    if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).clearContent();
    sheet.getRange(2, 1, rows.length, 4).setValues(rows);
    if (t.id) {
      const all = topics();
      all.forEach((x) => {
        if (x.id !== t.id) return;
        if (d.title) { x.title = safeText(d.title, 40); x.sub = safeText(d.sub, 80); }
        x.count = count;
      });
      saveTopicList(all);
      t = all.filter((x) => x.id === t.id)[0] || t;
    } else {
      props().setProperty("count", String(count));
      t = { id: "", count: count };
    }
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove("stories" + sfx(t));
  const out = { ok: true, count: t.count, stories: readStories(t) };
  if (t.id) out.topic = pub(t);
  return out;
}

/** 시트 수식으로 해석되지 않게 */
function safeText(v, max) {
  const s = String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function getStorySheet(t) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const name = STORY_SHEET + sfx(t || { id: "" });
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(STORY_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange("A1:D1").setFontWeight("bold").setBackground("#fef3c7");
    sheet.setColumnWidth(4, 500);
    sheet.getRange("B:D").setNumberFormat("@").setWrap(true);
  }
  return sheet;
}

function castVote(t, d) {
  const story = Number(d.story);
  const device = String(d.device || "");
  if (!(story >= 1 && story <= t.count && story % 1 === 0) || !/^D-[0-9A-Z]{8}$/.test(device)) {
    return { ok: false, error: "invalid" };
  }
  if (!isOpen(t)) return { ok: false, error: "closed" };
  const r = round(t);
  const cache = CacheService.getScriptCache();
  const key = "v" + sfx(t) + r + ":" + device;
  const prev = cache.get(key);
  if (prev) return { ok: true, duplicate: true, story: Number(prev), round: r };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: "busy" };
  try {
    const time = Utilities.formatDate(new Date(), "Asia/Seoul", "HH:mm:ss");
    getVoteSheet(t).appendRow([time, story, device, r]);
  } finally {
    lock.releaseLock();
  }
  cache.put(key, String(story), 21600);
  return { ok: true, story: story, round: r };
}

/** 기기마다 첫 표만 세기 */
function tally(t) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(VOTE_SHEET + sfx(t));
  const counts = [];
  for (let i = 0; i < t.count; i++) counts.push(0);
  const r = round(t);
  const seen = {};
  let total = 0;
  if (sheet && sheet.getLastRow() > 1) {
    sheet.getRange(2, 2, sheet.getLastRow() - 1, 3).getValues().forEach((row) => {
      const s = Number(row[0]), dev = row[1];
      if (Number(row[2]) !== r || !dev || seen[dev] || !(s >= 1 && s <= t.count)) return;
      seen[dev] = true;
      counts[s - 1]++;
      total++;
    });
  }
  return { counts: counts, total: total };
}

/** 관리자 번호가 맞으면 사연별 득표, 아니면 총 참여 수만 */
function stats(t, d) {
  const n = tally(t);
  const out = { ok: true, total: n.total, open: isOpen(t), round: round(t) };
  if (canManage(t, d)) out.counts = n.counts;
  else if (d.pin) out.pinError = true;
  return out;
}

function setOpen(t, d, open) {
  if (!canManage(t, d)) return { ok: false, error: "pin" };
  if (open) props().deleteProperty("closed" + sfx(t));
  else props().setProperty("closed" + sfx(t), "1");
  return status(t);
}

/** 결과 화면의 [투표 초기화] 버튼: 그 주제의 기록을 지우고 새 회차로 다시 엽니다 */
function resetFromScreen(t, d) {
  if (!canManage(t, d)) return { ok: false, error: "pin" };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: "busy" };
  try {
    resetTopic(t);
  } finally {
    lock.releaseLock();
  }
  return status(t);
}

function resetTopic(t) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(VOTE_SHEET + sfx(t));
  if (sheet && sheet.getLastRow() > 1) sheet.deleteRows(2, sheet.getLastRow() - 1);
  props().setProperty("round" + sfx(t), String(round(t) + 1));
  props().deleteProperty("closed" + sfx(t));
}

/** 처음 한 번 편집기에서 실행: 탭 만들기 */
function setup() {
  getVoteSheet({ id: "" });
  getStorySheet({ id: "" });
}

/** 리허설 후 편집기에서 실행: 기본 주제의 기록을 지우고 새 회차로 투표를 다시 엽니다 */
function resetVotes() {
  resetTopic(topicOf({}));
}

function getVoteSheet(t) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const name = VOTE_SHEET + sfx(t);
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(VOTE_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange("A:A").setNumberFormat("@");
    const first = ss.getSheetByName("시트1") || ss.getSheetByName("Sheet1");
    if (first && first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);
  }
  if (!t.id && !ss.getSheetByName("투표 요약")) {
    const v = ss.insertSheet("투표 요약", 0);
    v.getRange("A1").setValue("기본 주제 사연별 득표 (현재 회차)").setFontWeight("bold").setFontSize(14);
    v.getRange("A3:B3").setValues([["사연번호", "득표"]]).setFontWeight("bold").setBackground("#fef3c7");
    for (let i = 1; i <= STORY_COUNT; i++) {
      v.getRange(3 + i, 1).setValue(i);
      v.getRange(3 + i, 2).setFormula(
        "=COUNTIFS('" + VOTE_SHEET + "'!B2:B," + i + ",'" + VOTE_SHEET + "'!D2:D,MAX('" + VOTE_SHEET + "'!D2:D))"
      );
    }
    v.getRange("A12").setValue("※ 최종 집계(같은 기기 중복 제외)는 결과 화면(race.html)의 숫자를 기준으로 하세요.")
      .setFontColor("#92400e");
  }
  return sheet;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
