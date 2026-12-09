import { create } from 'zustand'
import { getEngine } from '../engine/pdfiumEngine'
import { useWorkspace } from './workspace'

/** Reads the document aloud from the page being read, with the voice Windows provides to the browser. */
interface ReadAloudState {
  /** The tab being read, or null when silent. */
  tabId: string | null
}

export const useReadAloud = create<ReadAloudState>(() => ({ tabId: null }))

let session = 0

export function stopReadAloud(): void {
  session++
  window.speechSynthesis?.cancel()
  useReadAloud.setState({ tabId: null })
}

export async function toggleReadAloud(tabId: string): Promise<void> {
  if (useReadAloud.getState().tabId === tabId) {
    stopReadAloud()
    return
  }
  const synth = window.speechSynthesis
  if (!synth) {
    useWorkspace.getState().notify('warning', 'Read aloud needs a Windows speech voice, and none is installed. Add one in Windows Settings > Time & language > Speech.')
    return
  }
  stopReadAloud()
  const mine = ++session
  useReadAloud.setState({ tabId })
  const info = useWorkspace.getState().documents[tabId]
  if (!info) return

  let spoken = false
  for (let page = useWorkspace.getState().views[tabId]?.currentPage ?? 0; page < info.pageCount; page++) {
    if (session !== mine) return
    const lines = await getEngine().getPageText(info.engineId, page)
    const text = lines
      .map((line) => line.text.trim())
      .filter(Boolean)
      .join(' ')
    if (text === '') continue
    spoken = true
    // Follow along: show the page being read.
    useWorkspace.getState().scrollToPage(tabId, page)
    await new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.onend = () => resolve()
      utterance.onerror = () => resolve()
      synth.speak(utterance)
    })
  }
  if (session !== mine) return
  useReadAloud.setState({ tabId: null })
  if (!spoken) useWorkspace.getState().notify('info', 'There’s no text to read on these pages. For scanned pages, run Recognize text first.')
}
