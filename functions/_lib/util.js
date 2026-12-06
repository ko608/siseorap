export const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export async function sha(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('siseorap:' + t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
export async function isAdmin(env, key) {
  if (!key || !env.SUB) return false;
  if (env.ADMIN_KEY && key === env.ADMIN_KEY) return true;
  const h = await env.SUB.get('admin:hash'); return !!h && h === await sha(key);
}
export const rid = (n = 8) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
export const s = (v, n) => String(v ?? '').slice(0, n);
