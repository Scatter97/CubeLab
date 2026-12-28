import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/jetbrains-mono'
import './shadcn.css'
import './index.css'
import Bootstrap from './bootstrap'
import { CrashBoundary } from './components/CrashBoundary'
import { SingleTabGate } from './components/SingleTabGate'
import { StartupShell } from './components/StartupShell'
import { loadStartupShellHint } from './lib/startupShell'

// Ownership precedes recovery and all application hooks. Bootstrap then
// resolves interrupted replacements before exposing editable data. Until then
// a reload draws a locked copy of the Timer layout when one was projected.
const shellHint = loadStartupShellHint()
const shell = shellHint ? <StartupShell hint={shellHint} /> : undefined

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashBoundary>
      <SingleTabGate checking={shell}>
        <Bootstrap shell={shell} />
      </SingleTabGate>
    </CrashBoundary>
  </StrictMode>,
)
