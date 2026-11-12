import { useEffect, useMemo } from 'react'
import { create } from 'zustand'
import { createDarkTheme, createLightTheme, type Theme } from '@fluentui/react-components'
import type { Appearance, ThemeSource } from '@shared/ipc'
import { brandRamp, DEFAULT_ACCENT } from './brand'

interface AppearanceStore {
  appearance: Appearance
  set(appearance: Appearance): void
}

const systemDark = (): boolean => window.matchMedia('(prefers-color-scheme: dark)').matches

/** Windows' colour settings as the main process reports them (until it answers, Fluent's default blue and the browser's idea of dark). */
export const useAppearance = create<AppearanceStore>((set) => ({
  appearance: { themeSource: 'system', dark: systemDark(), accent: DEFAULT_ACCENT },
  set: (appearance) => set({ appearance })
}))

/** Reads the appearance once and keeps it current when the user changes the Windows theme or accent colour. */
export function useAppearanceSync(): void {
  useEffect(() => {
    void window.api.getAppearance().then((appearance) => useAppearance.getState().set(appearance))
    return window.api.onAppearanceChanged((appearance) => useAppearance.getState().set(appearance))
  }, [])
}

/** The Fluent theme for the current appearance: light or dark, with the Windows accent colour as the brand. */
export function useFluentTheme(): Theme {
  const { dark, accent } = useAppearance((s) => s.appearance)
  return useMemo(() => {
    const brand = brandRamp(accent)
    return dark ? createDarkTheme(brand) : createLightTheme(brand)
  }, [dark, accent])
}

export async function chooseThemeSource(source: ThemeSource): Promise<void> {
  useAppearance.getState().set(await window.api.setThemeSource(source))
}
