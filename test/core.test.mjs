// Fixtures in test/fixtures/ are the EIA pages downloaded 2026-11-06: weekly residential heating oil and propane tables
// (release 2026-11-04, latest week 2026-11-02) and the weekly history pages for US heating oil, US propane and Maine propane.
// Expected prices are read off those pages: US heating oil 6.138 (6.230 the week before, 3.632 on 2025-11-03),
// US propane 2.820 (2.731, 2.445 a year ago), Connecticut heating oil 5.991, Maine propane 3.691.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import {
  parseWeekly, parseHistory, areaName, findRow, coveredAreas, perMMBtu, getHeatingOilPropanePrices, getHeatingFuelPriceHistory,
  estimateHeatingFuelCost, WEEKLY, histUrl, InputError, UpstreamError, UTM,
} from '../dist/core.js';

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const MAP = {
  [WEEKLY.heating_oil]: 'heating-oil-weekly-2026-11-06.html', [WEEKLY.propane]: 'propane-weekly-2026-11-06.html',
  [histUrl('W_EPD2F_PRS_NUS_DPG')]: 'hist-W_EPD2F_PRS_NUS_DPG-2026-11-06.html', [histUrl('W_EPLLPA_PRS_NUS_DPG')]: 'hist-W_EPLLPA_PRS_NUS_DPG-2026-11-06.html',
  [histUrl('W_EPLLPA_PRS_SME_DPG')]: 'hist-W_EPLLPA_PRS_SME_DPG-2026-11-06.html',
};
const f = async (u) => { if (!MAP[u]) throw new Error(`HTTP 404 (no fixture for ${u})`); return fx(MAP[u]); };

test('weekly heating oil: five weeks to 2026-11-02, US 6.138, release 2026-11-04, next 2026-11-12', () => {
  const w = parseWeekly(fx(MAP[WEEKLY.heating_oil]), 'heating_oil');
  assert.deepEqual(w.weeks, ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02']);
  assert.deepEqual(w.rows[0], { area: 'U.S.', series: 'W_EPD2F_PRS_NUS_DPG', values: [6.05, 6.138, 6.209, 6.23, 6.138] });
  assert.equal(w.release, '2026-11-04'); assert.equal(w.next_release, '2026-11-12');
  assert.deepEqual(findRow(w, 'Connecticut').values, [6.015, 6.086, 6.151, 6.144, 5.991]);
  assert.deepEqual(findRow(w, 'Illinois').values, [null, null, null, null, null]);
  assert.equal(findRow(w, 'District of Columbia').values[4], null);
  assert.equal(coveredAreas(w).length, 21);
});
test('weekly propane: US 2.820, Florida 5.149, 38 covered states', () => {
  const w = parseWeekly(fx(MAP[WEEKLY.propane]), 'propane');
  assert.equal(w.rows[0].values[4], 2.82); assert.equal(findRow(w, 'Florida').values[4], 5.149);
  assert.equal(coveredAreas(w).length, 38);
});
test('parse errors: blocked page is an upstream error', () => {
  assert.throws(() => parseWeekly('<html>Access Denied</html>', 'propane'), UpstreamError);
  assert.throws(() => parseHistory('<html></html>'), UpstreamError);
});
test('history: US heating oil 3.632 on 2025-11-03, 6.138 on 2026-11-02, month rows keep their year', () => {
  const h = parseHistory(fx(MAP[histUrl('W_EPD2F_PRS_NUS_DPG')]));
  assert.deepEqual(h.find((p) => p.week_of === '2025-11-03'), { week_of: '2025-11-03', price: 3.632 });
  assert.deepEqual(h[h.length - 1], { week_of: '2026-11-02', price: 6.138 });
  assert.deepEqual(h.find((p) => p.week_of === '2025-12-29'), { week_of: '2025-12-29', price: 3.647 });
});
test('areas: codes, names and US aliases', () => {
  assert.equal(areaName('ct'), 'Connecticut'); assert.equal(areaName('new hampshire'), 'New Hampshire'); assert.equal(areaName(''), 'U.S.'); assert.equal(areaName('USA'), 'U.S.');
});
test('prices today, US: heating oil 6.138 down 0.092, 3.632 a year ago; propane 2.820 up 0.089, 2.445 a year ago', async () => {
  const r = await getHeatingOilPropanePrices(f, {});
  assert.equal(r.heating_oil.price_per_gallon, 6.138); assert.equal(r.heating_oil.week_change, -0.092);
  assert.equal(r.heating_oil.year_ago.price_per_gallon, 3.632); assert.equal(r.heating_oil.year_ago.change, 2.506);
  assert.equal(r.propane.price_per_gallon, 2.82); assert.equal(r.propane.week_change, 0.089); assert.equal(r.propane.year_ago.price_per_gallon, 2.445);
  assert.match(r.summary, /the U\.S\. averaged \$6\.138/); assert.ok(r.more.includes(UTM));
});
test('prices, Maine propane 3.691 with 3.145 a year ago; Texas heating oil is not surveyed', async () => {
  const me = await getHeatingOilPropanePrices(f, { state: 'ME', fuel: 'propane' });
  assert.equal(me.propane.price_per_gallon, 3.691); assert.equal(me.propane.year_ago.price_per_gallon, 3.145); assert.equal(me.heating_oil, undefined);
  const tx = await getHeatingOilPropanePrices(f, { state: 'TX' });
  assert.equal(tx.heating_oil.covered, false); assert.match(tx.heating_oil.message, /Connecticut/); assert.equal(tx.propane.price_per_gallon, 3.216);
});
test('history: last 52 weeks of US propane from 2.445 to 2.820', async () => {
  const r = await getHeatingFuelPriceHistory(f, { fuel: 'propane' });
  assert.equal(r.start, '2025-11-03'); assert.equal(r.end, '2026-11-02'); assert.equal(r.high.price, 2.82); assert.equal(r.low.price, 2.445);
  await assert.rejects(getHeatingFuelPriceHistory(f, { fuel: 'heating_oil', state: 'TX' }), InputError);
  await assert.rejects(getHeatingFuelPriceHistory(f, { fuel: 'propane', start_date: '2026-02-30' }), InputError);
});
test('per million Btu: $5.991 heating oil = $43.26, $2.82 propane = $30.84', () => {
  assert.equal(Math.round(perMMBtu(5.991, 'heating_oil') * 100) / 100, 43.26);
  assert.equal(Math.round(perMMBtu(2.82, 'propane') * 100) / 100, 30.84);
});
test('cost: 200 gallons of Connecticut heating oil at 5.991 = $1,198.20; 30 cents per kWh = $87.92 per million Btu', async () => {
  const r = await estimateHeatingFuelCost(f, { fuel: 'heating_oil', gallons: 200, state: 'CT', electricity_cents_per_kwh: 30 });
  assert.equal(r.total_cost, 1198.2); assert.equal(r.compare_cost_per_million_btu.heating_oil, 43.26); assert.equal(r.compare_cost_per_million_btu.propane, 48.64);
  assert.equal(r.compare_cost_per_million_btu.electricity, 87.92);
  const g = await estimateHeatingFuelCost(f, { fuel: 'propane', gallons: 100, price_per_gallon: 3, efficiency_percent: 90 });
  assert.equal(g.total_cost, 300); assert.equal(g.cost_per_million_btu_delivered, 36.45);
  await assert.rejects(estimateHeatingFuelCost(f, { fuel: 'heating_oil', gallons: 100, state: 'TX' }), InputError);
});
test('stdio: initialize, tools/list and a tools/call over JSON-RPC', async () => {
  const child = spawn(process.execPath, [new URL('../dist/stdio.js', import.meta.url).pathname], { stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = []; let buf = '';
  const got = (id) => new Promise((res) => { const iv = setInterval(() => { const m = lines.find((l) => l.id === id); if (m) { clearInterval(iv); res(m); } }, 10); });
  child.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  const send = (m) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert.equal((await got(1)).result.serverInfo.name, 'heating-oil-propane-prices-mcp');
  send({ method: 'notifications/initialized' });
  send({ id: 2, method: 'tools/list' });
  assert.deepEqual((await got(2)).result.tools.map((t) => t.name), ['get_heating_oil_propane_prices', 'get_heating_fuel_price_history', 'estimate_heating_fuel_cost']);
  send({ id: 3, method: 'tools/call', params: { name: 'estimate_heating_fuel_cost', arguments: { fuel: 'propane', gallons: 100, efficiency_percent: 10 } } });
  const r3 = await got(3);
  child.kill();
  assert.equal(r3.result?.isError ?? Boolean(r3.error), true);
});
