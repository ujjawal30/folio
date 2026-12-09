import { useEffect } from 'react'
import { Button, Input, makeStyles, mergeClasses, Popover, PopoverSurface, PopoverTrigger, Text, tokens, Tooltip } from '@fluentui/react-components'
import {
  Button20Regular,
  CalendarLtr20Regular,
  CheckboxChecked20Regular,
  ChevronUpDown20Regular,
  ArrowReset20Regular,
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
import { FontSizeField } from './TextStyleFields'
import { useWorkspace } from '../../store/workspace'
import { surfaces } from '../../theme/surfaces'
import type { ToolId } from '../markupTools'
import { ArrangeIcon } from './ArrangeIcons'
import { ActionButton, ActionGrid, ColorSwatches, FormSection, PropertyGrid, PropertyRow, SectionTitle } from '../../ui/index'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 },
  title: { padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}` },
  tiles: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: tokens.spacingHorizontalS },
  item: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    minWidth: 0,
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    border: `1px solid ${surfaces.stroke}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    ':active': { backgroundColor: surfaces.pressed }
  },
  on: { backgroundColor: surfaces.selected, color: tokens.colorBrandForeground1, fontWeight: tokens.fontWeightSemibold },
  hint: { color: tokens.colorNeutralForeground3 },
  footer: {
    position: 'sticky',
    bottom: 0,
    marginTop: 'auto',
    padding: tokens.spacingVerticalM,
    backgroundColor: surfaces.panel,
    borderTop: `1px solid ${surfaces.stroke}`
  },
  arrange: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', rowGap: tokens.spacingVerticalM, columnGap: tokens.spacingHorizontalM, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalM}`, borderBottom: `1px solid ${surfaces.stroke}` },
  group: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  groupTitle: { color: tokens.colorNeutralForeground2, paddingLeft: tokens.spacingHorizontalXS },
  // Inside a Disclosure (the Edit panel's Align and size) the box around it comes from the Disclosure.
  arrangeNested: { padding: 0, borderBottom: 'none' },
  icons: { display: 'grid', gridTemplateColumns: 'repeat(3, max-content)', gap: tokens.spacingHorizontalXS },
  defaults: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, width: '260px', '& .fui-Input': { width: '100%', minWidth: 0 } }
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


const ARRANGE_GROUPS: { title: string; items: { label: string; icon: React.ReactElement; how: Arrangement; needs?: number }[] }[] = [
  {
    title: 'Align',
    items: [
      { label: 'Align left edges', icon: <ArrangeIcon name="left" />, how: { kind: 'align', edge: 'left' } },
      { label: 'Align horizontal centers', icon: <ArrangeIcon name="hcenter" />, how: { kind: 'align', edge: 'hcenter' } },
      { label: 'Align right edges', icon: <ArrangeIcon name="right" />, how: { kind: 'align', edge: 'right' } },
      { label: 'Align top edges', icon: <ArrangeIcon name="top" />, how: { kind: 'align', edge: 'top' } },
      { label: 'Align vertical centers', icon: <ArrangeIcon name="vcenter" />, how: { kind: 'align', edge: 'vcenter' } },
      { label: 'Align bottom edges', icon: <ArrangeIcon name="bottom" />, how: { kind: 'align', edge: 'bottom' } }
    ]
  },
  {
    title: 'Center',
    items: [
      { label: 'Center on the page horizontally', icon: <ArrangeIcon name="center-h" />, how: { kind: 'center', axis: 'horizontal' } },
      { label: 'Center on the page vertically', icon: <ArrangeIcon name="center-v" />, how: { kind: 'center', axis: 'vertical' } },
      { label: 'Center horizontally and vertically', icon: <ArrangeIcon name="center-both" />, how: { kind: 'center', axis: 'both' } }
    ]
  },
  {
    title: 'Match size',
    items: [
      { label: 'Match width', icon: <ArrangeIcon name="size-width" />, how: { kind: 'size', dimension: 'width' } },
      { label: 'Match height', icon: <ArrangeIcon name="size-height" />, how: { kind: 'size', dimension: 'height' } },
      { label: 'Match width and height', icon: <ArrangeIcon name="size-both" />, how: { kind: 'size', dimension: 'both' } }
    ]
  },
  {
    title: 'Distribute',
    items: [
      { label: 'Space evenly across (3 or more selected)', icon: <ArrangeIcon name="distribute-h" />, how: { kind: 'distribute', axis: 'horizontal' }, needs: 3 },
      { label: 'Space evenly down (3 or more selected)', icon: <ArrangeIcon name="distribute-v" />, how: { kind: 'distribute', axis: 'vertical' }, needs: 3 }
    ]
  }
]

/** Align, centre, match the size of and space out the selected fields; shown while two or more are selected. The field clicked last is the one the others follow. */
export function ArrangeGrid({ count, onArrange, nested }: { count: number; onArrange?: (how: Arrangement) => void; nested?: boolean }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={mergeClasses(styles.arrange, nested && styles.arrangeNested)} role="group" aria-label="Align and size the selected items">
      {ARRANGE_GROUPS.map((group) => (
        <div key={group.title} className={styles.group}>
          <Text size={200} weight="semibold" className={styles.groupTitle}>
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
      <SectionTitle>New field defaults</SectionTitle>
      <PropertyGrid>
        <PropertyRow label="Radio group for new buttons">
          <Input size="small" aria-label="Radio group for new buttons" value={radioGroup} onChange={(_event, data) => useFormAuthor.setState({ radioGroup: data.value })} />
        </PropertyRow>
        <PropertyRow label="Text size">
          <FontSizeField value={fontSize} onChange={(size) => useFormAuthor.setState({ fontSize: size })} />
        </PropertyRow>
        <PropertyRow label="Background color" stacked>
          <ColorSwatches colors={FIELD_FILLS} value={fill} label="Background color" itemLabel="Background" onChange={(swatch) => useFormAuthor.setState({ fill: swatch })} />
        </PropertyRow>
      </PropertyGrid>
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
    <div className={styles.root} role="group" aria-label="Prepare a form: options">
      {preview ? (
        <FormSection title="Preview">
          <Text className={styles.hint} size={200}>
            This is how the form looks to the person filling it in. Required fields that are empty have a red outline, date fields check what is typed, an image field takes an image when clicked, and a text box can be typed in. Nothing tried here is kept when you go back to editing.
          </Text>
          <ActionGrid label="Preview" columns={1}>
            <ActionButton label="Clear the form" icon={<ArrowReset20Regular />} onClick={() => void clearPreview(tabId)} />
          </ActionGrid>
        </FormSection>
      ) : (
        <>
          {count >= 2 && <ArrangeGrid count={count} />}
          <FormSection title="Add content">
            <div className={styles.tiles}>{item('textbox', 'Text', <TextT20Regular />)}</div>
          </FormSection>
          <FormSection
            title="Add form components"
            last
            actions={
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
            }
          >
            <div className={styles.tiles}>{COMPONENTS.map((component) => item(component.id, component.label, component.icon))}</div>
            <Text className={styles.hint} size={200}>
              Choose a field type, then drag on the page to place it, or click for a standard size. Choose it again to go back to selecting fields.
            </Text>
          </FormSection>
        </>
      )}
      <div className={styles.footer}>
        <ActionGrid label="Preview mode" columns={1}>
        <ActionButton
          label={preview ? 'Back to editing' : 'Preview'}
          icon={<Eye20Regular />}
          onClick={() => {
            patchView(tabId, { tool: 'select' })
            if (preview) void endPreview(tabId)
            else startPreview(tabId)
          }}
        />
        </ActionGrid>
      </div>
    </div>
  )
}
