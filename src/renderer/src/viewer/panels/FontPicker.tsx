import { useMemo, useState } from 'react'
import { Combobox, makeStyles, Option, OptionGroup, tokens } from '@fluentui/react-components'
import { familyList, STANDARD_FAMILIES, useFonts, type FontFamily } from '../textFonts'

const useStyles = makeStyles({
  root: { width: '100%', minWidth: 0 },
  option: { fontSize: tokens.fontSizeBase300 }
})

/** The CSS family to preview a font in: a standard family by its web stand-in, an installed one by its own name. */
function previewFont(family: FontFamily): string {
  if (family.kind === 'system') return `"${family.label}", sans-serif`
  return family.key === 'std:Times' ? '"Times New Roman", serif' : family.key === 'std:Courier' ? '"Courier New", monospace' : 'Arial, sans-serif'
}

/**
 * The font list: a box you can type in to narrow the list, and each choice drawn in its own typeface. The standard PDF fonts come
 * first (they need nothing installed), then the fonts on this computer. `value` is a family key ('std:Helvetica', 'sys:Calibri'),
 * or null when the selection holds several fonts. The list is part of the Edit panel as far as outside clicks go.
 */
export function FontPicker({ value, onPick, disabled, loading, standardOnly }: { value: string | null; onPick(family: string): void; disabled?: boolean; loading?: boolean; standardOnly?: boolean }): React.JSX.Element {
  const styles = useStyles()
  const system = useFonts((s) => s.system)
  const { installed: allInstalled } = useMemo(() => familyList(system), [system])
  const installed = standardOnly ? [] : allInstalled
  const [query, setQuery] = useState<string | null>(null)
  const all = [...STANDARD_FAMILIES, ...installed]
  const current = value ? all.find((family) => family.key === value) : undefined
  // A family the file uses that is not in the list still shows as chosen.
  const shownName = value === null ? 'Mixed fonts' : (current?.label ?? value.replace(/^(std|sys):/, ''))
  const needle = (query ?? '').trim().toLowerCase()
  const match = (family: FontFamily): boolean => needle === '' || family.label.toLowerCase().includes(needle)
  const standard = STANDARD_FAMILIES.filter(match)
  const rest = installed.filter(match)
  const option = (family: FontFamily): React.JSX.Element => (
    <Option key={family.key} value={family.key} text={family.label} className={styles.option} style={{ fontFamily: previewFont(family) }}>
      {family.label}
    </Option>
  )
  return (
    <Combobox
      className={styles.root}
      size="small"
      aria-label="Font"
      disabled={disabled}
      value={query ?? shownName}
      selectedOptions={value ? [value] : []}
      placeholder={shownName}
      // Clicks in the list are clicks in the Edit panel, not outside it (an outside click ends the text edit).
      listbox={{ 'data-edit-panel': '' } as object}
      onChange={(event) => setQuery(event.target.value)}
      onOpenChange={(_event, data) => {
        if (!data.open) setQuery(null)
      }}
      onOptionSelect={(_event, data) => {
        setQuery(null)
        if (data.optionValue) onPick(data.optionValue)
      }}
    >
      {standard.length > 0 && <OptionGroup label="Standard PDF fonts">{standard.map(option)}</OptionGroup>}
      {rest.length > 0 && <OptionGroup label={loading ? 'Fonts on this computer (loading)' : 'Fonts on this computer'}>{rest.map(option)}</OptionGroup>}
      {standard.length + rest.length === 0 && <Option value="" disabled text="">No fonts match your search</Option>}
    </Combobox>
  )
}
