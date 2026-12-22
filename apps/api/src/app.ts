import type { AppleProvider } from "./apple.js";
import type { SignupMail } from "./signup.js";
import { sharingRoutes } from "./sharing.js";
import { planRoute, type Providers } from "./routes.js";
import { searchPlaces } from "./places.js";
import { openapi } from "./openapi.js";
import Fastify, { type FastifyRequest } from "fastify";
import rateLimit from "@fastify/rate-limit";
import cors from "@fastify/cors";
import { eq, sql } from "drizzle-orm";
import { ZodError, z } from "zod";
import { batchSchema, planRequest, searchQuery } from "@tripsee/shared";
import { authenticate, authRoutes, deleteAccount } from "./auth.js";
import { type Db, pullChanges, pushMutations } from "./db.js";
import { sessions } from "./schema.js";

type Session = NonNullable<Awaited<ReturnType<typeof authenticate>>>;

declare module "fastify" {
  interface FastifyRequest {
    session: Session | null;
  }
}

const changesQuery = z.strictObject({ since: z.iso.datetime().optional() });

function requireSession(request: FastifyRequest): Session {
  if (!request.session) throw new Error("Missing session hook");
  return request.session;
}

// Absorb a reconnect burst while Node drains the accept queue. The OS can cap this.
export const listenBacklog = 2048;

export function buildApp(db: Db, logger = false, providers: Providers = {}, mail?: SignupMail, apple?: AppleProvider, webOrigins: string | string[] = []) {
  const app = Fastify({ logger, logController: new Fastify.LogController({ disableRequestLogging: true }), requestTimeout: 30000 });
  app.addHook("onRequest", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
    reply.header("X-Content-Type-Options", "nosniff");
  });
  app.addHook("onResponse", async (request, reply) => {
    request.log.info({
      method: request.method, route: request.routeOptions.url,
      status: reply.statusCode, durationMs: reply.elapsedTime,
    }, "Request completed");
  });
  app.setErrorHandler((error, request, reply) => {
    const status = error instanceof ZodError ? 400 :
      error instanceof Error && "statusCode" in error && typeof error.statusCode === "number"
        ? error.statusCode : 500;
    if (status === 429) {
      return reply.code(429).send({ error: { code: "RATE_LIMIT", message: "Please try again later." } });
    }
    if (status >= 400 && status < 500) {
      return reply.code(status).send({ error: { code: "INVALID_REQUEST", message: "Invalid request." } });
    }
    // Driver errors may include query parameters containing private trip or account data.
    request.log.error({ name: error instanceof Error ? error.name : "Unknown" }, "Request failed");
    return reply.code(500).send({ error: { code: "INTERNAL", message: "Request failed." } });
  });
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send({ error: { code: "NOT_FOUND", message: "Route not found." } })
  );
  if (webOrigins.length) {
    app.register(cors, {
      origin: typeof webOrigins === "string" ? [webOrigins] : webOrigins,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      allowedHeaders: ["Authorization", "Content-Type", "If-None-Match"],
      exposedHeaders: ["ETag"],
      maxAge: 600,
    });
  }
  app.register(rateLimit, { max: 300, timeWindow: "1 minute" });
  app.register(async (routes) => {
    routes.get("/openapi.json", async () => openapi);
    routes.get("/health", async () => {
      await db.execute(sql`select 1`);
      return { ok: true };
    });
    authRoutes(routes, db, mail, apple);
    routes.register(async (privateRoutes) => {
      privateRoutes.decorateRequest("session", null);
      privateRoutes.addHook("preValidation", async (request, reply) => {
        const session = await authenticate(db, request);
        if (!session) {
          return reply.code(401).send({ error: { code: "UNAUTHORIZED", message: "Please sign in." } });
        }
        request.session = session;
      });
      sharingRoutes(privateRoutes, db);
      // Apply quotas after authentication so travelers on the same Wi-Fi get independent limits.
      const perAccount = (max: number) => ({ config: { rateLimit: {
        max, timeWindow: "1 minute", hook: "preHandler" as const,
        keyGenerator: (request: FastifyRequest) => requireSession(request).account.userId,
      } } });
      const geoLimit = perAccount(30);
      const accountLimit = perAccount(300);
      privateRoutes.get("/v1/places/search", geoLimit, async request => {
        const { q } = searchQuery.parse(request.query);
        return searchPlaces(db, requireSession(request).account.userId, q, providers.photon);
      });
      privateRoutes.post("/v1/routes/plan", geoLimit, async request =>
        planRoute(planRequest.parse(request.body), providers));
      privateRoutes.get("/v1/me", accountLimit, async (request) => requireSession(request).account);
      privateRoutes.delete("/v1/me", perAccount(5), (request, reply) =>
        deleteAccount(db, apple, requireSession(request).account.userId, request.body, reply));
      privateRoutes.post("/v1/auth/logout", accountLimit, async (request, reply) => {
        await db.delete(sessions).where(eq(sessions.tokenHash, requireSession(request).tokenHash));
        return reply.code(204).send();
      });
      privateRoutes.post("/v1/sync/mutations", accountLimit, async (request) => {
        const { items } = batchSchema.parse(request.body);
        return pushMutations(db, requireSession(request).account.userId, items);
      });
      privateRoutes.get("/v1/sync/changes", accountLimit, async (request, reply) => {
        changesQuery.parse(request.query);
        const { etag, data } = await pullChanges(db, requireSession(request).account.userId);
        reply.header("ETag", etag).header("Vary", "Authorization");
        const tags = request.headers["if-none-match"]?.split(",").map(tag => tag.trim());
        if (tags?.some(tag => tag === etag || tag === etag.slice(2) || tag === "*")) {
          return reply.code(304).send();
        }
        return data;
      });
    });
  });
  return app;
}
