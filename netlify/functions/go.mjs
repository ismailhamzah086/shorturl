import { getStore } from "@netlify/blobs";

// Robot pembuat preview di media sosial & aplikasi chat
const BOT_PATTERN =
  /bot|crawl|spider|preview|facebookexternalhit|facebot|whatsapp|telegram|twitter|slack|discord|linkedin|skype|embedly|pinterest|vkshare|iframely|mastodon|bluesky/i;

function parseUA(ua) {
  const device = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? "Tablet"
    : /Mobi|iPhone|Android/i.test(ua) ? "HP" : "Komputer";
  const browser = /Edg\//i.test(ua) ? "Edge"
    : /OPR\/|Opera/i.test(ua) ? "Opera"
    : /SamsungBrowser/i.test(ua) ? "Samsung Browser"
    : /Firefox|FxiOS/i.test(ua) ? "Firefox"
    : /Chrome|CriOS/i.test(ua) ? "Chrome"
    : /Safari/i.test(ua) ? "Safari" : "Lainnya";
  const os = /Windows/i.test(ua) ? "Windows"
    : /Android/i.test(ua) ? "Android"
    : /iPhone|iPad|iPod/i.test(ua) ? "iOS"
    : /Mac OS X|Macintosh/i.test(ua) ? "macOS"
    : /Linux/i.test(ua) ? "Linux" : "";
  return { device, browser, os };
}

function referrerHost(req) {
  try { return new URL(req.headers.get("referer") || "").hostname; } catch { return ""; }
}

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export default async (req, context) => {
  const url = new URL(req.url);

  let slug = url.searchParams.get("slug");
  if (!slug) {
    const last = url.pathname.split("/").filter(Boolean).pop() || "";
    try { slug = decodeURIComponent(last); } catch { slug = last; }
  }

  const store = getStore({ name: "links", consistency: "strong" });
  const entry = slug ? await store.get(slug, { type: "json" }) : null;
  console.log("redirect lookup:", JSON.stringify({ slug, found: !!entry }));

  if (!entry) {
    return new Response("<h1>404</h1><p>Tautan tidak ditemukan.</p>", {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  const userAgent = req.headers.get("user-agent") || "";
  const isBot = BOT_PATTERN.test(userAgent);

  // Robot: tampilkan halaman dengan preview buatan kita (kalau tautan punya judul)
  if (isBot && entry.title) {
    const version = entry.imageVersion || Date.parse(entry.createdAt) || 0;
    const image = `${url.origin}/img/${encodeURIComponent(slug)}?v=${version}`;
    const page = `${url.origin}/${encodeURIComponent(slug)}`;
    const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<title>${esc(entry.title)}</title>
<meta name="description" content="${esc(entry.description || "")}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(page)}">
<meta property="og:title" content="${esc(entry.title)}">
<meta property="og:description" content="${esc(entry.description || "")}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(entry.title)}">
<meta name="twitter:description" content="${esc(entry.description || "")}">
<meta name="twitter:image" content="${esc(image)}">
</head>
<body>
<p><a href="${esc(entry.url)}">${esc(entry.title)}</a></p>
</body>
</html>`;
    return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }

  // Manusia: hitung klik lalu arahkan ke tujuan
  if (!isBot) {
    entry.clicks = (entry.clicks || 0) + 1;
    const writes = [store.setJSON(slug, entry)];

    // Catat klik untuk daftar "lalu lintas langsung" (kunci: tanggal/waktu-acak)
    try {
      const now = Date.now();
      const key = `${new Date(now).toISOString().slice(0, 10)}/${String(now).padStart(13, "0")}-${crypto.randomUUID().slice(0, 8)}`;
      const geo = context?.geo || {};
      const record = {
        slug,
        t: new Date(now).toISOString(),
        ...parseUA(userAgent),
        country: geo.country?.name || geo.country?.code || "",
        city: geo.city || "",
        referrer: referrerHost(req),
      };
      writes.push(getStore({ name: "clicks", consistency: "strong" }).setJSON(key, record));
    } catch (err) {
      console.log("gagal mencatat klik:", String(err));
    }

    await Promise.all(writes);
  }
  return new Response(null, { status: 302, headers: { Location: entry.url } });
};
