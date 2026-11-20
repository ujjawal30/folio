/**
 * Matching for the command palette. A query is split into words and every word must match somewhere in the text.
 * A word scores best at the start of the text, then at the start of a word, then anywhere inside, then as letters in
 * order when they sit close together ("ptct" finds "Protect"). Shorter texts score a little higher, so "Save" beats "Save as other".
 */

const norm = (text: string): string => text.toLowerCase()

/** The score of one word against a text: 0 when it does not match. */
function scoreWord(text: string, word: string): number {
  const at = text.indexOf(word)
  if (at === 0) return 100
  if (at > 0) {
    const before = text[at - 1]
    if (before === ' ' || before === '-' || before === '/' || before === '\\' || before === '.' || before === '(') return 80
    return 60
  }
  // Letters in order, as close together as they can be.
  let from = 0
  let first = -1
  let last = -1
  for (const letter of word) {
    const found = text.indexOf(letter, from)
    if (found < 0) return 0
    if (first < 0) first = found
    last = found
    from = found + 1
  }
  const span = last - first + 1
  // Letters scattered across a long text are not a match.
  return word.length >= 3 && span <= word.length + 3 ? Math.max(5, 40 - (span - word.length)) : 0
}

/** The score of a query against one text; 0 means no match. An empty query matches everything with a score of 1. */
export function scoreText(text: string, query: string): number {
  const words = norm(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return 1
  const haystack = norm(text)
  let total = 0
  for (const word of words) {
    const score = scoreWord(haystack, word)
    if (score === 0) return 0
    total += score
  }
  // A short text that matches is a better answer than a long one.
  return total - Math.min(20, haystack.length / 6)
}

/** The best score over several texts (a label and a description, say). */
export function scoreAny(texts: (string | undefined)[], query: string): number {
  let best = 0
  for (const text of texts) {
    if (!text) continue
    best = Math.max(best, scoreText(text, query))
  }
  return best
}
