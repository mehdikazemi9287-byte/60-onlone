// سنجش فقط‌خواندنی ظاهر یک سایت در عرض ۳۶۰ و ۱۴۴۰. در کنسول همان سایت اجرا شود: await designAudit() یا designAudit(['/','/x'])
// فقط HTML سرور سنجیده می‌شود (بدون جاوااسکریپت)؛ متن روی عکس و گرادیان را چشمی ببینید. هیچ چیزی در سایت ذخیره نمی‌شود.
(() => {
  const n = o => Object.keys(o).length, inc = (o, k) => (o[k] = (o[k] || 0) + 1);
  const top = (o, c) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, c).map(x => x[0] + ' ×' + x[1]).join(' , ');
  const P = c => { const m = (c || '').match(/[\d.]+/g); return m && /^rgb/.test(c) ? [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]] : null; };
  const L = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const measure = (d, w) => {
    const cs = e => w.getComputedStyle(e), W = d.documentElement.clientWidth;
    const els = [...d.body.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(), s = cs(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.opacity !== '0'; }).slice(0, 6000);
    const bg = e => { for (; e; e = e.parentElement) { const s = cs(e); if (s.backgroundImage !== 'none') return null; const c = P(s.backgroundColor); if (!c) return null; if (c[3] > .98) return c; if (c[3] > 0 || /absolute|fixed/.test(s.position)) return null; } return [255, 255, 255, 1]; };
    const fs = {}, ff = {}, sh = {}, rad = {}, btn = {}, tc = {}, low = {}, small = {}, tiny = {}; let lowN = 0, smallN = 0, tinyN = 0, off = 0, sp = 0, inp = 0;
    for (const e of els) {
      const s = cs(e), t = [...e.childNodes].filter(x => x.nodeType === 3).map(x => x.textContent.trim()).join('');
      if (t) {
        const z = parseFloat(s.fontSize); inc(fs, z); inc(ff, s.fontFamily.split(',')[0]); inc(tc, s.color);
        if (z > 0 && z < 12) { tinyN++; inc(tiny, t.slice(0, 16) + '@' + z); }
        const c = P(s.color), b = bg(e);
        if (c && b && c[3] > .98) { const a = L(c), q = L(b), r = (Math.max(a, q) + .05) / (Math.min(a, q) + .05); if (r < ((z >= 24 || (z >= 18.6 && +s.fontWeight >= 700)) ? 3 : 4.5)) { lowN++; inc(low, c.slice(0, 3) + ' / ' + b.slice(0, 3) + ' ~' + r.toFixed(1)); } }
      }
      for (const k of ['paddingTop', 'paddingLeft', 'marginTop', 'rowGap']) { const v = parseFloat(s[k]); if (v > 0 && v <= 96) { sp++; if (Math.abs(v % 4) > .1 && Math.abs(v % 4) < 3.9) off++; } }
      if (s.boxShadow !== 'none') inc(sh, s.boxShadow);
      if (parseFloat(s.borderTopLeftRadius) > 0) inc(rad, s.borderTopLeftRadius);
      if (/^(BUTTON|A|INPUT|SELECT)$/.test(e.tagName)) {
        const r = e.getBoundingClientRect();
        if (s.display !== 'inline' && (r.height < 44 || r.width < 44)) { smallN++; inc(small, (e.innerText || e.ariaLabel || e.placeholder || e.tagName).trim().slice(0, 14) + ' ' + (r.width | 0) + 'x' + (r.height | 0)); }
        if (e.tagName === 'BUTTON') inc(btn, [s.backgroundColor, s.borderRadius, r.height | 0, s.fontSize].join());
        if (/INPUT|SELECT/.test(e.tagName) && !/radio|checkbox/.test(e.type) && parseFloat(s.fontSize) < 16) inp++;
      }
    }
    const H = [...d.querySelectorAll('h1,h2,h3,h4')].map(h => +h.tagName[1]); let sk = 0; H.forEach((h, i) => { if (i && h - H[i - 1] > 1) sk++; });
    const im = [...d.images], ov = d.documentElement.scrollWidth - W;
    return { overflow: ov, wide: ov > 1 ? els.filter(e => { const r = e.getBoundingClientRect(); return r.left < -2 || r.right > W + 2; }).slice(0, 3).map(e => e.tagName + '.' + String(e.className).slice(0, 30)).join(' , ') : '', h1: H.filter(x => x === 1).length, headingSkips: sk, sizes: n(fs), fonts: top(ff, 3), textColors: n(tc), under12: tinyN + ' ' + top(tiny, 2), lowContrast: lowN + ' ' + top(low, 3), under44: smallN + ' ' + top(small, 3), offGridPct: Math.round(off / (sp || 1) * 100), shadows: n(sh), radii: n(rad), buttons: n(btn), inputsUnder16: inp, noAlt: im.filter(i => !i.hasAttribute('alt')).length + ' of ' + im.length, broken: im.filter(i => i.complete && !i.naturalWidth && i.getAttribute('src')).length, dir: d.documentElement.dir, chars: d.body.innerText.length };
  };
  window.designAudit = async (paths, max = 4) => {
    if (!paths) { const seen = new Set(); paths = [location.pathname]; for (const a of document.querySelectorAll('a[href]')) { const p = a.pathname, s = (p || '').split('/')[1]; if (a.host === location.host && s && !seen.has(s) && !/logout|admin|\.\w{3,4}$/i.test(p) && paths.length < max) { seen.add(s); paths.push(p); } } }
    const R = window.__R = [], keep = [];
    for (const p of paths) {
      let h, st; try { const r = await fetch(p, { credentials: 'omit' }); st = r.status; h = await r.text(); } catch (e) { R.push({ p, err: String(e).slice(0, 80) }); continue; }
      h = h.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<\/?noscript>/gi, '').replace(/loading=.lazy./gi, '').replace(/<head([^>]*)>/i, '<head$1><base href="' + location.origin + p + '">');
      let row; for (const vw of [360, 1440]) {
        const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;left:-5000px;top:0;border:0;height:900px;width:' + vw + 'px'; f.srcdoc = h; document.body.append(f);
        await new Promise(r => { f.onload = r; setTimeout(r, 8000); }); await new Promise(r => setTimeout(r, 700));
        try { const m = measure(f.contentDocument, f.contentWindow); if (vw < 1000) row = { p: decodeURIComponent(p).slice(0, 30), st, ...m }; else row.deskOverflow = m.overflow; } catch (e) { row = row || { p, err: String(e).slice(0, 80) }; }
        if (vw < 1000 && keep.length < 3) keep.push(f); else f.remove();
      }
      R.push(row);
    }
    const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;background:#888;z-index:2147483646'; document.body.append(o); keep.forEach((f, i) => { f.style.left = (20 + i * 385) + 'px'; f.style.zIndex = 2147483647; });
    R.push('END'); return R;
  };
})();
