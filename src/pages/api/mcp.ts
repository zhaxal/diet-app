import type { NextApiRequest, NextApiResponse } from "next";
import { handleMcpRequest } from "@/lib/mcp";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  await handleMcpRequest(req, res);
}
