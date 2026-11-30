import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import type * as WebBrowserType from 'expo-web-browser';
import { AppState, Linking, Platform } from 'react-native';
import { WEB_AUTH_BRIDGE_URL } from '../config/env';

export type SocialAuthProvider = 'Google' | 'Facebook';
export type SocialAuthSourceRoute = 'login' | 'onboarding';

export interface MobileSocialAuthResult {
  idToken: string;
  email: string;
  fullName: string;
  photoUrl: string | null;
  provider: SocialAuthProvider;
}

export interface PendingSocialAuthContext {
  expectedState: string;
  provider: SocialAuthProvider;
  sourceRoute: SocialAuthSourceRoute;
  startedAt: number;
}

export interface RecoveredSocialAuthResult {
  result: MobileSocialAuthResult;
  sourceRoute: SocialAuthSourceRoute;
}

export const MOBILE_CALLBACK_URI = 'beyondtime://auth-callback';
const PENDING_SOCIAL_AUTH_STORAGE_KEY = 'beyondtime_pending_social_auth_v1';
const PENDING_SOCIAL_AUTH_TTL_MS = 10 * 60 * 1000;
export const ANDROID_CANCEL_GRACE_MS = 4500;

// Somente na web maybeCompleteAuthSession deve rodar no top-level (MOB-01)
if (Platform.OS === 'web') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const webBrowser = require('expo-web-browser') as typeof WebBrowserType;
    webBrowser.maybeCompleteAuthSession();
  } catch {
    // Ignora se indisponível no ambiente web
  }
}

function loadWebBrowserModule(): typeof WebBrowserType {
  try {
    // Carregamento sob demanda evita crash na inicialização caso um APK antigo receba bundle OTA
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-web-browser') as typeof WebBrowserType;
  } catch {
    throw new Error(
      'Esta versão instalada do aplicativo BeyondTime precisa ser atualizada para o novo APK para usar login com Google ou Facebook.'
    );
  }
}

async function generateCsrfState(): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(16);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function parseKeyValueString(raw: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  if (!raw || !raw.includes('=')) return parsed;

  for (const part of raw.split('&')) {
    if (!part) continue;
    const eqIndex = part.indexOf('=');
    if (eqIndex < 0) continue;
    const key = part.slice(0, eqIndex);
    const val = part.slice(eqIndex + 1);
    if (!key) continue;
    try {
      parsed[decodeURIComponent(key)] = decodeURIComponent(val.replace(/\+/g, ' '));
    } catch {
      parsed[key] = val;
    }
  }
  return parsed;
}

/**
 * Extrai parâmetros do callback `beyondtime://auth-callback` com resiliência (MOB-11):
 * - Lê a query string `?` primeiro e sobrescreve com o fragmento `#`.
 * - Se o fragmento `#` estiver vazio, for `#_=_` (artefato comum do Facebook OAuth)
 *   ou não contiver `=`, faz fallback transparente para os parâmetros da query string.
 */
export function parseCallbackFragment(url: string): Record<string, string> {
  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');

  const queryRaw =
    queryIndex >= 0
      ? hashIndex >= 0 && hashIndex > queryIndex
        ? url.slice(queryIndex + 1, hashIndex)
        : hashIndex < 0
          ? url.slice(queryIndex + 1)
          : ''
      : '';

  const hashRaw = hashIndex >= 0 ? url.slice(hashIndex + 1) : '';
  const hasUsableHash =
    hashRaw.length > 0 && hashRaw !== '_=_' && hashRaw.includes('=');

  const queryParams = parseKeyValueString(queryRaw);
  const hashParams = hasUsableHash ? parseKeyValueString(hashRaw) : {};

  return {
    ...queryParams,
    ...hashParams,
  };
}

function isCallbackUrl(url: string): boolean {
  return typeof url === 'string' && url.trim().toLowerCase().startsWith(MOBILE_CALLBACK_URI);
}

function parseAndValidateCallbackUrl(
  callbackUrl: string,
  expectedState: string,
  provider: SocialAuthProvider
): MobileSocialAuthResult {
  const params = parseCallbackFragment(callbackUrl);

  if (params.state !== expectedState) {
    throw new Error('Falha de validação de segurança no retorno do login social. Tente novamente.');
  }

  if (params.status !== 'success' || !params.idToken) {
    throw new Error(
      params.message ||
        `Não foi possível entrar com ${provider} agora. Tente novamente ou use seu e-mail e senha.`
    );
  }

  const resolvedProvider: SocialAuthProvider =
    params.provider === 'Facebook' || params.provider === 'facebook'
      ? 'Facebook'
      : params.provider === 'Google' || params.provider === 'google'
        ? 'Google'
        : provider;

  return {
    idToken: params.idToken,
    email: params.email || '',
    fullName: params.fullName || '',
    photoUrl: params.photoUrl ? params.photoUrl : null,
    provider: resolvedProvider,
  };
}

async function savePendingSocialAuth(ctx: PendingSocialAuthContext): Promise<void> {
  try {
    await AsyncStorage.setItem(PENDING_SOCIAL_AUTH_STORAGE_KEY, JSON.stringify(ctx));
  } catch {
    // Falha de storage não impede o login em memória
  }
}

async function loadPendingSocialAuth(): Promise<PendingSocialAuthContext | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_SOCIAL_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSocialAuthContext>;
    if (
      !parsed ||
      typeof parsed.expectedState !== 'string' ||
      (parsed.provider !== 'Google' && parsed.provider !== 'Facebook') ||
      (parsed.sourceRoute !== 'login' && parsed.sourceRoute !== 'onboarding') ||
      typeof parsed.startedAt !== 'number'
    ) {
      await clearPendingSocialAuth();
      return null;
    }

    if (Date.now() - parsed.startedAt > PENDING_SOCIAL_AUTH_TTL_MS) {
      await clearPendingSocialAuth();
      return null;
    }

    return {
      expectedState: parsed.expectedState,
      provider: parsed.provider,
      sourceRoute: parsed.sourceRoute,
      startedAt: parsed.startedAt,
    };
  } catch {
    return null;
  }
}

export async function clearPendingSocialAuth(): Promise<void> {
  try {
    await AsyncStorage.removeItem(PENDING_SOCIAL_AUTH_STORAGE_KEY);
  } catch {
    // Ignora falha ao limpar contexto pendente
  }
}

/**
 * Recupera um retorno `beyondtime://auth-callback` em cold-start (quando o Android encerrou
 * a Activity do app durante o fluxo Google/Facebook/2FA e reabriu via deep link).
 */
export async function consumePendingSocialAuthUrl(
  url: string
): Promise<RecoveredSocialAuthResult | null> {
  if (!isCallbackUrl(url)) return null;

  const pending = await loadPendingSocialAuth();
  if (!pending) return null;

  await clearPendingSocialAuth();
  const result = parseAndValidateCallbackUrl(url, pending.expectedState, pending.provider);
  return {
    result,
    sourceRoute: pending.sourceRoute,
  };
}

async function openSocialAuthOnAndroid(
  WebBrowser: typeof WebBrowserType,
  authUrl: string,
  provider: SocialAuthProvider
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let hasLeftForeground = false;
    let cancelGraceTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (cancelGraceTimer !== null) {
        clearTimeout(cancelGraceTimer);
        cancelGraceTimer = null;
      }
      urlSub.remove();
      appStateSub.remove();
    };

    const settleResolve = (callbackUrl: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        WebBrowser.dismissBrowser();
      } catch {
        // Ignora caso o navegador já tenha sido fechado pelo SO
      }
      resolve(callbackUrl);
    };

    const settleReject = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const scheduleCancelAfterGrace = () => {
      if (settled || cancelGraceTimer !== null) return;
      cancelGraceTimer = setTimeout(() => {
        settleReject(new Error(`O login com ${provider} foi cancelado antes de concluir.`));
      }, ANDROID_CANCEL_GRACE_MS);
    };

    // 1. Registrar listener Linking ANTES de abrir a Custom Tab (MOB-01)
    const urlSub = Linking.addEventListener('url', (event) => {
      if (event?.url && isCallbackUrl(event.url)) {
        settleResolve(event.url);
      }
    });

    // 2. Aguardar janela de graça de 4500ms ao voltar para 'active' para permitir entrega do Linking 'url' em Android de entrada
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (settled) return;
      if (nextState !== 'active') {
        hasLeftForeground = true;
        if (cancelGraceTimer !== null) {
          clearTimeout(cancelGraceTimer);
          cancelGraceTimer = null;
        }
        return;
      }
      if (hasLeftForeground) {
        scheduleCancelAfterGrace();
      }
    });

    // 3. Usar openBrowserAsync({ showInRecents: true }) removendo FLAG_ACTIVITY_NO_HISTORY (preserva 2FA/app Facebook)
    void WebBrowser.openBrowserAsync(authUrl, { showInRecents: true })
      .then((browserResult) => {
        if (settled) return;
        if (browserResult.type === 'locked') {
          settleReject(
            new Error(
              `Já existe uma janela de autenticação aberta. Feche a aba anterior e tente entrar com ${provider} novamente.`
            )
          );
          return;
        }
        if (browserResult.type === 'cancel' || browserResult.type === 'dismiss') {
          scheduleCancelAfterGrace();
        }
      })
      .catch(() => {
        settleReject(
          new Error(`Não foi possível abrir o navegador para entrar com ${provider}. Tente novamente.`)
        );
      });
  });
}

/**
 * Executa o login social seguro (Google ou Facebook) no app mobile via Chrome Custom Tabs / ASWebAuthenticationSession
 * passando pela ponte oficial /mobile-auth do BeyondTime (bytime.me).
 * - Zero segredos ou chaves Firebase/Meta no APK (Protocolo de Vazamento Zero).
 * - Valida CSRF `state` e recebe o Firebase ID Token apenas no fragmento `#` da URL customizada `beyondtime://`.
 * - No Android (MOB-01): usa `openBrowserAsync({ showInRecents: true })` + listener `Linking` pré-registrado
 *   + janela de graça de 4500ms + persistência de contexto em AsyncStorage para cold-start.
 */
export async function authenticateSocialViaBrowser(
  provider: SocialAuthProvider,
  sourceRoute: SocialAuthSourceRoute = 'login'
): Promise<MobileSocialAuthResult> {
  const expectedState = await generateCsrfState();
  const providerSlug = provider.toLowerCase();

  const authUrl =
    `${WEB_AUTH_BRIDGE_URL}/mobile-auth` +
    `?provider=${encodeURIComponent(providerSlug)}` +
    `&state=${encodeURIComponent(expectedState)}` +
    `&redirect_uri=${encodeURIComponent(MOBILE_CALLBACK_URI)}`;

  await savePendingSocialAuth({
    expectedState,
    provider,
    sourceRoute,
    startedAt: Date.now(),
  });

  const WebBrowser = loadWebBrowserModule();

  if (Platform.OS === 'android') {
    try {
      const callbackUrl = await openSocialAuthOnAndroid(WebBrowser, authUrl, provider);
      await clearPendingSocialAuth();
      return parseAndValidateCallbackUrl(callbackUrl, expectedState, provider);
    } catch (err) {
      await clearPendingSocialAuth();
      throw err;
    }
  }

  try {
    const browserResult = await WebBrowser.openAuthSessionAsync(authUrl, MOBILE_CALLBACK_URI, {
      preferEphemeralSession: false,
    });

    if (browserResult.type === 'locked') {
      throw new Error(
        `Já existe uma janela de autenticação aberta. Feche a aba anterior e tente entrar com ${provider} novamente.`
      );
    }

    if (browserResult.type === 'cancel' || browserResult.type === 'dismiss') {
      throw new Error(`O login com ${provider} foi cancelado antes de concluir.`);
    }

    if (browserResult.type !== 'success' || !browserResult.url) {
      throw new Error(`Não foi possível concluir o acesso com ${provider}. Tente novamente.`);
    }

    return parseAndValidateCallbackUrl(browserResult.url, expectedState, provider);
  } finally {
    await clearPendingSocialAuth();
  }
}
