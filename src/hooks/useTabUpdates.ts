import { useEffect } from 'react'
import { getApplicationRepository } from '../lib/repository/authority'
import { TAB_CHANNEL, TAB_REFRESH } from '../lib/repository/tabLocks'

/** Notifications carry no user data. Missed messages are harmless on resumption. */
export function useTabUpdates(idle: boolean) {
  useEffect(() => {
    const repository = getApplicationRepository()
    if (!repository) return
    let checking = false
    let dirty = false
    let closed = false
    const check = async () => {
      if (!idle || closed) return
      if (checking) { dirty = true; return }
      checking = true
      try {
        do {
          dirty = false
          await repository.refresh()
        } while (dirty && !closed)
        if (!closed) window.dispatchEvent(new Event(TAB_REFRESH))
      } catch {
        if (!closed) window.dispatchEvent(new Event('cubelab:refresh-failed'))
      } finally { checking = false }
    }
    const replace = () => window.location.reload()
    let channel: BroadcastChannel | undefined
    try {
      channel = new BroadcastChannel(TAB_CHANNEL)
      channel.onmessage = event => {
        if (event.data !== repository.contentRevision()) void check()
      }
    } catch { /* Periodic checks cover browsers denying channels. */ }
    window.addEventListener('cubelab:replaced', replace)
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    document.addEventListener('visibilitychange', check)
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') void check()
    }, channel ? 30000 : 3000)
    void check()
    return () => {
      closed = true
      channel?.close()
      window.clearInterval(poll)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('cubelab:replaced', replace)
    }
  }, [idle])
}
