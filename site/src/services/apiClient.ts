import type { AuthSession, CityOption, SocialProvider } from '../types/auth';
import { clearUserProfile } from './profileStorage';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const AUTH_SESSION_KEY = 'beyondtime_auth_session_v1';
const REMEMBER_ME_FLAG_KEY = 'beyondtime_remember_me_active';

let authSessionGeneration = 0;
let inFlightRefreshPromise: Promise<RefreshOutcome> | null = null;
let onSessionUpdatedCb: ((session: AuthSession) => void) | null = null;
let onSessionExpiredCb: (() => void) | null = null;
let onComplianceRequiredCb: ((code: string, message?: string) => void) | null = null;

export const MANDATORY_COMPLIANCE_403_CODES = new Set([
  'AGE_REQUIREMENT_NOT_MET',
  'PROFILE_INCOMPLETE',
  'HOBBIES_REQUIREMENT_NOT_MET',
  'BIOMETRIC_ENROLLMENT_REQUIRED',
  'BIOMETRIC_SESSION_VERIFICATION_REQUIRED',
]);

export function registerSessionLifecycleCallbacks(callbacks: {
  onSessionUpdated?: (session: AuthSession) => void;
  onSessionExpired?: () => void;
  onComplianceRequired?: (code: string, message?: string) => void;
}): () => void {
  onSessionUpdatedCb = callbacks.onSessionUpdated ?? null;
  onSessionExpiredCb = callbacks.onSessionExpired ?? null;
  onComplianceRequiredCb = callbacks.onComplianceRequired ?? null;
  return () => {
    onSessionUpdatedCb = null;
    onSessionExpiredCb = null;
    onComplianceRequiredCb = null;
  };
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

async function parseError(response: Response): Promise<ApiError> {
  try {
    const data = (await response.json()) as ProblemDetailPayload;
    const firstFieldMsg = data.errors ? Object.values(data.errors)[0] : undefined;
    const message =
      firstFieldMsg ||
      data.detail ||
      data.title ||
      'Não foi possível concluir esta ação agora. Tente novamente em instantes.';
    return new ApiError(message, response.status, data.code, data.errors);
  } catch {
    return new ApiError(
      'Não foi possível processar a resposta do servidor agora. Tente novamente em instantes.',
      response.status
    );
  }
}

async function isNonExpired401Error(response: Response): Promise<boolean> {
  try {
    const data = (await response.clone().json()) as ProblemDetailPayload;
    return data?.code === 'INVALID_PASSWORD_FOR_DELETION';
  } catch {
    return false;
  }
}

function normalizeAuthProvider(
  raw?: string | null,
  fallback?: AuthSession['authProvider']
): AuthSession['authProvider'] | undefined {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'google') return 'google';
  if (normalized === 'facebook') return 'facebook';
  if (normalized === 'email' || normalized === 'local') return 'email';
  if (normalized === 'social') return 'social';
  return fallback;
}

export async function fetchWithSessionRefresh(
  session: AuthSession,
  path: string,
  buildInit: (accessToken: string) => RequestInit
): Promise<Response> {
  const startGen = authSessionGeneration;
  const execute = async (token: string): Promise<Response> => {
    try {
      return await fetch(`${API_BASE_URL}${path}`, buildInit(token));
    } catch {
      throw new ApiError(
        'Não foi possível conectar ao BeyondTime agora. Verifique sua internet e tente novamente.',
        0,
        'NETWORK_ERROR'
      );
    }
  };

  let response = await execute(session.accessToken);
  if (response.status === 401 && session.refreshToken && startGen === authSessionGeneration) {
    if (await isNonExpired401Error(response)) {
      return response;
    }
    const refreshResult = await refreshSessionSingleFlight(session, startGen);
    if (refreshResult.status === 'refreshed' && startGen === authSessionGeneration) {
      response = await execute(refreshResult.session.accessToken);
    } else if (refreshResult.status === 'expired' && startGen === authSessionGeneration) {
      clearAuthSession();
      clearUserProfile();
      onSessionExpiredCb?.();
    } else if (refreshResult.status === 'transient') {
      throw new ApiError(
        'Não foi possível renovar sua sessão por uma instabilidade temporária de conexão. Tente novamente.',
        0,
        'NETWORK_ERROR'
      );
    }
  }
  if (response.status === 403 && startGen === authSessionGeneration && typeof response.clone === 'function') {
    try {
      const data = (await response.clone().json()) as ProblemDetailPayload;
      if (data?.code && MANDATORY_COMPLIANCE_403_CODES.has(data.code)) {
        onComplianceRequiredCb?.(data.code, data.detail || data.title);
      }
    } catch {
      // ignora payload 403 não-JSON
    }
  }
  return response;
}

type RefreshOutcome =
  | { status: 'refreshed'; session: AuthSession }
  | { status: 'expired' }
  | { status: 'transient' };

async function refreshSessionSingleFlight(
  session: AuthSession,
  expectedGen: number
): Promise<RefreshOutcome> {
  if (!session.refreshToken) return { status: 'expired' };
  if (!inFlightRefreshPromise) {
    inFlightRefreshPromise = refreshSession(session.refreshToken, expectedGen)
      .then((refreshed): RefreshOutcome => {
        if (expectedGen !== authSessionGeneration) {
          return { status: 'transient' };
        }
        session.accessToken = refreshed.accessToken;
        session.refreshToken = refreshed.refreshToken;
        session.expiresInSeconds = refreshed.expiresInSeconds;
        session.authProvider = refreshed.authProvider;
        session.hasPassword = refreshed.hasPassword;
        onSessionUpdatedCb?.({ ...session });
        return { status: 'refreshed', session: refreshed };
      })
      .catch((err): RefreshOutcome => {
        // Somente 401/403 indicam refresh token revogado/expirado; erros de rede (0) ou 5xx são transitórios
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          return { status: 'expired' };
        }
        return { status: 'transient' };
      })
      .finally(() => {
        inFlightRefreshPromise = null;
      });
  }
  return inFlightRefreshPromise;
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      'Não foi possível conectar ao BeyondTime agora. Verifique sua internet e tente novamente.',
      0,
      'NETWORK_ERROR'
    );
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

async function authedJson<T>(
  session: AuthSession,
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetchWithSessionRefresh(session, path, (token) => {
    const headers = new Headers(options.headers);
    if (!headers.has('Content-Type') && options.body !== undefined) {
      headers.set('Content-Type', 'application/json');
    }
    headers.set('Authorization', `Bearer ${token}`);
    return {
      ...options,
      headers,
    };
  });

  if (!response.ok) {
    throw await parseError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

// SEC-MED-02: Hardening de armazenamento de sessão
// Usa sessionStorage por padrão (tokens descartados ao fechar a aba/janela)
// e só persiste em localStorage se o usuário tiver explicitamente marcado "manter conectado".
export function saveAuthSession(session: AuthSession, rememberMe: boolean = false): void {
  const payload = JSON.stringify({ ...session, rememberMe });
  if (rememberMe) {
    window.localStorage.setItem(AUTH_SESSION_KEY, payload);
    window.localStorage.setItem(REMEMBER_ME_FLAG_KEY, 'true');
    window.sessionStorage.removeItem(AUTH_SESSION_KEY);
  } else {
    window.sessionStorage.setItem(AUTH_SESSION_KEY, payload);
    window.localStorage.removeItem(AUTH_SESSION_KEY);
    window.localStorage.removeItem(REMEMBER_ME_FLAG_KEY);
  }
}

export function loadAuthSession(): AuthSession | null {
  try {
    const raw =
      window.sessionStorage.getItem(AUTH_SESSION_KEY) ||
      window.localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed.accessToken || !parsed.userId || !parsed.email) return null;
    return parsed as AuthSession;
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  // Incrementa geração para impedir que um refresh em andamento ressuscite sessão após logout (AUD-020)
  authSessionGeneration += 1;
  // SEC-MED-02 + AUD-003: Limpeza rigorosa de tokens, chaves E2EE locais e estados de conversa no logout/401/exclusão
  window.localStorage.removeItem(AUTH_SESSION_KEY);
  window.localStorage.removeItem(REMEMBER_ME_FLAG_KEY);
  window.sessionStorage.removeItem(AUTH_SESSION_KEY);

  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (
          key &&
          (key.startsWith('beyondtime_chat_e2ee_keypair_v1:') ||
            key.startsWith('beyondtime_wave2_state_'))
        ) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => storage.removeItem(k));
    } catch {
      // ignora restrições de storage do navegador
    }
  }
}

export interface RegisterPayload {
  email: string;
  phone?: string;
  password: string;
  birthDate: string; // YYYY-MM-DD
}

export async function loginWithEmail(
  email: string,
  password: string,
  rememberMe: boolean = false
): Promise<AuthSession> {
  const session = await requestJson<AuthSession>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim(), password }),
  });
  session.authProvider = normalizeAuthProvider(session.authProvider, 'email');
  if (typeof session.hasPassword !== 'boolean') {
    session.hasPassword = true;
  }
  session.rememberMe = rememberMe;
  saveAuthSession(session, rememberMe);
  return session;
}

export async function loginWithSocial(
  idToken: string,
  birthDate?: string,
  provider?: SocialProvider,
  rememberMe: boolean = false
): Promise<AuthSession> {
  const session = await requestJson<AuthSession>('/api/v1/auth/social', {
    method: 'POST',
    body: JSON.stringify({
      idToken: idToken.trim(),
      birthDate: birthDate || null,
    }),
  });
  const fallbackProvider: AuthSession['authProvider'] = provider
    ? (provider.toLowerCase() as 'google' | 'facebook')
    : 'social';
  session.authProvider = normalizeAuthProvider(session.authProvider, fallbackProvider);
  session.rememberMe = rememberMe;
  saveAuthSession(session, rememberMe);
  return session;
}

export async function registerAccount(
  payload: RegisterPayload,
  rememberMe: boolean = false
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
  session.authProvider = normalizeAuthProvider(session.authProvider, 'email');
  if (typeof session.hasPassword !== 'boolean') {
    session.hasPassword = true;
  }
  session.rememberMe = rememberMe;
  saveAuthSession(session, rememberMe);
  return session;
}

export async function requestPasswordReset(
  email: string
): Promise<{ message: string; expiresInSeconds: number; debugResetCode?: string }> {
  return requestJson('/api/v1/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim() }),
  });
}

export async function verifyPasswordResetCode(
  email: string,
  code: string
): Promise<{ valid: boolean; message: string }> {
  return requestJson('/api/v1/auth/verify-reset-code', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim(), code: code.trim() }),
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

export async function fetchAuthMe(session: AuthSession): Promise<AuthMeComplianceResponse> {
  return authedJson<AuthMeComplianceResponse>(session, '/api/v1/auth/me', {
    method: 'GET',
  });
}

export function markSessionBiometricVerified(session: AuthSession): AuthSession {
  const updated: AuthSession = {
    ...session,
    biometricSessionVerified: true,
  };
  saveAuthSession(updated, Boolean(updated.rememberMe));
  return updated;
}

export async function refreshSession(
  refreshToken: string,
  expectedGen: number = authSessionGeneration
): Promise<AuthSession> {
  const previousSession = loadAuthSession();
  const session = await requestJson<AuthSession>('/api/v1/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: refreshToken.trim() }),
  });
  if (expectedGen !== authSessionGeneration) {
    throw new ApiError('Sessão encerrada durante a renovação.', 401, 'SESSION_LOGGED_OUT');
  }
  const normalizedFromServer = normalizeAuthProvider(session.authProvider);
  if (normalizedFromServer) {
    session.authProvider = normalizedFromServer;
  } else if (previousSession?.authProvider) {
    session.authProvider = previousSession.authProvider;
  }
  if (typeof session.hasPassword !== 'boolean' && typeof previousSession?.hasPassword === 'boolean') {
    session.hasPassword = previousSession.hasPassword;
  }
  if (typeof session.biometricSessionVerified !== 'boolean') {
    session.biometricSessionVerified = Boolean(previousSession?.biometricSessionVerified);
  }
  const rememberMe = Boolean(previousSession?.rememberMe);
  session.rememberMe = rememberMe;
  saveAuthSession(session, rememberMe);
  return session;
}

export async function logoutAccount(session: AuthSession | null): Promise<void> {
  try {
    if (session?.accessToken) {
      await requestJson<void>(
        '/api/v1/auth/logout',
        {
          method: 'POST',
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        },
        session.accessToken
      );
    }
  } finally {
    clearAuthSession();
    clearUserProfile();
  }
}

export async function deleteAccountDefinitively(
  session: AuthSession,
  password?: string
): Promise<void> {
  await authedJson<void>(session, '/api/v1/auth/account', {
    method: 'DELETE',
    body: JSON.stringify({
      password: password || null,
      confirmedViaDefensiveModal: true,
    }),
  });
  clearAuthSession();
  clearUserProfile();
}

export async function fetchSergipeCities(): Promise<CityOption[]> {
  return requestJson<CityOption[]>('/api/v1/locations/cities?uf=SE');
}

export interface HobbyCatalogItem {
  id: number;
  code: string;
  name: string;
  icon: string;
}

export interface ServerProfile {
  id: string;
  userId: string;
  fullName: string;
  firstName: string;
  bio: string | null;
  city: string;
  age?: number | null;
  birthDate?: string | null;
  hobbies: string[];
  goal: string;
  avatarUrl?: string | null;
  verificationStatus: string;
  verifiedBadge50plus: boolean;
}

export interface AvatarUploadResult {
  avatar: string;
  avatarUrl: string;
}

export function resolveApiAssetUrl(path?: string | null): string | null {
  if (!path) return null;
  if (/^(https?:|data:image\/)/i.test(path)) {
    return path;
  }
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export interface UpsertProfilePayload {
  fullName: string;
  bio?: string | null;
  city: string;
  hobbies: string[];
  goal: string;
}

export async function fetchHobbiesCatalog(): Promise<HobbyCatalogItem[]> {
  return requestJson<HobbyCatalogItem[]>('/api/v1/hobbies');
}

export async function fetchMyProfile(
  session: AuthSession
): Promise<ServerProfile> {
  return authedJson<ServerProfile>(session, '/api/v1/profiles/me', {});
}

export async function upsertMyProfile(
  session: AuthSession,
  payload: UpsertProfilePayload
): Promise<ServerProfile> {
  return authedJson<ServerProfile>(session, '/api/v1/profiles/me', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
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

export interface CreateBiometricHandoffResponse {
  handoffToken: string;
  expiresAt: string;
  ttlSeconds: number;
}

export interface BiometricHandoffStatusResponse {
  status: 'PENDING' | 'COMPLETED' | 'EXPIRED';
  verifiedBadge50plus: boolean;
  expiresAt: string;
  completedAt?: string | null;
}

export interface BiometricHandoffSessionInfoResponse {
  userId: string;
  firstName: string;
  status: 'PENDING' | 'COMPLETED' | 'EXPIRED';
  expiresAt: string;
}

export async function verifyMyBiometrics(
  session: AuthSession,
  biometricToken: string
): Promise<VerifyBiometricsResponse> {
  return requestJson<VerifyBiometricsResponse>(
    '/api/v1/profiles/me/verify-biometrics',
    {
      method: 'POST',
      body: JSON.stringify({ biometricToken }),
    },
    session.accessToken
  );
}

export async function createBiometricHandoff(
  session: AuthSession
): Promise<CreateBiometricHandoffResponse> {
  return requestJson<CreateBiometricHandoffResponse>(
    '/api/v1/profiles/me/biometrics/handoff',
    { method: 'POST' },
    session.accessToken
  );
}

export async function fetchBiometricHandoffStatus(
  session: AuthSession,
  handoffToken: string
): Promise<BiometricHandoffStatusResponse> {
  return requestJson<BiometricHandoffStatusResponse>(
    `/api/v1/profiles/me/biometrics/handoff/${encodeURIComponent(handoffToken)}/status`,
    {},
    session.accessToken
  );
}

export async function fetchPublicBiometricHandoff(
  handoffToken: string
): Promise<BiometricHandoffSessionInfoResponse> {
  return requestJson<BiometricHandoffSessionInfoResponse>(
    `/api/v1/biometrics/handoff/${encodeURIComponent(handoffToken)}`
  );
}

export async function completeBiometricHandoff(
  handoffToken: string,
  biometricToken: string
): Promise<VerifyBiometricsResponse> {
  return requestJson<VerifyBiometricsResponse>(
    `/api/v1/biometrics/handoff/${encodeURIComponent(handoffToken)}/complete`,
    {
      method: 'POST',
      body: JSON.stringify({ biometricToken }),
    }
  );
}

export async function uploadMyAvatar(
  session: AuthSession,
  file: File
): Promise<AvatarUploadResult> {
  const response = await fetchWithSessionRefresh(session, '/api/v1/profiles/me/avatar', (token) => {
    const formData = new FormData();
    formData.append('file', file, file.name || 'avatar.jpg');
    return {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    };
  });

  if (!response.ok) {
    throw await parseError(response);
  }

  return (await response.json()) as AvatarUploadResult;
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

export interface SusFocusGroupSummaryResponse {
  totalResponses: number;
  averageSusScore: number;
  minSusScore: number;
  maxSusScore: number;
  targetScore: number;
  meetsTargetAbove85: boolean;
  percentageAboveTarget: number;
  cohortFilter: string | null;
  gradeBreakdown: Record<string, number>;
  averageByQuestion: Record<string, number>;
}

export async function submitSusEvaluation(
  session: AuthSession,
  payload: SubmitSusEvaluationPayload
): Promise<SusEvaluationResponse> {
  return authedJson<SusEvaluationResponse>(session, '/api/v1/telemetry/sus', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchMySusEvaluations(
  session: AuthSession
): Promise<SusEvaluationResponse[]> {
  return authedJson<SusEvaluationResponse[]>(session, '/api/v1/telemetry/sus/me', {});
}

export async function fetchSusFocusGroupSummary(
  session: AuthSession,
  cohort?: string
): Promise<SusFocusGroupSummaryResponse> {
  const query = cohort && cohort.trim() ? `?cohort=${encodeURIComponent(cohort.trim())}` : '';
  return authedJson<SusFocusGroupSummaryResponse>(
    session,
    `/api/v1/telemetry/sus/summary${query}`,
    {}
  );
}
