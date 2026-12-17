import { z } from "zod";

const DEV_ORIGINS = "http://localhost:5173,http://localhost:4173";

const envSchema = z.object({
	DATABASE_URL: z.url(),
	/** Comma-separated list of frontend origins allowed by CORS. */
	ALLOWED_ORIGINS: z
		.string()
		.default(DEV_ORIGINS)
		.transform((value) =>
			value
				.split(",")
				.map((origin) => origin.trim())
				.filter(Boolean),
		),
	NODE_ENV: z.string().optional(),
});

/**
 * Validated environment. Under Bun this comes from `.env`; on Workers,
 * `nodejs_compat` exposes vars and secrets through `process.env`.
 */
export const env = envSchema.parse(process.env);
