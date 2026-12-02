import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Delta, Money } from '@/components/finance'
import { Segmented } from '@/components/ui/misc'
import { SettingsPage } from '@/features/settings/settings-page'
import { renderWithApp } from './harness'

const lists = (channel: string) => (channel.endsWith(':list') ? [] : null)

describe('Money', () => {
  it('formats TND with three decimals in the French number format', async () => {
    renderWithApp(<Money value={1234567} />)
    expect(await screen.findByText(/1\s234,567/)).toBeInTheDocument()
    expect(screen.getByText('TND')).toBeInTheDocument()
  })

  it('follows the number format setting and the currency’s decimals', async () => {
    renderWithApp(<Money value={1050} currency="EUR" />, lists, { numberFormat: 'en' })
    expect(await screen.findByText('10.50')).toBeInTheDocument()
  })

  it('colours signed amounts and shows an explicit plus sign', async () => {
    renderWithApp(<Money value={2500} sign="always" tone="signed" code={false} />)
    const el = await screen.findByText(/\+2,500/)
    expect(el).toHaveClass('text-positive')
  })

  it('can put the currency code before the figure', async () => {
    const { container } = renderWithApp(<Money value={3000} code="before" trim />)
    await waitFor(() => expect(container.textContent).toMatch(/^TND\s*3$/))
  })
})

describe('Delta', () => {
  it('treats a rise as good by default and as bad for expenses', async () => {
    renderWithApp(
      <>
        <Delta value={0.25} />
        <span data-testid="exp">
          <Delta value={0.25} goodWhenUp={false} />
        </span>
      </>
    )
    const all = await screen.findAllByText('+25%')
    expect(all[0]).toHaveClass('text-positive')
    expect(all[1]).toHaveClass('text-negative')
  })

  it('shows a dash when there is nothing to compare with', async () => {
    renderWithApp(<Delta value={null} />)
    expect(await screen.findByText('—')).toBeInTheDocument()
  })
})

describe('Segmented', () => {
  it('marks the selected option and reports clicks', () => {
    const onChange = vi.fn()
    render(<Segmented value="a" onChange={onChange} options={[{ value: 'a', label: 'One' }, { value: 'b', label: 'Two' }]} />)
    expect(screen.getByRole('radio', { name: 'One' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Two' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })
})

describe('Exchange rate form', () => {
  it('rejects an invalid rate without saving, then saves a valid one in micros', async () => {
    const user = userEvent.setup()
    const saved: unknown[] = []
    const { invoke } = renderWithApp(<SettingsPage />, (channel, input) => {
      if (channel === 'rates:save') {
        saved.push(input)
        return { id: 1, ...(input as object), createdAt: '' }
      }
      return lists(channel)
    })
    await user.click(await screen.findByRole('button', { name: /Exchange rates/ }))
    const rate = await screen.findByPlaceholderText('3.3850')

    await user.type(rate, 'abc')
    await user.click(screen.getByRole('button', { name: /Add rate/ }))
    expect(await screen.findByText(/Enter a positive rate/)).toBeInTheDocument()
    expect(invoke.mock.calls.some(([c]) => c === 'rates:save')).toBe(false)

    await user.clear(rate)
    await user.type(rate, '3.385')
    await user.click(screen.getByRole('button', { name: /Add rate/ }))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]).toMatchObject({ currency: 'EUR', rate: 3_385_000 })
  })
})
