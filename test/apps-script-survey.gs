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
 *
 * ※ 코드를 고친 뒤에는 [배포] > [배포 관리] > 수정(연필) > 버전 "새 버전" 으로 다시 배포해야 반영됩니다.
 *
 * [시트 구성] "응답" 탭 한 줄 = 한 사람의 제출
 *   제출일시 | 소속 | 부 | 지역 | 이름 | 유형 | 날개 | 천 국 가 는 길 함 께 가 자(칸별 합계) | 1번 ~ 81번 답
 *   (유형 = 가장 높은 칸의 동물, 동점이면 " / " 로 함께 기록)
 */

const SHEET_NAME = "응답";
const N = 81;
const GROUPS = ["교역", "자문", "장년", "부녀", "청년"];
const SCORE_KEYS = ["천", "국", "가1", "는", "길", "함", "께", "가2", "자"];
const SCORE_LABELS = ["천(소)", "국(독수리)", "가(부엉이)", "는(원숭이)", "길(코끼리)", "함(강아지)", "께(고양이)", "가(사슴)", "자(호랑이)"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000); // 동시에 들어온 제출이 줄을 꼬지 않도록 순서대로 처리
  try {
    const d = JSON.parse(e.postData.contents);
    const answers = d.answers;
    if (GROUPS.indexOf(d.group) < 0 || !d.name || !Array.isArray(answers) || answers.length !== N ||
        !answers.every((v) => v >= 1 && v <= 5 && Math.floor(v) === v)) {
      return json({ ok: false, error: "invalid" });
    }
    const scores = d.scores || {};
    const row = [
      Utilities.formatDate(new Date(), "Asia/Seoul", "yyyy-MM-dd HH:mm:ss"),
      d.group, safeText(d.dept), safeText(d.region), safeText(d.name),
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

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    const headers = ["제출일시", "소속", "부", "지역", "이름", "유형", "날개"].concat(SCORE_LABELS);
    for (let i = 1; i <= N; i++) headers.push(i + "번");
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    sheet.setFrozenColumns(5);
    sheet.getRange("A:E").setNumberFormat("@");
    sheet.getRange(1, 6, 1, 11).setBackground("#eef2ff").setFontWeight("bold");
  }
  return sheet;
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
