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
  loadSettings(): Promise<DssSettings>;
  saveSettings(settings: DssSettings): Promise<void>;
  probeCertificate(address: string): Promise<string>;
  confirmCertificate(address: string, fingerprint: string): Promise<boolean>;
  requestToken(url: string, fingerprint: string): Promise<HttpResponse>;
  showHttpError(message: string): void;
  logRegistrationSkipped?(reason: RegistrationSkipReason): void;
  hasToken(server: string): Promise<boolean>;
  storeToken(server: string, token: string): Promise<void>;
  clearToken(): Promise<void>;
};

function isFingerprint(value: string): boolean {
  return value.length === 64 && !/[^0-9a-f]/.test(value);
}

function applicationToken(response: unknown): string {
  if (!response || typeof response !== 'object' || !('ok' in response) || response.ok !== true
    || !('result' in response) || !response.result || typeof response.result !== 'object'
    || !('applicationToken' in response.result)) {
    throw new HttpError('The DSS did not return an application token.');
  }

  const token = response.result.applicationToken;
  if (typeof token !== 'string' || !token.trim() || token !== token.trim() || token.length > 2048) {
    throw new HttpError('The DSS returned an invalid application token.');
  }
  return token;
}

export function createDssRegistration(dependencies: Dependencies) {
  const requestJson = createHttpClient(dependencies.showHttpError);
  let queue = Promise.resolve();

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

        const query = encodeURIComponent(APPLICATION_NAME);
        const url = `https://${settings.address}:${DSS_PORT}/json/system/requestApplicationToken?applicationName=${query}`;
        const token = await requestJson(
          () => dependencies.requestToken(url, fingerprint),
          applicationToken
        );
        await dependencies.storeToken(server, token);
        return true;
      });
    }
  };
}
