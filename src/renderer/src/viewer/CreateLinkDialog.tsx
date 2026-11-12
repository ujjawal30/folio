import { useState } from 'react'
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, makeStyles, Text, tokens } from '@fluentui/react-components'
import { create } from 'zustand'
import type { LinkStyle, PageRect } from '../engine/types'
import { addLinkTo, replaceLink } from '../store/content'
import { commitText } from '../store/textedit'
import { useWorkspace } from '../store/workspace'
import { useLinkStyle, useTarget } from './panels/ContentForms'

/** A link waiting to be created over `rect` on `page`, once the user says where it goes. */
interface LinkRequest {
  tabId: string
  page: number
  rect: PageRect
  /** Write any text being edited first, so the link lands on the finished text. */
  commitFirst?: boolean
  /** The link being edited, when this is Edit link rather than Create link. */
  existing?: { url?: string; targetPage?: number; style?: LinkStyle }
}

interface LinkDialogStore {
  request: LinkRequest | null
}

export const useLinkDialog = create<LinkDialogStore>(() => ({ request: null }))
export const askForLink = (request: LinkRequest): void => useLinkDialog.setState({ request })

const useStyles = makeStyles({ content: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM }, error: { color: tokens.colorPaletteRedForeground1 } })

function Inner({ request }: { request: LinkRequest }): React.JSX.Element {
  const styles = useStyles()
  const pageCount = useWorkspace((s) => s.documents[request.tabId]?.pageCount ?? 1)
  const target = useTarget(pageCount, request.existing)
  const appearance = useLinkStyle(request.existing?.style)
  const [error, setError] = useState<string | null>(null)
  const close = (): void => useLinkDialog.setState({ request: null })

  const create = async (): Promise<void> => {
    const resolved = target.resolve()
    if (typeof resolved === 'string') return setError(resolved)
    close()
    if (request.commitFirst) await commitText()
    const link = { page: request.page, rect: request.rect, style: appearance.value, ...resolved }
    await (request.existing ? replaceLink(request.tabId, request.page, request.rect, link) : addLinkTo(request.tabId, link))
  }

  return (
    <Dialog open onOpenChange={(_event, data) => !data.open && close()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{request.existing ? 'Edit link' : 'Create link'}</DialogTitle>
          <DialogContent className={styles.content}>
            {target.field}
            {appearance.field}
            {error && (
              <Text className={styles.error} size={200}>
                {error}
              </Text>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={close}>
              Cancel
            </Button>
            <Button appearance="primary" onClick={() => void create()}>
              {request.existing ? 'Save' : 'Create link'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}

/** The Create link dialog, shown when something asks for it (the right-click menus). */
export function CreateLinkDialog(): React.JSX.Element | null {
  const request = useLinkDialog((s) => s.request)
  return request ? <Inner request={request} /> : null
}
