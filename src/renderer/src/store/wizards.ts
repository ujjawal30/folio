import { create } from 'zustand'
import { toolById } from '@shared/tools'
import { useWorkspace } from './workspace'

/** A file waiting in the Combine page's list. */
export interface CombineSeed {
  name: string
  data: ArrayBuffer
  password: string
}

/** A file pre-selected in the Compare page. */
export interface CompareSeed {
  path: string
  name: string
  data: ArrayBuffer
  password: string
  tabId?: string
}

interface WizardIntents {
  /** The entry to show first on a wizard page ("scanner" on Create a PDF, for example), by tab id. */
  start: Record<string, string>
  /** Files to put in the Combine page's list when it opens, by tab id. */
  seeds: Record<string, CombineSeed[]>
  /** File to pre-seed into the Compare page when it opens, by tab id. */
  compareSeeds: Record<string, CompareSeed>
}

export const useWizardIntents = create<WizardIntents>(() => ({ start: {}, seeds: {}, compareSeeds: {} }))

/** Opens a tool's own page in a tab (or shows it, if it is open already), optionally on a given entry or with files. */
export function openWizard(toolId: string, options: { page?: string; seed?: CombineSeed[]; compareSeed?: CompareSeed } = {}): string | null {
  const tool = toolById(toolId)
  if (!tool) return null
  const tabId = useWorkspace.getState().openToolPage(tool.id, tool.title)
  useWizardIntents.setState((state) => ({
    start: options.page ? { ...state.start, [tabId]: options.page } : state.start,
    seeds: options.seed ? { ...state.seeds, [tabId]: [...(state.seeds[tabId] ?? []), ...options.seed] } : state.seeds,
    compareSeeds: options.compareSeed ? { ...state.compareSeeds, [tabId]: options.compareSeed } : state.compareSeeds
  }))
  return tabId
}

/** Takes (and forgets) what was asked for this tab's page. */
export function takeIntent(tabId: string): { page?: string; seed: CombineSeed[]; compareSeed?: CompareSeed } {
  const { start, seeds, compareSeeds } = useWizardIntents.getState()
  const { [tabId]: page, ...restStart } = start
  const { [tabId]: seed, ...restSeeds } = seeds
  const { [tabId]: compareSeed, ...restCompareSeeds } = compareSeeds
  useWizardIntents.setState({ start: restStart, seeds: restSeeds, compareSeeds: restCompareSeeds })
  return { page, seed: seed ?? [], compareSeed }
}
