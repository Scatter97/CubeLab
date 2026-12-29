import { Checkbox } from '@/components/ui/controls'
import { Button } from '@/components/ui/elements'
import { useState, type ReactNode } from 'react'
import { PERSONAL_BEST_KINDS, type PersonalBestKind } from '../lib/personalBestBackup'
import { prefersLessMotion } from '../lib/motion'
import type { PersonalBestChoice, Settings } from '../types'
import { PbCelebration } from './PbCelebration'
import { SettingToggle } from './SettingRow'

const KINDS: Record<PersonalBestKind, { label: string; size: number }> = {
  single: { label: 'Single', size: 1 },
  ao5: { label: 'ao5', size: 5 },
  ao12: { label: 'ao12', size: 12 },
}

function BestSetting({ id, label, description, keywords, choice, onChange, children }: {
  id: string
  label: string
  description: string
  keywords: string
  choice: PersonalBestChoice
  onChange: (next: PersonalBestChoice) => void
  children?: ReactNode
}) {
  // While it is off none of them is ticked. Ticking one switches it on with only that one.
  const ticked = (kind: PersonalBestKind) => choice.enabled && choice[kind]
  const tick = (kind: PersonalBestKind, on: boolean) => {
    const kinds = { single: ticked('single'), ao5: ticked('ao5'), ao12: ticked('ao12'), [kind]: on }
    // Without its last kind it is off, and the switch brings that kind back.
    onChange(Object.values(kinds).some(Boolean) ? { enabled: true, ...kinds } : { ...choice, enabled: false })
  }
  return (
    <div className="best-setting">
      <SettingToggle id={id} testId={id} label={label} description={description} keywords={keywords}
        checked={choice.enabled} onChange={enabled => onChange({ ...choice, enabled })} />
      <div className="best-kinds">
        {PERSONAL_BEST_KINDS.map(kind => (
          <label key={kind} className="settings-checkbox" data-keywords={keywords}>
            <Checkbox data-testid={`${id}-${kind}`} aria-label={`${label}: ${kind}`}
              checked={ticked(kind)} onCheckedChange={on => tick(kind, on)} />
            <span>{KINDS[kind].label}</span>
          </label>
        ))}
        {children}
      </div>
    </div>
  )
}

export function PersonalBestSettings({ pbCard, pbCelebration, onChange }: Pick<Settings, 'pbCard' | 'pbCelebration'> & {
  onChange: (next: Partial<Settings>) => void
}) {
  const [preview, setPreview] = useState<{ from: Element; key: number } | null>(null)
  return (
    <section className="settings-section" aria-labelledby="settings-personal-bests-title">
      <h4 className="settings-subheading" id="settings-personal-bests-title">Personal bests</h4>
      <BestSetting id="pb-card-setting" label="PB card message" keywords="pb record single ao5 ao12 average picture image share save popup offer"
        description="After a new best, offers a picture of it to save or share. Solve menus always have the card."
        choice={pbCard} onChange={next => onChange({ pbCard: next })} />
      <BestSetting id="pb-celebration-setting" label="PB celebration" keywords="pb record single ao5 ao12 average confetti fireworks party animation effects"
        description={prefersLessMotion()
          ? 'This device asks for less motion, so a new best only gets a label above the time.'
          : 'Confetti and fireworks after a new best. The next solve ends them.'}
        choice={pbCelebration} onChange={next => onChange({ pbCelebration: next })}>
        {prefersLessMotion() ? null : (
          <Button type="button" className="settings-action" onClick={({ currentTarget: from }) =>
            setPreview(last => ({ from, key: (last?.key ?? 0) + 1 }))}>Preview</Button>
        )}
      </BestSetting>
      {preview ? (
        <PbCelebration key={preview.key} from={preview.from} onDone={() => setPreview(null)}
          sizes={PERSONAL_BEST_KINDS.filter(kind => pbCelebration[kind]).map(kind => KINDS[kind].size)} />
      ) : null}
    </section>
  )
}
