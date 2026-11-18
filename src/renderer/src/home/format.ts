import type { RecentFile } from '@shared/ipc'

const time = (timestamp: number): string => new Date(timestamp).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

const daysAgo = (timestamp: number): number => {
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  return Math.round((startOfToday - new Date(timestamp).setHours(0, 0, 0, 0)) / 86_400_000)
}

/** "Today, 1:43 PM", "Yesterday, 1:43 PM", or the date for anything older. */
export function formatOpened(timestamp: number): string {
  const days = daysAgo(timestamp)
  if (days <= 0) return `Today, ${time(timestamp)}`
  if (days === 1) return `Yesterday, ${time(timestamp)}`
  const sameYear = new Date(timestamp).getFullYear() === new Date().getFullYear()
  return new Date(timestamp).toLocaleDateString(undefined, sameYear ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' })
}

/** "5 minutes ago", "3 hours ago", then the same wording as {@link formatOpened}. */
export function formatSince(timestamp: number): string {
  const minutes = Math.floor((Date.now() - timestamp) / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 12 && daysAgo(timestamp) <= 0) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  return formatOpened(timestamp)
}

export function formatSize(bytes: number | undefined): string {
  if (bytes === undefined) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export const folderOf = (path: string): string => path.slice(0, Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')))

/** The last folder of a path, which says more at a glance than the whole of it. */
export const folderName = (path: string): string => {
  const folder = folderOf(path)
  return folder.slice(Math.max(folder.lastIndexOf('\\'), folder.lastIndexOf('/')) + 1) || folder
}

export function greeting(now = new Date()): string {
  const hour = now.getHours()
  if (hour < 5) return 'Working late'
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export interface RecentGroup {
  title: string
  files: RecentFile[]
}

/** Newest first, in the buckets people think in: Today, Yesterday, Earlier this week, Earlier this month, Older. */
export function groupByDay(files: RecentFile[]): RecentGroup[] {
  const buckets: RecentGroup[] = [
    { title: 'Today', files: [] },
    { title: 'Yesterday', files: [] },
    { title: 'Earlier this week', files: [] },
    { title: 'Earlier this month', files: [] },
    { title: 'Older', files: [] }
  ]
  for (const file of files) {
    const days = daysAgo(file.openedAt)
    const index = days <= 0 ? 0 : days === 1 ? 1 : days < 7 ? 2 : days < 31 ? 3 : 4
    buckets[index].files.push(file)
  }
  return buckets.filter((bucket) => bucket.files.length > 0)
}
