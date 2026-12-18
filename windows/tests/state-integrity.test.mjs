import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createPublicationStore } from '../server/agent-sharing/publication-store.mjs';
import { createArtifactService } from '../server/artifacts/artifact-service.mjs';
import { createContextManagementService } from '../server/context-management/context-management-service.mjs';
import { createConversationVersionStore } from '../server/conversations/conversation-version-store.mjs';
import { createSubmissionStore } from '../server/conversations/submission-store.mjs';
import { createEmployeeGrowthStore } from '../server/employee-growth/employee-growth-store.mjs';
import { createAgentConversationStore } from '../server/employees/agent-conversation-store.mjs';
import { createExecutionState } from '../server/execution/state.mjs';
import { createFollowUpQueueStore } from '../server/follow-up-queue/follow-up-queue-store.mjs';
import { createImageGenerationRunStore } from '../server/image-generation/image-generation-run-store.mjs';
import { createEmployeeProjectRegistry } from '../server/project-directory/employee-project-registry.mjs';
import { createProjectIdentityStore } from '../server/project-directory/project-identity-store.mjs';

async function temporaryFile(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'negus-state-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return path.join(root, 'state.json');
}

const readers = {
  publications: createPublicationStore,
  artifacts: options => createArtifactService({ ...options, allowedRoot: path.dirname(options.stateFile) }),
  context: createContextManagementService,
  submissions: createSubmissionStore,
  growth: createEmployeeGrowthStore,
  bindings: createAgentConversationStore,
  execution: options => createExecutionState(options.stateFile),
  queues: createFollowUpQueueStore,
  employees: options => createEmployeeProjectRegistry({ ...options, definitions: [] }),
  projects: createProjectIdentityStore,
};

for (const [name, open] of Object.entries(readers)) {
  test(`${name} rejects damaged state without overwriting it`, async t => {
    const stateFile = await temporaryFile(t);
    for (const content of ['{', 'null', '{}']) {
      await fs.writeFile(stateFile, content);
      await assert.rejects(async () => open({ stateFile }), error => error.message.includes(stateFile));
      assert.equal(await fs.readFile(stateFile, 'utf8'), content);
    }
  });
}

test('a failed lazy load stays retryable and never becomes an empty successful load', async t => {
  const stateFile = await temporaryFile(t);
  const images = createImageGenerationRunStore({ stateFile });
  const versions = createConversationVersionStore({ stateFile });
  await fs.writeFile(stateFile, '{');
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(images.get('run'), SyntaxError);
    await assert.rejects(versions.decorate('thread', {}), SyntaxError);
  }
  await fs.writeFile(stateFile, JSON.stringify({ version: 1, runs: [{ runId: 'run', threadId: 'thread' }] }));
  assert.equal((await images.get('run')).threadId, 'thread');
});
