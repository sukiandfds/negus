// Compatibility import for callers that still use the former client name.
// Configuration, model selection, persistence and idempotency live in image-service.
export { createImageService as createConfiguredImageClient, ImageServiceError } from "./image-service.mjs";
