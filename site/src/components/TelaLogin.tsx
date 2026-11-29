import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, loginWithEmail, loginWithSocial } from '../services/apiClient';
import {
  authenticateWithFirebaseSocial,
  getFreshFirebaseIdToken,
  signOutFirebaseSilently,
  type FirebaseRedirectOutcome,
  type FirebaseSocialAuthResult,
} from '../services/firebaseClient';
import type {
  AuthSession,
  AuthViewId,
  SocialOnboardingDraft,
  SocialProvider,
} from '../types/auth';
import {
  containsDangerousXss,
  MAX_LOGIN_ATTEMPTS,
  sanitizeTextInput,
} from '../utils/validation';
import { SocialAuthGrid } from './SocialAuthGrid';
import { SocialBirthDateModal } from './SocialBirthDateModal';
import { PasswordInput } from './PasswordInput';

function fromIsoBirthDateToBr(isoDate: string): string {
  const parts = isoDate.trim().split('-');
  if (parts.length !== 3) return '';
  const [year, month, day] = parts;
  return `${day}/${month}/${year}`;
}

function mapSocialBackendError(err: ApiError, provider?: SocialProvider | null): string {
  const providerLabel = provider || 'conta social';
  switch (err.code) {
    case 'LOCAL_ACCOUNT_EXISTS_LINK_REQUIRED':
      return 'Já existe uma conta cadastrada com este e-mail e senha. Entre primeiro usando seu e-mail e senha acima para acessar sua conta com segurança.';
    case 'ACCOUNT_EXISTS_WITH_DIFFERENT_PROVIDER':
      return 'Já existe uma conta cadastrada com este e-mail usando outro método de login (como Google ou Facebook). Tente entrar com o mesmo botão que você usou da primeira vez.';
    case 'SOCIAL_EMAIL_REQUIRED':
      return `Não foi possível obter o e-mail da sua conta ${providerLabel}. Libere a permissão de e-mail ao tentar novamente ou entre usando seu e-mail e senha.`;
    case 'SOCIAL_AUTH_NOT_CONFIGURED':
      return 'O acesso com conta social está temporariamente indisponível no servidor. Você pode entrar normalmente usando seu e-mail e senha.';
    case 'INVALID_FIREBASE_TOKEN':
      return `Sua conexão temporária com ${providerLabel} expirou. Toque novamente no botão de acesso social para entrar.`;
    default:
      return err.message;
  }
}

function isBirthDateRelatedError(err: ApiError): boolean {
  const code = (err.code || '').toUpperCase();
  if (
    code === 'BIRTH_DATE_REQUIRED_FOR_NEW_OAUTH_ACCOUNT' ||
    code === 'UNDERAGE_NOT_ALLOWED' ||
    code === 'UNDERAGE_USER' ||
    code === 'MINIMUM_AGE_NOT_MET' ||
    code === 'INVALID_BIRTH_DATE' ||
    code.includes('BIRTH_DATE') ||
    code.includes('AGE')
  ) {
    return true;
  }
  return Boolean(err.fieldErrors && 'birthDate' in err.fieldErrors);
}

interface TelaLoginProps {
  contact: string;
  onContactChange: (value: string) => void;
  onNavigate: (targetView: AuthViewId, triggerEl: HTMLElement) => void;
  onAuthSuccess: (session: AuthSession, socialDraft?: SocialOnboardingDraft) => void;
  pendingSocialRedirect?: FirebaseRedirectOutcome | null;
  onConsumeSocialRedirect?: () => void;
}

export function TelaLogin({
  contact,
  onContactChange,
  onNavigate,
  onAuthSuccess,
  pendingSocialRedirect = null,
  onConsumeSocialRedirect,
}: TelaLoginProps) {
  const [password, setPassword] = useState('');
  const rememberMe = false;
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockCountdownSeconds, setLockCountdownSeconds] = useState(0);

  // Estados para o fluxo social 50+
  const [isSocialSubmitting, setIsSocialSubmitting] = useState(false);
  const [socialPendingToken, setSocialPendingToken] = useState<string | null>(null);
  const [socialProviderName, setSocialProviderName] = useState<SocialProvider | null>(null);
  const [socialPendingFullName, setSocialPendingFullName] = useState<string | undefined>(undefined);
  const [socialPendingPhotoUrl, setSocialPendingPhotoUrl] = useState<string | undefined>(undefined);
  const [isBirthDateModalOpen, setIsBirthDateModalOpen] = useState(false);
  const [socialModalError, setSocialModalError] = useState<string | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // WEB-12: Destrava botões quando o usuário retorna pelo botão Voltar do navegador mobile (bfcache)
  useEffect(() => {
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        setIsSocialSubmitting(false);
        setIsSubmitting(false);
        setFeedbackMessage(null);
      }
    }
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  const isLockCountdownActive = lockCountdownSeconds > 0;

  useEffect(() => {
    if (!isLockCountdownActive) return;
    const timer = window.setInterval(() => {
      setLockCountdownSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setFailedAttempts(0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isLockCountdownActive]);

  async function completeSocialAuth(authResult: FirebaseSocialAuthResult) {
    const provider = authResult.provider;
    setErrorMessage(null);
    setFeedbackMessage(`Concluindo acesso com ${provider}...`);
    setIsSocialSubmitting(true);

    try {
      if (authResult.email) {
        onContactChange(authResult.email);
      }

      try {
        const session = await loginWithSocial(authResult.idToken, undefined, provider, rememberMe);
        await signOutFirebaseSilently();
        setFeedbackMessage(`Acesso com ${provider} autorizado! Carregando seu painel...`);
        onAuthSuccess(session, {
          fullName: authResult.fullName || undefined,
          photoUrl: authResult.photoUrl || undefined,
          provider,
        });
      } catch (apiErr) {
        if (apiErr instanceof ApiError && apiErr.code === 'BIRTH_DATE_REQUIRED_FOR_NEW_OAUTH_ACCOUNT') {
          // Usuário novo autenticado no Google/Facebook que ainda não cadastrou data de nascimento (RF02)
          setSocialPendingToken(authResult.idToken);
          setSocialProviderName(provider);
          setSocialPendingFullName(authResult.fullName || undefined);
          setSocialPendingPhotoUrl(authResult.photoUrl || undefined);
          setSocialModalError(null);
          setIsBirthDateModalOpen(true);
          setFeedbackMessage(null);
        } else {
          // WEB-09: Limpa sessão auxiliar do Firebase em qualquer erro diferente de BIRTH_DATE_REQUIRED
          await signOutFirebaseSilently();
          if (apiErr instanceof ApiError) {
            setErrorMessage(mapSocialBackendError(apiErr, provider));
          } else {
            setErrorMessage(`Não foi possível autenticar com ${provider}. Tente novamente.`);
          }
          setFeedbackMessage(null);
        }
      }
    } finally {
      setIsSocialSubmitting(false);
    }
  }

  useEffect(() => {
    if (!pendingSocialRedirect || pendingSocialRedirect.sourceView !== 'login') {
      return;
    }
    onConsumeSocialRedirect?.();
    if (pendingSocialRedirect.status === 'error') {
      setErrorMessage(pendingSocialRedirect.message);
      setFeedbackMessage(null);
      return;
    }
    void completeSocialAuth(pendingSocialRedirect.result);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSocialRedirect]);

  async function handleSocialSelect(provider: SocialProvider) {
    setErrorMessage(null);
    setFeedbackMessage(`Autenticando com ${provider}...`);
    setIsSocialSubmitting(true);

    try {
      const authResult = await authenticateWithFirebaseSocial(provider, 'login');
      if (!authResult) {
        // Navegador mobile iniciou signInWithRedirect e vai redirecionar a página
        setFeedbackMessage(`Redirecionando para o ${provider}...`);
        return;
      }
      await completeSocialAuth(authResult);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : `Erro ao autenticar com ${provider}.`;
      setErrorMessage(msg);
      setFeedbackMessage(null);
      setIsSocialSubmitting(false);
    }
  }

  async function handleSocialBirthDateConfirm(isoBirthDate: string) {
    if (!socialPendingToken) return;

    setIsSocialSubmitting(true);
    setSocialModalError(null);

    try {
      const freshToken = await getFreshFirebaseIdToken(socialPendingToken);
      const session = await loginWithSocial(
        freshToken,
        isoBirthDate,
        socialProviderName || undefined,
        rememberMe
      );
      await signOutFirebaseSilently();
      const draft: SocialOnboardingDraft = {
        fullName: socialPendingFullName,
        birthDate: fromIsoBirthDateToBr(isoBirthDate),
        photoUrl: socialPendingPhotoUrl,
        provider: socialProviderName || undefined,
      };
      setIsBirthDateModalOpen(false);
      setSocialPendingToken(null);
      setSocialPendingFullName(undefined);
      setSocialPendingPhotoUrl(undefined);
      setFeedbackMessage('Cadastro social validado com sucesso! Carregando seu perfil...');
      onAuthSuccess(session, draft);
    } catch (err) {
      if (err instanceof ApiError) {
        if (isBirthDateRelatedError(err)) {
          setSocialModalError(err.message);
        } else {
          // WEB-11: Fecha modal de data de nascimento em erros não ligados à data e exibe orientação clara na tela principal
          await signOutFirebaseSilently();
          const friendlyMessage = mapSocialBackendError(err, socialProviderName);
          setIsBirthDateModalOpen(false);
          setSocialPendingToken(null);
          setSocialProviderName(null);
          setSocialPendingFullName(undefined);
          setSocialPendingPhotoUrl(undefined);
          setSocialModalError(null);
          setFeedbackMessage(null);
          setErrorMessage(friendlyMessage);
        }
      } else {
        setSocialModalError('Não foi possível validar sua data de nascimento. Tente novamente.');
      }
    } finally {
      setIsSocialSubmitting(false);
    }
  }

  function handleSocialBirthDateCancel() {
    void signOutFirebaseSilently();
    setIsBirthDateModalOpen(false);
    setSocialPendingToken(null);
    setSocialProviderName(null);
    setSocialPendingFullName(undefined);
    setSocialPendingPhotoUrl(undefined);
    setSocialModalError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setFeedbackMessage(null);

    if (lockCountdownSeconds > 0) {
      setErrorMessage(
        `Acesso temporariamente bloqueado por excesso de tentativas. Aguarde ${lockCountdownSeconds}s ou use "Esqueceu a senha?".`
      );
      return;
    }

    if (containsDangerousXss(contact)) {
      setErrorMessage('Formato de e-mail inválido. Scripts ou tags HTML não são permitidos.');
      inputRef.current?.focus();
      return;
    }

    const trimmedEmail = sanitizeTextInput(contact).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setErrorMessage('Informe o e-mail cadastrado para entrar.');
      inputRef.current?.focus();
      return;
    }

    if (password.length === 0) {
      setErrorMessage('Digite sua senha para continuar.');
      return;
    }

    setIsSubmitting(true);
    try {
      const session = await loginWithEmail(trimmedEmail, password, rememberMe);
      setFailedAttempts(0);
      setLockCountdownSeconds(0);
      setFeedbackMessage('Acesso confirmado. Carregando sua conta...');
      onAuthSuccess(session);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setLockCountdownSeconds(60);
          setErrorMessage(err.message);
        } else if (err.status === 401) {
          const nextAttempts = failedAttempts + 1;
          setFailedAttempts(nextAttempts);
          if (nextAttempts >= MAX_LOGIN_ATTEMPTS) {
            setLockCountdownSeconds(60);
          }
          const remaining = Math.max(0, MAX_LOGIN_ATTEMPTS - nextAttempts);
          if (remaining > 0) {
            setErrorMessage(
              `${err.message} (Tentativa ${nextAttempts} de ${MAX_LOGIN_ATTEMPTS} — restam ${remaining}).`
            );
          } else {
            setErrorMessage(
              `Limite de ${MAX_LOGIN_ATTEMPTS} tentativas excedido. Aguarde 60 segundos ou use "Esqueceu a senha?".`
            );
          }
        } else {
          // Erro de rede (status 0) ou erro do servidor (5xx): não contabiliza tentativa falha nem bloqueia o botão
          setErrorMessage(err.message);
        }
      } else {
        setErrorMessage('Não foi possível entrar agora. Verifique sua conexão e tente novamente.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const isAnySubmitting = isSubmitting || isSocialSubmitting;

  return (
    <section className="auth-step" aria-labelledby="login-title">
      <header className="auth-step__header">
        <h1 id="login-title" ref={headingRef} tabIndex={-1} className="auth-card__title">
          Entrar no BeyondTime
        </h1>
        <p className="auth-card__subtitle">
          Entre com Google, Facebook ou seu e-mail para acessar ou criar sua conta 50+ em Sergipe.
        </p>
      </header>

      <SocialAuthGrid onSelectProvider={handleSocialSelect} disabled={isAnySubmitting} />

      <div className="auth-divider" aria-hidden="true">
        ou continue com e-mail
      </div>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <div className="form-group__header">
            <label className="form-label" htmlFor="login-contact">
              E-mail
            </label>
            <button
              type="button"
              className="link-button"
              onClick={(event) => onNavigate('recover', event.currentTarget)}
            >
              Esqueceu a senha?
            </button>
          </div>
          <input
            ref={inputRef}
            id="login-contact"
            name="contact"
            type="email"
            className="form-input"
            autoComplete="username"
            placeholder="Digite seu e-mail cadastrado"
            value={contact}
            onChange={(event) => {
              onContactChange(event.target.value);
              if (failedAttempts > 0) setFailedAttempts(0);
              if (errorMessage) setErrorMessage(null);
            }}
            aria-invalid={errorMessage !== null ? 'true' : undefined}
            aria-describedby={errorMessage !== null ? 'login-contact-error' : undefined}
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="login-password">
            Senha
          </label>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            placeholder="Digite sua senha"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
          />
        </div>
          {errorMessage !== null && (
            <p id="login-contact-error" className="form-error" role="alert">
              {errorMessage}
            </p>
          )}

        <button
          type="submit"
          className="btn btn--primary"
          disabled={isAnySubmitting || lockCountdownSeconds > 0}
          aria-busy={isAnySubmitting}
        >
          {lockCountdownSeconds > 0
            ? `Bloqueado temporariamente (${lockCountdownSeconds}s)`
            : isAnySubmitting
              ? 'Verificando acesso...'
              : 'Entrar'}
        </button>
      </form>

      {isAnySubmitting && (
        <div className="skeleton-loader" aria-hidden="true">
          <div className="skeleton-loader__bar" />
          <div className="skeleton-loader__bar skeleton-loader__bar--short" />
        </div>
      )}

      {feedbackMessage !== null && (
        <p className="form-feedback" aria-live="polite">
          {feedbackMessage}
        </p>
      )}

      <div className="card-footer-action">
        <button
          type="button"
          className="btn btn--secondary"
          onClick={(event) => onNavigate('register', event.currentTarget)}
        >
          Ainda não tem conta? <span className="underline-bold">Crie conta agora</span>
        </button>
      </div>

      <SocialBirthDateModal
        isOpen={isBirthDateModalOpen}
        providerName={socialProviderName}
        isSubmitting={isSocialSubmitting}
        errorMessage={socialModalError}
        onConfirm={handleSocialBirthDateConfirm}
        onCancel={handleSocialBirthDateCancel}
      />
    </section>
  );
}
