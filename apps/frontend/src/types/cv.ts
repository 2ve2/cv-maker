import type { CVData, TemplateId } from '@cv-maker/shared'

export type {
  Certificate,
  CVData,
  Education,
  Experience,
  Language,
  LanguageLevel,
  Personal,
  ProjectItem,
  Skill,
  TemplateId,
} from '@cv-maker/shared'

export interface CVDocument {
  template: TemplateId
  title: string
  data: CVData
}

export const emptyCV = (): CVDocument => ({
  template: 'dark',
  title: 'Untitled CV',
  data: {
    personal: {
      fullName: '',
      jobTitle: '',
      email: '',
      phone: '',
      city: '',
      linkedinUrl: '',
      githubUrl: '',
      profilePhoto: '',
    },
    summary: '',
    experience: [],
    education: [],
    skills: [],
    languages: [],
    certificates: [],
    projects: [],
  },
})

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36)
