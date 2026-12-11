/**
 * 애니어그램 검사 결과 → 구글 시트 기록용 Apps Script (출석·카드 시트와 별도)
 *
 * [설정 방법]
 * 1. 구글 드라이브에서 새 구글 시트를 만듭니다. (예: "애니어그램 검사 결과")
 * 2. 상단 메뉴 [확장 프로그램] > [Apps Script] 를 엽니다.
 * 3. 기본 코드를 지우고 이 파일 내용을 전부 붙여넣은 뒤 저장합니다.
 * 4. 편집기 위쪽에서 함수 "setup" 을 골라 [실행] → 권한 승인 → "검사결과" 탭이 만들어집니다.
 * 5. [배포] > [새 배포] > 톱니바퀴에서 유형 "웹 앱"
 *      - 다음 사용자 인증 정보로 실행: 나
 *      - 액세스 권한이 있는 사용자: 모든 사용자
 *    → [배포] 후 나오는 "웹 앱 URL"(…/exec)을 복사합니다.
 * 6. 그 주소를 enneagram/index.html 의 RESULT_URL 에 넣습니다.
 *
 * [기록 내용] 한 사람이 검사를 마칠 때마다 "검사결과" 탭에 한 줄:
 *   날짜, 시간, 소속, 부서, 지역, 이름, 대표유형, 9개 유형 점수(천 국 가 는 길 함 께 가 자), 문항별 응답(1~81), 응답ID
 *   같은 응답ID가 다시 오면(재전송) 중복으로 기록하지 않습니다.
 *
 * ※ 코드를 고친 뒤에는 [배포] > [배포 관리] > 수정(연필) > 버전 "새 버전" 으로 다시 배포해야 반영됩니다.
 */

const RES_SHEET = "검사결과";
const GROUPS = ["교역", "자문", "장년", "부녀", "청년"];
const TYPE_HEADERS = ["천(1)", "국(3)", "가(5)", "는(7)", "길(9)", "함(2)", "께(4)", "가(6)", "자(8)"];
const N_Q = 81;

function headers() {
  const h = ["날짜", "시간", "소속", "부서", "지역", "이름", "대표유형"].concat(TYPE_HEADERS);
  for (let i = 1; i <= N_Q; i++) h.push("Q" + i);
  h.push("응답ID");
  return h;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.action !== "enneagram") return json({ ok: false, error: "unknown" });
    return json(record(d));
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function record(d) {
  const id = String(d.id || "");
  const time = String(d.time || "");
  const ans = d.answers;
  if (!/^E-[0-9A-Z]{6,20}$/.test(id) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time) ||
      GROUPS.indexOf(d.group) < 0 || !Array.isArray(ans) || ans.length !== N_Q ||
      ans.some((v) => [1, 2, 3, 4, 5].indexOf(v) < 0)) {
    return { ok: false, error: "invalid" };
  }
  const sheet = getSheet();
  const idCol = headers().length;
  if (sheet.getLastRow() > 1) {
    const found = sheet.getRange(2, idCol, sheet.getLastRow() - 1, 1)
      .createTextFinder(id).matchEntireCell(true).findNext();
    if (found) return { ok: true, duplicate: true };
  }
  // 점수는 서버에서 다시 계산 (열 번호: 0=천 … 8=자)
  const scores = Array(9).fill(0);
  ans.forEach((v, i) => { scores[COLS[i]] += v; });
  const max = Math.max.apply(null, scores);
  const top = scores.map((v, k) => (v === max ? TYPE_HEADERS[k] : "")).filter(String).join(", ");
  sheet.appendRow([time.slice(0, 10), time.slice(11), d.group, safeText(d.dept), safeText(d.area), safeText(d.name), top]
    .concat(scores, ans, [id]));
  return { ok: true };
}

// 문항 1~81이 어느 열(유형)에 들어가는지 — 원본 검사지 기준
const COLS = [2,7,0,6,5,2,0,3,6,7,3,7,2,0,5,1,3,2,0,7,8,4,0,6,8,4,7,5,3,1,5,1,8,4,8,6,4,2,4,4,2,6,2,6,1,3,6,0,4,1,7,0,6,8,7,3,5,5,7,8,7,0,3,2,8,1,5,3,4,8,1,0,1,2,3,4,1,5,6,8,5];

function setup() { getSheet(); }

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(RES_SHEET);
  if (!sh) {
    sh = ss.insertSheet(RES_SHEET);
    const h = headers();
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight("bold").setBackground("#eef0ff");
    sh.setFrozenRows(1);
    sh.setFrozenColumns(6);
  }
  return sh;
}

function safeText(v) {
  let s = String(v || "").trim().slice(0, 40);
  if (/^[=+\-@]/.test(s)) s = "'" + s; // 수식으로 해석되지 않도록
  return s;
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
