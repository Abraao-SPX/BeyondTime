import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccessibleButton } from '../components/AccessibleButton';
import { BeyondTimeSymbol } from '../components/BeyondTimeLogo';
import {
  ArrowRightIcon,
  CameraIcon,
  ShieldCheckIcon,
} from '../components/Icons';
import { OnboardingHeader } from '../components/OnboardingHeader';
import { useTheme } from '../theme/ThemeContext';
import {
  fetchMyBiometricEnrollmentStatus,
  type AuthSession,
} from '../services/authService';
import FaceCaptureScreen from './FaceCaptureScreen';

interface FacialVerificationFlowScreenProps {
  session?: AuthSession | null;
  firstName?: string;
  /** Quando true (pós-cadastro ou pós-login), bloqueia entrada na Home até aprovar RF-11 (sem botão de pular). */
  mandatory?: boolean;
  /** Dica inicial se o perfil já possui Selo de Verificado 50+ cadastrado. */
  initialEnrolled?: boolean;
  /** Disponível apenas no fluxo opcional (ex.: refazer biometria dentro de Meu Perfil). */
  onBack?: () => void;
  /** Saída segura quando a verificação é obrigatória (volta para a tela inicial encerrando a sessão). */
  onLogout?: () => void;
  onVerificationComplete: (selfieUri: string | null) => void;
}

type FacialStage = 'intro' | 'camera' | 'completed';

/**
 * RF-11 — Fluxo Oficial de Verificação Facial Biométrica no Mobile (alinhado 100% ao Site):
 * - Consulta automaticamente no backend Java se o usuário já tem biometria cadastrada
 *   (sem nunca exibir escolha manual entre "Cadastrar" e "Reconhecer").
 * - No fluxo obrigatório (pós-cadastro e pós-login), não há botão de pular ("Fazer isso mais tarde").
 * - Ao tocar no botão principal, abre direto a câmera limpa com contagem regressiva 3s e flashes ΔRGB.
 */
export function FacialVerificationFlowScreen({
  session,
  firstName,
  mandatory = true,
  initialEnrolled = false,
  onBack,
  onLogout,
  onVerificationComplete,
}: FacialVerificationFlowScreenProps) {
  const { palette, fs } = useTheme();
  const insets = useSafeAreaInsets();

  const [stage, setStage] = useState<FacialStage>('intro');
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const [isAlreadyEnrolled, setIsAlreadyEnrolled] = useState<boolean>(initialEnrolled);

  useEffect(() => {
    setIsAlreadyEnrolled(initialEnrolled);
  }, [initialEnrolled]);

  // Consulta silenciosa via backend Java (/api/v1/profiles/me/biometrics/enrollment-status)
  useEffect(() => {
    let cancelled = false;
    if (!session?.accessToken) return;
    fetchMyBiometricEnrollmentStatus(session)
      .then((enrolled) => {
        if (!cancelled) {
          setIsAlreadyEnrolled(enrolled);
        }
      })
      .catch(() => {
        // Mantém estado inicial caso a consulta auxiliar falhe; o backend sempre decide no submit-video
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  if (stage === 'camera') {
    return (
      <FaceCaptureScreen
        session={session}
        isAlreadyEnrolled={isAlreadyEnrolled}
        onCancel={() => setStage('intro')}
        onVerified={(photoUri) => {
          setCapturedUri(photoUri);
          setStage('completed');
        }}
      />
    );
  }

  const rawName = firstName && firstName.trim() ? firstName.trim() : null;
  const displayName = rawName && rawName.toLowerCase() !== 'usuário' ? rawName : null;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: palette.background,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      {stage === 'intro' && !mandatory && onBack ? (
        <OnboardingHeader onBack={onBack} backLabel="Voltar" />
      ) : (
        <View style={styles.topSpacer} />
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* INTRODUÇÃO — VERIFICAÇÃO FACIAL ACOLHEDORA RF-11 */}
        {stage === 'intro' && (
          <View style={styles.stageBlock}>
            <View style={styles.brandRow}>
              <BeyondTimeSymbol size={42} />
              <Text style={[styles.eyebrow, { color: palette.primaryText, fontSize: fs(13) }]}>
                COMUNIDADE REAL 50+
              </Text>
            </View>

            <Text style={[styles.title, { color: palette.textPrimary, fontSize: fs(27) }]}>
              {isAlreadyEnrolled ? (
                <>
                  {displayName ? `Olá de volta, ${displayName}! ` : 'Olá de volta! '}
                  Vamos confirmar seu <Text style={{ color: palette.primaryText }}>rosto</Text>
                </>
              ) : (
                <>
                  {displayName ? `Olá, ${displayName}! ` : 'Olá! '}
                  Vamos confirmar que é <Text style={{ color: palette.primaryText }}>você</Text>
                </>
              )}
            </Text>

            <Text style={[styles.subtitle, { color: palette.textSecondary, fontSize: fs(16) }]}>
              {isAlreadyEnrolled
                ? 'É uma checagem rápida na câmera frontal para manter sua conta segura só com você.'
                : 'Assim garantimos que só pessoas reais fazem parte do BeyondTime e liberamos seu Selo de Verificado 50+.'}
            </Text>

            <View
              style={[
                styles.prepBox,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  borderLeftColor: palette.primary,
                },
              ]}
            >
              <Text style={[styles.prepTitle, { color: palette.textPrimary, fontSize: fs(15) }]}>
                Como funciona em menos de cinco segundos
              </Text>
              <View style={styles.stepsStack}>
                {[
                  'Escolha um lugar claro, com luz de frente para o rosto e sem brilho forte atrás de você.',
                  'Encaixe o rosto na moldura sem óculos escuros ou chapéu e toque em Começar.',
                  'A tela pisca algumas cores e tudo se confirma sozinho — nada fica salvo no celular.',
                ].map((stepText, index) => (
                  <View key={stepText} style={styles.stepRow}>
                    <View
                      style={[
                        styles.stepNumBadge,
                        { backgroundColor: palette.primarySoft, borderColor: palette.border },
                      ]}
                    >
                      <Text
                        style={[styles.stepNumText, { color: palette.primaryText, fontSize: fs(13) }]}
                      >
                        {index + 1}
                      </Text>
                    </View>
                    <Text
                      style={[styles.stepText, { color: palette.textSecondary, fontSize: fs(15) }]}
                    >
                      {stepText}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.actions}>
              <AccessibleButton
                label={isAlreadyEnrolled ? 'Confirmar meu rosto' : 'Abrir câmera'}
                variant="primary"
                onPress={() => setStage('camera')}
                iconLeft={<CameraIcon size={20} color={palette.textOnPrimary} />}
              />

              {mandatory && onLogout && (
                <AccessibleButton
                  label="Sair da conta"
                  variant="outline"
                  onPress={onLogout}
                />
              )}
            </View>
          </View>
        )}

        {/* VERIFICAÇÃO CONCLUÍDA */}
        {stage === 'completed' && (
          <View style={styles.completedBlock}>
            <BeyondTimeSymbol size={48} />

            <View
              style={[
                styles.verifiedBanner,
                { backgroundColor: palette.verifiedBg, borderColor: palette.verifiedText },
              ]}
            >
              <ShieldCheckIcon size={20} color={palette.verifiedText} />
              <Text
                style={[
                  styles.verifiedBannerText,
                  { color: palette.verifiedText, fontSize: fs(14) },
                ]}
              >
                Selo de Verificado 50+ ativo
              </Text>
            </View>

            <Text style={[styles.title, { color: palette.textPrimary, fontSize: fs(27) }]}>
              {isAlreadyEnrolled ? (
                <>
                  {displayName ? `Que bom ver você, ${displayName}! ` : 'Que bom ver você! '}
                  Sua identidade foi <Text style={{ color: palette.verifiedText }}>confirmada</Text>.
                </>
              ) : (
                <>
                  {displayName ? `Tudo certo, ${displayName}! ` : 'Tudo certo! '}
                  Seu perfil está <Text style={{ color: palette.verifiedText }}>verificado</Text>.
                </>
              )}
            </Text>

            <Text style={[styles.subtitle, { color: palette.textSecondary, fontSize: fs(16) }]}>
              {isAlreadyEnrolled
                ? 'Sua conta está liberada e protegida. Pode retomar suas conversas no seu ritmo.'
                : 'Agora as pessoas sabem que estão falando com alguém de verdade. Aproveite suas conversas com tranquilidade.'}
            </Text>

            <View style={styles.actionsFullWidth}>
              <AccessibleButton
                label={isAlreadyEnrolled ? 'Entrar no BeyondTime' : 'Conhecer pessoas'}
                variant="primary"
                onPress={() => onVerificationComplete(capturedUri)}
                iconRight={<ArrowRightIcon size={20} color={palette.textOnPrimary} />}
              />
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topSpacer: {
    height: 24,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 32,
  },
  stageBlock: {
    gap: 18,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  eyebrow: {
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  title: {
    fontWeight: '700',
    lineHeight: 35,
  },
  subtitle: {
    lineHeight: 24,
  },
  prepBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderLeftWidth: 4,
    padding: 18,
    gap: 12,
  },
  prepTitle: {
    fontWeight: '700',
  },
  stepsStack: {
    gap: 12,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  stepNumBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumText: {
    fontWeight: '700',
  },
  stepText: {
    flex: 1,
    lineHeight: 22,
  },
  actions: {
    gap: 12,
    marginTop: 6,
  },
  completedBlock: {
    gap: 20,
    paddingVertical: 16,
  },
  verifiedBanner: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  verifiedBannerText: {
    fontWeight: '700',
  },
  actionsFullWidth: {
    width: '100%',
    marginTop: 8,
  },
});
