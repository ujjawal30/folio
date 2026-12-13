import { Text, tokens } from '@fluentui/react-components'
import type { PanelFormId, ToolDefinition } from '@shared/tools'
import { useCommandContext } from '../../commands/registry'
import { hasToolIcon, ToolIcon } from '../../tools/toolIcons'
import { entryIcon } from '../modeEntries'
import { FormSection, PanelFrame, PanelHeader } from '../../ui/index'
import type { ToolMode } from '../markupTools'
import { ModeOptions } from './ModeOptions'
import { OrganizePanelOptions } from './OrganizePanel'
import { ToolForm } from './ToolForms'

/** The mode a tool's panel hosts the options of (see MODE_PANEL in the workspace store). */
const MODE_OF_TOOL: Record<string, ToolMode> = { redact: 'redact', measure: 'measure', edit: 'edit', 'prepare-form': 'form', certificates: 'sign' }

/** What the Redact panel is called on each of its pages (see `showRedactPage`). */
const REDACT_TITLES: Record<string, string> = { 'redact-text': 'Select text to mark', 'redact-area': 'Mark an area' }

/** What the Measure panel is called while each measuring tool is armed. */
const MEASURE_TITLES: Record<string, string> = { 'measure-distance': 'Measure distance', 'measure-perimeter': 'Measure perimeter', 'measure-area': 'Measure area' }

/** What a form's panel is called. */
const FORM_TITLES: Record<PanelFormId, string> = {
  'header-footer': 'Header and footer',
  watermark: 'Watermark',
  bates: 'Bates numbering',
  link: 'Link',
  button: 'Button',
  attach: 'Attach file',
  background: 'Background',
  compress: 'Reduce file size',
  stamp: 'Stamps',
  protect: 'Protect with password',
  sanitize: 'Remove hidden information'
}

/** The forms a tool has, and the one it shows when none was asked for: the one marked `open`, or its only one. */
function formsOf(tool: ToolDefinition): { forms: PanelFormId[]; fallback: PanelFormId | null } {
  const items = (tool.panel ?? []).flatMap((section) => section.items).filter((item) => item.form)
  const forms = items.map((item) => item.form!)
  return { forms, fallback: items.find((item) => item.open)?.form ?? (forms.length === 1 ? forms[0] : null) }
}

/**
 * A tool's panel in the Inspector. It shows what is not on the toolbar: the form that was asked for (or the tool's usual one) and
 * the settings of the tool's mode (Redact, Measure, Edit text, signing) and, for Organize pages, the selection. The commands the
 * tool offers are on the toolbar and are not listed again here. `intro` is a panel's own controls (Convert's format list,
 * E-Sign's marks and signatures).
 */
export function ToolPanel({
  tool,
  title,
  onClose,
  intro
}: {
  tool: ToolDefinition
  /** Overrides the tool's name in the header (Convert, E-Sign). */
  title?: string
  onClose?: () => void
  intro?: React.ReactNode
}): React.JSX.Element {
  const ctx = useCommandContext()
  const mode = MODE_OF_TOOL[tool.id]
  const { forms, fallback } = formsOf(tool)
  const asked = ctx.view?.openForm ?? null
  const formAsked = !!asked && forms.includes(asked as PanelFormId)
  // The Edit panel shows a form or what is selected, never both (selecting on the page closes the form; see closeEditForm).
  // Redact shows its page whenever its panel is open, so a page opened from the banner (Review) shows with no tool armed.
  const showMode = !!mode && ctx.hasDocument && (ctx.view?.mode === mode || tool.id === 'redact') && !(tool.id === 'edit' && formAsked)
  const showOrganize = tool.id === 'organize'
  // A panel that is about settings or a selection does not fall back to a form; it shows one only when one was asked for.
  const form = formAsked ? (asked as PanelFormId) : showMode || showOrganize ? null : fallback
  const empty = !intro && !showMode && !showOrganize && !form
  // The Measure panel is named for the measuring tool that is armed (Distance, Perimeter, Area), as the toolbar names it.
  const armedMeasure =
    tool.id === 'measure'
      ? MEASURE_TITLES[ctx.view?.tool ?? '']
      : tool.id === 'redact'
        ? (REDACT_TITLES[ctx.view?.tool ?? ''] ?? (ctx.view?.openForm === 'redact-find' ? 'Find text to mark' : 'Review marks'))
        : undefined

  return (
    <PanelFrame header={<PanelHeader title={form ? FORM_TITLES[form] : (armedMeasure ?? title ?? tool.title)} icon={form ? entryIcon({ kind: 'form', form, label: FORM_TITLES[form] }) : hasToolIcon(tool.id) ? <ToolIcon id={tool.id} /> : undefined} onClose={onClose} />} label={tool.title}>
      {intro}
      {showMode && <ModeOptions tabId={ctx.tabId} mode={mode} />}
      {showOrganize && <OrganizePanelOptions tabId={ctx.tabId} hasDocument={ctx.hasDocument} />}
      {form && ctx.hasDocument && <ToolForm id={form} tabId={ctx.tabId} />}
      {empty && (
        <FormSection last>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
            Choose a tool on the toolbar to see its settings here.
          </Text>
        </FormSection>
      )}
    </PanelFrame>
  )
}
