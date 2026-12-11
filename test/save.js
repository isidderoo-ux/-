// ===== 결과 저장 방법 =====
// 저장 위치(NAS, 구글 시트 등)가 정해지면 이 파일만 바꾸면 됩니다.
// SAVE_URL 이 비어 있으면 서버로 보내지 않고 이 휴대폰에만 기록합니다(시험용).
//
// 보내는 내용(JSON):
// { submittedAt, group, area(지역 번호), zone(구역 번호), name, dept(=area), region(=zone),
//   answers: [81개 숫자 1~5], scores: {천,국,가1,는,길,함,께,가2,자 칸별 합계} }

window.SAVE_URL = "https://script.google.com/macros/s/AKfycby50fpv10qoNlG3Ie-G39-6W3-716-lrApu8AkU9qkskBbSmd1xTq9nLVz-4h4hoQ/exec";

window.saveResult = async function (payload) {
  if (!window.SAVE_URL) {
    const list = JSON.parse(localStorage.getItem("survey_local_results") || "[]");
    list.push(payload);
    localStorage.setItem("survey_local_results", JSON.stringify(list));
    return { ok: true, local: true };
  }
  // text/plain 으로 보내면 Apps Script·대부분의 서버에서 사전 요청(CORS preflight) 없이 받습니다.
  const res = await fetch(window.SAVE_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("저장 실패 (" + res.status + ")");
  const out = await res.json().catch(() => ({ ok: true }));
  if (out.ok === false) throw new Error("저장 거부: " + out.error);
  return { ok: true };
};
