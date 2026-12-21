// ===== 서버 함수: 연결 테스트용 =====
// 이 파일은 브라우저가 아니라 Vercel 서버에서 돌아간다.
// 주소 /api/hello 로 요청이 오면 {"message":"안녕"} 을 돌려준다.
// (나중에 API 키가 필요한 일은 이 api 폴더의 서버 함수에서 한다. CLAUDE.md "API 키" 규칙 참고)

module.exports = function handler(request, response) {
  // 늘 새로 물어보게: 중간에서 답을 저장해 두지 않음
  response.setHeader("Cache-Control", "no-store");
  response.status(200).json({ message: "안녕" });
};
