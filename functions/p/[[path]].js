// /p/<서랍>  /p/<서랍>/<시ID> — 화면은 /poet/ 한 장을 쓰고, 카톡·검색용 제목·그림(og)만 서랍·시에 맞게 바꿔서 보냄
import { getPoet, poems } from '../api/poet.js';
import { SAMPLES } from '../_lib/samples.js';

const OG_POET = { memory: '/img/og_chueok.jpg', hwang: '/img/og_hwang.jpg' };
const ea = (x) => String(x || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url);
  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const slug = String(parts[0] || '').slice(0, 40), pid = String(parts[1] || '').slice(0, 12);
  const page = await env.ASSETS.fetch(new URL('/poet/', url));
  let title = '', desc = '', img = '';
  try {
    let poet, list;
    if (SAMPLES[slug]) { poet = SAMPLES[slug].poet; list = SAMPLES[slug].poems; }
    else if (env.SUB) { poet = await getPoet(env, slug); if (poet && !poet.hidden) list = (await poems(env, slug)).filter((x) => !x.priv); else poet = null; }
    if (poet) {
      const col = poet.kind === 'collection';
      const drawer = col ? poet.name : poet.name + ' 시인의 서랍';
      const p = pid && (list || []).find((x) => x.id === pid);
      if (p) {
        title = `「${p.title}」 ${p.author || poet.name} · 시서랍`;
        desc = (p.lines || []).filter(Boolean).slice(0, 2).join(' / ') + ' … 음악과 함께 들어 보세요';
        img = `/img/bg/${p.mood}.jpg`;
      } else {
        title = drawer + ' · 시서랍';
        desc = poet.book ? `시집 『${poet.book}』 속 시를 그림과 음악, 목소리로` : (poet.bio || '시에 그림과 음악, 목소리를 입혀 드려요').slice(0, 80);
        img = OG_POET[slug] || '/img/og_home.jpg';
      }
    }
  } catch (e) {}
  if (!title) return page;
  const canon = url.origin + '/p/' + slug + (pid ? '/' + pid : '');
  const set = (v) => ({ element(e) { e.setAttribute('content', v); } });
  return new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(title); } })
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:description"]', set(desc))
    .on('meta[property="og:image"]', set(url.origin + img))
    .on('head', { element(e) { e.append(`<link rel="canonical" href="${ea(canon)}"><meta property="og:url" content="${ea(canon)}"><meta name="description" content="${ea(desc)}">`, { html: true }); } })
    .transform(page);
}
