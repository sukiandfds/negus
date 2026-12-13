export const maxUploadBytes = 20 * 1024 * 1024;
export const maxFiles = 6;
// A single base64 upload, with room for the JSON-RPC envelope.
export const maxMcpBytes = Math.ceil(maxUploadBytes / 3) * 4 + 1024 * 1024;
