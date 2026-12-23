// Codex's visible history event. A response_item contains model I/O and is
// kept separate when a fixture needs to exercise model settings or compaction.
export function visibleMessage({ timestamp, payload }) {
  const { role, id, phase, content, internal_chat_message_metadata_passthrough } = payload;
  return {
    timestamp,
    type: 'event_msg',
    payload: {
      type: role === 'user' ? 'user_message' : 'agent_message',
      id, phase, content, turn_id: internal_chat_message_metadata_passthrough?.turn_id,
      ...(role === 'assistant' && content?.every(part => part.type === 'output_text') ? { message: content?.map(part => part.text || '').join('') } : {}),
    },
  };
}
