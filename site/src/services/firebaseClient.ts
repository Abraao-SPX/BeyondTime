import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  FacebookAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type UserCredential,
} from 'firebase/auth';

export type SocialAuthView = 'login' | 'register';

export interface FirebaseSocialAuthResult {
  idToken: string;
  email: string;
  fullName: string;
  photoUrl: string | null;
  provider: 'Google' | 'Facebook';
}

export interface PendingSocialRedirectContext {
  provider: 'Google' | 'Facebook';
  sourceView: SocialAuthView;
  startedAt: number;
}

export type FirebaseRedirectOutcome =
  | {
      status: 'success';
      result: FirebaseSocialAuthResult;
      sourceView: SocialAuthView;
    }
  | {
      status: 'error';
      message: string;
      provider: 'Google' | 'Facebook';
      sourceView: SocialAuthView;
    };

const REDIRECT_CONTEXT_STORAGE_KEY = 'beyondtime.firebase.socialRedirectContext';
const REDIRECT_CONTEXT_MAX_AGE_MS = 10 * 60 * 1000;

let inFlightRedirectOutcome: Promise<FirebaseRedirectOutcome | null> | null = null;

export function isMobileBrowser(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return true;
  }
  const hasCoarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return hasCoarsePointer && window.innerWidth <= 900;
}

function savePendingRedirectContext(context: PendingSocialRedirectContext): void {
  inFlightRedirectOutcome = null;
  try {
    window.sessionStorage.setItem(REDIRECT_CONTEXT_STORAGE_KEY, JSON.stringify(context));
  } catch {
    // Ignora caso o navegador bloqueie sessionStorage
  }
}

export function peekPendingSocialRedirectContext(): PendingSocialRedirectContext | null {
  try {
    const raw = window.sessionStorage.getItem(REDIRECT_CONTEXT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSocialRedirectContext>;
    if (
      (parsed.provider !== 'Google' && parsed.provider !== 'Facebook') ||
      (parsed.sourceView !== 'login' && parsed.sourceView !== 'register') ||
      typeof parsed.startedAt !== 'number'
    ) {
      window.sessionStorage.removeItem(REDIRECT_CONTEXT_STORAGE_KEY);
      return null;
    }
    if (Date.now() - parsed.startedAt > REDIRECT_CONTEXT_MAX_AGE_MS) {
      window.sessionStorage.removeItem(REDIRECT_CONTEXT_STORAGE_KEY);
      return null;
    }
    return {
      provider: parsed.provider,
      sourceView: parsed.sourceView,
      startedAt: parsed.startedAt,
    };
  } catch {
    return null;
  }
}

function clearPendingRedirectContext(): void {
  try {
    window.sessionStorage.removeItem(REDIRECT_CONTEXT_STORAGE_KEY);
  } catch {
    // Ignora
  }
}

function isFirebaseConfigured(): boolean {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  return Boolean(apiKey && projectId);
}

function getFirebaseAuth(): Auth {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();

  if (!apiKey || !projectId) {
    throw new Error(
      'O acesso com conta social não está disponível no momento. Você pode entrar usando seu e-mail e senha.'
    );
  }

  const firebaseConfig = {
    apiKey,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || `${projectId}.firebasestorage.app`,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim(),
    appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim(),
  };

  const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
  return getAuth(app);
}

function createSocialProvider(
  providerName: 'Google' | 'Facebook',
  mode: 'popup' | 'redirect'
): GoogleAuthProvider | FacebookAuthProvider {
  if (providerName === 'Google') {
    const provider = new GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');
    provider.setCustomParameters({
      prompt: 'select_account',
    });
    return provider;
  }

  const provider = new FacebookAuthProvider();
  provider.addScope('email');
  provider.addScope('public_profile');
  provider.setCustomParameters({
    display: mode === 'redirect' ? 'page' : 'popup',
    auth_type: 'rerequest',
  });
  return provider;
}

function mapFirebaseAuthError(error: unknown, providerName: 'Google' | 'Facebook'): string {
  const err = error as { code?: string; message?: string } | undefined;
  switch (err?.code) {
    case 'auth/popup-closed-by-user':
      return 'A janela de login social foi fechada antes de concluir a autenticação. Tente novamente.';
    case 'auth/cancelled-popup-request':
      return 'Uma janela de login já estava aberta. Aguarde um instante e tente novamente.';
    case 'auth/popup-blocked':
      return 'A janela pop-up foi bloqueada pelo navegador. Permita pop-ups para entrar ou tente novamente.';
    case 'auth/user-cancelled':
      return `Você cancelou o acesso com ${providerName} antes de finalizar.`;
    case 'auth/redirect-cancelled-by-user':
      return `O login com ${providerName} foi cancelado antes de ser concluído.`;
    case 'auth/redirect-operation-pending':
      return 'Já existe uma tentativa de login em andamento. Aguarde alguns segundos e tente novamente.';
    case 'auth/web-storage-unsupported':
      return 'Seu navegador bloqueou o armazenamento temporário necessário para o login social. Ative os cookies ou entre usando seu e-mail e senha.';
    case 'auth/operation-not-allowed':
      return providerName === 'Facebook'
        ? 'O login com Facebook não está habilitado no momento. Você pode entrar com Google ou usar seu e-mail e senha.'
        : `O login com ${providerName} não está habilitado no momento. Você pode entrar usando seu e-mail e senha.`;
    case 'auth/internal-error':
      return `Ocorreu uma instabilidade temporária ao conectar com ${providerName}. Aguarde alguns instantes e tente novamente.`;
    case 'auth/account-exists-with-different-credential':
      return 'Já existe uma conta cadastrada com este e-mail usando outro método de acesso (como Google, Facebook ou e-mail e senha). Entre usando o mesmo método que você cadastrou originalmente.';
    case 'auth/unauthorized-domain':
      return `O domínio atual não está autorizado para login com ${providerName}. Entre com e-mail e senha ou tente em bytime.me.`;
    case 'auth/network-request-failed':
      return 'Sem conexão estável para falar com o provedor de login. Verifique sua internet e tente novamente.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.';
    case 'auth/user-disabled':
      return 'Esta conta foi desativada. Entre em contato com o suporte do BeyondTime.';
    default: {
      const message = error instanceof Error ? error.message : err?.message;
      if (message && !/Firebase:|auth\//i.test(message)) {
        return message;
      }
      return `Não foi possível entrar com ${providerName} agora. Tente novamente ou use seu e-mail e senha.`;
    }
  }
}

async function buildResultFromCredential(
  userCredential: UserCredential,
  providerName: 'Google' | 'Facebook'
): Promise<FirebaseSocialAuthResult> {
  const idToken = await userCredential.user.getIdToken();
  return {
    idToken,
    email: userCredential.user.email || '',
    fullName: userCredential.user.displayName || '',
    photoUrl: userCredential.user.photoURL || null,
    provider: providerName,
  };
}

/**
 * Autentica via Firebase Auth adaptando automaticamente o fluxo:
 * - Navegadores mobile: usa signInWithRedirect (evita bloqueio de popup e perda de contexto quando o app do Facebook abre).
 * - Desktop: usa signInWithPopup, com fallback automático para signInWithRedirect se o popup for bloqueado.
 * Retorna `null` quando iniciou um redirecionamento de página inteira.
 */
export async function authenticateWithFirebaseSocial(
  providerName: 'Google' | 'Facebook',
  sourceView: SocialAuthView
): Promise<FirebaseSocialAuthResult | null> {
  const auth = getFirebaseAuth();

  if (isMobileBrowser()) {
    savePendingRedirectContext({
      provider: providerName,
      sourceView,
      startedAt: Date.now(),
    });
    const redirectProvider = createSocialProvider(providerName, 'redirect');
    try {
      await signInWithRedirect(auth, redirectProvider);
      return null;
    } catch (error: unknown) {
      clearPendingRedirectContext();
      throw new Error(mapFirebaseAuthError(error, providerName));
    }
  }

  const popupProvider = createSocialProvider(providerName, 'popup');
  try {
    const userCredential = await signInWithPopup(auth, popupProvider);
    return await buildResultFromCredential(userCredential, providerName);
  } catch (error: unknown) {
    const err = error as { code?: string } | undefined;
    if (
      err?.code === 'auth/popup-blocked' ||
      err?.code === 'auth/operation-not-supported-in-this-environment'
    ) {
      savePendingRedirectContext({
        provider: providerName,
        sourceView,
        startedAt: Date.now(),
      });
      const redirectProvider = createSocialProvider(providerName, 'redirect');
      try {
        await signInWithRedirect(auth, redirectProvider);
        return null;
      } catch (redirectError: unknown) {
        clearPendingRedirectContext();
        throw new Error(mapFirebaseAuthError(redirectError, providerName));
      }
    }
    throw new Error(mapFirebaseAuthError(error, providerName));
  }
}

export async function authenticateWithFirebasePopup(
  providerName: 'Google' | 'Facebook'
): Promise<FirebaseSocialAuthResult> {
  const result = await authenticateWithFirebaseSocial(providerName, 'login');
  if (!result) {
    throw new Error('Redirecionando para concluir a autenticação...');
  }
  return result;
}

async function executeConsumeFirebaseRedirectResult(): Promise<FirebaseRedirectOutcome | null> {
  const pendingContext = peekPendingSocialRedirectContext();
  if (!isFirebaseConfigured()) {
    clearPendingRedirectContext();
    return null;
  }

  // Só consulta getRedirectResult se houver contexto pendente
  if (!pendingContext) {
    return null;
  }

  try {
    const auth = getFirebaseAuth();
    const userCredential = await getRedirectResult(auth);
    clearPendingRedirectContext();

    if (!userCredential) {
      return {
        status: 'error',
        provider: pendingContext.provider,
        sourceView: pendingContext.sourceView,
        message:
          pendingContext.provider === 'Facebook'
            ? 'O login com Facebook não foi concluído no navegador do celular. Se o aplicativo do Facebook abriu sozinho ou o navegador bloqueou cookies de terceiros, tente novamente ou entre com Google / e-mail e senha.'
            : `O login com ${pendingContext.provider} foi cancelado ou não pôde ser concluído neste navegador. Tente novamente ou use e-mail e senha.`,
      };
    }

    const inferredProvider: 'Google' | 'Facebook' =
      userCredential.providerId === 'facebook.com'
        ? 'Facebook'
        : userCredential.providerId === 'google.com'
          ? 'Google'
          : pendingContext.provider;

    const result = await buildResultFromCredential(userCredential, inferredProvider);
    return {
      status: 'success',
      result,
      sourceView: pendingContext.sourceView,
    };
  } catch (error: unknown) {
    clearPendingRedirectContext();
    return {
      status: 'error',
      provider: pendingContext.provider,
      sourceView: pendingContext.sourceView,
      message: mapFirebaseAuthError(error, pendingContext.provider),
    };
  }
}

/**
 * Verifica ao carregar a página se o usuário retornou de um `signInWithRedirect` (mobile/fallback).
 * Memoiza a promise em execução para idempotência sob React 18 <StrictMode> (WEB-13).
 */
export function consumeFirebaseRedirectResult(): Promise<FirebaseRedirectOutcome | null> {
  if (!inFlightRedirectOutcome) {
    inFlightRedirectOutcome = executeConsumeFirebaseRedirectResult();
  }
  return inFlightRedirectOutcome;
}

export async function getFreshFirebaseIdToken(fallbackToken: string): Promise<string> {
  try {
    if (!isFirebaseConfigured()) {
      return fallbackToken;
    }
    const auth = getFirebaseAuth();
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    const currentUser = auth.currentUser;
    if (!currentUser) {
      return fallbackToken;
    }
    return await currentUser.getIdToken(true);
  } catch {
    return fallbackToken;
  }
}

export async function signOutFirebaseSilently(): Promise<void> {
  try {
    if (getApps().length > 0) {
      await signOut(getAuth(getApp()));
    }
  } catch {
    // Ignora falhas ao limpar sessão auxiliar do Firebase
  }
}

export async function startMobileBridgeRedirect(
  providerName: 'Google' | 'Facebook'
): Promise<void> {
  const auth = getFirebaseAuth();
  const redirectProvider = createSocialProvider(providerName, 'redirect');
  try {
    await signInWithRedirect(auth, redirectProvider);
  } catch (error: unknown) {
    throw new Error(mapFirebaseAuthError(error, providerName));
  }
}

export async function authenticateMobileBridgeWithPopup(
  providerName: 'Google' | 'Facebook'
): Promise<FirebaseSocialAuthResult> {
  const auth = getFirebaseAuth();
  const popupProvider = createSocialProvider(providerName, 'popup');
  try {
    const userCredential = await signInWithPopup(auth, popupProvider);
    const inferredProvider: 'Google' | 'Facebook' =
      userCredential.providerId === 'facebook.com'
        ? 'Facebook'
        : userCredential.providerId === 'google.com'
          ? 'Google'
          : providerName;
    return await buildResultFromCredential(userCredential, inferredProvider);
  } catch (error: unknown) {
    throw new Error(mapFirebaseAuthError(error, providerName));
  }
}

export async function consumeMobileBridgeRedirectResult(
  expectedProvider: 'Google' | 'Facebook'
): Promise<FirebaseSocialAuthResult | null> {
  const auth = getFirebaseAuth();
  try {
    const userCredential = await getRedirectResult(auth);
    if (!userCredential) {
      return null;
    }
    const inferredProvider: 'Google' | 'Facebook' =
      userCredential.providerId === 'facebook.com'
        ? 'Facebook'
        : userCredential.providerId === 'google.com'
          ? 'Google'
          : expectedProvider;
    return await buildResultFromCredential(userCredential, inferredProvider);
  } catch (error: unknown) {
    throw new Error(mapFirebaseAuthError(error, expectedProvider));
  }
}
