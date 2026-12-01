import React, { useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { AccessibleButton } from '../components/AccessibleButton';
import { BeyondTimeLogo } from '../components/BeyondTimeLogo';
import {
  FacebookIcon,
  GoogleIcon,
  LockIcon,
  LogInIcon,
  MailIcon,
  UserPlusIcon,
} from '../components/Icons';
import { OnboardingHeader } from '../components/OnboardingHeader';
import { PasswordInput } from '../components/PasswordInput';
import {
  ApiError,
  confirmPasswordReset,
  convertBrDateToIso,
  fetchMyProfile,
  loginWithEmail,
  loginWithSocial,
  requestPasswordReset,
  type AuthSession,
  type ServerProfile,
} from '../services/authService';
import {
  authenticateSocialViaBrowser,
  type MobileSocialAuthResult,
} from '../services/socialAuthService';
import { SUPPORT_EMAIL, TOUCH_TARGET_MIN } from '../theme/theme';
import { useTheme } from '../theme/ThemeContext';

export interface MobileSocialOnboardingDraft {
  fullName?: string;
  birthDate?: string;
  photoUrl?: string | null;
}

interface LoginScreenProps {
  onBack: () => void;
  onGoToRegister: () => void;
  initialPendingSocialResult?: MobileSocialAuthResult | null;
  initialErrorMessage?: string | null;
  onClearInitialSocialState?: () => void;
  onLoginSuccess: (
    contact: string,
    session: AuthSession,
    profile: ServerProfile | null,
    socialDraft?: MobileSocialOnboardingDraft
  ) => void;
}

function getFriendlySocialApiError(err: unknown, provider: string): string {
  if (err instanceof ApiError) {
    if (err.code === 'LOCAL_ACCOUNT_EXISTS_LINK_REQUIRED') {
      return 'Já existe uma conta cadastrada com este e-mail usando senha. Entre abaixo com seu e-mail e senha para acessar com segurança.';
    }
    if (err.code === 'ACCOUNT_EXISTS_WITH_DIFFERENT_PROVIDER') {
      return (
        err.message ||
        'Este e-mail já está vinculado a outro provedor de login. Use o mesmo método utilizado no cadastro.'
      );
    }
    if (err.code === 'SOCIAL_EMAIL_REQUIRED') {
      return (
        err.message ||
        `Não recebemos o seu e-mail do ${provider}. Verifique as permissões da conta ou entre com e-mail e senha.`
      );
    }
    if (err.code === 'INVALID_FIREBASE_TOKEN') {
      return `Sua confirmação com ${provider} expirou. Toque em reconectar com ${provider} para continuar.`;
    }
    if (err.message) return err.message;
  }
  return err instanceof Error
    ? err.message
    : `Não foi possível entrar com ${provider}. Tente novamente.`;
}

function formatBrBirthDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function calculateAgeFromBrDate(dateStr: string): number | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateStr.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900) return null;
  const birth = new Date(year, month - 1, day);
  if (
    birth.getFullYear() !== year ||
    birth.getMonth() !== month - 1 ||
    birth.getDate() !== day
  ) {
    return null;
  }
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age;
}

/**
 * Tela de Login e Recuperação de Senha (RF-01, RF-06, RF-09):
 * - Formulário limpo (sem checkbox redundante "Manter conectado").
 * - Alternador de senha reutilizável com olho aberto/fechado.
 * - Botão "Voltar ao login" limpo na recuperação de senha.
 */
export function LoginScreen({
  onBack,
  onGoToRegister,
  initialPendingSocialResult = null,
  initialErrorMessage = null,
  onClearInitialSocialState,
  onLoginSuccess,
}: LoginScreenProps) {
  const { palette, fs } = useTheme();
  const isMountedRef = useRef(true);

  const [mode, setMode] = useState<'login' | 'recover'>('login');
  const [contact, setContact] = useState(initialPendingSocialResult?.email || '');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [socialSubmitting, setSocialSubmitting] = useState<'Google' | 'Facebook' | null>(null);
  const [pendingSocialResult, setPendingSocialResult] = useState<MobileSocialAuthResult | null>(
    initialPendingSocialResult
  );
  const [socialBirthDate, setSocialBirthDate] = useState('');
  const [socialBirthError, setSocialBirthError] = useState<string | null>(null);
  const [socialTokenExpired, setSocialTokenExpired] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialErrorMessage);
  const [socialNotice, setSocialNotice] = useState<string | null>(null);
  const [recoverySent, setRecoverySent] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (initialPendingSocialResult) {
      setPendingSocialResult(initialPendingSocialResult);
      if (initialPendingSocialResult.email) {
        setContact(initialPendingSocialResult.email);
      }
      setSocialTokenExpired(false);
      setSocialBirthError(null);
      onClearInitialSocialState?.();
    }
  }, [initialPendingSocialResult, onClearInitialSocialState]);

  useEffect(() => {
    if (initialErrorMessage) {
      setErrorMessage(initialErrorMessage);
      onClearInitialSocialState?.();
    }
  }, [initialErrorMessage, onClearInitialSocialState]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // Bloqueia botão físico Voltar enquanto login social estiver em andamento (MOB-09)
      if (socialSubmitting !== null || submitting) {
        return true;
      }
      if (pendingSocialResult !== null) {
        setPendingSocialResult(null);
        setSocialBirthError(null);
        setSocialTokenExpired(false);
        return true;
      }
      if (mode === 'recover') {
        setMode('login');
        setErrorMessage(null);
        setRecoverySent(false);
        setRecoveryMessage(null);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [mode, pendingSocialResult, socialSubmitting, submitting]);

  const fetchProfileOrNullIfNotFound = async (
    session: AuthSession
  ): Promise<ServerProfile | null> => {
    try {
      return await fetchMyProfile(session);
    } catch (err: unknown) {
      // Apenas HTTP 404 significa perfil ainda não criado (MOB-04)
      if (err instanceof ApiError && err.status === 404) {
        return null;
      }
      throw err;
    }
  };

  const handleSubmitLogin = async () => {
    if (submitting || socialSubmitting) return;
    setErrorMessage(null);
    setSocialNotice(null);
    if (!contact.trim()) {
      setErrorMessage('Por favor, informe seu e-mail ou telefone para continuar.');
      return;
    }
    if (password.trim().length < 6) {
      setErrorMessage('Sua senha precisa ter pelo menos 6 caracteres sem contar espaços.');
      return;
    }

    setSubmitting(true);
    try {
      const session = await loginWithEmail(contact.trim(), password);
      const profile = await fetchProfileOrNullIfNotFound(session);
      if (!isMountedRef.current) return;
      onLoginSuccess(contact.trim(), session, profile);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível entrar agora. Tente novamente em instantes.';
      setErrorMessage(msg);
    } finally {
      if (isMountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleSocialLogin = async (provider: 'Google' | 'Facebook') => {
    if (submitting || socialSubmitting) return;
    setErrorMessage(null);
    setSocialNotice(`Abrindo acesso seguro com ${provider}...`);
    setSocialSubmitting(provider);

    try {
      const authResult = await authenticateSocialViaBrowser(provider, 'login');
      if (!isMountedRef.current) return;
      if (authResult.email) {
        setContact(authResult.email);
      }

      try {
        const session = await loginWithSocial(authResult.idToken, undefined, authResult.provider);
        const profile = await fetchProfileOrNullIfNotFound(session);
        if (!isMountedRef.current) return;
        setSocialNotice(null);
        onLoginSuccess(authResult.email || session.email, session, profile, {
          fullName: authResult.fullName || undefined,
          photoUrl: authResult.photoUrl,
        });
      } catch (apiErr: unknown) {
        if (!isMountedRef.current) return;
        if (
          apiErr instanceof ApiError &&
          apiErr.code === 'BIRTH_DATE_REQUIRED_FOR_NEW_OAUTH_ACCOUNT'
        ) {
          setPendingSocialResult(authResult);
          setSocialBirthDate('');
          setSocialBirthError(null);
          setSocialTokenExpired(false);
          setSocialNotice(null);
        } else {
          setErrorMessage(getFriendlySocialApiError(apiErr, provider));
          setSocialNotice(null);
        }
      }
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const msg =
        err instanceof Error
          ? err.message
          : `Não foi possível concluir o acesso com ${provider}.`;
      setErrorMessage(msg);
      setSocialNotice(null);
    } finally {
      if (isMountedRef.current) {
        setSocialSubmitting(null);
      }
    }
  };

  const handleReconnectSocialInModal = async () => {
    if (!pendingSocialResult || socialSubmitting) return;
    const provider = pendingSocialResult.provider;
    setSocialBirthError(null);
    setSocialSubmitting(provider);
    try {
      const refreshedAuth = await authenticateSocialViaBrowser(provider, 'login');
      if (!isMountedRef.current) return;
      setPendingSocialResult(refreshedAuth);
      setSocialTokenExpired(false);
      setSocialBirthError(null);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setSocialBirthError(
        err instanceof Error
          ? err.message
          : `Não foi possível reconectar com ${provider} agora. Tente novamente.`
      );
    } finally {
      if (isMountedRef.current) {
        setSocialSubmitting(null);
      }
    }
  };

  const handleConfirmSocialBirthDate = async () => {
    if (!pendingSocialResult || socialSubmitting) return;
    setSocialBirthError(null);

    const age = calculateAgeFromBrDate(socialBirthDate);
    if (age === null) {
      setSocialBirthError('Informe uma data válida no formato DD/MM/AAAA (ex: 15/05/1968).');
      return;
    }
    if (age < 50) {
      setSocialBirthError(
        'O BeyondTime é uma comunidade exclusiva para pessoas com 50 anos ou mais.'
      );
      return;
    }

    setSocialSubmitting(pendingSocialResult.provider);
    try {
      const isoDate = convertBrDateToIso(socialBirthDate);
      const session = await loginWithSocial(
        pendingSocialResult.idToken,
        isoDate,
        pendingSocialResult.provider
      );
      const profile = await fetchProfileOrNullIfNotFound(session);
      if (!isMountedRef.current) return;
      const completed = pendingSocialResult;
      const confirmedBrDate = socialBirthDate;
      setPendingSocialResult(null);
      setSocialBirthDate('');
      setSocialTokenExpired(false);
      onLoginSuccess(completed.email || session.email, session, profile, {
        fullName: completed.fullName || undefined,
        birthDate: confirmedBrDate,
        photoUrl: completed.photoUrl,
      });
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      if (err instanceof ApiError && err.code === 'INVALID_FIREBASE_TOKEN') {
        setSocialTokenExpired(true);
      }
      setSocialBirthError(getFriendlySocialApiError(err, pendingSocialResult.provider));
    } finally {
      if (isMountedRef.current) {
        setSocialSubmitting(null);
      }
    }
  };

  const handleSendRecovery = async () => {
    setErrorMessage(null);
    setRecoveryMessage(null);
    if (!contact.trim()) {
      setErrorMessage('Informe o e-mail cadastrado para enviarmos as instruções.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestPasswordReset(contact.trim());
      if (!isMountedRef.current) return;
      setRecoverySent(true);
      setRecoveryMessage(
        res.message ||
          `Instruções enviadas para ${contact.trim()}. Verifique sua caixa de entrada e a pasta de spam.`
      );
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível solicitar a recuperação de senha.';
      setErrorMessage(msg);
    } finally {
      if (isMountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleConfirmReset = async () => {
    setErrorMessage(null);
    if (!resetCode.trim()) {
      setErrorMessage('Informe o código de verificação recebido no e-mail.');
      return;
    }
    if (newPassword.trim().length < 8) {
      setErrorMessage('A nova senha precisa ter pelo menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMessage('As duas senhas ficaram diferentes. Vamos conferir com calma.');
      return;
    }

    setSubmitting(true);
    try {
      await confirmPasswordReset(
        contact.trim(),
        resetCode.trim(),
        newPassword,
        confirmNewPassword
      );
      if (!isMountedRef.current) return;
      setMode('login');
      setRecoverySent(false);
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPassword('');
      setSocialNotice('Senha alterada com sucesso. Agora você já pode entrar.');
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível redefinir sua senha. Confira o código digitado.';
      setErrorMessage(msg);
    } finally {
      if (isMountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleSupportEmail = () => {
    Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=Ajuda%20no%20Acesso%20BeyondTime`).catch(
      () => undefined
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: palette.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <OnboardingHeader
        onBack={mode === 'recover' ? () => { setMode('login'); setRecoverySent(false); setErrorMessage(null); } : onBack}
        backLabel={mode === 'recover' ? 'Voltar ao login' : 'Início'}
        showThemeToggle
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.logoWrap}>
          <BeyondTimeLogo symbolSize={44} wordmarkSize={24} />
        </View>

        {mode === 'login' ? (
          <View style={styles.form}>
            <Text style={[styles.title, { color: palette.textPrimary, fontSize: fs(26) }]}>
              Que bom ver você de volta
            </Text>
            <Text style={[styles.subtitle, { color: palette.textSecondary, fontSize: fs(16) }]}>
              Entre com seus dados para continuar suas conversas com tranquilidade.
            </Text>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: palette.textPrimary, fontSize: fs(16) }]}>
                Seu e-mail ou telefone
              </Text>
              <TextInput
                value={contact}
                onChangeText={(text) => {
                  setContact(text);
                  setErrorMessage(null);
                }}
                placeholder="Ex: marlene@email.com"
                placeholderTextColor={palette.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Seu e-mail ou telefone"
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                    color: palette.textPrimary,
                    fontSize: fs(16),
                  },
                ]}
              />
            </View>

            <PasswordInput
              label="Sua senha"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                setErrorMessage(null);
              }}
              placeholder="Digite sua senha"
            />

            <TouchableOpacity
              onPress={() => {
                setErrorMessage(null);
                setRecoverySent(false);
                setMode('recover');
              }}
              accessibilityRole="button"
              accessibilityLabel="Esqueci minha senha"
              style={styles.forgotLink}
            >
              <LockIcon size={16} color={palette.primaryText} />
              <Text style={[styles.forgotText, { color: palette.primaryText, fontSize: fs(15) }]}>
                Esqueci minha senha
              </Text>
            </TouchableOpacity>

            {errorMessage ? (
              <View
                style={[
                  styles.errorBox,
                  { backgroundColor: palette.errorBg, borderColor: palette.errorText },
                ]}
              >
                <Text style={[styles.errorText, { color: palette.errorText, fontSize: fs(15) }]}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {socialNotice ? (
              <View
                style={[
                  styles.errorBox,
                  { backgroundColor: palette.primarySoft, borderColor: palette.borderStrong },
                ]}
              >
                <Text style={[styles.errorText, { color: palette.textPrimary, fontSize: fs(15) }]}>
                  {socialNotice}
                </Text>
              </View>
            ) : null}

            <AccessibleButton
              label="Entrar na minha conta"
              variant="primary"
              loading={submitting}
              onPress={handleSubmitLogin}
              iconLeft={<LogInIcon size={20} color={palette.textOnPrimary} />}
            />

            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
              <Text style={[styles.dividerText, { color: palette.textMuted, fontSize: fs(14) }]}>
                ou entre com
              </Text>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
            </View>

            <View style={styles.socialGroup}>
              <AccessibleButton
                label={socialSubmitting === 'Google' ? 'Conectando Google...' : 'Entrar com Google'}
                variant="outline"
                loading={socialSubmitting === 'Google'}
                disabled={submitting || socialSubmitting !== null}
                onPress={() => void handleSocialLogin('Google')}
                iconLeft={<GoogleIcon size={22} />}
              />
              <AccessibleButton
                label={
                  socialSubmitting === 'Facebook'
                    ? 'Conectando Facebook...'
                    : 'Entrar com Facebook'
                }
                variant="outline"
                loading={socialSubmitting === 'Facebook'}
                disabled={submitting || socialSubmitting !== null}
                onPress={() => void handleSocialLogin('Facebook')}
                iconLeft={<FacebookIcon size={22} />}
              />
            </View>

            <View style={styles.registerPrompt}>
              <Text style={[styles.promptText, { color: palette.textSecondary, fontSize: fs(16) }]}>
                Ainda não tem conta?
              </Text>
              <AccessibleButton
                label="Criar minha conta"
                variant="secondary"
                onPress={onGoToRegister}
                iconLeft={<UserPlusIcon size={20} color={palette.primaryText} />}
              />
            </View>
          </View>
        ) : (
          <View style={styles.form}>
            <Text style={[styles.title, { color: palette.textPrimary, fontSize: fs(26) }]}>
              Recuperar senha
            </Text>
            <Text style={[styles.subtitle, { color: palette.textSecondary, fontSize: fs(16) }]}>
              Digite o e-mail ou telefone usado no seu cadastro. Vamos enviar um código
              para você criar uma nova senha com segurança.
            </Text>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: palette.textPrimary, fontSize: fs(16) }]}>
                E-mail ou telefone cadastrado
              </Text>
              <TextInput
                value={contact}
                onChangeText={(text) => {
                  setContact(text);
                  setErrorMessage(null);
                }}
                placeholder="Ex: marlene@email.com"
                placeholderTextColor={palette.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                    color: palette.textPrimary,
                    fontSize: fs(16),
                  },
                ]}
              />
            </View>

            {errorMessage ? (
              <View
                style={[
                  styles.errorBox,
                  { backgroundColor: palette.errorBg, borderColor: palette.errorText },
                ]}
              >
                <Text style={[styles.errorText, { color: palette.errorText, fontSize: fs(15) }]}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {recoverySent ? (
              <View style={styles.form}>
                <View
                  style={[
                    styles.successBox,
                    { backgroundColor: palette.verifiedBg, borderColor: palette.verifiedText },
                  ]}
                >
                  <Text style={[styles.successText, { color: palette.verifiedText, fontSize: fs(15) }]}>
                    {recoveryMessage ||
                      `Instruções enviadas para ${contact}. Verifique sua caixa de entrada e a pasta de spam.`}
                  </Text>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={[styles.label, { color: palette.textPrimary, fontSize: fs(16) }]}>
                    Código recebido
                  </Text>
                  <TextInput
                    value={resetCode}
                    onChangeText={(text) => {
                      setResetCode(text);
                      setErrorMessage(null);
                    }}
                    placeholder="Digite o código"
                    placeholderTextColor={palette.textMuted}
                    autoCapitalize="none"
                    style={[
                      styles.input,
                      {
                        backgroundColor: palette.surface,
                        borderColor: palette.border,
                        color: palette.textPrimary,
                        fontSize: fs(16),
                      },
                    ]}
                  />
                </View>

                <PasswordInput
                  label="Nova senha"
                  value={newPassword}
                  onChangeText={(text) => {
                    setNewPassword(text);
                    setErrorMessage(null);
                  }}
                  placeholder="Mínimo 8 caracteres"
                />

                <PasswordInput
                  label="Confirmar nova senha"
                  value={confirmNewPassword}
                  onChangeText={(text) => {
                    setConfirmNewPassword(text);
                    setErrorMessage(null);
                  }}
                  placeholder="Repita sua nova senha"
                />

                <AccessibleButton
                  label="Confirmar nova senha"
                  variant="primary"
                  loading={submitting}
                  onPress={handleConfirmReset}
                  iconLeft={<LockIcon size={20} color={palette.textOnPrimary} />}
                />
              </View>
            ) : (
              <AccessibleButton
                label="Enviar instruções de recuperação"
                variant="primary"
                loading={submitting}
                onPress={handleSendRecovery}
                iconLeft={<MailIcon size={20} color={palette.textOnPrimary} />}
              />
            )}

            <TouchableOpacity
              onPress={() => {
                setMode('login');
                setRecoverySent(false);
                setErrorMessage(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Voltar ao login"
              style={styles.cleanBackLoginBtn}
            >
              <Text
                style={[
                  styles.cleanBackLoginText,
                  { color: palette.primaryText, fontSize: fs(16) },
                ]}
              >
                Voltar ao login
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          onPress={handleSupportEmail}
          accessibilityRole="link"
          style={styles.supportRow}
        >
          <MailIcon size={18} color={palette.primaryText} />
          <Text style={[styles.supportText, { color: palette.textSecondary, fontSize: fs(14) }]}>
            Dúvidas no acesso?{' '}
            <Text style={{ color: palette.primaryText, fontWeight: '700', textDecorationLine: 'underline' }}>
              {SUPPORT_EMAIL}
            </Text>
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={pendingSocialResult !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!socialSubmitting) {
            setPendingSocialResult(null);
            setSocialBirthError(null);
            setSocialTokenExpired(false);
          }
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <ScrollView
            contentContainerStyle={styles.modalScrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View
              style={[
                styles.modalCard,
                { backgroundColor: palette.surface, borderColor: palette.borderStrong },
              ]}
            >
              <Text style={[styles.modalTitle, { color: palette.textPrimary, fontSize: fs(22) }]}>
                Confirme sua idade (50+)
              </Text>
              <Text
                style={[styles.modalSubtitle, { color: palette.textSecondary, fontSize: fs(15) }]}
              >
                Sua conta {pendingSocialResult?.provider} foi validada! Para concluir o primeiro
                acesso no BeyondTime, informe sua data de nascimento:
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: palette.textPrimary, fontSize: fs(16) }]}>
                  Data de nascimento
                </Text>
                <TextInput
                  value={socialBirthDate}
                  onChangeText={(text) => {
                    setSocialBirthDate(formatBrBirthDate(text));
                    setSocialBirthError(null);
                  }}
                  placeholder="DD/MM/AAAA (ex: 15/05/1968)"
                  placeholderTextColor={palette.textMuted}
                  keyboardType="numeric"
                  maxLength={10}
                  accessibilityLabel="Data de nascimento"
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.background,
                      borderColor: palette.border,
                      color: palette.textPrimary,
                      fontSize: fs(16),
                    },
                  ]}
                />
              </View>

              {socialBirthError ? (
                <View
                  style={[
                    styles.errorBox,
                    { backgroundColor: palette.errorBg, borderColor: palette.errorText },
                  ]}
                >
                  <Text style={[styles.errorText, { color: palette.errorText, fontSize: fs(14) }]}>
                    {socialBirthError}
                  </Text>
                </View>
              ) : null}

              <View style={styles.modalActions}>
                {socialTokenExpired && pendingSocialResult ? (
                  <AccessibleButton
                    label={`Reconectar com ${pendingSocialResult.provider}`}
                    variant="secondary"
                    loading={socialSubmitting !== null}
                    onPress={() => void handleReconnectSocialInModal()}
                  />
                ) : null}
                <AccessibleButton
                  label="Confirmar e continuar"
                  variant="primary"
                  loading={socialSubmitting !== null}
                  disabled={socialTokenExpired}
                  onPress={() => void handleConfirmSocialBirthDate()}
                />
                <AccessibleButton
                  label="Cancelar"
                  variant="outline"
                  disabled={socialSubmitting !== null}
                  onPress={() => {
                    setPendingSocialResult(null);
                    setSocialBirthError(null);
                    setSocialTokenExpired(false);
                  }}
                />
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 36,
    gap: 18,
  },
  logoWrap: {
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  form: {
    gap: 16,
  },
  title: {
    fontWeight: '700',
    lineHeight: 34,
  },
  subtitle: {
    lineHeight: 24,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontWeight: '700',
  },
  input: {
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  forgotLink: {
    minHeight: TOUCH_TARGET_MIN,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  forgotText: {
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  errorBox: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 14,
  },
  errorText: {
    fontWeight: '600',
    lineHeight: 22,
  },
  successBox: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 14,
  },
  successText: {
    fontWeight: '600',
    lineHeight: 22,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 4,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontWeight: '600',
  },
  socialGroup: {
    gap: 10,
  },
  registerPrompt: {
    marginTop: 8,
    gap: 10,
  },
  promptText: {
    textAlign: 'center',
    fontWeight: '600',
  },
  cleanBackLoginBtn: {
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cleanBackLoginText: {
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  supportRow: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
    flexWrap: 'wrap',
  },
  supportText: {
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
  },
  modalScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 22,
    gap: 14,
  },
  modalTitle: {
    fontWeight: '700',
  },
  modalSubtitle: {
    lineHeight: 22,
  },
  modalActions: {
    gap: 10,
    marginTop: 4,
  },
});
