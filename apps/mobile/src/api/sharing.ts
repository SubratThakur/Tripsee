import {
  accessSchema, createdInvite, inboxSchema, joined, progressResponse, sharedView,
  type MemberRole, type Trip,
} from "@tripsee/shared";
import { apiFetch } from "./client";

const validToken = /^[a-f0-9]{64}$/;
const webFragment = /^#join\/([a-f0-9]{64})$/;
const webPage = () => typeof document === "undefined" ? undefined : new URL(document.location.href);

export function parseInviteToken(value: string) {
  const input = value.trim();
  const prefix = `${inviteScheme}://join/`;
  const token = input.startsWith(prefix) ? input.slice(prefix.length) : input;
  if (validToken.test(token)) return token;
  const page = webPage();
  if (!page) return;
  let candidate: URL;
  try { candidate = new URL(input); } catch { return; }
  if (candidate.origin === page.origin && candidate.pathname === page.pathname) return candidate.hash.match(webFragment)?.[1];
}

const inviteScheme = process.env.EXPO_PUBLIC_TRIPSEE_VARIANT === "staging" ? "tripsee-staging" : "tripsee";
export function inviteLink(token: string) {
  const page = webPage();
  if (!page) return `${inviteScheme}://join/${token}`;
  page.search = "";
  page.hash = "join/" + token;
  return page.href;
}

const base = "/sharing";
export const sharingApi = {
  inbox: () => apiFetch(base + "/inbox").then(value => inboxSchema.parse(value)),
  access: (id: string) => apiFetch(`${base}/${id}/access`).then(value => accessSchema.parse(value)),
  invite: (id: string, body: { email?: string; role: MemberRole }) =>
    apiFetch(`${base}/${id}/invitations`, { method: "POST", body }).then(value => createdInvite.parse(value)),
  revoke: (id: string, invitation: string) =>
    apiFetch<void>(`${base}/${id}/invitations/${invitation}`, { method: "DELETE" }),
  accept: (body: { id: string } | { token: string }) =>
    apiFetch(base + "/accept", { method: "POST", body }).then(value => joined.parse(value)),
  decline: (id: string) => apiFetch<void>(`${base}/inbox/${id}`, { method: "DELETE" }),
  changeRole: (id: string, user: string, role: MemberRole) =>
    apiFetch<void>(`${base}/${id}/members/${user}`, { method: "PATCH", body: { role } }),
  remove: (id: string, user: string) =>
    apiFetch<void>(`${base}/${id}/members/${user}`, { method: "DELETE" }),
  progress: (id: string) => apiFetch(`/sharing/${id}/progress`).then(value => progressResponse.parse(value)),
  view: (id: string) => apiFetch(`${base}/${id}/itinerary`).then(value => sharedView.parse(value)),
  setItineraryLock: (id: string, locked: boolean) =>
    apiFetch(`${base}/${id}/itinerary-lock`, { method: "PUT", body: { locked } })
      .then(value => sharedView.parse(value)),
  save: (id: string, revision: number, { activities, totalDays, routeMode, visitedDestinationIds }: Trip) =>
    apiFetch(`${base}/${id}/itinerary`, { method: "PUT", body: { revision, activities, totalDays, routeMode, visitedDestinationIds } })
      .then(value => sharedView.parse(value)),
};
