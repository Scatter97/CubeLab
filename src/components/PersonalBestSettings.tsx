import { Checkbox } from '@/components/ui/controls'
import { Button } from '@/components/ui/elements'
import { useState } from 'react'
import { PERSONAL_BEST_KINDS, type PersonalBestKind } from '../lib/personalBestBackup'
import { prefersLessMotion } from '../lib/motion'
import type { Settings } from '../types'
import { PbCelebration } from './PbCelebration'
import { SettingToggle } from './SettingRow'

const KINDS: Record<PersonalBestKind, { label: string; size: number }> = {
  single: { label: 'Single', size: 1 },
  ao5: { label: 'ao5', size: 5 },
  ao12: { label: 'ao12', size: 12 },
}
const ID = 'pb-celebration-setting'
const LABEL = 'PB celebration'
const KEYWORDS = 'pb record single ao5 ao12 average confetti fireworks party animation effects card picture image share save'

export function PersonalBestSettings({ pbCelebration: choice, onChange }: Pick<Settings, 'pbCelebration'> & {
  onChange: (next: Partial<Settings>) => void
}) {
  const [preview, setPreview] = useState<{ from: Element; key: number } | null>(null)
  // While it is off none of them is ticked. Ticking one switches it on with only that one.
  const ticked = (kind: PersonalBestKind) => choice.enabled && choice[kind]
  const tick = (kind: PersonalBestKind, on: boolean) => {
    const kinds = { single: ticked('single'), ao5: ticked('ao5'), ao12: ticked('ao12'), [kind]: on }
    // Without its last kind it is off, and the switch brings that kind back.
    onChange({ pbCelebration: Object.values(kinds).some(Boolean) ? { enabled: true, ...kinds } : { ...choice, enabled: false } })
  }
  return (
    <section className="settings-section" aria-labelledby="settings-personal-bests-title">
      <h4 className="settings-subheading" id="settings-personal-bests-title">Personal bests</h4>
      <div className="best-setting">
        <SettingToggle id={ID} testId={ID} label={LABEL} keywords={KEYWORDS}
          description={prefersLessMotion()
            ? 'A label above the time after a new best. Share on it shows the PB card. This device asks for less motion, so there is no confetti.'
            : 'Confetti and fireworks after a new best, with a Share button that shows its PB card. The next solve ends them.'}
          checked={choice.enabled} onChange={enabled => onChange({ pbCelebration: { ...choice, enabled } })} />
        <div className="best-kinds">
          {PERSONAL_BEST_KINDS.map(kind => (
            <label key={kind} className="settings-checkbox" data-keywords={KEYWORDS}>
              <Checkbox data-testid={`${ID}-${kind}`} aria-label={`${LABEL}: ${kind}`}
                checked={ticked(kind)} onCheckedChange={on => tick(kind, on)} />
              <span>{KINDS[kind].label}</span>
            </label>
          ))}
          {prefersLessMotion() ? null : (
            <Button type="button" className="settings-action" onClick={({ currentTarget: from }) =>
              setPreview(last => ({ from, key: (last?.key ?? 0) + 1 }))}>Preview</Button>
          )}
        </div>
      </div>
      {preview ? (
        <PbCelebration key={preview.key} from={preview.from} onDone={() => setPreview(null)}
          sizes={PERSONAL_BEST_KINDS.filter(kind => choice[kind]).map(kind => KINDS[kind].size)} />
      ) : null}
    </section>
  )
}
