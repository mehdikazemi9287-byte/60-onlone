// Called by tests.test_initial_html_price_privacy with synthetic data over stdin.
// Use Next's own in-memory HTTP transport. Inspect the complete stream before hydration.
const assert = require("node:assert/strict");
const { Socket } = require("node:net");
const data = JSON.parse(require("node:fs").readFileSync(0, "utf8"));

let responses;
const unexpected = new Set();
global.fetch = async (input) => {
  const url = new URL(input.url ?? input);
  // Next's dev compiler checks for new versions. Keep this test entirely offline.
  if (url.href === "https://registry.npmjs.org/-/package/next/dist-tags") return Response.error();
  const key = url.pathname + url.search;
  if (url.origin !== process.env.BACKEND_INTERNAL_URL || !Object.hasOwn(responses, key)) {
    unexpected.add(key);
    throw new Error("Unregistered test request");
  }
  return Response.json(responses[key]);
};

const next = require("next");
const { createRequestResponseMocks } = require("next/dist/server/lib/mock-request");

function amounts(html) {
  // Include visible text, meta attributes, JSON-LD and serialized React data.
  const digits = html.replace(/\\u([\da-f]{4})/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, code) => String.fromCharCode(Number("0" + code)))
    .replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15));
  const grouped = digits.replace(/(\d)[,٬\u00a0\u202f ](?=\d{3}(?!\d))/g, "$1");
  return new Set(((digits + "\n" + grouped).match(/\d+/g) ?? []).map(Number));
}

async function main() {
  for (const locale of ["fa-IR", "ar-EG", "en-US"]) {
    const n = data.private[0];
    assert.ok(amounts(n.toLocaleString(locale)).has(n));
  }
  const app = next({ dev: true, dir: process.cwd(), hostname: "localhost" });
  try {
    await app.prepare();
    const handle = app.getRequestHandler();
    async function render(url, headers = {}) {
      const { req, res } = createRequestResponseMocks({
        url, headers: { host: "localhost", accept: "text/html", ...headers },
      });
      req.socket = new Socket();
      await handle(req, res);
      await res.hasStreamed;
      const html = Buffer.concat(res.buffers).toString("utf8");
      assert.equal(res.statusCode, 200);
      assert.match(res.getHeader("content-type"), /^text\/html/);
      assert.ok(html.includes("</html>") && html.includes("self.__next_f"));
      assert.ok(!html.includes("__next_error__") && !html.includes("NEXT_HTTP_ERROR_FALLBACK"));
      return html;
    }

    const product = "/products/" + data.product;
    const cases = [
      [product, "روغن آزمون محرمانگی", true],
      ["/products/" + data.other, "روغن سازمانی آزمون محرمانگی"],
      ["/category/" + data.category, "روغن آزمون محرمانگی", true],
      ["/search?q=" + encodeURIComponent("روغن"), "جستجوی کالا"],
      ["/packs/" + data.pack, "سبد آزمون محرمانگی", true],
      ["/bulk", "سفارش عمده برای مراسم و مجموعه‌ها"],
    ];
    for (const viewer of ["guest", "customer"]) {
      responses = data[viewer];
      const headers = viewer === "customer" ? { authorization: data.authorization } : {};
      for (const [url, marker, showRetail] of cases) {
        const html = await render(url, headers);
        assert.ok(html.includes(marker));
        const values = amounts(html);
        if (showRetail) assert.ok(data.retail.some(n => values.has(n)));
        assert.ok(!data.private.some(n => values.has(n)));
      }
    }

    // Positive control: the scanner must detect restricted values in a real rendered response.
    responses = { ...data.guest, ["/api/v1/storefront" + product]: data.control };
    const amountsForControl = amounts(await render(product));
    assert.ok(data.private.some(n => amountsForControl.has(n)));
    assert.equal(unexpected.size, 0);
    console.log("HTML privacy checks passed");
  } finally {
    await app.close();
  }
}

main().then(() => process.exit(0), () => process.exit(1));
