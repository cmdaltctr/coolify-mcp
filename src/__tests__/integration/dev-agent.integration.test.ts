/**
 * Live checks for the dev-agent primitives (ADR-001): destinations, shared env,
 * rollback images, and the execute-now route behind `scheduled_tasks` run_once.
 *
 * The unit tests mock every response, so they only prove the client matches
 * the types we wrote. These checks prove the types match what a real Coolify
 * returns, which CLAUDE.md says the OpenAPI spec cannot be trusted to do.
 *
 * **Side effects: none.** Every call is a read, except one POST to the
 * execute route with a uuid that does not exist, which Coolify rejects before
 * anything runs. Shared-env values are read masked; no secret is revealed.
 *
 * Skipped below Coolify v4.3, where these routes do not exist.
 */

import { CoolifyApiError, isRoutingCatchAll } from '../../lib/coolify-client.js';
import {
  atLeast,
  describeIf,
  hasCredentials,
  makeClient,
  parseMajorMinor,
  warnIfSkipped,
} from './helpers.js';

warnIfSkipped('dev-agent');

const V4_3: [number, number] = [4, 3];

describeIf(hasCredentials)('dev-agent primitives (live, read-only)', () => {
  const client = makeClient();
  let supported = false;

  beforeAll(async () => {
    const { version } = await client.getVersion();
    supported = atLeast(parseMajorMinor(version), V4_3);
    if (!supported) console.warn('[dev-agent] Coolify is older than v4.3; checks skipped.');
  }, 15000);

  it('lists destinations and reads one back by uuid', async () => {
    if (!supported) return;
    const destinations = await client.listDestinations();
    expect(Array.isArray(destinations)).toBe(true);
    if (destinations.length === 0) return;

    const one = await client.getDestination(destinations[0].uuid);
    expect(one.uuid).toBe(destinations[0].uuid);
    expect(typeof one.network).toBe('string');
  }, 15000);

  it('lists team shared env vars masked, with numeric ids', async () => {
    if (!supported) return;
    const variables = await client.listTeamSharedEnvVars();
    expect(Array.isArray(variables)).toBe(true);
    for (const v of variables) {
      // `get`, `update` and `delete` address a variable by this id.
      expect(typeof v.id).toBe('number');
      expect(typeof v.key).toBe('string');
      expect(v.value).toBe('***');
    }
  }, 15000);

  it('returns rollback images in the documented shape', async () => {
    if (!supported) return;
    const apps = await client.listApplications();
    if (apps.length === 0) return;

    const result = await client.listRollbackImages(apps[0].uuid);
    expect(result.images === undefined || Array.isArray(result.images)).toBe(true);
    expect(result.current === null || typeof result.current === 'string').toBe(true);
    for (const image of result.images ?? []) {
      expect(typeof image.tag).toBe('string');
      expect(typeof image.is_current).toBe('boolean');
    }
  }, 30000);

  it('answers a missing task on the execute route with a controller 404, not the catch-all', async () => {
    // run_once falls back to the every-minute cron only on a routing
    // catch-all 404. If a present route answered "not found" in the
    // catch-all's shape, run_once would wrongly fall back on current Coolify.
    if (!supported) return;
    const apps = await client.listApplications();
    if (apps.length === 0) return;

    const error = await client
      .executeApplicationScheduledTask(apps[0].uuid, 'coolify-mcp-test-missing-task')
      .then(() => undefined)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(CoolifyApiError);
    expect((error as CoolifyApiError).status).toBe(404);
    expect(isRoutingCatchAll(error as CoolifyApiError)).toBe(false);
  }, 15000);
});
