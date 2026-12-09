import { useState } from 'react'
import { Badge, Button, Checkbox, Field, makeStyles, mergeClasses, ProgressBar, Radio, RadioGroup, Select, Spinner, Switch, Text, tokens } from '@fluentui/react-components'
import {
  Apps20Regular,
  ArrowDown16Regular,
  ArrowReset20Regular,
  ArrowUp16Regular,
  Eye20Regular,
  Folder20Regular,
  Info20Regular,
  Keyboard20Regular,
  LockClosed20Regular,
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
  aboutHeader: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalL },
  aboutTitleRow: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  aboutHighlights: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: tokens.spacingHorizontalM,
    marginTop: tokens.spacingVerticalM,
    paddingTop: tokens.spacingVerticalM,
    borderTop: `1px solid ${surfaces.stroke}`
  },
  aboutHighlight: { display: 'flex', alignItems: 'flex-start', gap: tokens.spacingHorizontalS },
  aboutHighlightIcon: { color: tokens.colorBrandForeground1, flexShrink: 0, marginTop: '2px' },
  aboutDetails: {
    display: 'grid',
    gridTemplateColumns: '140px minmax(0, 1fr)',
    rowGap: tokens.spacingVerticalS,
    columnGap: tokens.spacingHorizontalM,
    margin: 0
  },
  aboutTerm: { color: tokens.colorNeutralForeground3 },
  aboutValue: { margin: 0, color: tokens.colorNeutralForeground1 },
  logo: { width: '64px', height: '64px', objectFit: 'contain', flexShrink: 0 },
  compact: { padding: tokens.spacingHorizontalL },
  bad: { color: tokens.colorStatusDangerForeground1 }
})

const UNIT_NAMES: Record<PageUnit, string> = { in: 'Inches', cm: 'Centimeters', mm: 'Millimeters', pt: 'Points' }

const TITLES: Record<SettingsSection, { title: string; blurb: string }> = {
  appearance: { title: 'Appearance', blurb: 'Choose how Folio looks. Changes apply immediately.' },
  viewing: { title: 'Viewing', blurb: 'Choose how documents open. Changes apply to documents you open from now on.' },
  units: { title: 'Units', blurb: 'Used to show page sizes and for the page side of the Measure scale.' },
  tools: { title: 'Tools', blurb: `Choose up to ${MAX_QUICK_ACTIONS} tools to show as quick tasks on Home.` },
  files: { title: 'Files', blurb: 'Manage startup behavior and your recent files list.' },
  shortcuts: { title: 'Shortcuts', blurb: 'Change the keyboard shortcut for any command. Select Change, then press the keys you want.' },
  trust: { title: 'Trust and signatures', blurb: 'Choose which signers Folio trusts when it checks signatures.' },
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
          <Radio value="system" label="Match Windows" />
          <Radio value="light" label="Light" />
          <Radio value="dark" label="Dark" />
        </RadioGroup>
      </div>
      <div className={styles.group}>
        <Text weight="semibold">Accent color</Text>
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
                Match Windows accent color
              </span>
            }
          />
        </RadioGroup>
      </div>
      <div className={styles.group}>
        <Switch checked={density === 'compact'} onChange={(_event, data) => setDensity(data.checked ? 'compact' : 'comfortable')} label="Compact spacing" />
        <Text size={200} className={styles.muted}>
          Smaller controls and tighter lists to fit more on screen.
        </Text>
        <Switch checked={reduceMotion} onChange={(_event, data) => change({ reduceMotion: data.checked })} label="Reduce motion" />
        <Text size={200} className={styles.muted}>
          Turns off animations. Folio already follows your Windows setting, and this overrides it.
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
          <option value="fit-width">Fit width</option>
          <option value="fit-page">Fit page</option>
          <option value="actual">Actual size</option>
        </Select>
      </Field>
      <Field label="Page view">
        <Select value={settings.defaultLayout} onChange={(_event, data) => change({ defaultLayout: data.value as 'single' | 'two' })}>
          <option value="single">Single page</option>
          <option value="two">Two pages side by side</option>
        </Select>
      </Field>
      <Checkbox checked={settings.showSizeBadge} onChange={(_event, data) => change({ showSizeBadge: data.checked === true })} label="Show page size in the status bar" />
    </div>
  )
}

function Units(): React.JSX.Element {
  const units = useSettings((s) => s.settings.units)
  const change = useSettings((s) => s.set)
  return (
    <Field label="Measurement units">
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
          <Button size="small" appearance="subtle" aria-label={`Remove ${tool.title} from Home`} onClick={() => toggle(tool.id)}>
            Remove
          </Button>
        </div>
      ))}
      {chosen.length === 0 && <Text className={styles.muted}>No quick tasks chosen. Home won’t show any.</Text>}
      {full && <Text size={200}>Home can show up to {MAX_QUICK_ACTIONS}. Remove one to add another.</Text>}
      <Text weight="semibold" style={{ marginTop: tokens.spacingVerticalS }}>
        Add a tool
      </Text>
      {others.map((tool) => (
        <div key={tool.id} className={styles.toolRow} data-other={tool.id}>
          <Text className={styles.toolName}>{tool.title}</Text>
          <Button size="small" appearance="subtle" aria-label={`Add ${tool.title} to Home`} onClick={() => setFull(!toggle(tool.id))}>
            Add
          </Button>
        </div>
      ))}
      <div>
        <Button size="small" onClick={reset}>
          Reset to default tools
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
      <Checkbox checked={restore} onChange={(_event, data) => change({ restoreSession: data.checked === true })} label="Reopen documents when Folio starts" />
      <div>
        <Text weight="semibold" block>
          Recent files
        </Text>
        <Text size={200} className={styles.muted} block>
          {recents.length} recent {recents.length === 1 ? 'file' : 'files'} ({recents.length - clearable} starred). Clearing keeps starred files.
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
        This removes {clearable} recent {clearable === 1 ? 'file' : 'files'} and their previews from the list. Your files aren’t deleted, and starred files stay.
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
      ? (status.message ?? 'Updates aren’t available in this installation.')
      : status.phase === 'checking'
        ? 'Checking for updates…'
        : status.phase === 'downloading'
          ? `Downloading Folio ${status.version ?? ''}… ${status.percent ?? 0}%`
          : status.phase === 'ready'
            ? `Folio ${status.version ?? ''} is ready to install.`
            : status.phase === 'error'
              ? (status.message ?? 'Couldn’t check for updates. Check your internet connection and try again.')
              : status.upToDate
                ? `Folio is up to date.${status.checkedAt ? ` Checked ${formatSince(status.checkedAt)}.` : ''}`
                : status.autoCheck
                  ? 'Folio checks for updates each time it starts.'
                  : 'Automatic update checks are off.'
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
        label="Check for updates when Folio starts"
      />
    </div>
  )
}

function About(): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.stack}>
      <Card padded>
        <div className={styles.aboutHeader}>
          <img src={appLogo} alt="" className={styles.logo} />
          <div>
            <div className={styles.aboutTitleRow}>
              <Text size={600} weight="semibold">
                Folio
              </Text>
              {window.api.appVersion && (
                <Badge shape="rounded" appearance="tint" color="brand">
                  Version {window.api.appVersion}
                </Badge>
              )}
            </div>
            <Text className={styles.muted} block style={{ marginTop: tokens.spacingVerticalXXS }}>
              View, edit, fill, sign and redact PDF files on Windows.
            </Text>
          </div>
        </div>
        <div className={styles.aboutHighlights}>
          <div className={styles.aboutHighlight}>
            <ShieldCheckmark20Regular className={styles.aboutHighlightIcon} />
            <div>
              <Text size={300} weight="semibold" block>
                Private by design
              </Text>
              <Text size={200} className={styles.muted}>
                Your PDFs stay on this PC and aren’t uploaded anywhere.
              </Text>
            </div>
          </div>
          <div className={styles.aboutHighlight}>
            <LockClosed20Regular className={styles.aboutHighlightIcon} />
            <div>
              <Text size={300} weight="semibold" block>
                Built for Windows
              </Text>
              <Text size={200} className={styles.muted}>
                Everything from reading to digital signing runs locally on your PC.
              </Text>
            </div>
          </div>
        </div>
      </Card>
      <Card padded>
        <div className={styles.group}>
          <Text size={400} weight="semibold">
            Updates
          </Text>
          <UpdatesGroup />
        </div>
      </Card>
      <Card padded>
        <div className={styles.group}>
          <Text size={400} weight="semibold">
            Details
          </Text>
          <dl className={styles.aboutDetails}>
            <dt className={styles.aboutTerm}>
              <Text size={300}>Version</Text>
            </dt>
            <dd className={styles.aboutValue}>
              <Text size={300}>{window.api.appVersion || 'Unknown'}</Text>
            </dd>
            <dt className={styles.aboutTerm}>
              <Text size={300}>Platform</Text>
            </dt>
            <dd className={styles.aboutValue}>
              <Text size={300}>Windows</Text>
            </dd>
            <dt className={styles.aboutTerm}>
              <Text size={300}>Author</Text>
            </dt>
            <dd className={styles.aboutValue}>
              <Text size={300}>Ujjawal Gupta</Text>
            </dd>
            <dt className={styles.aboutTerm}>
              <Text size={300}>License</Text>
            </dt>
            <dd className={styles.aboutValue}>
              <Text size={300}>MIT License</Text>
            </dd>
          </dl>
        </div>
      </Card>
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
  const [confirmingReset, setConfirmingReset] = useState(false)
  const settingsTabId = useWorkspace((s) => tabId ?? s.tabs.find((tab) => tab.kind === 'settings')?.id)
  const Body = SECTION_BODY[section]
  const head = TITLES[section]
  return (
    <div className={styles.page} data-frame="settings">
      <PageHeader
        icon={<Settings24Regular />}
        title="Settings"
        description="Appearance, viewing, shortcuts and more"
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
              onClick={() => setConfirmingReset(true)}
              title="Restores viewing, units, shortcut and motion settings to their defaults. Theme and window layout stay as they are."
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
      <Sheet
        open={confirmingReset}
        onClose={() => setConfirmingReset(false)}
        title="Reset settings?"
        size="sm"
        actions={
          <>
            <Button
              appearance="primary"
              onClick={() => {
                setConfirmingReset(false)
                reset()
              }}
            >
              Reset
            </Button>
            <Button onClick={() => setConfirmingReset(false)}>Cancel</Button>
          </>
        }
      >
        This restores viewing, units, shortcut and motion settings to their defaults. Your theme and window layout stay as they are.
      </Sheet>
    </div>
  )
}
