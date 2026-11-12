import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle
} from '@fluentui/react-components'
import { useClosePrompt, type CloseChoice } from '../store/edits'
import { useWorkspace } from '../store/workspace'

/** "Save changes?" shown before closing a tab or the window with unsaved edits. */
export function UnsavedDialog(): React.JSX.Element {
  const prompt = useClosePrompt((s) => s.prompt)
  const documents = useWorkspace((s) => s.documents)

  const answer = (choice: CloseChoice): void => {
    prompt?.resolve(choice)
    useClosePrompt.setState({ prompt: null })
  }

  const names = (prompt?.tabIds ?? []).map((id) => documents[id]?.name).filter(Boolean)

  return (
    <Dialog open={prompt !== null} onOpenChange={(_event, data) => !data.open && answer('cancel')} modalType="alert">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Save changes?</DialogTitle>
          <DialogContent>
            {names.length === 1
              ? `Do you want to save your changes to ${names[0]}?`
              : `Do you want to save your changes to these ${names.length} documents?`}
            {names.length > 1 && (
              <ul>
                {names.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="primary" onClick={() => answer('save')}>
              Save
            </Button>
            <Button appearance="secondary" onClick={() => answer('discard')}>
              Don&apos;t save
            </Button>
            <Button appearance="subtle" onClick={() => answer('cancel')}>
              Cancel
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
