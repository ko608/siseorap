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

// 관리자: 비밀번호는 처음 접속 때 정해서 KV에 해시로 저장 (ADMIN_KEY 환경변수가 있으면 그것도 허용)
async function sha(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('siseorap:' + t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function isAdmin(env, key) {
  if (!key) return false;
  if (env.ADMIN_KEY && key === env.ADMIN_KEY) return true;
  const h = await env.SUB.get('admin:hash'); return !!h && h === await sha(key);
}

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  if (!env.SUB) return J({ ok: false, error: '저장소 연결 전이에요' }, 500);
  if (u.searchParams.get('setup') === '1') return J({ ok: true, needSetup: !(await env.SUB.get('admin:hash')) && !env.ADMIN_KEY });
  const key = request.headers.get('x-admin-key') || '';
  if (!(await isAdmin(env, key))) return J({ ok: false, error: '비밀번호가 맞지 않아요' }, 403);
  const rid = u.searchParams.get('rec');
  if (rid) { const r = await env.SUB.get(`rec:${rid}`); return J({ ok: !!r, rec: r }); }
  const list = await env.SUB.list({ prefix: 'app:' });
  const rows = (await Promise.all(list.keys.map(k => env.SUB.get(k.name, 'json')))).filter(Boolean);
  rows.sort((a, b) => (a.at < b.at ? 1 : -1));
  return J({ ok: true, rows });
}

// 관리자 동작: 처음 비밀번호 정하기 / 상태 바꾸기
export async function onRequestPut({ request, env }) {
  if (!env.SUB) return J({ ok: false }, 500);
  let d; try { d = await request.json(); } catch { return J({ ok: false }, 400); }
  if (d.act === 'setup') {
    if (await env.SUB.get('admin:hash') || env.ADMIN_KEY) return J({ ok: false, error: '이미 비밀번호가 정해져 있어요' }, 403);
    if (String(d.pw || '').length < 6) return J({ ok: false, error: '6자 이상으로 정해 주세요' }, 400);
    await env.SUB.put('admin:hash', await sha(d.pw)); return J({ ok: true });
  }
  if (!(await isAdmin(env, request.headers.get('x-admin-key') || ''))) return J({ ok: false, error: '비밀번호가 맞지 않아요' }, 403);
  if (d.act === 'status' && d.id) {
    const row = await env.SUB.get(`app:${d.id}`, 'json'); if (!row) return J({ ok: false }, 404);
    row.status = String(d.status || 'new').slice(0, 10); await env.SUB.put(`app:${d.id}`, JSON.stringify(row)); return J({ ok: true });
  }
  return J({ ok: false }, 400);
}
