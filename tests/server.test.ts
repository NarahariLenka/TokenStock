import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createDashboardServer } from '../src/server/server';
import { useTempHome, tempDir } from './helpers';
import { loadConfig } from '../src/core/config';

function req(port: number, p: string, opts: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method: opts.method ?? 'GET', headers: { host: `127.0.0.1:${port}`, ...opts.headers } }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body, headers: res.headers }));
    });
    r.on('error', reject);
    if (opts.body) r.write(opts.body);
    r.end();
  });
}

describe('dashboard server security', () => {
  let port = 0;
  let token = '';
  let server: http.Server;
  let staticDir: string;

  beforeAll(async () => {
    useTempHome();
    staticDir = tempDir();
    fs.writeFileSync(path.join(staticDir, 'index.html'), '<html><head></head><body>ok</body></html>');
    fs.writeFileSync(path.join(tempDir(), 'secret.txt'), 'nope');
    // Pick a free port first, then create the server bound to it (Host checks need the real port).
    const probe = http.createServer();
    await new Promise<void>((r) => probe.listen(0, '127.0.0.1', () => r()));
    port = (probe.address() as AddressInfo).port;
    await new Promise<void>((r) => probe.close(() => r()));
    const created = createDashboardServer({ port, staticDir });
    server = created.server;
    token = created.token;
    await new Promise<void>((r) => server.listen(port, '127.0.0.1', () => r()));
  });
  afterAll(() => server.close());

  it('serves the app with the token injected and strict security headers', async () => {
    const r = await req(port, '/');
    expect(r.status).toBe(200);
    expect(r.body).toContain(`content="${token}"`);
    expect(r.headers['content-security-policy']).toMatch(/default-src 'self'/);
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects foreign Host headers (DNS rebinding)', async () => {
    const r = await req(port, '/api/health', { headers: { host: 'evil.example:80' } });
    expect(r.status).toBe(421);
  });

  it('requires the token for API calls', async () => {
    expect((await req(port, '/api/summary')).status).toBe(403);
    expect((await req(port, '/api/summary', { headers: { 'x-tokenstock-token': 'x'.repeat(48) } })).status).toBe(403);
    const ok = await req(port, '/api/summary', { headers: { 'x-tokenstock-token': token } });
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body).summary.hasData).toBe(false);
  });

  it('blocks static path traversal', async () => {
    for (const p of ['/../secret.txt', '/%2e%2e/%2e%2e/secret.txt', '/..%5c..%5csecret.txt']) {
      const r = await req(port, p);
      expect(r.body).not.toContain('nope');
    }
  });

  it('validates POST requests (content type, origin, values)', async () => {
    const h = { 'x-tokenstock-token': token, 'content-type': 'application/json' };
    expect((await req(port, '/api/mode', { method: 'POST', headers: { 'x-tokenstock-token': token, 'content-type': 'text/plain' }, body: '{"mode":"stock"}' })).status).toBe(415);
    expect((await req(port, '/api/mode', { method: 'POST', headers: { ...h, origin: 'http://evil.example' }, body: '{"mode":"stock"}' })).status).toBe(403);
    expect((await req(port, '/api/mode', { method: 'POST', headers: h, body: '{"mode":"hacked"}' })).status).toBe(400);
    expect((await req(port, '/api/mode', { method: 'POST', headers: h, body: '{"mode":"stock"}' })).status).toBe(200);
    expect(loadConfig().mode).toBe('stock');
    expect((await req(port, '/api/budget', { method: 'POST', headers: h, body: '{"period":"daily","amount":"750k"}' })).status).toBe(200);
    expect(loadConfig().budgets.daily).toBe(750_000);
    expect((await req(port, '/api/config', { method: 'POST', headers: h, body: '{"key":"mode","value":"x"}' })).status).toBe(400);
    expect((await req(port, '/api/mode', { method: 'POST', headers: h, body: 'x'.repeat(20000) })).status).toBe(400);
  });

  it('exports CSV with an attachment header', async () => {
    const r = await req(port, `/api/export?format=csv&token=${token}`);
    expect(r.status).toBe(200);
    expect(r.headers['content-disposition']).toMatch(/attachment/);
    expect(r.body.split('\n')[0]).toMatch(/^timestamp,day,session_id/);
  });
});
