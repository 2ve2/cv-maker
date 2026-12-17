import { describe, expect, test } from "bun:test";
import { digestsMatch, generateEditToken, hashEditToken, readBearerToken } from "./edit-token";

describe("edit tokens", () => {
	test("are url-safe and unique", () => {
		const a = generateEditToken();
		const b = generateEditToken();
		expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(a).not.toBe(b);
	});

	test("hash deterministically and compare by digest", async () => {
		const token = generateEditToken();
		const stored = await hashEditToken(token);
		expect(stored).toHaveLength(64);
		expect(digestsMatch(stored, await hashEditToken(token))).toBe(true);
		expect(digestsMatch(stored, await hashEditToken(generateEditToken()))).toBe(false);
	});

	test("are read from a bearer Authorization header", () => {
		expect(readBearerToken("Bearer abc_-1")).toBe("abc_-1");
		expect(readBearerToken("bearer abc")).toBe("abc");
		expect(readBearerToken("Basic abc")).toBeNull();
		expect(readBearerToken(undefined)).toBeNull();
	});
});
