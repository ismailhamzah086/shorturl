import { getStore } from "@netlify/blobs";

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

  const { action, slug } = body;
  const links = getStore({ name: "links", consistency: "strong" });
  const images = getStore({ name: "images", consistency: "strong" });

  const entry = slug ? await links.get(slug, { type: "json" }) : null;
  if (!entry) return json({ error: "Tautan tidak ditemukan" }, 404);

  // ---- Hapus ----
  if (action === "delete") {
    await links.delete(slug);
    await images.delete(slug);
    return json({ ok: true });
  }

  // ---- Ubah ----
  if (action === "update") {
    const url = body.url;
    const title = (body.title || "").trim();
    const description = (body.description || "").trim();

    if (!isValidUrl(url)) return json({ error: "URL tidak valid (harus diawali http:// atau https://)" }, 400);
    if (!title || title.length > 100) return json({ error: "Judul preview wajib diisi (maksimal 100 karakter)" }, 400);
    if (!description || description.length > 200) return json({ error: "Deskripsi preview wajib diisi (maksimal 200 karakter)" }, 400);

    const updated = { ...entry, url, title, description, updatedAt: new Date().toISOString() };

    if (body.image) {
      const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(body.image);
      if (!match) return json({ error: "Gambar harus berformat JPG, PNG, atau WebP" }, 400);
      const bytes = Buffer.from(match[2], "base64");
      if (bytes.length > MAX_IMAGE_BYTES) return json({ error: "Gambar terlalu besar (maksimal 1,5 MB)" }, 400);
      const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      await images.set(slug, arrayBuffer, { metadata: { contentType: match[1] } });
      updated.imageVersion = Date.now(); // alamat gambar baru agar tidak memakai cache lama
    } else if (!entry.title) {
      return json({ error: "Tautan lama ini belum punya gambar. Unggah gambar preview." }, 400);
    }

    await links.setJSON(slug, updated);
    return json({ ok: true, slug });
  }

  return json({ error: "Aksi tidak dikenal" }, 400);
};
