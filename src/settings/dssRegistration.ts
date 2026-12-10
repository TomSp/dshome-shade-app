import { createHttpClient, HttpError, runHttpTransport, type HttpResponse } from '../network/http.ts';
import { DSS_PORT, isIpv4Address } from './dssAddress.ts';

export const APPLICATION_NAME = 'ds Home Shade';

export type DssSettings = {
  address: string;
  fingerprint?: string;
  certificateDeclined?: boolean;
};

export type RegistrationSkipReason = 'no-address' | 'certificate-declined' | 'saved-token';

type Dependencies = {
  deviceModel?: string;
  loadSettings(): Promise<DssSettings>;
  saveSettings(settings: DssSettings): Promise<void>;
  probeCertificate(address: string): Promise<string>;
  confirmCertificate(address: string, fingerprint: string): Promise<boolean>;
  requestToken(url: string, fingerprint: string): Promise<HttpResponse>;
  requestLogin(url: string, fingerprint: string): Promise<HttpResponse>;
  logLoginResponse?(status: number, summary: string): void;
  requestEnableToken(url: string, fingerprint: string): Promise<HttpResponse>;
  showHttpError(message: string): void;
  logRegistrationSkipped?(reason: RegistrationSkipReason): void;
  hasToken(server: string): Promise<boolean>;
  getApplicationToken(server: string): Promise<string | null>;
  storeToken(server: string, token: string): Promise<void>;
  clearToken(): Promise<void>;
};

function isFingerprint(value: string): boolean {
  return value.length === 64 && !/[^0-9a-f]/.test(value);
}

function readToken(response: unknown, field: 'applicationToken' | 'token'): string {
  const label = field === 'applicationToken' ? 'application token' : 'session token';
  if (!response || typeof response !== 'object' || !('ok' in response) || response.ok !== true
    || !('result' in response) || !response.result || typeof response.result !== 'object') {
    throw new HttpError(`The DSS did not return a valid ${label}.`);
  }

  const token = (response.result as Record<string, unknown>)[field];
  if (typeof token !== 'string' || !token.trim() || token !== token.trim() || token.length > 2048) {
    throw new HttpError(`The DSS did not return a valid ${label}.`);
  }
  return token;
}

function summarizeLoginResponse(response: unknown, safeMessage: string | undefined): string {
  if (!response || typeof response !== 'object' || Array.isArray(response)) {
    return 'No JSON response object';
  }

  const { ok, result } = response as Record<string, unknown>;
  const hasToken = result && typeof result === 'object' && 'token' in result;
  return JSON.stringify({
    ok: typeof ok === 'boolean' ? ok : undefined,
    result: hasToken ? { token: '[redacted]' } : undefined,
    message: safeMessage
  });
}

export function createDssRegistration(dependencies: Dependencies) {
  const requestJson = createHttpClient(dependencies.showHttpError);
  let queue = Promise.resolve();
  let sessionToken: string | undefined;
  let applicationTokenEnabled = false;

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  return {
    saveAddress(address: string) {
      return enqueue(async () => {
        if (address && !isIpv4Address(address)) {
          throw new Error('Invalid DSS address.');
        }
        const previous = await dependencies.loadSettings();
        if (address === previous.address) return;

        await dependencies.clearToken();
        sessionToken = undefined;
        applicationTokenEnabled = false;
        await dependencies.saveSettings({ address });
      });
    },

    registerSaved() {
      return enqueue(async () => {
        const settings = await dependencies.loadSettings();
        if (!settings.address) {
          dependencies.logRegistrationSkipped?.('no-address');
          return false;
        }
        if (!isIpv4Address(settings.address) ||
            (settings.fingerprint && !isFingerprint(settings.fingerprint))) {
          throw new Error('Invalid DSS settings.');
        }
        if (settings.certificateDeclined) {
          dependencies.logRegistrationSkipped?.('certificate-declined');
          return false;
        }

        let fingerprint = settings.fingerprint;
        if (!fingerprint) {
          const offered = await runHttpTransport(
            () => dependencies.probeCertificate(settings.address),
            dependencies.showHttpError
          );
          if (!isFingerprint(offered)) {
            const error = new HttpError('The DSS did not present a valid certificate fingerprint.');
            dependencies.showHttpError(error.message);
            throw error;
          }
          if (!(await dependencies.confirmCertificate(settings.address, offered))) {
            await dependencies.saveSettings({ address: settings.address, certificateDeclined: true });
            return false;
          }
          await dependencies.saveSettings({ address: settings.address, fingerprint: offered });
          fingerprint = offered;
        }

        const server = JSON.stringify([settings.address, fingerprint]);
        if (await dependencies.hasToken(server)) {
          dependencies.logRegistrationSkipped?.('saved-token');
          return true;
        }

        const model = dependencies.deviceModel?.trim();
        const applicationName = model && model.toLowerCase() !== 'unknown'
          ? `${model}: ${APPLICATION_NAME}`
          : APPLICATION_NAME;
        const query = encodeURIComponent(applicationName);
        const url = `https://${settings.address}:${DSS_PORT}/json/system/requestApplicationToken?applicationName=${query}`;
        const token = await requestJson(
          () => dependencies.requestToken(url, fingerprint),
          (response) => readToken(response, 'applicationToken')
        );
        await dependencies.storeToken(server, token);
        return true;
      });
    },

    getSessionToken() {
      return sessionToken;
    },

    isSignedIn() {
      return applicationTokenEnabled && !!sessionToken;
    },

    login(username: string, password: string, onEnabling?: () => void) {
      return enqueue(async () => {
        const user = username.trim();
        if (!user || !password) throw new Error('Enter your DSS username and password.');

        const { address, fingerprint, certificateDeclined } = await dependencies.loadSettings();
        if (!isIpv4Address(address) || !fingerprint || !isFingerprint(fingerprint) ||
            certificateDeclined) {
          throw new Error('The DSS must be registered before signing in.');
        }
        const applicationToken = await dependencies.getApplicationToken(JSON.stringify([address, fingerprint]));
        if (!applicationToken) {
          throw new Error('The DSS must be registered before signing in.');
        }

        applicationTokenEnabled = false;
        sessionToken = undefined;
        const query = `user=${encodeURIComponent(user)}&password=${encodeURIComponent(password)}`;
        const systemUrl = `https://${address}:${DSS_PORT}/json/system`;
        sessionToken = await requestJson(
          () => dependencies.requestLogin(`${systemUrl}/login?${query}`, fingerprint),
          (response) => readToken(response, 'token'),
          {
            sensitiveValues: [user, password],
            rejectionMessage: 'The DSS rejected the login. Check your username and password.',
            onResponse: (status, response, message) =>
              dependencies.logLoginResponse?.(status, summarizeLoginResponse(response, message))
          }
        );

        onEnabling?.();
        const enableQuery = `applicationToken=${encodeURIComponent(applicationToken)}&token=${encodeURIComponent(sessionToken)}`;
        await requestJson(
          () => dependencies.requestEnableToken(`${systemUrl}/enableToken?${enableQuery}`, fingerprint),
          (response) => {
            if (!response || typeof response !== 'object' || !('ok' in response) || response.ok !== true) {
              throw new HttpError('The DSS did not confirm that the application token was enabled.');
            }
          },
          { sensitiveValues: [sessionToken, applicationToken], rejectionMessage: 'The DSS could not enable the application token.' }
        );
        applicationTokenEnabled = true;
      });
    }
  };
}
