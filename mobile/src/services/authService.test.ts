import { beforeEach, describe, expect, it, vi } from 'vitest';

const secureStoreMemory = new Map<string, string>();

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async (key: string) => secureStoreMemory.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    secureStoreMemory.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    secureStoreMemory.delete(key);
  }),
}));

import {
  loadStoredAuthSession,
  markSessionBiometricVerified,
  needsMandatoryBiometricGate,
  notifyComplianceRequired,
  requestAuthedJson,
  setOnComplianceRequired,
  type AuthSession,
} from './authService';

const BASE_SESSION: AuthSession = {
  accessToken: 'jwt-access-token',
  refreshToken: 'jwt-refresh-token',
  tokenType: 'Bearer',
  expiresInSeconds: 900,
  userId: 'user-50plus-01',
  email: 'maria@exemplo.com',
  role: 'USER',
  authProvider: 'google',
};

describe('authService — Portão Biométrico Obrigatório RF-11 (Mobile)', () => {
  beforeEach(() => {
    secureStoreMemory.clear();
  });

  it('bloqueia acesso quando perfil ainda não possui Selo de Verificado 50+ (1º cadastro)', () => {
    expect(needsMandatoryBiometricGate(BASE_SESSION, { verifiedBadge50plus: false })).toBe(true);
  });

  it('exige reconhecimento facial 1:1 em todo novo login mesmo para contas já verificadas', () => {
    expect(needsMandatoryBiometricGate(BASE_SESSION, { verifiedBadge50plus: true })).toBe(true);
  });

  it('libera acesso quando perfil está verificado e sessão atual foi validada biometricamente', () => {
    const verifiedSession: AuthSession = { ...BASE_SESSION, biometricSessionVerified: true };
    expect(needsMandatoryBiometricGate(verifiedSession, { verifiedBadge50plus: true })).toBe(false);
  });

  it('mantém bloqueio fail-closed se a sessão foi marcada mas o perfil ainda não tem o selo no servidor', () => {
    const verifiedSession: AuthSession = { ...BASE_SESSION, biometricSessionVerified: true };
    expect(needsMandatoryBiometricGate(verifiedSession, { verifiedBadge50plus: false })).toBe(true);
  });

  it('persiste biometricSessionVerified no SecureStore ao concluir verificação facial', async () => {
    const updated = await markSessionBiometricVerified(BASE_SESSION);
    expect(updated.biometricSessionVerified).toBe(true);

    const reloaded = await loadStoredAuthSession();
    expect(reloaded?.biometricSessionVerified).toBe(true);
    expect(reloaded?.userId).toBe(BASE_SESSION.userId);
  });

  it('aciona redirecionamento automático quando o servidor responde HTTP 403 de conformidade obrigatória', async () => {
    const onCompliance = vi.fn();
    setOnComplianceRequired(onCompliance);

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          code: 'BIOMETRIC_SESSION_VERIFICATION_REQUIRED',
          detail: 'Confirme sua identidade com reconhecimento facial neste login.',
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    try {
      await expect(
        requestAuthedJson(BASE_SESSION, '/api/v1/discovery', { method: 'GET' })
      ).rejects.toThrow();

      expect(onCompliance).toHaveBeenCalledWith(
        'BIOMETRIC_SESSION_VERIFICATION_REQUIRED',
        'Confirme sua identidade com reconhecimento facial neste login.'
      );
      expect(notifyComplianceRequired('FORBIDDEN', 'Acesso negado')).toBe(false);
      expect(onCompliance).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = originalFetch;
      setOnComplianceRequired(null);
    }
  });
});
