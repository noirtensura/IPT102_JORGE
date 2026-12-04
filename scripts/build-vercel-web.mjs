import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST_DIR = join(ROOT, 'dist');
const LAYOUT_PATH = join(ROOT, 'includes', 'layout.php');
const ICONS_PATH = join(ROOT, 'includes', 'icons.php');
const ASSETS_DIR = join(ROOT, 'assets');

const PAGES = [
  'landingpage.php',
  'scan.php',
  'recognition.php',
  'scan-result.php',
  'overview.php',
  'history.php',
  'waste-guide.php',
];

const REDIRECTS = new Map([
  ['/', '/landingpage.php'],
  ['/index.php', '/landingpage.php'],
  ['/index.html', '/landingpage.php'],
  ['/analytics.php', '/history.php'],
]);

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.onnx': 'application/octet-stream',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function resolveApiConfig() {
  const configured = (process.env.ECOSORT_API_ORIGIN || 'same-origin').trim();
  const validOrigin = configured === 'same-origin' || /^https?:\/\/(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::[0-9]{1,5})?$/i.test(configured);
  const apiOrigin = validOrigin ? configured : 'same-origin';
  const connections = apiOrigin === 'same-origin'
    ? "'self' ws: wss:"
    : `'self' ${apiOrigin} ${apiOrigin.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://')}`;
  return { apiOrigin, connections };
}

function extractPageTitle(phpFile) {
  const source = readFileSync(join(ROOT, phpFile), 'utf8');
  const match = source.match(/\$pageTitle\s*=\s*(['"])(.*?)\1\s*;/);
  if (!match) {
    throw new Error(`Could not extract $pageTitle from ${phpFile}`);
  }
  return match[2];
}

function buildFrontendBundle() {
  const result = spawnSync('npm', ['--prefix', 'frontend', 'run', 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function buildStaticSite({ buildFrontend }) {
  if (buildFrontend) {
    buildFrontendBundle();
  }

  const recognitionJs = join(ASSETS_DIR, 'recognition', 'scanner.js');
  const recognitionCss = join(ASSETS_DIR, 'recognition', 'scanner.css');
  if (!existsSync(recognitionJs)) {
    throw new Error('Missing assets/recognition/scanner.js. Run "npm --prefix frontend run build" first or pass --build-frontend.');
  }

  const layoutRaw = readFileSync(LAYOUT_PATH, 'utf8');
  const doctypeIndex = layoutRaw.indexOf('<!doctype html>');
  if (doctypeIndex === -1) {
    throw new Error('Could not locate HTML template inside includes/layout.php');
  }

  const template = layoutRaw.slice(doctypeIndex);
  const iconsSvg = readFileSync(ICONS_PATH, 'utf8').trimEnd();
  const { apiOrigin, connections } = resolveApiConfig();
  const hasScannerCss = existsSync(recognitionCss);
  const scannerCssLink = hasScannerCss ? '  <link rel="stylesheet" href="assets/recognition/scanner.css">' : '';

  rmSync(DIST_DIR, { recursive: true, force: true });
  mkdirSync(DIST_DIR, { recursive: true });

  for (const phpFile of PAGES) {
    const pageTitle = extractPageTitle(phpFile);
    let html = template
      .replace(
        '<?= htmlspecialchars($connections, ENT_QUOTES, \'UTF-8\') ?>',
        escapeHtml(connections),
      )
      .replace(
        '<?= htmlspecialchars($apiOrigin, ENT_QUOTES, \'UTF-8\') ?>',
        escapeHtml(apiOrigin),
      )
      .replace(
        '<?= htmlspecialchars($pageTitle, ENT_QUOTES, \'UTF-8\') ?>',
        escapeHtml(pageTitle),
      )
      .replace(
        /\s*<\?php if \(is_file\(__DIR__ \. '\/\.\.\/assets\/recognition\/scanner\.css'\)\): \?>\r?\n\s*<link rel="stylesheet" href="assets\/recognition\/scanner\.css">\r?\n\s*<\?php endif; \?>/,
        scannerCssLink ? `\n${scannerCssLink}` : '',
      )
      .replace(
        /<\?php require __DIR__ \. '\/icons\.php'; \?>/,
        iconsSvg,
      );

    if (/<\?(?:php|=)/i.test(html)) {
      throw new Error(`Unresolved PHP tag remained while rendering ${phpFile}`);
    }

    const htmlFile = phpFile.replace(/\.php$/i, '.html');
    writeFileSync(join(DIST_DIR, htmlFile), html, 'utf8');
  }

  cpSync(ASSETS_DIR, join(DIST_DIR, 'assets'), { recursive: true });
  console.log(`Built ${PAGES.length} static pages and assets into ${DIST_DIR}`);
}

function serveStaticSite(port) {
  const pageRewrites = new Map(PAGES.map(file => [`/${file}`, `/${file.replace(/\.php$/i, '.html')}`]));

  const server = createServer((req, res) => {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=()');

    const redirectTarget = REDIRECTS.get(pathname);
    if (redirectTarget) {
      res.writeHead(302, { Location: redirectTarget });
      res.end();
      return;
    }

    const rewrittenPath = pageRewrites.get(pathname) || pathname;
    const relativePath = rewrittenPath.replace(/^\/+/, '');
    const filePath = resolve(DIST_DIR, relativePath);

    if (!filePath.startsWith(DIST_DIR + (process.platform === 'win32' ? '\\' : '/')) || !existsSync(filePath) || !statSync(filePath).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    if (method === 'HEAD') {
      res.end();
      return;
    }
    res.end(readFileSync(filePath));
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`EcoSort static web service listening on http://127.0.0.1:${port}`);
  });
}

function parsePort(args) {
  const idx = args.indexOf('--port');
  const raw = idx !== -1 ? args[idx + 1] : process.env.PORT || '3000';
  const port = Number(raw);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid port: ${raw}`);
  }
  return port;
}

const args = process.argv.slice(2);
buildStaticSite({ buildFrontend: args.includes('--build-frontend') });
if (args.includes('--serve')) {
  serveStaticSite(parsePort(args));
}
