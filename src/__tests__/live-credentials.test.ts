/**
 * Unit tests for how the live integration suites find their Coolify URL and
 * token. Lives outside `integration/` so `npm test` (and CI) runs it.
 */
import { resolveLiveCredentials, tokenRejectedMessage } from './integration/credentials.js';

describe('resolveLiveCredentials', () => {
  it('uses the test-specific names and says they came from .env', () => {
    const env = { COOLIFY_URL: 'https://c.example/', COOLIFY_TOKEN: 'from-env-file' };
    const result = resolveLiveCredentials(env, env);

    expect(result.url.value).toBe('https://c.example');
    expect(result.token.value).toBe('from-env-file');
    expect(result.token.source).toBe('.env (COOLIFY_TOKEN)');
  });

  it("falls back to the MCP server's own variables when the test names are unset", () => {
    const result = resolveLiveCredentials({
      COOLIFY_BASE_URL: 'https://c.example',
      COOLIFY_ACCESS_TOKEN: 'from-shell',
    });

    expect(result.url.value).toBe('https://c.example');
    expect(result.token.value).toBe('from-shell');
    expect(result.url.source).toBe('shell (COOLIFY_BASE_URL)');
    expect(result.token.source).toBe('shell (COOLIFY_ACCESS_TOKEN)');
  });

  it('treats an empty test variable as unset so it cannot hide a real one', () => {
    const result = resolveLiveCredentials({
      COOLIFY_TOKEN: '',
      COOLIFY_ACCESS_TOKEN: 'from-shell',
    });

    expect(result.token.value).toBe('from-shell');
  });

  it('prefers the test-specific token when both are set', () => {
    const result = resolveLiveCredentials({
      COOLIFY_TOKEN: 'test-token',
      COOLIFY_ACCESS_TOKEN: 'mcp-token',
    });

    expect(result.token.value).toBe('test-token');
    expect(result.token.source).toBe('shell (COOLIFY_TOKEN)');
  });

  it('lets .env win over the shell even when the shell uses the test-specific name', () => {
    // dotenv override:true has already copied .env into the environment, so
    // COOLIFY_BASE_URL here holds the .env value and COOLIFY_URL the shell's.
    const fromDotenv = { COOLIFY_BASE_URL: 'https://dotenv.example', COOLIFY_ACCESS_TOKEN: 'dt' };
    const env = { ...fromDotenv, COOLIFY_URL: 'https://shell.example', COOLIFY_TOKEN: 'st' };
    const result = resolveLiveCredentials(env, fromDotenv);

    expect(result.url.value).toBe('https://dotenv.example');
    expect(result.url.source).toBe('.env (COOLIFY_BASE_URL)');
    expect(result.token.value).toBe('dt');
  });

  it('reports which names were looked for when nothing is set', () => {
    const result = resolveLiveCredentials({});

    expect(result.token.value).toBeUndefined();
    expect(result.token.source).toBe('COOLIFY_TOKEN or COOLIFY_ACCESS_TOKEN (not set)');
  });
});

describe('tokenRejectedMessage', () => {
  it('names the host, the token source and the HTTP status', () => {
    const credentials = resolveLiveCredentials(
      { COOLIFY_URL: 'https://c.example/', COOLIFY_TOKEN: 'secret-value' },
      { COOLIFY_TOKEN: 'secret-value' },
    );

    const message = tokenRejectedMessage(401, credentials);

    expect(message).toContain('c.example');
    expect(message).toContain('.env (COOLIFY_TOKEN)');
    expect(message).toContain('HTTP 401');
    // The message is printed in test output, so it must never carry the token.
    expect(message).not.toContain('secret-value');
  });

  it('on 403 says the token was accepted and passes on what Coolify said', () => {
    const credentials = resolveLiveCredentials({
      COOLIFY_BASE_URL: 'https://c.example',
      COOLIFY_ACCESS_TOKEN: 'secret-value',
    });

    // A 403 can mean the API is off or this IP is not allowed, so blaming the
    // token would send someone to the wrong setting.
    const message = tokenRejectedMessage(
      403,
      credentials,
      'You are not allowed to access the API.',
    );

    expect(message).toContain('HTTP 403');
    expect(message).toContain('You are not allowed to access the API.');
    expect(message).toContain('shell (COOLIFY_ACCESS_TOKEN)');
    expect(message).not.toContain('wrong, revoked');
    expect(message).not.toContain('secret-value');
  });
});
