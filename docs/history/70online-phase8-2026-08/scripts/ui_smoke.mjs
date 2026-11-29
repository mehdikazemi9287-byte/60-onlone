#!/usr/bin/env node
/**
 * Browser smoke test for Flow 1's UI.
 *
 * Drives a real headless Chromium over the DevTools Protocol using only Node's
 * built-in WebSocket -- there is no Playwright/Puppeteer dependency to install.
 * It loads each page, asserts the rendered DOM, exercises the real interactions
 * (register, add to cart, change quantity, checkout) and writes screenshots.
 *
 *   node scripts/ui_smoke.mjs
 *
 * Requires the backend on :8000 and the frontend on :3000.
 */

import { mkdir } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

import { Cdp, launchChrome } from './cdp.mjs';

const FRONTEND = process.env.FRONTEND || 'http://localhost:3000/app';
const SHOTS = new URL('../screenshots/', import.meta.url).pathname;
const PORT = 9333;

let passed = 0;
const failures = [];

const green = (s) => `\x1b[32m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const bold = (s) => `\x1b[1m${s}\x1b[0m`;

function ok(label) { passed += 1; console.log(`  ${green('✓')} ${label}`); }
function bad(label, detail) {
  failures.push(label);
  console.log(`  ${red('✗')} ${label}`);
  if (detail) console.log(`    ${String(detail).slice(0, 400)}`);
}
function assert(condition, label, detail) {
  if (condition) ok(label); else bad(label, detail);
}

// CDP glue lives in scripts/cdp.mjs so both smoke tests share it.

// -------------------------------------------------------------------- main
async function main() {
  await mkdir(SHOTS, { recursive: true });
  console.log(bold('\n70online — UI smoke test (real Chromium, 414x896)\n'));

  const { child, info } = await launchChrome();
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  const cdp = new Cdp(ws);
  cdp.shotDir = SHOTS;
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' }, false);
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }, false);
  cdp.sessionId = sessionId;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 414, height: 896, deviceScaleFactor: 2, mobile: true,
  });

  const email = `ui-${Date.now()}@example.com`;
  const password = 'UiPassw0rd!23';

  try {
    // ---------------------------------------------------------------- home
    console.log(bold('Home'));
    await cdp.goto(`${FRONTEND}/index.html`);
    await cdp.waitFor('document.querySelectorAll(".product").length > 0', 'product cards');
    const home = await cdp.evaluate(`
      return {
        dir: document.documentElement.dir,
        lang: document.documentElement.lang,
        products: document.querySelectorAll('.product').length,
        chips: document.querySelectorAll('.chip').length,
        tabs: document.querySelectorAll('.tabbar a').length,
        hero: document.querySelector('.hero h1')?.textContent || '',
        persianPrice: /[۰-۹]/.test(document.querySelector('.price')?.textContent || ''),
      };
    `);
    assert(home.dir === 'rtl' && home.lang === 'fa', 'page is RTL and lang="fa"', JSON.stringify(home));
    assert(home.products === 8, `home renders ${home.products} product cards`);
    assert(home.chips >= 6, `${home.chips} category chips rendered`);
    assert(home.tabs === 5, 'mobile tab bar has 5 items (Phase 2 added the credit tab)');
    assert(home.persianPrice, 'prices render in Persian digits');
    assert(home.hero.length > 0, `hero headline: "${home.hero}"`);
    await cdp.shot('01-home');

    // -------------------------------------------------------------- search
    console.log(bold('\nCategory / Search'));
    await cdp.goto(`${FRONTEND}/search.html?q=${encodeURIComponent('لپ‌تاپ')}`);
    await cdp.waitFor('document.querySelectorAll(".product").length > 0', 'search results');
    const search = await cdp.evaluate(`
      return {
        heading: document.querySelector('h1').textContent,
        count: document.querySelectorAll('.product').length,
        summary: document.querySelector('.sub').textContent,
      };
    `);
    assert(search.count === 3, `search for "لپ‌تاپ" shows ${search.count} results`);
    assert(search.summary.includes('کالا'), `result summary: "${search.summary}"`);
    await cdp.shot('02-search');

    console.log(bold('\nCategory filter'));
    await cdp.goto(`${FRONTEND}/search.html?category=mobile`);
    await cdp.waitFor('document.querySelectorAll(".product").length > 0', 'category results');
    const byCategory = await cdp.evaluate('return document.querySelectorAll(".product").length;');
    assert(byCategory === 3, `category "mobile" shows ${byCategory} products`);

    // ------------------------------------------------------------ register
    console.log(bold('\nRegister'));
    await cdp.goto(`${FRONTEND}/login.html?mode=register&next=index.html`);
    await cdp.waitFor('document.querySelector("#reg-submit")', 'register form');
    await cdp.evaluate(`
      document.querySelector('#reg-name').value = 'کاربر رابط کاربری';
      document.querySelector('#reg-email').value = ${JSON.stringify(email)};
      document.querySelector('#reg-phone').value = '09120000001';
      document.querySelector('#reg-password').value = ${JSON.stringify(password)};
      return true;
    `);
    await cdp.shot('03-register');
    await cdp.evaluate("document.querySelector('#reg-submit').click(); return true;");
    await cdp.waitFor('localStorage.getItem("70online.token") !== null', 'session token');
    const who = await cdp.evaluate('return JSON.parse(localStorage.getItem("70online.user")).email;');
    assert(who === email, `registered and signed in as ${who}`);

    // ------------------------------------------------------- product + cart
    console.log(bold('\nProduct detail'));
    await cdp.goto(`${FRONTEND}/product.html?slug=appliance-kettle-2l`);
    await cdp.waitFor('document.querySelector(".qty")', 'quantity stepper');
    const detail = await cdp.evaluate(`
      return {
        title: document.querySelector('h1').textContent,
        price: document.querySelector('.price').textContent,
        hasDescription: (document.querySelectorAll('.card p')[0]?.textContent || '').length > 20,
        specRows: document.querySelectorAll('.spec dt').length,
        qty: document.querySelector('.qty .n').textContent,
      };
    `);
    assert(detail.title.includes('کتری'), `product page title: "${detail.title}"`);
    assert(detail.hasDescription, 'product description is rendered');
    assert(detail.specRows === 3, `${detail.specRows} spec rows rendered`);
    await cdp.shot('04-product');

    console.log(bold('\nStepper + add to cart'));
    await cdp.evaluate("document.querySelectorAll('.qty button')[1].click(); return true;");
    const stepped = await cdp.evaluate("return document.querySelector('.qty .n').textContent;");
    assert(stepped === '۲', `stepper incremented to ${stepped} (Persian digit)`);
    await cdp.evaluate("document.querySelector('.btn.block').click(); return true;");
    await cdp.waitFor('document.querySelector("#toast")?.classList.contains("show")', 'toast');
    const toastText = await cdp.evaluate("return document.querySelector('#toast').textContent;");
    assert(toastText.includes('سبد'), `toast confirmed: "${toastText}"`);

    // ---------------------------------------------------------------- cart
    console.log(bold('\nCart'));
    await cdp.goto(`${FRONTEND}/cart.html`);
    await cdp.waitFor('document.querySelector(".summary")', 'cart summary');
    const cart = await cdp.evaluate(`
      const dd = [...document.querySelectorAll('.summary dd')].map(n => n.textContent);
      return {
        lines: document.querySelectorAll('.line').length,
        qty: document.querySelector('.qty .n').textContent,
        totals: dd,
        freeShipping: document.querySelector('.alert.ok')?.textContent || '',
      };
    `);
    assert(cart.lines === 1, `${cart.lines} cart line rendered`);
    assert(cart.qty === '۲', `line quantity is ${cart.qty}`);
    assert(cart.totals.length === 3, `summary shows ${cart.totals.length} amounts: ${cart.totals.join(' | ')}`);
    assert(cart.freeShipping.includes('رایگان'), 'free-shipping notice shown above the threshold');
    await cdp.shot('05-cart');

    console.log(bold('\nQuantity change writes through to the server'));
    await cdp.evaluate("document.querySelectorAll('.qty button')[0].click(); return true;");
    await cdp.waitFor("document.querySelector('.qty .n').textContent === '۱'", 'decrement');
    const afterDec = await cdp.evaluate(`
      const r = await fetch('http://localhost:8000/api/v1/cart', {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('70online.token') } });
      const j = await r.json();
      return j.item_count;
    `);
    assert(afterDec === 1, `server-side cart now holds ${afterDec} unit`);

    // ------------------------------------------------------------ checkout
    console.log(bold('\nCheckout'));
    await cdp.goto(`${FRONTEND}/checkout.html`);
    await cdp.waitFor('document.querySelector("#line1")', 'checkout form');
    await cdp.evaluate(`
      document.querySelector('#recipient_name').value = 'مهدی کاظمی';
      document.querySelector('#recipient_phone').value = '۰۹۱۲۱۲۳۴۵۶۷';
      document.querySelector('#province').value = 'تهران';
      document.querySelector('#city').value = 'تهران';
      document.querySelector('#postal_code').value = '۱۴۳۴۹۳۳۴۵۱';
      document.querySelector('#line1').value = 'خیابان ولیعصر، کوچه بهار، پلاک ۱۲، واحد ۳';
      return true;
    `);
    await cdp.shot('06-checkout');

    console.log(bold('\nValidation is surfaced inline'));
    const emptyName = await cdp.evaluate(`
      document.querySelector('#recipient_name').value = '';
      document.querySelector('form button[type=submit]').click();
      await new Promise(r => setTimeout(r, 900));
      return document.querySelector('#recipient_name-err').textContent;
    `);
    assert(emptyName.length > 0, `empty name shows a field error: "${emptyName}"`);

    console.log(bold('\nPlace the order'));
    await cdp.evaluate(`
      document.querySelector('#recipient_name').value = 'مهدی کاظمی';
      document.querySelector('form button[type=submit]').click();
      return true;
    `);
    await cdp.waitFor('location.pathname.includes("orders.html")', 'redirect to the order page', 20000);
    await cdp.waitFor('document.querySelector(".order-num")', 'order detail');
    const placed = await cdp.evaluate(`
      return {
        heading: document.querySelector('h1').textContent,
        number: document.querySelector('.order-num').textContent,
        status: document.querySelector('.pill').textContent,
        ok: document.querySelector('.alert.ok')?.textContent || '',
        payRef: [...document.querySelectorAll('.spec dd')].pop()?.textContent || '',
      };
    `);
    assert(placed.number.startsWith('ORD-'), `order number rendered: ${placed.number}`);
    assert(placed.status.includes('پرداخت'), `status pill: "${placed.status}"`);
    assert(placed.ok.length > 0, 'success banner shown');
    await cdp.shot('07-order-placed');

    // ------------------------------------------------------------- orders
    console.log(bold('\nMy orders'));
    await cdp.goto(`${FRONTEND}/orders.html`);
    await cdp.waitFor('document.querySelector(".order-card")', 'order list');
    const list = await cdp.evaluate(`
      return {
        cards: document.querySelectorAll('.order-card').length,
        first: document.querySelector('.order-num').textContent,
        total: document.querySelector('.order-card .price').textContent,
      };
    `);
    assert(list.cards === 1, `${list.cards} order listed`);
    assert(list.first === placed.number, 'the listed order matches the one just placed');
    assert(/[۰-۹]/.test(list.total), `total shown in Persian digits: ${list.total}`);
    await cdp.shot('08-orders');

    // ------------------------------------------------------------ 404 page
    console.log(bold('\nEmpty + guarded states'));
    await cdp.evaluate('localStorage.clear(); return true;');
    await cdp.goto(`${FRONTEND}/cart.html`);
    await cdp.waitFor('location.pathname.includes("login.html")', 'auth guard');
    ok('signed-out visitor is redirected from the cart to login');
    await cdp.shot('09-login');
  } finally {
    ws.close();
    child.kill();
  }

  console.log(`\n${passed} UI assertions passed, ${failures.length} failed`);
  if (failures.length) {
    console.log(red(failures.map((f) => `  - ${f}`).join('\n')));
    process.exitCode = 1;
  } else {
    console.log(green('screenshots written to screenshots/'));
  }
}

main().catch((error) => {
  console.error(red(`\nsmoke test crashed: ${error.stack}`));
  process.exitCode = 1;
});
