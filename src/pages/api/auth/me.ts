import type { NextApiRequest, NextApiResponse } from "next";
import { getAuthUser } from "@/lib/get-user";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const { method } = req;

  switch (method) {
    case "GET": {
      const user = await getAuthUser(req);
      if (!user) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      res.status(200).json({
        user: {
          id: user.id,
          email: user.email,
          timezone: user.timezone,
          weightUnit: user.weight_unit,
        },
      });
      return;
    }

    default:
      res.setHeader("Allow", ["GET"]);
      res.status(405).end(`Method ${method} Not Allowed`);
  }
}
