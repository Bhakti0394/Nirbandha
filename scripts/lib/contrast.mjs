// Shared colour-contrast checker for the visual audits.
// Pass { min: 7 } to require 7:1 for every text pair (Contrast theme).
export async function contrastCheck(page, options = {}) {
  return page.evaluate((options) => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const parseAlpha = (s) => {
      s = String(s).trim();
      if (s.endsWith("%")) return parseFloat(s) / 100;
      const n = parseFloat(s);
      return Number.isNaN(n) ? 1 : n;
    };
    const parseNum = (s, scale) => {
      s = String(s).trim();
      if (s.endsWith("%")) return (parseFloat(s) / 100) * scale;
      return parseFloat(s);
    };
    const oklchToRgb = (L, C, H, a) => {
      const hr = (H * Math.PI) / 180;
      const labA = C * Math.cos(hr);
      const labB = C * Math.sin(hr);
      const l_ = L + 0.3963377774 * labA + 0.2158037573 * labB;
      const m_ = L - 0.1055613458 * labA - 0.0638541728 * labB;
      const s_ = L - 0.0894841775 * labA - 1.291485548 * labB;
      const l = l_ * l_ * l_;
      const m = m_ * m_ * m_;
      const s = s_ * s_ * s_;
      let r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
      let g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
      let b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
      const enc = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
      r = Math.round(Math.min(1, Math.max(0, enc(r))) * 255);
      g = Math.round(Math.min(1, Math.max(0, enc(g))) * 255);
      b = Math.round(Math.min(1, Math.max(0, enc(b))) * 255);
      return { r, g, b, a };
    };
    const hslToRgb = (h, s, l, a) => {
      h = ((h % 360) + 360) % 360;
      s /= 100;
      l /= 100;
      const c = (1 - Math.abs(2 * l - 1)) * s;
      const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
      const m = l - c / 2;
      let r = 0,
        g = 0,
        b = 0;
      if (h < 60) {
        r = c;
        g = x;
      } else if (h < 120) {
        r = x;
        g = c;
      } else if (h < 180) {
        g = c;
        b = x;
      } else if (h < 240) {
        g = x;
        b = c;
      } else if (h < 300) {
        r = x;
        b = c;
      } else {
        r = c;
        b = x;
      }
      return {
        r: Math.round((r + m) * 255),
        g: Math.round((g + m) * 255),
        b: Math.round((b + m) * 255),
        a,
      };
    };
    const parse = (col) => {
      col = String(col).trim();
      // rgb / rgba
      let m = col.match(/rgba?\(([^)]+)\)/i);
      if (m) {
        const p = m[1]
          .split(/[,\s/]+/)
          .map((x) => x.trim())
          .filter(Boolean);
        // handle "r g b / a" modern syntax
        let alpha = 1;
        const slash = m[1].indexOf("/");
        let rgbPart = m[1];
        if (slash >= 0) {
          alpha = parseAlpha(m[1].slice(slash + 1));
          rgbPart = m[1].slice(0, slash);
        }
        const nums = rgbPart
          .split(/[,\s]+/)
          .map(Number)
          .filter((n) => !Number.isNaN(n));
        if (nums.length >= 3) {
          return {
            r: nums[0],
            g: nums[1],
            b: nums[2],
            a: alpha === 1 && p.length > 3 && slash < 0 ? parseAlpha(p[3]) : alpha,
          };
        }
      }
      // hex
      m = col.match(/^#([0-9a-f]{3,8})$/i);
      if (m) {
        let h = m[1];
        if (h.length === 3)
          h = h
            .split("")
            .map((x) => x + x)
            .join("");
        const n = parseInt(h, 16);
        if (h.length === 6) return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
        if (h.length === 8)
          return { r: (n >> 24) & 255, g: (n >> 16) & 255, b: (n >> 8) & 255, a: (n & 255) / 255 };
      }
      // hsl / hsla
      m = col.match(/hsla?\(([^)]+)\)/i);
      if (m) {
        let inner = m[1];
        let alpha = 1;
        if (inner.includes("/")) {
          const parts = inner.split("/");
          inner = parts[0];
          alpha = parseAlpha(parts[1]);
        }
        const nums = inner
          .split(/[\s,]+/)
          .map((x) => x.trim())
          .filter(Boolean);
        if (nums.length >= 3) {
          const h = parseFloat(nums[0]);
          const s = parseNum(nums[1], 100);
          const l = parseNum(nums[2], 100);
          const a = nums.length > 3 ? parseAlpha(nums[3]) : alpha;
          return hslToRgb(h, s, l, a);
        }
      }
      // oklch
      m = col.match(/oklch\(([^)]+)\)/i);
      if (m) {
        let inner = m[1];
        let alpha = 1;
        if (inner.includes("/")) {
          const parts = inner.split("/");
          inner = parts[0];
          alpha = parseAlpha(parts[1]);
        }
        const nums = inner.trim().split(/\s+/);
        if (nums.length >= 3) {
          const L = parseNum(nums[0], 1);
          const C = parseFloat(nums[1]);
          const H = parseFloat(nums[2]);
          const a = nums.length > 3 ? parseAlpha(nums[3]) : alpha;
          return oklchToRgb(L, C, Number.isNaN(H) ? 0 : H, a);
        }
      }
      // oklab
      m = col.match(/oklab\(([^)]+)\)/i);
      if (m) {
        let inner = m[1];
        let alpha = 1;
        if (inner.includes("/")) {
          const parts = inner.split("/");
          inner = parts[0];
          alpha = parseAlpha(parts[1]);
        }
        const nums = inner.trim().split(/\s+/);
        if (nums.length >= 3) {
          const L = parseNum(nums[0], 1);
          const aLab = parseFloat(nums[1]);
          const bLab = parseFloat(nums[2]);
          const a = nums.length > 3 ? parseAlpha(nums[3]) : alpha;
          // oklab -> linear rgb (same as oklch but a,b given)
          const l_ = L + 0.3963377774 * aLab + 0.2158037573 * bLab;
          const m_ = L - 0.1055613458 * aLab - 0.0638541728 * bLab;
          const s_ = L - 0.0894841775 * aLab - 1.291485548 * bLab;
          const l = l_ * l_ * l_;
          const mm = m_ * m_ * m_;
          const s = s_ * s_ * s_;
          let r = 4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s;
          let g = -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s;
          let b = -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s;
          const enc = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
          r = Math.round(Math.min(1, Math.max(0, enc(r))) * 255);
          g = Math.round(Math.min(1, Math.max(0, enc(g))) * 255);
          b = Math.round(Math.min(1, Math.max(0, enc(b))) * 255);
          return { r, g, b, a };
        }
      }
      return null;
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const blend = (fg, bg) => ({
      r: fg.r * fg.a + bg.r * (1 - fg.a),
      g: fg.g * fg.a + bg.g * (1 - fg.a),
      b: fg.b * fg.a + bg.b * (1 - fg.a),
      a: 1,
    });
    const bgFor = (el) => {
      let node = el;
      const stack = [];
      while (node && node.nodeType === 1) {
        const c = parse(getComputedStyle(node).backgroundColor);
        if (c && c.a > 0) stack.push(c);
        node = node.parentElement;
      }
      let out = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = stack.length - 1; i >= 0; i--) out = blend(stack[i], out);
      return out;
    };
    const ownBg = (el) => parse(getComputedStyle(el).backgroundColor);
    const leaves = Array.from(
      document.querySelectorAll(
        "main p, main span, main a, main button, main h1, main h2, main h3, main h4, main label, main li, main strong, main small, main legend, main option",
      ),
    ).filter((el) => vis(el) && !el.closest(".sr-only") && el.textContent.trim());
    const failures = [];
    let checked = 0;
    for (const el of leaves) {
      const cs = getComputedStyle(el);
      const fg = parse(cs.color);
      if (!fg) continue;
      const bg = bgFor(el);
      const fgB = blend(fg, bg);
      const L1 = lum(fgB) + 0.05;
      const L2 = lum(bg) + 0.05;
      const ratio = Math.round((Math.max(L1, L2) / Math.min(L1, L2)) * 100) / 100;
      const px = parseFloat(cs.fontSize);
      const weight = parseInt(cs.fontWeight, 10) || 400;
      const large = px >= 24 || (px >= 18.66 && weight >= 700);
      const min = typeof options.min === "number" ? options.min : large ? 3 : 4.5;
      checked += 1;
      if (ratio < min) {
        failures.push({
          text: el.textContent.trim().slice(0, 40),
          ratio,
          min,
          px,
          color: cs.color,
          ownBg: cs.backgroundColor,
          bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`,
          html: el.outerHTML.slice(0, 160),
        });
      }
    }
    return { checked, failures: failures.slice(0, 25), failureCount: failures.length };
  }, options);
}
