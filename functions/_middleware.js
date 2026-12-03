function allowedDoubanCover(value) {
  try {
    const target = new URL(value);
    if (target.protocol !== 'https:' || !/^img\d{1,2}\.doubanio\.com$/i.test(target.hostname) ||
        (target.port && target.port !== '443') || target.username || target.password ||
        !target.pathname.startsWith('/view/photo/')) return null;
    target.hash = '';
    return target;
  } catch { return null; }
}

// This handler runs only after the existing signed-cookie / password check.
async function handleDoubanCover(request) {
  const incoming = new URL(request.url);
  if (incoming.pathname !== '/douban-cover') return null;
  if (!['GET', 'HEAD'].includes(request.method)) return denied('仅支持图片读取。', 405);
  const input = incoming.searchParams.get('url') || '';
  if (input.length > 2048) return denied('图片地址过长。', 400);
  let target = allowedDoubanCover(input);
  if (!target) return denied('不支持此图片地址。', 400);
  for (let redirects = 0; redirects <= 2; redirects++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const upstream = await fetch(target.href, {
        method: request.method, redirect: 'manual', signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0', 'Referer': 'https://movie.douban.com/',
          'Accept': 'image/avif,image/webp,image/*;q=0.8', 'Accept-Encoding': 'identity',
        },
      });
      clearTimeout(timeout);
      if ([301, 302, 303, 307, 308].includes(upstream.status)) {
        const location = upstream.headers.get('Location');
        if (upstream.body) await upstream.body.cancel();
        if (!location || redirects === 2) return denied('图片重定向失败。', 502);
        target = allowedDoubanCover(new URL(location, target).href);
        if (!target) return denied('图片重定向地址不受支持。', 502);
        continue;
      }
      const mime = (upstream.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
      if (!upstream.ok || !['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'].includes(mime)) {
        if (upstream.body) await upstream.body.cancel();
        return denied('豆瓣封面暂时无法加载。', 502);
      }
      // Stream image bytes unchanged; do not read them as text or forward
      // upstream cookies / content-encoding headers onto the rewritten response.
      return new Response(request.method === 'HEAD' ? null : upstream.body, { headers: {
        'Content-Type': mime, 'Cache-Control': 'private, no-store',
        'Vary': 'Authorization, Cookie', 'X-Content-Type-Options': 'nosniff',
      } });
    } catch { return denied('连接豆瓣封面失败。', 502); }
    finally { clearTimeout(timeout); }
  }
  return denied('图片暂时无法加载。', 502);
}

const REQUESTED_VOD_REGISTER = "\n(function () {\n// User-requested source names, checked on 2026-12-03.\n// These are public collection APIs; content-rights authorization is not verified.\n// Wujin is omitted: it returned HTTP 403 and its help page restricts APP production use.\n// Keep PASSWORD and the existing server-side session middleware configured.\nconst CUSTOMER_SITES = {\n    vod_baofeng: {\n        name: '暴风资源',\n        api: 'https://apibfzy.com/api.php/provide/vod',\n        adult: false\n    },\n    vod_feifan: {\n        name: '非凡资源',\n        api: 'https://api.ffzyapi.com/api.php/provide/vod/from/ffm3u8',\n        adult: false\n    },\n    vod_jisu: {\n        name: '极速资源',\n        api: 'https://jszyapi.com/api.php/provide/vod/from/jsm3u8',\n        adult: false\n    },\n    vod_dytt: {\n        name: '电影天堂',\n        api: 'https://api.dyttcj.com/api.php/provide/vod/from/dyttm3u8',\n        adult: false\n    },\n    vod_360: {\n        name: '360资源',\n        api: 'https://360zyzz.com/api.php/provide/vod/from/360m3u8',\n        adult: false\n    },\n    vod_liangzi: {\n        name: '量子资源',\n        api: 'https://lzzyapi.com/api.php/provide/vod/from/lzm3u8',\n        adult: false\n    }\n};\n\nif (typeof window.extendAPISites === 'function') {\n    window.extendAPISites(CUSTOMER_SITES);\n}\n\n// Broad keywords can produce thousands of hits. Keep each search to at most\n// three pages per source so a single query does not trigger hundreds of calls.\nif (typeof API_CONFIG !== 'undefined' && API_CONFIG.search) {\n    const existingLimit = Number(API_CONFIG.search.maxPages);\n    API_CONFIG.search.maxPages = existingLimit > 0 ? Math.min(existingLimit, 3) : 3;\n}\n\nfunction enableRequestedSourcesOnce() {\n    const storageFlag = 'requestedVodSources20261203V1';\n    if (!document.getElementById('apiCheckboxes')) return;\n    try {\n        if (localStorage.getItem(storageFlag)) return;\n        const saved = JSON.parse(localStorage.getItem('selectedAPIs') || '[]');\n        const selected = Array.isArray(saved) ? [...saved] : [];\n        for (const key of Object.keys(CUSTOMER_SITES)) {\n            if (!selected.includes(key)) selected.push(key);\n        }\n        localStorage.setItem('selectedAPIs', JSON.stringify(selected));\n        if (typeof selectedAPIs !== 'undefined' && Array.isArray(selectedAPIs)) {\n            selectedAPIs.splice(0, selectedAPIs.length, ...selected);\n        }\n        if (typeof initAPICheckboxes === 'function') initAPICheckboxes();\n        if (typeof updateSelectedApiCount === 'function') updateSelectedApiCount();\n        localStorage.setItem(storageFlag, '1');\n    } catch (error) {\n        console.warn('自动选择点播源失败，可在设置中手动勾选。', error);\n    }\n}\n\n// Run after the existing page initialization; later visits respect the user's\n// own checkbox choices instead of selecting disabled sources again.\nif (document.readyState === 'loading') {\n    document.addEventListener('DOMContentLoaded', function () {\n        setTimeout(enableRequestedSourcesOnce, 0);\n    });\n} else {\n    setTimeout(enableRequestedSourcesOnce, 0);\n}\n\n})();\n";

// Explicitly curated official project sources. No remote source lists are imported.
const LIBRARY_PROJECTS = [
  { key: 'spring', code: 'blender_spring', title: 'Spring 春天', source: 'Spring｜官方开放电影', year: '2019', director: 'Andy Goralczyk', uuid: '3d95fb3d-c866-42c8-9db1-fe82f48ccb95', licence: 'CC BY 4.0', credits: '© Blender Foundation | cloud.blender.org/spring', about: 'https://studio.blender.org/projects/spring/pages/about/', aliases: 'spring 春天 春之旅 开放 动画 短片', description: '牧羊女孩与小狗在古老森林中迎接生命轮回。官方完整动画短片，约 7 分 44 秒。' },
  { key: 'sintel', code: 'blender_sintel', title: 'Sintel 辛特尔', source: 'Sintel｜官方开放电影', year: '2010', director: 'Colin Levy', uuid: '0eb052d0-fd51-43e6-aa33-ecdbf77a5d40', licence: 'CC BY 3.0', credits: '© Blender Foundation | durian.blender.org', about: 'https://durian.blender.org/about/', aliases: 'sintel 辛特尔 辛德尔 寻龙 开放 动画 短片', description: '一位年轻女子寻找失散小龙的旅程。官方完整动画短片，约 14 分 48 秒。' },
  { key: 'bunny', code: 'blender_bunny', title: 'Big Buck Bunny 大雄兔', source: 'Big Buck Bunny｜官方开放电影', year: '2008', director: 'Sacha Goedegebure', uuid: '6402b77c-b61f-4a06-96ca-c8420a2becf4', licence: 'CC BY 3.0', credits: '© 2008 Blender Foundation / www.bigbuckbunny.org；官方高清版本见视频署名', about: 'https://peach.blender.org/about/', aliases: 'big buck bunny 大雄兔 大兔子 兔子 开放 动画 短片', description: '温和的大兔子与森林中捣蛋动物之间的喜剧故事。官方完整高清版本，约 10 分 34 秒。' },
];

function projectCatalog(project, target, origin) {
  const base = origin + '/open-films/library/' + project.key;
  const film = {
    vod_id: project.key, vod_name: project.title, vod_year: project.year,
    vod_pic: base + '/poster.svg', type_name: '开放动画短片', vod_area: '荷兰',
    vod_director: project.director, vod_actor: '', vod_remarks: '完整短片 · ' + project.licence,
    vod_content: project.description + ' ' + project.credits + '。授权：' + project.licence + '。保留完整原片与片尾署名，未剪辑。官方来源与授权说明：' + project.about + ' 官方视频：https://video.blender.org/w/' + project.uuid,
    vod_play_from: project.source, vod_play_url: '480p 完整短片$' + base + '/movie.mp4',
  };
  const keyword = (target.searchParams.get('wd') || '').trim().toLowerCase();
  let list = (!keyword || (project.title.toLowerCase() + ' ' + project.aliases).includes(keyword)) ? [film] : [];
  if (target.searchParams.has('ids')) list = target.searchParams.get('ids').split(',').includes(project.key) ? [film] : [];
  const total = list.length;
  const page = Number(target.searchParams.get('pg') || '1');
  if (page !== 1) list = [];
  return openFilmJson({ code: 1, msg: 'ok', page: Number.isInteger(page) ? page : 1, pagecount: total ? 1 : 0, limit: '20', total, list });
}

async function libraryMedia(project, request) {
  const range = request.headers.get('Range');
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return denied('不支持此分段请求。', 416);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const headers = new Headers({ 'Accept-Encoding': 'identity' });
    if (range) headers.set('Range', range);
    const url = 'https://video.blender.org/object-storage/web_videos/' + project.uuid + '-480.mp4';
    const result = await fetch(url, { method: request.method, headers, signal: controller.signal, redirect: 'manual' });
    clearTimeout(timeout);
    if (![200, 206, 416].includes(result.status)) {
      if (result.body) await result.body.cancel();
      return denied('官方影片暂时无法连接，请稍后再试。', 502);
    }
    const outgoing = new Headers({ 'Cache-Control': 'private, no-store', 'Vary': 'Authorization, Cookie', 'X-Content-Type-Options': 'nosniff' });
    for (const key of ['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges']) if (result.headers.has(key)) outgoing.set(key, result.headers.get(key));
    return new Response(request.method === 'HEAD' ? null : result.body, { status: result.status, headers: outgoing });
  } catch { return denied('连接官方影片超时，请稍后重试。', 502); }
  finally { clearTimeout(timeout); }
}

// Invoked only inside the existing authenticated response handler.
async function handleLibraryRequest(request) {
  const incoming = new URL(request.url);
  let target = incoming;
  if (incoming.pathname.startsWith('/proxy/')) {
    try { target = new URL(decodeURIComponent(incoming.pathname.slice(7))); } catch { return null; }
    if (target.origin !== incoming.origin) return null;
  }
  const match = target.pathname.match(/^\/open-films\/library\/(spring|sintel|bunny)\/(api|poster\.svg|movie\.mp4)$/);
  if (!match) return null;
  const project = LIBRARY_PROJECTS.find(item => item.key === match[1]);
  if (!['GET', 'HEAD'].includes(request.method)) return denied('仅支持 GET / HEAD。', 405);
  if (match[2] === 'api') return projectCatalog(project, target, incoming.origin);
  // Only the API needs the internal proxy alias.
  if (target !== incoming) return null;
  if (match[2] === 'movie.mp4') return libraryMedia(project, request);
  const title = project.key === 'bunny' ? 'BIG BUCK BUNNY' : project.key.toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="720"><rect width="480" height="720" fill="#152534"/><circle cx="240" cy="250" r="95" fill="#326a72"/><path d="M218 203L283 248 218 293Z" fill="#fff"/><text x="240" y="422" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="${project.key === 'bunny' ? 35 : 52}">${title}</text><text x="240" y="480" text-anchor="middle" fill="#c6e6e9" font-family="sans-serif" font-size="22">Full open movie · ${project.year}</text><text x="240" y="610" text-anchor="middle" fill="#c6e6e9" font-family="sans-serif" font-size="18">Blender Foundation · ${project.licence}</text><text x="240" y="655" text-anchor="middle" fill="#9db7c0" font-family="sans-serif" font-size="15">Library cover artwork</text></svg>`;
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, no-store', 'Vary': 'Authorization, Cookie', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } });
}

const LIBRARY_REGISTER = `
window.extendAPISites(Object.fromEntries([{"key":"spring","code":"blender_spring","name":"Spring｜官方开放电影"},{"key":"sintel","code":"blender_sintel","name":"Sintel｜官方开放电影"},{"key":"bunny","code":"blender_bunny","name":"Big Buck Bunny｜官方开放电影"}].map(item=>[item.code,{api:window.location.origin+'/open-films/library/'+item.key+'/api',name:item.name,adult:false}])));
`;

const LIBRARY_SELECT = `<script>document.addEventListener('DOMContentLoaded',function(){try{if(!document.getElementById('apiCheckboxes')||localStorage.getItem('officialOpenMoviesConfiguredV1'))return;var items=JSON.parse(localStorage.getItem('selectedAPIs')||'[]');if(!Array.isArray(items))items=[];for(var key of ['blender_spring','blender_sintel','blender_bunny'])if(!items.includes(key))items.push(key);localStorage.setItem('selectedAPIs',JSON.stringify(items));if(typeof selectedAPIs!=='undefined')selectedAPIs.splice(0,selectedAPIs.length,...items);if(typeof initAPICheckboxes==='function')initAPICheckboxes();if(typeof updateSelectedApiCount==='function')updateSelectedApiCount();localStorage.setItem('officialOpenMoviesConfiguredV1','1');}catch{}});</script>`;

// One unchanged official open-film trailer, with attribution and source links.
const OPEN_FILM_SOURCE = 'open_films_test';
const OPEN_FILM_MEDIA = 'https://download.blender.org/durian/trailer/sintel_trailer-480p.mp4';
const OPEN_FILM_POSTER = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="720" viewBox="0 0 480 720"><rect width="480" height="720" fill="#16212c"/><circle cx="240" cy="255" r="95" fill="#245568"/><path d="M218 208L283 253 218 298Z" fill="#fff"/><text x="240" y="435" text-anchor="middle" font-family="sans-serif" font-size="52" fill="#fff">SINTEL</text><text x="240" y="491" text-anchor="middle" font-family="sans-serif" font-size="23" fill="#9fcede">Official trailer · 2010</text><text x="240" y="609" text-anchor="middle" font-family="sans-serif" font-size="17" fill="#c8d6df">Blender Foundation · CC BY 3.0</text><text x="240" y="648" text-anchor="middle" font-family="sans-serif" font-size="15" fill="#c8d6df">Test-source cover artwork</text></svg>`;

function openFilmJson(data) {
  return new Response(JSON.stringify(data), { headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store', 'Vary': 'Authorization',
    'X-Content-Type-Options': 'nosniff',
  } });
}

function openFilmCatalog(target, origin) {
  const film = {
    vod_id: 'sintel-trailer',
    vod_name: 'Sintel 辛特尔：官方预告片（测试）',
    vod_pic: origin + '/open-films/poster.svg',
    vod_year: '2010', type_name: '开放动画预告片', vod_area: '荷兰',
    vod_director: 'Colin Levy', vod_actor: '', vod_remarks: '官方预告片 · CC BY 3.0',
    vod_content: '这是 Sintel 的官方预告片，用于测试搜索和播放，并非完整电影。© Blender Foundation / durian.blender.org；CC BY 3.0。影片未做剪辑，保留原有署名。来源与授权说明：https://durian.blender.org/about/ 许可证：https://creativecommons.org/licenses/by/3.0/',
    vod_play_from: '官方开放电影',
    vod_play_url: '官方预告片$' + origin + '/open-films/sintel-trailer.mp4',
  };
  const keyword = (target.searchParams.get('wd') || '').trim().toLowerCase();
  const ids = (target.searchParams.get('ids') || '').split(',');
  const aliases = 'sintel 辛特尔 辛德尔 动画 预告片 开放 公开 授权 测试 test blender';
  let list = (!keyword || aliases.includes(keyword) || film.vod_name.toLowerCase().includes(keyword)) ? [film] : [];
  if (target.searchParams.has('ids')) list = ids.includes(film.vod_id) ? [film] : [];
  const page = Number(target.searchParams.get('pg') || '1');
  const total = list.length;
  if (page !== 1) list = [];
  return openFilmJson({ code: 1, msg: 'ok', page: Number.isInteger(page) ? page : 1, pagecount: total ? 1 : 0, limit: '20', total, list });
}

// Called only after server-side password verification.
async function handleOpenFilmRequest(request) {
  const incoming = new URL(request.url);
  if (!['GET', 'HEAD'].includes(request.method) && incoming.pathname.startsWith('/open-films/')) {
    return denied('仅支持 GET / HEAD。', 405);
  }
  if (incoming.pathname === '/open-films/api') return openFilmCatalog(incoming, incoming.origin);
  if (incoming.pathname.startsWith('/proxy/')) {
    let target;
    try { target = new URL(decodeURIComponent(incoming.pathname.slice(7))); } catch {}
    // Resolve our own source inside this authenticated request. Never send the
    // user's credentials to an upstream or make a recursive request to ourselves.
    if (target && target.origin === incoming.origin && target.pathname === '/open-films/api') {
      return openFilmCatalog(target, incoming.origin);
    }
  }
  if (incoming.pathname === '/open-films/poster.svg') return new Response(OPEN_FILM_POSTER, { headers: {
    'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, no-store', 'Vary': 'Authorization',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff',
  } });
  if (incoming.pathname !== '/open-films/sintel-trailer.mp4') return null;
  const range = request.headers.get('Range');
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return denied('不支持此分段请求。', 416);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const upstreamHeaders = new Headers({ 'Accept-Encoding': 'identity' });
    if (range) upstreamHeaders.set('Range', range);
    const result = await fetch(OPEN_FILM_MEDIA, {
      method: request.method, headers: upstreamHeaders,
      redirect: 'manual', signal: controller.signal,
    });
    clearTimeout(timeout); // Do not abort an established media stream mid-playback.
    if (![200, 206, 416].includes(result.status)) {
      if (result.body) await result.body.cancel();
      return denied('官方测试影片暂时无法连接，请稍后再试。', 502);
    }
    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Vary': 'Authorization', 'X-Content-Type-Options': 'nosniff' });
    for (const key of ['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges']) {
      if (result.headers.has(key)) headers.set(key, result.headers.get(key));
    }
    return new Response(request.method === 'HEAD' ? null : result.body, { status: result.status, headers });
  } catch { return denied('连接官方测试影片超时，请稍后再试。', 502); }
  finally { clearTimeout(timeout); }
}

const OPEN_FILM_REGISTER = `
// The test catalog contains only the attributed Sintel official trailer.
window.extendAPISites({open_films_test:{api:window.location.origin+'/open-films/api',name:'公开授权短片测试',adult:false}});
`;

const OPEN_FILM_SELECT = `<script>document.addEventListener('DOMContentLoaded',function(){try{if(!document.getElementById('apiCheckboxes')||localStorage.getItem('openFilmTestConfiguredV1'))return;var items=JSON.parse(localStorage.getItem('selectedAPIs')||'[]');if(!Array.isArray(items))items=[];if(!items.includes('open_films_test'))items.push('open_films_test');localStorage.setItem('selectedAPIs',JSON.stringify(items));if(typeof selectedAPIs!=='undefined')selectedAPIs.splice(0,selectedAPIs.length,...items);if(typeof initAPICheckboxes==='function')initAPICheckboxes();if(typeof updateSelectedApiCount==='function')updateSelectedApiCount();localStorage.setItem('openFilmTestConfiguredV1','1');}catch{}});</script>`;

// LibreTV Pages: server-side password gate. Set PASSWORD in Cloudflare secrets.
// Login username: admin. Password: the value of PASSWORD (never put it here).
async function hash(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

async function matchesPassword(candidate, expected) {
  const [a, b] = await Promise.all([hash(candidate), hash(expected)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

function denied(message, status) {
  const headers = new Headers({
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'Vary': 'Authorization',
    'X-Content-Type-Options': 'nosniff',
  });
  if (status === 401) headers.set('WWW-Authenticate', 'Basic realm="LibreTV", charset="UTF-8"');
  return new Response(message, { status, headers });
}

async function protectedResponse(context) {
  const { request, env, next } = context;
  const password = env.PASSWORD;
  const coverResponse = await handleDoubanCover(request);
  if (coverResponse) return coverResponse;

  const libraryResponse = await handleLibraryRequest(request);
  if (libraryResponse) return libraryResponse;

  const testResponse = await handleOpenFilmRequest(request);
  if (testResponse) return testResponse;

  const response = await next();
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('Vary', [headers.get('Vary'), 'Authorization'].filter(Boolean).join(', '));
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Content-Type-Options', 'nosniff');

  const pathname = new URL(request.url).pathname;
  if (response.ok && ['/js/player.js', '/js/customer_site.js', '/js/douban.js'].includes(pathname)) {
    let script = await response.text();
    if (pathname === '/js/customer_site.js') script += OPEN_FILM_REGISTER + LIBRARY_REGISTER + REQUESTED_VOD_REGISTER;
    if (pathname === '/js/player.js') {
      if (!script.includes("type: 'm3u8',")) return denied('播放器版本不匹配，请检查部署分支。', 503);
      script = script.replace("type: 'm3u8',", "type: /\\.mp4(?:[?#]|$)/i.test(videoUrl) ? 'mp4' : 'm3u8',");
    }
    if (pathname === '/js/douban.js') {
      const oldCover = 'const proxiedCoverUrl = PROXY_URL + encodeURIComponent(originalCoverUrl);';
      if (!script.includes(oldCover)) return denied('封面组件版本不匹配。', 503);
      script = script.replace(oldCover, "const proxiedCoverUrl = '/douban-cover?url=' + encodeURIComponent(originalCoverUrl);");
    }
    headers.set('Content-Type', 'application/javascript; charset=utf-8');
    headers.delete('Content-Length'); headers.delete('Content-Encoding'); headers.delete('ETag');
    return new Response(script, { status: response.status, headers });
  }

  if ((headers.get('Content-Type') || '').includes('text/html')) {
    const passwordHash = Array.from(await hash(password), b => b.toString(16).padStart(2, '0')).join('');
    let html = await response.text();
    html = html.replace('window.__ENV__.PASSWORD = "{{PASSWORD}}";',
      `window.__ENV__.PASSWORD = "${passwordHash}";`);
    html = html.replace('window.__ENV__.PROXY_TOKEN_MODE = "{{PROXY_TOKEN_MODE}}";',
      'window.__ENV__.PROXY_TOKEN_MODE = "";');
    // The server has already verified the password; avoid a second login dialog.
    const verified = `<script>try{localStorage.setItem('passwordVerified',JSON.stringify({verified:true,timestamp:Date.now(),passwordHash:'${passwordHash}'}));}catch{}</script>`;
    html = html.replace('</head>', verified + '</head>');
    html = html.replace('</body>', OPEN_FILM_SELECT + LIBRARY_SELECT + '</body>');
    headers.delete('Content-Length');
    headers.delete('Content-Encoding');
    headers.delete('ETag');
    return new Response(html, { status: response.status, statusText: response.statusText, headers });
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// Signed, host-bound login sessions. No password is stored in the cookie.
const SESSION_COOKIE = '__Host-libretv_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;

async function sessionKey(password) {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

function sessionMessage(request, payload) {
  return new TextEncoder().encode('libretv-login-v1\n' + new URL(request.url).origin + '\n' + payload);
}

async function createSession(request, password) {
  const issued = Math.floor(Date.now() / 1000);
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  const payload = `${issued}.${issued + SESSION_SECONDS}.${nonce}`;
  const signature = await crypto.subtle.sign('HMAC', await sessionKey(password), sessionMessage(request, payload));
  const hex = Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, '0')).join('');
  return `${SESSION_COOKIE}=${payload}.${hex}; Path=/; Max-Age=${SESSION_SECONDS}; Secure; HttpOnly; SameSite=Lax`;
}

async function validSession(request, password) {
  const raw = (request.headers.get('Cookie') || '').split(';').map(v => v.trim()).find(v => v.startsWith(SESSION_COOKIE + '='));
  if (!raw) return false;
  const token = raw.slice(SESSION_COOKIE.length + 1);
  const match = token.match(/^(\d{10})\.(\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})$/);
  if (!match) return false;
  const issued = Number(match[1]), expires = Number(match[2]), now = Math.floor(Date.now() / 1000);
  if (expires <= now || issued > now + 60 || expires - issued !== SESSION_SECONDS) return false;
  const payload = `${match[1]}.${match[2]}.${match[3]}`;
  const signature = Uint8Array.from(match[4].match(/../g), hex => parseInt(hex, 16));
  try { return await crypto.subtle.verify('HMAC', await sessionKey(password), signature, sessionMessage(request, payload)); }
  catch { return false; }
}

export async function onRequest(context) {
  const { request, env } = context;
  const password = env.PASSWORD;
  if (typeof password !== 'string' || !password) return denied('管理员尚未设置 PASSWORD，请配置后重新部署。', 503);
  let authenticated = await validSession(request, password);
  let newSession = null;
  if (!authenticated) {
    const authorization = request.headers.get('Authorization') || '';
    if (/^Basic /i.test(authorization)) {
      try {
        const bytes = Uint8Array.from(atob(authorization.slice(6).trim()), c => c.charCodeAt(0));
        const credentials = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        const separator = credentials.indexOf(':');
        if (separator >= 0 && credentials.slice(0, separator) === 'admin') {
          authenticated = await matchesPassword(credentials.slice(separator + 1), password);
          if (authenticated) newSession = await createSession(request, password);
        }
      } catch { authenticated = false; }
    }
  }
  if (!authenticated) return denied('请登录：用户名 admin，密码为你设置的访问密码。', 401);
  const response = await protectedResponse(context);
  const headers = new Headers(response.headers);
  headers.set('Vary', [headers.get('Vary'), 'Cookie'].filter(Boolean).join(', '));
  if (newSession) headers.append('Set-Cookie', newSession);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
