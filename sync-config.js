// ===== 기기 연동 설정 =====
// SUPABASE-설정.md를 따라 Supabase 프로젝트를 만든 뒤, 아래 따옴표 안에 두 값을 붙여 넣으세요.
// 비어 있으면 연동 기능은 꺼진 채로 앱이 그대로 돌아가요.
//
// 이 열쇠(Publishable key 또는 anon key)는 공개돼도 괜찮게 만들어진 열쇠예요.
// 기록은 로그인한 본인만 읽고 쓸 수 있게 Supabase 쪽 규칙으로 막혀 있어요.
// 단, "secret key"나 "service_role" 열쇠는 절대 여기에 넣지 마세요 (모든 기록을 열 수 있는 열쇠예요).

// globalThis = 브라우저(sync.js)와 서버 함수(api/analyze.js) 양쪽에서 읽을 수 있는 자리
globalThis.SYNC_CONFIG = {
  // 예: "https://abcdefghijklmn.supabase.co"
  supabaseUrl: "https://vnmnbiekeergmkrkohjg.supabase.co/rest/v1/",
  // 예: "sb_publishable_..." 또는 "eyJhbGciOi..."로 시작하는 긴 글자
  supabaseAnonKey: "sb_publishable_JNwANq8nqTemviC4gAFaKA__E6MXygD",
};
