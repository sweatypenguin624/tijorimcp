import { browserFetch } from '../browser.js';

const BASE_URL = 'https://www.tijorifinance.com';

// Reuses the already-documented search endpoint (see docs/ARCHITECTURE.md §5) purely
// as a cheap liveness probe — lets an assistant check session health up front instead
// of discovering it's expired mid-workflow after several other tool calls.
export async function checkSessionStatus() {
  try {
    const raw = await browserFetch(`${BASE_URL}/api/v1/ind/company_search/?q=tcs`);
    if (typeof raw === 'string') {
      return {
        status: 'unknown',
        message: 'Got an HTML response instead of JSON. The site may be up but behaving unexpectedly — if other tools also fail, run: node discover.js --reauth',
      };
    }
    return { status: 'valid', message: 'Session is active.' };
  } catch (err) {
    if (err.code === 'SESSION_EXPIRED') {
      return { status: 'expired', message: 'Session expired. Run: node discover.js --reauth' };
    }
    throw err;
  }
}
