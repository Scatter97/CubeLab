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
    <ExperimentalUiContext.Provider value={enabled}>
      {children}
    </ExperimentalUiContext.Provider>
  )
}

export function useExperimentalUi(): boolean {
  return useContext(ExperimentalUiContext)
}
