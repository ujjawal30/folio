// Start-up marks (read with performance.getEntriesByType('mark')): when this module started and when Home was on screen.
performance.mark('folio:script-start')
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import { getEngine } from './engine/pdfiumEngine'
import * as actions from './store/actions'
import * as frame from './store/frame'
import * as pages from './store/pages'
import * as compare from './store/compare'
import * as compress from './store/compress'
import * as formauthor from './store/formauthor'
import * as measure from './store/measure'
import * as commands from './commands/registry'
import * as outline from './store/outline'
import * as pdfa from './store/pdfa'
import * as signing from './store/signing'
import * as textedit from './store/textedit'
import * as textFonts from './viewer/textFonts'
import * as imageedit from './store/imageedit'
import * as objectedit from './store/objectedit'
import * as content from './store/content'
import * as convert from './store/convert'
import * as exportStore from './store/export'
import * as edits from './store/edits'
import * as fillsign from './store/fillsign'
import * as ocr from './store/ocr'
import * as scan from './store/scan'
import * as redaction from './store/redaction'
import * as security from './store/security'
import { useMarkup } from './store/markup'
import * as signatureStore from './viewer/signatures'
import { useWorkspace } from './store/workspace'
import { initDensity } from './theme/tokens'
import * as menus from './commands/menus'
import * as modes from './commands/modes'
import * as commandIcons from './commands/icons'
import * as sharedTools from '@shared/tools'
import * as annotationFactory from './viewer/annotationFactory'
import * as markupFns from './store/markup'
import * as tabsStore from './store/tabs'
import * as sessionStore from './store/session'
import * as paletteStore from './store/palette'
import * as activityStore from './store/activity'
import * as errorsStore from './store/errors'
import * as preferencesStore from './store/preferences'
import * as shortcutOverrides from './commands/shortcutOverrides'
import * as quickActionsStore from './store/quickActions'
import * as updatesStore from './store/updates'
import * as uiSpecimen from './ui/Specimen'
import * as paletteItems from './palette/items'
import * as paletteShortcuts from './palette/shortcuts'

// Test harness hook: lets automated runs drive the engine and store (FOLIO_TEST=1 only).
if (window.api.testMode) {
  Object.assign(window, { __studio: { engine: getEngine(), workspace: useWorkspace, markup: useMarkup, actions, edits, fillsign, pages, security, redaction, compress, ocr, scan, convert, exportStore, compare, pdfa, signing, textedit, textFonts, imageedit, objectedit, content, formauthor, measure, outline, commands, signatureStore, frame, menus, modes, commandIcons, sharedTools, annotationFactory, markupFns, tabsStore, sessionStore, paletteStore, paletteItems, paletteShortcuts, activityStore, errorsStore, preferencesStore, shortcutOverrides, quickActionsStore, updatesStore, uiSpecimen } })
}

initDensity()

performance.mark('folio:before-render')
// List the installed fonts early, so the text editor can match a PDF's fonts to them the first time a block is clicked.
window.setTimeout(() => void textFonts.fontsReady(), 1500)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
requestAnimationFrame(() => requestAnimationFrame(() => performance.mark('folio:first-frame')))
