// 작가 신청 받기 — KV 바인딩 이름: SUB
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8' } });

export async function onRequestPost({ request, env }) {
  if (!env.SUB) return J({ ok: false, error: '저장소 연결 전이에요' }, 500);
  let d; try { d = await request.json(); } catch { return J({ ok: false, error: '잘못된 요청' }, 400); }
  const s = (v, n) => String(v || '').slice(0, n);
  const phone = s(d.phone, 11).replace(/\D/g, '');
  if (!s(d.name, 40).trim() || !/^01[016789]\d{7,8}$/.test(phone) || !s(d.title, 100).trim() || !s(d.body, 8000).trim())
    return J({ ok: false, error: '빈 칸을 확인해 주세요' }, 400);
  const ip = request.headers.get('cf-connecting-ip') || '';
  const lim = `lim:${ip}`; const n = +(await env.SUB.get(lim) || 0);
  if (n >= 10) return J({ ok: false, error: '오늘은 신청이 너무 많아요. 내일 다시 해 주세요' }, 429);
  await env.SUB.put(lim, String(n + 1), { expirationTtl: 86400 });
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const row = { id, at: new Date().toISOString(), name: s(d.name, 40), phone, book: s(d.book, 80), link: s(d.link, 300),
    title: s(d.title, 100), body: s(d.body, 8000), voice: s(d.voice, 20), music: s(d.music, 10), plan: s(d.plan, 10),
    hasRec: false, status: 'new' };
  if (d.voice === 'mine' && typeof d.rec === 'string' && d.rec.startsWith('data:audio')) {
    if (d.rec.length > 20_000_000) return J({ ok: false, error: '녹음이 너무 길어요 (5분 이내)' }, 400);
    await env.SUB.put(`rec:${id}`, d.rec); row.hasRec = true;
  }
  await env.SUB.put(`app:${id}`, JSON.stringify(row));
  return J({ ok: true, id });
}

// 관리자 목록: /api/apply?key=ADMIN_KEY
export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  if (!env.ADMIN_KEY || u.searchParams.get('key') !== env.ADMIN_KEY) return J({ ok: false }, 403);
  const rid = u.searchParams.get('rec');
  if (rid) { const r = await env.SUB.get(`rec:${rid}`); return J({ ok: !!r, rec: r }); }
  const list = await env.SUB.list({ prefix: 'app:' });
  const rows = await Promise.all(list.keys.map(k => env.SUB.get(k.name, 'json')));
  rows.sort((a, b) => (a.at < b.at ? 1 : -1));
  return J({ ok: true, rows });
}
