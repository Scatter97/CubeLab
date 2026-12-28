import { useState } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ExperimentalUiProvider } from '../hooks/useExperimentalUi'
import { Select } from './Select'
import { AdaptiveSelect } from './ShadcnSelectAdapter'
import { ToolPanel } from './ToolPanel'
import { SessionPanel } from './SessionPanel'
import AnalyticsPage from './AnalyticsPage'
import { DEFAULT_SETTINGS } from '../lib/storage'
import type { Session } from '../types'

beforeEach(() => {
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = vi.fn()
  }
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = vi.fn(() => false)
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = vi.fn()
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = vi.fn()
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const sampleSessions: Session[] = [
  {
    id: 's1',
    name: 'Morning',
    event: '333',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    solves: [
      {
        id: 'a1',
        event: '333',
        rawMs: 11_000,
        penalty: 'none',
        scramble: 'R U',
        comment: '',
        createdAt: 1_700_000_001_000,
      },
    ],
  },
  {
    id: 's2',
    name: 'Evening',
    event: '333',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    solves: [
      {
        id: 'b1',
        event: '333',
        rawMs: 12_000,
        penalty: 'dnf',
        scramble: 'F R',
        comment: '',
        createdAt: 1_700_000_002_000,
      },
    ],
  },
]

describe('Experimental UI components', () => {
  it('switches Select to shadcn/ui Select when enabled and preserves legacy otherwise', () => {
    function Harness({ enabled }: { enabled: boolean }) {
      const [value, setValue] = useState('all')
      return (
        <ExperimentalUiProvider enabled={enabled}>
          <Select
            value={value}
            onChange={setValue}
            ariaLabel="Penalty"
            testId="penalty"
            options={[
              { value: 'all', label: 'All results' },
              { value: 'none', label: 'Normal' },
              { value: '+2', label: '+2' },
              { value: 'dnf', label: 'DNF' },
            ]}
          />
        </ExperimentalUiProvider>
      )
    }

    const view = render(<Harness enabled={false} />)
    expect(screen.getByTestId('penalty')).not.toHaveAttribute('data-slot')
    view.unmount()

    render(<Harness enabled />)
    const trigger = screen.getByTestId('penalty')
    expect(trigger).toHaveAttribute('data-slot', 'select-trigger')
    expect(trigger).toHaveTextContent('All results')

    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
    fireEvent.click(trigger)
    const dnf = screen.getByTestId('penalty-option-dnf')
    expect(dnf).toHaveAttribute('data-slot', 'select-item')
    fireEvent.click(dnf)
    expect(trigger).toHaveTextContent('DNF')
  })

  it('portals shadcn Select inside a native dialog when nested in one', () => {
    render(
      <ExperimentalUiProvider enabled>
        <dialog open data-testid="host-dialog">
          <Select
            value="down"
            onChange={vi.fn()}
            ariaLabel="Inspection"
            testId="inspection"
            options={[
              { value: 'down', label: 'Count down' },
              { value: 'up', label: 'Count up' },
            ]}
          />
        </dialog>
      </ExperimentalUiProvider>,
    )
    const dialog = screen.getByTestId('host-dialog')
    const trigger = screen.getByTestId('inspection')
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
    fireEvent.click(trigger)
    const content = within(dialog).getByRole('listbox')
    expect(content).toHaveAttribute('data-slot', 'select-content')
  })

  it('renders grouped Select as a searchable shadcn Popover + Command combobox', () => {
    const onChange = vi.fn()
    render(
      <ExperimentalUiProvider enabled>
        <Select
          value="333"
          onChange={onChange}
          ariaLabel="Event"
          testId="event-picker"
          groups={[
            { first: '333', label: 'WCA' },
            { first: 'fto', label: 'Minxes & FTO' },
          ]}
          options={[
            { value: '333', label: '3×3×3' },
            { value: '222', label: '2×2×2' },
            { value: 'fto', label: 'Face-Turning Octahedron' },
          ]}
        />
      </ExperimentalUiProvider>,
    )
    const trigger = screen.getByTestId('event-picker')
    expect(trigger).toHaveTextContent('3×3×3')
    fireEvent.click(trigger)

    // Only the currently selected item starts highlighted (no separate hovered row).
    expect(screen.getByTestId('event-picker-option-333')).toHaveAttribute('data-selected', 'true')
    expect(screen.getByTestId('event-picker-option-222')).toHaveAttribute('data-selected', 'false')

    // Moving the cursor off the dropdown dehovers everything.
    fireEvent.pointerMove(screen.getByTestId('event-picker-option-222'))
    expect(screen.getByTestId('event-picker-option-222')).toHaveAttribute('data-selected', 'true')
    fireEvent.pointerLeave(screen.getByRole('listbox', { name: 'Event' }))
    expect(screen.getByTestId('event-picker-option-222')).toHaveAttribute('data-selected', 'false')
    expect(screen.getByTestId('event-picker-option-333')).toHaveAttribute('data-selected', 'false')

    const search = screen.getByPlaceholderText('Search events…')
    fireEvent.change(search, { target: { value: 'fto' } })
    expect(screen.queryByTestId('event-picker-option-333')).toBeNull()
    const fto = screen.getByTestId('event-picker-option-fto')
    fireEvent.click(fto)
    expect(onChange).toHaveBeenCalledWith('fto')
    expect(screen.queryByPlaceholderText('Search events…')).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it('switches AdaptiveSelect between native select and shadcn Select with empty values and groups', () => {
    const onChange = vi.fn()
    const view = render(
      <ExperimentalUiProvider enabled={false}>
        <AdaptiveSelect
          ariaLabel="Preset"
          testId="preset"
          value=""
          options={[
            { value: '', label: 'Choose preset' },
            { value: 'p1', label: 'OLL basics' },
          ]}
          onChange={onChange}
        />
      </ExperimentalUiProvider>,
    )
    expect(screen.getByTestId('preset').tagName).toBe('SELECT')
    view.unmount()

    function ControlledScope() {
      const [value, setValue] = useState('')
      return (
        <ExperimentalUiProvider enabled>
          <AdaptiveSelect
            ariaLabel="Scope"
            testId="scope"
            value={value}
            options={[{ value: '', label: 'Current session' }]}
            optionGroups={[
              { label: 'Events', options: [{ value: 'event:333', label: '3×3×3' }] },
            ]}
            onChange={(next) => {
              setValue(next)
              onChange(next)
            }}
          />
        </ExperimentalUiProvider>
      )
    }

    render(<ControlledScope />)
    const trigger = screen.getByTestId('scope')
    expect(trigger.tagName).toBe('BUTTON')
    expect(trigger).toHaveTextContent('Current session')
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
    fireEvent.click(trigger)
    expect(screen.getByText('Events')).toBeVisible()
    fireEvent.click(screen.getByTestId('scope-option-event:333'))
    expect(onChange).toHaveBeenCalledWith('event:333')
    expect(trigger).toHaveTextContent('3×3×3')

    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
    fireEvent.click(trigger)
    fireEvent.click(screen.getByTestId('scope-option-'))
    expect(onChange).toHaveBeenLastCalledWith('')
    expect(trigger).toHaveTextContent('Current session')
  })

  it('renders ToolPanel Function menu as shadcn DropdownMenu when enabled', () => {
    const onSelectTool = vi.fn()
    render(
      <ExperimentalUiProvider enabled>
        <ToolPanel
          scramble="R U R' U'"
          event="333"
          mode="net"
          activeTool="drawScramble"
          openTools={['drawScramble', 'metronome']}
          onSelectTool={onSelectTool}
        />
      </ExperimentalUiProvider>,
    )
    const trigger = screen.getByTestId('tool-select-button')
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
    fireEvent.click(trigger)
    const menu = screen.getByTestId('tool-select-menu')
    expect(menu).toHaveAttribute('data-slot', 'dropdown-menu-content')
    expect(within(menu).getByRole('menuitemradio', { name: /Metronome/ })).toHaveAttribute(
      'data-disabled',
    )
    fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Time Trend' }))
    expect(onSelectTool).toHaveBeenCalledWith('timeTrend')
  })

  it('renders Analytics sessions multi-select as shadcn Popover when enabled', () => {
    render(
      <ExperimentalUiProvider enabled>
        <AnalyticsPage
          sessions={sampleSessions}
          initialEvent="333"
          settings={{ ...DEFAULT_SETTINGS, experimentalUiComponents: true }}
          onChange={vi.fn()}
        />
      </ExperimentalUiProvider>,
    )
    const trigger = screen.getByTestId('analytics-sessions-trigger')
    fireEvent.click(trigger)
    const popover = screen.getByRole('group', { name: 'Session filters' })
    expect(popover).toHaveAttribute('data-slot', 'popover-content')
    expect(within(popover).getByTestId('analytics-sessions-all')).toBeChecked()
    expect(within(popover).getByTestId('analytics-sessions-all')).toHaveAttribute('data-slot', 'checkbox')
    fireEvent.click(within(popover).getByTestId('analytics-session-option-s2'))
    expect(trigger).toHaveTextContent('Morning')
    expect(within(popover).getByTestId('analytics-sessions-all')).toBePartiallyChecked()
    fireEvent.click(within(popover).getByTestId('analytics-sessions-all'))
    expect(within(popover).getByTestId('analytics-session-option-s2')).toBeChecked()
    const tab = screen.getAllByRole('tab')[0]!
    expect(tab).toHaveAttribute('data-slot', 'tabs-trigger')
    fireEvent.keyDown(tab, { key: 'ArrowRight' })
    expect(screen.getAllByRole('tab')[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('renders SessionPanel picker as shadcn Popover when enabled', () => {
    const onSelect = vi.fn()
    render(
      <ExperimentalUiProvider enabled>
        <SessionPanel
          sessions={sampleSessions}
          activeSessionId="s1"
          locked={false}
          onSelect={onSelect}
          onOpenSessionSettings={vi.fn()}
          onReorder={vi.fn()}
        />
      </ExperimentalUiProvider>,
    )
    const trigger = screen.getByTestId('session-select')
    fireEvent.click(trigger)
    const popover = screen.getByRole('group', { name: 'Session list' })
    expect(popover).toHaveAttribute('data-slot', 'popover-content')
    expect(within(popover).getByTestId('session-drag-handle-s1')).toBeVisible()
    fireEvent.click(within(popover).getByTestId('session-option-s2'))
    expect(onSelect).toHaveBeenCalledWith('s2')
  })
})
