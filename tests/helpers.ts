import { EventEmitter } from "node:events";
import type { NextApiRequest, NextApiResponse } from "next";
import bcrypt from "bcryptjs";
import { db } from "../src/database";
import { generateApiKey, generateId } from "../src/lib/get-user";
import loginHandler from "../src/pages/api/auth/login";

export interface MockResponse {
  statusCode: number;
  headers: Record<string, string | string[]>;
  body: string;
  json: <T = unknown>() => T;
  cookieHeader: () => string;
}

export async function invokeHandler(
  handler: (req: NextApiRequest, res: NextApiResponse) => unknown | Promise<unknown>,
  opts: {
    method?: string;
    query?: Record<string, string | string[]>;
    headers?: Record<string, string>;
    body?: unknown;
    url?: string;
  } = {},
): Promise<MockResponse> {
  const method = (opts.method || "GET").toUpperCase();
  const normHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(opts.headers || {})) {
    normHeaders[k.toLowerCase()] = v;
  }

  const req = new EventEmitter() as unknown as NextApiRequest;
  Object.assign(req, {
    method,
    url: opts.url || "/api/test",
    query: opts.query || {},
    headers: { host: "localhost:3000", ...normHeaders },
    body: opts.body,
    cookies: {},
    socket: { remoteAddress: "127.0.0.1" },
  });

  const headers: Record<string, string | string[]> = {};
  const chunks: Buffer[] = [];
  let statusCode = 200;
  let resolved = false;

  return new Promise<MockResponse>((resolve, reject) => {
    const finish = () => {
      if (resolved) return;
      resolved = true;
      const text = Buffer.concat(chunks).toString("utf8");
      resolve({
        statusCode,
        headers,
        body: text,
        json: <T = unknown>() => JSON.parse(text) as T,
        cookieHeader: () => {
          const sc = headers["set-cookie"];
          const arr = Array.isArray(sc) ? sc : sc ? [sc] : [];
          return arr.map((c) => c.split(";")[0]).join("; ");
        },
      });
    };

    const res = new EventEmitter() as unknown as NextApiResponse;
    Object.assign(res, {
      statusCode: 200,
      status(code: number) {
        statusCode = code;
        res.statusCode = code;
        return res;
      },
      setHeader(name: string, val: string | number | readonly string[]) {
        const key = name.toLowerCase();
        headers[key] = Array.isArray(val) ? val.map(String) : String(val);
        return res;
      },
      getHeader(name: string) {
        return headers[name.toLowerCase()];
      },
      getHeaders() {
        return headers;
      },
      hasHeader(name: string) {
        return name.toLowerCase() in headers;
      },
      removeHeader(name: string) {
        delete headers[name.toLowerCase()];
      },
      json(data: unknown) {
        if (!headers["content-type"]) headers["content-type"] = "application/json";
        chunks.push(Buffer.from(JSON.stringify(data), "utf8"));
        finish();
        return res;
      },
      send(data: unknown) {
        if (Buffer.isBuffer(data)) chunks.push(data);
        else if (typeof data === "string") chunks.push(Buffer.from(data, "utf8"));
        else if (data !== undefined) chunks.push(Buffer.from(JSON.stringify(data), "utf8"));
        finish();
        return res;
      },
      end(data?: unknown) {
        if (data !== undefined && data !== null) {
          chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data), "utf8"));
        }
        finish();
        return res;
      },
    });

    Promise.resolve(handler(req, res))
      .then(() => finish())
      .catch(reject);
  });
}

export async function createTestUser(
  email = `u-${generateId().slice(0, 8)}@example.com`,
  password = "password123",
) {
  const normEmail = email.toLowerCase();
  const now = new Date().toISOString();
  const id = generateId();
  const apiKey = generateApiKey();
  const hash = await bcrypt.hash(password, 10);

  await db
    .insertInto("user")
    .values({
      id,
      name: normEmail.split("@")[0] || "user",
      email: normEmail,
      emailVerified: 0,
      createdAt: now,
      updatedAt: now,
      api_key: apiKey,
      weight_unit: "kg",
      timezone: "UTC",
    })
    .execute();

  await db
    .insertInto("account")
    .values({
      id: generateId(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: hash,
      createdAt: now,
      updatedAt: now,
    })
    .execute();

  const loginRes = await invokeHandler(loginHandler, {
    method: "POST",
    body: { email: normEmail, password },
  });

  if (loginRes.statusCode !== 200) {
    throw new Error(`Failed to login test user: ${loginRes.statusCode} ${loginRes.body}`);
  }

  return {
    id,
    email: normEmail,
    apiKey,
    cookie: loginRes.cookieHeader(),
  };
}
