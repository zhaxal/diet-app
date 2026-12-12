import type { NextApiRequest, NextApiResponse } from "next";
import { buildOpenApiDocument, resolvePublicOrigin } from "@/lib/openapi";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    res.status(405).end(`Method ${req.method} Not Allowed`);
    return;
  }

  res.status(200).json(buildOpenApiDocument(resolvePublicOrigin(req)));
}
