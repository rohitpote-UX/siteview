import { useQuery } from '@tanstack/react-query'
import { get } from './api'

/** false when new companies are added only by our own team. undefined while asking, or with no signal. */
export const useSignup = () => useQuery({ queryKey: ['signup'], queryFn: () => get<{ open: boolean }>('/signup') }).data?.open
