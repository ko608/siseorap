// 방문자 세기 (KV: SUB) — hit:<YYYY-MM-DD> = { v: 전체, d: {서랍: 수}, p: {서랍/시ID: 수} }
// 같은 사람은 브라우저 탭 하나(세션)마다 페이지당 한 번만 셈 (화면 쪽에서)
import { J, isAdmin, s } from '../_lib/util.js';
const day = (o = 0) => new Date(Date.now() + 9 * 3600e3 - o * 86400e3).toISOString().slice(0, 10);   // 한국 날짜

export async function onRequestPost({ request, env }) {
  if (!env.SUB) return J({ ok: false });
  let b = {}; try { b = await request.json(); } catch (e) {}
  if (/bot|crawl|spider|slurp|preview|facebookexternalhit|kakaotalk-scrap/i.test(request.headers.get('user-agent') || '')) return J({ ok: true, bot: true });
  const slug = s(b.s, 40).replace(/[^a-z0-9-]/gi, '') || 'home', pid = s(b.p, 12).replace(/[^a-z0-9]/gi, '');
  const k = 'hit:' + day(); const o = (await env.SUB.get(k, 'json')) || { v: 0, d: {}, p: {} };
  if (pid) o.p[slug + '/' + pid] = (o.p[slug + '/' + pid] || 0) + 1;
  else { o.v++; o.d[slug] = (o.d[slug] || 0) + 1; }
  await env.SUB.put(k, JSON.stringify(o), { expirationTtl: 86400 * 400 });
  return J({ ok: true });
}
export async function onRequestGet({ request, env }) {
  if (!(await isAdmin(env, request.headers.get('x-admin-key')))) return J({ ok: false, error: '비밀번호가 맞지 않아요' }, 403);
  const n = Math.min(60, +new URL(request.url).searchParams.get('days') || 30);
  const days = await Promise.all([...Array(n)].map(async (_, i) => ({ date: day(i), ...((await env.SUB.get('hit:' + day(i), 'json')) || { v: 0, d: {}, p: {} }) })));
  return J({ ok: true, days });
}
