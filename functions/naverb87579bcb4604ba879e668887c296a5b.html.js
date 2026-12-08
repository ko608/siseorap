// 네이버 소유 확인 — 주소 그대로(.html 붙은 채) 바로 응답 (Pages 자동 리다이렉트 피하기)
export const onRequestGet = () => new Response('naver-site-verification: naverb87579bcb4604ba879e668887c296a5b.html', { headers: { 'content-type': 'text/html; charset=utf-8' } });
