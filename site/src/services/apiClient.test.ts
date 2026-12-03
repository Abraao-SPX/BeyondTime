import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchWithSessionRefresh,
  registerSessionLifecycleCallbacks,
} from './apiClient';
import type { AuthSession } from '../types/auth';

const MOCK_SESSION: AuthSession = {
  accessToken: 'jwt-access-token',
  refreshToken: 'jwt-refresh-token',
  tokenType: 'Bearer',
  expiresInSeconds: 900,
  userId: 'user-50plus-web',
  email: 'helena@beyondtime.com.br',
  role: 'USER',
  biometricSessionVerified: true,
};

describe('apiClient — Interceptação HTTP 403 de Conformidade (RF-11)', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    registerSessionLifecycleCallbacks({});
  });

  it('notifica onComplianceRequired quando rota core retorna 403 BIOMETRIC_SESSION_VERIFICATION_REQUIRED', async () => {
    const onComplianceRequired = vi.fn();
    registerSessionLifecycleCallbacks({ onComplianceRequired });

    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          code: 'BIOMETRIC_SESSION_VERIFICATION_REQUIRED',
          detail: 'Confirme sua identidade com reconhecimento facial neste login.',
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const response = await fetchWithSessionRefresh(MOCK_SESSION, '/api/v1/discovery', (token) => ({
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    }));

    expect(response.status).toBe(403);
    expect(onComplianceRequired).toHaveBeenCalledTimes(1);
    expect(onComplianceRequired).toHaveBeenCalledWith(
      'BIOMETRIC_SESSION_VERIFICATION_REQUIRED',
      'Confirme sua identidade com reconhecimento facial neste login.'
    );
  });

  it('não aciona onComplianceRequired para 403 genérico fora da lista de conformidade', async () => {
    const onComplianceRequired = vi.fn();
    registerSessionLifecycleCallbacks({ onComplianceRequired });

    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          code: 'FORBIDDEN',
          detail: 'Acesso negado.',
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const response = await fetchWithSessionRefresh(MOCK_SESSION, '/api/v1/discovery', (token) => ({
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    }));

    expect(response.status).toBe(403);
    expect(onComplianceRequired).not.toHaveBeenCalled();
  });
});
