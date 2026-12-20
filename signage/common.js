// =====================================================================
//  층별 PC 사이니지 — 공통 설정
//  signage/apps-script-signage.gs 를 새 구글 시트에 배포한 뒤
//  나오는 "웹 앱 URL"(…/exec)을 아래 SIGNAGE_URL 에 넣으세요.
// =====================================================================
const SIGNAGE_URL = "https://script.google.com/macros/s/AKfycbzBIXMXvv2_yZCYQX8L5IBlxD2wzIL9sICYavArIoxr-kaqb-LpTcX3UPHrfwY2FXUF3w/exec";

// 구글 드라이브 API 키 (100MB 넘는 드라이브 영상 재생용, 없으면 "")
// 구글 클라우드 콘솔에서 만들고, "웹사이트 제한: https://event.beommy.com/*" + "API 제한: Google Drive API" 로 묶어 두세요.
// 이 키로는 "링크가 있는 모든 사용자"로 공유된 파일을 읽는 것만 할 수 있어요.
const DRIVE_API_KEY = "";

// 각 PC에서 띄울 송출 화면 주소 (관리 페이지의 "PC 설치"에 그대로 보여줍니다)
const SIGNAGE_PAGE = "https://event.beommy.com/signage/";

async function sgApi(body, timeoutMs) {
  if (!SIGNAGE_URL) throw new Error("nourl");
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs || 20000);
  try {
    const res = await fetch(SIGNAGE_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// ---------- 링크 해석: 구글 드라이브 / 유튜브 / 일반 파일 ----------
function sgDriveId(url) {
  const m = String(url).match(/drive\.google\.com\/(?:file\/d\/|open\?(?:.*&)?id=|uc\?(?:.*&)?id=)([A-Za-z0-9_-]{10,})/) ||
    String(url).match(/(?:drive\.usercontent\.google\.com\/download\?(?:.*&)?id=|lh3\.googleusercontent\.com\/d\/)([A-Za-z0-9_-]{10,})/);
  return m ? m[1] : "";
}
function sgYoutubeId(url) {
  const m = String(url).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : "";
}
/** 링크만 보고 종류 추측. 드라이브 링크는 알 수 없어서 "" */
function sgGuessType(url) {
  if (sgYoutubeId(url)) return "youtube";
  if (sgDriveId(url)) return "";
  const path = String(url).split(/[?#]/)[0].toLowerCase();
  if (/\.(jpe?g|png|gif|webp|avif|bmp|svg)$/.test(path)) return "image";
  if (/\.(mp4|webm|m4v|mov|ogv)$/.test(path)) return "video";
  return "web";
}
/** 공유 링크를 화면에서 바로 열 수 있는 주소로 바꿈 */
function sgNormalizeUrl(url, type) {
  url = String(url).trim();
  const did = sgDriveId(url);
  if (did && type === "image") return "https://lh3.googleusercontent.com/d/" + did;
  if (did && type === "video") return "https://drive.usercontent.google.com/download?id=" + did + "&export=download&confirm=t";
  const yid = sgYoutubeId(url);
  if (yid && type === "youtube") return "https://www.youtube.com/watch?v=" + yid;
  return url;
}
/** 미리보기 그림 주소 (없으면 "") */
function sgThumbUrl(m) {
  if (!m) return "";
  if (m.type === "image") {
    const did = sgDriveId(m.url);
    return did ? "https://lh3.googleusercontent.com/d/" + did + "=w640" : m.url;
  }
  if (m.type === "youtube") {
    const y = sgYoutubeId(m.url);
    return y ? "https://i.ytimg.com/vi/" + y + "/hqdefault.jpg" : "";
  }
  if (m.type === "video") {
    const did = sgDriveId(m.url);
    return did ? "https://drive.google.com/thumbnail?id=" + did + "&sz=w640" : "";
  }
  return "";
}
const SG_TYPE_LABEL = { image: "이미지", video: "영상", web: "웹페이지", youtube: "유튜브" };

function sgEsc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- 분할 화면 모양 ----------
// zones: 칸마다 [왼쪽%, 위%, 너비%, 높이%]. 칸 순서 = 송출 창의 1번 칸, 2번 칸…
// ※ 서버(apps-script-signage.gs)의 LAYOUT_ZONES 에도 칸 수를 똑같이 적어야 합니다.
const SG_LAYOUTS = {
  full: { name: "전체 화면", zones: [[0, 0, 100, 100]] },
  lr:   { name: "좌우 2분할", zones: [[0, 0, 50, 100], [50, 0, 50, 100]] },
  tb:   { name: "위아래 2분할", zones: [[0, 0, 100, 50], [0, 50, 100, 50]] },
  c3:   { name: "좌우 3분할", zones: [[0, 0, 33.3333, 100], [33.3333, 0, 33.3334, 100], [66.6667, 0, 33.3333, 100]] },
  l3:   { name: "큰 화면 + 작은 2개", zones: [[0, 0, 66.6667, 100], [66.6667, 0, 33.3333, 50], [66.6667, 50, 33.3333, 50]] },
  g4:   { name: "4분할", zones: [[0, 0, 50, 50], [50, 0, 50, 50], [0, 50, 50, 50], [50, 50, 50, 50]] },
};

// ---------- 화면에서 내용이 나오는 영역 (세로형 모니터용) ----------
const SG_FRAMES = { full: "전체 화면", square: "가운데 정사각형", wide: "가운데 16:9" };
