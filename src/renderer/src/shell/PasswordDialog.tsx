import { useEffect, useState } from 'react'
import { Button, Field, Input } from '@fluentui/react-components'
import { useWorkspace } from '../store/workspace'
import { Sheet } from '../ui/index'

/** Asks for the password of a file that will not open without one. */
export function PasswordDialog(): React.JSX.Element {
  const request = useWorkspace((s) => s.passwordRequest)
  const setRequest = useWorkspace((s) => s.setPasswordRequest)
  const [password, setPassword] = useState('')

  useEffect(() => setPassword(''), [request])

  const finish = (value: string | null): void => {
    request?.resolve(value)
    setRequest(null)
  }

  return (
    <Sheet
      open={request !== null}
      onClose={() => finish(null)}
      title="Password required"
      size="sm"
      onSubmit={() => password.length > 0 && finish(password)}
      actions={
        <>
          <Button appearance="primary" type="submit" disabled={password.length === 0}>
            Open
          </Button>
          <Button onClick={() => finish(null)}>Cancel</Button>
        </>
      }
    >
      <Field
        label={`Enter the password to open ${request?.name ?? 'this document'}`}
        validationState={request?.retry ? 'error' : 'none'}
        validationMessage={request?.retry ? 'That password is incorrect. Try again.' : undefined}
      >
        <Input type="password" autoFocus value={password} onChange={(_event, data) => setPassword(data.value)} />
      </Field>
    </Sheet>
  )
}
