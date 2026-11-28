import { getStore } from "@netlify/blobs";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const tsOf = (key) => parseInt(key.split("/")[1].slice(0, 13), 10);

export default async (req) => {
  const adminPassword = Netlify.env.get("ADMIN_PASSWORD");
  if (!adminPassword) return json({ error: "ADMIN_PASSWORD belum diatur di Netlify" }, 500);
  if (req.headers.get("x-password") !== adminPassword) return json({ error: "Kata sandi salah" }, 401);

  const store = getStore({ name: "clicks", consistency: "strong" });
  const now = Date.now();
  const days = [new Date(now), new Date(now - 86400000)].map((d) => d.toISOString().slice(0, 10));

  const keys = [];
  for (const day of days) {
    const { blobs } = await store.list({ prefix: `${day}/` });
    keys.push(...blobs.map((b) => b.key));
  }

  const recent = keys.filter((k) => now - tsOf(k) <= 86400000).sort((a, b) => tsOf(b) - tsOf(a));
  const lastHour = recent.filter((k) => now - tsOf(k) <= 3600000).length;

  const items = await Promise.all(
    recent.slice(0, 20).map(async (key) => {
      const value = await store.get(key, { type: "json" });
      return value ? { id: key, ...value } : null;
    })
  );

  return json({ clicks: items.filter(Boolean), last24h: recent.length, lastHour });
};
