import type { NextApiRequest, NextApiResponse } from "next";
import { db } from "@/database";
import { getAuthUser } from "@/lib/get-user";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "DELETE") {
    res.setHeader("Allow", ["DELETE"]);
    res.status(405).end(`Method ${req.method} Not Allowed`);
    return;
  }

  const user = await getAuthUser(req);
  if (!user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const id = typeof req.query.id === "string" ? req.query.id : "";
  if (!id) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const deleted = await db
    .deleteFrom("meal_template")
    .where("id", "=", id)
    .where("user_id", "=", user.id)
    .returning("id")
    .executeTakeFirst();

  if (!deleted) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  res.status(200).json({ ok: true });
}
