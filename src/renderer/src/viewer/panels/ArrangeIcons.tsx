/** Small drawings for the arrange buttons of Prepare a form (Fluent's align icons do not say which edge they mean). */
export type ArrangeIconName =
  | 'left'
  | 'hcenter'
  | 'right'
  | 'top'
  | 'vcenter'
  | 'bottom'
  | 'center-h'
  | 'center-v'
  | 'center-both'
  | 'size-width'
  | 'size-height'
  | 'size-both'
  | 'distribute-h'
  | 'distribute-v'

const guide = { stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' as const }
const dashed = { ...guide, strokeDasharray: '2 1.6' }

export function ArrangeIcon({ name }: { name: ArrangeIconName }): React.JSX.Element {
  let body: React.ReactNode
  switch (name) {
    case 'left':
      body = (
        <>
          <line x1="3" y1="2.5" x2="3" y2="17.5" {...guide} />
          <rect x="5.5" y="5" width="11" height="3.5" rx="0.8" fill="currentColor" />
          <rect x="5.5" y="11.5" width="6.5" height="3.5" rx="0.8" fill="currentColor" />
        </>
      )
      break
    case 'hcenter':
      body = (
        <>
          <line x1="10" y1="2.5" x2="10" y2="17.5" {...guide} />
          <rect x="3.5" y="5" width="13" height="3.5" rx="0.8" fill="currentColor" />
          <rect x="6.5" y="11.5" width="7" height="3.5" rx="0.8" fill="currentColor" />
        </>
      )
      break
    case 'right':
      body = (
        <>
          <line x1="17" y1="2.5" x2="17" y2="17.5" {...guide} />
          <rect x="3.5" y="5" width="11" height="3.5" rx="0.8" fill="currentColor" />
          <rect x="8" y="11.5" width="6.5" height="3.5" rx="0.8" fill="currentColor" />
        </>
      )
      break
    case 'top':
      body = (
        <>
          <line x1="2.5" y1="3" x2="17.5" y2="3" {...guide} />
          <rect x="5" y="5.5" width="3.5" height="11" rx="0.8" fill="currentColor" />
          <rect x="11.5" y="5.5" width="3.5" height="6.5" rx="0.8" fill="currentColor" />
        </>
      )
      break
    case 'vcenter':
      body = (
        <>
          <line x1="2.5" y1="10" x2="17.5" y2="10" {...guide} />
          <rect x="5" y="3.5" width="3.5" height="13" rx="0.8" fill="currentColor" />
          <rect x="11.5" y="6.5" width="3.5" height="7" rx="0.8" fill="currentColor" />
        </>
      )
      break
    case 'bottom':
      body = (
        <>
          <line x1="2.5" y1="17" x2="17.5" y2="17" {...guide} />
          <rect x="5" y="3.5" width="3.5" height="11" rx="0.8" fill="currentColor" />
          <rect x="11.5" y="8" width="3.5" height="6.5" rx="0.8" fill="currentColor" />
        </>
      )
      break
    case 'center-h':
      body = (
        <>
          <rect x="2.5" y="2.5" width="15" height="15" rx="1" fill="none" stroke="currentColor" strokeWidth="1" />
          <line x1="10" y1="3.5" x2="10" y2="16.5" {...dashed} />
          <rect x="7" y="6" width="6" height="8" rx="0.8" fill="currentColor" />
        </>
      )
      break
    case 'center-v':
      body = (
        <>
          <rect x="2.5" y="2.5" width="15" height="15" rx="1" fill="none" stroke="currentColor" strokeWidth="1" />
          <line x1="3.5" y1="10" x2="16.5" y2="10" {...dashed} />
          <rect x="5.5" y="7" width="9" height="6" rx="0.8" fill="currentColor" />
        </>
      )
      break
    case 'center-both':
      body = (
        <>
          <rect x="2.5" y="2.5" width="15" height="15" rx="1" fill="none" stroke="currentColor" strokeWidth="1" />
          <line x1="10" y1="3.5" x2="10" y2="16.5" {...dashed} />
          <line x1="3.5" y1="10" x2="16.5" y2="10" {...dashed} />
          <rect x="7" y="7.5" width="6" height="5" rx="0.8" fill="currentColor" />
        </>
      )
      break
    case 'size-width':
      body = (
        <>
          <line x1="3" y1="3" x2="3" y2="17" {...dashed} />
          <line x1="17" y1="3" x2="17" y2="17" {...dashed} />
          <rect x="3" y="5" width="14" height="3.5" rx="0.8" fill="currentColor" />
          <rect x="3" y="11.5" width="14" height="3.5" rx="0.8" fill="currentColor" />
        </>
      )
      break
    case 'size-height':
      body = (
        <>
          <line x1="3" y1="3" x2="17" y2="3" {...dashed} />
          <line x1="3" y1="17" x2="17" y2="17" {...dashed} />
          <rect x="5" y="3" width="3.5" height="14" rx="0.8" fill="currentColor" />
          <rect x="11.5" y="3" width="3.5" height="14" rx="0.8" fill="currentColor" />
        </>
      )
      break
    case 'size-both':
      body = (
        <>
          <rect x="3" y="3" width="6.5" height="6.5" rx="0.8" fill="currentColor" />
          <rect x="10.5" y="10.5" width="6.5" height="6.5" rx="0.8" fill="currentColor" />
          <line x1="3" y1="13" x2="3" y2="17" {...guide} />
          <line x1="17" y1="3" x2="17" y2="7" {...guide} />
        </>
      )
      break
    case 'distribute-h':
      body = (
        <>
          <line x1="2.5" y1="2.5" x2="2.5" y2="17.5" {...guide} />
          <line x1="17.5" y1="2.5" x2="17.5" y2="17.5" {...guide} />
          <rect x="5" y="5" width="3" height="10" rx="0.8" fill="currentColor" />
          <rect x="8.5" y="5" width="3" height="10" rx="0.8" fill="currentColor" />
          <rect x="12" y="5" width="3" height="10" rx="0.8" fill="currentColor" />
        </>
      )
      break
    default:
      body = (
        <>
          <line x1="2.5" y1="2.5" x2="17.5" y2="2.5" {...guide} />
          <line x1="2.5" y1="17.5" x2="17.5" y2="17.5" {...guide} />
          <rect x="5" y="5" width="10" height="3" rx="0.8" fill="currentColor" />
          <rect x="5" y="8.5" width="10" height="3" rx="0.8" fill="currentColor" />
          <rect x="5" y="12" width="10" height="3" rx="0.8" fill="currentColor" />
        </>
      )
  }
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      {body}
    </svg>
  )
}
