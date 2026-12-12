import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { recordOne } from '../../plugins/reels/recorder/src/record.ts';
import { cleanup, tempDir } from '../helpers.ts';

/** A shop-like page: a harmless button, a "Buy now" button and a script that POSTs on load. */
const PAGE = `<!doctype html><html><body style="font-family:sans-serif">
<h1>Shop</h1>
<button id="details" onclick="document.body.dataset.details='1'">Show details</button>
<button id="buy" onclick="fetch('/api/order',{method:'POST'})">Buy now</button>
<form action="/checkout" method="post"><button id="submit">Continue</button></form>
<script>
  fetch('/api/track', { method: 'POST', body: '{}' }).catch(() => {});
  setTimeout(() => { window.__READY__ = true; }, 300);
</script></body></html>`;

let server: Server;
let url: string;
let dir: string;
const mutating: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.method !== 'GET') mutating.push(`${req.method} ${req.url}`);
    res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  dir = tempDir('reels-safety-');
});

afterAll(() => {
  server.close();
  cleanup(dir);
});

describe('recording safety', () => {
  it('blocks mutating requests and records harmless interactions', async () => {
    const r = await recordOne(
      { id: 'safe', url, viewport: { width: 400, height: 600 }, readiness: { expression: 'window.__READY__ === true' }, actions: [{ action: 'click', target: { selector: '#details' }, pauseAfter: 200 }] },
      dir,
      { log: () => {} },
    );
    expect(existsSync(r.video)).toBe(true);
    expect(r.blockedRequests.map((b) => `${b.method} ${new URL(b.url).pathname}`)).toContain('POST /api/track');
    expect(mutating).toEqual([]);
  });

  it('refuses to click buttons that would place an order or submit a checkout form', async () => {
    await expect(recordOne({ id: 'buy', url, readiness: { expression: 'window.__READY__ === true' }, actions: [{ action: 'click', target: { selector: '#buy' } }] }, dir, { log: () => {} })).rejects.toThrow(/Refusing to click/);
    await expect(recordOne({ id: 'submit', url, readiness: { expression: 'window.__READY__ === true' }, actions: [{ action: 'click', target: { selector: '#submit' } }] }, dir, { log: () => {} })).rejects.toThrow(/submits a form/);
    expect(mutating).toEqual([]);
    expect(existsSync(join(dir, 'recordings', 'buy.mp4'))).toBe(false);
  });
});
