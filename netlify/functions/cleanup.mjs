import { getStore } from "@netlify/blobs";

// Berjalan otomatis tiap hari: hapus catatan klik yang lebih tua dari 30 hari
export default async () => {
  const store = getStore({ name: "clicks", consistency: "strong" });
  const cutoff = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const { blobs } = await store.list();
  const old = blobs.filter((b) => b.key.slice(0, 10) < cutoff);
  await Promise.all(old.map((b) => store.delete(b.key)));
  console.log("cleanup: dihapus", old.length);
};

export const config = { schedule: "@daily" };
