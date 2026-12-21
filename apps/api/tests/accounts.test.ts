import { randomUUID } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { expect, test, vi } from "vitest";
import { session } from "@tripsee/shared";
import { startFixture } from "./fixture.js";

test("email signup validates private fields and Google sign-in verifies identity without merging emails", async () => {
  const { app, close, requestCode } = await startFixture();
  const post = (method: string, payload: object) => app.inject({ method: "POST", url: "/v1/auth/" + method, payload });
  const credentials = { email: "taylor@example.test", password: randomUUID() };
  const signup = { ...credentials, code: await requestCode(credentials.email), fullName: "Taylor", gender: "Non-binary", phone: "+1 (202) 555-0123" };
  try {
    for (const change of [{ phone: "abc" }, { gender: "unknown" }, { phone: undefined }, { gender: undefined }]) {
      expect((await post("register", { ...signup, ...change })).statusCode).toBe(400);
    }
    expect((await post("register", signup)).statusCode).toBe(201);
    const emailUser = session.parse((await post("login", credentials)).json());
    expect(emailUser.user).toMatchObject({ gender: signup.gender, phone: "+12025550123", fullName: "Taylor" });
    const google = () => post("google", { idToken: "test-token" });
    vi.stubEnv("GOOGLE_WEB_CLIENT_ID", "");
    expect((await google()).statusCode).toBe(503);
    vi.stubEnv("GOOGLE_WEB_CLIENT_ID", "test-audience");
    const verify = vi.fn();
    vi.spyOn(OAuth2Client.prototype, "verifyIdToken").mockImplementation(verify);
    verify.mockRejectedValueOnce(new Error("invalid token"));
    expect((await google()).statusCode).toBe(401);
    expect(verify).toHaveBeenCalledWith({ idToken: "test-token", audience: "test-audience" });
    const claims = { sub: "subject", email: "test@gmail.com", name: "Taylor", email_verified: false, hd: undefined as string | undefined };
    verify.mockResolvedValue({ getPayload: () => claims });
    expect((await google()).statusCode).toBe(401);
    claims.email_verified = true;
    const first = session.parse((await google()).json());
    const returning = session.parse((await google()).json());
    expect(returning.userId).toBe(first.userId);
    expect(first.user.authMode).toBe("google");
    expect((await post("login", { ...credentials, email: claims.email })).statusCode).toBe(401);
    claims.sub = "another-subject";
    expect((await google()).statusCode).toBe(409);
    claims.email = credentials.email;
    expect((await google()).statusCode).toBe(401);
    claims.hd = "example.test";
    expect((await google()).statusCode).toBe(409);
    expect((await app.inject({ url: "/v1/me", headers: { authorization: "Bearer " + returning.token } })).statusCode).toBe(200);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await close();
  }
}, 30000);
