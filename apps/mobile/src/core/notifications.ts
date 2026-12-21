import { daysUntil } from "./dateUtils";
import { destinationsFor, formatMoney } from "@tripsee/shared";
import { Trip } from "../state/types";

export type AppNotification = {
  id: string;
  icon: string;
  title: string;
  body?: string;
  createdAt: string;
  tripId?: string;
};

/**
 * Derives the user's notification feed from local trip data.
 *
 * Covers trip-centric events (comments, new polls, expenses, travelers
 * joining, likes on your trips, trips starting soon) plus "published"
 * notifications for public trips shared by others. When the backend is
 * live these can be replaced by server-pushed notifications without
 * changing the screen.
 */
export function buildNotifications(trips: Trip[], currentUser: string): AppNotification[] {
  const out: AppNotification[] = [];
  const now = new Date().toISOString();

  // Keep only the newest 50 during hydration. Insert after ties to match
  // stable sorting even when several events share a trip's updatedAt.
  const limit = 50;
  function add(item: AppNotification) {
    if (out.length === limit && item.createdAt.localeCompare(out[limit - 1].createdAt) <= 0) return;
    let lo = 0;
    let hi = out.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (item.createdAt.localeCompare(out[mid].createdAt) > 0) hi = mid;
      else lo = mid + 1;
    }
    if (out.length === limit) out.pop();
    out.splice(lo, 0, item);
  }

  for (const trip of trips) {
    const isOwner = trip.createdBy === currentUser;
    const isMember = isOwner || trip.members.some((m) => m.name === currentUser);

    // Published notifications (public trips from other users).
    if (trip.visibility === "public" && !isOwner) {
      add({
        id: `pub-${trip.id}`,
        icon: "\u{1F30D}",
        title: `${trip.createdBy} published a trip`,
        body: trip.name,
        createdAt: trip.createdAt,
        tripId: trip.id,
      });
    }

    if (isMember) {
      for (const c of trip.comments) {
        if (c.author === currentUser) continue;
        add({
          id: `cm-${c.id}`,
          icon: "\u{1F4AC}",
          title: `${c.author} commented on ${trip.name}`,
          body: c.message,
          createdAt: c.createdAt,
          tripId: trip.id,
        });
      }

      for (const p of trip.polls) {
        if (p.createdBy === currentUser) continue;
        add({
          id: `pl-${p.id}`,
          icon: "\u{1F4CA}",
          title: `New poll in ${trip.name}`,
          body: p.title,
          createdAt: p.createdAt,
          tripId: trip.id,
        });
      }

      for (const e of trip.tripExpenses) {
        if (e.paidBy === currentUser) continue;
        add({
          id: `ex-${e.id}`,
          icon: "\u{1F4B8}",
          title: `${e.paidBy} added an expense in ${trip.name}`,
          body: `${e.title} \u00B7 ${formatMoney(Math.round(e.amount * 100), trip.currency ?? "INR")}`,
          createdAt: e.createdAt,
          tripId: trip.id,
        });
      }

      for (const m of trip.members) {
        if (m.name === currentUser || m.name === trip.createdBy) continue;
        add({
          id: `mem-${trip.id}-${m.id}`,
          icon: "\u{1F465}",
          title: `${m.name} joined ${trip.name}`,
          body: `as ${m.role}`,
          createdAt: trip.updatedAt ?? trip.createdAt,
          tripId: trip.id,
        });
      }

      if (trip.startDate) {
        const days = daysUntil(trip.startDate);
        if (days >= 0 && days <= 7) {
          add({
            id: `start-${trip.id}`,
            icon: "\u23F0",
            title: days === 0 ? `${trip.name} starts today!` : `${trip.name} starts in ${days} day${days === 1 ? "" : "s"}`,
            body: destinationsFor(trip).map(stop => stop.name).join(" → "),
            createdAt: now,
            tripId: trip.id,
          });
        }
      }
    }

    if (isOwner) {
      const others = trip.likedBy.filter((n) => n !== currentUser);
      if (others.length > 0) {
        const extra = others.length - 1;
        add({
          id: `like-${trip.id}`,
          icon: "\u2764\uFE0F",
          title: `${others[0]}${extra > 0 ? ` and ${extra} other${extra === 1 ? "" : "s"}` : ""} liked ${trip.name}`,
          createdAt: trip.updatedAt ?? trip.createdAt,
          tripId: trip.id,
        });
      }
    }
  }

  return out;
}

export function countUnread(notifications: AppNotification[], seenAt?: string): number {
  if (!seenAt) return notifications.length;
  return notifications.filter((n) => n.createdAt > seenAt).length;
}
