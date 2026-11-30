// Shared Chrome DevTools Protocol glue for the smoke tests.
// Node's built-in WebSocket only -- no Playwright/Puppeteer dependency.

import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

export const CHROME = process.env.CHROME_BIN
  || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';

// ----------------------------------------------------------------- CDP glue
export class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.sessionId = null;
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}, useSession = true) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (useSession && this.sessionId) payload.sessionId = this.sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`${method} timed out`));
      }, 30000);
    });
  }

  /** Evaluate an async expression in the page and return its JSON value. */
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression: `(async () => { ${expression} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description
        || JSON.stringify(result.exceptionDetails));
    }
    return result.result.value;
  }

  async goto(url) {
    await this.send('Page.navigate', { url });
    for (let i = 0; i < 120; i += 1) {
      await sleep(100);
      const ready = await this.evaluate(
        'return document.readyState === "complete" && location.href;',
      ).catch(() => null);
      if (ready) return ready;
    }
    throw new Error(`navigation to ${url} did not complete`);
  }

  /** Wait until a predicate expression returns truthy. */
  async waitFor(expression, label, timeoutMs = 12000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const value = await this.evaluate(`return (${expression});`).catch(() => null);
      if (value) return value;
      await sleep(120);
    }
    throw new Error(`timed out waiting for ${label}`);
  }

  async shot(name) {
    if (!this.shotDir) return;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(`${this.shotDir}${name}.png`, Buffer.from(data, 'base64'));
  }
}

export async function launchChrome(port = 9333) {
  const child = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--window-size=414,896', // a phone viewport: this UI is mobile-first
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  for (let i = 0; i < 100; i += 1) {
    await sleep(150);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return { child, info: await response.json() };
    } catch { /* not up yet */ }
  }
  child.kill();
  throw new Error('chromium did not expose a debugging endpoint');
}


/** Connect to a fresh page target and return a ready Cdp session. */
export async function newSession({ shotDir, width = 414, height = 896, port = 9333 } = {}) {
  const { child, info } = await launchChrome(port);
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const cdp = new Cdp(ws);
  cdp.shotDir = shotDir;
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' }, false);
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }, false);
  cdp.sessionId = sessionId;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 2, mobile: true,
  });
  return { cdp, ws, child };
}
