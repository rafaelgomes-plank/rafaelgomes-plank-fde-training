import "server-only";

// The provider's key is unset, so the browser's own speech takes over.
export class SpeechUnavailableError extends Error {
  constructor(provider: string) {
    super(`${provider} is not configured`);
    this.name = "SpeechUnavailableError";
  }
}

// The provider failed, timed out or sent something unusable.
export class SpeechProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpeechProviderError";
  }
}

export const PROVIDER_TIMEOUT_MS = 10_000;

export async function postToProvider(
  provider: string,
  url: string,
  init: RequestInit,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
  } catch (error) {
    throw new SpeechProviderError(
      `Couldn't reach ${provider}: ${(error as Error).name}`,
    );
  }
  if (!response.ok) {
    throw new SpeechProviderError(
      `${provider} answered HTTP ${response.status}`,
    );
  }
  return response;
}
