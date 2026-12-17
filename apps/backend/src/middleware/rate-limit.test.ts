import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { SlidingWindowLimiter, rateLimitMiddleware, type RateLimitBinding } from "./rate-limit";

describe("SlidingWindowLimiter", () => {
	test("counts each client separately", () => {
		const limiter = new SlidingWindowLimiter({ windowMs: 1000, maxRequests: 2 });

		expect(limiter.check("1.1.1.1", 0)).toBe(true);
		expect(limiter.check("1.1.1.1", 1)).toBe(true);
		expect(limiter.check("1.1.1.1", 2)).toBe(false);

		// A different client must not be affected by the first one.
		expect(limiter.check("2.2.2.2", 3)).toBe(true);
	});

	test("allows requests again once the window slides past", () => {
		const limiter = new SlidingWindowLimiter({ windowMs: 1000, maxRequests: 1 });

		expect(limiter.check("a", 0)).toBe(true);
		expect(limiter.check("a", 500)).toBe(false);
		expect(limiter.check("a", 1001)).toBe(true);
	});

	test("caps memory by evicting the least recently seen keys", () => {
		const limiter = new SlidingWindowLimiter({ windowMs: 1000, maxRequests: 1, maxKeys: 2 });

		limiter.check("a", 0);
		limiter.check("b", 1);
		limiter.check("c", 2);

		expect(limiter.size).toBe(2);
		// "a" was evicted, so it starts with a fresh window.
		expect(limiter.check("a", 3)).toBe(true);
	});
});

describe("rateLimitMiddleware", () => {
	test("uses the Workers binding when present, keyed by client IP", async () => {
		const keys: string[] = [];
		const binding: RateLimitBinding = {
			limit: async ({ key }) => {
				keys.push(key);
				return { success: keys.length < 2 };
			},
		};
		const app = new Hono();
		app.use("*", rateLimitMiddleware);
		app.get("/", (c) => c.text("ok"));

		const headers = { "cf-connecting-ip": "203.0.113.7" };
		const env = { RATE_LIMITER: binding };

		expect((await app.request("/", { headers }, env)).status).toBe(200);
		expect((await app.request("/", { headers }, env)).status).toBe(429);
		expect(keys).toEqual(["203.0.113.7", "203.0.113.7"]);
	});
});
