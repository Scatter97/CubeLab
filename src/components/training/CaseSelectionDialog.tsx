import { Checkbox, Toggle } from '@/components/ui/controls'
import { Button, Input } from '@/components/ui/elements'
import { useDeferredValue, useState } from 'react'
import { trainingCasesOf } from '../../lib/training/catalog/trainingCases'
import { trainingSetName } from '../../lib/training/names'
import { trainingSetPreferences } from '../../lib/training/setPreferences'
import {
  hasRecognition,
  type TrainingCaseId,
  type TrainingData,
  type TrainingPreset,
  type TrainingSetId,
} from '../../lib/training/types'
import type { TrainingController } from '../../lib/training/controller'
import { TrainingDialog } from './TrainingDialog'
import { AdaptiveSelect } from '../ShadcnSelectAdapter'
import { CaseDiagram } from './CaseDiagram'

interface CaseSelectionProps {
  data: TrainingData
  setId: TrainingSetId
  onClose: () => void
  controller: TrainingController
  locked?: boolean
  draft?: {
    caseIds: readonly TrainingCaseId[]
    includeSetupMoves: boolean
    onApply: (ids: readonly TrainingCaseId[], includeSetupMoves: boolean) => void
  }
}

/**
 * Case-only case selection and presets. Algorithm revision editing is
 * temporarily retired; built-in verified setups still drive generation.
 */
export function CaseSelectionDialog({
  data,
  controller,
  setId,
  onClose,
  locked = false,
  draft,
}: CaseSelectionProps) {
  const [search, setSearch] = useState('')
  const query = useDeferredValue(search.trim().toLowerCase())
  const [chosenFamily, setFamily] = useState<string | null>(null)
  const [difficultOnly, setDifficultOnly] = useState(false)
  const [presetName, setPresetName] = useState('')
  const [editingPreset, setEditingPreset] = useState('')
  const [deletedPreset, setDeletedPreset] = useState<TrainingPreset | null>(null)
  const prefs = trainingSetPreferences(data.preferences, setId)
  const [draftIds, setDraftIds] = useState(() => draft?.caseIds ?? [])
  const [draftRecognition, setDraftRecognition] = useState(
    () => draft?.includeSetupMoves ?? false,
  )
  const selected = draft ? draftIds : prefs.enabledCaseIds
  const all = trainingCasesOf(setId)
  // Drawing all 472 ZBLL cases at once is slow, so it opens on one family. A
  // search or filter still looks through every case until a family is chosen.
  const [firstFamily] = useState(() => setId === 'zbll' ? all.find((c) => c.id === selected[0])?.groupId ?? 'T' : '')
  const family = chosenFamily ?? (query || difficultOnly ? '' : firstFamily)
  const visible = all.filter(
    (c) =>
      (!family || c.groupId === family) &&
      (!difficultOnly || prefs.difficultCaseIds.includes(c.id as TrainingCaseId)) &&
      c.name.toLowerCase().includes(query),
  )

  const choose = (ids: readonly TrainingCaseId[]) => {
    if (draft) setDraftIds(ids)
    else void controller.setEnabledCases(setId, ids)
  }

  return (
    <TrainingDialog title={`Edit ${trainingSetName(setId)} cases`} onClose={onClose}>
      <div className="training-actions">
        <label>
          Search cases
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            type="search"
          />
        </label>
        <label>
          Case family
          <AdaptiveSelect
            ariaLabel="Case family"
            value={family}
            options={[
              { value: '', label: 'All families' },
              ...[...new Set(all.map((c) => c.groupId))].map((id) => ({
                value: id,
                label: id.replaceAll('-', ' '),
              })),
            ]}
            onChange={setFamily}
          />
        </label>
        <label>
          <Checkbox
            checked={difficultOnly}
            onCheckedChange={next => setDifficultOnly(next)}
          />{' '}
          Difficult only
        </label>
      </div>
      <div className="training-actions">
        <Button
          type="button"
          className="button button-secondary"
          disabled={locked}
          onClick={() => choose(all.map((c) => c.id as TrainingCaseId))}
        >
          Select all
        </Button>
        <Button
          type="button"
          className="button button-secondary"
          disabled={locked}
          onClick={() => choose([])}
        >
          Clear selection
        </Button>
        <Button
          type="button"
          className="button button-secondary"
          disabled={locked || !visible.length}
          onClick={() => choose(visible.map((c) => c.id as TrainingCaseId))}
        >
          Use filtered cases
        </Button>
        <Button
          type="button"
          className="button button-secondary"
          disabled={locked || !visible.length}
          onClick={() => choose([...new Set([...selected, ...visible.map((c) => c.id as TrainingCaseId)])])}
        >
          Add filtered cases
        </Button>
        <Button
          type="button"
          className="button button-secondary"
          disabled={locked}
          onClick={() => choose(prefs.difficultCaseIds)}
        >
          Practice difficult cases
        </Button>
        <span>{selected.length} selected</span>
      </div>
      {draft ? (
        <div className="training-actions">
          <Button
            type="button"
            className="button button-primary"
            disabled={locked}
            onClick={() => draft.onApply(draftIds, draftRecognition)}
          >
            Apply selection
          </Button>
          <Button type="button" className="button button-secondary" onClick={onClose}>
            Cancel
          </Button>
          {hasRecognition(setId) ? (
            <label>
              <Checkbox
                checked={draftRecognition}
                onCheckedChange={next => setDraftRecognition(next)}
              />{' '}
              Recognition session (BETA)
            </label>
          ) : null}
        </div>
      ) : null}
      {visible.length ? null : <p className="training-muted" role="status">No cases match.</p>}
      <div className="training-case-grid">
        {visible.map((c) => {
          const id = c.id as TrainingCaseId
          return (
            <article key={id} className="training-case">
              <CaseDiagram caseId={id} />
              <label>
                <Checkbox
                  disabled={locked}
                  checked={selected.includes(id)}
                  onCheckedChange={next =>
                    choose(
                      next
                        ? [...selected, id]
                        : selected.filter((x) => x !== id),
                    )
                  }
                />
                {c.name}
              </label>
              {controller ? (
                <Toggle
                  type="button"
                  disabled={locked}
                  aria-pressed={prefs.difficultCaseIds.includes(id)}
                  aria-label={`Mark ${c.name} difficult`}
                  onClick={() => controller.toggleDifficult(id)}
                >
                  {prefs.difficultCaseIds.includes(id) ? '★ Difficult' : '☆ Difficult'}
                </Toggle>
              ) : null}
            </article>
          )
        })}
      </div>
      {controller ? (
        <section className="training-preset-editor">
          <h3>My presets</h3>
          <label>
            Saved preset
            <AdaptiveSelect
              ariaLabel="Saved preset"
              disabled={locked}
              value={editingPreset}
              options={[
                { value: '', label: 'New preset' },
                ...data.presets
                  .filter((p) => p.setId === setId)
                  .map((p) => ({ value: p.id, label: p.name })),
              ]}
              onChange={(nextValue) => {
                setEditingPreset(nextValue)
                setPresetName(
                  data.presets.find((p) => p.id === nextValue)?.name ?? '',
                )
              }}
            />
          </label>
          <label>
            Preset name
            <Input
              disabled={locked}
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              maxLength={100}
            />
          </label>
          <div className="training-actions">
            <Button
              type="button"
              className="button button-secondary"
              disabled={locked || !presetName.trim() || !selected.length}
              onClick={() => {
                controller.savePreset(
                  presetName,
                  editingPreset || undefined,
                  draft
                    ? {
                        setId,
                        caseIds: draftIds,
                        includeSetupMoves: draftRecognition,
                      }
                    : undefined,
                )
              }}
            >
              {editingPreset ? 'Save name and current selection' : 'Save current selection'}
            </Button>
            {editingPreset ? (
              <>
                <Button
                  type="button"
                  className="button button-secondary"
                  disabled={locked}
                  onClick={() => {
                    if (draft) {
                      const preset = data.presets.find(
                        (item) => item.id === editingPreset,
                      )
                      if (preset) {
                        setDraftIds(preset.caseIds)
                        setDraftRecognition(preset.includeSetupMoves)
                      }
                    } else {
                      void controller.applyPreset(editingPreset)
                      onClose()
                    }
                  }}
                >
                  Use preset
                </Button>
                <Button
                  type="button"
                  className="button button-secondary"
                  disabled={locked}
                  onClick={() => {
                    const deleted = controller.deletePreset(editingPreset)
                    if (deleted instanceof Promise) {
                      void deleted.then((value) => {
                        if (value) setDeletedPreset(value)
                      })
                    } else if (deleted) {
                      setDeletedPreset(deleted)
                    }
                    setEditingPreset('')
                    setPresetName('')
                  }}
                >
                  Delete preset
                </Button>
              </>
            ) : null}
          </div>
          {deletedPreset ? (
            <div className="training-actions" role="status">
              <span>Preset deleted.</span>
              <Button
                type="button"
                className="button button-secondary button-small"
                onClick={() => {
                  if (controller.restorePreset(deletedPreset)) setDeletedPreset(null)
                }}
              >
                Undo
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </TrainingDialog>
  )
}
