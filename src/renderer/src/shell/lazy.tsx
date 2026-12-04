import { lazy, Suspense, type ComponentType } from 'react'

/**
 * A component loaded when it is first shown, from a module with named exports. What the first screen does not need (the
 * document view, the big dialogs, the settings and task pages) is split out of the first bundle this way, so the window
 * paints sooner on a cold start.
 */
export function lazyNamed<K extends string, P>(load: () => Promise<Record<K, ComponentType<P>>>, name: K): ComponentType<P> {
  return lazy(() => load().then((module) => ({ default: module[name] as ComponentType<P> }))) as unknown as ComponentType<P>
}

/** Shows nothing while a lazily loaded part arrives. */
export function Later({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <Suspense fallback={null}>{children}</Suspense>
}
