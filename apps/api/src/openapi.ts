import { z } from "zod";
import { appleLoginSchema, deleteAccountSchema, passwordResetSchema, googleLoginSchema, offlineSnapshot, pollBoard, pollChange, expenseMutation, ledgerResponse, progressResponse, accessSchema, inboxSchema, joined, createdInvite, inviteInput, acceptInput, roleInput, sharedView, itineraryInput, placeResults, planRequest, routeResult, batchSchema, loginSchema, verifiedRegisterSchema, requestCodeSchema, account, session, changes, receipt } from "@tripsee/shared";

const failure = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

function content(schema: z.ZodType, io: "input" | "output" = "output") {
  return { "application/json": { schema: z.toJSONSchema(schema, { io }) } };
}

function operation(summary: string, status: number, response?: z.ZodType, body?: z.ZodType, isPublic = false) {
  return {
    summary,
    security: isPublic ? [] : [{ bearer: [] }],
    requestBody: body ? { required: true, content: content(body, "input") } : undefined,
    responses: {
      [status]: { description: "Success", content: response && content(response) },
      default: { description: "Request failed", content: content(failure) },
    },
  };
}

const parameters = (...names: string[]) => names.map(name => ({
  name, in: "path", required: true, schema: { type: "string", format: "uuid" },
}));

const syncRead = operation("Read all owned trips and deletion markers", 200, changes);

export const openapi = {
  openapi: "3.1.0",
  info: { title: "TripSee", version: "1.7.0" },
  components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } },
  paths: {
    "/health": { get: operation("Database readiness", 200, z.object({ ok: z.literal(true) }), undefined, true) },
    "/v1/auth/register/code": { post: operation("Email a six-digit signup code", 204, undefined, requestCodeSchema, true) },
    "/v1/auth/register": { post: operation("Verify the signup code and create an account", 201, session, verifiedRegisterSchema, true) },
    "/v1/auth/google": { post: operation("Exchange a Google ID token for a TripSee session", 200, session, googleLoginSchema, true) },
    "/v1/auth/login": { post: operation("Start a session", 200, session, loginSchema, true) },
    "/v1/auth/logout": { post: operation("Revoke this session", 204) },
    "/v1/places/search": { get: {
      ...operation("Search saved pins, cities and configured Photon service", 200, placeResults),
      parameters: [{ in: "query", name: "q", required: true, schema: { type: "string", minLength: 2, maxLength: 120 } }],
    } },
    "/v1/routes/plan": { post: operation("Plan an ordered route with straight-line fallback", 200, routeResult, planRequest) },
    "/v1/offline/trips": { get: {
      ...operation("Read ongoing trips for owners, admins and travelers", 200, offlineSnapshot),
      parameters: [{ in: "query", name: "date", required: true, description: "Local calendar day on the device",
        schema: { type: "string", format: "date" } }],
    } },
    "/v1/sharing/inbox": { get: operation("List memberships and account invitations", 200, inboxSchema) },
    "/v1/sharing/inbox/{id}": { parameters: parameters("id"), delete: operation("Decline invitation", 204) },
    "/v1/sharing/accept": { post: operation("Join once by link token or inbox ID", 200, joined, acceptInput) },
    "/v1/sharing/{shareId}/access": { parameters: parameters("shareId"), get: operation("List members and manageable invitations", 200, accessSchema) },
    "/v1/sharing/{shareId}/invitations": { parameters: parameters("shareId"), post: operation("Invite by account or link", 201, createdInvite, inviteInput) },
    "/v1/sharing/{shareId}/invitations/{id}": { parameters: parameters("shareId", "id"), delete: operation("Revoke invitation", 204) },
    "/v1/sharing/{shareId}/members/{userId}": {
      parameters: parameters("shareId", "userId"),
      patch: operation("Change role", 204, undefined, roleInput), delete: operation("Remove member or leave", 204),
    },
    "/v1/sharing/{shareId}/polls": {
      parameters: parameters("shareId"),
      get: operation("List group decisions with totals and your ballot", 200, pollBoard),
      post: operation("Create, replace or withdraw your vote, close or delete a poll", 200, pollBoard, pollChange),
    },
    "/v1/sharing/{shareId}/expenses": {
      parameters: parameters("shareId"),
      get: operation("Read group expenses, balances and settlements in minor units", 200, ledgerResponse),
      post: operation("Change settings or add, edit or delete an entry at the current ledger revision", 200, ledgerResponse, expenseMutation),
    },
    "/v1/sharing/{shareId}/progress": {
      parameters: parameters("shareId"), get: operation("Read scheduled activity and destination progress", 200, progressResponse),
    },
    "/v1/sharing/{shareId}/itinerary": {
      parameters: parameters("shareId"), get: operation("Read shared itinerary", 200, sharedView),
      put: operation("Save itinerary at current revision, returning 409 on conflict", 200, sharedView, itineraryInput),
    },
    "/v1/auth/apple": { post: operation("Sign in with an Apple authorization code", 200, session, appleLoginSchema, true) },
    "/v1/auth/password/reset/code": { post: operation("Request a password recovery code", 204, undefined, requestCodeSchema, true) },
    "/v1/auth/password/reset": { post: operation("Change password and revoke sessions", 204, undefined, passwordResetSchema, true) },
    "/v1/me": {
      get: operation("Read profile and preferences", 200, account),
      delete: operation("Delete your account and owned trips", 204, undefined, deleteAccountSchema),
    },
    "/v1/sync/mutations": { post: operation("Apply one edit per entity per batch", 200, receipt, batchSchema) },
    "/v1/sync/changes": { get: {
      ...syncRead,
      responses: {
        ...syncRead.responses,
        200: { ...syncRead.responses[200], headers: { ETag: { schema: { type: "string" } } } },
        304: { description: "Owner snapshot unchanged", headers: { ETag: { schema: { type: "string" } } } },
      },
      parameters: [
        { in: "query", name: "since", description: "Reserved for compatibility.",
          schema: { type: "string", format: "date-time" } },
        { in: "header", name: "If-None-Match", description: "ETag of the last applied owner snapshot.",
          schema: { type: "string" } },
      ],
    } },
  },
};
