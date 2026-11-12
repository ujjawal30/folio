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
import * as imageedit from './store/imageedit'
import * as objectedit from './store/objectedit'
import * as content from './store/content'
import * as convert from './store/convert'
import * as exportStore from './store/export'
import * as edits from './store/edits'
import * as ocr from './store/ocr'
import * as scan from './store/scan'
import * as redaction from './store/redaction'
import * as security from './store/security'
import { useMarkup } from './store/markup'
import * as signatureStore from './viewer/signatures'
import { useWorkspace } from './store/workspace'

// Test harness hook: lets automated runs drive the engine and store (FOLIO_TEST=1 only).
if (window.api.testMode) {
  Object.assign(window, { __studio: { engine: getEngine(), workspace: useWorkspace, markup: useMarkup, actions, edits, pages, security, redaction, compress, ocr, scan, convert, exportStore, compare, pdfa, signing, textedit, imageedit, objectedit, content, formauthor, measure, outline, commands, signatureStore, frame } })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
