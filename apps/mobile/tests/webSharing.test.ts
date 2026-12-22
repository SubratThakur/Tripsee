import { afterEach, expect, test, vi } from "vitest";
import { inviteLink, parseInviteToken } from "../src/api/sharing";

const token = "a".repeat(64);
const betaUrls = ["https://subratthakur.github.io/Tripsee/", "https://gettripsee.github.io/"];

afterEach(() => vi.unstubAllGlobals());

test.each(betaUrls)("browser invites on %s use the current page and keep the token in the fragment", beta => {
  vi.stubGlobal("document", { location: { href: beta + "?preview=1#other" } });
  expect(inviteLink(token)).toBe(beta + "#join/" + token);
  expect(parseInviteToken(inviteLink(token))).toBe(token);
  expect(parseInviteToken("https://another.example/Tripsee/#join/" + token)).toBeUndefined();
  expect(parseInviteToken(new URL("/another/#join/" + token, beta).href)).toBeUndefined();
  expect(parseInviteToken(beta + "?join=" + token)).toBeUndefined();
});

test("raw invitation codes and native links still work", () => {
  expect(inviteLink(token)).toBe("tripsee://join/" + token);
  expect(parseInviteToken(token)).toBe(token);
  expect(parseInviteToken(inviteLink(token))).toBe(token);
});
