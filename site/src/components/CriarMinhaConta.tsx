import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ApiError,
  loginWithSocial,
  markSessionBiometricVerified,
  registerAccount,
  resolveApiAssetUrl,
  uploadMyAvatar,
  upsertMyProfile,
  type ServerProfile,
} from '../services/apiClient';
import {
  authenticateMobileBridgeWithPopup,
  authenticateWithFirebaseSocial,
  getFreshFirebaseIdToken,
  signOutFirebaseSilently,
  type FirebaseRedirectOutcome,
  type FirebaseSocialAuthResult,
} from '../services/firebaseClient';
import { saveUserProfile } from '../services/profileStorage';
import type {
  AuthSession,
  AuthViewId,
  ConnectionGoal,
  OnboardingFormData,
  OnboardingStep,
  SocialOnboardingDraft,
  SocialProvider,
} from '../types/auth';
import {
  calculateAgeFromBirthDate,
  containsDangerousXss,
  sanitizeTextInput,
} from '../utils/validation';
import { HOBBIES_CATALOG } from '../data/hobbiesTaxonomy';
import { OnboardingStepHeader } from './onboarding/OnboardingStepHeader';
import { Step2DadosPessoais } from './onboarding/Step2DadosPessoais';
import { Step3Localizacao } from './onboarding/Step3Localizacao';
import { Step4FotoPerfil } from './onboarding/Step4FotoPerfil';
import { Step5Interesses } from './onboarding/Step5Interesses';
import { Step6Objetivo } from './onboarding/Step6Objetivo';
import { Step7SenhaLgpd } from './onboarding/Step7SenhaLgpd';
import { OnboardingSidebarStepper } from './onboarding/OnboardingSidebarStepper';
import { SocialAuthGrid } from './SocialAuthGrid';

interface CriarMinhaContaProps {
  contact: string;
  onContactChange: (value: string) => void;
  onNavigate: (targetView: AuthViewId, triggerEl: HTMLElement) => void;
  onAuthSuccess: (session: AuthSession, socialDraft?: SocialOnboardingDraft) => void;
  existingSession?: AuthSession | null;
  orphanNotice?: string | null;
  socialDraft?: SocialOnboardingDraft | null;
  initialProfile?: ServerProfile | null;
  isEditMode?: boolean;
  onProfileSaved?: (profile: ServerProfile) => void;
  onCancelEdit?: () => void;
  prefill?: { goal?: ConnectionGoal; city?: string } | null;
  onDirtyChange?: (isDirty: boolean) => void;
  pendingSocialRedirect?: FirebaseRedirectOutcome | null;
  onConsumeSocialRedirect?: () => void;
}

function toIsoBirthDate(brDate: string): string {
  const [day, month, year] = brDate.trim().split('/');
  return `${year}-${month}-${day}`;
}

function mapSocialBackendError(err: ApiError, provider?: SocialProvider | null): string {
  const providerLabel = provider || 'conta social';
  switch (err.code) {
    case 'LOCAL_ACCOUNT_EXISTS_LINK_REQUIRED':
      return 'Já existe uma conta cadastrada com este e-mail e senha. Vá em "Entrar" e acesse usando seu e-mail e senha.';
    case 'ACCOUNT_EXISTS_WITH_DIFFERENT_PROVIDER':
      return 'Já existe uma conta cadastrada com este e-mail usando outro método de login (como Google ou Facebook). Tente entrar com o mesmo método que você usou anteriormente.';
    case 'SOCIAL_EMAIL_REQUIRED':
      return `Não foi possível obter o e-mail da sua conta ${providerLabel}. Libere a permissão de e-mail ao tentar novamente ou cadastre-se com e-mail e senha.`;
    case 'SOCIAL_AUTH_NOT_CONFIGURED':
      return 'O acesso com conta social está temporariamente indisponível no servidor. Você pode criar sua conta normalmente usando seu e-mail.';
    case 'INVALID_FIREBASE_TOKEN':
      return `Sua conexão temporária com ${providerLabel} expirou. Toque no botão abaixo para reconectar sem perder seus dados preenchidos.`;
    default:
      return err.message;
  }
}

function normalizeGoal(goal?: string | null): ConnectionGoal {
  if (goal === 'Relacionamento' || goal === 'Companhia' || goal === 'Amizade') {
    return goal;
  }
  return 'Amizade';
}

function normalizeHobbyKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function mapServerHobbiesToLabels(serverHobbies?: string[] | null): string[] {
  if (!serverHobbies || serverHobbies.length === 0) return [];
  const mapped: string[] = [];
  for (const raw of serverHobbies) {
    const key = normalizeHobbyKey(raw);
    const match = HOBBIES_CATALOG.find(
      (item) =>
        normalizeHobbyKey(item.label) === key ||
        normalizeHobbyKey(item.slug) === key ||
        normalizeHobbyKey(item.id) === key ||
        key.includes(normalizeHobbyKey(item.label))
    );
    const label = match ? match.label : raw;
    if (!mapped.includes(label)) {
      mapped.push(label);
    }
  }
  return mapped;
}

function mapSelectedHobbiesForApi(selectedLabels: string[]): string[] {
  return selectedLabels
    .map((label) => {
      const sanitized = sanitizeTextInput(label);
      const match = HOBBIES_CATALOG.find(
        (item) => normalizeHobbyKey(item.label) === normalizeHobbyKey(sanitized)
      );
      return match ? match.slug : sanitized;
    })
    .filter((h) => h.length > 0);
}

export function CriarMinhaConta({
  contact,
  onContactChange,
  onNavigate,
  onAuthSuccess,
  existingSession = null,
  orphanNotice = null,
  socialDraft = null,
  initialProfile = null,
  isEditMode = false,
  onProfileSaved,
  onCancelEdit,
  prefill = null,
  onDirtyChange,
  pendingSocialRedirect = null,
  onConsumeSocialRedirect,
}: CriarMinhaContaProps) {
  // SEC-ALTA-08: Se o usuário já estiver autenticado (recuperação de perfil órfão 404 ou edição),
  // inicia diretamente na etapa 2 (Dados Pessoais) sem forçar re-registro
  const [step, setStep] = useState<OnboardingStep>(() => (existingSession ? 2 : 1));
  const [isCompleted, setIsCompleted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [step1Error, setStep1Error] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(orphanNotice);
  const [createdSession, setCreatedSession] = useState<AuthSession | null>(existingSession);
  const [lastSavedProfile, setLastSavedProfile] = useState<ServerProfile | null>(initialProfile);
  const [isFaceVerified, setIsFaceVerified] = useState<boolean>(
    Boolean(initialProfile?.verifiedBadge50plus)
  );
  const [socialIdToken, setSocialIdToken] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [socialProvider, setSocialProvider] = useState<SocialProvider | null>(() => {
    if (socialDraft?.provider) return socialDraft.provider;
    if (existingSession?.authProvider === 'google') return 'Google';
    if (existingSession?.authProvider === 'facebook') return 'Facebook';
    return null;
  });

  const [formData, setFormData] = useState<OnboardingFormData>({
    contact: existingSession?.email || contact,
    fullName: initialProfile?.fullName || socialDraft?.fullName || '',
    birthDate: socialDraft?.birthDate || '',
    city: initialProfile?.city || prefill?.city || 'Aracaju (SE)',
    photoPreviewUrl:
      resolveApiAssetUrl(initialProfile?.avatarUrl) || socialDraft?.photoUrl || null,
    photoFileName: null,
    hobbies: mapServerHobbiesToLabels(initialProfile?.hobbies),
    goal: normalizeGoal(initialProfile?.goal || prefill?.goal),
    password: '',
    confirmPassword: '',
    acceptedLgpd: Boolean(existingSession),
  });

  useEffect(() => {
    const isDirty =
      step > 1 ||
      contact.trim().length > 0 ||
      formData.fullName.trim().length > 0 ||
      formData.hobbies.length > 0;
    onDirtyChange?.(isDirty);
  }, [step, contact, formData.fullName, formData.hobbies.length, onDirtyChange]);

  const inputRef = useRef<HTMLInputElement>(null);

  // WEB-12: Destrava botões se o usuário voltar pelo botão Voltar do navegador mobile (bfcache)
  useEffect(() => {
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        setIsSubmitting(false);
        setFeedbackMessage(null);
      }
    }
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  async function completeSocialAuth(authResult: FirebaseSocialAuthResult) {
    const provider = authResult.provider;
    setStep1Error(null);
    setFeedbackMessage(`Concluindo conexão com ${provider}...`);
    setIsSubmitting(true);

    try {
      if (authResult.email) {
        onContactChange(authResult.email);
      }

      // Verifica primeiro no backend se a conta Google/Facebook já existe
      // para evitar reabrir o cadastro de 7 etapas e sobrescrever um perfil já criado.
      try {
        const existingAccountSession = await loginWithSocial(
          authResult.idToken,
          undefined,
          provider
        );
        await signOutFirebaseSilently();
        setFeedbackMessage(`Conta ${provider} encontrada! Entrando no seu painel...`);
        onAuthSuccess(existingAccountSession, {
          fullName: authResult.fullName || undefined,
          photoUrl: authResult.photoUrl || undefined,
          provider,
        });
        return;
      } catch (apiErr) {
        if (
          apiErr instanceof ApiError &&
          apiErr.code === 'BIRTH_DATE_REQUIRED_FOR_NEW_OAUTH_ACCOUNT'
        ) {
          // Conta social realmente nova: segue para etapa 2 (nome, data de nascimento 50+ e perfil)
          setSocialIdToken(authResult.idToken);
          setSocialProvider(provider);
          setFormData((prev) => ({
            ...prev,
            contact: authResult.email || prev.contact,
            fullName: authResult.fullName || prev.fullName,
            photoPreviewUrl: authResult.photoUrl || prev.photoPreviewUrl,
          }));
          setFeedbackMessage(
            `Conta ${provider} conectada com sucesso! Prossiga com seus dados e data de nascimento.`
          );
          setStep(2);
          return;
        }
        await signOutFirebaseSilently();
        if (apiErr instanceof ApiError) {
          setStep1Error(mapSocialBackendError(apiErr, provider));
        } else {
          setStep1Error(`Não foi possível autenticar com ${provider}. Tente novamente.`);
        }
        setFeedbackMessage(null);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  useEffect(() => {
    if (!pendingSocialRedirect || pendingSocialRedirect.sourceView !== 'register') {
      return;
    }
    onConsumeSocialRedirect?.();
    if (pendingSocialRedirect.status === 'error') {
      setStep1Error(pendingSocialRedirect.message);
      setFeedbackMessage(null);
      return;
    }
    void completeSocialAuth(pendingSocialRedirect.result);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSocialRedirect]);

  async function handleSocialSelect(provider: SocialProvider) {
    setStep1Error(null);
    setFeedbackMessage(`Conectando com ${provider}...`);
    setIsSubmitting(true);

    try {
      const authResult = await authenticateWithFirebaseSocial(provider, 'register');
      if (!authResult) {
        // Navegador mobile iniciou signInWithRedirect e vai redirecionar a página
        setFeedbackMessage(`Redirecionando para o ${provider}...`);
        return;
      }
      await completeSocialAuth(authResult);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : `Erro ao conectar com ${provider}. Tente novamente.`;
      setStep1Error(msg);
      setFeedbackMessage(null);
      setIsSubmitting(false);
    }
  }

  function handleStep1Submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    if (containsDangerousXss(contact)) {
      setStep1Error('Scripts ou tags HTML não são permitidos no campo de e-mail.');
      inputRef.current?.focus();
      return;
    }
    const trimmed = sanitizeTextInput(contact);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      setStep1Error('Informe um endereço de e-mail válido para criar sua conta.');
      inputRef.current?.focus();
      return;
    }
    // WEB-09: Ao optar por cadastro via e-mail na Etapa 1, limpa qualquer token/sessão social residual
    setSocialIdToken(null);
    setSocialProvider(null);
    void signOutFirebaseSilently();
    setStep1Error(null);
    setFormData((prev) => ({ ...prev, contact: trimmed }));
    setStep(2);
  }

  function handleToggleHobby(hobby: string) {
    setFormData((prev) => {
      const exists = prev.hobbies.includes(hobby);
      return {
        ...prev,
        hobbies: exists
          ? prev.hobbies.filter((h) => h !== hobby)
          : [...prev.hobbies, hobby],
      };
    });
  }

  async function executeCompleteOnboarding(overrideSocialToken?: string) {
    setSubmitError(null);
    setSubmitErrorCode(null);
    setIsSubmitting(true);
    try {
      const isoBirthDate = toIsoBirthDate(formData.birthDate);
      let session = createdSession;
      const activeSocialToken = overrideSocialToken ?? socialIdToken;
      if (!session) {
        if (activeSocialToken) {
          const freshToken = overrideSocialToken
            ? overrideSocialToken
            : await getFreshFirebaseIdToken(activeSocialToken);
          session = await loginWithSocial(freshToken, isoBirthDate, socialProvider || undefined);
          await signOutFirebaseSilently();
        } else {
          session = await registerAccount({
            email: (formData.contact || contact).trim(),
            password: formData.password,
            birthDate: isoBirthDate,
          });
        }
        setCreatedSession(session);
      }

      const sanitizedFullName = sanitizeTextInput(formData.fullName);
      const sanitizedCity = sanitizeTextInput(formData.city);
      const sanitizedHobbies = formData.hobbies
        .map((h) => sanitizeTextInput(h))
        .filter((h) => h.length > 0);
      const apiHobbies = mapSelectedHobbiesForApi(sanitizedHobbies);
      const sanitizedGoal = sanitizeTextInput(formData.goal) as typeof formData.goal;

      const savedServerProfile = await upsertMyProfile(session, {
        fullName: sanitizedFullName,
        city: sanitizedCity,
        hobbies: apiHobbies,
        goal: sanitizedGoal,
      });

      let finalServerProfile: ServerProfile = savedServerProfile;
      if (photoFile !== null) {
        const uploaded = await uploadMyAvatar(session, photoFile);
        finalServerProfile = {
          ...savedServerProfile,
          avatarUrl: uploaded.avatarUrl,
        };
        setFormData((prev) => ({
          ...prev,
          photoPreviewUrl: resolveApiAssetUrl(uploaded.avatarUrl) || prev.photoPreviewUrl,
        }));
      }

      setLastSavedProfile(finalServerProfile);
      if (finalServerProfile.verifiedBadge50plus) {
        setIsFaceVerified(true);
      }
      onProfileSaved?.(finalServerProfile);

      const age = calculateAgeFromBirthDate(formData.birthDate) ?? 50;
      saveUserProfile({
        userId: session.userId,
        contact: sanitizeTextInput(formData.contact || contact),
        fullName: sanitizedFullName,
        birthDate: formData.birthDate,
        age,
        city: sanitizedCity,
        photoDataUrl: null,
        photoFileName: formData.photoFileName ? sanitizeTextInput(formData.photoFileName) : null,
        hobbies: sanitizedHobbies,
        goal: sanitizedGoal,
        updatedAt: new Date().toISOString(),
      });

      setIsCompleted(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(mapSocialBackendError(err, socialProvider));
        setSubmitErrorCode(err.code ?? (err.status === 409 ? 'EMAIL_ALREADY_REGISTERED' : null));
      } else {
        setSubmitError('Não foi possível concluir seu cadastro no servidor. Tente novamente.');
        setSubmitErrorCode(null);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCompleteOnboarding() {
    if (isSubmitting) return;
    await executeCompleteOnboarding();
  }

  // WEB-09: Renova o token do Firebase diretamente na Etapa 7 sem perder nenhum dado preenchido
  async function handleReconnectSocialOnStep7() {
    if (!socialProvider || isSubmitting) return;
    setSubmitError(null);
    setSubmitErrorCode(null);
    setIsSubmitting(true);
    try {
      const authResult = await authenticateMobileBridgeWithPopup(socialProvider);
      setSocialIdToken(authResult.idToken);
      setFeedbackMessage(`Conexão com ${socialProvider} renovada! Finalizando seu cadastro...`);
      await executeCompleteOnboarding(authResult.idToken);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : `Não foi possível reconectar com ${socialProvider}. Tente novamente.`;
      setSubmitError(msg);
      setSubmitErrorCode('INVALID_FIREBASE_TOKEN');
      setIsSubmitting(false);
    }
  }

  function handleBack() {
    if (isEditMode && step === 2 && !isCompleted && onCancelEdit) {
      onCancelEdit();
      return;
    }
    const minStep: OnboardingStep = existingSession ? 2 : 1;
    if (step > minStep && !isCompleted) {
      setStep((prev) => (prev - 1) as OnboardingStep);
    }
  }

  const canGoBack = !isCompleted && (isEditMode ? step >= 2 : step > (existingSession ? 2 : 1));

  return (
    <div className="onboarding-split-container">
      <aside className="onboarding-split__sidebar">
        <OnboardingSidebarStepper
          currentStep={step}
          isCompleted={isCompleted}
          onStepClick={
            isCompleted || isSubmitting
              ? undefined
              : (targetStep) => {
                  if (targetStep < step) {
                    setStep(targetStep);
                  }
                }
          }
        />
      </aside>

      <section id="view-register" className="auth-view onboarding-split__main" aria-labelledby="register-title">
      <OnboardingStepHeader
        step={step}
        isCompleted={isCompleted}
        onBack={canGoBack ? handleBack : undefined}
      />

      {feedbackMessage !== null && step > 1 && (
        <div className="callout-amber" role="status" style={{ marginBottom: '16px' }}>
          {feedbackMessage}
        </div>
      )}

      {step === 1 && (
        <>
          <h1 id="register-title" tabIndex={-1} className="auth-card__title">
            Criar minha conta
          </h1>
          <p className="auth-card__subtitle">
            Crie sua conta gratuita para encontrar conexões reais e seguras.
          </p>

          <SocialAuthGrid onSelectProvider={handleSocialSelect} disabled={isSubmitting} />

          <div className="auth-divider" aria-hidden="true">
            ou continue com e-mail
          </div>

          <form className="auth-form" onSubmit={handleStep1Submit} noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="register-contact">
                E-mail
              </label>
              <input
                ref={inputRef}
                id="register-contact"
                name="contact"
                type="email"
                className="form-input"
                autoComplete="email"
                placeholder="Digite seu e-mail"
                value={contact}
                onChange={(event) => {
                  onContactChange(event.target.value);
                  if (step1Error) setStep1Error(null);
                }}
                aria-invalid={step1Error !== null ? 'true' : undefined}
              />
              {step1Error !== null && (
                <p className="form-error" role="alert">
                  {step1Error}
                </p>
              )}
            </div>

            <button
              type="submit"
              className="btn btn--primary"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
            >
              {isSubmitting ? 'Conectando...' : 'Continuar'}
            </button>
          </form>

          {feedbackMessage !== null && (
            <p className="form-feedback" aria-live="polite">
              {feedbackMessage}
            </p>
          )}

          <div className="card-footer-action">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={(event) => onNavigate('login', event.currentTarget)}
            >
              Já possui uma conta? <span className="underline-bold">Entrar</span>
            </button>
          </div>
        </>
      )}

      {step === 2 && (
        <Step2DadosPessoais
          fullName={formData.fullName}
          birthDate={formData.birthDate}
          birthDateAlreadyVerified={Boolean(existingSession)}
          onFullNameChange={(value) => setFormData((prev) => ({ ...prev, fullName: value }))}
          onBirthDateChange={(value) => setFormData((prev) => ({ ...prev, birthDate: value }))}
          onNext={() => setStep(3)}
        />
      )}

      {step === 3 && (
        <Step3Localizacao
          city={formData.city}
          onCityChange={(value) => setFormData((prev) => ({ ...prev, city: value }))}
          onNext={() => setStep(4)}
        />
      )}

      {step === 4 && (
        <Step4FotoPerfil
          photoPreviewUrl={formData.photoPreviewUrl}
          photoFileName={formData.photoFileName}
          onPhotoSelect={(previewUrl, fileName, file) => {
            setPhotoFile(file);
            setFormData((prev) => ({
              ...prev,
              photoPreviewUrl: previewUrl,
              photoFileName: fileName,
            }));
          }}
          onNext={() => setStep(5)}
        />
      )}

      {step === 5 && (
        <Step5Interesses
          selectedHobbies={formData.hobbies}
          onToggleHobby={handleToggleHobby}
          onNext={() => setStep(6)}
        />
      )}

      {step === 6 && (
        <Step6Objetivo
          selectedGoal={formData.goal}
          onSelectGoal={(goal) => setFormData((prev) => ({ ...prev, goal }))}
          onNext={() => setStep(7)}
        />
      )}

      {step === 7 && (() => {
        const isActualSocialAccount =
          Boolean(socialIdToken) ||
          existingSession?.authProvider === 'google' ||
          existingSession?.authProvider === 'facebook' ||
          existingSession?.authProvider === 'social';
        const skipPasswordFields = isActualSocialAccount || Boolean(existingSession);

        return (
        <>
          <Step7SenhaLgpd
            formData={formData}
            isCompleted={isCompleted}
            isSubmitting={isSubmitting}
            isSocialAccount={isActualSocialAccount}
            skipPasswordFields={skipPasswordFields}
            isEditMode={isEditMode}
            socialProvider={socialProvider}
            authSession={createdSession || existingSession}
            isFaceVerified={isFaceVerified}
            onFaceVerified={() => {
              setIsFaceVerified(true);
              if (lastSavedProfile) {
                const verifiedProfile: ServerProfile = {
                  ...lastSavedProfile,
                  verifiedBadge50plus: true,
                  verificationStatus: 'VERIFIED',
                };
                setLastSavedProfile(verifiedProfile);
                onProfileSaved?.(verifiedProfile);
              }
            }}
            onPasswordChange={(value) => setFormData((prev) => ({ ...prev, password: value }))}
            onConfirmPasswordChange={(value) =>
              setFormData((prev) => ({ ...prev, confirmPassword: value }))
            }
            onToggleLgpd={(accepted) =>
              setFormData((prev) => ({ ...prev, acceptedLgpd: accepted }))
            }
            onComplete={handleCompleteOnboarding}
            onEditProfile={() => {
              setIsCompleted(false);
              setStep(2);
            }}
            onFinishToLogin={() => {
              if (!isFaceVerified && !isEditMode) {
                return;
              }
              const finalSession = createdSession || existingSession;
              if (finalSession) {
                const verifiedSession = isFaceVerified
                  ? markSessionBiometricVerified(finalSession)
                  : { ...finalSession };
                onAuthSuccess(verifiedSession);
              }
            }}
          />
          {isSubmitting && (
            <p className="form-feedback" aria-live="polite">
              Registrando sua conta com segurança no servidor...
            </p>
          )}
          {submitError !== null && (
            <div role="alert" style={{ marginTop: '12px' }}>
              <p className="form-error">{submitError}</p>
              {submitErrorCode === 'INVALID_FIREBASE_TOKEN' &&
                socialProvider !== null &&
                !createdSession && (
                  <div className="action-stack action-stack--compact" style={{ marginTop: '12px' }}>
                    <button
                      type="button"
                      className="btn btn--primary"
                      style={{ minHeight: '48px' }}
                      disabled={isSubmitting}
                      onClick={() => void handleReconnectSocialOnStep7()}
                    >
                      Reconectar com {socialProvider} para finalizar
                    </button>
                  </div>
                )}
              {submitErrorCode === 'EMAIL_ALREADY_REGISTERED' && !existingSession && (
                <div className="action-stack action-stack--compact" style={{ marginTop: '12px' }}>
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={(event) => onNavigate('login', event.currentTarget)}
                  >
                    Já tenho conta — Ir para Entrar
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => {
                      setSubmitError(null);
                      setSubmitErrorCode(null);
                      setStep(1);
                    }}
                  >
                    Alterar e-mail (Etapa 1)
                  </button>
                </div>
              )}
            </div>
          )}
        </>
        );
      })()}
      </section>
    </div>
  );
}
