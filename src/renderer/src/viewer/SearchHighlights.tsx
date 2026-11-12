import { makeStyles, mergeClasses } from '@fluentui/react-components'
import type { SearchMatch } from '../engine/types'

const useStyles = makeStyles({
  rect: {
    position: 'absolute',
    pointerEvents: 'none',
    backgroundColor: 'rgba(255, 213, 0, 0.45)',
    mixBlendMode: 'multiply',
    borderRadius: '2px'
  },
  current: {
    backgroundColor: 'rgba(255, 140, 0, 0.6)',
    outline: '2px solid rgba(214, 90, 0, 0.9)'
  }
})

export interface PageMatch {
  /** Index of the match in the document-wide list. */
  index: number
  match: SearchMatch
}

interface SearchHighlightsProps {
  matches: PageMatch[]
  currentIndex: number
  /** CSS pixels per PDF point. */
  scale: number
}

export function SearchHighlights({ matches, currentIndex, scale }: SearchHighlightsProps): React.JSX.Element {
  const styles = useStyles()
  return (
    <>
      {matches.flatMap(({ index, match }) =>
        match.rects.map((rect, part) => (
          <div
            key={`${index}:${part}`}
            className={mergeClasses(styles.rect, index === currentIndex && styles.current)}
            style={{
              left: rect.x * scale,
              top: rect.y * scale,
              width: rect.width * scale,
              height: rect.height * scale
            }}
          />
        ))
      )}
    </>
  )
}
