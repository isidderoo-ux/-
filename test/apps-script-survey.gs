/**
 * 구역(부서) 설문지 → 구글 시트 기록용 Apps Script
 *
 * [설정 방법]
 * 1. 구글 시트를 새로 만든 뒤 [확장 프로그램] > [Apps Script] 를 엽니다.
 * 2. 기본 코드를 지우고 이 파일 내용을 전부 붙여넣고 저장합니다.
 * 3. [배포] > [새 배포] > 유형 "웹 앱"
 *      - 다음 사용자 인증 정보로 실행: 나
 *      - 액세스 권한이 있는 사용자: 모든 사용자
 *    → [배포] 후 권한 승인, "웹 앱 URL"(…/exec)을 복사합니다.
 * 4. test/save.js 의 SAVE_URL 에 그 URL을 넣습니다.
 * 5. 시트는 관리자에게만 공유하세요. (응답 내용은 시트에만 저장되고 사이트에는 남지 않습니다)
 * 6. 아래 ADMIN_PASSWORD 를 원하는 비밀번호로 바꿉니다. 사이트의 test/admin.html 에서 이 비밀번호를 넣으면
 *    검사 인원과 유형별 비율·순위를 볼 수 있습니다. (비밀번호는 Apps Script 안에만 있고 사이트 소스에는 없습니다)
 *
 * ※ 코드를 고친 뒤에는 [배포] > [배포 관리] > 수정(연필) > 버전 "새 버전" 으로 다시 배포해야 반영됩니다.
 *
 * [시트 구성] "응답" 탭 한 줄 = 한 사람의 제출
 *   제출일시 | 소속 | 지역 | 구역 | 이름 | 유형 | 날개 | 천 국 가 는 길 함 께 가 자(칸별 합계) | 1번 ~ 81번 답
 *   (유형 = 가장 높은 칸의 동물, 동점이면 " / " 로 함께 기록)
 */

// ⚠️ 관리자 통계 비밀번호: Apps Script 편집기에서만 바꾸세요. (GitHub에는 실제 비밀번호를 올리지 마세요)
//    10번 연속 틀리면 10분간 잠깁니다.
const ADMIN_PASSWORD = "여기에_비밀번호";

const SHEET_NAME = "응답";
const N = 81;
const GROUPS = ["교역", "자문", "장년", "부녀", "청년", "학생"];
const SCORE_KEYS = ["천", "국", "가1", "는", "길", "함", "께", "가2", "자"];
const SCORE_LABELS = ["천(소)", "국(독수리)", "가(부엉이)", "는(원숭이)", "길(코끼리)", "함(강아지)", "께(고양이)", "가(사슴)", "자(호랑이)"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000); // 동시에 들어온 제출이 줄을 꼬지 않도록 순서대로 처리
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.action === "stats") return json(stats(d));
    if (d.action === "export") return json(exportAll(d));
    const answers = d.answers;
    if (GROUPS.indexOf(d.group) < 0 || !d.name || !Array.isArray(answers) || answers.length !== N ||
        !answers.every((v) => v >= 1 && v <= 5 && Math.floor(v) === v)) {
      return json({ ok: false, error: "invalid" });
    }
    const scores = d.scores || {};
    const row = [
      Utilities.formatDate(new Date(), "Asia/Seoul", "yyyy-MM-dd HH:mm:ss"),
      d.group, safeText(d.area != null ? d.area : d.dept), safeText(d.zone != null ? d.zone : d.region), safeText(d.name),
      safeText(d.result, 120), safeText(d.wing, 120),
    ]
      .concat(SCORE_KEYS.map((k) => Number(scores[k]) || 0))
      .concat(answers);
    getSheet().appendRow(row);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// 브라우저로 웹 앱 주소(…/exec)를 열면 배포 상태를 보여줌 (배포 확인용)
function doGet() {
  return json({ ok: true, app: "survey", version: 5, groups: GROUPS });
}

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    const headers = ["제출일시", "소속", "지역", "구역", "이름", "유형", "날개"].concat(SCORE_LABELS);
    for (let i = 1; i <= N; i++) headers.push(i + "번");
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    sheet.setFrozenColumns(5);
    sheet.getRange("A:E").setNumberFormat("@");
    sheet.getRange(1, 6, 1, 11).setBackground("#eef2ff").setFontWeight("bold");
  }
  // 예전 머리글(부·지역)을 지역·구역으로 바꿈
  if (sheet.getRange("C1").getValue() === "부") sheet.getRange("C1:D1").setValues([["지역", "구역"]]);
  return sheet;
}

// 관리자 통계용: 응답마다 소속·지역·구역과 최고점 칸(동점이면 여러 개)만 돌려줌. 이름과 답은 보내지 않음.
function stats(d) {
  const error = checkPassword(d);
  if (error) return { ok: false, error: error };
  const sheet = getSheet();
  const last = sheet.getLastRow();
  const rows = [];
  if (last >= 2) {
    const v = sheet.getRange(2, 1, last - 1, 16).getValues(); // 제출일시~이름, 유형, 날개, 칸별 합계 9개
    v.forEach((r) => {
      const sc = r.slice(7, 16).map(Number);
      const mx = Math.max.apply(null, sc);
      if (!(mx > 0)) return;
      const top = [];
      sc.forEach((x, i) => { if (x === mx) top.push(i); });
      rows.push({ t: String(r[0]).slice(0, 10), g: String(r[1]), d: String(r[2]), r: String(r[3]), top: top });
    });
  }
  return { ok: true, rows: rows };
}

// 관리자 엑셀 다운로드용: 비밀번호가 맞으면 "응답" 탭 전체(머리글 포함)를 돌려줌
function exportAll(d) {
  const error = checkPassword(d);
  if (error) return { ok: false, error: error };
  const sheet = getSheet();
  const values = sheet.getDataRange().getDisplayValues();
  return { ok: true, headers: values[0] || [], rows: values.slice(1) };
}

/** 비밀번호 확인. 틀리면 오류 코드, 맞으면 null. 10번 연속 틀리면 10분 잠금 */
function checkPassword(d) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get("adminFails") || 0);
  if (fails >= 10) return "locked";
  if (!ADMIN_PASSWORD || ADMIN_PASSWORD === "여기에_비밀번호") return "not_configured";
  if (String(d.password || "") !== ADMIN_PASSWORD) {
    cache.put("adminFails", String(fails + 1), 600);
    return "auth";
  }
  cache.remove("adminFails");
  return null;
}

// (나중에 쓸 수 있도록) 며칠 지난 응답 지우기. 쓰려면 편집기 [트리거]에서 이 함수를 매일 실행하도록 추가하세요.
const KEEP_DAYS = 7;
function deleteOldResponses() {
  const sheet = getSheet();
  const last = sheet.getLastRow();
  if (last < 2) return;
  const cutoff = Utilities.formatDate(new Date(Date.now() - KEEP_DAYS * 86400000), "Asia/Seoul", "yyyy-MM-dd HH:mm:ss");
  const times = sheet.getRange(2, 1, last - 1, 1).getValues();
  for (let i = times.length - 1; i >= 0; i--) {
    if (String(times[i][0]) < cutoff) sheet.deleteRow(i + 2);
  }
}

function safeText(v, max) {
  const s = String(v || "").trim().slice(0, max || 30);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
