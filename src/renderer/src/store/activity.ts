import { create } from 'zustand'

/**
 * The Activity centre's record of jobs: the things that take a while (reducing a file, recognising text, exporting,
 * combining, creating PDFs, printing, applying redactions). A job is started when the work starts and finished when it
 * ends, with progress in between; a job can offer Cancel when the work can be stopped. The list is what the Activity
 * button in the title bar shows. Nothing here does any work itself.
 */

export type JobStatus = 'running' | 'done' | 'failed' | 'cancelled'

export interface Job {
  id: number
  label: string
  /** What it is doing now ("page 3 of 12", the file being converted). */
  detail?: string
  status: JobStatus
  /** 0 to 1, or null when the work cannot say how far it is. */
  progress: number | null
  startedAt: number
  endedAt?: number
  /** How it ended: what was made, or why it failed. */
  message?: string
  /** The tab holding the result (or the document worked on), so "Show" can go there. */
  tabId?: string
  /** A file or folder the job wrote, so "Show in folder" can open it. */
  path?: string
  canCancel: boolean
  cancelRequested: boolean
}

interface ActivityState {
  jobs: Job[]
  /** Jobs that finished since the Activity list was last looked at. */
  unseen: number
}

export const useActivity = create<ActivityState>(() => ({ jobs: [], unseen: 0 }))

const MAX_JOBS = 20
let nextId = 0

const patchJob = (id: number, patch: (job: Job) => Partial<Job>, finished = false): void =>
  useActivity.setState((state) => ({
    jobs: state.jobs.map((job) => (job.id === id ? { ...job, ...patch(job) } : job)),
    unseen: finished ? state.unseen + 1 : state.unseen
  }))

export interface JobHandle {
  id: number
  /** Reports how far the work is (0 to 1, or null for "working") and optionally what it is on now. */
  update(progress: number | null, detail?: string): void
  /** True once the user asked to cancel; the work checks this between steps. */
  isCancelled(): boolean
  done(message?: string, extra?: { tabId?: string; path?: string }): void
  fail(message: string): void
  cancelled(message?: string): void
  /** Ends the job from an outcome object (`{ ok: true }` or `{ ok: false, message, code }`). */
  finish(outcome: { ok: boolean; message?: string; code?: string }, extra?: { tabId?: string; path?: string }): void
}

/** Starts a job. `cancellable` makes a Cancel button appear; the work must watch `isCancelled()`. */
export function startJob(label: string, options: { tabId?: string; cancellable?: boolean } = {}): JobHandle {
  const id = ++nextId
  const job: Job = { id, label, status: 'running', progress: null, startedAt: Date.now(), tabId: options.tabId, canCancel: !!options.cancellable, cancelRequested: false }
  useActivity.setState((state) => ({ jobs: [job, ...state.jobs].slice(0, MAX_JOBS) }))
  const running = (): boolean => useActivity.getState().jobs.find((candidate) => candidate.id === id)?.status === 'running'
  const end = (status: JobStatus, message: string | undefined, extra?: { tabId?: string; path?: string }): void => {
    if (!running()) return
    patchJob(id, () => ({ status, message, endedAt: Date.now(), progress: status === 'done' ? 1 : null, ...(extra?.tabId ? { tabId: extra.tabId } : {}), ...(extra?.path ? { path: extra.path } : {}) }), true)
  }
  return {
    id,
    update: (progress, detail) => patchJob(id, () => ({ progress: progress === null ? null : Math.min(1, Math.max(0, progress)), ...(detail !== undefined ? { detail } : {}) })),
    isCancelled: () => !!useActivity.getState().jobs.find((candidate) => candidate.id === id)?.cancelRequested,
    done: (message, extra) => end('done', message, extra),
    fail: (message) => end('failed', message),
    cancelled: (message) => end('cancelled', message ?? 'Canceled'),
    finish: (outcome, extra) => {
      if (outcome.ok) end('done', outcome.message, extra)
      else if (outcome.code === 'cancelled') end('cancelled', 'Canceled')
      else end('failed', outcome.message ?? 'Something went wrong. Try again.')
    }
  }
}

/**
 * Runs a piece of work that resolves to an outcome (`{ ok }`), as a job: it starts now, and ends as done, cancelled or
 * failed according to the outcome (or the exception). The outcome is returned unchanged.
 */
export async function trackOutcome<T extends { ok: boolean; message?: string; code?: string }>(
  label: string,
  tabId: string | undefined,
  run: (job: JobHandle) => Promise<T>,
  options: { cancellable?: boolean; extra?: (outcome: T) => { tabId?: string; path?: string } | undefined; message?: (outcome: T) => string | undefined } = {}
): Promise<T> {
  const job = startJob(label, { tabId, cancellable: options.cancellable })
  try {
    const outcome = await run(job)
    job.finish(outcome.ok ? { ...outcome, message: options.message?.(outcome) ?? outcome.message } : outcome, options.extra?.(outcome))
    return outcome
  } catch (error) {
    job.fail(error instanceof Error ? error.message : String(error))
    throw error
  }
}

/** Asks a running job to stop (the work stops at its next check). */
export const cancelJob = (id: number): void => patchJob(id, (job) => (job.status === 'running' && job.canCancel ? { cancelRequested: true, detail: 'Cancelling…' } : {}))

export const dismissJob = (id: number): void => useActivity.setState((state) => ({ jobs: state.jobs.filter((job) => job.id !== id || job.status === 'running') }))

export const clearFinishedJobs = (): void => useActivity.setState((state) => ({ jobs: state.jobs.filter((job) => job.status === 'running') }))

export const markActivitySeen = (): void => useActivity.setState({ unseen: 0 })
