// 하네뜨 백오피스 접속 정보. 둘 다 브라우저에 드러나도 되는 값이다(표마다 잠금이 지킨다).
// 여기에 넣으면 안 되는 것: service_role / secret 열쇠, DB 비밀번호.
window.HANETTE_CONFIG = {
  url: "https://xhyisbqxntbrtcumiabn.supabase.co",            // 예: https://xxxxxxxx.supabase.co  (Project Settings → Data API → Project URL)
  publishableKey: "sb_publishable_PXESFTuGAZVLOvCHiBbZHg_ZKGU72qp"  // sb_publishable_... 로 시작하는 열쇠 (Project Settings → API Keys)
};
