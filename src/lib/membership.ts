import { cache } from "react";
import { db } from "./db";

/**
 * Whether a signed-in user is still on the panel. Session cookies outlive
 * removal, so this is read from the database on every request (once per render).
 * A failed lookup throws rather than letting the request through.
 */
export const isActiveMember = cache(async (userId: string): Promise<boolean> => {
  const account = await db.account.findFirst({
    where: { userId, provider: "discord" },
    select: { providerAccountId: true },
  });
  // Only the local dev login creates users without a Discord account.
  if (!account) return process.env.NODE_ENV !== "production";

  const member = await db.projectMember.findUnique({
    where: { discordId: account.providerAccountId },
    select: { id: true },
  });
  return !!member;
});
