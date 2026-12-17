import { CVContentSchema, CV_TITLE_MAX } from "@cv-maker/shared";
import { z } from "zod";

export const ProjectQuerySchema = z.object({
	limit: z.coerce.number().int().min(1).max(100).default(10),
	offset: z.coerce.number().int().min(0).default(0),
	order: z.enum(["asc", "desc"]).default("desc"),
	qTitle: z.string().trim().max(CV_TITLE_MAX).optional(),
});

export type ProjectQuery = z.infer<typeof ProjectQuerySchema>;

export const ProjectCreateSchema = z.object({
	title: z.string().trim().min(1, "Title is required").max(CV_TITLE_MAX, "Title too long"),
	content: CVContentSchema,
});

export type ProjectCreate = z.infer<typeof ProjectCreateSchema>;
