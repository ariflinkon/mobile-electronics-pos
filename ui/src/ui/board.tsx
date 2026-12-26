import { useEffect, useState, type ReactNode } from 'react'
import { go } from '../lib/go'
import type { Row } from '../lib/keep'
import { d, t } from '../lib/words'
import { I } from './icons'
import { Mic, None, Page, useWide } from './parts'

export interface Col { name: string; cell: (r: Row) => ReactNode; right?: boolean }
/** A list with its details. On a computer a dense table with the details beside it; on a phone a list, and the details are a page of their own. */
export function Board({ title, action, tools, find, rows, cols, item, base, id, name, detail, none, icon, above, wideDetail }: {
  title: string; action?: ReactNode; tools?: ReactNode; find?: { text: string; set: (v: string) => void; place: string }; rows: Row[]; cols: Col[]; item: (r: Row) => ReactNode; base: string; id?: string; name?: string; detail?: ReactNode; none: string; icon?: string; above?: ReactNode; wideDetail?: boolean
}) {
  const desk = useWide(), [most, more] = useState(120)
  useEffect(() => more(120), [find?.text, base])
  const search = find && <div className="find" style={{ borderWidth: 1 }}><input type="search" value={find.text} onChange={(e) => find.set(e.target.value)} placeholder={find.place} aria-label={find.place} style={{ minHeight: 48 }} /><Mic got={find.set} /></div>
  const rest = rows.length > most && <button className="b" onClick={() => more(most + 300)}>{t(`আরও ${d(rows.length - most)}টি দেখুন`, `Show ${rows.length - most} more`)}</button>
  const empty = <div className="sheet"><None icon={icon}>{none}</None></div>
  if (!desk) return id && detail ? <Page title={name ?? title}>{detail}</Page> : <Page title={title} action={action}>{above}{search}{tools}{rows.length ? <div className="sheet list">{rows.slice(0, most).map((r) => <button key={r.id} onClick={() => go(`${base}/${r.id}`)}>{item(r)}<I of="next" /></button>)}</div> : empty}{rest}</Page>
  return <Page title={title} action={action}>{above}<div className="split" style={detail ? (wideDetail ? { gridTemplateColumns: 'minmax(0,1fr) minmax(420px,48%)' } : undefined) : { gridTemplateColumns: '1fr' }}>
    <div className="stack">{(search || tools) && <div className="bar">{search && <div style={{ flex: '1 1 280px' }}>{search}</div>}{tools}</div>}
      {rows.length ? <div className="sheet tablebox" style={{ maxHeight: 'calc(100dvh - 250px)' }}><table><thead><tr>{cols.map((c) => <th key={c.name} className={c.right ? 'r' : ''}>{c.name}</th>)}</tr></thead><tbody>{rows.slice(0, most).map((r) => <tr key={r.id} tabIndex={0} aria-selected={r.id === id} onClick={() => go(`${base}/${r.id}`, !!id)} onKeyDown={(e) => { if (e.key === 'Enter') go(`${base}/${r.id}`, !!id); if (e.key === 'ArrowDown') { e.preventDefault(); (e.currentTarget.nextElementSibling as HTMLElement)?.focus() } if (e.key === 'ArrowUp') { e.preventDefault(); (e.currentTarget.previousElementSibling as HTMLElement)?.focus() } }}>{cols.map((c) => <td key={c.name} className={c.right ? 'r num' : ''}>{c.cell(r)}</td>)}</tr>)}</tbody></table></div> : empty}{rest}</div>
    {detail && <aside className="stack"><div className="row"><h2 className="grow">{name}</h2><button className="b bare square" aria-label={t('বন্ধ করুন', 'Close')} onClick={() => go(base, true)}><I of="x" /></button></div>{detail}</aside>}
  </div></Page>
}
