/**
 * 출결봇이 보낸 전도단 QR 자동 반영 (동해 PC 사이니지 Apps Script에 새 파일로 추가)
 *
 * 출결봇(@donghae_attend_bot)이 보낸 사진만 받아서, ⭐ QR 자리로 정해 둔 미디어를 새 사진으로 바꿉니다.
 * QR 자리를 정하지 않았으면 "전도단 QR"이라는 이름의 미디어를 바꾸고, 그것도 없으면 새로 만듭니다.
 * 그 미디어를 틀고 있는 화면과 예약에 그대로 반영되고, 등록된 관리자에게 채팅으로 알려 줍니다.
 * 다른 봇의 메시지는 전부 무시하고, 봇에게는 답장하지 않습니다. (봇끼리 끝없이 주고받는 것 방지)
 *
 * 연결: apps-script-signage.gs 의 tgOnMessage 에서 봇이 보낸 메시지를 여기로 넘깁니다.
 *   (전에 붙여넣은 코드에 그 줄이 없으면 "// 1:1 채팅만" 줄 바로 아래에 넣어 주세요)
 *   if (m.from.is_bot) return tgOnAttendBot(m);
 * 두 봇 모두 @BotFather 에서 Bot-to-Bot Communication Mode 가 켜져 있어야 합니다.
 */
const ATTEND_BOT = "donghae_attend_bot";
const ATTEND_MEDIA = "전도단 QR"; // ⭐ QR 자리가 없을 때 쓰는 미디어 이름

function tgOnAttendBot(m) {
  if (String(m.from.username || "").toLowerCase() !== ATTEND_BOT || !m.photo) return;
  const failed = "⚠️ 출결봇이 보낸 전도단 QR을 넣지 못했어요.\n출결봇 대화방에 온 QR 사진을 이 채팅에 직접 보내 주세요.";
  try {
    const f = m.photo[m.photo.length - 1];
    const info = tgApi("getFile", { file_id: f.file_id });
    if (!info.ok) return tgBroadcast(failed);
    const r = UrlFetchApp.fetch("https://api.telegram.org/file/bot" + tgToken() + "/" + info.result.file_path, { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return tgBroadcast(failed);

    const st = getState();
    const old = slotMedia(st) || st.media.filter((x) => x.name === ATTEND_MEDIA && x.type === "image")[0];
    const name = old ? old.name : ATTEND_MEDIA;
    const res = saveFile(r.getContent(), "image/jpeg", "image", name + ".jpg", old ? old.id : "");
    if (!res.ok) return tgBroadcast(failed);

    Object.keys(tgUsers()).forEach((uid) => { try { tgApi("sendPhoto", { chat_id: uid, photo: f.file_id }); } catch (e) {} });
    const u = res.usage || { screens: 0, schedules: 0 };
    tgBroadcast(
      "📌 출결봇이 보낸 전도단 QR을 " + (res.slot && res.slot === res.replaced ? "⭐ QR 자리(" + name + ")에" : "\"" + name + "\"에") + " 넣었어요.\n" +
      (u.screens || u.schedules
        ? "지금 틀고 있는 화면 " + u.screens + "곳, 예약 " + u.schedules + "개에 자동으로 들어가요."
        : "아직 이 QR을 쓰는 화면이나 예약이 없어요. 띄울 화면을 고르거나, 관리 페이지에서 \"" + name + "\"(으)로 예약을 만들어 주세요."),
      tgScreenKb("go", res.replaced || res.added));
  } catch (err) {
    console.log("attend qr error " + err);
    tgBroadcast(failed);
  }
}
