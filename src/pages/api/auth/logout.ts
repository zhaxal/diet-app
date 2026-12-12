import type { NextApiRequest, NextApiResponse } from "next";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "@/lib/auth";
import { forwardAuthCookies } from "@/lib/get-user";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const { method } = req;

  switch (method) {
    case "POST": {
      try {
        const { headers: authHeaders } = await auth.api.signOut({
          headers: fromNodeHeaders(req.headers),
          returnHeaders: true,
        });
        forwardAuthCookies(authHeaders, res);
      } catch {
        // Logout succeeds idempotently even without an active session
      }
      res.status(200).json({ ok: true });
      return;
    }

    default:
      res.setHeader("Allow", ["POST"]);
      res.status(405).end(`Method ${method} Not Allowed`);
  }
}
