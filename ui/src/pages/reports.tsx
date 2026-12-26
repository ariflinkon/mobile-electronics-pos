import { useState } from 'react'
import { get } from '../lib/api'
import { give } from '../lib/device'
import { go } from '../lib/go'
import { cell, report as paper, type Report } from '../lib/papers'
import { spaced } from '../lib/imei'
import { csv, xlsx } from '../lib/sheet'
import { boot } from '../lib/shop'
import { lastSent, todays } from '../lib/tell'
import { ago, d, date, dayOf, plus, t, today } from '../lib/words'
import { PaperButtons } from '../ui/forms'
import { I } from '../ui/icons'
import { Bones, Mark, None, Oops, Page, Pick, Tell, Text, useAsk, useBusy } from '../ui/parts'

const GROUPS: [string, string, string[]][] = [['বিক্রি ও লাভ', 'Sales and profit', ['daily', 'monthly', 'profit', 'models', 'staff']], ['টাকা', 'Money', ['cash', 'expenses', 'dues', 'loans', 'vat']], ['স্টক', 'Stock', ['stock', 'dead', 'pending', 'neir']], ['ডিলার ও সার্ভিস', 'Dealers and service', ['dealers', 'prices', 'claims', 'technicians']]]
export function Reports() {
  const names = new Map<string, [string, string]>(boot.reports.map((r: any) => [r[0], [r[1], r[2]]]))
  return <Page title={t('রিপোর্ট', 'Reports')}><div className="cols">{GROUPS.map(([bn, en, list]) => { const some = list.filter((n) => names.has(n)); return some.length > 0 && <section key={bn} className="stack tight"><h2>{t(bn, en)}</h2><div className="sheet list">{some.map((n) => <button key={n} onClick={() => go(`/reports/${n}`)}><span className="grow">{t(...names.get(n)!)}</span><I of="next" /></button>)}</div></section> })}</div></Page>
}
const NOW = ['stock', 'dead', 'dues', 'loans', 'pending']
export function OneReport({ name }: { name: string }) {
  const [span, set] = useState('month'), [from, setFrom] = useState(`${today().slice(0, 7)}-01`), [to, setTo] = useState(today()), { value: r, error, again } = useAsk<Report>(() => get(`report/${name}`, { from, to }), [name, from, to]), { busy, run } = useBusy(), head = boot.reports.find((x: any) => x[0] === name)
  const pick = (k: string) => { set(k); const n = today(); if (k === 'today') { setFrom(n); setTo(n) } if (k === 'week') { setFrom(plus(n, -6)); setTo(n) } if (k === 'month') { setFrom(`${n.slice(0, 7)}-01`); setTo(n) } if (k === 'last') { const e = plus(`${n.slice(0, 7)}-01`, -1); setFrom(`${e.slice(0, 7)}-01`); setTo(e) } if (k === 'year') { setFrom(`${n.slice(0, 4)}-01-01`); setTo(n) } }
  const period = NOW.includes(name) ? date(today()) : `${date(from)} - ${date(to)}`, rows = (r?.rows ?? []) as any[][]
  // Numbers go out as numbers, so they can be added up in Excel; codes as text.
  const sheet = () => [r!.columns.map((c) => t(c.bn, c.en)), ...rows.map((row) => row.map((v, i) => { const k = r!.columns[i].type; return v === null || v === undefined ? null : k === 'money' || k === 'rate' ? v / 100 : typeof v === 'number' ? v : String(v) }))]
  return <Page title={head ? t(head[1], head[2]) : t('রিপোর্ট', 'Report')}>
    {!NOW.includes(name) && <div className="bar"><Pick value={span} set={pick} from={[['today', t('আজ', 'Today')], ['week', t('৭ দিন', '7 days')], ['month', t('এই মাস', 'This month')], ['last', t('গত মাস', 'Last month')], ['year', t('এই বছর', 'This year')], ['own', t('তারিখ দিয়ে', 'By date')]]} />{span === 'own' && <div className="grid2" style={{ flex: '1 1 300px', maxWidth: 420 }}><Text type="date" label={t('থেকে', 'From')} value={from} set={(v) => v && setFrom(v)} /><Text type="date" label={t('পর্যন্ত', 'To')} value={to} set={(v) => v && setTo(v)} /></div>}</div>}
    {error ? <Oops error={error} again={again} /> : !r ? <div className="sheet"><Bones /></div> : <>
      <div className="row wrap"><button className="b low" disabled={busy || !rows.length} onClick={() => run(async () => give(xlsx(sheet(), t(r.bn, r.en)), `${name}-${to}.xlsx`))}><I of="file" />Excel</button><button className="b low" disabled={busy || !rows.length} onClick={() => run(async () => give(csv(sheet()), `${name}-${to}.csv`))}><I of="file" />CSV</button>{rows.length > 0 && <PaperButtons low slip={false} make={() => paper(r, period)} />}</div>
      {rows.length ? <div className="sheet tablebox" style={{ maxHeight: '72dvh' }}><table><thead><tr>{r.columns.map((c) => <th key={c.key} className={['text', 'date', 'code'].includes(c.type) ? '' : 'r'}>{t(c.bn, c.en)}</th>)}</tr></thead><tbody>{rows.slice(0, 1000).map((row, i) => <tr key={i}>{row.map((v, n) => { const k = r.columns[n].type; return <td key={n} className={k === 'date' ? 'nb' : k === 'text' ? '' : k === 'code' ? 'code' : 'r num'}>{k === 'code' && v ? spaced(String(v)) : cell(k, v)}</td> })}</tr>)}</tbody>{r.sums.some((s) => s !== null) && <tfoot><tr>{r.sums.map((s, i) => <td key={i} className={i ? 'r num' : ''}>{s === null ? (i === 0 ? t('মোট', 'Total') : '') : cell(r.columns[i].type, s)}</td>)}</tr></tfoot>}</table></div> : <div className="sheet"><None icon="chart">{t('এই সময়ে দেখানোর কিছু নেই।', 'Nothing to show for this time.')}</None></div>}{rows.length > 1000 && <p className="soft">{t(`প্রথম ${d(1000)} সারি দেখানো হলো, ফাইলে সব আছে।`, 'The first 1000 rows; the file has all.')}</p>}</>}
  </Page>
}

// ---------------------------------------------------------------- messages of the day

export function Messages() {
  const groups = todays().filter((g) => g.notes.length)
  return <Page slender title={t('আজকের মেসেজ', 'Messages for today')}><p className="soft">{t('চাপ দিলে আপনার নিজের WhatsApp বা SMS অ্যাপ লেখাসহ খুলবে। পাঠানোর হিসাব এখানে থাকবে।', 'A tap opens your own WhatsApp or SMS app with the text ready. What was sent is noted here.')}</p>
    {groups.length ? groups.map((g) => <section key={g.title[1]} className="stack tight"><h2>{t(...g.title)} ({d(g.notes.length)})</h2><ul className="sheet list">{g.notes.map((n) => { const last = lastSent(n), now = last && dayOf(last) === today(); return <li key={`${n.event}${n.ref}`} style={{ flexWrap: 'wrap' }}><div className="grow" style={{ flexBasis: 220 }}><p className="strong">{n.name} {now && <Mark tone="good">{t('আজ পাঠানো', 'Sent today')}</Mark>}</p><p className="small">{n.why}</p><p className="soft small">{n.text}</p>{last && !now && <p className="soft small">{t('শেষ পাঠানো', 'Last sent')} {ago(last)}</p>}</div><Tell low note={n} /></li> })}</ul></section>) : <div className="sheet"><None icon="chat">{t('আজ কাউকে মেসেজ পাঠানোর দরকার নেই।', 'Nobody has to be told anything today.')}</None></div>}</Page>
}
