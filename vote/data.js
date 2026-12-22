// =====================================================================
//  사연 투표 + 결과 레이스 — 설정 파일
//  · 사연 8개(처음 기본값)의 제목/내용/이름을 아래 STORIES 에 넣으세요. 인원 수는 결과 화면 [✏️ 사연 수정]에서 2~10명으로 바꿀 수 있어요.
//  · 얼굴 사진은 이 저장소(공개)에 올리지 않습니다.
//    결과 화면(race.html)을 띄울 노트북에서 직접 사진을 골라 넣으면 그 노트북에만 저장돼요.
//  · 여기 내용은 "기본 주제"(주소에 ?t= 가 없을 때)입니다.
//    다른 주제는 결과 화면의 [➕ 새 주제]로 만들고, 사연·제목은 서버에 저장돼요.
// =====================================================================

let EVENT_TITLE = "최고의 사연을 뽑아주세요!";
let EVENT_SUB = "가장 마음에 드는 사연 하나에 투표해 주세요 (1인\u00a01표)";

// QR에 들어갈 투표 주소
const VOTE_PAGE_URL = "https://event.beommy.com/vote/";

// vote/apps-script-vote.gs 를 새 구글 시트에 배포한 뒤 …/exec 주소를 넣으세요.
// 비워두면 투표가 저장되지 않습니다 (race.html 은 '연습' 버튼으로 가짜 데이터 레이스 가능).
const VOTE_URL = "https://script.google.com/macros/s/AKfycbw9kqDd71G6y2qDuF32KP40En3ATDWafNyam8NCNB6GVIxKMdfRUL4eCN-u0ouxN1qkpQ/exec";

// 결과 화면에서 득표 수(표 수와 %)를 보여줄지
const SHOW_COUNTS = true;

// 레이스 시간(초). 카운트다운 3초는 별도
const RACE_SECONDS = 20;

// ※ 지금은 테스트용 예시 사연입니다. 실제 사연을 받으면 바꿔주세요.
// name: 사연 올린 분 (레이스 캐릭터 이름표), title: 사연 제목, text: 투표 화면에 보일 사연 내용
// color: 레인/캐릭터 색, photo: (선택) 사진 파일 경로 — 공개 저장소이므로 비워두는 것을 권장
const STORIES = [
  { id: 1, name: "김하늘", title: "엄마의 도시락 편지", color: "#ef4444", photo: "",
    text: "고3 때 매일 아침 엄마가 도시락에 작은 쪽지를 넣어주셨어요.\n그땐 친구들이 볼까 봐 몰래 버리곤 했는데, 얼마 전 엄마 서랍에서 제가 버린 줄 알았던 쪽지들을 다 모아두신 걸 봤어요.\n엄마, 그 쪽지 덕분에 1년을 버텼어요. 사랑해요." },
  { id: 2, name: "이도윤", title: "버스에서 생긴 일", color: "#f97316", photo: "",
    text: "출근길 만원 버스에서 꾸벅꾸벅 졸다가 옆 사람 어깨에 기대서 잤어요.\n깨어보니 무려 여섯 정거장이 지나 있었고, 그분이 '내릴 곳 지나셨죠?' 하며 웃으시더라고요.\n그분도 지각했다는 걸 나중에 알았어요. 그날의 천사님, 정말 감사합니다!" },
  { id: 3, name: "박서연", title: "할머니의 첫 문자", color: "#eab308", photo: "",
    text: "여든둘 우리 할머니가 경로당에서 휴대폰 문자 보내는 법을 배우셨어요.\n처음 온 문자가 'ㅅㄹㅎ'였는데, 한참 고민하다 전화드렸더니 '사랑해'를 쓰다가 손이 떨려서 못 쓰셨대요.\n세상에서 제일 긴 세 글자였어요." },
  { id: 4, name: "최준호", title: "아빠의 라면 레시피", color: "#22c55e", photo: "",
    text: "요리를 전혀 못 하시는 아빠가 딱 하나 자신 있는 게 라면이에요.\n제가 시험에 떨어진 날, 아빠가 말없이 계란 두 개 넣은 라면을 끓여주셨어요.\n그 라면이 왜 그렇게 짰는지, 지금 생각하면 제 눈물 때문이었던 것 같아요." },
  { id: 5, name: "정민지", title: "잃어버린 강아지", color: "#0ea5e9", photo: "",
    text: "산책하다 목줄이 풀려 우리 집 강아지 '콩이'를 잃어버렸어요.\n온 동네에 전단지를 붙이고 사흘 밤을 울었는데, 나흘째 아침 문을 여니 콩이가 옆집 할아버지 품에 안겨 있었어요.\n할아버지가 사흘 내내 맛있는 걸 먹여주셔서 살이 쪄서 돌아왔답니다." },
  { id: 6, name: "강태양", title: "첫 월급의 행방", color: "#6366f1", photo: "",
    text: "첫 월급으로 부모님께 빨간 내복을 사드리려고 했어요.\n그런데 요즘 내복 가게를 찾기가 너무 어려워서 결국 온라인으로 주문했는데, 사이즈를 잘못 골라 아빠가 엄마 내복을, 엄마가 아빠 내복을 입고 계세요.\n두 분 다 너무 좋다고 바꾸지 말라시네요." },
  { id: 7, name: "윤소망", title: "10년 만의 연락", color: "#d946ef", photo: "",
    text: "초등학교 때 이사 가면서 연락이 끊긴 단짝 친구가 있었어요.\n10년 동안 가끔 생각만 했는데, 올해 같은 회사 신입사원 교육장에서 옆자리에 앉은 사람이 바로 그 친구였어요.\n둘 다 이름표를 보고 동시에 소리 질러서 교육이 잠깐 멈췄답니다." },
  { id: 8, name: "임가람", title: "베란다의 방울토마토", color: "#14b8a6", photo: "",
    text: "코로나 때 심심해서 베란다에 방울토마토 모종 하나를 심었어요.\n매일 아침 물을 주며 말을 걸었더니 여름에 무려 백 개가 넘게 열렸어요.\n이웃들에게 나눠드렸더니 이제는 아파트 단지 전체가 '토마토 집'이라고 불러요." },
];

// =====================================================================
//  주제: 주소의 ?t=코드 로 구분. 없으면 기본 주제(위 STORIES)
//  주제마다 표·사연·사진·투표 완료 기록이 따로예요.
// =====================================================================
const TOPIC = (new URLSearchParams(location.search).get("t") || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12);
const topicKey = (k) => (TOPIC ? `${k}.${TOPIC}` : k);   // localStorage 키
const withTopic = (url, id = TOPIC) => url + (id ? `?t=${id}` : "");
const COLORS = [...STORIES.map((s) => s.color), "#84cc16", "#92400e"]; // 9·10번 색 추가
const MAX_COUNT = 10; // 인원 수는 2~10명 (결과 화면 [✏️ 수정]에서 조절)
const ITEM = TOPIC ? "후보" : "사연";
let topicInfo = null;

// 후보 수 맞추기 (STORIES 배열 자체를 고쳐서 다른 파일도 같은 배열을 봅니다)
function setCount(n) {
  while (STORIES.length > n) STORIES.pop();
  while (STORIES.length < n) {
    const id = STORIES.length + 1;
    STORIES.push({ id, name: `후보 ${id}`, title: "", text: "", color: COLORS[(id - 1) % COLORS.length], photo: "" });
  }
}
// 서버에서 받은 인원 수 반영 (기본 주제). 바뀌었으면 true
function applyCount(n) {
  n = Number(n);
  if (!(n >= 2 && n <= MAX_COUNT) || n === STORIES.length) return false;
  setCount(n);
  try { localStorage.setItem(topicKey("vote.count"), String(n)); } catch (e) {}
  return true;
}
// 서버에서 받은 주제 정보 반영. 후보 수가 바뀌었으면 true
function applyTopic(t) {
  if (!TOPIC || !t || t.id !== TOPIC) return false;
  const changed = !topicInfo || topicInfo.count !== t.count;
  topicInfo = t;
  EVENT_TITLE = t.title;
  EVENT_SUB = t.sub || "마음에 드는 후보 하나에 투표해 주세요 (1인\u00a01표)";
  setCount(t.count);
  try { localStorage.setItem(topicKey("vote.topic"), JSON.stringify(t)); } catch (e) {}
  return changed;
}
if (TOPIC) {
  STORIES.length = 0; // 기본 주제의 사연은 쓰지 않음
  try { applyTopic(JSON.parse(localStorage.getItem(topicKey("vote.topic")) || "null")); } catch (e) {}
} else {
  try { applyCount(localStorage.getItem("vote.count")); } catch (e) {} // 지난번에 받은 인원 수
}

// 서버와 주고받는 공통 함수
async function voteApi(body) {
  if (!VOTE_URL) throw new Error("VOTE_URL 이 설정되지 않았어요");
  const res = await fetch(VOTE_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(TOPIC ? { topic: TOPIC, ...body } : body),
  });
  return res.json();
}

// 서버("사연" 탭)에 저장된 최신 사연을 STORIES 에 덮어쓰기. 바뀐 게 있으면 true
function applyStories(list) {
  if (!Array.isArray(list)) return false;
  let changed = false;
  list.forEach((s) => {
    const st = STORIES.find((x) => x.id === Number(s && s.id));
    if (!st) return;
    ["name", "title", "text"].forEach((k) => {
      if (typeof s[k] === "string" && s[k] !== st[k]) { st[k] = s[k]; changed = true; }
    });
  });
  return changed;
}

// 지난번에 받아둔 사연을 먼저 보여주기 (서버 응답 오기 전 깜빡임 방지)
try { applyStories(JSON.parse(localStorage.getItem(topicKey("vote.stories")) || "null")); } catch (e) {}
const cacheStories = () => {
  try { localStorage.setItem(topicKey("vote.stories"), JSON.stringify(STORIES.map(({ id, name, title, text }) => ({ id, name, title, text })))); } catch (e) {}
};
