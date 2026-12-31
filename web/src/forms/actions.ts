import { Camera, ClipboardList, Hammer, ListChecks, Package, ReceiptIndianRupee, TriangleAlert, Truck, Users, type LucideIcon } from 'lucide-react'
import { useAuth } from '../lib/auth'
import type { Feature } from '../lib/types'

export type Action = 'report' | 'attendance' | 'photos' | 'material' | 'issue' | 'bill' | 'snag' | 'check' | 'machine'
export const ACTIONS: { id: Action; label: string; icon: LucideIcon; need: string | string[]; feature?: Feature }[] = [
  { id: 'report', label: 'Daily report', icon: ClipboardList, need: 'report.submit' },
  { id: 'attendance', label: 'Attendance', icon: Users, need: 'labour.mark' },
  { id: 'photos', label: 'Add photos', icon: Camera, need: 'report.submit' },
  { id: 'material', label: 'Request material', icon: Package, need: 'material.request' },
  { id: 'issue', label: 'Report an issue', icon: TriangleAlert, need: 'issue.report' },
  { id: 'bill', label: 'Add a bill', icon: ReceiptIndianRupee, need: 'expense.submit' },
  { id: 'snag', label: 'Add a snag', icon: Hammer, need: 'issue.report', feature: 'snags' },
  { id: 'check', label: 'Do a check', icon: ListChecks, need: ['issue.report', 'report.submit', 'task.verify', 'project.manage'], feature: 'checklists' },
  { id: 'machine', label: 'Machine hours', icon: Truck, need: ['report.submit', 'labour.mark', 'stock.manage', 'project.manage'], feature: 'machines' },
]

export function useActions() {
  const { can, has } = useAuth()
  return ACTIONS.filter((a) => can(...[a.need].flat()) && (!a.feature || has(a.feature)))
}
