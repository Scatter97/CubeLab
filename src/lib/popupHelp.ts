/** How to let one site open windows, in the words of the browser in use. */
export interface PopupHelp {
  browser: string
  steps: string[]
}

export interface BrowserInfo {
  userAgent: string
  maxTouchPoints: number
}

export function popupHelp({ userAgent, maxTouchPoints }: BrowserInfo, site: string): PopupHelp {
  // iPadOS presents itself as a Mac, but no Mac has a touch screen.
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
  const android = /Android/.test(userAgent)

  if (ios) {
    if (/CriOS/.test(userAgent)) {
      return { browser: 'Chrome', steps: ['At the bottom of the page, find “Pop-ups blocked”.', 'Tap “Always show”.'] }
    }
    if (!/FxiOS|EdgiOS|OPiOS|OPT\//.test(userAgent) && /Safari/.test(userAgent)) {
      return {
        browser: 'Safari',
        steps: ['Open the Settings app, then Apps → Safari.', 'Turn off “Block Pop-ups”. This applies to every site.'],
      }
    }
    return unknown(site)
  }
  if (/Firefox\//.test(userAgent)) {
    // Firefox for Android has no setting for a single site.
    if (android) return unknown(site)
    return {
      browser: 'Firefox',
      steps: [
        'In the bar at the top of the page, choose “Preferences” (“Options” on Windows). If the bar is gone, use the blocked-window icon in the address bar.',
        `Choose “Allow pop-ups for ${site}”.`,
      ],
    }
  }
  if (/OPR\/|SamsungBrowser|YaBrowser|Vivaldi/.test(userAgent)) return unknown(site)
  if (/Edg(?:A)?\//.test(userAgent)) {
    if (android) return unknown(site)
    return {
      browser: 'Edge',
      steps: ['Click the blocked-window icon in the address bar.', `Choose to always allow pop-ups from ${site}, then “Done”.`],
    }
  }
  if (/Chrome\//.test(userAgent)) {
    return android
      ? { browser: 'Chrome', steps: ['At the bottom of the page, find the blocked pop-up message.', 'Tap “Always show”.'] }
      : {
          browser: 'Chrome',
          steps: [
            'Click “Pop-up blocked”, or its icon, in the address bar.',
            `Choose “Always allow pop-ups and redirects from ${site}”, then “Done”.`,
          ],
        }
  }
  if (/Macintosh/.test(userAgent) && /Safari\//.test(userAgent)) {
    return {
      browser: 'Safari',
      steps: ['In the menu bar, choose Safari → Settings → Websites → Pop-up Windows.', `Next to ${site}, choose “Allow”.`],
    }
  }
  return unknown(site)
}

function unknown(site: string): PopupHelp {
  return {
    browser: 'your browser',
    steps: [`Look for a pop-up setting in the browser’s site settings and allow ${site}.`, 'If there is none, choose Sign in here each time.'],
  }
}
