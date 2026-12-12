import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { sqlite } from "@/database";

function resolveAuthSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET || process.env.JWT_SECRET;
  if (secret && secret.trim().length > 0) {
    return secret;
  }
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
    throw new Error("BETTER_AUTH_SECRET or JWT_SECRET environment variable must be set in production");
  }
  return "rationd-dev-secret-only-not-for-production-use";
}

function inviteMatches(candidate: unknown, expected: string): boolean {
  if (typeof candidate !== "string") return false;
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export const auth = betterAuth({
  database: sqlite,
  secret: resolveAuthSecret(),
  trustedOrigins: process.env.PUBLIC_ORIGIN ? [process.env.PUBLIC_ORIGIN] : undefined,
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    minPasswordLength: 8,
    maxPasswordLength: 200,
    password: {
      hash: async (password) => bcrypt.hash(password, 10),
      verify: async ({ hash, password }) => bcrypt.compare(password, hash),
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24,
  },
  user: {
    additionalFields: {
      api_key: { type: "string", required: false, input: false },
      daily_calories: { type: "number", required: false, input: false },
      daily_protein: { type: "number", required: false, input: false },
      daily_carbs: { type: "number", required: false, input: false },
      daily_fat: { type: "number", required: false, input: false },
      daily_fiber: { type: "number", required: false, input: false },
      daily_sugar: { type: "number", required: false, input: false },
      daily_sodium: { type: "number", required: false, input: false },
      weight_unit: { type: "string", required: false, defaultValue: "kg", input: false },
      timezone: { type: "string", required: false, defaultValue: "UTC", input: false },
      sex: { type: "string", required: false, input: false },
      birth_year: { type: "number", required: false, input: false },
      height_cm: { type: "number", required: false, input: false },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const email = user.email.trim().toLowerCase();
          const name = user.name?.trim() || email.split("@")[0] || "user";
          return {
            data: {
              ...user,
              email,
              name,
              api_key: crypto.randomBytes(16).toString("hex"),
              weight_unit: "kg",
              timezone: "UTC",
            },
          };
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-up/email") {
        if (ctx.body && typeof ctx.body.email === "string") {
          ctx.body.email = ctx.body.email.trim().toLowerCase();
        }
        const row = sqlite.prepare("SELECT COUNT(*) as c FROM user").get() as { c: number } | undefined;
        const count = row?.c ?? 0;
        if (count > 0) {
          const invite = process.env.INVITE_CODE?.trim() || "";
          if (!invite) {
            throw new APIError("FORBIDDEN", {
              message: "Registration is closed",
            });
          }
          const supplied =
            ctx.headers?.get("x-invite-code") ??
            (ctx.body && typeof ctx.body.inviteCode === "string" ? ctx.body.inviteCode : "");
          if (!inviteMatches(supplied, invite)) {
            throw new APIError("FORBIDDEN", {
              message: "Invalid invite code",
            });
          }
        }
      }
      if (ctx.path === "/sign-in/email" && ctx.body && typeof ctx.body.email === "string") {
        ctx.body.email = ctx.body.email.trim().toLowerCase();
      }
    }),
  },
});
