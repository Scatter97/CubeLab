import { useEffect, useState } from 'react'
import { Checkbox } from '@/components/ui/controls'
import { Label } from '@/components/ui/elements'
import { primeAlertAudio } from '../lib/alerts'
import { speakInspectionCall, watchVoice } from '../lib/inspectionVoice'

export function InspectionVoiceSetting({ enabled, volume, onChange }: {
  enabled: boolean
  volume: number
  onChange: (enabled: boolean) => void
}) {
  const [voiceAvailable, setVoiceAvailable] = useState(true)
  useEffect(() => watchVoice(setVoiceAvailable), [])
  return (
    <div className="settings-row">
      <div className="settings-row-copy">
        <Label
          className="settings-row-label"
          htmlFor="inspection-voice"
          data-keywords="voice speech speak spoken judge call eight twelve 8 12 seconds sound"
        >
          Say 8 and 12 seconds aloud
        </Label>
        <span className="settings-row-description" id="inspection-voice-help" data-testid="inspection-voice-help">
          {voiceAvailable
            ? 'As a judge calls them. Replaces the warning tone.'
            : 'This browser has no English voice installed, so two short beeps play at 8 and 12 seconds instead.'}
        </span>
      </div>
      <Checkbox
        id="inspection-voice"
        data-testid="inspection-voice" switchStyle
        aria-describedby="inspection-voice-help"
        checked={enabled}
        onCheckedChange={next => {
          onChange(next)
          if (!next) return
          // The click also lets the browser play sound later without another one.
          primeAlertAudio()
          speakInspectionCall(8, volume)
        }}
      />
    </div>
  )
}
