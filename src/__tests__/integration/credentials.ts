/**
 * Where the integration suites get their Coolify URL and token.
 *
 * Kept free of side effects (no dotenv, no network) so a unit test can cover
 * it; `helpers.ts` feeds it the real environment.
 *
 * Two pairs of names are accepted. `COOLIFY_URL`/`COOLIFY_TOKEN` are the
 * test-specific names, usually from `.env`. `COOLIFY_BASE_URL`/
 * `COOLIFY_ACCESS_TOKEN` are the names the MCP server itself reads, so a shell
 * that already runs the server can run the live tests with no extra file.
 * Keeping one copy of the token stops a stale second copy from winning.
 */

export interface Credential {
  value?: string;
  /** Human-readable origin, e.g. `.env (COOLIFY_TOKEN)`, for error messages. */
  source: string;
}

export interface LiveCredentials {
  url: Credential;
  token: Credential;
}

/**
 * `.env` wins over the shell, then the test-specific name wins over the
 * server's. Source is checked before name: otherwise a shell `COOLIFY_URL`
 * would beat a `.env` `COOLIFY_BASE_URL`. Empty counts as unset: an empty
 * ambient `COOLIFY_URL` must not hide a real `COOLIFY_BASE_URL` and skip every
 * suite.
 */
function pick(
  env: Record<string, string | undefined>,
  fromDotenv: Record<string, string>,
  names: readonly string[],
): Credential {
  for (const fromFile of [true, false]) {
    for (const name of names) {
      const value = env[name];
      if (value && name in fromDotenv === fromFile) {
        return { value, source: fromFile ? `.env (${name})` : `shell (${name})` };
      }
    }
  }
  return { source: names.join(' or ') + ' (not set)' };
}

export function resolveLiveCredentials(
  env: Record<string, string | undefined>,
  fromDotenv: Record<string, string> = {},
): LiveCredentials {
  const url = pick(env, fromDotenv, ['COOLIFY_URL', 'COOLIFY_BASE_URL']);
  // Trailing slashes produce `//api/v1/...`, which Coolify's catch-all 404s,
  // making every "method rejected" assertion pass for the wrong reason.
  if (url.value) url.value = url.value.replace(/\/+$/, '');
  return {
    url,
    token: pick(env, fromDotenv, ['COOLIFY_TOKEN', 'COOLIFY_ACCESS_TOKEN']),
  };
}

/**
 * The message a suite fails with when Coolify refuses the token. Names the
 * file and variable the token came from, because "HTTP 401" alone sent a
 * debugging session after the wrong file. A 403 means the token was accepted
 * but the request was not allowed (API disabled, IP not allowed, or missing
 * abilities), so it passes on Coolify's own reason instead of blaming the token.
 */
export function tokenRejectedMessage(
  status: number,
  credentials: LiveCredentials,
  serverMessage?: string,
): string {
  let host = credentials.url.value ?? '';
  try {
    host = new URL(host).host;
  } catch {
    // Keep the raw value; it is still the best clue available.
  }
  const sources =
    `Token came from ${credentials.token.source}, URL from ${credentials.url.source}. ` +
    'Note that .env overrides the shell.';
  if (status === 403) {
    const reason = serverMessage ? ` Coolify said: "${serverMessage.slice(0, 200)}".` : '';
    return (
      `Coolify at ${host} accepted the token but refused the request (HTTP ${status}).${reason} ` +
      'Check that the API is enabled, this IP is allowed, and the token has the needed abilities. ' +
      sources
    );
  }
  return (
    `Coolify at ${host} rejected the token from ${credentials.token.source} (HTTP ${status}). ` +
    'The token is wrong, revoked, or belongs to a different Coolify instance. ' +
    sources
  );
}
