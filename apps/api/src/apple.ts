import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from "jose";
import { z } from "zod";

const issuer = "https://appleid.apple.com";
const keys = createRemoteJWKSet(new URL(issuer + "/auth/keys"), { timeoutDuration: 5000 });
const tokenResponse = z.object({ id_token: z.string(), refresh_token: z.string().min(1) });
const claims = z.object({
  sub: z.string().min(1).max(255),
  email: z.email().max(254).optional(),
  email_verified: z.union([z.boolean(), z.enum(["true", "false"])]).optional(),
});

export type AppleIdentity = { subject: string; email?: string; refreshToken: string };
export type AppleProvider = {
  exchange(code: string): Promise<AppleIdentity>;
  revoke(refreshToken: string): Promise<void>;
};

export function appleProvider(): AppleProvider | undefined {
  const client = process.env.APPLE_CLIENT_ID?.trim();
  const team = process.env.APPLE_TEAM_ID?.trim();
  const keyId = process.env.APPLE_KEY_ID?.trim();
  const privateKey = process.env.APPLE_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!client || !team || !keyId || !privateKey) return;

  async function post(endpoint: "token" | "revoke", fields: Record<string, string>) {
    const key = await importPKCS8(privateKey!, "ES256");
    const secret = await new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: keyId })
      .setIssuer(team!).setSubject(client!).setAudience(issuer).setIssuedAt().setExpirationTime("5m").sign(key);
    const response = await fetch(issuer + "/auth/" + endpoint, {
      method: "POST",
      redirect: "error",
      body: new URLSearchParams({ client_id: client!, client_secret: secret, ...fields }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Apple authorization failed");
    return response;
  }

  return {
    async exchange(code) {
      const response = await post("token", { code, grant_type: "authorization_code" });
      const tokens = tokenResponse.parse(await response.json());
      const { payload } = await jwtVerify(tokens.id_token, keys, { issuer, audience: client, algorithms: ["RS256"], requiredClaims: ["exp", "iat", "sub"] });
      const identity = claims.parse(payload);
      return { subject: identity.sub, email: identity.email_verified === true || identity.email_verified === "true" ? identity.email?.toLowerCase() : undefined,
        refreshToken: tokens.refresh_token };
    },
    async revoke(refreshToken) {
      await post("revoke", { token: refreshToken, token_type_hint: "refresh_token" });
    },
  };
}
