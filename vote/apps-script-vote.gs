/**
 * 사연 투표용 Apps Script (출석·카드 시트와 별도)
 *
 * [설정 방법]
 * 1. 구글 드라이브에서 새 구글 시트를 만듭니다. (예: "사연 투표")
 * 2. 상단 메뉴 [확장 프로그램] > [Apps Script] 를 엽니다.
 * 3. 기본 코드를 지우고 이 파일 내용을 전부 붙여넣습니다.
 * 4. ★ 아래 ADMIN_PIN 을 원하는 숫자로 바꾸고 저장합니다. (결과 화면에서 입력하는 관리자 번호)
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
 *  - 사연(이름/제목/내용)은 결과 화면의 [✏️ 사연 수정] 버튼(관리자 번호 필요)이나
 *    시트의 "사연" 탭에서 고칠 수 있습니다. 투표 화면은 열릴 때마다 최신 사연을 불러옵니다.
 *
 * ※ 코드를 고친 뒤에는 [배포] > [배포 관리] > 수정(연필) > 버전 "새 버전" 으로 다시 배포해야 반영됩니다.
 */

const ADMIN_PIN = "0000"; // ★ 꼭 바꾸세요
const VOTE_SHEET = "투표";
const VOTE_HEADERS = ["시간", "사연번호", "기기ID", "회차"];
const STORY_COUNT = 7;
const STORY_SHEET = "사연";
const STORY_HEADERS = ["번호", "이름", "제목", "내용"];

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.action === "vote") return json(castVote(d));
    if (d.action === "status") return json(status());
    if (d.action === "stats") return json(stats(d));
    if (d.action === "saveStories") return json(saveStories(d));
    if (d.action === "close" || d.action === "open") return json(setOpen(d, d.action === "open"));
    if (d.action === "reset") return json(resetFromScreen(d));
    return json({ ok: false, error: "unknown" });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

function props() { return PropertiesService.getScriptProperties(); }
function round() { return Number(props().getProperty("round") || "1"); }
function isOpen() { return props().getProperty("closed") !== "1"; }

function status() {
  return { ok: true, open: isOpen(), round: round(), stories: readStories() };
}

/** "사연" 탭 읽기 (30초 캐시). 비어 있으면 null → 화면은 data.js 의 사연을 씁니다 */
function readStories() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get("stories");
  if (hit) return hit === "none" ? null : JSON.parse(hit);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(STORY_SHEET);
  let list = null;
  if (sheet && sheet.getLastRow() > 1) {
    list = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getDisplayValues()
      .map((r) => ({ id: Number(r[0]), name: r[1], title: r[2], text: r[3] }))
      .filter((s) => s.id >= 1 && s.id <= STORY_COUNT && (s.name || s.title || s.text));
    if (!list.length) list = null;
  }
  const str = list ? JSON.stringify(list) : "none";
  if (str.length < 90000) cache.put("stories", str, 30);
  return list;
}

/** 결과 화면에서 사연 저장 (관리자 번호 필요) */
function saveStories(d) {
  if (String(d.pin || "") !== ADMIN_PIN) return { ok: false, error: "pin" };
  const list = Array.isArray(d.stories) ? d.stories : [];
  const rows = [];
  for (let i = 1; i <= STORY_COUNT; i++) {
    const s = list.filter((x) => Number(x && x.id) === i)[0];
    if (!s) return { ok: false, error: "invalid" };
    rows.push([i, safeText(s.name, 20), safeText(s.title, 40), safeText(s.text, 1500)]);
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: "busy" };
  try {
    const sheet = getStorySheet();
    if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).clearContent();
    sheet.getRange(2, 1, rows.length, 4).setValues(rows);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove("stories");
  return { ok: true, stories: readStories() };
}

/** 시트 수식으로 해석되지 않게 */
function safeText(v, max) {
  const s = String(v == null ? "" : v).replace(/\r/g, "").trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function getStorySheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(STORY_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(STORY_SHEET);
    sheet.appendRow(STORY_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange("A1:D1").setFontWeight("bold").setBackground("#fef3c7");
    sheet.setColumnWidth(4, 500);
    sheet.getRange("B:D").setNumberFormat("@").setWrap(true);
  }
  return sheet;
}

function castVote(d) {
  const story = Number(d.story);
  const device = String(d.device || "");
  if (!(story >= 1 && story <= STORY_COUNT && story % 1 === 0) || !/^D-[0-9A-Z]{8}$/.test(device)) {
    return { ok: false, error: "invalid" };
  }
  if (!isOpen()) return { ok: false, error: "closed" };
  const r = round();
  const cache = CacheService.getScriptCache();
  const key = "v" + r + ":" + device;
  const prev = cache.get(key);
  if (prev) return { ok: true, duplicate: true, story: Number(prev), round: r };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: "busy" };
  try {
    const time = Utilities.formatDate(new Date(), "Asia/Seoul", "HH:mm:ss");
    getVoteSheet().appendRow([time, story, device, r]);
  } finally {
    lock.releaseLock();
  }
  cache.put(key, String(story), 21600);
  return { ok: true, story: story, round: r };
}

/** 기기마다 첫 표만 세기 */
function tally() {
  const sheet = getVoteSheet();
  const counts = [];
  for (let i = 0; i < STORY_COUNT; i++) counts.push(0);
  const r = round();
  const seen = {};
  let total = 0;
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 2, sheet.getLastRow() - 1, 3).getValues().forEach((row) => {
      const s = Number(row[0]), dev = row[1];
      if (Number(row[2]) !== r || !dev || seen[dev] || !(s >= 1 && s <= STORY_COUNT)) return;
      seen[dev] = true;
      counts[s - 1]++;
      total++;
    });
  }
  return { counts: counts, total: total };
}

/** 관리자 번호가 맞으면 사연별 득표, 아니면 총 참여 수만 */
function stats(d) {
  const t = tally();
  const out = { ok: true, total: t.total, open: isOpen(), round: round() };
  if (String(d.pin || "") === ADMIN_PIN) out.counts = t.counts;
  else if (d.pin) out.pinError = true;
  return out;
}

function setOpen(d, open) {
  if (String(d.pin || "") !== ADMIN_PIN) return { ok: false, error: "pin" };
  if (open) props().deleteProperty("closed");
  else props().setProperty("closed", "1");
  return status();
}

/** 결과 화면의 [투표 초기화] 버튼: 관리자 번호가 맞으면 resetVotes 와 같은 일을 합니다 */
function resetFromScreen(d) {
  if (String(d.pin || "") !== ADMIN_PIN) return { ok: false, error: "pin" };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: "busy" };
  try {
    resetVotes();
  } finally {
    lock.releaseLock();
  }
  return status();
}

/** 처음 한 번 편집기에서 실행: 탭 만들기 */
function setup() {
  getVoteSheet();
  getStorySheet();
}

/** 리허설 후 편집기에서 실행: 기록을 지우고 새 회차로 투표를 다시 엽니다 */
function resetVotes() {
  const sheet = getVoteSheet();
  if (sheet.getLastRow() > 1) sheet.deleteRows(2, sheet.getLastRow() - 1);
  props().setProperty("round", String(round() + 1));
  props().deleteProperty("closed");
}

function getVoteSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(VOTE_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(VOTE_SHEET);
    sheet.appendRow(VOTE_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange("A:A").setNumberFormat("@");
    const first = ss.getSheetByName("시트1") || ss.getSheetByName("Sheet1");
    if (first && first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);
  }
  if (!ss.getSheetByName("투표 요약")) {
    const v = ss.insertSheet("투표 요약", 0);
    v.getRange("A1").setValue("사연별 득표 (기기당 첫 표만, 현재 회차)").setFontWeight("bold").setFontSize(14);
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
