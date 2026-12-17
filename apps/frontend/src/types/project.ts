import type { CVContent, TemplateId } from '@cv-maker/shared'

export interface Project {
  id: string
  title: string
  content: CVContent
  createdAt: string
}

/** Card metadata returned by the list endpoint. */
export interface ProjectSummary {
  id: string
  title: string
  template: TemplateId
  jobTitle: string | null
  createdAt: string
}

export interface ProjectCreateInput {
  title: string
  content: CVContent
}

export interface ProjectsListParams {
  limit?: number
  offset?: number
  order?: 'asc' | 'desc'
  qTitle?: string
}

export interface ProjectsListResponse {
  projects: ProjectSummary[]
  pagination: {
    total: number
    limit: number
    offset: number
    hasMore: boolean
  }
}

export interface ApiResponse<T> {
  status: true
  message?: string
  result: T
}
