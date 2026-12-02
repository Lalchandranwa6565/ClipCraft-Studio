const retryableStatuses = new Set([408, 425, 429]);

function shouldRetryStatus(status: number) {
  return retryableStatuses.has(status) || status >= 500;
}

function retryDelay(response: Response | null, attempt: number, baseDelayMs: number, maxDelayMs: number) {
  const retryAfter = response?.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const retryAt = Number.isFinite(seconds)
      ? seconds * 1000
      : Date.parse(retryAfter) - Date.now();
    if (Number.isFinite(retryAt) && retryAt > 0) return Math.min(retryAt, maxDelayMs);
  }
  const exponentialDelay = Math.min(baseDelayMs * 2 ** attempt, maxDelayMs);
  return Math.round(exponentialDelay * (0.8 + Math.random() * 0.4));
}

export async function fetchWithRetry(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: { attempts?: number; timeoutMs?: number; baseDelayMs?: number; maxDelayMs?: number } = {},
) {
  const attempts = options.attempts ?? 3;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const baseDelayMs = options.baseDelayMs ?? 300;
  const maxDelayMs = options.maxDelayMs ?? 2_000;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const signal = init.signal
      ? AbortSignal.any([init.signal, controller.signal])
      : controller.signal;
    let response: Response | null = null;
    let requestError: unknown;

    try {
      response = await fetch(input, { ...init, signal });
      if (!shouldRetryStatus(response.status) || attempt === attempts - 1) return response;
      await response.body?.cancel();
    } catch (error) {
      requestError = error;
      if (attempt === attempts - 1) throw error;
    } finally {
      clearTimeout(timeout);
    }

    await new Promise((resolve) =>
      setTimeout(resolve, retryDelay(response, attempt, baseDelayMs, maxDelayMs)),
    );
    if (requestError && attempt === attempts - 1) throw requestError;
  }

  throw new Error("The request could not be completed after retrying.");
}
