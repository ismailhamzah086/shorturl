import { getStore } from "@netlify/blobs";

export default async (req) => {
  const url = new URL(req.url);
  let slug = url.searchParams.get("slug");
  if (!slug) {
    const last = url.pathname.split("/").filter(Boolean).pop() || "";
    try { slug = decodeURIComponent(last); } catch { slug = last; }
  }

  const images = getStore({ name: "images", consistency: "strong" });
  const result = slug ? await images.getWithMetadata(slug, { type: "arrayBuffer" }) : null;
  if (!result) return new Response("Gambar tidak ditemukan", { status: 404 });

  return new Response(result.data, {
    status: 200,
    headers: {
      "Content-Type": result.metadata?.contentType || "image/jpeg",
      "Cache-Control": "public, max-age=31536000",
    },
  });
};
