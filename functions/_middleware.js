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
  const testResponse = await handleOpenFilmRequest(request);
  if (testResponse) return testResponse;

  const response = await next();
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('Vary', [headers.get('Vary'), 'Authorization'].filter(Boolean).join(', '));
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Content-Type-Options', 'nosniff');

  const pathname = new URL(request.url).pathname;
  if (response.ok && ['/js/player.js', '/js/customer_site.js'].includes(pathname)) {
    let script = await response.text();
    if (pathname === '/js/customer_site.js') script += OPEN_FILM_REGISTER;
    if (pathname === '/js/player.js') {
      if (!script.includes("type: 'm3u8',")) return denied('播放器版本不匹配，请检查部署分支。', 503);
      script = script.replace("type: 'm3u8',", "type: /\\.mp4(?:[?#]|$)/i.test(videoUrl) ? 'mp4' : 'm3u8',");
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
    html = html.replace('</body>', OPEN_FILM_SELECT + '</body>');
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
