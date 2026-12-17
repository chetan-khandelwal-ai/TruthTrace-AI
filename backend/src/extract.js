// URL fetch with SSRF guard, and image validation.
export class ApiError extends Error {
  constructor(code, status, message, extra = {}) {
    super(message || code);
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

const MAX_PAGE_BYTES = 1_000_000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 5000;

function ipv4Blocked(h) {
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([m[1], m[2], m[3], m[4]].some((x) => Number(x) > 255)) return true;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && m[3] === "0") || (b === 0 && m[3] === "2"))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && m[3] === "100"))) ||
    (a === 203 && b === 0 && m[3] === "113")
  );
}

// ponytail: no DNS resolution is available in Workers, so hostnames are checked by name and literal IPs by range.
// Ceiling: a public name that resolves to a private IP is not caught here; Workers cannot reach private networks anyway.
export function isBlockedHost(hostname) {
  let h = String(hostname).toLowerCase().replace(/\.$/, "");
  if (!h) return true;
  if (h.startsWith("[") && h.endsWith("]")) {
    h = h.slice(1, -1);
    if (h === "::" || h === "::1") return true;
    const mapped = h.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/) || h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) {
      if (mapped[2] === undefined) return ipv4Blocked(mapped[1]) !== false;
      const hi = parseInt(mapped[1], 16), lo = parseInt(mapped[2], 16);
      return ipv4Blocked(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`) !== false;
    }
    // fc00::/7 unique local, fe80::/10 link-local, ff00::/8 multicast, 64:ff9b::/96 NAT64, 2001:db8::/32 docs
    return /^(f[cd]|fe[89ab]|ff)/.test(h) || h.startsWith("64:ff9b:") || h.startsWith("2001:db8:") || h.includes(":") && !/^[0-9a-f:]+$/.test(h);
  }
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") ||
      h.endsWith(".lan") || h.endsWith(".home.arpa") || h === "metadata.google.internal" || h === "instance-data") return true;
  const v4 = ipv4Blocked(h);
  if (v4 !== null) return v4;
  if (/^[0-9a-fx.]+$/.test(h)) return true; // odd numeric forms the URL parser did not normalise
  return !h.includes("."); // single-label names are internal
}

// Returns a URL object or throws URL_BLOCKED. https only, no credentials.
export function assertSafeUrl(input) {
  let u;
  try {
    u = new URL(String(input));
  } catch {
    throw new ApiError("URL_BLOCKED", 422, "invalid url");
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443") || isBlockedHost(u.hostname)) {
    throw new ApiError("URL_BLOCKED", 422, "url not allowed");
  }
  return u;
}

async function readCapped(res, cap) {
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) {
      await reader.cancel();
      throw new ApiError("URL_BLOCKED", 422, "page too large");
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  return new TextDecoder("utf-8", { fatal: false }).decode(buf);
}

const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
export function htmlToText(html) {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  const body = html
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENT[m])
    .replace(/\s+/g, " ")
    .trim();
  const clean = (t) => (t || "").replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENT[m]).replace(/\s+/g, " ").trim();
  return { text: body.slice(0, 8000), title: clean(title).slice(0, 200) || undefined };
}

// Fetches a page with hop-by-hop SSRF checks, time and size limits. html only.
export async function fetchPage(url, fetchFn = fetch) {
  let u = assertSafeUrl(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res;
    try {
      res = await fetchFn(u.href, {
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { Accept: "text/html", "User-Agent": "TruthTraceBot/1.0" },
      });
    } catch {
      throw new ApiError("URL_BLOCKED", 422, "fetch failed");
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new ApiError("URL_BLOCKED", 422, "bad redirect");
      u = assertSafeUrl(new URL(loc, u).href);
      continue;
    }
    if (!res.ok) throw new ApiError("URL_BLOCKED", 422, "page unreadable");
    if (!/^text\/html\b/i.test(res.headers.get("content-type") || "")) throw new ApiError("URL_BLOCKED", 422, "not html");
    const declared = Number(res.headers.get("content-length"));
    if (declared > MAX_PAGE_BYTES) throw new ApiError("URL_BLOCKED", 422, "page too large");
    const { text, title } = htmlToText(await readCapped(res, MAX_PAGE_BYTES));
    if (!text) throw new ApiError("URL_BLOCKED", 422, "empty page");
    return { text, title, sourceUrl: u.href };
  }
  throw new ApiError("URL_BLOCKED", 422, "too many redirects");
}

// Validates a data URL image by magic bytes and size. Returns { mime, base64 }.
export function checkImage(dataUrl) {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl || ""));
  if (!m) throw new ApiError("IMAGE_UNREADABLE", 422, "bad image data url");
  const base64 = m[2];
  if (base64.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 4) throw new ApiError("IMAGE_UNREADABLE", 422, "image too large");
  let bytes;
  try {
    bytes = Uint8Array.from(atob(base64.slice(0, 16)), (c) => c.charCodeAt(0));
  } catch {
    throw new ApiError("IMAGE_UNREADABLE", 422, "bad base64");
  }
  const size = Math.floor((base64.length * 3) / 4) - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
  if (size > MAX_IMAGE_BYTES) throw new ApiError("IMAGE_UNREADABLE", 422, "image too large");
  const at = (i, s) => [...s].every((ch, k) => bytes[i + k] === ch.charCodeAt(0));
  let mime = null;
  if (bytes[0] === 0x89 && at(1, "PNG")) mime = "image/png";
  else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mime = "image/jpeg";
  else if (at(0, "RIFF") && at(8, "WEBP")) mime = "image/webp";
  if (!mime) throw new ApiError("IMAGE_UNREADABLE", 422, "not an image");
  return { mime, base64 };
}
