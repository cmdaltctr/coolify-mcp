/**
 * Shared setup for the integration suites.
 *
 * Not a `*.test.ts` file, so `--testPathPattern`/`--testPathPatterns=integration` does not try to
 * collect it as a suite.
 */

import { config } from 'dotenv';
import { CoolifyClient } from '../../lib/coolify-client.js';
import { resolveLiveCredentials, tokenRejectedMessage } from './credentials.js';

// override: true because an empty COOLIFY_URL in the ambient environment
// otherwise wins over .env and silently skips every test — and a skipped suite
// reads exactly like a passing one, which is the failure these tests exist to
// catch. `parsed` records which values came from .env, for error messages.
const fromDotenv = config({ override: true, quiet: true }).parsed ?? {};

/** URL and token, from .env or the MCP server's own shell variables. See credentials.ts. */
export const credentials = resolveLiveCredentials(process.env, fromDotenv);
export const COOLIFY_URL = credentials.url.value;
export const COOLIFY_TOKEN = credentials.token.value;

export const hasCredentials = Boolean(COOLIFY_URL && COOLIFY_TOKEN);

export function warnIfSkipped(suite: string): void {
  if (!hasCredentials) {
    console.warn(
      `\n[${suite}] SKIPPED — no Coolify URL and token. Set COOLIFY_URL and COOLIFY_TOKEN ` +
        '(e.g. in .env), or COOLIFY_BASE_URL and COOLIFY_ACCESS_TOKEN as for the MCP server. ' +
        'Nothing was verified against a real Coolify.\n',
    );
  }
}

// Every suite imports this module, so this hook runs once per suite before its
// tests. A rejected token then fails each suite with one message that names
// the file and variable it came from, instead of a bare "HTTP 401" per test.
if (hasCredentials) {
  global.beforeAll(async (): Promise<void> => {
    const response = await fetch(`${COOLIFY_URL}/api/v1/version`, {
      headers: { Authorization: `Bearer ${COOLIFY_TOKEN}` },
    });
    if (response.status === 401 || response.status === 403) {
      const body = (await response.json().catch(() => ({}))) as { message?: unknown };
      const serverMessage = typeof body.message === 'string' ? body.message : undefined;
      throw new Error(tokenRejectedMessage(response.status, credentials, serverMessage));
    }
  }, 15000);
}

export const describeIf = (condition: boolean) =>
  condition ? global.describe : global.describe.skip;

export function makeClient(): CoolifyClient {
  return hasCredentials
    ? new CoolifyClient({
        baseUrl: COOLIFY_URL as string,
        accessToken: COOLIFY_TOKEN as string,
      })
    : (null as unknown as CoolifyClient);
}

/**
 * Parsed `major.minor`. Returned as a tuple rather than a float because
 * `Number('4.10')` is `4.1`, which compares as *older* than 4.2 — and the
 * pre-4.2 branch of the compat suite issues real state-changing probes, so a
 * mis-parse there is not a cosmetic bug.
 */
export function parseMajorMinor(version: string): [number, number] {
  const match = /^v?(\d+)\.(\d+)/.exec(version);
  return match ? [Number(match[1]), Number(match[2])] : [0, 0];
}

export function atLeast(actual: [number, number], target: [number, number]): boolean {
  return actual[0] > target[0] || (actual[0] === target[0] && actual[1] >= target[1]);
}

export const V4_2: [number, number] = [4, 2];

/** Resolve the instance version, or `[0, 0]` if it cannot be read. */
export async function resolveVersion(
  client: CoolifyClient,
): Promise<{ version: [number, number]; raw: string }> {
  try {
    const { version } = await client.getVersion();
    return { version: parseMajorMinor(version), raw: version };
  } catch {
    return { version: [0, 0], raw: 'unknown' };
  }
}
