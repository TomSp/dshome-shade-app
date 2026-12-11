import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireNativeModule, requireOptionalNativeModule } from 'expo';
import { Alert, Platform } from 'react-native';

import type { HttpResponse } from '../network/http';
import { showHttpError } from '../network/httpAlert';
import { DSS_ADDRESS_KEY, DSS_PORT } from './dssAddress';
import { createDssRegistration, type ActionPreferences, type DssSettings, type RegistrationSkipReason } from './dssRegistration';

type DssModule = {
  probeCertificate(address: string): Promise<string>;
  requestToken(url: string, fingerprint: string): Promise<HttpResponse>;
  requestLogin(url: string, fingerprint: string): Promise<HttpResponse>;
  logLoginResponse?(status: number, summary: string): void;
  requestEnableToken(url: string, fingerprint: string): Promise<HttpResponse>;
  requestApplicationLogin(url: string, fingerprint: string): Promise<HttpResponse>;
  requestApartmentStructure(url: string, fingerprint: string): Promise<HttpResponse>;
  requestDeviceScene(url: string, fingerprint: string): Promise<HttpResponse>;
  requestEvents(url: string, fingerprint: string): Promise<HttpResponse>;
  requestRaiseEvent(url: string, fingerprint: string): Promise<HttpResponse>;
  getApplicationToken(server: string): Promise<string | null>;
  hasToken(server: string): Promise<boolean>;
  storeToken(server: string, token: string): Promise<void>;
  clearToken(): Promise<void>;
  logRegistrationSkipped?(reason: RegistrationSkipReason): void;
};

const ROOM_ORDER_KEY = 'dshome-shade.room-order.';
const DEVICE_ORDER_KEY = 'dshome-shade.device-order.';
const ACTION_PREFERENCES_KEY = 'dshome-shade.action-preferences.';

async function loadActionPreferences(server: string): Promise<ActionPreferences | undefined> {
  const value = await AsyncStorage.getItem(ACTION_PREFERENCES_KEY + server);
  const stored: unknown = value === null ? undefined : JSON.parse(value);
  if (!stored || typeof stored !== 'object' || !('order' in stored) || !('hidden' in stored)) return undefined;
  const { order, hidden } = stored;
  if (!Array.isArray(order) || !Array.isArray(hidden)) return undefined;
  return {
    order: order.filter((id): id is string | null => id === null || typeof id === 'string'),
    hidden: hidden.filter((id): id is string => typeof id === 'string')
  };
}

async function loadDeviceOrder(server: string, roomId: number): Promise<readonly string[]> {
  const value = await AsyncStorage.getItem(`${DEVICE_ORDER_KEY}${server}.${roomId}`);
  const stored: unknown = value === null ? [] : JSON.parse(value);
  return Array.isArray(stored) ? stored.filter((key): key is string => typeof key === 'string') : [];
}

async function loadRoomOrder(server: string): Promise<readonly number[]> {
  const value = await AsyncStorage.getItem(ROOM_ORDER_KEY + server);
  const stored: unknown = value === null ? [] : JSON.parse(value);
  return Array.isArray(stored)
    ? stored.filter((id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id >= 0)
    : [];
}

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
    const applicationTokenEnabled = 'applicationTokenEnabled' in settings &&
      typeof settings.applicationTokenEnabled === 'boolean' ? settings.applicationTokenEnabled : undefined;
    return { address: settings.address, fingerprint, certificateDeclined, applicationTokenEnabled };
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
  requestApplicationLogin: (url, fingerprint) => nativeDss().requestApplicationLogin(url, fingerprint),
  requestApartmentStructure: (url, fingerprint) => nativeDss().requestApartmentStructure(url, fingerprint),
  requestDeviceScene: (url, fingerprint) => nativeDss().requestDeviceScene(url, fingerprint),
  requestEvents: (url, fingerprint) => nativeDss().requestEvents(url, fingerprint),
  requestRaiseEvent: (url, fingerprint) => nativeDss().requestRaiseEvent(url, fingerprint),
  loadRoomOrder,
  storeRoomOrder: (server, order) => order.length
    ? AsyncStorage.setItem(ROOM_ORDER_KEY + server, JSON.stringify(order))
    : AsyncStorage.removeItem(ROOM_ORDER_KEY + server),
  loadDeviceOrder,
  loadActionPreferences,
  storeActionPreferences: (server, preferences) => AsyncStorage.setItem(ACTION_PREFERENCES_KEY + server, JSON.stringify(preferences)),
  storeDeviceOrder: (server, roomId, order) => {
    const key = `${DEVICE_ORDER_KEY}${server}.${roomId}`;
    return order.length ? AsyncStorage.setItem(key, JSON.stringify(order)) : AsyncStorage.removeItem(key);
  },
  showHttpError,
  logRegistrationSkipped: (reason) =>
    requireOptionalNativeModule<DssModule>('DshomeDss')?.logRegistrationSkipped?.(reason),
  hasToken: (server) => nativeDss().hasToken(server),
  getApplicationToken: (server) => nativeDss().getApplicationToken(server),
  storeToken: (server, token) => nativeDss().storeToken(server, token),
  clearToken: () => nativeDss().clearToken()
});
