import { getStore } from "@netlify/blobs";

const ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RESERVED = ["api", "img", "index.html", "favicon.ico"];
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const isValidUrl = (str) => {
  try {
    return ["http:", "https:"].includes(new URL(str).protocol);
  } catch {
    return false;
  }
};

const randomSlug = (len = 6) =>
  Array.from(crypto.getRandomValues(new Uint8Array(len)), (b) => ALPHABET[b % ALPHABET.length]).join("");

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Gunakan metode POST" }, 405);

  const adminPassword = Netlify.env.get("ADMIN_PASSWORD");
  if (!adminPassword) return json({ error: "ADMIN_PASSWORD belum diatur di Netlify" }, 500);
  if (req.headers.get("x-password") !== adminPassword) return json({ error: "Kata sandi salah" }, 401);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Permintaan tidak valid" }, 400);
  }

  const { url, alias, image } = body;
  const title = (body.title || "").trim();
  const description = (body.description || "").trim();

  if (!isValidUrl(url)) return json({ error: "URL tidak valid (harus diawali http:// atau https://)" }, 400);
  if (!title || title.length > 100) return json({ error: "Judul preview wajib diisi (maksimal 100 karakter)" }, 400);
  if (!description || description.length > 200) return json({ error: "Deskripsi preview wajib diisi (maksimal 200 karakter)" }, 400);

  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image || "");
  if (!match) return json({ error: "Gambar preview wajib diunggah (JPG, PNG, atau WebP)" }, 400);
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > MAX_IMAGE_BYTES) return json({ error: "Gambar terlalu besar (maksimal 1,5 MB)" }, 400);

  const links = getStore({ name: "links", consistency: "strong" });
  const images = getStore({ name: "images", consistency: "strong" });

  let slug = (alias || "").trim();
  if (slug) {
    if (!/^[a-zA-Z0-9_-]{3,30}$/.test(slug)) {
      return json({ error: "Alias hanya boleh huruf, angka, - dan _ (3-30 karakter)" }, 400);
    }
    if (RESERVED.includes(slug) || (await links.get(slug))) {
      return json({ error: "Alias sudah dipakai" }, 409);
    }
  } else {
    do {
      slug = randomSlug();
    } while (await links.get(slug));
  }

  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  await images.set(slug, arrayBuffer, { metadata: { contentType: match[1] } });
  await links.setJSON(slug, { url, title, description, clicks: 0, createdAt: new Date().toISOString(), imageVersion: Date.now() });

  const origin = new URL(req.url).origin;
  return json({ slug, shortUrl: `${origin}/${slug}`, url }, 201);
};
