import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  Linking: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  Platform: { OS: 'android' },
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
    removeItem: vi.fn(async () => undefined),
  },
}));

vi.mock('expo-crypto', () => ({
  getRandomBytesAsync: vi.fn(async (n: number) => new Uint8Array(n).fill(0xab)),
}));

import { ANDROID_CANCEL_GRACE_MS, MOBILE_CALLBACK_URI } from './socialAuthService';

describe('socialAuthService — Resiliência OAuth Android (PR #46)', () => {
  it('define janela de graça Android >= 4000ms para evitar falso cancelamento em aparelhos de entrada', () => {
    expect(ANDROID_CANCEL_GRACE_MS).toBeGreaterThanOrEqual(4000);
    expect(ANDROID_CANCEL_GRACE_MS).toBeLessThanOrEqual(5000);
  });

  it('mantém URI de callback estrita beyondtime://auth-callback', () => {
    expect(MOBILE_CALLBACK_URI).toBe('beyondtime://auth-callback');
  });
});
