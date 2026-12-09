import type { HiddenInspection, HiddenOptions } from '../../engine/types'
import { PERMISSION_CHOICES } from '../../store/permissions'

export const ALL_ALLOWED = PERMISSION_CHOICES.reduce((bits, choice) => bits | choice.flag, 0)

export const DEFAULT_HIDDEN: HiddenOptions = {
  metadata: true,
  attachments: true,
  comments: true,
  scripts: true,
  appData: true,
  bookmarks: false
}

export interface HiddenRow {
  key: keyof HiddenOptions
  label: string
  detail: (found: HiddenInspection) => string
  count: (found: HiddenInspection) => number
}

export const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`

export const HIDDEN_ROWS: HiddenRow[] = [
  {
    key: 'metadata',
    label: 'Document information and metadata',
    count: (f) => f.infoFields + f.xmp,
    detail: (f) => [f.infoFields > 0 && plural(f.infoFields, 'field'), f.xmp > 0 && `${plural(f.xmp, 'extra metadata item')}`].filter(Boolean).join(', ')
  },
  { key: 'attachments', label: 'Attached files', count: (f) => f.attachments, detail: (f) => plural(f.attachments, 'file') },
  { key: 'comments', label: 'Comments and markup', count: (f) => f.comments, detail: (f) => plural(f.comments, 'markup item') },
  { key: 'scripts', label: 'JavaScript', count: (f) => f.scripts, detail: (f) => plural(f.scripts, 'action') },
  { key: 'appData', label: 'Thumbnails and private application data', count: (f) => f.appData, detail: (f) => plural(f.appData, 'item') },
  { key: 'bookmarks', label: 'Bookmarks', count: (f) => f.bookmarks, detail: (f) => plural(f.bookmarks, 'bookmark') }
]
