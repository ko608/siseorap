// 검색엔진용 사이트맵 — 공개된 서랍과 시 주소
import { index, poems } from './api/poet.js';
import { SAMPLES } from './_lib/samples.js';
export async function onRequestGet({ request, env }) {
  const o = new URL(request.url).origin, urls = ['/', '/apply/', '/terms/', '/privacy/'];
  for (const [slug, x] of Object.entries(SAMPLES)) { urls.push('/p/' + slug); x.poems.forEach((p) => urls.push(`/p/${slug}/${p.id}`)); }
  try {
    for (const x of (await index(env)).filter((p) => !p.hidden && p.count > 0).slice(0, 300)) {
      urls.push('/p/' + x.slug); (await poems(env, x.slug)).filter((p) => !p.priv).forEach((p) => urls.push(`/p/${x.slug}/${p.id}`));
    }
  } catch (e) {}
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${o}${u}</loc></url>`).join('\n')}\n</urlset>`;
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
