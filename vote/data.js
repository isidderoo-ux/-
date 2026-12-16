// =====================================================================
//  사연 투표 + 결과 레이스 — 설정 파일
//  · 사연 7개의 제목/내용/이름을 아래 STORIES 에 넣으세요.
//  · 얼굴 사진은 이 저장소(공개)에 올리지 않습니다.
//    결과 화면(race.html)을 띄울 노트북에서 직접 사진을 골라 넣으면 그 노트북에만 저장돼요.
// =====================================================================

const EVENT_TITLE = "최고의 사연을 뽑아주세요!";
const EVENT_SUB = "가장 마음에 드는 사연 하나에 투표해 주세요 (1인 1표)";

// QR에 들어갈 투표 주소
const VOTE_PAGE_URL = "https://attend.iasis-ministry.org/vote/";

// vote/apps-script-vote.gs 를 새 구글 시트에 배포한 뒤 …/exec 주소를 넣으세요.
// 비워두면 투표가 저장되지 않습니다 (race.html 은 '연습' 버튼으로 가짜 데이터 레이스 가능).
const VOTE_URL = "";

// 결과 화면에서 득표 수(표 수와 %)를 보여줄지
const SHOW_COUNTS = true;

// 레이스 시간(초). 카운트다운 3초는 별도
const RACE_SECONDS = 20;

// name: 사연 올린 분 (레이스 캐릭터 이름표), title: 사연 제목, text: 투표 화면에 보일 사연 내용
// color: 레인/캐릭터 색, photo: (선택) 사진 파일 경로 — 공개 저장소이므로 비워두는 것을 권장
const STORIES = [
  { id: 1, name: "참가자 1", title: "사연 1 제목", text: "사연 1 내용을 여기에 적어주세요.", color: "#ef4444", photo: "" },
  { id: 2, name: "참가자 2", title: "사연 2 제목", text: "사연 2 내용을 여기에 적어주세요.", color: "#f97316", photo: "" },
  { id: 3, name: "참가자 3", title: "사연 3 제목", text: "사연 3 내용을 여기에 적어주세요.", color: "#eab308", photo: "" },
  { id: 4, name: "참가자 4", title: "사연 4 제목", text: "사연 4 내용을 여기에 적어주세요.", color: "#22c55e", photo: "" },
  { id: 5, name: "참가자 5", title: "사연 5 제목", text: "사연 5 내용을 여기에 적어주세요.", color: "#0ea5e9", photo: "" },
  { id: 6, name: "참가자 6", title: "사연 6 제목", text: "사연 6 내용을 여기에 적어주세요.", color: "#6366f1", photo: "" },
  { id: 7, name: "참가자 7", title: "사연 7 제목", text: "사연 7 내용을 여기에 적어주세요.", color: "#d946ef", photo: "" },
];

// 서버와 주고받는 공통 함수
async function voteApi(body) {
  if (!VOTE_URL) throw new Error("VOTE_URL 이 설정되지 않았어요");
  const res = await fetch(VOTE_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body),
  });
  return res.json();
}
