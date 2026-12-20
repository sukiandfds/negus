import test from 'node:test';
import assert from 'node:assert/strict';
import { validGoogleClient } from '../server/connections/secret-input.mjs';
import { ownerSessions } from '../server/external-assistant/owner.mjs';

const defaults = ['negus-515610', 'https://auth.negus.us.ci/api/auth/callback/google', 'https://auth.negus.us.ci'];
const overrides = ['test-project', 'https://callback.example.test/google', 'https://account.example.test'];
const keys = ['NEGUS_GOOGLE_PROJECT_ID', 'NEGUS_GOOGLE_REDIRECT_URI', 'NEGUS_AUTH_ORIGIN'];

for (const custom of [false, true]) {
  test(custom ? 'auth environment overrides' : 'auth defaults', async t => {
    const previous = process.env;
    process.env = { ...previous };
    t.after(() => { process.env = previous; });
    keys.forEach((key, i) => {
      if (custom) process.env[key] = overrides[i];
      else delete process.env[key];
    });
    const [project, redirect, origin] = custom ? overrides : defaults;
    const [otherProject, otherRedirect] = custom ? defaults : overrides;
    const web = {
      project_id: project, redirect_uris: [redirect],
      client_id: 'test.apps.googleusercontent.com', client_secret: 'placeholder',
    };
    assert.equal(validGoogleClient(web), true);
    assert.equal(validGoogleClient({ ...web, project_id: otherProject }), false);
    assert.equal(validGoogleClient({ ...web, redirect_uris: [otherRedirect] }), false);

    const request = t.mock.fn(async () => ({ ok: true, json: async () => ({}) }));
    await ownerSessions('.', { request }).send('owner@example.test');
    const [url, options] = request.mock.calls[0].arguments;
    assert.equal(url, origin + '/api/auth/email-otp/send-verification-otp');
    assert.equal(options.headers.origin, origin);
  });
}
