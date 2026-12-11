export function markImageModelError(error, code, message) {
  error.imageModelUnavailable = /^(?:model_not_found|model_unavailable|unknown_model|model_not_available)$/i.test(code)
    || /(?:\bmodel\b(?:\s+['"`]?[-\w.]+['"`]?)?\s+(?:is |was )?(?:not found|not available|unavailable|does not exist)|模型(?:不存在|不可用))/i.test(message);
  return error;
}
