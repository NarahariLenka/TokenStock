import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { withStore } from '../storage/index';
import { loadConfig, updateConfig, setConfigValue, BUDGET_PERIODS, saveConfig } from '../core/config';
import { buildSummary } from '../ledger/aggregate';
import { exportJson, usageToCsv } from '../analytics/report';
import { isInside, oneOf, toNonNegInt, ValidationError } from '../security/validate';
import { MODES } from '../core/types';
import { setMode } from '../cli/modes';
import { VERSION } from '../core/version';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2',
};

export interface ServerOptions {
  port: number;
  staticDir: string;
  demo?: boolean;
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Cache-Control': 'no-store',
};

/**
 * Local-only dashboard server. Binds to 127.0.0.1, rejects foreign Host headers
 * (DNS-rebinding defence), requires a per-process random token on every API call,
 * sends no CORS headers, and serves static files with a path-traversal guard.
 */
export function createDashboardServer(opts: ServerOptions) {
  const token = crypto.randomBytes(24).toString('hex');
  const allowedHosts = new Set([`127.0.0.1:${opts.port}`, `localhost:${opts.port}`]);

  const send = (res: http.ServerResponse, status: number, body: string | Buffer, type = 'application/json; charset=utf-8', extra: Record<string, string> = {}) => {
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': type, ...extra });
    res.end(body);
  };
  const json = (res: http.ServerResponse, status: number, v: unknown) => send(res, status, JSON.stringify(v));

  const readBody = (req: http.IncomingMessage): Promise<any> => new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > 16_384) { tooLarge = true; return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooLarge) return reject(new ValidationError('Request body too large'));
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new ValidationError('Invalid JSON')); }
    });
    req.on('error', reject);
  });

  const serveStatic = (res: http.ServerResponse, urlPath: string) => {
    let rel: string;
    try { rel = decodeURIComponent(urlPath); } catch { return send(res, 400, 'Bad request', 'text/plain'); }
    if (rel.includes('\0')) return send(res, 400, 'Bad request', 'text/plain');
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.resolve(opts.staticDir, '.' + rel);
    if (!isInside(opts.staticDir, file)) return send(res, 403, 'Forbidden', 'text/plain');
    let target = file;
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) target = path.join(opts.staticDir, 'index.html'); // SPA fallback
    if (!fs.existsSync(target)) return send(res, 500, 'Dashboard assets missing. Run `npm run build:dashboard`.', 'text/plain');
    const ext = path.extname(target).toLowerCase();
    let body: Buffer | string = fs.readFileSync(target);
    if (path.basename(target) === 'index.html') {
      body = body.toString('utf8').replace('</head>', `<meta name="tokenstock-token" content="${token}"><meta name="tokenstock-demo" content="${opts.demo ? '1' : '0'}"></head>`);
    }
    send(res, 200, body, MIME[ext] ?? 'application/octet-stream', ext === '.html' ? {} : { 'Cache-Control': 'public, max-age=3600' });
  };

  const server = http.createServer(async (req, res) => {
    try {
      if (!allowedHosts.has(String(req.headers.host ?? ''))) return send(res, 421, 'Misdirected request', 'text/plain');
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${opts.port}`);
      if (url.pathname === '/api/health') return json(res, 200, { ok: true, app: 'tokenstock', version: VERSION, pid: process.pid, demo: !!opts.demo });
      if (!url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');
        return serveStatic(res, url.pathname);
      }
      const supplied = String(req.headers['x-tokenstock-token'] ?? url.searchParams.get('token') ?? '');
      if (supplied.length !== token.length || !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(token))) {
        return json(res, 403, { error: 'Missing or invalid dashboard token' });
      }
      if (req.method === 'POST') {
        const origin = req.headers.origin;
        if (origin && !allowedHosts.has(origin.replace(/^https?:\/\//, ''))) return json(res, 403, { error: 'Cross-origin request rejected' });
        if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return json(res, 415, { error: 'Content-Type must be application/json' });
      }

      if (req.method === 'GET' && url.pathname === '/api/summary') {
        const days = Math.min(365, Math.max(7, toNonNegInt(url.searchParams.get('days') ?? '30', 'days', 365)));
        const config = loadConfig();
        const summary = withStore((s) => buildSummary(s, config, { days }));
        return json(res, 200, { summary, config, demo: !!opts.demo });
      }
      if (req.method === 'GET' && url.pathname === '/api/export') {
        const format = oneOf(url.searchParams.get('format') ?? 'json', ['json', 'csv'] as const, 'format');
        const config = loadConfig();
        const body = withStore((s) => format === 'csv' ? usageToCsv(s.listUsage()) : exportJson(buildSummary(s, config), s.listUsage(), s.listEvents()));
        const stamp = new Date().toISOString().slice(0, 10);
        return send(res, 200, body, format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8',
          { 'Content-Disposition': `attachment; filename="tokenstock-${stamp}.${format}"` });
      }
      if (req.method === 'POST' && url.pathname === '/api/mode') {
        if (opts.demo) return json(res, 403, { error: 'Demo dashboard is read-only' });
        const body = await readBody(req);
        const mode = oneOf(body.mode, MODES, 'mode');
        setMode(mode, 'dashboard');
        return json(res, 200, { ok: true, mode });
      }
      if (req.method === 'POST' && url.pathname === '/api/budget') {
        if (opts.demo) return json(res, 403, { error: 'Demo dashboard is read-only' });
        const body = await readBody(req);
        const period = oneOf(body.period, BUDGET_PERIODS, 'period');
        const amount = body.amount === null || body.amount === '' || body.amount === 0 ? null : toNonNegInt(body.amount, 'amount');
        const c = updateConfig((cfg) => { cfg.budgets[period] = amount; });
        return json(res, 200, { ok: true, budgets: c.budgets });
      }
      if (req.method === 'POST' && url.pathname === '/api/config') {
        if (opts.demo) return json(res, 403, { error: 'Demo dashboard is read-only' });
        const body = await readBody(req);
        const next = setConfigValue(loadConfig(), String(body.key ?? ''), body.value);
        saveConfig(next);
        return json(res, 200, { ok: true, config: next });
      }
      return json(res, 404, { error: 'Not found' });
    } catch (err) {
      if (err instanceof ValidationError) return json(res, 400, { error: err.message });
      return json(res, 500, { error: 'Internal error' });
    }
  });
  return { server, token };
}
