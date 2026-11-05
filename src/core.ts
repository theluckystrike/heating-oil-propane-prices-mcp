// Pure core for heating-oil-propane-prices-mcp. The only I/O is keyless reads of the U.S. Energy Information
// Administration (EIA) weekly residential heating oil and propane price tables and their history pages, done through
// an injected fetchText. EIA data is public domain.
import type { FetchText } from './types.js';

export const REPO = 'heating-oil-propane-prices-mcp';
export const SITE = 'https://www.mcpstamp.com';
export const UTM = `utm_source=mcp&utm_medium=${REPO}`;
export const more = () => `${SITE}/servers/?${UTM}`;
export const EIA = 'https://www.eia.gov/dnav/pet/';
export const WEEKLY: Record<Fuel, string> = {
  heating_oil: 'https://www.eia.gov/dnav/pet/pet_pri_wfr_a_EPD2F_prs_dpgal_w.htm',
  propane: 'https://www.eia.gov/dnav/pet/pet_pri_wfr_a_EPLLPA_prs_dpgal_w.htm',
};
export const histUrl = (series: string) => `https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=${series}&f=W`;
export const SHOPP = 'https://www.eia.gov/petroleum/heatingoilpropane/';
export const BTU_PAGE = 'https://www.eia.gov/energyexplained/units-and-calculators/british-thermal-units.php';
/** EIA heat contents (BTU_PAGE): heating oil 138,500 Btu per gallon, propane 91,452 Btu per gallon. */
export const BTU: Record<Fuel, number> = { heating_oil: 138500, propane: 91452 };
export const NAME: Record<Fuel, string> = { heating_oil: 'heating oil', propane: 'propane' };

export class InputError extends Error {}
export class UpstreamError extends Error {}

export type Fuel = 'heating_oil' | 'propane';
export interface Row { area: string; series: string; values: (number | null)[] }
export interface Weekly { fuel: Fuel; weeks: string[]; rows: Row[]; release: string | null; next_release: string | null }
export interface Point { week_of: string; price: number }

const clean = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const mdy = (s: string) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s.trim()); if (!m) return null; const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; };
const num = (s: string) => { const t = clean(s); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };

/** Parse an EIA weekly residential price table (pet_pri_wfr_a_*_prs_dpgal_w.htm). */
export function parseWeekly(html: string, fuel: Fuel): Weekly {
  const weeks = [...html.matchAll(/<th class="Series5">\s*(\d{2}\/\d{2}\/\d{2})\s*<\/th>/g)].map((m) => mdy(m[1])!);
  if (weeks.length < 2) throw new UpstreamError('the EIA weekly table had no week columns');
  const rows: Row[] = [];
  for (const chunk of html.split('<tr class="DataRow">').slice(1)) {
    const name = /class="DataStub1">([\s\S]*?)<\/td>/.exec(chunk);
    const series = /LeafHandler\.ashx\?n=PET&(?:amp;)?s=([A-Z0-9_]+)&/.exec(chunk);
    if (!name || !series) continue;
    const cells = [...chunk.matchAll(/<td[^>]*class="(?:DataB|Current2)[^"]*"[^>]*>([\s\S]*?)<\/td>/g)].map((m) => num(m[1]));
    rows.push({ area: clean(name[1]), series: series[1], values: cells.slice(-weeks.length) });
  }
  if (!rows.length || rows[0].area !== 'U.S.') throw new UpstreamError('the EIA weekly table did not start with the U.S. row');
  const rel = /Release Date:\s*([0-9/]+)/.exec(html), nxt = /Next Release Date:\s*([0-9/]+)/.exec(html);
  return { fuel, weeks, rows, release: rel ? mdy(rel[1]) : null, next_release: nxt ? mdy(nxt[1]) : null };
}

const MON: Record<string, string> = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
/** Parse an EIA weekly history page (LeafHandler.ashx ... f=W): rows of "YYYY-Mon" then MM/DD and price pairs. */
export function parseHistory(html: string): Point[] {
  const out: Point[] = [];
  let year = '';
  let pending: string | null = null;
  for (const m of html.matchAll(/<td class='(B6|B5|B3)'>([\s\S]*?)<\/td>/g)) {
    const v = clean(m[2]);
    if (m[1] === 'B6') { const ym = /^(\d{4})-([A-Z][a-z]{2})$/.exec(v); year = ym && MON[ym[2]] ? ym[1] : ''; continue; }
    if (m[1] === 'B5') { const md = /^(\d{2})\/(\d{2})$/.exec(v); pending = md && year ? `${year}-${md[1]}-${md[2]}` : null; continue; }
    const p = num(v);
    if (pending && p !== null) out.push({ week_of: pending, price: p });
    pending = null;
  }
  if (out.length < 10) throw new UpstreamError('the EIA history page had too few weekly prices');
  return out.sort((a, b) => (a.week_of < b.week_of ? -1 : 1));
}

export async function loadWeekly(fetchText: FetchText, fuel: Fuel): Promise<Weekly> {
  return parseWeekly(await fetchText(WEEKLY[fuel], { cacheTtl: 3600, timeoutMs: 12000, accept: 'text/html,*/*' }), fuel);
}
export async function loadHistory(fetchText: FetchText, series: string): Promise<Point[]> {
  return parseHistory(await fetchText(histUrl(series), { cacheTtl: 3600, timeoutMs: 12000, accept: 'text/html,*/*' }));
}

// ---------------------------------------------------------------- areas

const STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia',
  FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine',
  MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada',
  NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia',
  WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

/** Normalise "ct", "Connecticut", "US", "New England" to the area label EIA uses. */
export function areaName(a?: string): string {
  const v = (a ?? '').trim();
  if (!v || /^(u\.?s\.?a?|united states|national|nationwide)$/i.test(v)) return 'U.S.';
  if (/^[a-z]{2}$/i.test(v) && STATES[v.toUpperCase()]) return STATES[v.toUpperCase()];
  const hit = Object.values(STATES).find((s) => s.toLowerCase() === v.toLowerCase());
  return hit ?? v;
}

const hasData = (r: Row) => r.values.some((x) => x !== null);
export function findRow(w: Weekly, area: string): Row | null {
  const want = area.toLowerCase();
  return w.rows.find((r) => r.area.toLowerCase() === want) ?? w.rows.find((r) => r.area.toLowerCase().startsWith(want) && /padd/i.test(r.area)) ?? null;
}
export const coveredAreas = (w: Weekly) => w.rows.filter((r) => hasData(r) && !/padd|^u\.s\.$/i.test(r.area)).map((r) => r.area);

// ---------------------------------------------------------------- tools

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const usd = (n: number) => `$${n.toFixed(3)}`;
const day = (s: string) => Date.parse(`${s}T00:00:00Z`);
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
const signed = (n: number) => (n > 0 ? `up ${usd(n)}` : n < 0 ? `down ${usd(-n)}` : 'unchanged');
const inArea = (a: string) => (a === 'U.S.' ? 'the U.S.' : a);

function nearest(points: Point[], d: string): Point | null {
  let best: Point | null = null, bd = Infinity;
  for (const p of points) { const x = Math.abs(day(p.week_of) - day(d)); if (x < bd) { bd = x; best = p; } }
  return best && bd <= 7 * 86400000 ? best : null;
}

async function fuelNow(fetchText: FetchText, fuel: Fuel, area: string, withYearAgo = true) {
  const w = await loadWeekly(fetchText, fuel);
  const row = findRow(w, area);
  if (!row || !hasData(row)) {
    return { fuel, area, covered: false, message: `EIA does not survey residential ${NAME[fuel]} prices in ${area}. Covered: ${coveredAreas(w).join(', ')}.`, weekly: w };
  }
  let li = row.values.length - 1;
  while (li >= 0 && row.values[li] === null) li--;
  const price = row.values[li]!;
  const prev = li > 0 ? row.values[li - 1] : null;
  const first = row.values.find((x) => x !== null)!;
  let yearAgo: Point | null = null;
  let yearNote: string | null = null;
  if (withYearAgo) {
    try { yearAgo = nearest(await loadHistory(fetchText, row.series), isoDay(day(w.weeks[li]) - 364 * 86400000)); }
    catch (e) { yearNote = `year-ago price not available (${(e as Error).message})`; }
  }
  return {
    fuel, area: row.area, covered: true, series: row.series,
    week_of: w.weeks[li], price_per_gallon: price,
    week_change: prev !== null ? r3(price - prev) : null,
    change_since: { week_of: w.weeks[0], change: r3(price - first) },
    year_ago: yearAgo ? { week_of: yearAgo.week_of, price_per_gallon: yearAgo.price, change: r3(price - yearAgo.price), change_percent: r2(((price - yearAgo.price) / yearAgo.price) * 100) } : null,
    year_ago_note: yearNote,
    recent_weeks: w.weeks.map((wk, i) => ({ week_of: wk, price_per_gallon: row.values[i] })),
    release_date: w.release, next_release: w.next_release,
    source: WEEKLY[fuel], history: histUrl(row.series),
    weekly: w,
  };
}

const strip = (x: any) => { if (!x) return x; const { weekly, ...rest } = x; return rest; };

export async function getHeatingOilPropanePrices(fetchText: FetchText, a: { state?: string; fuel?: Fuel | 'both' }) {
  const area = areaName(a.state);
  const fuels: Fuel[] = !a.fuel || a.fuel === 'both' ? ['heating_oil', 'propane'] : [a.fuel];
  const res = await Promise.all(fuels.map((f) => fuelNow(fetchText, f, area)));
  const text = res.map((r: any) => r.covered
    ? `Residential ${NAME[r.fuel as Fuel]} in ${inArea(r.area)} averaged ${usd(r.price_per_gallon)} a gallon in the week of ${r.week_of} (${signed(r.week_change ?? 0)} from the week before${r.year_ago ? `, ${usd(r.year_ago.price_per_gallon)} a year ago` : ''}).`
    : r.message).join(' ');
  const first: any = res.find((r: any) => r.covered) ?? res[0];
  return {
    summary: `${text} Source: U.S. Energy Information Administration weekly heating oil and propane survey, released ${first.weekly.release ?? 'weekly'}; next release ${first.weekly.next_release ?? 'next week'}.`,
    area,
    heating_oil: fuels.includes('heating_oil') ? strip(res[fuels.indexOf('heating_oil')]) : undefined,
    propane: fuels.includes('propane') ? strip(res[fuels.indexOf('propane')]) : undefined,
    note: 'EIA surveys residential heating oil and propane prices weekly from October through March and once a month (second Monday) from April through September. Prices include taxes and are averages for cash or check payment, not quotes from a dealer. Recent weeks may be revised.',
    as_of: new Date().toISOString(),
    source: SHOPP,
    more: more(),
  };
}

export async function getHeatingFuelPriceHistory(fetchText: FetchText, a: { fuel: Fuel; state?: string; start_date?: string; end_date?: string }) {
  if (a.fuel !== 'heating_oil' && a.fuel !== 'propane') throw new InputError('fuel must be "heating_oil" or "propane".');
  const area = areaName(a.state);
  const w = await loadWeekly(fetchText, a.fuel);
  const row = findRow(w, area);
  if (!row || !hasData(row)) throw new InputError(`EIA does not survey residential ${NAME[a.fuel]} prices in ${area}. Covered: ${coveredAreas(w).join(', ')}.`);
  const pts = await loadHistory(fetchText, row.series);
  const end = a.end_date ? parseDay(a.end_date) : pts[pts.length - 1].week_of;
  const start = a.start_date ? parseDay(a.start_date) : isoDay(day(end) - 364 * 86400000);
  if (start > end) throw new InputError('start_date is after end_date.');
  const rows = pts.filter((p) => p.week_of >= start && p.week_of <= end);
  if (!rows.length) throw new InputError(`No ${NAME[a.fuel]} prices for ${row.area} between ${start} and ${end}. The series starts ${pts[0].week_of}.`);
  if (rows.length > 600) throw new InputError(`That is ${rows.length} weekly rows. Use a range of 10 years or less.`);
  const hi = rows.reduce((b, p) => (p.price > b.price ? p : b)), lo = rows.reduce((b, p) => (p.price < b.price ? p : b));
  const avg = r3(rows.reduce((s, p) => s + p.price, 0) / rows.length);
  return {
    summary: `Residential ${NAME[a.fuel]} in ${inArea(row.area)} from ${rows[0].week_of} to ${rows[rows.length - 1].week_of}: ${usd(rows[0].price)} to ${usd(rows[rows.length - 1].price)} a gallon. ` +
      `High ${usd(hi.price)} (week of ${hi.week_of}), low ${usd(lo.price)} (week of ${lo.week_of}), average ${usd(avg)} over ${rows.length} survey weeks. Source: EIA.`,
    fuel: a.fuel, area: row.area, series: row.series, start: rows[0].week_of, end: rows[rows.length - 1].week_of, weeks: rows.length,
    high: hi, low: lo, average: avg, series_rows: rows,
    note: 'Outside the heating season (April to September) EIA collects one price a month, so those months have one row.',
    as_of: new Date().toISOString(), source: histUrl(row.series), more: more(),
  };
}

export function parseDay(s: string): string {
  const v = s.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(day(v)) || isoDay(day(v)) !== v) throw new InputError(`"${s}" is not a date. Use YYYY-MM-DD.`);
  return v;
}

/** Cost per million Btu of fuel delivered to the appliance, before efficiency losses unless an efficiency is given. */
export const perMMBtu = (pricePerGallon: number, fuel: Fuel, efficiency = 1) => (pricePerGallon / (BTU[fuel] * efficiency)) * 1e6;

export async function estimateHeatingFuelCost(fetchText: FetchText, a: { fuel: Fuel; gallons: number; state?: string; price_per_gallon?: number; efficiency_percent?: number; electricity_cents_per_kwh?: number; natural_gas_dollars_per_therm?: number }) {
  if (a.fuel !== 'heating_oil' && a.fuel !== 'propane') throw new InputError('fuel must be "heating_oil" or "propane".');
  if (!(a.gallons > 0 && a.gallons <= 100000)) throw new InputError('gallons must be between 1 and 100,000.');
  const eff = (a.efficiency_percent ?? 100) / 100;
  if (!(eff > 0.3 && eff <= 4)) throw new InputError('efficiency_percent is between 30 and 400 (use above 100 only for heat pumps in the electricity comparison).');
  const area = areaName(a.state);
  const [ho, pr] = await Promise.all((['heating_oil', 'propane'] as Fuel[]).map((f) => fuelNow(fetchText, f, area, false).catch(() => null)));
  const cur: any = a.fuel === 'heating_oil' ? ho : pr;
  let price = a.price_per_gallon, from = 'given price';
  if (price === undefined) {
    if (!cur || !cur.covered) throw new InputError(`${cur?.message ?? 'EIA price not available.'} Give price_per_gallon instead.`);
    price = cur.price_per_gallon; from = `EIA residential ${NAME[a.fuel]} average, ${cur.area}, week of ${cur.week_of}`;
  }
  const cost = price! * a.gallons;
  const compare: Record<string, number | null> = {
    heating_oil: ho && (ho as any).covered ? r2(perMMBtu((ho as any).price_per_gallon, 'heating_oil')) : null,
    propane: pr && (pr as any).covered ? r2(perMMBtu((pr as any).price_per_gallon, 'propane')) : null,
  };
  if (a.price_per_gallon !== undefined) compare[a.fuel] = r2(perMMBtu(a.price_per_gallon, a.fuel));
  if (a.electricity_cents_per_kwh !== undefined) compare.electricity = r2((a.electricity_cents_per_kwh / 100) / 3412 * 1e6);
  if (a.natural_gas_dollars_per_therm !== undefined) compare.natural_gas = r2(a.natural_gas_dollars_per_therm * 10);
  const delivered = r2(perMMBtu(price!, a.fuel, eff));
  return {
    summary: `${a.gallons} gallons of ${NAME[a.fuel]} at ${usd(price!)} a gallon (${from}) costs $${r2(cost).toLocaleString('en-US', { minimumFractionDigits: 2 })}. ` +
      `Per million Btu of fuel that is $${r2(perMMBtu(price!, a.fuel)).toFixed(2)}${eff !== 1 ? `, or $${delivered.toFixed(2)} of delivered heat at ${a.efficiency_percent}% efficiency` : ''}. ` +
      (compare.heating_oil !== null && compare.propane !== null ? `At ${inArea(area)} averages, heating oil is $${compare.heating_oil!.toFixed(2)} and propane $${compare.propane!.toFixed(2)} per million Btu.` : ''),
    fuel: a.fuel, area, gallons: a.gallons, price_per_gallon: price, price_source: from, total_cost: r2(cost),
    btu_per_gallon: BTU[a.fuel], cost_per_million_btu: r2(perMMBtu(price!, a.fuel)), efficiency_percent: a.efficiency_percent ?? 100, cost_per_million_btu_delivered: delivered,
    compare_cost_per_million_btu: compare,
    note: 'Heat contents from EIA: heating oil 138,500 Btu per gallon, propane 91,452 Btu per gallon, electricity 3,412 Btu per kWh, natural gas 100,000 Btu per therm. The comparison is fuel cost per million Btu before appliance efficiency. Dealer prices, delivery fees and contracts vary.',
    as_of: new Date().toISOString(), source: BTU_PAGE, more: more(),
  };
}
