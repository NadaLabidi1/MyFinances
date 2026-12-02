import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  Archive, ArchiveRestore, ArrowLeftRight, Database, Download, Ellipsis, FolderOpen, Info, Palette, Pencil, Plus, RotateCcw, Save,
  SlidersHorizontal, Tags, Trash2, Upload
} from 'lucide-react'
import { DATE_FORMATS, formatDate, isIsoDate } from '@shared/dates'
import { CURRENCIES, NUMBER_FORMATS, formatRate, parseRate, type Currency, type NumberFormat } from '@shared/money'
import { CATEGORY_ICONS, PALETTE } from '@shared/categories'
import type { AppSettings, BackupInfo, Category, CategoryKind, ExportResult } from '@shared/types'
import { call } from '@/lib/api'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi, useApiMutation } from '@/lib/query'
import { cn } from '@/lib/utils'
import { Page } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Badge, Panel, SectionHeader, Segmented, Switch } from '@/components/ui/misc'
import { DropdownMenu } from '@/components/ui/menu'
import { CategoryIcon, ColorSwatches, ICONS, accountOptions } from '@/components/finance'

const SECTIONS = [
  { id: 'general', label: 'General', icon: SlidersHorizontal },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'categories', label: 'Categories', icon: Tags },
  { id: 'rates', label: 'Exchange rates', icon: ArrowLeftRight },
  { id: 'data', label: 'Data & backup', icon: Database },
  { id: 'about', label: 'About', icon: Info }
] as const
type SectionId = (typeof SECTIONS)[number]['id']

export function SettingsPage() {
  const { nav } = useApp()
  const fromNav = SECTIONS.find((s) => s.id === nav.params.section)?.id
  const [section, setSection] = useState<SectionId>(fromNav ?? 'general')
  useEffect(() => {
    if (fromNav) setSection(fromNav)
  }, [fromNav])

  return (
    <Page>
      <div className="mx-auto flex max-w-[1060px] gap-8">
        <nav className="sticky top-0 w-48 shrink-0 self-start">
          <ul className="flex flex-col gap-0.5">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setSection(s.id)}
                  className={cn(
                    'flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-sm text-fg-2 transition-colors hover:bg-muted hover:text-fg [&_svg]:size-4 [&_svg]:text-fg-3',
                    section === s.id && 'bg-muted font-medium text-fg'
                  )}
                >
                  <s.icon />
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 flex-1 pb-10">
          {section === 'general' && <GeneralSection />}
          {section === 'appearance' && <AppearanceSection />}
          {section === 'categories' && <CategoriesSection />}
          {section === 'rates' && <RatesSection />}
          {section === 'data' && <DataSection />}
          {section === 'about' && <AboutSection />}
        </div>
      </div>
    </Page>
  )
}

function useSettingsUpdate() {
  return useApiMutation('settings:update', { success: 'Settings saved' })
}

function Row({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 border-t border-border px-4 py-3 first:border-t-0">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="text-xs text-fg-3">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  )
}

function Heading({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-lg font-semibold tracking-[-0.01em]">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-fg-3">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

// ─── General ───────────────────────────────────────────────────────────────

function GeneralSection() {
  const { settings, today } = useApp()
  const f = useFormat()
  const update = useSettingsUpdate()
  const { data: accounts = [] } = useApi('accounts:list')
  const { data: categories = [] } = useApi('categories:list')
  if (!settings) return null
  const set = (patch: Partial<AppSettings>) => update.mutate(patch)
  const catOptions = (kind: CategoryKind) => [
    { value: 'none', label: 'None' },
    ...categories
      .filter((c) => c.kind === kind && !c.archivedAt)
      .sort((a, b) => (a.parentId ?? a.id) - (b.parentId ?? b.id) || (a.parentId === null ? -1 : 1))
      .map((c) => ({ value: String(c.id), label: c.parentId ? `  ${categories.find((p) => p.id === c.parentId)?.name} › ${c.name}` : c.name }))
  ]

  return (
    <>
      <Heading title="General" description="Formats and defaults used across the app." />
      <Panel>
        <Row label="Default currency" hint="Pre-selected when you create an account. Reports and totals are always in TND.">
          <Select<Currency> className="w-32" value={settings.defaultCurrency} onChange={(v) => set({ defaultCurrency: v })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        </Row>
        <Row label="Date format">
          <Select
            className="w-48"
            value={settings.dateFormat}
            onChange={(v) => set({ dateFormat: v })}
            options={DATE_FORMATS.map((d) => ({ value: d, label: formatDate(today, d), hint: d }))}
          />
        </Row>
        <Row label="Number format">
          <Select<NumberFormat>
            className="w-48"
            value={settings.numberFormat}
            onChange={(v) => set({ numberFormat: v })}
            options={(Object.keys(NUMBER_FORMATS) as NumberFormat[]).map((k) => ({ value: k, label: NUMBER_FORMATS[k].label }))}
          />
        </Row>
        <Row label="Week starts on">
          <Select
            className="w-36"
            value={String(settings.weekStartsOn)}
            onChange={(v) => set({ weekStartsOn: Number(v) as 0 | 1 | 6 })}
            options={[
              { value: '1', label: 'Monday' },
              { value: '0', label: 'Sunday' },
              { value: '6', label: 'Saturday' }
            ]}
          />
        </Row>
      </Panel>

      <h3 className="mb-2 mt-6 text-sm font-semibold">New transaction defaults</h3>
      <Panel>
        <Row label="Default account">
          <Select
            className="w-64"
            value={settings.defaultAccountId ? String(settings.defaultAccountId) : 'none'}
            onChange={(v) => set({ defaultAccountId: v === 'none' ? null : Number(v) })}
            options={[{ value: 'none', label: 'First account' }, ...accountOptions(accounts, f.money, settings.defaultAccountId)]}
          />
        </Row>
        <Row label="Default expense category">
          <Select
            className="w-64"
            value={settings.defaultExpenseCategoryId ? String(settings.defaultExpenseCategoryId) : 'none'}
            onChange={(v) => set({ defaultExpenseCategoryId: v === 'none' ? null : Number(v) })}
            options={catOptions('expense')}
          />
        </Row>
        <Row label="Default income category">
          <Select
            className="w-64"
            value={settings.defaultIncomeCategoryId ? String(settings.defaultIncomeCategoryId) : 'none'}
            onChange={(v) => set({ defaultIncomeCategoryId: v === 'none' ? null : Number(v) })}
            options={catOptions('income')}
          />
        </Row>
      </Panel>
    </>
  )
}

// ─── Appearance ────────────────────────────────────────────────────────────

const ACCENTS = [
  { name: 'Forest', value: '#1f6b4f' },
  { name: 'Graphite', value: '#3f4650' },
  { name: 'Clay', value: '#b4583a' },
  { name: 'Olive', value: '#6b7a2f' },
  { name: 'Ochre', value: '#a8741a' },
  { name: 'Rose', value: '#a8475f' },
  { name: 'Teal', value: '#21717f' }
]

function AppearanceSection() {
  const { settings } = useApp()
  const update = useSettingsUpdate()
  const [hex, setHex] = useState(settings?.accentColor ?? '')
  useEffect(() => setHex(settings?.accentColor ?? ''), [settings?.accentColor])
  if (!settings) return null
  const validHex = /^#[0-9a-fA-F]{6}$/.test(hex)
  return (
    <>
      <Heading title="Appearance" />
      <Panel>
        <Row label="Theme" hint="System follows your Windows setting.">
          <Segmented
            value={settings.theme}
            onChange={(theme) => update.mutate({ theme })}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' }
            ]}
          />
        </Row>
        <Row label="Accent colour" hint="Used for primary buttons, selection and charts.">
          <div className="flex items-center gap-1.5">
            {ACCENTS.map((a) => (
              <button
                key={a.value}
                type="button"
                title={a.name}
                aria-label={a.name}
                onClick={() => update.mutate({ accentColor: a.value })}
                className={cn('size-6 rounded-full ring-offset-2 ring-offset-surface transition-shadow', settings.accentColor.toLowerCase() === a.value && 'ring-2 ring-fg-3')}
                style={{ background: a.value }}
              />
            ))}
          </div>
        </Row>
        <Row label="Custom accent" hint="Any hex colour. Very light colours are hard to read on buttons.">
          <span className="size-6 rounded-md border border-border" style={{ background: validHex ? hex : 'transparent' }} />
          <Input className="w-28 font-mono" value={hex} onChange={(e) => setHex(e.target.value.trim())} maxLength={7} aria-label="Hex colour" />
          <Button size="sm" disabled={!validHex || hex.toLowerCase() === settings.accentColor.toLowerCase()} onClick={() => update.mutate({ accentColor: hex.toLowerCase() })}>
            Apply
          </Button>
        </Row>
      </Panel>
    </>
  )
}

// ─── Categories ────────────────────────────────────────────────────────────

function CategoriesSection() {
  const { confirm } = useApp()
  const [kind, setKind] = useState<CategoryKind>('expense')
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<{ category?: Category; parentId?: number | null } | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)
  const { data: categories = [] } = useApi('categories:list')
  const archive = useApiMutation('categories:archive', { success: (c) => (c.archivedAt ? `${c.name} archived` : `${c.name} restored`) })
  const remove = useApiMutation('categories:delete', { success: 'Category deleted' })

  const tree = useMemo(() => {
    const visible = categories.filter((c) => c.kind === kind && (showArchived || !c.archivedAt))
    return visible.filter((c) => c.parentId === null).map((p) => ({ parent: p, children: visible.filter((c) => c.parentId === p.id) }))
  }, [categories, kind, showArchived])

  const usage = (c: Category) => c.transactionCount + categories.filter((x) => x.parentId === c.id).reduce((s, x) => s + x.transactionCount, 0)
  const onDelete = async (c: Category) => {
    if (usage(c) > 0) return setDeleting(c)
    const subs = categories.filter((x) => x.parentId === c.id).length
    const ok = await confirm({
      title: `Delete “${c.name}”?`,
      description: subs ? `Its ${subs} subcategor${subs === 1 ? 'y is' : 'ies are'} deleted too. Budgets for it are removed.` : 'Budgets for it are removed.',
      confirmLabel: 'Delete',
      destructive: true
    })
    if (ok) remove.mutate({ id: c.id, reassignTo: null })
  }

  const row = (c: Category, child: boolean) => (
    <li key={c.id} className={cn('group flex h-11 items-center gap-3 border-t border-border pr-2', child ? 'pl-12' : 'pl-4', c.archivedAt && 'text-fg-3')}>
      <CategoryIcon icon={c.icon} color={c.color} size={child ? 'sm' : 'md'} />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {c.name}
        {c.archivedAt && <Badge className="ml-2">Archived</Badge>}
      </span>
      <span className="text-xs text-fg-4 tnum">{c.transactionCount > 0 ? `${c.transactionCount} transactions` : ''}</span>
      {!child && !c.archivedAt && (
        <Button size="xs" variant="ghost" className="opacity-0 group-hover:opacity-100" onClick={() => setEditing({ parentId: c.id })}>
          <Plus /> Subcategory
        </Button>
      )}
      <DropdownMenu
        trigger={
          <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${c.name}`} className="opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100">
            <Ellipsis />
          </Button>
        }
        items={[
          { label: 'Edit', icon: <Pencil />, onSelect: () => setEditing({ category: c }) },
          c.archivedAt
            ? { label: 'Restore', icon: <ArchiveRestore />, onSelect: () => archive.mutate({ id: c.id, archived: false }), disabled: !!(c.parentId && categories.find((p) => p.id === c.parentId)?.archivedAt) }
            : { label: 'Archive', icon: <Archive />, onSelect: () => archive.mutate({ id: c.id, archived: true }) },
          { label: 'Delete…', icon: <Trash2 />, destructive: true, separatorBefore: true, onSelect: () => void onDelete(c) }
        ]}
      />
    </li>
  )

  return (
    <>
      <Heading
        title="Categories"
        description="Archived categories stay on past transactions but can’t be picked for new ones."
        actions={
          <Button size="sm" variant="primary" onClick={() => setEditing({ parentId: null })}>
            <Plus /> New category
          </Button>
        }
      />
      <Panel>
        <SectionHeader
          title={
            <Segmented
              size="sm"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'expense', label: 'Expenses' },
                { value: 'income', label: 'Income' }
              ]}
            />
          }
          actions={
            <label className="flex items-center gap-2 text-xs text-fg-3">
              <Switch checked={showArchived} onCheckedChange={setShowArchived} /> Show archived
            </label>
          }
          className="py-2"
        />
        <ul>
          {tree.map(({ parent, children }) => [row(parent, false), ...children.map((c) => row(c, true))])}
        </ul>
      </Panel>
      {editing && <CategoryDialog kind={kind} category={editing.category} parentId={editing.parentId ?? null} categories={categories} onClose={() => setEditing(null)} />}
      {deleting && <DeleteCategoryDialog category={deleting} categories={categories} onClose={() => setDeleting(null)} />}
    </>
  )
}

function CategoryDialog({ kind, category, parentId, categories, onClose }: { kind: CategoryKind; category?: Category; parentId: number | null; categories: Category[]; onClose: () => void }) {
  const parent = categories.find((c) => c.id === (category?.parentId ?? parentId))
  const [name, setName] = useState(category?.name ?? '')
  const [color, setColor] = useState(category?.color ?? parent?.color ?? PALETTE[0])
  const [icon, setIcon] = useState(category?.icon ?? parent?.icon ?? 'circle-dashed')
  const [error, setError] = useState<string | null>(null)
  const create = useApiMutation('categories:create', { success: (c) => `${c.name} created`, silentError: true })
  const update = useApiMutation('categories:update', { success: 'Category updated', silentError: true })
  const save = async () => {
    if (!name.trim()) return setError('Enter a name')
    try {
      if (category) await update.mutateAsync({ id: category.id, name: name.trim(), color, icon })
      else await create.mutateAsync({ name: name.trim(), kind: parent?.kind ?? kind, parentId: parent?.id ?? null, color, icon })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={category ? 'Edit category' : parent ? `New subcategory of ${parent.name}` : `New ${kind} category`}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void save()} disabled={create.isPending || update.isPending}>
            {category ? 'Save' : 'Create'}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), void save())}>
        <Field label="Name" error={error ?? undefined}>
          <div className="flex items-center gap-2">
            <CategoryIcon icon={icon} color={color} size="lg" />
            <Input data-autofocus value={name} maxLength={50} onChange={(e) => (setName(e.target.value), setError(null))} />
          </div>
        </Field>
        <Field label="Colour">
          <ColorSwatches value={color} onChange={setColor} />
        </Field>
        <Field label="Icon">
          <div className="grid grid-cols-12 gap-1">
            {CATEGORY_ICONS.map((i) => {
              const Icon = ICONS[i]
              return (
                <button
                  key={i}
                  type="button"
                  aria-label={i}
                  title={i}
                  onClick={() => setIcon(i)}
                  className={cn('flex size-7 items-center justify-center rounded-md text-fg-3 hover:bg-muted hover:text-fg', icon === i && 'bg-muted text-fg ring-1 ring-border-strong')}
                >
                  {Icon && <Icon className="size-4" />}
                </button>
              )
            })}
          </div>
        </Field>
      </form>
    </Dialog>
  )
}

function DeleteCategoryDialog({ category, categories, onClose }: { category: Category; categories: Category[]; onClose: () => void }) {
  const excluded = new Set([category.id, ...categories.filter((c) => c.parentId === category.id).map((c) => c.id)])
  const targets = categories.filter((c) => c.kind === category.kind && !excluded.has(c.id) && !c.archivedAt)
  const [target, setTarget] = useState<string>('')
  const remove = useApiMutation('categories:delete', { success: 'Category deleted and transactions moved' })
  const count = category.transactionCount + categories.filter((c) => c.parentId === category.id).reduce((s, c) => s + c.transactionCount, 0)
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Delete “${category.name}”`}
      description={`${count} transaction${count === 1 ? '' : 's'} (and any schedules) use this category. Choose where to move them. If you only want to stop using it, archive it instead.`}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={!target || remove.isPending} onClick={() => remove.mutate({ id: category.id, reassignTo: Number(target) }, { onSuccess: onClose })}>
            Move and delete
          </Button>
        </>
      }
    >
      <Field label="Move transactions to">
        <Select
          value={target || null}
          onChange={setTarget}
          placeholder="Choose a category"
          options={targets.map((c) => ({ value: String(c.id), label: c.parentId ? `${categories.find((p) => p.id === c.parentId)?.name} › ${c.name}` : c.name }))}
        />
      </Field>
    </Dialog>
  )
}

// ─── Exchange rates ────────────────────────────────────────────────────────

function RatesSection() {
  const { today, confirm } = useApp()
  const f = useFormat()
  const { data: rates = [] } = useApi('rates:list')
  const [currency, setCurrency] = useState<'EUR' | 'USD'>('EUR')
  const [value, setValue] = useState('')
  const [date, setDate] = useState(today)
  const [error, setError] = useState<string | null>(null)
  const save = useApiMutation('rates:save', { success: 'Exchange rate saved', silentError: true })
  const remove = useApiMutation('rates:delete', { success: 'Exchange rate deleted' })
  const latest = (c: Currency) => rates.filter((r) => r.currency === c && r.effectiveDate <= today).sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0]

  const submit = async () => {
    const micros = parseRate(value)
    if (micros === null) return setError('Enter a positive rate, e.g. 3.3850')
    if (!isIsoDate(date)) return setError('Enter a valid date')
    try {
      await save.mutateAsync({ currency, rate: micros, effectiveDate: date })
      setValue('')
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    }
  }

  return (
    <>
      <Heading
        title="Exchange rates"
        description="MyFinance never fetches or guesses rates. A rate applies from its date until a newer one is entered, and is stored on each transaction when it’s recorded."
      />
      <div className="mb-4 grid grid-cols-2 gap-4">
        {(['EUR', 'USD'] as const).map((c) => {
          const r = latest(c)
          return (
            <Panel key={c} className="p-4">
              <div className="text-xs text-fg-3">1 {c} in TND</div>
              <div className="mt-1 text-xl font-semibold tnum">{r ? formatRate(r.rate) : '—'}</div>
              <div className="text-xs text-fg-3">{r ? `Since ${f.date(r.effectiveDate)}` : 'No rate yet: foreign-currency amounts can’t be counted in totals.'}</div>
            </Panel>
          )
        })}
      </div>
      <Panel>
        <form className="flex items-end gap-3 p-4" onSubmit={(e) => (e.preventDefault(), void submit())}>
          <Field label="Currency" className="w-28">
            <Select value={currency} onChange={setCurrency} options={[{ value: 'EUR', label: 'EUR' }, { value: 'USD', label: 'USD' }]} />
          </Field>
          <Field label="TND per 1 unit" className="w-40">
            <Input inputMode="decimal" className="tnum" placeholder="3.3850" value={value} onChange={(e) => (setValue(e.target.value), setError(null))} />
          </Field>
          <Field label="Effective from" className="w-40">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            <Plus /> Add rate
          </Button>
        </form>
        {error && <p className="-mt-2 px-4 pb-3 text-sm text-negative">{error}</p>}
        {rates.length > 0 && (
          <table className="w-full">
            <thead>
              <tr className="border-y border-border text-xs text-fg-3">
                <th className="h-8 pl-4 text-left font-medium">Effective from</th>
                <th className="px-3 text-left font-medium">Currency</th>
                <th className="px-3 text-right font-medium">TND per unit</th>
                <th className="px-3 text-right font-medium">Per 1 TND</th>
                <th className="w-12" />
              </tr>
            </thead>
            <tbody>
              {[...rates]
                .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate) || a.currency.localeCompare(b.currency))
                .map((r) => (
                  <tr key={r.id} className="group h-10 border-b border-border last:border-b-0 hover:bg-subtle">
                    <td className="pl-4 text-sm tnum">{f.date(r.effectiveDate)}</td>
                    <td className="px-3 text-sm">{r.currency}</td>
                    <td className="px-3 text-right text-sm font-medium tnum">{formatRate(r.rate)}</td>
                    <td className="px-3 text-right text-sm text-fg-3 tnum">{(1_000_000 / r.rate).toFixed(4)}</td>
                    <td className="pr-2 text-right">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Delete rate"
                        className="opacity-0 group-hover:opacity-100"
                        onClick={async () => {
                          const ok = await confirm({
                            title: 'Delete this rate?',
                            description: 'Transactions already recorded keep the rate they were saved with. Totals for balances use the next most recent rate.',
                            confirmLabel: 'Delete',
                            destructive: true
                          })
                          if (ok) remove.mutate({ id: r.id })
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  )
}

// ─── Data & backup ─────────────────────────────────────────────────────────

function savedToast(result: ExportResult, what: string) {
  if (!result.saved || !result.path) return
  const path = result.path
  toast.success(`${what} saved`, { description: path, action: { label: 'Show in folder', onClick: () => void call('app:revealFile', { path }) } })
}

const REASON_LABELS: Record<BackupInfo['reason'], string> = {
  manual: 'Manual',
  auto: 'Automatic',
  'pre-migration': 'Before update',
  'pre-restore': 'Before restore',
  unknown: 'Other'
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function DataSection() {
  const { settings, confirm } = useApp()
  const update = useSettingsUpdate()
  const { data: backups = [] } = useApi('backup:list')
  const create = useApiMutation('backup:create', { success: 'Backup created' })
  const remove = useApiMutation('backup:delete', { success: 'Backup deleted' })
  const restore = useApiMutation('backup:restore', { success: 'Backup restored' })
  const restoreFile = useApiMutation('backup:restoreFromFile', { success: (ok) => (ok ? 'Backup restored' : null) })
  const saveCopy = useApiMutation('backup:saveCopy', { onSuccess: (r) => savedToast(r, 'Database copy') })
  const exportAll = useApiMutation('export:allData', { onSuccess: (r) => savedToast(r, 'Export') })
  const [retention, setRetention] = useState(String(settings?.backupRetention ?? 14))
  useEffect(() => setRetention(String(settings?.backupRetention ?? 14)), [settings?.backupRetention])
  if (!settings) return null

  const confirmRestore = (label: string) =>
    confirm({
      title: 'Restore this backup?',
      description: `Your current data will be replaced with the backup from ${label}. A safety backup of the current data is made first, so this can be undone.`,
      confirmLabel: 'Restore'
    })

  return (
    <>
      <Heading title="Data & backup" description="Everything is stored on this computer only. Updating MyFinance never removes your data." />
      <Panel>
        <Row label="Automatic backups" hint="A copy of your database is made once a day when the app is open.">
          <Switch checked={settings.autoBackup} onCheckedChange={(autoBackup) => update.mutate({ autoBackup })} />
        </Row>
        <Row label="Keep automatic backups" hint="Older automatic backups are removed. Manual backups are always kept.">
          <Input
            type="number"
            min={1}
            max={100}
            className="w-20 tnum"
            value={retention}
            onChange={(e) => setRetention(e.target.value)}
            onBlur={() => {
              const n = Math.round(Number(retention))
              if (n >= 1 && n <= 100 && n !== settings.backupRetention) update.mutate({ backupRetention: n })
              else setRetention(String(settings.backupRetention))
            }}
          />
          <span className="text-sm text-fg-3">copies</span>
        </Row>
      </Panel>

      <div className="mt-6 mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">Backups</h3>
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={async () => {
              const ok = await confirm({
                title: 'Restore from a file?',
                description: 'Choose a MyFinance .db backup. Your current data is replaced after a safety backup is made.',
                confirmLabel: 'Choose file…'
              })
              if (ok) restoreFile.mutate(undefined)
            }}
          >
            <Upload /> Restore from file…
          </Button>
          <Button size="sm" variant="primary" disabled={create.isPending} onClick={() => create.mutate(undefined)}>
            <Save /> Back up now
          </Button>
        </div>
      </div>
      <Panel>
        {backups.length === 0 ? (
          <p className="px-4 py-6 text-sm text-fg-3">No backups yet.</p>
        ) : (
          <ul className="max-h-[360px] overflow-y-auto">
            {backups.map((b) => {
              const when = new Date(b.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
              return (
                <li key={b.file} className="group flex h-11 items-center gap-3 border-t border-border px-4 first:border-t-0">
                  <span className="min-w-0 flex-1 truncate text-sm">{when}</span>
                  <Badge tone={b.reason === 'manual' ? 'accent' : 'neutral'}>{REASON_LABELS[b.reason]}</Badge>
                  <span className="w-16 text-right text-xs text-fg-3 tnum">{formatSize(b.size)}</span>
                  <Button
                    size="xs"
                    variant="ghost"
                    className="opacity-0 group-hover:opacity-100"
                    onClick={async () => {
                      if (await confirmRestore(when)) restore.mutate({ file: b.file })
                    }}
                  >
                    <RotateCcw /> Restore
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Delete backup"
                    className="opacity-0 group-hover:opacity-100"
                    onClick={async () => {
                      const ok = await confirm({ title: 'Delete this backup?', description: `The backup from ${when} will be permanently deleted.`, confirmLabel: 'Delete', destructive: true })
                      if (ok) remove.mutate({ file: b.file })
                    }}
                  >
                    <Trash2 />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>

      <h3 className="mb-2 mt-6 text-sm font-semibold">Export & files</h3>
      <Panel>
        <Row label="Save a copy of the database" hint="A single .db file you can keep elsewhere and restore later.">
          <Button size="sm" onClick={() => saveCopy.mutate(undefined)}>
            <Download /> Save copy…
          </Button>
        </Row>
        <Row label="Export all data" hint="Every table, for use in other tools. Amounts are in minor units.">
          <Button size="sm" onClick={() => exportAll.mutate({ format: 'xlsx' })}>Excel</Button>
          <Button size="sm" onClick={() => exportAll.mutate({ format: 'json' })}>JSON</Button>
        </Row>
        <Row label="Open folders">
          <Button size="sm" variant="ghost" onClick={() => void call('app:openFolder', { which: 'data' })}>
            <FolderOpen /> Data
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void call('app:openFolder', { which: 'backups' })}>
            <FolderOpen /> Backups
          </Button>
        </Row>
      </Panel>
    </>
  )
}

// ─── About ─────────────────────────────────────────────────────────────────

function AboutSection() {
  const { data: info } = useApi('app:info')
  if (!info) return null
  const rows: [string, string][] = [
    ['Version', info.version],
    ['Database schema', `v${info.schemaVersion}`],
    ['Database file', info.databasePath],
    ['Database size', formatSize(info.databaseSize)],
    ['Backups folder', info.backupDirectory],
    ['Electron', info.electron],
    ['Chromium', info.chrome],
    ['Node.js', info.node],
    ['SQLite', info.sqlite],
    ['Platform', info.platform]
  ]
  return (
    <>
      <Heading title="About MyFinance" description="A private, offline personal finance app. No account, no cloud, no tracking." />
      <Panel>
        <dl>
          {rows.map(([k, v]) => (
            <div key={k} className="flex gap-6 border-t border-border px-4 py-2.5 text-sm first:border-t-0">
              <dt className="w-36 shrink-0 text-fg-3">{k}</dt>
              <dd className="min-w-0 break-all font-medium tnum select-text">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </>
  )
}
