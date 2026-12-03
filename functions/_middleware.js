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

export async function onRequest(context) {
  const { request, env, next } = context;
  const password = env.PASSWORD;
  if (typeof password !== 'string' || !password) {
    return denied('管理员尚未设置 PASSWORD，请在 Cloudflare 中配置后重新部署。', 503);
  }

  let authenticated = false;
  const authorization = request.headers.get('Authorization') || '';
  if (/^Basic /i.test(authorization)) {
    try {
      const bytes = Uint8Array.from(atob(authorization.slice(6).trim()), c => c.charCodeAt(0));
      const credentials = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const separator = credentials.indexOf(':');
      if (separator >= 0 && credentials.slice(0, separator) === 'admin') {
        authenticated = await matchesPassword(credentials.slice(separator + 1), password);
      }
    } catch {
      authenticated = false;
    }
  }
  if (!authenticated) return denied('请登录：用户名 admin，密码为你设置的访问密码。', 401);

  const response = await next();
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('Vary', [headers.get('Vary'), 'Authorization'].filter(Boolean).join(', '));
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Content-Type-Options', 'nosniff');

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
    headers.delete('Content-Length');
    headers.delete('Content-Encoding');
    headers.delete('ETag');
    return new Response(html, { status: response.status, statusText: response.statusText, headers });
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
