import { createContext, useContext } from 'react'

/** Opens the About window. Null while the timer or a required report locks it. */
export const OpenAboutContext = createContext<(() => void) | null>(null)

export const useOpenAbout = () => useContext(OpenAboutContext)
