import { getCompanyOverview } from './company.js';

function parseNumber(v) {
  if (v === null || v === undefined) return null;
  const n = parseFloat(String(v).replace(/[,%]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function weightedAvg(rows, field) {
  const withField = rows.filter(r => typeof r[field] === 'number');
  const totalWeight = withField.reduce((sum, r) => sum + r.weight_pct, 0);
  if (totalWeight === 0) return null;
  const sum = withField.reduce((s, r) => s + r[field] * r.weight_pct, 0);
  return Math.round((sum / totalWeight) * 100) / 100;
}

export async function analyzePortfolio({ holdings }) {
  if (!Array.isArray(holdings) || holdings.length === 0) {
    throw new Error("Pass 'holdings' as an array of { slug, weight_pct }, e.g. [{ slug: 'tata-steel', weight_pct: 12 }, ...]");
  }
  if (holdings.length > 25) throw new Error('Pass at most 25 holdings at a time');

  const totalWeight = holdings.reduce((sum, h) => sum + (h.weight_pct ?? 0), 0);

  const rows = await Promise.all(holdings.map(async ({ slug, weight_pct }) => {
    try {
      const o = await getCompanyOverview(slug);
      return {
        slug,
        weight_pct,
        company: o.company ?? slug,
        symbol: o.symbol ?? null,
        // Tijori's internal industry code, not a human-readable sector name — there's
        // no code→name mapping scraped anywhere in this codebase yet. Useful for
        // grouping holdings that share a sector, not for display as-is.
        sector_code: o.ind_code ?? null,
        mcap: o.mcap ?? null,
        pe: parseNumber(o.pe),
        roe: parseNumber(o.ratios?.['ROE'] ?? o.ratios?.['Return on Equity']),
        roce: parseNumber(o.ratios?.['ROCE'] ?? o.ratios?.['Return on Capital Employed']),
        debt_to_equity: parseNumber(o.ratios?.['Debt to Equity'] ?? o.ratios?.['Debt to Equity Ratio']),
      };
    } catch (err) {
      return { slug, weight_pct, error: err.message };
    }
  }));

  const valid = rows.filter(r => !r.error);
  const maxWeight = valid.length ? Math.max(...valid.map(r => r.weight_pct)) : 0;
  const herfindahl = valid.reduce((sum, r) => sum + (r.weight_pct / 100) ** 2, 0);

  const sectorAllocation = {};
  for (const r of valid) {
    const key = r.sector_code ?? 'unknown';
    sectorAllocation[key] = Math.round(((sectorAllocation[key] ?? 0) + r.weight_pct) * 100) / 100;
  }

  return {
    holdings_analyzed: rows.length,
    ...(Math.abs(totalWeight - 100) > 1
      ? { note: `Weights sum to ${totalWeight.toFixed(1)}%, not 100% — treated as-is rather than normalized.` }
      : {}),
    weighted_averages: {
      pe: weightedAvg(valid, 'pe'),
      roe: weightedAvg(valid, 'roe'),
      roce: weightedAvg(valid, 'roce'),
      debt_to_equity: weightedAvg(valid, 'debt_to_equity'),
    },
    concentration: {
      largest_position_pct: maxWeight,
      herfindahl_index: Math.round(herfindahl * 10000) / 10000,
    },
    sector_allocation_by_ind_code: sectorAllocation,
    holdings: rows,
  };
}
