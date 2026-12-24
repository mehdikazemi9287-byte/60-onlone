#!/usr/bin/env node
/**
 * Browser smoke test for the PHASE 2 UI.
 *
 * Drives a real headless Chromium at a phone viewport through the organization
 * admin panel and the employee credit experience, ending in a real split
 * payment placed through the browser.
 *
 *   node scripts/ui_smoke_phase2.mjs
 *
 * Requires the backend on :8000 (migrated + seeded) and the frontend on :3000.
 * Uses the seeded demo organization: hr@parsco.ir / alice@parsco.ir.
 */

import { mkdir } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

import { newSession } from './cdp.mjs';

const FRONTEND = process.env.FRONTEND || 'http://localhost:3000/app';
const API = process.env.API || 'http://localhost:8000';
const SHOTS = new URL('../screenshots/', import.meta.url).pathname;

const HR = { email: 'hr@parsco.ir', password: 'Hr!23456789' };
const ALICE = { email: 'alice@parsco.ir', password: 'Alice!23456' };

let passed = 0;
const failures = [];
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const bold = (s) => `\x1b[1m${s}\x1b[0m`;

function ok(label) { passed += 1; console.log(`  ${green('✓')} ${label}`); }
function assert(condition, label, detail) {
  if (condition) { ok(label); return; }
  failures.push(label);
  console.log(`  ${red('✗')} ${label}`);
  if (detail) console.log(`    ${String(detail).slice(0, 500)}`);
}

/** Sign in through the real login form, as a user would. */
async function signIn(cdp, { email, password }) {
  // Sign the previous user out first: login.html redirects away immediately if
  // a session already exists, so the form would never render.
  await cdp.goto(`${FRONTEND}/index.html`);
  await cdp.evaluate("localStorage.clear(); return true;");
  await cdp.goto(`${FRONTEND}/login.html?next=index.html`);
  await cdp.waitFor('document.querySelector("#login-submit")', 'login form');
  await cdp.evaluate(`
    document.querySelector('#login-email').value = ${JSON.stringify(email)};
    document.querySelector('#login-password').value = ${JSON.stringify(password)};
    document.querySelector('#login-submit').click();
    return true;
  `);
  await cdp.waitFor('localStorage.getItem("70online.token") !== null', `session for ${email}`);
}

async function main() {
  await mkdir(SHOTS, { recursive: true });
  console.log(bold('\n70online — Phase 2 UI smoke test (real Chromium, 414x896)\n'));

  // Put a 30,000,000 IRR line in reach so the split arithmetic is the brief's.
  const { cdp, ws, child } = await newSession({ shotDir: SHOTS, port: 9334 });

  try {
    // ---------------------------------------------- organization admin panel
    console.log(bold('Organization admin panel'));
    await signIn(cdp, HR);
    await cdp.goto(`${FRONTEND}/org.html`);
    await cdp.waitFor('document.querySelector(".stat-grid")', 'summary tab');
    const summary = await cdp.evaluate(`
      return {
        heading: document.querySelector('h1').textContent,
        stats: document.querySelectorAll('.stat').length,
        tabs: [...document.querySelectorAll('[data-tab]')].map(t => t.textContent),
        persian: /[۰-۹]/.test(document.querySelector('.stat-value')?.textContent || ''),
      };
    `);
    assert(summary.heading.includes('پارس فناوری'), `panel header: "${summary.heading}"`);
    assert(summary.stats === 6, `${summary.stats} summary stat tiles rendered`);
    assert(summary.tabs.length === 5, `tabs: ${summary.tabs.join(' / ')}`);
    assert(summary.persian, 'figures render in Persian digits');
    await cdp.shot('10-org-summary');

    console.log(bold('\nEmployees tab'));
    await cdp.evaluate("document.querySelector('[data-tab=members]').click(); return true;");
    await cdp.waitFor('document.querySelector("#m-email")', 'members tab');
    const members = await cdp.evaluate(`
      return {
        rows: document.querySelectorAll('.line').length,
        hasForm: Boolean(document.querySelector('#m-role')),
        toggles: [...document.querySelectorAll('.line button')].map(b => b.textContent),
      };
    `);
    assert(members.rows === 3, `${members.rows} employees listed`);
    assert(members.hasForm, 'add-employee form is present with a role selector');
    assert(members.toggles.length === 3, 'each member has an activate/deactivate control');
    await cdp.shot('11-org-employees');

    console.log(bold('\nCredit allocation tab'));
    await cdp.evaluate("document.querySelector('[data-tab=credit]').click(); return true;");
    await cdp.waitFor('document.querySelector("#a-amount")', 'allocation form');
    const credit = await cdp.evaluate(`
      return {
        allocations: document.querySelectorAll('.card.stack').length,
        memberOptions: document.querySelectorAll('#a-member option').length,
        hasExpiry: Boolean(document.querySelector('#a-expires')),
        hasPerTx: Boolean(document.querySelector('#a-pertx')),
      };
    `);
    assert(credit.allocations >= 2, `${credit.allocations} existing allocations shown`);
    assert(credit.memberOptions >= 3, 'employee dropdown is populated');
    assert(credit.hasExpiry && credit.hasPerTx, 'expiry and per-transaction limit inputs exist');
    await cdp.shot('12-org-credit');

    // Allocating to Alice here does double duty: it exercises the real
    // allocation form, and it funds the split-payment leg below so this test
    // is self-sufficient and repeatable no matter what earlier runs spent.
    console.log(bold('\nAllocate credit for real'));
    const before = await cdp.evaluate(`
      const r = await fetch('${API}/api/v1/organizations/1/credit-allocations',
        { headers: { Authorization: 'Bearer ' + localStorage.getItem('70online.token') } });
      return (await r.json()).total;
    `);
    await cdp.evaluate(`
      const select = document.querySelector('#a-member');
      select.value = [...select.options].find(o => o.textContent.includes('الهام')).value;
      document.querySelector('#a-amount').value = '5000000';   // 5,000,000 Toman = 50,000,000 IRR
      document.querySelector('#a-note').value = 'تخصیص از رابط کاربری';
      document.querySelector('form button[type=submit]').click();
      return true;
    `);
    await sleep(1500);
    const after = await cdp.evaluate(`
      const r = await fetch('${API}/api/v1/organizations/1/credit-allocations',
        { headers: { Authorization: 'Bearer ' + localStorage.getItem('70online.token') } });
      return (await r.json()).total;
    `);
    assert(after === before + 1, `allocation created through the UI (${before} -> ${after})`);

    console.log(bold('\nCredit history + organization orders tabs'));
    await cdp.evaluate("document.querySelector('[data-tab=history]').click(); return true;");
    await cdp.waitFor('document.querySelector("h2")?.textContent.includes("گردش")', 'history tab');
    const history = await cdp.evaluate('return document.querySelectorAll(".line").length;');
    assert(history >= 3, `${history} credit movements listed`);
    await cdp.shot('13-org-history');

    await cdp.evaluate("document.querySelector('[data-tab=orders]').click(); return true;");
    await cdp.waitFor('document.querySelector("h2")?.textContent.includes("سفارش")', 'orders tab');
    ok('organization-funded orders tab renders');

    // ------------------------------------------------- employee credit wallet
    console.log(bold('\nEmployee credit wallet'));
    await signIn(cdp, ALICE);
    await cdp.goto(`${FRONTEND}/index.html`);
    await cdp.waitFor('document.querySelector(".credit-widget")', 'home credit widget');
    const widget = await cdp.evaluate(
      "return document.querySelector('.credit-widget .credit-amount').textContent;");
    assert(/[۰-۹]/.test(widget), `home widget shows credit: ${widget}`);
    await cdp.shot('14-home-credit-widget');

    await cdp.goto(`${FRONTEND}/wallet.html`);
    await cdp.waitFor('document.querySelector(".credit-summary")', 'wallet');
    const wallet = await cdp.evaluate(`
      return {
        total: document.querySelector('.credit-summary .credit-amount').textContent,
        allocations: document.querySelectorAll('.meter').length,
        movements: document.querySelectorAll('.line').length,
        specRows: document.querySelectorAll('.spec dt').length,
      };
    `);
    assert(/[۰-۹]/.test(wallet.total), `wallet total: ${wallet.total}`);
    assert(wallet.allocations >= 1, `${wallet.allocations} allocation card(s) with a usage meter`);
    assert(wallet.movements >= 1, `${wallet.movements} credit movement(s) listed`);
    assert(wallet.specRows >= 4, 'allocation shows allocated / reserved / consumed / expiry');
    await cdp.shot('15-wallet');

    // --------------------------------------------------- split checkout in UI
    // Derive the expected split from live state rather than hard-coding
    // figures, so the test is repeatable no matter how much credit previous
    // runs consumed.
    console.log(bold('\nSplit payment at checkout'));
    const token = await cdp.evaluate("return localStorage.getItem('70online.token');");
    const setup = await cdp.evaluate(`
      const auth = { Authorization: 'Bearer ${token}', 'Content-Type': 'application/json' };
      await fetch('${API}/api/v1/cart', { method: 'DELETE', headers: auth });
      const wallet = await (await fetch('${API}/api/v1/me/credit', { headers: auth })).json();
      const available = wallet.total_available_minor;

      // Pick a quantity of a catalogue item whose total strictly exceeds the
      // available credit, so the order MUST be funded by credit + card.
      const p = (await (await fetch('${API}/api/v1/products/laptop-lenovo-thinkpad-e14')).json()).product;
      const qty = Math.max(2, Math.floor(available / p.price_minor) + 2);
      await fetch('${API}/api/v1/cart/items', { method: 'POST', headers: auth,
        body: JSON.stringify({ product_id: p.id, quantity: qty }) });
      const cart = await (await fetch('${API}/api/v1/cart', { headers: auth })).json();
      return { available, total: cart.total_minor, qty, unit: p.price_minor };
    `);
    assert(setup.available > 0, `Alice has ${setup.available} credit available`);
    assert(setup.total > setup.available,
      `cart total ${setup.total} exceeds available credit ${setup.available}`);

    // The server decides the split. Phase 2 funds an order from a SINGLE
    // allocation (see quote_service.py), so the credit leg is that
    // allocation's usable amount rather than the wallet-wide total.
    await cdp.goto(`${FRONTEND}/checkout.html`);
    await cdp.waitFor('document.querySelector(".funding")', 'funding breakdown');
    const funding = await cdp.evaluate(`
      const q = await (await fetch('${API}/api/v1/checkout/quote',
        { headers: { Authorization: 'Bearer ' + localStorage.getItem('70online.token') } })).json();
      return {
        title: document.querySelector('.funding-title').textContent,
        credit: document.querySelector('.funding-row.credit')?.textContent || '',
        cash: document.querySelector('.funding-row.cash')?.textContent || '',
        total: document.querySelector('.funding-row.total').textContent,
        quoteCredit: q.credit_to_use_minor, quoteCash: q.cash_due_minor,
        quoteTotal: q.cart.total_minor,
      };
    `);
    const expectedCredit = funding.quoteCredit;
    const expectedCash = funding.quoteCash;
    assert(funding.title.includes('ترکیبی'), `breakdown title: "${funding.title}"`);
    assert(expectedCredit > 0 && expectedCash > 0,
      `genuine split: ${expectedCredit} credit + ${expectedCash} card`);
    assert(expectedCredit <= setup.available,
      'credit leg never exceeds the credit actually available');
    assert(funding.quoteCredit + funding.quoteCash === funding.quoteTotal,
      'quote legs add up to the order total');
    assert(funding.quoteTotal === setup.total, 'quote total matches the cart');
    assert(funding.credit.includes('اعتبار سازمانی') && /[۰-۹]/.test(funding.credit),
      `credit leg rendered: "${funding.credit.trim()}"`);
    assert(funding.cash.includes('نقدی') && /[۰-۹]/.test(funding.cash),
      `card leg rendered: "${funding.cash.trim()}"`);
    assert(funding.total.includes('جمع قابل پرداخت'), 'total row rendered');
    await cdp.evaluate(
      "document.querySelector('.funding').scrollIntoView({block:'center'}); return true;");
    await sleep(300);
    await cdp.shot('16-checkout-split');

    console.log(bold('\nPlace the split order'));
    await cdp.evaluate(`
      document.querySelector('#recipient_name').value = 'الهام رضایی';
      document.querySelector('#recipient_phone').value = '۰۹۱۲۳۳۳۳۳۳۳';
      document.querySelector('#province').value = 'تهران';
      document.querySelector('#city').value = 'تهران';
      document.querySelector('#line1').value = 'خیابان کارگر شمالی، پلاک ۴';
      document.querySelector('form button[type=submit]').click();
      return true;
    `);
    await cdp.waitFor('location.pathname.includes("orders.html")', 'order confirmation', 25000);
    await cdp.waitFor('document.querySelector(".order-num")', 'order detail');
    const placed = await cdp.evaluate(`
      const n = document.querySelector('.order-num').textContent;
      const r = await fetch('${API}/api/v1/orders/' + encodeURIComponent(n),
        { headers: { Authorization: 'Bearer ' + localStorage.getItem('70online.token') } });
      const j = await r.json();
      return { number: n, credit: j.order.credit_minor, cash: j.order.cash_minor,
               total: j.order.total_minor, split: j.order.is_split_payment,
               org: j.order.organization?.display_name };
    `);
    assert(placed.credit === expectedCredit,
      `order funded by ${placed.credit} organizational credit (${placed.number})`);
    assert(placed.cash === expectedCash, `order funded by ${placed.cash} card`);
    assert(placed.total === setup.total, `order total is ${placed.total}, unchanged`);
    assert(placed.credit + placed.cash === placed.total, 'funding legs equal the order total');
    assert(placed.split === true, 'order is flagged as a split payment');
    assert(placed.org === 'پارس فناوری', `order attributed to the organization: ${placed.org}`);
    await cdp.shot('17-order-split-placed');

    console.log(bold('\nWallet reflects the spend'));
    await cdp.goto(`${FRONTEND}/wallet.html`);
    await cdp.waitFor('document.querySelector(".credit-summary")', 'wallet');
    const spent = await cdp.evaluate(`
      const r = await fetch('${API}/api/v1/me/credit',
        { headers: { Authorization: 'Bearer ' + localStorage.getItem('70online.token') } });
      const j = await r.json();
      return { available: j.total_available_minor,
               consumed: j.allocations.reduce((s, a) => s + a.consumed_minor, 0),
               reserved: j.allocations.reduce((s, a) => s + a.reserved_minor, 0),
               movements: document.querySelectorAll('.line').length };
    `);
    assert(spent.available === setup.available - expectedCredit,
      `wallet dropped by exactly the credit spent: ${setup.available} -> ${spent.available}`);
    assert(spent.consumed >= expectedCredit,
      `wallet shows ${spent.consumed} consumed (at least the ${expectedCredit} just spent)`);
    assert(spent.reserved === 0, 'no credit left in a reserved state');
    assert(spent.movements >= 3,
      `${spent.movements} movements listed (allocation, reservation, capture)`);
    await cdp.shot('18-wallet-after-spend');

    // ----------------------------------------------------- access boundaries
    console.log(bold('\nAccess boundaries in the UI'));
    await cdp.goto(`${FRONTEND}/org.html`);
    await cdp.waitFor('document.querySelector(".empty") || document.querySelector(".stat-grid")',
      'org page for a plain employee');
    const blocked = await cdp.evaluate(
      "return Boolean(document.querySelector('.empty')) && document.body.textContent.includes('دسترسی');");
    assert(blocked, 'a plain employee is shown a no-access state, not an admin panel');
    await cdp.shot('19-org-no-access');

    await cdp.evaluate("localStorage.clear(); return true;");
    await cdp.goto(`${FRONTEND}/wallet.html`);
    await cdp.waitFor('location.pathname.includes("login.html")', 'auth guard');
    ok('signed-out visitor is redirected from the wallet to login');
  } finally {
    ws.close();
    child.kill();
  }

  console.log(`\n${passed} Phase 2 UI assertions passed, ${failures.length} failed`);
  if (failures.length) {
    console.log(red(failures.map((f) => `  - ${f}`).join('\n')));
    process.exitCode = 1;
  } else {
    console.log(green('screenshots written to screenshots/'));
  }
}

main().catch((error) => {
  console.error(red(`\nPhase 2 smoke test crashed: ${error.stack}`));
  process.exitCode = 1;
});
