import axios from 'axios'

/** Backend base URL, set per environment (see .env.example). */
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

export const apiClient = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

/** Turns an API or network failure into a sentence a person can act on. */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    if (!error.response) return "Can't reach the server. Check your connection and try again."
    if (error.response.status === 429) return 'Too many requests. Wait a minute and try again.'
    const data = error.response.data as { message?: string; error?: string } | undefined
    return data?.message || data?.error || fallback
  }
  return error instanceof Error ? error.message : fallback
}
