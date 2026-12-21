import { z } from "zod";

export const memberRole = z.enum(["admin", "traveler", "follower"]);
export type MemberRole = z.infer<typeof memberRole>;
export const accessRole = z.enum(["owner", ...memberRole.options]);
export const roleInput = z.strictObject({ role: memberRole });
export const inviteInput = roleInput.extend({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(),
});
const token = z.string().regex(/^[a-f0-9]{64}$/);
export const acceptInput = z.union([z.strictObject({ token }), z.strictObject({ id: z.uuid() })]);
export const joined = z.object({ shareId: z.uuid() });
const invitation = z.object({ id: z.uuid(), expiresAt: z.iso.datetime() });
export const createdInvite = invitation.extend({ token });
export const inboxSchema = z.object({
  trips: z.array(joined.extend({ name: z.string(), role: memberRole })),
  invitations: z.array(invitation.extend({ name: z.string(), role: memberRole })),
});
export const accessSchema = z.object({
  role: accessRole,
  members: z.array(z.object({ userId: z.uuid(), name: z.string(), role: accessRole })),
  invitations: z.array(invitation.extend({ role: memberRole, recipient: z.string().nullable() })),
});
export type Inbox = z.infer<typeof inboxSchema>;
export type Access = z.infer<typeof accessSchema>;
