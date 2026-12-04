import { useState } from 'react'
import { Button, Checkbox, Field, makeStyles, mergeClasses, ProgressBar, Radio, RadioGroup, Select, Spinner, Switch, Text, tokens } from '@fluentui/react-components'
import {
  Apps20Regular,
  ArrowDown16Regular,
  ArrowReset20Regular,
  ArrowUp16Regular,
  Eye20Regular,
  Folder20Regular,
  Info20Regular,
  Keyboard20Regular,
  PaintBrush20Regular,
  Ruler20Regular,
  Settings24Regular,
  ShieldCheckmark20Regular
} from '@fluentui/react-icons'
import appLogo from '@assets/folio.targetsize-256.png'
import type { AccentSource, ThemeSource } from '@shared/ipc'
import { toolById, visibleTools } from '@shared/tools'
import { formatSince } from '../home/format'
import { checkForUpdatesNow, openUpdateSheet, setAutoUpdate, useUpdates } from '../store/updates'
import { PAGE_UNITS, useMeasure, type PageUnit } from '../store/measure'
import { MAX_QUICK_ACTIONS, useQuickActions } from '../store/quickActions'
import { SETTINGS_SECTIONS, useSettings, useSettingsPage, type DefaultZoom, type SettingsSection } from '../store/preferences'
import { requestCloseTab } from '../store/edits'
import { useWorkspace } from '../store/workspace'
import { TrustedCertificates } from '../shell/AdvancedDialogs'
import { chooseAccentSource, chooseThemeSource, useAppearance } from '../theme/appearance'
import { FOLIO_ACCENT } from '../theme/brand'
import { surfaces } from '../theme/surfaces'
import { motion, radius, useDensity } from '../theme/tokens'
import { Card, PageHeader, Sheet } from '../ui/index'
import { ShortcutsSection } from './ShortcutsSection'

const useStyles = makeStyles({
  page: { height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: surfaces.canvas, minHeight: 0 },
  workspace: { flex: 1, minHeight: 0, display: 'flex' },
  nav: {
    width: '240px',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalS}`,
    borderRight: `1px solid ${surfaces.stroke}`,
    overflowY: 'auto'
  },
  navList: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS
  },
  navItem: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    width: '100%',
    minHeight: '36px',
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
    boxSizing: 'border-box',
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightRegular,
    textAlign: 'left',
    cursor: 'pointer',
    transitionProperty: 'background-color, color',
    transitionDuration: motion.fast,
    ':hover': { backgroundColor: surfaces.hover },
    ':active': { backgroundColor: surfaces.pressed },
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}`, outlineOffset: '-2px' }
  },
  navActive: {
    backgroundColor: surfaces.selected,
    '::before': {
      content: '""',
      position: 'absolute',
      left: 0,
      top: '50%',
      transform: 'translateY(-50%)',
      width: '3px',
      height: '16px',
      borderRadius: radius.pill,
      backgroundColor: tokens.colorBrandForeground1
    }
  },
  navIcon: {
    display: 'inline-grid',
    placeItems: 'center',
    width: '20px',
    height: '20px',
    flexShrink: 0
  },
  navLabel: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  navFooter: {
    marginTop: 'auto',
    paddingTop: tokens.spacingVerticalS,
    borderTop: `1px solid ${surfaces.stroke}`
  },
  body: { flex: 1, minWidth: 0, overflowY: 'auto', padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXXL}` },
  column: { maxWidth: '760px', display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL },
  group: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  stack: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXL },
  muted: { color: tokens.colorNeutralForeground3 },
  accent: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, color: tokens.colorNeutralForeground3 },
  swatch: { width: '16px', height: '16px', borderRadius: tokens.borderRadiusCircular, border: `1px solid ${tokens.colorNeutralStroke1}` },
  toolRow: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, minHeight: '36px' },
  toolName: { flex: 1, minWidth: 0 },
  about: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXL },
  logo: { width: '72px', height: '72px', objectFit: 'contain' },
  compact: { padding: tokens.spacingHorizontalL },
  bad: { color: tokens.colorStatusDangerForeground1 }
})

const UNIT_NAMES: Record<PageUnit, string> = { in: 'Inches', cm: 'Centimetres', mm: 'Millimetres', pt: 'Points' }

const TITLES: Record<SettingsSection, { title: string; blurb: string }> = {
  appearance: { title: 'Appearance', blurb: 'How the window looks. Changes apply at once.' },
  viewing: { title: 'Viewing', blurb: 'How a document opens. These apply to documents opened from now on.' },
  units: { title: 'Units', blurb: 'Used for the page size on the page area and as the page side of the Measure scale.' },
  tools: { title: 'Tools', blurb: 'The quick tasks on the Home page: up to four, in the order shown.' },
  files: { title: 'Files', blurb: 'What Folio remembers between sessions.' },
  shortcuts: { title: 'Shortcuts', blurb: 'Change the keys of a command. Press the keys you want after choosing Change.' },
  trust: { title: 'Trust and signatures', blurb: 'Which signers count as trusted when a signature is checked.' },
  about: { title: 'About Folio', blurb: '' }
}

function Appearance(): React.JSX.Element {
  const styles = useStyles()
  const appearance = useAppearance((s) => s.appearance)
  const density = useDensity((s) => s.density)
  const setDensity = useDensity((s) => s.set)
  const reduceMotion = useSettings((s) => s.settings.reduceMotion)
  const change = useSettings((s) => s.set)
  return (
    <div className={styles.stack}>
      <div className={styles.group}>
        <Text weight="semibold">Theme</Text>
        <RadioGroup value={appearance.themeSource} onChange={(_event, data) => void chooseThemeSource(data.value as ThemeSource)}>
          <Radio value="system" label="Use my Windows setting" />
          <Radio value="light" label="Light" />
          <Radio value="dark" label="Dark" />
        </RadioGroup>
      </div>
      <div className={styles.group}>
        <Text weight="semibold">Accent colour</Text>
        <RadioGroup value={appearance.accentSource} onChange={(_event, data) => void chooseAccentSource(data.value as AccentSource)}>
          <Radio
            value="folio"
            label={
              <span className={styles.accent}>
                <span className={styles.swatch} style={{ backgroundColor: FOLIO_ACCENT }} />
                Folio orange
              </span>
            }
          />
          <Radio
            value="system"
            label={
              <span className={styles.accent}>
                <span className={styles.swatch} style={{ backgroundColor: appearance.accent }} />
                Use my Windows accent colour
              </span>
            }
          />
        </RadioGroup>
      </div>
      <div className={styles.group}>
        <Switch checked={density === 'compact'} onChange={(_event, data) => setDensity(data.checked ? 'compact' : 'comfortable')} label="Compact spacing" />
        <Text size={200} className={styles.muted}>
          Smaller controls and tighter lists, to fit more on the screen.
        </Text>
        <Switch checked={reduceMotion} onChange={(_event, data) => change({ reduceMotion: data.checked })} label="Reduce motion" />
        <Text size={200} className={styles.muted}>
          No animations. Folio already follows the Windows setting; this turns them off whatever it says.
        </Text>
      </div>
    </div>
  )
}

function Viewing(): React.JSX.Element {
  const styles = useStyles()
  const settings = useSettings((s) => s.settings)
  const change = useSettings((s) => s.set)
  return (
    <div className={styles.group}>
      <Field label="Zoom">
        <Select value={settings.defaultZoom} onChange={(_event, data) => change({ defaultZoom: data.value as DefaultZoom })}>
          <option value="fit-width">Fit to width</option>
          <option value="fit-page">Zoom to page level</option>
          <option value="actual">Actual size</option>
        </Select>
      </Field>
      <Field label="Page view">
        <Select value={settings.defaultLayout} onChange={(_event, data) => change({ defaultLayout: data.value as 'single' | 'two' })}>
          <option value="single">Single page</option>
          <option value="two">Two pages side by side</option>
        </Select>
      </Field>
      <Checkbox checked={settings.showSizeBadge} onChange={(_event, data) => change({ showSizeBadge: data.checked === true })} label="Show the page size in the status bar" />
    </div>
  )
}

function Units(): React.JSX.Element {
  const units = useSettings((s) => s.settings.units)
  const change = useSettings((s) => s.set)
  return (
    <Field label="Page sizes and measuring">
      <Select
        value={units}
        onChange={(_event, data) => {
          const next = data.value as PageUnit
          change({ units: next })
          useMeasure.getState().setScale({ pageUnit: next })
        }}
      >
        {PAGE_UNITS.map((unit) => (
          <option key={unit} value={unit}>
            {UNIT_NAMES[unit]}
          </option>
        ))}
      </Select>
    </Field>
  )
}

/** The quick tasks of the Home page: the chosen ones in order (with move keys), then every other tool to add. */
function ToolsSection(): React.JSX.Element {
  const styles = useStyles()
  const ids = useQuickActions((s) => s.ids)
  const toggle = useQuickActions((s) => s.toggle)
  const move = useQuickActions((s) => s.move)
  const reset = useQuickActions((s) => s.reset)
  const [full, setFull] = useState(false)
  const chosen = ids.map((id) => toolById(id)).filter((tool) => !!tool)
  const others = visibleTools().filter((tool) => !ids.includes(tool.id))
  return (
    <div className={styles.group} data-setting="quick-tasks">
      <Text weight="semibold">
        Shown on Home ({chosen.length} of {MAX_QUICK_ACTIONS})
      </Text>
      {chosen.map((tool, index) => (
        <div key={tool.id} className={styles.toolRow} data-quick={tool.id}>
          <Text className={styles.toolName}>{tool.title}</Text>
          <Button size="small" appearance="subtle" icon={<ArrowUp16Regular />} disabled={index === 0} aria-label={`Move ${tool.title} up`} onClick={() => move(tool.id, -1)} />
          <Button size="small" appearance="subtle" icon={<ArrowDown16Regular />} disabled={index === chosen.length - 1} aria-label={`Move ${tool.title} down`} onClick={() => move(tool.id, 1)} />
          <Button size="small" appearance="subtle" onClick={() => toggle(tool.id)}>
            Remove
          </Button>
        </div>
      ))}
      {chosen.length === 0 && <Text className={styles.muted}>Nothing chosen: Home shows no quick tasks.</Text>}
      {full && <Text size={200}>Home shows {MAX_QUICK_ACTIONS} at most. Remove one to add another.</Text>}
      <Text weight="semibold" style={{ marginTop: tokens.spacingVerticalS }}>
        Add a tool
      </Text>
      {others.map((tool) => (
        <div key={tool.id} className={styles.toolRow} data-other={tool.id}>
          <Text className={styles.toolName}>{tool.title}</Text>
          <Button size="small" appearance="subtle" onClick={() => setFull(!toggle(tool.id))}>
            Add
          </Button>
        </div>
      ))}
      <div>
        <Button size="small" onClick={reset}>
          Reset to the usual three
        </Button>
      </div>
    </div>
  )
}

function Files(): React.JSX.Element {
  const styles = useStyles()
  const restore = useSettings((s) => s.settings.restoreSession)
  const change = useSettings((s) => s.set)
  const recents = useWorkspace((s) => s.recents)
  const setRecents = useWorkspace((s) => s.setRecents)
  const [confirming, setConfirming] = useState(false)
  const clearable = recents.filter((recent) => !recent.pinned).length
  return (
    <div className={styles.group}>
      <Checkbox checked={restore} onChange={(_event, data) => change({ restoreSession: data.checked === true })} label="Reopen my documents when Folio starts" />
      <div>
        <Text weight="semibold" block>
          Recent files
        </Text>
        <Text size={200} className={styles.muted} block>
          {recents.length} remembered, {recents.length - clearable} of them starred. Clearing keeps the starred ones.
        </Text>
        <Button style={{ marginTop: tokens.spacingVerticalS }} disabled={clearable === 0} onClick={() => setConfirming(true)}>
          Clear recent files…
        </Button>
      </div>
      <Sheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Clear recent files?"
        size="sm"
        actions={
          <>
            <Button
              appearance="primary"
              onClick={async () => {
                setConfirming(false)
                setRecents(await window.api.clearRecents())
              }}
            >
              Clear
            </Button>
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
          </>
        }
      >
        {clearable} recent {clearable === 1 ? 'file' : 'files'} will be forgotten, with their previews. The files themselves are not touched, and starred files stay.
      </Sheet>
    </div>
  )
}

/** What the updater is doing, in a sentence, with the control that fits ("Check", or "Restart" once it is downloaded). */
function UpdatesGroup(): React.JSX.Element {
  const styles = useStyles()
  const status = useUpdates((s) => s.status)
  if (!status) return <div className={styles.group} />
  const busy = status.phase === 'checking' || status.phase === 'downloading'
  const line =
    status.phase === 'unavailable'
      ? (status.message ?? 'Updates are not available here.')
      : status.phase === 'checking'
        ? 'Checking for updates…'
        : status.phase === 'downloading'
          ? `Downloading Folio ${status.version ?? ''}… ${status.percent ?? 0}%`
          : status.phase === 'ready'
            ? `Folio ${status.version ?? ''} is ready to install.`
            : status.phase === 'error'
              ? (status.message ?? 'The update check failed.')
              : status.upToDate
                ? `Folio is up to date.${status.checkedAt ? ` Checked ${formatSince(status.checkedAt)}.` : ''}`
                : status.autoCheck
                  ? 'Folio looks for updates each time it starts.'
                  : 'Folio does not check for updates by itself.'
  return (
    <div className={styles.group} data-updates data-update-phase={status.phase}>
      <div>
        <Text weight="semibold" block>
          Updates
        </Text>
        <Text size={200} className={mergeClasses(styles.muted, status.phase === 'error' && styles.bad)} block role="status" data-update-status>
          {line}
        </Text>
        {status.phase === 'downloading' && <ProgressBar value={(status.percent ?? 0) / 100} aria-label="Downloading the update" style={{ marginTop: tokens.spacingVerticalS, maxWidth: '320px' }} />}
      </div>
      <div className={styles.toolRow}>
        {status.phase === 'ready' ? (
          <Button appearance="primary" onClick={openUpdateSheet} data-update-open>
            Restart to update…
          </Button>
        ) : (
          <Button disabled={busy || status.phase === 'unavailable'} icon={busy ? <Spinner size="extra-tiny" /> : undefined} onClick={() => void checkForUpdatesNow()} data-update-check>
            Check for updates
          </Button>
        )}
      </div>
      <Checkbox
        checked={status.autoCheck}
        disabled={status.phase === 'unavailable'}
        onChange={(_event, data) => void setAutoUpdate(data.checked === true)}
        label="Look for updates when Folio starts"
      />
    </div>
  )
}

function About(): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.stack}>
      <div className={styles.about}>
        <img src={appLogo} alt="" className={styles.logo} />
        <div>
          <Text size={600} weight="semibold" block>
            Folio
          </Text>
          <Text className={styles.muted} block>
            Version {window.api.appVersion}
          </Text>
          <Text className={styles.muted} block style={{ marginTop: tokens.spacingVerticalS }}>
            A PDF viewer and editor for Windows. Pages are drawn by PDFium; your files stay on this PC.
          </Text>
        </div>
      </div>
      <UpdatesGroup />
    </div>
  )
}

const SECTION_BODY: Record<SettingsSection, () => React.JSX.Element> = {
  appearance: Appearance,
  viewing: Viewing,
  units: Units,
  tools: ToolsSection,
  files: Files,
  shortcuts: ShortcutsSection,
  trust: TrustedCertificates,
  about: About
}

const SECTION_ICONS: Record<SettingsSection, React.ReactElement> = {
  appearance: <PaintBrush20Regular />,
  viewing: <Eye20Regular />,
  units: <Ruler20Regular />,
  tools: <Apps20Regular />,
  files: <Folder20Regular />,
  shortcuts: <Keyboard20Regular />,
  trust: <ShieldCheckmark20Regular />,
  about: <Info20Regular />
}

/**
 * The Settings tab: a consistent page header, a Windows-style navigation sidebar at the left and the chosen section
 * at the right. Settings save the moment they change.
 */
export function SettingsPage({ tabId }: { tabId?: string }): React.JSX.Element {
  const styles = useStyles()
  const section = useSettingsPage((s) => s.section)
  const reset = useSettings((s) => s.reset)
  const settingsTabId = useWorkspace((s) => tabId ?? s.tabs.find((tab) => tab.kind === 'settings')?.id)
  const Body = SECTION_BODY[section]
  const head = TITLES[section]
  return (
    <div className={styles.page} data-frame="settings">
      <PageHeader
        icon={<Settings24Regular />}
        title="Settings"
        description="Appearance, viewing, shortcuts and preferences"
        onClose={settingsTabId ? () => void requestCloseTab(settingsTabId) : undefined}
      />
      <div className={styles.workspace}>
        <nav className={styles.nav} aria-label="Settings sections">
          <div className={styles.navList}>
            {SETTINGS_SECTIONS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                data-section={entry.id}
                aria-current={entry.id === section ? 'page' : undefined}
                className={mergeClasses(styles.navItem, entry.id === section && styles.navActive)}
                onClick={() => useSettingsPage.setState({ section: entry.id })}
              >
                <span className={styles.navIcon} aria-hidden>
                  {SECTION_ICONS[entry.id]}
                </span>
                <span className={styles.navLabel}>{entry.label}</span>
              </button>
            ))}
          </div>
          <div className={styles.navFooter}>
            <button
              type="button"
              className={styles.navItem}
              onClick={reset}
              title="Puts the viewing, units, shortcut and motion settings back (theme and window layout are kept)"
            >
              <span className={styles.navIcon} aria-hidden>
                <ArrowReset20Regular />
              </span>
              <span className={styles.navLabel}>Reset settings</span>
            </button>
          </div>
        </nav>
        <div className={styles.body}>
          <div className={styles.column}>
            <div>
              <Text as="h2" size={700} weight="semibold" block style={{ margin: 0 }}>
                {head.title}
              </Text>
              {head.blurb && (
                <Text className={styles.muted} block style={{ marginTop: tokens.spacingVerticalXXS }}>
                  {head.blurb}
                </Text>
              )}
            </div>
            <Card hero padded className={styles.compact} data-section-body={section}>
              <Body />
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
