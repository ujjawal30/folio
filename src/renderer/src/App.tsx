import { useEffect, useState } from 'react'
import { FluentProvider, makeStyles, Text, tokens } from '@fluentui/react-components'
import { ArrowDownload48Regular } from '@fluentui/react-icons'
import { useWindowSync } from './store/frame'
import { NoticeStack } from './shell/NoticeStack'
import { OpeningIndicator } from './shell/OpeningIndicator'
import { DocumentProperties } from './shell/DocumentProperties'
import { Later, lazyNamed } from './shell/lazy'
import { deleteSelectedWidgets, selectedWidgets, selectWidget, useFormAuthor } from './store/formauthor'
import { useImageEdit } from './store/imageedit'
import { clearObjectSelection, useObjectEdit } from './store/objectedit'
import { UnsavedDialog } from './shell/UnsavedDialog'
import { isExternalFileDrag } from './shell/fileDrag'
import { UpdateDialog } from './shell/UpdatePrompt'
import { useUpdateWatching } from './store/updates'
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
import { ErrorSheet } from './shell/ErrorSheet'
import { Shell } from './shell/Shell'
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
import { activateTabNumber } from './store/tabs'
import { openShortcuts } from './store/palette'
import { setWorkbenchByNumber } from './store/workbench'
import { TOOL_HOTKEYS } from './viewer/toolActions'
import { restoreSession, startSessionSaving } from './store/session'
import { useWorkspace } from './store/workspace'
import { useAppearanceSync, useFluentTheme } from './theme/appearance'
import { runCommand } from './commands/registry'
import { handleRebound, startShortcuts } from './commands/shortcutOverrides'
import { useSettings } from './store/preferences'

// Loaded when first shown, so the first paint does not wait for them.
const PageDialogs = lazyNamed(() => import('./shell/PageDialogs'), 'PageDialogs')
const AdvancedDialogs = lazyNamed(() => import('./shell/AdvancedDialogs'), 'AdvancedDialogs')
const ScanDialog = lazyNamed(() => import('./shell/ScanDialogs'), 'ScanDialog')
const SignatureDialog = lazyNamed(() => import('./shell/SignatureDialog'), 'SignatureDialog')
const Specimen = lazyNamed(() => import('./ui/Specimen').then((m) => ({ Specimen: m.Specimen })), 'Specimen')
const CommandPalette = lazyNamed(() => import('./palette/CommandPalette'), 'CommandPalette')
const ShortcutsOverlay = lazyNamed(() => import('./palette/ShortcutsOverlay'), 'ShortcutsOverlay')

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    backgroundColor: 'transparent'
  },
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
    // Reopen last time's documents first, then anything Windows asked this start to open, so that file ends up showing.
    let stopSaving = (): void => {}
    let gone = false
    void restoreSession()
      .then(() => api.takePendingOpen())
      .then((paths) => openPaths(paths))
      .finally(() => {
        if (!gone) stopSaving = startSessionSaving()
      })
    return () => {
      gone = true
      stopSaving()
      unsubscribe()
    }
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
    const stopRebinding = startShortcuts()
    const onKeyDown = (event: KeyboardEvent): void => {
      // Keys the user moved in Settings come first: the new keys run their command and the old ones do nothing.
      if (handleRebound(event)) return
      const { activeTabId, views } = useWorkspace.getState()
      const inDocument = !!useWorkspace.getState().documents[activeTabId]
      const v2Document = inDocument

      // ? shows the shortcuts (anywhere but a box being typed in).
      if (event.key === '?' && !event.ctrlKey && !event.altKey && !isTypingTarget(event.target)) {
        event.preventDefault()
        openShortcuts()
        return
      }

      // Alt+1 to Alt+7 show the nth workbench mode.
      const modeDigit = /^Digit([1-7])$/.exec(event.code)
      if (v2Document && event.altKey && !event.ctrlKey && !event.shiftKey && modeDigit) {
        event.preventDefault()
        setWorkbenchByNumber(activeTabId, Number(modeDigit[1]))
        return
      }

      if (inDocument && !event.ctrlKey && !event.altKey) {
        if (event.key === 'F11') {
          event.preventDefault()
          runCommand('view.fullScreen')
        } else if (v2Document && !event.shiftKey && !event.metaKey && !isTypingTarget(event.target) && TOOL_HOTKEYS[event.key.toLowerCase()]) {
          // V, H, N and T pick Select, Pan, the comment tool and the text comment tool.
          event.preventDefault()
          TOOL_HOTKEYS[event.key.toLowerCase()].run(activeTabId)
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
          // Esc puts the tool away. Redact, Fill & sign, Edit and Measure are each one tool's mode, so the mode ends and its panel goes with it.
          // In Edit, whatever is selected goes first.
          const mode = views[activeTabId]?.mode
          const own = mode === 'redact' || mode === 'fillsign' || mode === 'edit' || mode === 'measure' || mode === 'comment'
          if (!(mode === 'edit' && clearSelection(activeTabId))) useWorkspace.getState().patchView(activeTabId, own ? { mode: 'view', tool: 'select', leftPanel: null, openForm: null } : { tool: 'select' })
        } else if (event.key === 'Escape' && !isTypingTarget(event.target) && clearSelection(activeTabId)) {
          // Esc puts away whatever is selected: an annotation, a picture or a form field.
        } else if (event.key === 'Escape' && !isTypingTarget(event.target) && views[activeTabId]?.leftPanel && (views[activeTabId]?.mode === 'view' || views[activeTabId]?.mode === 'form' || views[activeTabId]?.mode === 'fillsign')) {
          // With nothing armed or selected, Esc puts away the panel page that is open (a form of Edit, Protect, Organize, Convert, Prepare a form).
          // The modes that have a tool of their own (Edit, Measure, Redact, Fill & sign) end with that tool instead.
          useWorkspace.getState().patchView(activeTabId, { leftPanel: null, openForm: null })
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
      // Ctrl+Alt+1 to 9: go to that tab (Home is the first; 9 is the last). Ctrl+1 and Ctrl+2 are zoom in a document.
      const digit = /^Digit([1-9])$/.exec(event.code)
      if (event.ctrlKey && event.altKey && digit) {
        event.preventDefault()
        activateTabNumber(Number(digit[1]))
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
      else if (key === 't') runCommand(event.shiftKey ? 'window.reopenClosedTab' : 'window.newTab')
      else if (key === 'k') runCommand('window.commandPalette')
      else if (key === ',') runCommand('file.preferences')
      else if (key === '/') runCommand('help.shortcuts')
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
    return () => {
      stopRebinding()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])
}

/** Puts the Reduce motion setting on the document element, where `styles.css` reads it. */
function useMotionSetting(): void {
  const reduce = useSettings((s) => s.settings.reduceMotion)
  useEffect(() => {
    if (reduce) document.documentElement.dataset.motion = 'reduce'
    else delete document.documentElement.dataset.motion
  }, [reduce])
}

function useDropZone(): boolean {
  const [dragging, setDragging] = useState(false)
  const [localDrop, setLocalDrop] = useState(false)

  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent): boolean => isExternalFileDrag(event.dataTransfer)
    const inLocalScope = (target: EventTarget | null): boolean =>
      target instanceof Element && !!target.closest('[data-drop-scope="true"]')
    const reset = (): void => {
      depth = 0
      setDragging(false)
      setLocalDrop(false)
    }
    const onEnter = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      depth++
      setDragging(true)
      setLocalDrop(inLocalScope(event.target))
    }
    const onLeave = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) {
        setDragging(false)
        setLocalDrop(false)
      }
    }
    const onOver = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setLocalDrop(inLocalScope(event.target))
    }
    const onDrop = (event: DragEvent): void => {
      if (!hasFiles(event)) return
      event.preventDefault()
      reset()
      const paths = [...(event.dataTransfer?.files ?? [])]
        .map((file) => window.api.pathForFile(file))
        .filter((path) => path.toLowerCase().endsWith('.pdf'))
      if (paths.length > 0) void openPaths(paths)
      else useWorkspace.getState().notify('warning', 'Only PDF files can be opened.')
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    // Capture-phase reset ensures a child drop target that calls stopPropagation() never leaves the overlay stuck.
    window.addEventListener('drop', reset, true)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', reset, true)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  return dragging && !localDrop
}

export default function App(): React.JSX.Element {
  const styles = useStyles()
  const theme = useFluentTheme()
  useAppearanceSync()
  useWindowSync()
  const dragging = useDropZone()
  useFileOpening()
  useShortcuts()
  useMotionSetting()
  useUnsavedChanges()
  useUpdateWatching()

  return (
    // Do not put layout styles (height, display) on FluentProvider itself: Fluent copies its
    // className onto the portal wrapper that holds tooltips, menus and dropdown lists, and a
    // full-height wrapper would cover the whole window and steal the pointer.
    <FluentProvider theme={theme} style={{ backgroundColor: 'transparent' }}>
      <div className={styles.root} style={{ backgroundColor: tokens.colorNeutralBackground3 }}>
        <Shell />
        {dragging && (
          <div className={styles.dropOverlay}>
            <ArrowDownload48Regular />
            <Text size={500}>Drop PDF files to open them</Text>
          </div>
        )}
        <NoticeStack />
        <OpeningIndicator />
        <PasswordDialog />
        <ErrorSheet />
        <Later>
          {window.api.testMode && <Specimen />}
          <CommandPalette />
          <ShortcutsOverlay />
        </Later>
        <DocumentProperties />
        <UnsavedDialog />
        <UpdateDialog />
        <Later>
          <SignatureDialog />
          <PageDialogs />
          <ScanDialog />
          <AdvancedDialogs />
        </Later>
      </div>
    </FluentProvider>
  )
}
