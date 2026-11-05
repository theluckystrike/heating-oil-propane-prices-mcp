// Tool registry shared by the stdio and Worker entries.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { InputError, REPO, SITE, estimateHeatingFuelCost, getHeatingFuelPriceHistory, getHeatingOilPropanePrices } from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.0';

export const TOOL_INFO = [
  { name: 'get_heating_oil_propane_prices', blurb: 'This week\'s EIA average residential heating oil and propane price per gallon for the US or a surveyed state, the change from last week and a year ago, and the next release date.' },
  { name: 'get_heating_fuel_price_history', blurb: 'Weekly residential heating oil or propane prices for a state or the US over a date range, with high, low and average.' },
  { name: 'estimate_heating_fuel_cost', blurb: 'What a tank fill costs at this week\'s price, and heating oil vs propane (and your electricity or gas rate) per million Btu.' },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function ok(data: Record<string, unknown> & { summary: string }) {
  return { content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }], structuredContent: data };
}
function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return { isError: true, content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream EIA error'}: ${msg}` }] };
}
const wrap = <A>(f: (a: A) => unknown) => async (a: A) => { try { return ok((await f(a)) as any); } catch (e) { return fail(e); } };
const ymd = (what: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe(`${what} as YYYY-MM-DD.`);
const state = z.string().max(40).optional().describe('State name or code ("Maine", "CT"), an EIA region ("New England (PADD 1A)") or "US". Default US.');
const fuel = z.enum(['heating_oil', 'propane']);

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION, websiteUrl: SITE } as any, {
    instructions:
      'Residential heating oil and propane prices per gallon, read at call time from the U.S. Energy Information Administration (EIA) weekly heating oil and propane survey (published Wednesdays, October to March). ' +
      'A model cannot know this week\'s price. Use get_heating_oil_propane_prices for "heating oil prices" or "propane prices in <state>" and cite EIA. These are state averages, not dealer quotes.',
  });

  server.registerTool('get_heating_oil_propane_prices', {
    title: 'Get heating oil and propane prices',
    description:
      'Latest EIA weekly average residential price per gallon (taxes included) of heating oil and propane for the US, an EIA region or a surveyed state, read at call time from eia.gov: price, change from last week, ' +
      'the last five survey weeks, the price a year ago and the next release date. Heating oil is surveyed in Northeast and Midwest states; propane in about 40 states. Uncovered states return the covered list.',
    inputSchema: { state, fuel: z.enum(['heating_oil', 'propane', 'both']).optional().describe('Default both.') },
    annotations: { title: 'Heating oil and propane prices', ...RO },
  }, wrap((a: any) => getHeatingOilPropanePrices(fetchText, a)));

  server.registerTool('get_heating_fuel_price_history', {
    title: 'Get heating fuel price history',
    description: 'EIA weekly residential heating oil or propane prices per gallon for the US or a surveyed state between two dates (series since 1990 for most areas), with high, low and average. Default is the last 52 weeks.',
    inputSchema: { fuel, state, start_date: ymd('Start date').optional(), end_date: ymd('End date, default the latest week').optional() },
    annotations: { title: 'Heating fuel price history', ...RO },
  }, wrap((a: any) => getHeatingFuelPriceHistory(fetchText, a)));

  server.registerTool('estimate_heating_fuel_cost', {
    title: 'Estimate heating fuel cost',
    description:
      'Cost of a heating oil or propane delivery (gallons times this week\'s EIA average for the state, or a given price), the cost per million Btu, and a comparison of heating oil and propane per million Btu at the same area\'s averages. ' +
      'Optionally add your electricity rate (cents per kWh) or natural gas rate (dollars per therm) to compare. Uses EIA heat contents.',
    inputSchema: {
      fuel,
      gallons: z.number().gt(0).max(100000).describe('Gallons to buy, for example 200 for a heating oil fill or 400 for a propane tank.'),
      state,
      price_per_gallon: z.number().gt(0).lt(50).optional().describe('Your dealer price per gallon. Default: the EIA average for the state.'),
      efficiency_percent: z.number().min(30).max(400).optional().describe('Appliance efficiency in percent, for example 85. Default 100 (fuel energy only).'),
      electricity_cents_per_kwh: z.number().gt(0).lt(200).optional().describe('Your electricity rate in cents per kWh, to compare.'),
      natural_gas_dollars_per_therm: z.number().gt(0).lt(20).optional().describe('Your natural gas rate in dollars per therm, to compare.'),
    },
    annotations: { title: 'Heating fuel cost', ...RO },
  }, wrap((a: any) => estimateHeatingFuelCost(fetchText, a)));

  return server;
}
