import { plugins } from '../plugins.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { readJson, sendJson } from './request-utils.mjs';

// Only business commands enter the usage ledger. Page loads, subscriptions,
// presence, migrations and cache refreshes are deliberately absent.
const commands = new Map(Object.entries({
  session: 'conversation_create', 'session/message': 'message_submit',
  'session/interrupt': 'turn_interrupt', 'session/user-input': 'question_answer',
  'session/name': 'conversation_rename', 'session/copy': 'conversation_copy',
  'session/fork': 'conversation_fork', 'session/provider-copy': 'conversation_transfer',
  'session/delete': 'conversation_delete', 'session/archive': 'conversation_archive_set', 'session/unarchive': 'conversation_archive_set',
  'session/model': 'conversation_model_set', 'session/reasoning-effort': 'conversation_effort_set',
  'session/context/compact': 'context_compact', 'session/context/settings': 'context_policy_set',
  'session/review': 'conversation_review', 'session/revert': 'conversation_revert',
  'session/status-panel': 'task_stop', 'tasks/register-existing': 'task_register',
  'conversation-forward': 'conversation_forward', 'conversation-summary': 'conversation_summarize',
  'group/agent-settings': 'room_model_set', 'group/interrupt': 'room_interrupt',
  'group/forward': 'room_forward', 'group/share': 'room_share',
  'agent-share': 'room_share', 'agent-conversations/open': 'employee_open',
  'employee/open': 'employee_open', 'employee/message': 'employee_message',
  'employee/model-settings': 'employee_model_set',
  'employee-growth/approve': 'employee_rule_approve', 'employee-growth/reject': 'employee_rule_reject',
  'employee-growth/add-rule': 'employee_rule_add', 'employee-growth/disable-rule': 'disable_rule',
  'employee-growth/delete-rule': 'employee_rule_remove', uploads: 'file_upload',
  'artifacts/publish': 'artifact_record', 'project-management/page-drafts': 'project_draft_create',
  'codex/skills': 'codex_skill_set', 'codex/experiments': 'codex_experiment_set',
  'model-defaults': 'model_defaults_set', 'model-defaults/selection': 'model_defaults_set',
  'fusheng/models/check': 'provider_model_check', 'usage/fusheng/credentials': 'usage_credentials_set',
  'connections/secret-input': 'secret_input',
}));
const actions = new Map(Object.entries({
  'session/queue': { enqueue:'queue_add', edit:'queue_edit', move:'queue_move', remove:'queue_remove', retry:'queue_retry', sendNow:'queue_dispatch' },
  'tasks/action': { stop:'task_stop', reconcile:'task_reconcile', 'retry-delivery':'task_redeliver' },
  'session/profile-candidates': { approve:'profile_approve', reject:'profile_reject' },
  'connections/cloudflare': { connect:'connection_connect', disconnect:'connection_disconnect', test:'connection_test' },
  'settings/image-generation': { default:'image_config_select', save:'image_config_save', delete:'image_config_delete', discover:'image_config_probe', test:'image_config_probe' },
  'model-channels': { network:'channel_network', rename:'channel_label_set', discover:'channel_discover', test:'channel_test', delete:'channel_delete', saveDefaultModel:'channel_model_set', save:'channel_save' },
  'model-channels/catalog': { refresh:'channel_catalog_refresh', 'delete-empty':'channel_cleanup' },
  'external-assistant': { sendCode:'owner_code_send', login:'owner_login', issue:'assistant_issue', revoke:'assistant_revoke', review:'approval_decide' },
}));
const clientActions = new Set(['clipboard_copy','share_copy','image_view',...plugins.flatMap(plugin => plugin.actions),
  'file_upload','conversation_refresh','project_status','task_get','codex_skill_list','codex_experiment_list',
  'image_config_list','share_link','topic_get','project_entries','project_entry_get','project_progress','web_update',
  'project_drafts','project_memory_get','room_messages','assistant_link_copy','schedule_list','workspace_current_tasks','model_benchmark_list','usage_get']);
export const isClientFeature = feature => clientActions.has(feature);

function featureFor({ pathname, searchParams }, method, body) {
  const route = pathname.slice(5);
  if (method === 'GET') {
    if (route.startsWith('media/') && (searchParams.get('save') === '1' || searchParams.get('download') === '1')) return 'message_file_get';
    if (route === 'models' && searchParams.has('refreshProvider')) return 'channel_probe';
    if (route === 'sessions' && searchParams.get('search')?.trim()) return 'conversation_search';
    return;
  }
  if (!['POST','PATCH','DELETE'].includes(method)) return;
  if (route === 'feature-use') return isClientFeature(body.feature) ? body.feature : undefined;
  if (route === 'session/status-panel' && searchParams.get('section') === 'focus') return 'focus_update';
  if (route === 'session/goal') return method === 'DELETE' ? 'goal_clear' : 'goal_set';
  if (route === 'group/message') return method === 'PATCH' ? 'room_message_edit' : 'room_post';
  if (route === 'group/rooms') return method === 'PATCH' ? 'room_update' : 'room_create';
  if (route === 'desktop/workspace') return body.key === 'tiles' ? 'workspace_tile_set' : body.key === 'expanded' ? undefined : 'workspace_preference_set';
  if (route === 'project-directory/pin') return Array.isArray(body.legacy) ? undefined : 'project_pin';
  if (route === 'apps/lynn/api/uploads') return 'file_upload';
  if (route === 'apps/lynn/api/jobs') return 'photo_job_create';
  const options = actions.get(route);
  if (!options) return commands.get(route);
  const action = body.action || (route === 'session/queue' ? 'enqueue' : 'save');
  return typeof action === 'string' && Object.hasOwn(options, action) ? options[action] : undefined;
}

// Retain attempts separately. The same request ID from two assistants or two
// projects is two different operations. No arguments or response bodies are stored.
export function featureUsage(root) {
  let db;
  const recent = new Map();
  const turnKey = (thread,turn) => createHash('sha256').update(JSON.stringify([thread,turn])).digest('hex');
  function database() {
    if (db) return db;
    const dir = path.join(root, 'runtime/usage');
    mkdirSync(dir, {recursive:true, mode:0o700});
    const connection = new DatabaseSync(path.join(dir, 'features.sqlite'));
    connection.exec(`PRAGMA busy_timeout=1500;
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=NORMAL;
      CREATE TABLE IF NOT EXISTS attempts (
        call_id TEXT PRIMARY KEY, operation_id TEXT NOT NULL, source TEXT NOT NULL,
        actor TEXT NOT NULL, feature TEXT NOT NULL, started_at INTEGER NOT NULL,
        elapsed_ms INTEGER, state TEXT NOT NULL, status INTEGER
      );
      CREATE INDEX IF NOT EXISTS by_operation ON attempts(operation_id);
      CREATE INDEX IF NOT EXISTS by_feature ON attempts(feature,started_at);
      CREATE TABLE IF NOT EXISTS pending_turns (turn TEXT, call_id TEXT PRIMARY KEY);
      CREATE INDEX IF NOT EXISTS by_turn ON pending_turns(turn);`);
    db = connection;
    return db;
  }
  const failure = error => console.warn('[feature-use]', error.code || 'write_failed');
  function start({source, actor, feature, callId = randomUUID(), requestId, scope, timestamp = Date.now()}) {
    const operation = requestId && typeof requestId === 'string'
      ? createHash('sha256').update(JSON.stringify([source,actor,feature,scope,requestId])).digest('hex')
      : callId;
    try {
      database().prepare("INSERT INTO attempts VALUES (?,?,?,?,?,?,NULL,'started',NULL)")
        .run(callId,operation,source,actor,feature,timestamp);
    } catch (error) { failure(error); }
    return (state, status = null) => {
      try {
        database().prepare("UPDATE attempts SET state=?, status=?, elapsed_ms=? WHERE call_id=? AND state='started'")
          .run(state,status,Date.now()-timestamp,callId);
      } catch (error) { failure(error); }
    };
  }
  function settle(callId, state) {
    if (!callId) return;
    try {
      database().prepare('UPDATE attempts SET state=?, elapsed_ms=?-started_at WHERE call_id=?')
        .run(state,Date.now(),callId);
    } catch (error) { failure(error); }
  }
  function finishTurn({threadId,turnId,status}) {
    if (!threadId || !turnId || !status) return;
    const key = turnKey(threadId,turnId);
    // Some providers complete before the original POST returns its turn id.
    recent.set(key,status);
    if (recent.size>100) recent.delete(recent.keys().next().value);
    try {
      for (const row of database().prepare('DELETE FROM pending_turns WHERE turn=? RETURNING call_id').all(key)) {
        settle(row.call_id,status);
      }
    } catch (error) { failure(error); }
  }
  function linkTurn(callId, thread, turn) {
    if (!thread || !turn || !callId) return;
    const key = turnKey(thread,turn);
    if (recent.has(key)) return settle(callId,recent.get(key));
    try {
      database().prepare('INSERT OR IGNORE INTO pending_turns VALUES (?,?)').run(key,callId);
    } catch (error) { failure(error); }
  }
  function observe(req, res, url) {
    const timestamp = Date.now();
    const opening = url.pathname === '/api/agent-conversations/open';
    let finish;
    req.onFeatureInput = input => {
      if (finish || (opening && !res.writableEnded)) return;
      const body = input || {};
      const feature = featureFor(url, req.method, body);
      if (!feature) return;
      const callId = randomUUID();
      finish = start({source:'ui',actor:'user',feature,timestamp,callId,
        requestId:body.submissionId || body.clientMessageId || body.requestId,
        scope:body.threadId || body.roomId || body.employeeId || body.projectId});
      if (feature==='message_submit') req.linkTurn = (thread,turn) => linkTurn(callId,thread,turn);
    };
    if (req.method === 'GET' || url.pathname === '/api/uploads') req.onFeatureInput({});
    return () => {
      if (opening && res.statusCode === 200) return;
      if (!finish) req.onFeatureInput({});
      if (!finish) return;
      const status = res.statusCode;
      const state = !res.writableEnded ? 'interrupted' : status >= 400 ? 'failed'
        : req.featureReplayed ? 'replayed' : status === 202 ? 'accepted' : 'completed';
      finish(state,status);
    };
  }
  async function clientAction(req,res,url) {
    if (url.pathname !== '/api/feature-use' || req.method !== 'POST') return false;
    const { feature } = await readJson(req, 512);
    if (!isClientFeature(feature)) sendJson(res,{error:'无效的功能名称'},400);
    else sendJson(res,{ok:true});
    return true;
  }
  const stateFor = callId => callId && database().prepare('SELECT state FROM attempts WHERE call_id=?').get(callId)?.state;
  return { start, settle, finishTurn, linkTurn, stateFor, observe, clientAction, close: () => db?.close() };
}
