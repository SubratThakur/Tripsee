import { eq, sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { groupPolls, pollBallots, trips, users } from "../src/schema.js";
import { startFixture } from "./fixture.js";

test("Postgres bounds poll options, votes and decisions and preserves polls after creator deletion", async () => {
  const { db, close } = await startFixture();
  try {
    const [owner, creator] = await db.insert(users).values(["lee", "kim"].map(fullName => ({
      email: fullName + "@example.test", passwordHash: "unused",
      profile: { fullName, authMode: "email" as const },
    }))).returning();
    const [trip] = await db.insert(trips).values({
      ownerId: owner.id, id: "t", updatedAt: new Date(),
    }).returning();
    const invalid = (constraint: string) => ({ cause: { code: "23514", constraint } });
    const base = { shareId: trip.shareId, createdBy: creator.id, title: "Where?" };
    const choices = Array.from({ length: 12 }, (_, i) => i);
    const options = choices.map(String);
    for (const labels of [[], ["Goa"], [...options, "extra"]]) {
      await expect(db.insert(groupPolls).values({ ...base, type: "single", options: labels }))
        .rejects.toMatchObject(invalid("poll_options_valid"));
    }
    await expect(db.insert(groupPolls).values({ ...base, type: "yesno", options: ["No", "Yes"] }))
      .rejects.toMatchObject(invalid("poll_options_valid"));

    const [poll] = await db.insert(groupPolls).values({ ...base, type: "multiple", options }).returning();
    expect(poll.options).toEqual(options);
    expect(poll.createdAt).toBeInstanceOf(Date);
    await expect(db.execute(sql`UPDATE group_polls SET type = 'other'`))
      .rejects.toMatchObject(invalid("poll_type_valid"));
    await expect(db.execute(sql`UPDATE group_polls SET options = ARRAY['Goa', NULL]`))
      .rejects.toMatchObject(invalid("poll_options_valid"));

    const vote = { pollId: poll.id, userId: creator.id, choices };
    for (const values of [[], [-1], [0, 12], [...choices, 0]]) {
      await expect(db.insert(pollBallots).values({ ...vote, choices: values }))
        .rejects.toMatchObject(invalid("ballot_choices_valid"));
    }
    await db.insert(pollBallots).values(vote);
    await expect(db.insert(pollBallots).values(vote)).rejects.toMatchObject({ cause: { code: "23505" } });
    await expect(db.execute(sql`UPDATE poll_ballots SET choices = ARRAY[1, NULL]`))
      .rejects.toMatchObject(invalid("ballot_choices_valid"));

    const binary = { ...base, type: "yesno" as const, options: ["Yes", "No"] };
    const closedAt = new Date();
    for (const fields of [{ decision: 0 }, { decision: -1, closedAt }, { decision: 2, closedAt }]) {
      await expect(db.insert(groupPolls).values({ ...binary, ...fields }))
        .rejects.toMatchObject(invalid("poll_decision_valid"));
    }
    await db.insert(groupPolls).values({ ...binary, decision: 1, closedAt });

    await db.delete(users).where(eq(users.id, creator.id));
    expect(await db.select().from(pollBallots)).toEqual([]);
    expect(await db.select({ author: groupPolls.createdBy }).from(groupPolls))
      .toEqual([{ author: null }, { author: null }]);
    await db.insert(pollBallots).values({ ...vote, userId: owner.id, choices: [0] });
    await db.delete(trips).where(eq(trips.shareId, trip.shareId));
    expect(await db.select().from(groupPolls)).toEqual([]);
    expect(await db.select().from(pollBallots)).toEqual([]);
  } finally {
    await close();
  }
}, 30_000);
