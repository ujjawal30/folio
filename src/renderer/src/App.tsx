import { useEffect, useState } from 'react'
import { FluentProvider, makeStyles, Text, tokens } from '@fluentui/react-components'
import { ArrowDownload48Regular } from '@fluentui/react-icons'
import { HomePage } from './home/HomePage'
import { PreferencesDialog } from './shell/PreferencesDialog'
import { useWindowSync } from './store/frame'
import { AllToolsPage } from './tools/AllToolsPage'
import { ToolPageHost } from './tools/ToolPageHost'
import { NoticeStack } from './shell/NoticeStack'
import { DocumentProperties } from './shell/DocumentProperties'
import { PageDialogs } from './shell/PageDialogs'
import { AdvancedDialogs } from './shell/AdvancedDialogs'
import { ScanDialog } from './shell/ScanDialogs'
import { deleteSelectedWidgets, selectedWidgets, selectWidget, useFormAuthor } from './store/formauthor'
import { useImageEdit } from './store/imageedit'
import { clearObjectSelection, useObjectEdit } from './store/objectedit'
import { SignatureDialog } from './shell/SignatureDialog'
import { UnsavedDialog } from './shell/UnsavedDialog'
import {
  confirmDiscard,
  deleteAnnotation,
  dirtyTabs,
  redo,
  requestCloseActiveTab,
  saveDocument,
  undo
} from './store/edits'
import { useMarkup } from './store/markup'
import { PasswordDialog } from './shell/PasswordDialog'
import { TitleBar } from './shell/TitleBar'
import {
  closeSearch,
  cycleTab,
  openFileDialog,
  openPaths,
  openSearch,
  setZoom,
  setZoomMode,
  showProperties,
  stepMatch,
  zoomBy
} from './store/actions'
import { HOME_TAB_ID, useWorkspace } from './store/workspace'
import { useAppearanceSync, useFluentTheme } from './theme/appearance'
import { runCommand } from './commands/registry'
import { DocumentView } from './viewer/DocumentView'

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    backgroundColor: 'transparent'
  },
  content: { position: 'relative', flex: 1, minHeight: 0 },
  layer: { position: 'absolute', inset: 0 },
  hidden: { visibility: 'hidden', pointerEvents: 'none' },
  dropOverlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 900,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingVerticalM,
    backgroundColor: 'color-mix(in srgb, var(--colorNeutralBackground1) 85%, transparent)',
    border: `3px dashed ${tokens.colorBrandStroke1}`,
    pointerEvents: 'none'
  }
})

function useFileOpening(): void {
  useEffect(() => {
    const api = window.api
    api.getRecents().then((recents) => useWorkspace.getState().setRecents(recents))
    const unsubscribe = api.onOpenFiles((paths) => void openPaths(paths))
    api.takePendingOpen().then((paths) => void openPaths(paths))
    return unsubscribe
  }, [])
}

/** Keeps the main process informed about unsaved changes and answers its close requests. */
function useUnsavedChanges(): void {
  useEffect(() => {
    let last = false
    const unsubscribe = useMarkup.subscribe((state) => {
      const dirty = Object.values(state.docs).some((doc) => doc.dirty)
      if (dirty !== last) {
        last = dirty
        window.api.setDirty(dirty)
      }
    })
    const stopListening = window.api.onCloseRequested(() => {
      void confirmDiscard(dirtyTabs()).then((ok) => {
        if (ok) window.api.closeNow()
      })
    })
    return () => {
      unsubscribe()
      stopListening()
    }
  }, [])
}

/** Drops the selection of an annotation, picture or form field in a tab. True if there was one. */
function clearSelection(tabId: string): boolean {
  let cleared = false
  const doc = useMarkup.getState().docs[tabId]
  if (doc?.selectedId) {
    useMarkup.getState().patch(tabId, { selectedId: null })
    cleared = true
  }
  if (useImageEdit.getState().selected?.tabId === tabId) {
    useImageEdit.setState({ selected: null })
    cleared = true
  }
  if (useObjectEdit.getState().selection?.tabId === tabId) {
    clearObjectSelection()
    cleared = true
  }
  const field = useFormAuthor.getState().selected
  if (field && field.tabId === tabId) {
    selectWidget(tabId, field.page, null)
    cleared = true
  }
  return cleared
}

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const { activeTabId, views } = useWorkspace.getState()
      const inDocument = !!useWorkspace.getState().documents[activeTabId]

      if (inDocument && !event.ctrlKey && !event.altKey) {
        if (event.key === 'F11') {
          event.preventDefault()
          runCommand('view.fullScreen')
        } else if (event.key === 'Escape' && views[activeTabId]?.areaTool) {
          useWorkspace.getState().patchView(activeTabId, { areaTool: null })
        } else if (event.key === 'Escape' && views[activeTabId]?.readMode) {
          useWorkspace.getState().patchView(activeTabId, { readMode: false })
        } else if (event.key === 'F3') {
          event.preventDefault()
          stepMatch(activeTabId, event.shiftKey ? -1 : 1)
        } else if (event.key === 'Escape' && views[activeTabId]?.search.open) {
          closeSearch(activeTabId)
        } else if (event.key === 'Escape' && views[activeTabId]?.tool !== 'select' && !isTypingTarget(event.target)) {
          useWorkspace.getState().patchView(activeTabId, { tool: 'select' })
        } else if (event.key === 'Escape' && !isTypingTarget(event.target) && clearSelection(activeTabId)) {
          // Esc puts away whatever is selected: an annotation, a picture or a form field.
        } else if ((event.key === 'Delete' || event.key === 'Backspace') && !isTypingTarget(event.target)) {
          if (views[activeTabId]?.mode === 'form' && selectedWidgets(activeTabId)) {
            event.preventDefault()
            void deleteSelectedWidgets(activeTabId)
            return
          }
          const doc = useMarkup.getState().docs[activeTabId]
          const annotation = doc?.selectedId
            ? Object.values(doc.pages)
                .flatMap((page) => page.annotations)
                .find((a) => a.id === doc.selectedId)
            : undefined
          if (annotation && !doc?.editingId) {
            event.preventDefault()
            void deleteAnnotation(activeTabId, annotation.pageIndex, annotation)
          }
        }
        return
      }
      if (!event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      let handled = true

      if (key === 'o') void openFileDialog()
      else if (inDocument && key === 'f') openSearch(activeTabId)
      else if (inDocument && key === 'd') showProperties(activeTabId)
      else if (inDocument && key === 'g') stepMatch(activeTabId, event.shiftKey ? -1 : 1)
      else if (inDocument && key === 'p') runCommand('file.print')
      else if (key === 'w') requestCloseActiveTab()
      else if (key === 'k') runCommand('file.preferences')
      else if (key === 'q') runCommand('file.quit')
      else if (key === 's' && inDocument) void saveDocument(activeTabId, event.shiftKey)
      else if (key === 'z' && inDocument && !isTypingTarget(event.target)) void (event.shiftKey ? redo(activeTabId) : undo(activeTabId))
      else if (key === 'y' && inDocument && !isTypingTarget(event.target)) void redo(activeTabId)
      else if (key === 'tab') cycleTab(event.shiftKey ? -1 : 1)
      else if (key === 'pagedown') cycleTab(1)
      else if (key === 'pageup') cycleTab(-1)
      else if (inDocument && (key === '=' || key === '+')) zoomBy(activeTabId, 1)
      else if (inDocument && key === '-') zoomBy(activeTabId, -1)
      else if (inDocument && key === '0') setZoomMode(activeTabId, 'fit-page')
      else if (inDocument && key === '1') setZoom(activeTabId, 1)
      else if (inDocument && key === '2') setZoomMode(activeTabId, 'fit-width')
      else handled = false

      if (handled) event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

function useDropZone(): boolean {
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') ?? false
    const onEnter = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      depth++
      setDragging(true)
    }
    const onLeave = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onOver = (event: DragEvent): void => {
      if (hasFiles(event)) event.preventDefault()
    }
    const onDrop = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDragging(false)
      const paths = [...(event.dataTransfer?.files ?? [])]
        .map((file) => window.api.pathForFile(file))
        .filter((path) => path.toLowerCase().endsWith('.pdf'))
      if (paths.length > 0) void openPaths(paths)
      else useWorkspace.getState().notify('warning', 'Only PDF files can be opened.')
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  return dragging
}

export default function App(): React.JSX.Element {
  const styles = useStyles()
  const theme = useFluentTheme()
  useAppearanceSync()
  useWindowSync()
  const tabs = useWorkspace((s) => s.tabs)
  const activeTabId = useWorkspace((s) => s.activeTabId)
  const dragging = useDropZone()
  useFileOpening()
  useShortcuts()
  useUnsavedChanges()

  return (
    // Do not put layout styles (height, display) on FluentProvider itself: Fluent copies its
    // className onto the portal wrapper that holds tooltips, menus and dropdown lists, and a
    // full-height wrapper would cover the whole window and steal the pointer.
    <FluentProvider theme={theme} style={{ backgroundColor: 'transparent' }}>
      <div className={styles.root} style={{ backgroundColor: tokens.colorNeutralBackground3 }}>
        <TitleBar />
        <main className={styles.content}>
          {tabs.map((tab) => (
            // Every tab stays mounted (hidden) so scroll position and zoom survive switching tabs.
            <div
              key={tab.id}
              className={`${styles.layer} ${tab.id === activeTabId ? '' : styles.hidden}`}
              aria-hidden={tab.id !== activeTabId}
            >
              {tab.kind === 'home' ? (
                <HomePage />
              ) : tab.kind === 'tools' ? (
                <AllToolsPage tabId={tab.id} />
              ) : tab.kind === 'toolpage' ? (
                <ToolPageHost tabId={tab.id} />
              ) : (
                <DocumentView tabId={tab.id} />
              )}
            </div>
          ))}
        </main>
        {dragging && (
          <div className={styles.dropOverlay}>
            <ArrowDownload48Regular />
            <Text size={500}>Drop PDF files to open them</Text>
          </div>
        )}
        <NoticeStack />
        <PasswordDialog />
        <PreferencesDialog />
        <DocumentProperties />
        <UnsavedDialog />
        <SignatureDialog />
        <PageDialogs />
        <ScanDialog />
        <AdvancedDialogs />
      </div>
    </FluentProvider>
  )
}
