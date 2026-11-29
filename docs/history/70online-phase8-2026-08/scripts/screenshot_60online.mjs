#!/usr/bin/env node
/**
 * 60online visual QA — populated authenticated screenshots
 * 14 screens × 2 viewports (mobile 375 + desktop 1440) = 28 screenshots
 *
 * Demo accounts (seeded):
 *   demo@60online.ir / Demo!2345          — retail customer
 *   alice@parsco.ir  / Alice!23456        — org employee with 200M credit
 *   supplier.tehran@60online.ir / Sup!Tehran1 — supplier
 *   admin@60online.ir / Admin!2345        — platform admin
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { Cdp, launchChrome } from '/root/phase5-work/70online-mvp/scripts/cdp.mjs';

const API  = 'http://localhost:8000';
const SITE = 'http://localhost:8080';
const OUT  = '/root/phase5-work/70online-mvp/docs/screenshots_v3';

// ── helpers ──────────────────────────────────────────────────────────────────
async function apiPost(path, body, token) {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = `Bearer ${token}`;
  const r = await fetch(`${API}${path}`, { method: 'POST', headers: h, body: JSON.stringify(body) });
  return r.ok ? r.json() : null;
}
async function apiGet(path, token) {
  const h = {};
  if (token) h.Authorization = `Bearer ${token}`;
  const r = await fetch(`${API}${path}`, { headers: h });
  return r.ok ? r.json() : null;
}
async function apiPatch(path, body, token) {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = `Bearer ${token}`;
  const r = await fetch(`${API}${path}`, { method: 'PATCH', headers: h, body: JSON.stringify(body) });
  return r.ok ? r.json() : null;
}

async function login(email, password) {
  const d = await apiPost('/api/v1/auth/login', { email, password });
  return d?.access_token || null;
}

async function getProducts(token) {
  const d = await apiGet('/api/v1/products?page_size=4', token);
  return d?.items || [];
}

// ── seed cart & order state ───────────────────────────────────────────────────
async function seedState() {
  console.log('  seeding demo state...');
  // Login as retail customer
  const demoToken = await login('demo@60online.ir', 'Demo!2345');
  if (!demoToken) { console.log('  ✗ demo login failed'); return {}; }

  // Clear cart, add 2 items
  await fetch(`${API}/api/v1/cart`, { method: 'DELETE', headers: { Authorization: `Bearer ${demoToken}` } });
  const prods = await getProducts(demoToken);
  for (const p of prods.slice(0, 2)) {
    await apiPost('/api/v1/cart/items', { product_id: p.id, quantity: 2 }, demoToken);
  }

  // Employee with credit
  const aliceToken = await login('alice@parsco.ir', 'Alice!23456');
  if (aliceToken) {
    await fetch(`${API}/api/v1/cart`, { method: 'DELETE', headers: { Authorization: `Bearer ${aliceToken}` } });
    for (const p of prods.slice(0, 2)) {
      await apiPost('/api/v1/cart/items', { product_id: p.id, quantity: 1 }, aliceToken);
    }
  }

  // Supplier login
  const supplierToken = await login('supplier.tehran@60online.ir', 'Sup!Tehran1');

  // Admin login
  const adminToken = await login('admin@60online.ir', 'Admin!2345');

  console.log(`  ✓ seeded: demo=${!!demoToken} alice=${!!aliceToken} supplier=${!!supplierToken} admin=${!!adminToken}`);
  return { demoToken, aliceToken, supplierToken, adminToken };
}

// ── CDP session ───────────────────────────────────────────────────────────────
async function makeSession(port, width, height) {
  const { child, info } = await launchChrome(port);
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  const cdp = new Cdp(ws);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' }, false);
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }, false);
  cdp.sessionId = sessionId;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: width <= 480 ? 2 : 1,
    mobile: width <= 480,
  });
  return { cdp, ws, child };
}

async function injectAuth(cdp, url, token, user) {
  await cdp.send('Page.navigate', { url: `${SITE}/index.html` });
  await sleep(600);
  await cdp.send('Runtime.evaluate', {
    expression: `
      try {
        localStorage.setItem('60online.token', ${JSON.stringify(token)});
        localStorage.setItem('60online.user', ${JSON.stringify(JSON.stringify(user))});
        localStorage.setItem('60online.apiBase', ${JSON.stringify(API)});
      } catch(e) {}
      'done'
    `,
  });
}

async function screenshot(cdp, url, waitMs) {
  await cdp.send('Page.navigate', { url });
  await sleep(waitMs);
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: false, fromSurface: true,
  });
  return data;
}

// ── screen definitions ────────────────────────────────────────────────────────
function screens(tokens) {
  // demoToken for general pages, aliceToken for credit/org, supplierToken for supplier pages
  const { demoToken, aliceToken, supplierToken, adminToken } = tokens;
  return [
    { name: 'home',               url: `${SITE}/index.html`,          wait: 2000, token: demoToken },
    { name: 'search',             url: `${SITE}/search.html`,         wait: 1800, token: demoToken },
    { name: 'product',            url: `${SITE}/product.html?slug=appliance-kettle-2l`, wait: 1800, token: demoToken },
    { name: 'cart',               url: `${SITE}/cart.html`,           wait: 1800, token: demoToken },
    { name: 'checkout',           url: `${SITE}/checkout.html`,       wait: 2000, token: aliceToken || demoToken },
    { name: 'wallet',             url: `${SITE}/wallet.html`,         wait: 2000, token: aliceToken || demoToken },
    { name: 'org-dashboard',      url: `${SITE}/org.html`,            wait: 2000, token: aliceToken || demoToken },
    { name: 'supplier-dashboard', url: `${SITE}/supplier.html`,       wait: 2000, token: supplierToken || adminToken },
    { name: 'supplier-wizard',    url: `${SITE}/supplier-wizard.html`,wait: 1600, token: adminToken },
    { name: 'exception-inbox',    url: `${SITE}/exception-inbox.html`,wait: 1800, token: adminToken },
    { name: 'admin-connectors',   url: `${SITE}/admin-connectors.html`,wait: 1800, token: adminToken },
    { name: 'scanner',            url: `${SITE}/scanner.html`,        wait: 1400, token: adminToken },
    { name: 'admin-finance',      url: `${SITE}/admin-finance.html`,  wait: 1800, token: adminToken },
    { name: 'tracking',           url: `${SITE}/tracking.html`,       wait: 1600, token: demoToken },
  ];
}

const VIEWPORTS = [
  { name: 'mobile',  width: 375,  height: 812,  port: 9551 },
  { name: 'desktop', width: 1440, height: 900,  port: 9552 },
];

// ── main ──────────────────────────────────────────────────────────────────────
async function main() {
  await mkdir(OUT, { recursive: true });

  const tokens = await seedState();
  const SCREENS = screens(tokens);
  const total = SCREENS.length * VIEWPORTS.length;
  let done = 0;

  for (const vp of VIEWPORTS) {
    console.log(`\n── ${vp.name} (${vp.width}px) ──`);
    const { cdp, child } = await makeSession(vp.port, vp.width, vp.height);

    let lastToken = null;
    for (const screen of SCREENS) {
      process.stdout.write(`  ${screen.name.padEnd(22)}`);
      try {
        // Re-inject auth if token changes between screens
        if (screen.token && screen.token !== lastToken) {
          const user = screen.token === tokens.supplierToken
            ? { name: 'مدیر تأمین‌کننده تهران', role: 'supplier' }
            : screen.token === tokens.adminToken
              ? { name: 'مدیر سامانه', role: 'admin' }
              : screen.token === tokens.aliceToken
                ? { name: 'الهام رضایی' }
                : { name: 'کاربر نمونه' };
          await injectAuth(cdp, screen.url, screen.token, user);
          lastToken = screen.token;
        }

        const png = await screenshot(cdp, screen.url, screen.wait);
        const path = `${OUT}/${screen.name}-${vp.name}.png`;
        await writeFile(path, Buffer.from(png, 'base64'));
        done++;
        console.log(`✓ (${done}/${total})`);
      } catch (e) {
        console.log(`✗ ${e.message}`);
      }
    }

    child.kill();
    await sleep(400);
  }

  console.log(`\nDone: ${done}/${total} screenshots → ${OUT}/`);
}

main().catch(e => { console.error(e); process.exit(1); });
