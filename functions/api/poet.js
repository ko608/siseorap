// 시인·시 저장 (KV: SUB)
// poet:<slug>  poem:<slug>:<id>  rec:<slug>:<id>  sess:<token>  poets(index)
import { J, sha, isAdmin, rid, s } from '../_lib/util.js';
import { SAMPLES } from '../_lib/samples.js';

const MOODS = ['spring', 'longing', 'river', 'night', 'prayer', 'autumn', 'winter', 'home'];
const pubPoet = p => ({ slug: p.slug, name: p.name, kind: p.kind || '', bio: p.bio, book: p.book, link: p.link, photo: p.photo || '', count: p.count || 0, stage: p.stage || '' });
// 공감(하트) 수: likes:<slug>:<id> = 숫자
async function likes(env, slug) { const l = await env.SUB.list({ prefix: `likes:${slug}:` }); const o = {}; await Promise.all(l.keys.map(async k => { o[k.name.split(':')[2]] = +(await env.SUB.get(k.name)) || 0; })); return o; }

async function index(env) { return (await env.SUB.get('poets', 'json')) || []; }
async function saveIndex(env, list) { await env.SUB.put('poets', JSON.stringify(list)); }
async function getPoet(env, slug) { return slug ? env.SUB.get('poet:' + slug, 'json') : null; }
async function poems(env, slug) {
  const l = await env.SUB.list({ prefix: `poem:${slug}:` });
  const rows = (await Promise.all(l.keys.map(k => env.SUB.get(k.name, 'json')))).filter(Boolean);
  return rows.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.at < b.at ? -1 : 1));
}
async function authed(env, token, slug) { if (!token) return false; const v = await env.SUB.get('sess:' + token); return v === slug; }
async function limit(env, key, max) { const n = +(await env.SUB.get(key) || 0); if (n >= max) return false; await env.SUB.put(key, String(n + 1), { expirationTtl: 3600 }); return true; }
async function refreshCount(env, slug) {
  const p = await getPoet(env, slug); if (!p) return; const all = await poems(env, slug); const n = all.filter(x => !x.priv).length;
  p.count = n; p.total = all.length;   // count = 공개한 시만 (목록에 보이는 수), total = 비공개 포함 await env.SUB.put('poet:' + slug, JSON.stringify(p));
  const list = await index(env); const i = list.findIndex(x => x.slug === slug); if (i >= 0) { list[i].count = n; await saveIndex(env, list); }
}

export { getPoet, poems, index, pubPoet };
export async function onRequestGet({ request, env }) {
  if (!env.SUB) return J({ ok: false, error: '저장소 연결 전' }, 500);
  const u = new URL(request.url), q = k => u.searchParams.get(k);
  if (q('list')) return J({ ok: true, poets: (await index(env)).filter(p => !p.hidden && p.count > 0).map(pubPoet), samples: Object.values(SAMPLES).map(x => pubPoet(x.poet)) });
  if (q('admin')) {
    if (!(await isAdmin(env, request.headers.get('x-admin-key')))) return J({ ok: false, error: '비밀번호가 맞지 않아요' }, 403);
    return J({ ok: true, poets: (await index(env)).sort((a, b) => (a.at < b.at ? 1 : -1)) });
  }
  const slug = s(q('s'), 40);
  if (SAMPLES[slug]) { const lk = await likes(env, slug); return J({ ok: true, poet: pubPoet(SAMPLES[slug].poet), poems: SAMPLES[slug].poems.map(x => ({ ...x, likes: lk[x.id] || 0 })), me: false, sample: true }); }
  const p = await getPoet(env, slug);
  if (!p) return J({ ok: false, error: '없는 서랍이에요' }, 404);
  const me = await authed(env, request.headers.get('x-token'), slug);
  if (q('rec')) { const rid2 = s(q('rec'), 20); if (!me) { const pm = await env.SUB.get(`poem:${slug}:${rid2}`, 'json'); if (pm && pm.priv) return J({ ok: false }, 404); }
    const r = await env.SUB.get(`rec:${slug}:${rid2}`); return J({ ok: !!r, rec: r }); }
  if (p.hidden && !me) return J({ ok: false, error: '지금은 닫혀 있는 서랍이에요' }, 404);
  const lk = await likes(env, slug);
  let stats = null;
  if (me) {   // 시인 본인에게만: 내 서랍 방문 수 (최근 30일)
    const day = (o) => new Date(Date.now() + 9 * 3600e3 - o * 86400e3).toISOString().slice(0, 10);
    const ds = await Promise.all([...Array(30)].map((_, i) => env.SUB.get('hit:' + day(i), 'json')));
    stats = { today: 0, d7: 0, d30: 0, poems: {} };
    ds.forEach((o, i) => { if (!o) return; const n = (o.d || {})[slug] || 0; stats.d30 += n; if (i < 7) stats.d7 += n; if (i === 0) stats.today = n;
      Object.entries(o.p || {}).forEach(([k, v]) => { if (k.startsWith(slug + '/')) { const id = k.split('/')[1]; stats.poems[id] = (stats.poems[id] || 0) + v; } }); });
  }
  return J({ ok: true, poet: pubPoet(p), poems: (await poems(env, slug)).filter(x => me || !x.priv).map(x => ({ ...x, likes: lk[x.id] || 0 })), me, stats });
}

export async function onRequestPost({ request, env }) {
  if (!env.SUB) return J({ ok: false, error: '저장소 연결 전' }, 500);
  let d; try { d = await request.json(); } catch { return J({ ok: false, error: '잘못된 요청' }, 400); }
  const ip = request.headers.get('cf-connecting-ip') || '';
  const token = request.headers.get('x-token') || '';

  if (d.act === 'register') {
    if (!(await limit(env, 'lim:reg:' + ip, 5))) return J({ ok: false, error: '잠시 뒤 다시 해 주세요' }, 429);
    const name = s(d.name, 30).trim(), phone = s(d.phone, 13).replace(/\D/g, ''), pin = s(d.pin, 40);
    if (!name || !/^01[016789]\d{7,8}$/.test(phone) || pin.length < 6) return J({ ok: false, error: '이름·연락처·비밀번호(6자 이상)를 확인해 주세요' }, 400);
    let slug = s(d.slug, 20).toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (slug && (slug.length < 2 || await getPoet(env, slug) || ['admin', 'api', 'apply', 'chueok', 'img', 'music', 'poet', 'p', 'login', 'memory', 'sample'].includes(slug))) return J({ ok: false, error: '이미 쓰는 주소예요. 다른 영문 주소를 넣어 주세요' }, 400);
    if (!slug) { do { slug = rid(5); } while (await getPoet(env, slug)); }
    const p = { slug, name, phone, bio: s(d.bio, 300), book: s(d.book, 60), link: /^https?:\/\//.test(d.link || '') ? s(d.link, 300) : '',
      photo: typeof d.photo === 'string' && d.photo.startsWith('data:image/') && d.photo.length < 400000 ? d.photo : '',
      pin: await sha(slug + ':' + pin), at: new Date().toISOString(), count: 0, hidden: false, stage: ['pre', 'pub'].includes(d.stage) ? d.stage : '', agreedAt: d.agree ? new Date().toISOString() : '' };
    if (!d.agree) return J({ ok: false, error: '개인정보 수집·이용과 약관에 동의해 주세요' }, 400);
    await env.SUB.put('poet:' + slug, JSON.stringify(p));
    const list = await index(env); list.push({ slug, name, phone, at: p.at, count: 0, hidden: false, book: p.book, stage: p.stage }); await saveIndex(env, list);
    const t = rid(24); await env.SUB.put('sess:' + t, slug, { expirationTtl: 86400 * 30 });
    return J({ ok: true, slug, token: t });
  }

  if (d.act === 'loginPhone') {
    if (!(await limit(env, 'lim:lp:' + ip, 10))) return J({ ok: false, error: '여러 번 틀렸어요. 1시간 뒤 다시 해 주세요' }, 429);
    const phone = s(d.phone, 13).replace(/\D/g, ''), pin = s(d.pin, 40);
    for (const x of (await index(env)).filter(x => x.phone === phone)) {
      const p = await getPoet(env, x.slug);
      if (p && p.pin === await sha(x.slug + ':' + pin)) { const t = rid(24); await env.SUB.put('sess:' + t, x.slug, { expirationTtl: 86400 * 30 }); return J({ ok: true, slug: x.slug, token: t }); }
    }
    return J({ ok: false, error: '연락처나 비밀번호가 맞지 않아요' }, 403);
  }

  if (d.act === 'like') {   // 독자 공감 ♥ (같은 사람은 시 한 편에 하루 한 번)
    const ls = s(d.s, 40), id = s(d.id, 12);
    if (!SAMPLES[ls] && !(await getPoet(env, ls))) return J({ ok: false }, 404);
    const k = `lkip:${ip}:${ls}:${id}`; if (await env.SUB.get(k)) return J({ ok: true, dup: true });
    await env.SUB.put(k, '1', { expirationTtl: 86400 });
    const n = (+(await env.SUB.get(`likes:${ls}:${id}`)) || 0) + 1; await env.SUB.put(`likes:${ls}:${id}`, String(n));
    return J({ ok: true, likes: n });
  }
  const slug = s(d.s, 40); const p = await getPoet(env, slug);
  if (!p) return J({ ok: false, error: '없는 서랍이에요' }, 404);

  if (d.act === 'login') {
    if (!(await limit(env, `lim:login:${ip}:${slug}`, 10))) return J({ ok: false, error: '여러 번 틀렸어요. 1시간 뒤 다시 해 주세요' }, 429);
    if (p.pin !== await sha(slug + ':' + s(d.pin, 40))) return J({ ok: false, error: '비밀번호가 맞지 않아요' }, 403);
    const t = rid(24); await env.SUB.put('sess:' + t, slug, { expirationTtl: 86400 * 30 }); return J({ ok: true, token: t });
  }

  if (!(await authed(env, token, slug))) return J({ ok: false, error: '시인 로그인이 필요해요' }, 403);

  if (d.act === 'profile') {
    p.name = s(d.name, 30).trim() || p.name; p.bio = s(d.bio, 300); p.book = s(d.book, 60); p.link = /^https?:\/\//.test(d.link || '') ? s(d.link, 300) : '';
    p.stage = ['pre', 'pub'].includes(d.stage) ? d.stage : (p.stage || '');
    if (typeof d.photo === 'string' && d.photo.startsWith('data:image/') && d.photo.length < 400000) p.photo = d.photo;
    await env.SUB.put('poet:' + slug, JSON.stringify(p));
    const list = await index(env); const i = list.findIndex(x => x.slug === slug); if (i >= 0) { list[i].name = p.name; list[i].book = p.book; list[i].stage = p.stage; await saveIndex(env, list); }
    return J({ ok: true });
  }
  if (d.act === 'save') {
    const title = s(d.title, 80).trim(), body = s(d.body, 6000).replace(/\r/g, '').trim();
    if (!title || !body) return J({ ok: false, error: '제목과 본문을 적어 주세요' }, 400);
    const id = /^[a-z0-9]{4,12}$/.test(d.id || '') ? d.id : rid(6);
    const old = await env.SUB.get(`poem:${slug}:${id}`, 'json');
    if (!old && (p.total ?? p.count ?? 0) >= 100) return J({ ok: false, error: '시는 100편까지 넣을 수 있어요' }, 400);
    const poem = { id, title, lines: body.split('\n').map(x => x.trim()), mood: MOODS.includes(d.mood) ? d.mood : 'longing',
      voice: ['ai-f', 'ai-m', 'mine', 'none'].includes(d.voice) ? d.voice : 'ai-f', hasRec: old?.hasRec || false,
      at: old?.at || new Date().toISOString(), order: old?.order ?? Date.now(), priv: !!d.priv };
    if (typeof d.rec === 'string' && d.rec.startsWith('data:audio')) {
      if (d.rec.length > 20_000_000) return J({ ok: false, error: '녹음이 너무 길어요 (5분 이내)' }, 400);
      await env.SUB.put(`rec:${slug}:${id}`, d.rec); poem.hasRec = true;
    }
    await env.SUB.put(`poem:${slug}:${id}`, JSON.stringify(poem));
    await refreshCount(env, slug);
    return J({ ok: true, id });
  }
  if (d.act === 'delete') {
    const id = s(d.id, 12); await env.SUB.delete(`poem:${slug}:${id}`); await env.SUB.delete(`rec:${slug}:${id}`);
    await refreshCount(env, slug); return J({ ok: true });
  }
  if (d.act === 'logout') { await env.SUB.delete('sess:' + token); return J({ ok: true }); }
  return J({ ok: false }, 400);
}

// 관리자: 숨기기 / 보이기 / 임시 비밀번호
export async function onRequestPut({ request, env }) {
  if (!(await isAdmin(env, request.headers.get('x-admin-key')))) return J({ ok: false, error: '비밀번호가 맞지 않아요' }, 403);
  let d; try { d = await request.json(); } catch { return J({ ok: false }, 400); }
  const slug = s(d.s, 40); const p = await getPoet(env, slug); if (!p) return J({ ok: false }, 404);
  const list = await index(env); const i = list.findIndex(x => x.slug === slug);
  if (d.act === 'hide' || d.act === 'show') {
    p.hidden = d.act === 'hide'; await env.SUB.put('poet:' + slug, JSON.stringify(p));
    if (i >= 0) { list[i].hidden = p.hidden; await saveIndex(env, list); } return J({ ok: true });
  }
  if (d.act === 'pin') { const pin = String(Math.floor(100000 + Math.random() * 900000)); p.pin = await sha(slug + ':' + pin); await env.SUB.put('poet:' + slug, JSON.stringify(p)); return J({ ok: true, pin }); }
  return J({ ok: false }, 400);
}
