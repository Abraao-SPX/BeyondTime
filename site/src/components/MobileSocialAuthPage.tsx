import { useEffect, useRef, useState } from 'react';
import {
  authenticateMobileBridgeWithPopup,
  consumeMobileBridgeRedirectResult,
  signOutFirebaseSilently,
  startMobileBridgeRedirect,
  type FirebaseSocialAuthResult,
} from '../services/firebaseClient';

interface MobileBridgeContext {
  provider: 'Google' | 'Facebook';
  state: string;
  redirectUri: string;
  startedAt: number;
}

const LEGACY_BRIDGE_STORAGE_KEY = 'beyondtime.firebase.mobileBridgeContext';
const MOBILE_BRIDGE_STORAGE_PREFIX = 'beyondtime.firebase.mobileBridgeContext:';
const MOBILE_BRIDGE_MAX_AGE_MS = 10 * 60 * 1000;
const APP_RETURN_FALLBACK_DELAY_MS = 1200;

function storageKeyForState(state: string): string {
  return `${MOBILE_BRIDGE_STORAGE_PREFIX}${state}`;
}

/**
 * WEB-06: Allowlist estrita de redirect_uri para evitar open redirect / vazamento de token.
 * Em produção aceita exclusivamente `beyondtime://auth-callback`.
 * Em DEV aceita também `exp://...` para Expo Go.
 */
function isAllowedMobileRedirectUri(uri: string): boolean {
  const trimmed = uri.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      return false;
    }
    if (
      parsed.protocol === 'beyondtime:' &&
      parsed.host === 'auth-callback' &&
      (parsed.pathname === '' || parsed.pathname === '/')
    ) {
      return true;
    }
    if (import.meta.env.DEV && parsed.protocol === 'exp:') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function parseProviderParam(raw: string | null): 'Google' | 'Facebook' | null {
  const normalized = (raw || '').trim().toLowerCase();
  if (normalized === 'google') return 'Google';
  if (normalized === 'facebook') return 'Facebook';
  return null;
}

function parseStoredContext(raw: string | null): MobileBridgeContext | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<MobileBridgeContext>;
    if (
      (parsed.provider !== 'Google' && parsed.provider !== 'Facebook') ||
      typeof parsed.state !== 'string' ||
      !parsed.state ||
      typeof parsed.redirectUri !== 'string' ||
      !isAllowedMobileRedirectUri(parsed.redirectUri) ||
      typeof parsed.startedAt !== 'number'
    ) {
      return null;
    }
    if (Date.now() - parsed.startedAt > MOBILE_BRIDGE_MAX_AGE_MS) {
      return null;
    }
    return {
      provider: parsed.provider,
      state: parsed.state,
      redirectUri: parsed.redirectUri,
      startedAt: parsed.startedAt,
    };
  } catch {
    return null;
  }
}

function getAvailableStorages(): Storage[] {
  const storages: Storage[] = [];
  try {
    if (window.sessionStorage) storages.push(window.sessionStorage);
  } catch {
    // Ignora caso sessionStorage esteja bloqueado
  }
  try {
    if (window.localStorage) storages.push(window.localStorage);
  } catch {
    // Ignora caso localStorage esteja bloqueado
  }
  return storages;
}

function pruneBridgeContexts(options?: { exceptState?: string; removeAll?: boolean }): void {
  const storages = getAvailableStorages();
  for (const storage of storages) {
    try {
      storage.removeItem(LEGACY_BRIDGE_STORAGE_KEY);
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (!key || !key.startsWith(MOBILE_BRIDGE_STORAGE_PREFIX)) continue;
        const keyState = key.slice(MOBILE_BRIDGE_STORAGE_PREFIX.length);
        if (options?.removeAll) {
          keysToRemove.push(key);
          continue;
        }
        if (options?.exceptState && keyState !== options.exceptState) {
          keysToRemove.push(key);
          continue;
        }
        const parsed = parseStoredContext(storage.getItem(key));
        if (!parsed) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => storage.removeItem(k));
    } catch {
      // Ignora restrições de storage
    }
  }
}

function saveBridgeContext(ctx: MobileBridgeContext): void {
  pruneBridgeContexts({ exceptState: ctx.state });
  const key = storageKeyForState(ctx.state);
  const serialized = JSON.stringify(ctx);
  for (const storage of getAvailableStorages()) {
    try {
      storage.setItem(key, serialized);
    } catch {
      // Ignora caso o storage esteja bloqueado/cheio
    }
  }
}

function loadBridgeContext(state: string): MobileBridgeContext | null {
  if (!state) return null;
  const key = storageKeyForState(state);
  for (const storage of getAvailableStorages()) {
    try {
      const raw = storage.getItem(key);
      if (!raw) continue;
      const parsed = parseStoredContext(raw);
      if (parsed && parsed.state === state) {
        return parsed;
      }
      storage.removeItem(key);
    } catch {
      // Ignora
    }
  }
  return null;
}

function clearBridgeContext(state?: string): void {
  if (!state) {
    pruneBridgeContexts({ removeAll: true });
    return;
  }
  const key = storageKeyForState(state);
  for (const storage of getAvailableStorages()) {
    try {
      storage.removeItem(key);
      storage.removeItem(LEGACY_BRIDGE_STORAGE_KEY);
    } catch {
      // Ignora
    }
  }
}

function markUrlAsBridgePending(ctx: MobileBridgeContext): void {
  try {
    const pendingUrl = new URL(window.location.href);
    pendingUrl.searchParams.set('provider', ctx.provider.toLowerCase());
    pendingUrl.searchParams.set('state', ctx.state);
    pendingUrl.searchParams.set('redirect_uri', ctx.redirectUri);
    pendingUrl.searchParams.set('bridge_pending', '1');
    window.history.replaceState(null, '', pendingUrl.toString());
  } catch {
    // Ignora caso history.replaceState não esteja disponível
  }
}

function buildCallbackUrl(redirectUri: string, params: Record<string, string>): string {
  const hash = new URLSearchParams(params).toString();
  const base = redirectUri.split('#')[0];
  return `${base}#${hash}`;
}

/**
 * Ponte segura de autenticação OAuth (Google e Facebook) para o aplicativo mobile BeyondTime.
 * - Usa Firebase Auth no domínio autorizado bytime.me (evita expor chaves/SHA-1/Key Hash no APK).
 * - Devolve o Firebase ID Token ao app exclusivamente no fragmento `#` da URL customizada `beyondtime://auth-callback`.
 */
export function MobileSocialAuthPage() {
  const [statusMessage, setStatusMessage] = useState('Preparando acesso seguro...');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [returnUrl, setReturnUrl] = useState<string | null>(null);
  const [activeCtx, setActiveCtx] = useState<MobileBridgeContext | null>(null);
  const [canManualRetry, setCanManualRetry] = useState(false);
  const [authSucceeded, setAuthSucceeded] = useState(false);
  const [isPopupSubmitting, setIsPopupSubmitting] = useState(false);
  const executedRef = useRef(false);
  const returnFallbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (returnFallbackTimerRef.current !== null) {
        window.clearTimeout(returnFallbackTimerRef.current);
      }
    };
  }, []);

  function completeSuccessReturn(ctx: MobileBridgeContext, result: FirebaseSocialAuthResult) {
    const successUrl = buildCallbackUrl(ctx.redirectUri, {
      status: 'success',
      state: ctx.state,
      provider: result.provider,
      idToken: result.idToken,
      email: result.email || '',
      fullName: result.fullName || '',
      photoUrl: result.photoUrl || '',
    });
    setErrorMessage(null);
    setCanManualRetry(false);
    setAuthSucceeded(true);
    setReturnUrl(successUrl);
    setStatusMessage('Autenticação concluída! Voltando para o aplicativo BeyondTime...');

    // Tenta retornar automaticamente ao app Android/iOS
    window.location.href = successUrl;

    // WEB-04 / INFRA-02: Se o Chrome Custom Tab bloquear navegação programática sem gesto do usuário,
    // orienta claramente o público 50+ a tocar no botão primário grande "Abrir aplicativo BeyondTime".
    if (returnFallbackTimerRef.current !== null) {
      window.clearTimeout(returnFallbackTimerRef.current);
    }
    returnFallbackTimerRef.current = window.setTimeout(() => {
      if (document.visibilityState !== 'hidden') {
        setStatusMessage(
          'Sua conta foi conectada com sucesso! Toque no botão vermelho abaixo ("Abrir aplicativo BeyondTime") para continuar no aplicativo.'
        );
      }
    }, APP_RETURN_FALLBACK_DELAY_MS);
  }

  function showFailureWithRecovery(ctx: MobileBridgeContext, message: string) {
    setAuthSucceeded(false);
    setErrorMessage(message);
    const errUrl = buildCallbackUrl(ctx.redirectUri, {
      status: 'error',
      state: ctx.state,
      provider: ctx.provider,
      message,
    });
    setReturnUrl(errUrl);
    setCanManualRetry(true);
  }

  async function triggerRedirect(ctx: MobileBridgeContext) {
    setActiveCtx(ctx);
    setErrorMessage(null);
    setAuthSucceeded(false);
    setCanManualRetry(false);
    setStatusMessage(`Abrindo login seguro com ${ctx.provider}...`);
    saveBridgeContext(ctx);
    markUrlAsBridgePending(ctx);
    try {
      await startMobileBridgeRedirect(ctx.provider);
    } catch (err) {
      clearBridgeContext(ctx.state);
      const msg =
        err instanceof Error
          ? err.message
          : `Não foi possível iniciar o login com ${ctx.provider}.`;
      showFailureWithRecovery(ctx, msg);
    }
  }

  /**
   * WEB-01 / INFRA-01: Fallback acionado sob gesto explícito do usuário via signInWithPopup,
   * contornando bloqueio de third-party storage partitioning no Chrome Custom Tabs.
   */
  async function handleDirectPopupLogin(ctx: MobileBridgeContext) {
    if (isPopupSubmitting) return;
    setIsPopupSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(`Abrindo janela direta do ${ctx.provider}...`);
    try {
      const result = await authenticateMobileBridgeWithPopup(ctx.provider);
      clearBridgeContext(ctx.state);
      await signOutFirebaseSilently();
      completeSuccessReturn(ctx, result);
    } catch (err) {
      await signOutFirebaseSilently();
      const msg =
        err instanceof Error
          ? err.message
          : `Não foi possível concluir o login direto com ${ctx.provider}.`;
      showFailureWithRecovery(ctx, msg);
    } finally {
      setIsPopupSubmitting(false);
    }
  }

  useEffect(() => {
    if (executedRef.current) return;
    executedRef.current = true;

    async function runBridge() {
      pruneBridgeContexts();

      const searchParams = new URLSearchParams(window.location.search);
      const queryProvider = parseProviderParam(searchParams.get('provider'));
      const queryState = (searchParams.get('state') || '').trim();
      const queryRedirectUri = (searchParams.get('redirect_uri') || '').trim();
      const isBridgePending = searchParams.get('bridge_pending') === '1';

      const existingForState = queryState ? loadBridgeContext(queryState) : null;

      // Caso 1: Retorno do redirect OAuth — apenas se existir contexto para o state atual OU bridge_pending=1
      if (existingForState || isBridgePending) {
        let resolvedCtx: MobileBridgeContext | null = existingForState;

        if (!resolvedCtx) {
          // Storage foi limpo/particionado durante o redirect; reconstrói pelos query params validados sem entrar em loop
          if (queryProvider && queryState && isAllowedMobileRedirectUri(queryRedirectUri)) {
            resolvedCtx = {
              provider: queryProvider,
              state: queryState,
              redirectUri: queryRedirectUri,
              startedAt: Date.now(),
            };
          } else {
            setErrorMessage(
              'Solicitação de acesso mobile inválida ou expirada. Feche esta janela e tente novamente pelo aplicativo BeyondTime.'
            );
            return;
          }
        }

        setActiveCtx(resolvedCtx);
        setStatusMessage(`Concluindo login com ${resolvedCtx.provider}...`);
        try {
          const result = await consumeMobileBridgeRedirectResult(resolvedCtx.provider);
          clearBridgeContext(resolvedCtx.state);
          await signOutFirebaseSilently();

          if (!result) {
            const msg =
              resolvedCtx.provider === 'Facebook'
                ? 'O navegador não conseguiu finalizar o retorno automático do Facebook. Toque no botão vermelho abaixo para concluir em janela direta.'
                : `O navegador não conseguiu finalizar o retorno automático do ${resolvedCtx.provider}. Toque no botão vermelho abaixo para concluir em janela direta.`;
            showFailureWithRecovery(resolvedCtx, msg);
            return;
          }

          completeSuccessReturn(resolvedCtx, result);
          return;
        } catch (err) {
          clearBridgeContext(resolvedCtx.state);
          await signOutFirebaseSilently();
          const msg =
            err instanceof Error
              ? err.message
              : `Não foi possível concluir o login com ${resolvedCtx.provider}.`;
          showFailureWithRecovery(resolvedCtx, msg);
          return;
        }
      }

      // Caso 2: Novo início de fluxo vindo do app mobile (limpa eventuais contextos antigos de outros states)
      pruneBridgeContexts({ removeAll: true });

      if (!queryProvider || !queryState || !isAllowedMobileRedirectUri(queryRedirectUri)) {
        setErrorMessage(
          'Solicitação de acesso mobile inválida ou expirada. Feche esta janela e tente novamente pelo aplicativo BeyondTime.'
        );
        return;
      }

      const freshCtx: MobileBridgeContext = {
        provider: queryProvider,
        state: queryState,
        redirectUri: queryRedirectUri,
        startedAt: Date.now(),
      };
      await triggerRedirect(freshCtx);
    }

    void runBridge();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: '#FFFBF8',
        color: '#2B161B',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      <section
        style={{
          width: '100%',
          maxWidth: '440px',
          background: '#FFFFFF',
          border: '1px solid #F1DCE1',
          borderRadius: '20px',
          padding: '28px 24px',
          textAlign: 'center',
          boxShadow: '0 10px 30px rgba(90, 8, 29, 0.08)',
        }}
        aria-live="polite"
      >
        <img
          src="/assets/beyondtime-brand-light.png"
          alt="BeyondTime"
          style={{ height: '42px', margin: '0 auto 18px', objectFit: 'contain' }}
        />

        <h1 style={{ fontSize: '22px', margin: '0 0 10px', color: '#5A081D' }}>
          {errorMessage
            ? 'Atenção no acesso'
            : authSucceeded
              ? 'Conta conectada!'
              : 'Conectando sua conta'}
        </h1>

        <p style={{ fontSize: '17px', lineHeight: 1.55, color: '#5A4147', margin: '0 0 22px' }}>
          {errorMessage || statusMessage}
        </p>

        {authSucceeded && returnUrl && (
          <a
            href={returnUrl}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              minHeight: '54px',
              padding: '12px 18px',
              boxSizing: 'border-box',
              borderRadius: '14px',
              border: 'none',
              background: '#B80D29',
              color: '#FFFFFF',
              fontSize: '18px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Abrir aplicativo BeyondTime
          </a>
        )}

        {!authSucceeded && canManualRetry && activeCtx && (
          <>
            <button
              type="button"
              disabled={isPopupSubmitting}
              aria-busy={isPopupSubmitting}
              onClick={() => void handleDirectPopupLogin(activeCtx)}
              style={{
                width: '100%',
                minHeight: '54px',
                padding: '12px 18px',
                borderRadius: '14px',
                border: 'none',
                background: '#B80D29',
                color: '#FFFFFF',
                fontSize: '17px',
                fontWeight: 700,
                cursor: isPopupSubmitting ? 'wait' : 'pointer',
                opacity: isPopupSubmitting ? 0.75 : 1,
                marginBottom: '12px',
              }}
            >
              {isPopupSubmitting
                ? `Conectando com ${activeCtx.provider}...`
                : `Continuar com ${activeCtx.provider} (janela direta)`}
            </button>

            <button
              type="button"
              disabled={isPopupSubmitting}
              onClick={() =>
                void triggerRedirect({
                  ...activeCtx,
                  startedAt: Date.now(),
                })
              }
              style={{
                width: '100%',
                minHeight: '50px',
                padding: '10px 16px',
                borderRadius: '14px',
                border: '2px solid #5A081D',
                background: '#FFF7F9',
                color: '#5A081D',
                fontSize: '16px',
                fontWeight: 700,
                cursor: isPopupSubmitting ? 'not-allowed' : 'pointer',
                marginBottom: '12px',
              }}
            >
              Tentar novamente com {activeCtx.provider}
            </button>
          </>
        )}

        {!authSucceeded && returnUrl && (
          <a
            href={returnUrl}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              minHeight: '52px',
              padding: '10px 16px',
              boxSizing: 'border-box',
              borderRadius: '14px',
              border: '2px solid #B80D29',
              background: '#FFFFFF',
              color: '#B80D29',
              fontSize: '16px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Voltar para o aplicativo BeyondTime
          </a>
        )}
      </section>
    </main>
  );
}
