import { useState } from 'react'
import { Button, Checkbox, Input, makeStyles, Switch, Text, tokens } from '@fluentui/react-components'
import { create } from 'zustand'
import { surfaces } from '../theme/surfaces'
import { useDensity } from '../theme/tokens'
import { ApplyBar, ColorSwatches, FormSection, OpacityField, PageScopeField, PanelFrame, PanelHeader, PropertyGrid, PropertyRow, SectionTitle, SizeField, StampPicker, type PageScope } from './index'

/** Whether the specimen is showing. It is for review and tests only: nothing in the app opens it. */
export const useSpecimen = create<{ open: boolean }>(() => ({ open: false }))

const INK = ['#FFD400', '#FF8C00', '#E81123', '#E3008C', '#8764B8', '#0078D4', '#107C10', '#000000']
const FILLS = ['#000000', '#FFFFFF', '#7A7574', '#E81123']
const STAMPS = ['APPROVED', 'DRAFT', 'CONFIDENTIAL', 'COMPLETED']

const useStyles = makeStyles({
  page: { position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', flexDirection: 'column', backgroundColor: surfaces.canvas, overflow: 'auto' },
  bar: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, padding: tokens.spacingHorizontalL, borderBottom: `1px solid ${surfaces.stroke}` },
  grid: { display: 'flex', gap: tokens.spacingHorizontalXL, padding: tokens.spacingHorizontalXL, alignItems: 'flex-start', flexWrap: 'wrap' },
  panel: { width: '320px', height: '560px', border: `1px solid ${surfaces.stroke}`, display: 'flex', flexDirection: 'column', backgroundColor: surfaces.inspector },
  pad: { padding: tokens.spacingHorizontalL, display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL }
})

/**
 * Every shared panel piece on one page, in two panels as they sit in the Inspector: a properties panel and a task form.
 * Opened from tests (`window.__studio.uiSpecimen`) so the pieces can be looked at in light, dark and compact before any
 * screen uses them.
 */
export function Specimen(): React.JSX.Element | null {
  const styles = useStyles()
  const open = useSpecimen((s) => s.open)
  const density = useDensity((s) => s.density)
  const setDensity = useDensity((s) => s.set)
  const [ink, setInk] = useState('#E81123')
  const [fill, setFill] = useState('#000000')
  const [opacity, setOpacity] = useState(0.5)
  const [width, setWidth] = useState(2)
  const [size, setSize] = useState(14)
  const [stamp, setStamp] = useState('DRAFT')
  const [scope, setScope] = useState<PageScope>({ scope: 'range', range: '1-3, 5' })
  if (!open) return null
  return (
    <div className={styles.page} data-frame="specimen">
      <div className={styles.bar}>
        <Text size={500} weight="semibold">
          Panel pieces
        </Text>
        <Switch checked={density === 'compact'} onChange={(_event, data) => setDensity(data.checked ? 'compact' : 'comfortable')} label="Compact" />
        <Button onClick={() => useSpecimen.setState({ open: false })}>Close</Button>
      </div>
      <div className={styles.grid}>
        <div className={styles.panel} data-specimen="properties">
          <PanelFrame header={<PanelHeader title="Highlight" onClose={() => undefined} />} label="Properties specimen">
            <FormSection title="Appearance">
              <PropertyGrid>
                <PropertyRow label="Colour" stacked>
                  <ColorSwatches colors={INK} value={ink} onChange={setInk} custom />
                </PropertyRow>
                <PropertyRow label="Opacity">
                  <OpacityField value={opacity} onChange={setOpacity} />
                </PropertyRow>
                <PropertyRow label="Line width">
                  <SizeField kind="line" value={width} onChange={setWidth} />
                </PropertyRow>
                <PropertyRow label="Text size">
                  <SizeField kind="text" value={size} onChange={setSize} />
                </PropertyRow>
                <PropertyRow label="Stamp">
                  <StampPicker stamps={STAMPS} value={stamp} onChange={setStamp} />
                </PropertyRow>
              </PropertyGrid>
            </FormSection>
            <FormSection title="Redaction" last>
              <PropertyGrid>
                <PropertyRow label="Fill">
                  <ColorSwatches colors={FILLS} value={fill} onChange={setFill} label="Fill" />
                </PropertyRow>
                <PropertyRow label="Overlay text" hint="Printed on the redacted area.">
                  <Input size="small" aria-label="Overlay text" placeholder="[REDACTED]" />
                </PropertyRow>
              </PropertyGrid>
            </FormSection>
          </PanelFrame>
        </div>
        <div className={styles.panel} data-specimen="form">
          <PanelFrame
            header={<PanelHeader title="Add watermark" onClose={() => undefined} />}
            footer={<ApplyBar applyLabel="Add watermark" onApply={() => undefined} onCancel={() => undefined} />}
            label="Task form specimen"
          >
            <FormSection title="Text" description="Shown diagonally across each page.">
              <Input aria-label="Watermark text" defaultValue="CONFIDENTIAL" />
            </FormSection>
            <FormSection title="Look">
              <PropertyGrid>
                <PropertyRow label="Colour" stacked>
                  <ColorSwatches colors={INK} value={ink} onChange={setInk} />
                </PropertyRow>
                <PropertyRow label="Opacity">
                  <OpacityField value={opacity} onChange={setOpacity} />
                </PropertyRow>
                <PropertyRow label="Text size">
                  <SizeField kind="text" value={size} onChange={setSize} options={[36, 48, 72, 96, 120]} />
                </PropertyRow>
              </PropertyGrid>
            </FormSection>
            <FormSection title="Pages" last>
              <PageScopeField pageCount={12} value={scope} onChange={setScope} />
              <Checkbox label="Behind the page content" />
            </FormSection>
          </PanelFrame>
        </div>
        <div className={styles.pad}>
          <SectionTitle>Section title</SectionTitle>
          <StampPicker stamps={STAMPS} value={stamp} onChange={setStamp} variant="grid" />
        </div>
      </div>
    </div>
  )
}
