/**
 * Rate limiting middleware.
 *
 * In production on Cloudflare Workers, requests are counted by the
 * Workers Rate Limiting binding (`RATE_LIMITER` in wrangler.jsonc), which
 * is shared across isolates. When the binding is absent (local Bun dev,
 * tests), an in-memory sliding window is used instead.
 */

import type { Context, Next } from "hono";
import { HTTPException } from "hono/http-exception";

const MESSAGE = "Too many requests. Please try again later.";

/** Subset of the Workers Rate Limiting binding we rely on. */
export interface RateLimitBinding {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface SlidingWindowOptions {
	windowMs: number;
	maxRequests: number;
	maxKeys?: number;
}

export class SlidingWindowLimiter {
	private store = new Map<string, number[]>();
	private readonly maxKeys: number;

	constructor(private readonly options: SlidingWindowOptions) {
		this.maxKeys = options.maxKeys ?? 10_000;
	}

	/** Records a request for `key` and returns whether it is allowed. */
	check(key: string, now = Date.now()): boolean {
		const cutoff = now - this.options.windowMs;
		const recent = (this.store.get(key) ?? []).filter((t) => t > cutoff);

		if (recent.length >= this.options.maxRequests) {
			this.store.set(key, recent);
			return false;
		}

		recent.push(now);
		// Re-insert so Map iteration order reflects recency for eviction.
		this.store.delete(key);
		this.store.set(key, recent);
		this.evict();
		return true;
	}

	get size() {
		return this.store.size;
	}

	private evict() {
		while (this.store.size > this.maxKeys) {
			const oldest = this.store.keys().next().value;
			if (oldest === undefined) break;
			this.store.delete(oldest);
		}
	}
}

export function getClientKey(c: Context): string {
	const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
	return c.req.header("cf-connecting-ip") || forwarded || c.req.header("x-real-ip") || "unknown";
}

const memoryLimiter = new SlidingWindowLimiter({
	windowMs: 15 * 60 * 1000, // 15 minutes
	maxRequests: 500,
});

export const rateLimitMiddleware = async (c: Context<{ Bindings: { RATE_LIMITER?: RateLimitBinding } }>, next: Next) => {
	const key = getClientKey(c);
	const binding = c.env?.RATE_LIMITER;
	const allowed = binding ? (await binding.limit({ key })).success : memoryLimiter.check(key);

	if (!allowed) {
		throw new HTTPException(429, { message: MESSAGE });
	}
	await next();
};
