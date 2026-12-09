import { makeStyles, tokens, Button } from '@fluentui/react-components'
import { useClosePrompt, type CloseChoice } from '../store/edits'
import { useWorkspace } from '../store/workspace'
import { Sheet } from '../ui/index'

const useStyles = makeStyles({
  list: { margin: `${tokens.spacingVerticalS} 0 0`, paddingLeft: tokens.spacingHorizontalXL }
})

/** "Save changes?" shown before closing a tab or the window with unsaved edits. */
export function UnsavedDialog(): React.JSX.Element {
  const styles = useStyles()
  const prompt = useClosePrompt((s) => s.prompt)
  const documents = useWorkspace((s) => s.documents)

  const answer = (choice: CloseChoice): void => {
    prompt?.resolve(choice)
    useClosePrompt.setState({ prompt: null })
  }

  const names = (prompt?.tabIds ?? []).map((id) => documents[id]?.name).filter(Boolean)

  return (
    <Sheet
      open={prompt !== null}
      onClose={() => answer('cancel')}
      title="Save changes?"
      size="sm"
      alert
      actions={
        <>
          <Button appearance="primary" onClick={() => answer('save')}>
            Save
          </Button>
          <Button onClick={() => answer('discard')}>Don’t save</Button>
          <Button appearance="subtle" onClick={() => answer('cancel')}>
            Cancel
          </Button>
        </>
      }
    >
      {names.length === 1 ? `Save your changes to ${names[0]}? Your changes will be lost if you don’t save.` : `Save your changes to these ${names.length} documents? Your changes will be lost if you don’t save.`}
      {names.length > 1 && (
        <ul className={styles.list}>
          {names.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
