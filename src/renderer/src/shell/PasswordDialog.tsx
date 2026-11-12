import { useEffect, useState } from 'react'
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input
} from '@fluentui/react-components'
import { useWorkspace } from '../store/workspace'

export function PasswordDialog(): React.JSX.Element | null {
  const request = useWorkspace((s) => s.passwordRequest)
  const setRequest = useWorkspace((s) => s.setPasswordRequest)
  const [password, setPassword] = useState('')

  useEffect(() => setPassword(''), [request])

  const finish = (value: string | null): void => {
    request?.resolve(value)
    setRequest(null)
  }

  return (
    <Dialog open={request !== null} onOpenChange={(_event, data) => !data.open && finish(null)} modalType="modal">
      <DialogSurface>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            finish(password)
          }}
        >
          <DialogBody>
            <DialogTitle>Password required</DialogTitle>
            <DialogContent>
              <Field
                label={`Enter the password to open ${request?.name ?? 'this document'}`}
                validationState={request?.retry ? 'error' : 'none'}
                validationMessage={request?.retry ? 'That password is incorrect. Try again.' : undefined}
              >
                <Input
                  type="password"
                  autoFocus
                  value={password}
                  onChange={(_event, data) => setPassword(data.value)}
                />
              </Field>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => finish(null)}>
                Cancel
              </Button>
              <Button appearance="primary" type="submit" disabled={password.length === 0}>
                Open
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  )
}
