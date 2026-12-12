import type { NextApiRequest, NextApiResponse } from "next";
import { getAuthUser } from "@/lib/get-user";

interface OFFProduct {
  product_name?: string;
  brands?: string;
  nutriments?: Record<string, number | string | undefined>;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    res.status(405).end(`Method ${req.method} Not Allowed`);
    return;
  }

  const user = await getAuthUser(req);
  if (!user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 200) : "";
  if (!q) {
    res.status(200).json({ results: [] });
    return;
  }

  const url =
    "https://world.openfoodfacts.org/cgi/search.pl?" +
    new URLSearchParams({
      search_terms: q,
      search_simple: "1",
      action: "process",
      json: "1",
      page_size: "20",
      fields: "product_name,brands,nutriments",
    }).toString();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const offRes = await fetch(url, {
      headers: { "User-Agent": "DietTracker/1.0 (self-hosted personal app)" },
      signal: controller.signal,
    });

    if (!offRes.ok) {
      res.status(200).json({ results: [], unavailable: true });
      return;
    }

    const data = (await offRes.json()) as { products?: OFFProduct[] };
    const num = (v: unknown) => {
      const n = typeof v === "string" ? parseFloat(v) : (v as number);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };

    const results = (data.products ?? [])
      .flatMap((p) => {
        const n = p.nutriments ?? {};
        const name = [p.product_name, p.brands ? `(${p.brands})` : ""].filter(Boolean).join(" ").trim();
        const hasNutrition =
          n["energy-kcal_100g"] != null ||
          n["energy-kj_100g"] != null ||
          num(n["proteins_100g"]) > 0 ||
          num(n["carbohydrates_100g"]) > 0 ||
          num(n["fat_100g"]) > 0;
        const kcalRaw =
          n["energy-kcal_100g"] != null
            ? num(n["energy-kcal_100g"])
            : n["energy-kj_100g"] != null
              ? num(n["energy-kj_100g"]) / 4.184
              : 0;
        if (!name || (!hasNutrition && kcalRaw <= 0)) return [];
        return [
          {
            name,
            calories: Math.round(kcalRaw),
            protein: Math.round(num(n["proteins_100g"]) * 10) / 10,
            carbs: Math.round(num(n["carbohydrates_100g"]) * 10) / 10,
            fat: Math.round(num(n["fat_100g"]) * 10) / 10,
            fiber: Math.round(num(n["fiber_100g"]) * 10) / 10,
            sugar: Math.round(num(n["sugars_100g"]) * 10) / 10,
            sodium: Math.round(num(n["sodium_100g"]) * 1000),
          },
        ];
      })
      .slice(0, 15);

    res.status(200).json({ results });
  } catch {
    res.status(200).json({ results: [], unavailable: true });
  } finally {
    clearTimeout(timeout);
  }
}
