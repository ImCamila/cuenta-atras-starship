// Cloudflare Worker: proxy HLS para el directo (equivale a /api/hls de server.js).
// Solo deja pasar hosts de video de X/Periscope y solo responde a tu página.
const ALLOWED_ORIGINS = ["https://imcamila.github.io", "http://localhost:8787"]; // tu web de GitHub Pages
const OK_HOST = /(^|\.)(pscp\.tv|periscope\.tv|twimg\.com)$/;

export default {
  async fetch(req) {
    const origin = req.headers.get("Origin") || "";
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": allowed ? origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "*",
      "Vary": "Origin",
      "Cache-Control": "no-store",
    };
    const out = (body, status, type) => new Response(body, { status, headers: { ...cors, "Content-Type": type || "text/plain" } });

    if (req.method === "OPTIONS") return out(null, 204);
    if (origin && !allowed) return out("origin", 403);

    const self = new URL(req.url), me = self.origin + self.pathname;
    let t;
    try { t = new URL(self.searchParams.get("u")); } catch { return out("bad", 400); }
    if (t.protocol !== "https:" || !OK_HOST.test(t.hostname)) return out("host", 403);
    for (const [k, v] of self.searchParams) if (k !== "u") t.searchParams.set(k, v); // parámetros que agrega hls.js
    t.searchParams.delete("_HLS_skip");                                              // lista completa, no delta

    const via = (x) => me + "?u=" + encodeURIComponent(new URL(x, t).href);
    try {
      const r = await fetch(t.href, { signal: AbortSignal.timeout(20000) });
      const ct = r.headers.get("content-type") || "";
      if (/mpegurl/i.test(ct) || /\.m3u8$/i.test(t.pathname)) {
        const txt = (await r.text()).split("\n").map((l) => {
          const s = l.trim(); if (!s) return l;
          return s[0] === "#" ? l.replace(/URI="([^"]+)"/g, (_, x) => `URI="${via(x)}"`) : via(s);
        }).join("\n");
        return out(txt, r.status, "application/vnd.apple.mpegurl");
      }
      return new Response(r.body, { status: r.status, headers: { ...cors, "Content-Type": ct || "application/octet-stream" } });
    } catch (e) { return out("upstream " + e.message, 502); }
  },
};
