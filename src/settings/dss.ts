import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireNativeModule, requireOptionalNativeModule } from 'expo';
import { Alert, Platform } from 'react-native';

import type { HttpResponse } from '../network/http';
import { showHttpError } from '../network/httpAlert';
import { DSS_ADDRESS_KEY, DSS_PORT } from './dssAddress';
import { createDssRegistration, type DssSettings, type RegistrationSkipReason } from './dssRegistration';

type DssModule = {
  probeCertificate(address: string): Promise<string>;
  requestToken(url: string, fingerprint: string): Promise<HttpResponse>;
  requestLogin(url: string, fingerprint: string): Promise<HttpResponse>;
  logLoginResponse?(status: number, summary: string): void;
  requestEnableToken(url: string, fingerprint: string): Promise<HttpResponse>;
  getApplicationToken(server: string): Promise<string | null>;
  hasToken(server: string): Promise<boolean>;
  storeToken(server: string, token: string): Promise<void>;
  clearToken(): Promise<void>;
  logRegistrationSkipped?(reason: RegistrationSkipReason): void;
};

function nativeDss() {
  return requireNativeModule<DssModule>('DshomeDss');
}

export function hasDssNativeLogging(): boolean {
  const module = requireOptionalNativeModule<DssModule>('DshomeDss');
  return typeof module?.logRegistrationSkipped === 'function';
}

export async function loadDssSettings(): Promise<DssSettings> {
  const saved = await AsyncStorage.getItem(DSS_ADDRESS_KEY);
  if (!saved?.startsWith('{')) {
    return { address: saved ?? '' };
  }

  const settings: unknown = JSON.parse(saved);
  if (settings && typeof settings === 'object' && 'address' in settings &&
      typeof settings.address === 'string') {
    const fingerprint = 'fingerprint' in settings && typeof settings.fingerprint === 'string'
      ? settings.fingerprint
      : undefined;
    const certificateDeclined = 'certificateDeclined' in settings && settings.certificateDeclined === true;
    return { address: settings.address, fingerprint, certificateDeclined };
  }

  throw new Error('Invalid saved DSS settings.');
}

function confirmCertificate(address: string, fingerprint: string): Promise<boolean> {
  const formatted = fingerprint.replace(/(..)(?=.)/g, '$1:').toUpperCase();
  return new Promise((resolve) => {
    Alert.alert(
      'Trust this DSS certificate?',
      `Server ${address}:${DSS_PORT}\nSHA-256\n${formatted}\n\nCompare this fingerprint with the one from your DSS administrator before accepting.`,
      [
        { text: 'Decline', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Accept', onPress: () => resolve(true) }
      ],
      { cancelable: false, onDismiss: () => resolve(false) }
    );
  });
}

export const dssRegistration = createDssRegistration({
  deviceModel: Platform.OS === 'android' ? Platform.constants.Model : undefined,
  loadSettings: loadDssSettings,
  saveSettings: (settings) => settings.address
    ? AsyncStorage.setItem(DSS_ADDRESS_KEY, JSON.stringify(settings))
    : AsyncStorage.removeItem(DSS_ADDRESS_KEY),
  probeCertificate: (address) => nativeDss().probeCertificate(address),
  confirmCertificate,
  requestToken: (url, fingerprint) => nativeDss().requestToken(url, fingerprint),
  requestLogin: (url, fingerprint) => nativeDss().requestLogin(url, fingerprint),
  logLoginResponse: (status, summary) => nativeDss().logLoginResponse?.(status, summary),
  requestEnableToken: (url, fingerprint) => nativeDss().requestEnableToken(url, fingerprint),
  showHttpError,
  logRegistrationSkipped: (reason) =>
    requireOptionalNativeModule<DssModule>('DshomeDss')?.logRegistrationSkipped?.(reason),
  hasToken: (server) => nativeDss().hasToken(server),
  getApplicationToken: (server) => nativeDss().getApplicationToken(server),
  storeToken: (server, token) => nativeDss().storeToken(server, token),
  clearToken: () => nativeDss().clearToken()
});
