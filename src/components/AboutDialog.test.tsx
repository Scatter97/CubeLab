import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CUBELAB_VERSION } from '../lib/version'
import { AboutDialog } from './AboutDialog'

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) {
      this.open = true
    }),
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) {
      this.open = false
    }),
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('AboutDialog', () => {
  it('renders the same version and legal links as Settings → About', () => {
    render(<AboutDialog open onClose={vi.fn()} />)

    const dialog = screen.getByRole('dialog', { name: 'About' })
    expect(dialog).toBeVisible()
    expect(within(dialog).getByRole('heading', { name: 'Version and legal' })).toBeInTheDocument()
    expect(within(dialog).getByText(CUBELAB_VERSION)).toBeInTheDocument()

    const legal = within(dialog).getByRole('navigation', { name: 'Legal' })
    const privacy = within(legal).getByRole('link', { name: 'Privacy Policy' })
    const terms = within(legal).getByRole('link', { name: 'Terms of Service' })
    for (const [link, href] of [
      [privacy, '/privacy'],
      [terms, '/terms'],
    ] as const) {
      expect(link).toHaveAttribute('href', href)
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
  })

  it('closes on Done, Close button, backdrop click, and Escape cancel', () => {
    const onClose = vi.fn()
    render(<AboutDialog open onClose={onClose} />)

    const dialog = screen.getByRole('dialog', { name: 'About' })
    fireEvent.click(screen.getByTestId('about-done'))
    fireEvent.click(screen.getByTestId('about-close'))
    fireEvent.click(dialog)
    fireEvent(dialog, new Event('cancel', { cancelable: true }))

    expect(onClose).toHaveBeenCalledTimes(4)
  })

  it('does not render body content when closed', () => {
    render(<AboutDialog open={false} onClose={vi.fn()} />)
    expect(screen.queryByText(CUBELAB_VERSION)).toBeNull()
  })
})
