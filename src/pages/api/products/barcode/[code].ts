import type { NextApiRequest, NextApiResponse } from "next";
import { getAuthUser } from "@/lib/get-user";
import { lookupOrFetchBarcode } from "@/lib/products";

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

  const code = typeof req.query.code === "string" ? req.query.code.trim() : "";
  if (!/^\d{6,14}$/.test(code)) {
    res.status(400).json({ error: "Invalid barcode" });
    return;
  }

  const result = await lookupOrFetchBarcode(user.id, code);
  res.status(200).json(result);
}
