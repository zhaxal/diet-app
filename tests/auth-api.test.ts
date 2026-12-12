import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { db } from "../src/database";
import apikeyHandler from "../src/pages/api/auth/apikey";
import loginHandler from "../src/pages/api/auth/login";
import logoutHandler from "../src/pages/api/auth/logout";
import meHandler from "../src/pages/api/auth/me";
import passwordHandler from "../src/pages/api/auth/password";
import registerHandler from "../src/pages/api/auth/register";
import { invokeHandler } from "./helpers";

describe("auth API", () => {
  beforeEach(async () => {
    await db.deleteFrom("user").execute();
    delete process.env.INVITE_CODE;
  });

  it("allows first account open signup, then enforces INVITE_CODE", async () => {
    const st1 = await invokeHandler(registerHandler, { method: "GET" });
    assert.deepEqual(st1.json(), { open: true, inviteRequired: false });

    const r1 = await invokeHandler(registerHandler, {
      method: "POST",
      body: { email: "First@Example.com", password: "password123" },
    });
    assert.equal(r1.statusCode, 201);
    const cookie1 = r1.cookieHeader();
    assert.ok(cookie1.includes("better-auth"));

    // Closed with no INVITE_CODE
    const st2 = await invokeHandler(registerHandler, { method: "GET" });
    assert.deepEqual(st2.json(), { open: false, inviteRequired: false });

    const r2Closed = await invokeHandler(registerHandler, {
      method: "POST",
      body: { email: "second@example.com", password: "password123" },
    });
    assert.equal(r2Closed.statusCode, 403);

    // Open with INVITE_CODE
    process.env.INVITE_CODE = "secret-invite";
    const r2Bad = await invokeHandler(registerHandler, {
      method: "POST",
      body: { email: "second@example.com", password: "password123", inviteCode: "wrong" },
    });
    assert.equal(r2Bad.statusCode, 403);

    const r2Ok = await invokeHandler(registerHandler, {
      method: "POST",
      body: { email: "second@example.com", password: "password123", inviteCode: "secret-invite" },
    });
    assert.equal(r2Ok.statusCode, 201);
  });

  it("supports login, me, password change revoking other sessions, API key rotation, and logout", async () => {
    await invokeHandler(registerHandler, {
      method: "POST",
      body: { email: "user@example.com", password: "password123" },
    });

    const loginA = await invokeHandler(loginHandler, {
      method: "POST",
      body: { email: "user@example.com", password: "password123" },
    });
    assert.equal(loginA.statusCode, 200);
    const cookieA = loginA.cookieHeader();

    const loginB = await invokeHandler(loginHandler, {
      method: "POST",
      body: { email: "user@example.com", password: "password123" },
    });
    const cookieB = loginB.cookieHeader();

    const me = await invokeHandler(meHandler, {
      method: "GET",
      headers: { cookie: cookieA },
    });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json<{ user: { email: string } }>().user.email, "user@example.com");

    const key1 = await invokeHandler(apikeyHandler, {
      method: "GET",
      headers: { cookie: cookieA },
    });
    const oldKey = key1.json<{ apiKey: string }>().apiKey;
    assert.equal(oldKey.length, 32);

    // Change password from session A
    const pwRes = await invokeHandler(passwordHandler, {
      method: "POST",
      headers: { cookie: cookieA },
      body: { currentPassword: "password123", newPassword: "newpassword456" },
    });
    assert.equal(pwRes.statusCode, 200);

    // Session B is revoked
    const meB = await invokeHandler(meHandler, {
      method: "GET",
      headers: { cookie: cookieB },
    });
    assert.equal(meB.statusCode, 401);

    // API key survives password change and can be rotated independently
    const keyAfter = await invokeHandler(apikeyHandler, {
      method: "POST",
      headers: { cookie: pwRes.cookieHeader() || cookieA },
    });
    assert.equal(keyAfter.statusCode, 200);
    assert.notEqual(keyAfter.json<{ apiKey: string }>().apiKey, oldKey);

    const out = await invokeHandler(logoutHandler, {
      method: "POST",
      headers: { cookie: cookieA },
    });
    assert.equal(out.statusCode, 200);
  });
});
