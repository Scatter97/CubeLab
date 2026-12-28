import { createContext, useContext, type ReactNode } from 'react'

const ExperimentalUiContext = createContext(false)

export function ExperimentalUiProvider({
  enabled,
  children,
}: {
  enabled: boolean
  children: ReactNode
}) {
  return (
    <ExperimentalUiContext value={enabled}>
      {children}
    </ExperimentalUiContext>
  )
}

export function useExperimentalUi(): boolean {
  return useContext(ExperimentalUiContext)
}
