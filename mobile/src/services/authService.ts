/**
 * BeyondTime Mobile (React Native Expo — br.com.beyondtime)
 * Cliente REST de Autenticação JWT, Persistência Segura (SecureStore), Auto-Refresh 401,
 * Cadastro, Recuperação de Senha, Biometria e Perfil (RF-01, RF-02, RF-03, RF-06, RF-11, RF-14)
 */

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { API_BASE_URL } from '../config/env';

export interface SocialLoginRequest {
  idToken: string;
  birthDate?: string; // YYYY-MM-DD (RF02)
}

export interface RegisterRequest {
  email: string;
  phone?: string;
  password: string;
  birthDate: string; // YYYY-MM-DD (RF02)
}

export type AuthProviderType = 'email' | 'social' | 'google' | 'facebook';

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresInSeconds: number;
  userId: string;
  email: string;
  role: string;
  authProvider?: AuthProviderType;
  hasPassword?: boolean;
  biometricSessionVerified?: boolean;
}

export interface ServerProfile {
  id: string;
  userId: string;
  fullName: string;
  firstName: string;
  bio: string | null;
  city: string;
  hobbies: string[];
  goal: string;
  avatarUrl?: string | null;
  verificationStatus: string;
  verifiedBadge50plus: boolean;
}

export interface UpsertProfilePayload {
  fullName: string;
  bio?: string | null;
  city: string;
  hobbies: string[];
  goal: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly fieldErrors?: Record<string, string>;

  constructor(
    message: string,
    status: number,
    code?: string,
    fieldErrors?: Record<string, string>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

interface ProblemDetailPayload {
  detail?: string;
  title?: string;
  code?: string;
  errors?: Record<string, string>;
}

const AUTH_SESSION_STORAGE_KEY = 'beyondtime_auth_session_v1';

const NON_REFRESHABLE_401_CODES = new Set([
  'INVALID_PASSWORD_FOR_DELETION',
  'INVALID_CURRENT_PASSWORD',
]);

export type SessionRefreshedCallback = (session: AuthSession) => void;
export type ComplianceRequiredCallback = (code: string, message?: string) => void;

export const MANDATORY_COMPLIANCE_403_CODES = new Set([
  'AGE_REQUIREMENT_NOT_MET',
  'PROFILE_INCOMPLETE',
  'HOBBIES_REQUIREMENT_NOT_MET',
  'BIOMETRIC_ENROLLMENT_REQUIRED',
  'BIOMETRIC_SESSION_VERIFICATION_REQUIRED',
]);

let globalSessionRefreshedListener: SessionRefreshedCallback | null = null;
let globalComplianceRequiredListener: ComplianceRequiredCallback | null = null;
let inFlightRefreshPromise: Promise<AuthSession | null> | null = null;

export function setOnSessionRefreshed(listener: SessionRefreshedCallback | null): void {
  globalSessionRefreshedListener = listener;
}

export function setOnComplianceRequired(listener: ComplianceRequiredCallback | null): void {
  globalComplianceRequiredListener = listener;
}

export function notifyComplianceRequired(code?: string, message?: string): boolean {
  if (!code || !MANDATORY_COMPLIANCE_403_CODES.has(code)) {
    return false;
  }
  try {
    globalComplianceRequiredListener?.(code, message);
  } catch {
    // Listener externo não deve mascarar o ApiError original
  }
  return true;
}

export async function saveStoredAuthSession(session: AuthSession): Promise<void> {
  try {
    const serialized = JSON.stringify(session);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(AUTH_SESSION_STORAGE_KEY, serialized);
      }
      return;
    }
    await SecureStore.setItemAsync(AUTH_SESSION_STORAGE_KEY, serialized);
  } catch {
    // Fallback seguro: falha no armazenamento seguro não deve derrubar o app
  }
}

export async function loadStoredAuthSession(): Promise<AuthSession | null> {
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        raw = window.sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY);
      }
    } else {
      raw = await SecureStore.getItemAsync(AUTH_SESSION_STORAGE_KEY);
    }

    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (
      !parsed ||
      typeof parsed.accessToken !== 'string' ||
      !parsed.accessToken.trim() ||
      typeof parsed.refreshToken !== 'string' ||
      !parsed.refreshToken.trim() ||
      typeof parsed.userId !== 'string' ||
      !parsed.userId.trim() ||
      typeof parsed.email !== 'string'
    ) {
      return null;
    }

    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
      tokenType: typeof parsed.tokenType === 'string' ? parsed.tokenType : 'Bearer',
      expiresInSeconds:
        typeof parsed.expiresInSeconds === 'number' ? parsed.expiresInSeconds : 900,
      userId: parsed.userId,
      email: parsed.email,
      role: typeof parsed.role === 'string' ? parsed.role : 'USER',
      authProvider: parsed.authProvider,
      hasPassword: typeof parsed.hasPassword === 'boolean' ? parsed.hasPassword : undefined,
      biometricSessionVerified:
        typeof parsed.biometricSessionVerified === 'boolean'
          ? parsed.biometricSessionVerified
          : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * RF-11: Marca a sessão autenticada atual como validada biometricamente e persiste no SecureStore.
 */
export async function markSessionBiometricVerified(session: AuthSession): Promise<AuthSession> {
  const updated: AuthSession = {
    ...session,
    biometricSessionVerified: true,
  };
  await saveStoredAuthSession(updated);
  return updated;
}

/**
 * RF-11: Portão Biométrico Obrigatório (fail-closed) — mesma regra do site (App.tsx).
 * - 1º acesso: exige cadastro biométrico (/register + prova de vida) para conceder o Selo 50+.
 * - Próximos logins: exige reconhecimento facial 1:1 (/verify + prova de vida) na sessão atual.
 */
export function needsMandatoryBiometricGate(
  session: AuthSession | null,
  profile: Pick<ServerProfile, 'verifiedBadge50plus'> | null
): boolean {
  if (!session || !profile) return false;
  return profile.verifiedBadge50plus !== true || session.biometricSessionVerified !== true;
}

export async function clearStoredAuthSession(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      }
      return;
    }
    await SecureStore.deleteItemAsync(AUTH_SESSION_STORAGE_KEY);
  } catch {
    // Ignora falha ao limpar armazenamento seguro
  }
}

async function parseError(response: Response): Promise<ApiError> {
  try {
    const data = (await response.json()) as ProblemDetailPayload;
    const firstFieldMsg = data.errors ? Object.values(data.errors)[0] : undefined;
    const message =
      firstFieldMsg ||
      data.detail ||
      data.title ||
      `Erro HTTP ${response.status} ao comunicar com o servidor.`;
    return new ApiError(message, response.status, data.code, data.errors);
  } catch {
    return new ApiError(
      `Não foi possível processar a resposta do servidor (HTTP ${response.status}).`,
      response.status
    );
  }
}

const DEFAULT_AUTH_REQUEST_TIMEOUT_MS = 15000;

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), DEFAULT_AUTH_REQUEST_TIMEOUT_MS)
    : null;

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      signal: options.signal ?? controller?.signal,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(
        'O servidor BeyondTime demorou para responder. Verifique sua conexão e tente novamente.',
        0,
        'NETWORK_TIMEOUT'
      );
    }
    throw new ApiError(
      'Não foi possível conectar ao servidor BeyondTime. Verifique sua conexão ou se o backend está ativo.',
      0,
      'NETWORK_ERROR'
    );
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export interface AuthMeComplianceResponse {
  userId: string;
  email: string;
  role: string;
  hasPassword: boolean;
  profileCompleted: boolean;
  hobbiesCount: number;
  hobbiesRequirementMet: boolean;
  biometricEnrolled: boolean;
  biometricSessionVerified: boolean;
  mandatoryComplianceMet: boolean;
  missingRequirements: string[];
}

export async function fetchAuthMe(
  session: AuthSession,
  onSessionRefreshed?: SessionRefreshedCallback
): Promise<AuthMeComplianceResponse> {
  return requestAuthedJson<AuthMeComplianceResponse>(
    session,
    '/api/v1/auth/me',
    { method: 'GET' },
    onSessionRefreshed
  );
}

export async function refreshSession(
  refreshToken: string,
  previousSession?: Partial<AuthSession>
): Promise<AuthSession> {
  const refreshed = await requestJson<AuthSession>('/api/v1/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: refreshToken.trim() }),
  });
  return {
    ...refreshed,
    authProvider: refreshed.authProvider ?? previousSession?.authProvider,
    hasPassword:
      typeof refreshed.hasPassword === 'boolean'
        ? refreshed.hasPassword
        : previousSession?.hasPassword,
    biometricSessionVerified:
      typeof refreshed.biometricSessionVerified === 'boolean'
        ? refreshed.biometricSessionVerified
        : previousSession?.biometricSessionVerified
          ? true
          : undefined,
  };
}

/**
 * Executa refresh de sessão com lock single-flight compartilhado entre todos os clientes REST
 * (authService, wave2ApiService e avatarService), evitando corrida de rotação de refresh token.
 */
export async function refreshSessionWithLock(
  session: AuthSession,
  onSessionRefreshed?: SessionRefreshedCallback
): Promise<AuthSession | null> {
  if (!session.refreshToken) return null;

  if (!inFlightRefreshPromise) {
    const previousSnapshot: Partial<AuthSession> = {
      authProvider: session.authProvider,
      hasPassword: session.hasPassword,
      biometricSessionVerified: session.biometricSessionVerified,
    };

    inFlightRefreshPromise = refreshSession(session.refreshToken, previousSnapshot)
      .then(async (refreshed) => {
        session.accessToken = refreshed.accessToken;
        session.refreshToken = refreshed.refreshToken;
        session.expiresInSeconds = refreshed.expiresInSeconds;
        session.tokenType = refreshed.tokenType || session.tokenType;
        if (refreshed.authProvider !== undefined) {
          session.authProvider = refreshed.authProvider;
        }
        if (typeof refreshed.hasPassword === 'boolean') {
          session.hasPassword = refreshed.hasPassword;
        }
        if (typeof refreshed.biometricSessionVerified === 'boolean') {
          session.biometricSessionVerified = refreshed.biometricSessionVerified;
        }

        const syncedSession: AuthSession = { ...session };
        await saveStoredAuthSession(syncedSession);
        try {
          onSessionRefreshed?.(syncedSession);
        } catch {
          // Callback externo não deve interromper o retry
        }
        try {
          globalSessionRefreshedListener?.(syncedSession);
        } catch {
          // Listener global não deve interromper o retry
        }
        return syncedSession;
      })
      .catch(() => null)
      .finally(() => {
        inFlightRefreshPromise = null;
      });
  }

  return inFlightRefreshPromise;
}

export async function requestAuthedJson<T>(
  session: AuthSession,
  path: string,
  options: RequestInit = {},
  onSessionRefreshed?: SessionRefreshedCallback
): Promise<T> {
  try {
    return await requestJson<T>(path, options, session.accessToken);
  } catch (err: unknown) {
    if (
      err instanceof ApiError &&
      err.status === 401 &&
      (!err.code || !NON_REFRESHABLE_401_CODES.has(err.code)) &&
      session.refreshToken
    ) {
      const refreshed = await refreshSessionWithLock(session, onSessionRefreshed);
      if (refreshed?.accessToken) {
        try {
          return await requestJson<T>(path, options, refreshed.accessToken);
        } catch (retryErr: unknown) {
          if (retryErr instanceof ApiError && retryErr.status === 403) {
            notifyComplianceRequired(retryErr.code, retryErr.message);
          }
          throw retryErr;
        }
      }
    }
    if (err instanceof ApiError && err.status === 403) {
      notifyComplianceRequired(err.code, err.message);
    }
    throw err;
  }
}

export function convertBrDateToIso(brDate: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(brDate.trim());
  if (!match) return brDate.trim();
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export async function loginWithEmail(
  email: string,
  password: string
): Promise<AuthSession> {
  const session = await requestJson<AuthSession>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: email.trim(),
      password,
    }),
  });
  return {
    ...session,
    authProvider: session.authProvider ?? 'email',
    hasPassword: typeof session.hasPassword === 'boolean' ? session.hasPassword : true,
  };
}

export async function registerAccount(
  payload: RegisterRequest
): Promise<AuthSession> {
  const session = await requestJson<AuthSession>('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      email: payload.email.trim(),
      phone: payload.phone?.trim() || null,
      password: payload.password,
      birthDate: payload.birthDate,
    }),
  });
  return {
    ...session,
    authProvider: session.authProvider ?? 'email',
    hasPassword: typeof session.hasPassword === 'boolean' ? session.hasPassword : true,
  };
}

export async function loginWithSocial(
  idToken: string,
  birthDate?: string,
  provider?: 'Google' | 'Facebook'
): Promise<AuthSession> {
  const session = await requestJson<AuthSession>('/api/v1/auth/social', {
    method: 'POST',
    body: JSON.stringify({
      idToken: idToken.trim(),
      birthDate: birthDate || null,
    }),
  });
  const normalizedProvider: AuthProviderType =
    provider === 'Google'
      ? 'google'
      : provider === 'Facebook'
        ? 'facebook'
        : session.authProvider ?? 'social';
  return {
    ...session,
    authProvider: normalizedProvider,
    hasPassword: typeof session.hasPassword === 'boolean' ? session.hasPassword : undefined,
  };
}

export async function requestPasswordReset(
  email: string
): Promise<{ message: string; expiresInSeconds: number; debugResetCode?: string }> {
  return requestJson('/api/v1/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim() }),
  });
}

export async function confirmPasswordReset(
  email: string,
  code: string,
  newPassword: string,
  confirmPassword: string
): Promise<void> {
  await requestJson<void>('/api/v1/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({
      email: email.trim(),
      code: code.trim(),
      newPassword,
      confirmPassword,
    }),
  });
}

export async function logoutAccount(
  session: AuthSession | null,
  onSessionRefreshed?: SessionRefreshedCallback
): Promise<void> {
  if (!session?.accessToken) return;
  try {
    await requestAuthedJson<void>(
      session,
      '/api/v1/auth/logout',
      {
        method: 'POST',
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      },
      onSessionRefreshed
    );
  } catch {
    // Mesmo em caso de falha de rede, o logout local limpa a sessão com segurança
  }
}

export async function deleteAccountDefinitively(
  session: AuthSession,
  password?: string,
  onSessionRefreshed?: SessionRefreshedCallback
): Promise<void> {
  await requestAuthedJson<void>(
    session,
    '/api/v1/auth/account',
    {
      method: 'DELETE',
      body: JSON.stringify({
        password: password ? password.slice(0, 72) : null,
        confirmedViaDefensiveModal: true,
      }),
    },
    onSessionRefreshed
  );
}

export async function fetchMyProfile(
  session: AuthSession,
  onSessionRefreshed?: SessionRefreshedCallback
): Promise<ServerProfile> {
  return requestAuthedJson<ServerProfile>(
    session,
    '/api/v1/profiles/me',
    {},
    onSessionRefreshed
  );
}

export interface VerifyBiometricsResponse {
  success: boolean;
  message: string;
  profileId: string;
  userId: string;
  verifiedBadge50plus: boolean;
  verificationStatus: string;
  verifiedAt?: string | null;
  similarityDistance?: number | null;
  livenessPassed: boolean;
}

export async function verifyMyBiometrics(
  session: AuthSession,
  biometricToken: string,
  onSessionRefreshed?: SessionRefreshedCallback
): Promise<VerifyBiometricsResponse> {
  return requestAuthedJson<VerifyBiometricsResponse>(
    session,
    '/api/v1/profiles/me/verify-biometrics',
    {
      method: 'POST',
      body: JSON.stringify({ biometricToken }),
    },
    onSessionRefreshed
  );
}

/**
 * SEC-CRIT-01 — Consulta via backend Java se o usuário autenticado já possui biometria cadastrada.
 */
export async function fetchMyBiometricEnrollmentStatus(
  session: AuthSession,
  onSessionRefreshed?: SessionRefreshedCallback
): Promise<boolean> {
  const data = await requestAuthedJson<{ enrolled?: boolean }>(
    session,
    '/api/v1/profiles/me/biometrics/enrollment-status',
    { method: 'GET' },
    onSessionRefreshed
  );
  return Boolean(data?.enrolled);
}

/**
 * SEC-CRIT-01 — Submete o vídeo de prova de vida ao backend Java autenticado via Bearer JWT.
 * O backend intermedia com o microsserviço Python usando X-Internal-Api-Key e já concede o Selo 50+.
 */
export async function submitMyBiometricVideo(
  session: AuthSession,
  payload: {
    videoUri: string;
    expectedColors: string;
    sessionToken: string;
  },
  onSessionRefreshed?: SessionRefreshedCallback
): Promise<VerifyBiometricsResponse> {
  const normalizedUri = payload.videoUri.startsWith('file://')
    ? payload.videoUri
    : `file://${payload.videoUri}`;

  const executeUpload = async (token: string): Promise<Response> => {
    const form = new FormData();
    form.append('expected_colors', payload.expectedColors);
    form.append('session_token', payload.sessionToken);
    form.append('video', {
      uri: normalizedUri,
      name: 'liveness.mp4',
      type: 'video/mp4',
    } as unknown as Blob);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);

    try {
      return await fetch(`${API_BASE_URL}/api/v1/profiles/me/biometrics/submit-video`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        body: form,
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiError(
          'O servidor demorou para responder na validação facial. Tente novamente.',
          0
        );
      }
      throw new ApiError(
        'Não foi possível conectar ao servidor do BeyondTime para validar sua biometria.',
        0
      );
    } finally {
      clearTimeout(timer);
    }
  };

  let response = await executeUpload(session.accessToken);
  if (response.status === 401 && session.refreshToken) {
    const refreshed = await refreshSessionWithLock(session, onSessionRefreshed);
    if (refreshed?.accessToken) {
      response = await executeUpload(refreshed.accessToken);
    }
  }

  if (response.status === 429) {
    throw new ApiError('Muitas tentativas seguidas. Aguarde 1 minuto e tente novamente.', 429);
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  return (await response.json()) as VerifyBiometricsResponse;
}

export async function upsertMyProfile(
  session: AuthSession,
  payload: UpsertProfilePayload,
  onSessionRefreshed?: SessionRefreshedCallback
): Promise<ServerProfile> {
  return requestAuthedJson<ServerProfile>(
    session,
    '/api/v1/profiles/me',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    onSessionRefreshed
  );
}

export type SusPlatformType = 'WEB' | 'MOBILE_ANDROID' | 'MOBILE_IOS' | 'MOBILE';
export type SusUsabilityGrade = 'EXCELENTE' | 'BOM' | 'REGULAR' | 'CRITICO';

export interface SubmitSusEvaluationPayload {
  platform?: SusPlatformType;
  focusGroupCohort?: string | null;
  q1: number;
  q2: number;
  q3: number;
  q4: number;
  q5: number;
  q6: number;
  q7: number;
  q8: number;
  q9: number;
  q10: number;
  comments?: string | null;
}

export interface SusEvaluationResponse {
  id: string;
  userId: string;
  platform: SusPlatformType;
  focusGroupCohort: string | null;
  q1: number;
  q2: number;
  q3: number;
  q4: number;
  q5: number;
  q6: number;
  q7: number;
  q8: number;
  q9: number;
  q10: number;
  susScore: number;
  usabilityGrade: SusUsabilityGrade;
  meetsTargetAbove85: boolean;
  comments: string | null;
  createdAt: string;
}

export async function submitSusEvaluation(
  session: AuthSession,
  payload: SubmitSusEvaluationPayload
): Promise<SusEvaluationResponse> {
  return requestJson<SusEvaluationResponse>(
    '/api/v1/telemetry/sus',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    session.accessToken
  );
}

export async function fetchMySusEvaluations(
  session: AuthSession
): Promise<SusEvaluationResponse[]> {
  return requestJson<SusEvaluationResponse[]>('/api/v1/telemetry/sus/me', {}, session.accessToken);
}
