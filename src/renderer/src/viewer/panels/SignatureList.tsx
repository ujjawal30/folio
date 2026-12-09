import { Button, makeStyles, mergeClasses, Text, tokens, Tooltip } from '@fluentui/react-components'
import { Add20Regular, Dismiss20Regular } from '@fluentui/react-icons'
import { enterTool } from '../../store/actions'
import { surfaces } from '../../theme/surfaces'
import { FormSection } from '../../ui/index'
import { MAX_PER_KIND, signaturesOf, useSignatures, type SignatureKind } from '../signatures'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  note: { color: tokens.colorNeutralForeground3 },
  card: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '64px',
    padding: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusLarge,
    border: `1px solid ${surfaces.stroke}`,
    backgroundColor: '#ffffff',
    cursor: 'pointer',
    ':hover': { backgroundColor: '#f3f3f3' }
  },
  cardOn: { border: `2px solid ${tokens.colorBrandStroke1}` },
  picture: { maxWidth: '75%', maxHeight: '48px', objectFit: 'contain' },
  remove: { position: 'absolute', right: tokens.spacingHorizontalS, top: '50%', transform: 'translateY(-50%)', color: '#1b1b1b' },
  add: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusLarge,
    border: `1px dashed ${tokens.colorNeutralStroke1}`,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  }
})

/**
 * The signatures and initials that have been made, as cards: the one with the outline is the one the Sign tool places;
 * a click chooses one (and arms the tool when a document is open), × removes it, and the dashed rows make new ones.
 */
export function SignatureList({ tabId, hasDocument }: { tabId: string; hasDocument: boolean }): React.JSX.Element {
  const styles = useStyles()
  const signatures = useSignatures((s) => s.signatures)
  const chosen = useSignatures((s) => s.chosen)
  const choose = useSignatures((s) => s.choose)
  const remove = useSignatures((s) => s.remove)
  const openDialog = useSignatures((s) => s.openDialog)

  const section = (kind: SignatureKind, noun: string): React.JSX.Element => {
    const items = signaturesOf(signatures, chosen, kind)
    return (
      <>
        {items.map((item, index) => (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            aria-pressed={index === 0}
            aria-label={`Use this ${noun}`}
            className={mergeClasses(styles.card, index === 0 && items.length > 1 && styles.cardOn)}
            onClick={() => {
              choose(item.id)
              // With a document open, the next click on the page places it.
              if (hasDocument) enterTool(tabId, 'fillsign', kind === 'signature' ? 'fs-signature' : 'fs-initials')
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                choose(item.id)
              }
            }}
          >
            <img className={styles.picture} src={item.dataUrl} alt={`Saved ${noun} ${index + 1}`} />
            <Tooltip content={`Remove this ${noun}`} relationship="label">
              <Button
                className={styles.remove}
                appearance="subtle"
                size="small"
                icon={<Dismiss20Regular />}
                aria-label={`Remove this ${noun}`}
                onClick={(event) => {
                  event.stopPropagation()
                  remove(item.id)
                }}
              />
            </Tooltip>
          </div>
        ))}
        {items.length < MAX_PER_KIND && (
          <button type="button" className={styles.add} onClick={() => openDialog(true, kind)}>
            {items.length === 0 ? `Add ${noun}` : `Add another ${noun}`}
            <Add20Regular />
          </button>
        )}
      </>
    )
  }

  return (
    <FormSection title="Signatures and initials" last>
      <div className={styles.root} role="group" aria-label="Signatures and initials">
        {section('signature', 'signature')}
        {section('initials', 'initials')}
        <Text size={200} className={styles.note}>
          Saved on this computer only. These are images of your signature and initials, not certified digital signatures.
        </Text>
      </div>
    </FormSection>
  )
}
