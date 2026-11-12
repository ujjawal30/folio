import { useEffect } from 'react'
import { Button, Field, Input, makeStyles, mergeClasses, Popover, PopoverSurface, PopoverTrigger, Select, Text, tokens, Tooltip } from '@fluentui/react-components'
import {
  Button20Regular,
  CalendarLtr20Regular,
  CheckboxChecked20Regular,
  ChevronUpDown20Regular,
  Eye20Regular,
  Image20Regular,
  RadioButton20Regular,
  Settings20Regular,
  Signature20Regular,
  TextBulletListSquare20Regular,
  TextField20Regular,
  TextT20Regular
} from '@fluentui/react-icons'
import { arrangeSelected, clearPreview, endPreview, FIELD_FILLS, startPreview, useFormAuthor, type Arrangement } from '../../store/formauthor'
import { useWorkspace } from '../../store/workspace'
import { surfaces } from '../../theme/surfaces'
import type { ToolId } from '../markupTools'
import { ArrangeIcon } from './ArrangeIcons'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 },
  section: { padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}` },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  title: { display: 'block', padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`, color: tokens.colorNeutralForeground3, letterSpacing: '0.04em' },
  item: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    ':active': { backgroundColor: surfaces.pressed }
  },
  on: { backgroundColor: surfaces.selected, color: tokens.colorBrandForeground1, fontWeight: tokens.fontWeightSemibold },
  hint: { display: 'block', padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`, color: tokens.colorNeutralForeground3 },
  footer: {
    position: 'sticky',
    bottom: 0,
    marginTop: 'auto',
    display: 'flex',
    justifyContent: 'center',
    padding: tokens.spacingVerticalM,
    backgroundColor: surfaces.panel,
    borderTop: `1px solid ${surfaces.stroke}`
  },
  arrange: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', rowGap: tokens.spacingVerticalM, columnGap: tokens.spacingHorizontalM, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalM}`, borderBottom: `1px solid ${surfaces.stroke}` },
  group: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  icons: { display: 'grid', gridTemplateColumns: 'repeat(3, max-content)', gap: tokens.spacingHorizontalXS },
  defaults: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, width: '240px' },
  swatches: { display: 'flex', gap: tokens.spacingHorizontalXS, flexWrap: 'wrap' },
  swatch: { width: '20px', height: '20px', padding: 0, borderRadius: tokens.borderRadiusSmall, border: `1px solid ${tokens.colorNeutralStroke1}`, cursor: 'pointer' },
  swatchActive: { outline: `2px solid ${tokens.colorBrandStroke1}`, outlineOffset: '1px' }
})

const COMPONENTS: { id: ToolId; label: string; icon: React.ReactElement }[] = [
  { id: 'form-text', label: 'Text field', icon: <TextField20Regular /> },
  { id: 'form-image', label: 'Image field', icon: <Image20Regular /> },
  { id: 'form-check', label: 'Checkbox', icon: <CheckboxChecked20Regular /> },
  { id: 'form-radio', label: 'Radio button', icon: <RadioButton20Regular /> },
  { id: 'form-combo', label: 'Drop-down list', icon: <ChevronUpDown20Regular /> },
  { id: 'form-list', label: 'List box', icon: <TextBulletListSquare20Regular /> },
  { id: 'form-button', label: 'Button', icon: <Button20Regular /> },
  { id: 'form-date', label: 'Date field', icon: <CalendarLtr20Regular /> },
  { id: 'form-signature', label: 'Digital signature', icon: <Signature20Regular /> }
]

const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 24]

const ARRANGE_GROUPS: { title: string; items: { label: string; icon: React.ReactElement; how: Arrangement; needs?: number }[] }[] = [
  {
    title: 'ALIGN',
    items: [
      { label: 'Align left edges', icon: <ArrangeIcon name="left" />, how: { kind: 'align', edge: 'left' } },
      { label: 'Align horizontal centres', icon: <ArrangeIcon name="hcenter" />, how: { kind: 'align', edge: 'hcenter' } },
      { label: 'Align right edges', icon: <ArrangeIcon name="right" />, how: { kind: 'align', edge: 'right' } },
      { label: 'Align top edges', icon: <ArrangeIcon name="top" />, how: { kind: 'align', edge: 'top' } },
      { label: 'Align vertical centres', icon: <ArrangeIcon name="vcenter" />, how: { kind: 'align', edge: 'vcenter' } },
      { label: 'Align bottom edges', icon: <ArrangeIcon name="bottom" />, how: { kind: 'align', edge: 'bottom' } }
    ]
  },
  {
    title: 'CENTER',
    items: [
      { label: 'Centre on the page horizontally', icon: <ArrangeIcon name="center-h" />, how: { kind: 'center', axis: 'horizontal' } },
      { label: 'Centre on the page vertically', icon: <ArrangeIcon name="center-v" />, how: { kind: 'center', axis: 'vertical' } },
      { label: 'Centre on the page both ways', icon: <ArrangeIcon name="center-both" />, how: { kind: 'center', axis: 'both' } }
    ]
  },
  {
    title: 'MATCH SIZE',
    items: [
      { label: 'Match width', icon: <ArrangeIcon name="size-width" />, how: { kind: 'size', dimension: 'width' } },
      { label: 'Match height', icon: <ArrangeIcon name="size-height" />, how: { kind: 'size', dimension: 'height' } },
      { label: 'Match width and height', icon: <ArrangeIcon name="size-both" />, how: { kind: 'size', dimension: 'both' } }
    ]
  },
  {
    title: 'DISTRIBUTE',
    items: [
      { label: 'Distribute horizontally (three or more fields)', icon: <ArrangeIcon name="distribute-h" />, how: { kind: 'distribute', axis: 'horizontal' }, needs: 3 },
      { label: 'Distribute vertically (three or more fields)', icon: <ArrangeIcon name="distribute-v" />, how: { kind: 'distribute', axis: 'vertical' }, needs: 3 }
    ]
  }
]

/** Align, centre, match the size of and space out the selected fields; shown while two or more are selected. The field clicked last is the one the others follow. */
export function ArrangeGrid({ count, onArrange }: { count: number; onArrange?: (how: Arrangement) => void }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.arrange} role="group" aria-label="Arrange the selected fields">
      {ARRANGE_GROUPS.map((group) => (
        <div key={group.title} className={styles.group}>
          <Text className={styles.title} size={200} weight="semibold">
            {group.title}
          </Text>
          <div className={styles.icons}>
            {group.items.map((item) => (
              <Tooltip key={item.label} content={item.label} relationship="label">
                <Button
                  appearance="subtle"
                  size="small"
                  icon={item.icon}
                  aria-label={item.label}
                  disabled={count < (item.needs ?? 2)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => (onArrange ? onArrange(item.how) : void arrangeSelected(useWorkspace.getState().activeTabId, item.how))}
                />
              </Tooltip>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** What new fields start with, and which radio group new radio buttons join. */
function FieldDefaults(): React.JSX.Element {
  const styles = useStyles()
  const { radioGroup, fontSize, fill } = useFormAuthor()
  return (
    <div className={styles.defaults}>
      <Text weight="semibold">New field defaults</Text>
      <Field label="New radio buttons join">
        <Input size="small" aria-label="Radio group name" value={radioGroup} onChange={(_event, data) => useFormAuthor.setState({ radioGroup: data.value })} />
      </Field>
      <Field label="Text size">
        <Select size="small" aria-label="Text size of new fields" value={String(fontSize)} onChange={(_event, data) => useFormAuthor.setState({ fontSize: Number(data.value) })}>
          {SIZES.map((size) => (
            <option key={size} value={size}>
              {size} pt
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Background">
        <div className={styles.swatches}>
          {FIELD_FILLS.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Background ${swatch}`}
              className={mergeClasses(styles.swatch, fill.toLowerCase() === swatch.toLowerCase() && styles.swatchActive)}
              style={{
                backgroundColor: swatch === 'transparent' ? undefined : swatch,
                backgroundImage: swatch === 'transparent' ? 'linear-gradient(135deg, transparent 45%, #C50F1F 45%, #C50F1F 55%, transparent 55%)' : undefined
              }}
              onClick={() => useFormAuthor.setState({ fill: swatch })}
            />
          ))}
        </div>
      </Field>
    </div>
  )
}

/**
 * The left panel of Prepare a form, laid out as Acrobat's: Add content, Add form components (with the defaults gear) and a
 * Preview button at the bottom. Choosing a component arms it; drag on the page to place one (or click for a standard size).
 */
export function FormPanel({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const tool = useWorkspace((s) => s.views[tabId]?.tool ?? 'select')
  const patchView = useWorkspace((s) => s.patchView)
  const preview = useFormAuthor((s) => s.preview)
  const count = useFormAuthor((s) => (s.selected && s.selected.tabId === tabId ? 1 + s.more.length : 0))
  // Leaving the form (closing the panel) leaves the preview too.
  useEffect(() => () => void endPreview(tabId), [tabId])

  const choose = (id: ToolId): void => patchView(tabId, { tool: tool === id ? 'select' : id })
  const item = (id: ToolId, label: string, icon: React.ReactElement): React.JSX.Element => (
    <button
      key={id}
      type="button"
      className={mergeClasses(styles.item, tool === id && styles.on)}
      aria-pressed={tool === id}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => choose(id)}
    >
      {icon}
      {label}
    </button>
  )

  return (
    <div className={styles.root} role="group" aria-label="Prepare a form options">
      {preview ? (
        <div className={styles.section}>
          <Text className={styles.hint} size={200}>
            Preview: the form as someone filling it in sees it. Required fields that are empty have a red outline, date fields check what is typed, an image field takes a picture when clicked, and a text box can be typed in. Nothing tried here is kept when you go back to editing.
          </Text>
          <Button appearance="outline" size="small" onClick={() => void clearPreview(tabId)}>
            Clear the form
          </Button>
        </div>
      ) : (
        <>
          {count >= 2 && <ArrangeGrid count={count} />}
          <div className={styles.section}>
            <Text className={styles.title} size={200} weight="semibold">
              ADD CONTENT
            </Text>
            {item('textbox', 'Text', <TextT20Regular />)}
          </div>
          <div className={styles.section}>
            <div className={styles.titleRow}>
              <Text className={styles.title} size={200} weight="semibold">
                ADD FORM COMPONENTS
              </Text>
              <Popover positioning="below-end">
                <PopoverTrigger disableButtonEnhancement>
                  <Tooltip content="Defaults for new fields" relationship="label">
                    <Button appearance="subtle" size="small" icon={<Settings20Regular />} aria-label="Defaults for new fields" />
                  </Tooltip>
                </PopoverTrigger>
                <PopoverSurface>
                  <FieldDefaults />
                </PopoverSurface>
              </Popover>
            </div>
            {COMPONENTS.map((component) => item(component.id, component.label, component.icon))}
            <Text className={styles.hint} size={200}>
              Choose a component, then drag on the page to place it (or click for a standard size). Choose it again to go back to selecting fields.
            </Text>
          </div>
        </>
      )}
      <div className={styles.footer}>
        <Button
          appearance={preview ? 'primary' : 'outline'}
          icon={<Eye20Regular />}
          onClick={() => {
            patchView(tabId, { tool: 'select' })
            if (preview) void endPreview(tabId)
            else startPreview(tabId)
          }}
        >
          {preview ? 'Edit' : 'Preview'}
        </Button>
      </div>
    </div>
  )
}
