import { useEffect } from 'react'
import { create } from 'zustand'
import type { UpdateStatus } from '@shared/ipc'
import { confirmDiscard, dirtyTabs } from './edits'
import { useWorkspace } from './workspace'

/**
 * The window's side of the updater. The main process looks for a new version in the background and downloads it;
 * this mirrors its status, announces a finished download once, and runs the restart: ask about unsaved changes,
 * then hand over to the installer. Nothing here decides what counts as an update.
 */

interface UpdateState {
  status: UpdateStatus | null
  /** The "Restart to update" dialog. */
  sheetOpen: boolean
  /** True while the unsaved-changes question is up or the installer is being started. */
  restarting: boolean
}

export const useUpdates = create<UpdateState>(() => ({ status: null, sheetOpen: false, restarting: false }))

/** The version we already told the user about, so a status that repeats does not toast twice. */
let announced = ''

export function openUpdateSheet(): void {
  useUpdates.setState({ sheetOpen: true })
}

export function closeUpdateSheet(): void {
  useUpdates.setState({ sheetOpen: false })
}

function receive(status: UpdateStatus): void {
  useUpdates.setState({ status })
  if (status.phase === 'ready' && status.version && status.version !== announced) {
    announced = status.version
    useWorkspace.getState().notify('info', `Folio ${status.version} is ready to install.`, { label: 'Restart to update', run: openUpdateSheet })
  }
}

/** Starts mirroring the updater's status. Returns the function that stops it. */
export function startUpdateWatching(): () => void {
  let gone = false
  const stop = window.api.onUpdateStatus(receive)
  void window.api.getUpdateStatus().then((status) => {
    // A newer status may have arrived while this one was on its way.
    if (!gone && useUpdates.getState().status === null) receive(status)
  })
  return () => {
    gone = true
    stop()
  }
}

/** React hook for App: watches the updater while the window is open. */
export function useUpdateWatching(): void {
  useEffect(() => startUpdateWatching(), [])
}

/** A check the user asked for (Settings, palette). Failures show in the status; a download starts by itself. */
export async function checkForUpdatesNow(): Promise<void> {
  const status = await window.api.checkForUpdates()
  receive(status)
  if (status.phase === 'ready') openUpdateSheet()
}

export async function setAutoUpdate(on: boolean): Promise<void> {
  receive(await window.api.setAutoUpdate(on))
}

/**
 * Restarts into the downloaded update. Unsaved documents get the usual question first (save, don't save or
 * cancel); on cancel nothing happens and the update stays downloaded for later.
 */
export async function restartToUpdate(): Promise<void> {
  if (useUpdates.getState().restarting) return
  useUpdates.setState({ restarting: true })
  if (!(await confirmDiscard(dirtyTabs()))) {
    useUpdates.setState({ restarting: false })
    return
  }
  closeUpdateSheet()
  window.api.installUpdate()
  // A real install ends the app within a moment. If it did not (the installer could not start, or this is a test
  // run), the Restart button comes back so the user is not stuck.
  setTimeout(() => useUpdates.setState({ restarting: false }), 8000)
}
