export type HttpResponse = { status: number; body: string };

export class HttpError extends Error {}

type RequestOptions = {
  sensitiveValues?: readonly string[];
  rejectionMessage?: string;
  onResponse?(status: number, payload: unknown, safeMessage: string | undefined): void;
};

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function serverMessage(value: unknown, sensitiveValues: readonly string[] = []): string | undefined {
  if (typeof value !== 'string') return undefined;
  let message = value;
  for (const secret of sensitiveValues) {
    if (!secret) continue;
    const forms = [secret, JSON.stringify(secret).slice(1, -1)];
    try {
      const encoded = encodeURIComponent(secret);
      forms.push(encoded, encoded.replaceAll('%20', '+'));
    } catch { /* An invalid Unicode sequence has no URI-encoded form. */ }
    for (const form of new Set(forms)) {
      message = message.replaceAll(form, '[redacted]');
    }
  }
  const text = message
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/["']?\b(authorization|password|secret|(?:application|access|refresh|session|login)?[_ -]?token|api[_ -]?key)\b["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;&]+)/gi,
      '$1=[redacted]')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return undefined;
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

function transportMessage(error: unknown): string {
  const code = object(error)?.code;
  switch (code) {
    case 'ERR_DSS_TLS':
      return 'Could not verify the DSS certificate. It may have changed or expired. Check with the server administrator.';
    case 'ERR_DSS_TIMEOUT':
      return 'The DSS request timed out. Check that the server is reachable.';
    case 'ERR_DSS_RESPONSE':
      return 'The DSS response is too large.';
    default:
      return 'Could not reach the DSS. Check the IP address and your network connection.';
  }
}

export async function runHttpTransport<T>(
  send: () => Promise<T>,
  showError: (message: string) => void
): Promise<T> {
  try {
    return await send();
  } catch (error) {
    showError(transportMessage(error));
    throw error;
  }
}

export function createHttpClient(showError: (message: string) => void) {
  return async function requestJson<T>(
    send: () => Promise<HttpResponse>,
    readResult: (response: unknown) => T,
    options?: RequestOptions
  ): Promise<T> {
    const response = await runHttpTransport(send, showError);

    try {
      const success = response.status >= 200 && response.status < 300;
      let payload: unknown;
      let validJson = false;
      try {
        payload = JSON.parse(response.body);
        validJson = true;
      } catch { /* The HTTP status still applies when the body cannot be parsed. */ }

      const envelope = object(payload);
      const error = envelope?.error;
      const result = object(envelope?.result);
      const sensitiveValues = [
        ...(options?.sensitiveValues ?? []),
        ...[result?.token, result?.applicationToken].filter((value) => typeof value === 'string')
      ];
      const detail = [
        envelope?.message, object(error)?.message, error, result?.message
      ].map((value) => serverMessage(value, sensitiveValues)).find((message) => message);
      options?.onResponse?.(response.status, payload, detail);

      if (!success) {
        throw new HttpError(detail ? `HTTP ${response.status} · ${detail}` : `HTTP ${response.status}`);
      }
      if (!validJson) throw new HttpError('The DSS returned an invalid JSON response.');
      if (envelope?.ok === false || error) {
        throw new HttpError(detail ?? options?.rejectionMessage ?? 'The DSS rejected the request.');
      }

      try {
        return readResult(payload);
      } catch (error) {
        if (detail) throw new HttpError(detail);
        throw error;
      }
    } catch (error) {
      showError(error instanceof HttpError ? error.message : 'The DSS returned an unexpected response.');
      throw error;
    }
  };
}
