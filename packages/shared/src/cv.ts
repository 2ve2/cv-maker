import { z } from 'zod'

/**
 * Single source of truth for the CV document shape. The frontend uses the
 * inferred types; the backend validates published content against the
 * schemas. Missing fields default to empty values so drafts saved by older
 * versions of the editor still validate.
 */

const text = (max: number) => z.string().trim().max(max).default('')
const id = z.string().min(1).max(100)
const list = <T extends z.ZodType>(item: T, max: number) => z.array(item).max(max).default([])

export const TEMPLATE_IDS = ['modern', 'dark', 'classic', 'minimal', 'executive', 'vibrant', 'ats'] as const
export const TemplateIdSchema = z.enum(TEMPLATE_IDS)

export const LANGUAGE_LEVELS = ['Basic', 'Intermediate', 'Advanced', 'Native'] as const

export const PersonalSchema = z.object({
  fullName: text(120),
  jobTitle: text(120),
  email: text(254),
  phone: text(40),
  city: text(120),
  linkedinUrl: text(2048),
  githubUrl: text(2048),
  profilePhoto: text(2048),
})

export const ExperienceSchema = z.object({
  id,
  role: text(120),
  company: text(120),
  from: text(40),
  to: text(40),
  current: z.boolean().default(false),
  description: text(5000),
})

export const EducationSchema = z.object({
  id,
  degree: text(160),
  university: text(160),
  year: text(40),
})

export const SkillSchema = z.object({
  id,
  name: text(80),
})

export const LanguageSchema = z.object({
  id,
  name: text(80),
  level: z.enum(LANGUAGE_LEVELS).default('Intermediate'),
})

export const CertificateSchema = z.object({
  id,
  name: text(160),
  issuer: text(160),
  date: text(40),
  credentialId: text(120),
  url: text(2048),
})

export const ProjectItemSchema = z.object({
  id,
  title: text(160),
  description: text(2000),
  url: text(2048),
})

export const CVDataSchema = z.object({
  personal: PersonalSchema.prefault({}),
  summary: text(3000),
  experience: list(ExperienceSchema, 30),
  education: list(EducationSchema, 20),
  skills: list(SkillSchema, 100),
  languages: list(LanguageSchema, 30),
  certificates: list(CertificateSchema, 50),
  projects: list(ProjectItemSchema, 50),
})

/** What gets stored as a published project's `content`. */
export const CVContentSchema = z.object({
  template: TemplateIdSchema,
  data: CVDataSchema,
})

export const CV_TITLE_MAX = 120

export type TemplateId = z.infer<typeof TemplateIdSchema>
export type LanguageLevel = (typeof LANGUAGE_LEVELS)[number]
export type Personal = z.infer<typeof PersonalSchema>
export type Experience = z.infer<typeof ExperienceSchema>
export type Education = z.infer<typeof EducationSchema>
export type Skill = z.infer<typeof SkillSchema>
export type Language = z.infer<typeof LanguageSchema>
export type Certificate = z.infer<typeof CertificateSchema>
export type ProjectItem = z.infer<typeof ProjectItemSchema>
export type CVData = z.infer<typeof CVDataSchema>
export type CVContent = z.infer<typeof CVContentSchema>
