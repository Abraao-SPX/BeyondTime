import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccessibleButton } from '../components/AccessibleButton';
import {
  ArrowRightIcon,
  CameraIcon,
  CheckIcon,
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

  const displayName = firstName && firstName.trim() ? firstName.trim() : null;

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
        {/* INTRODUÇÃO — VERIFICAÇÃO FACIAL OBRIGATÓRIA RF-11 */}
        {stage === 'intro' && (
          <View style={styles.stageBlock}>
            {mandatory && (
              <View
                style={[
                  styles.mandatoryBadge,
                  { backgroundColor: palette.primarySoft, borderColor: palette.primary },
                ]}
              >
                <ShieldCheckIcon size={16} color={palette.primaryText} />
                <Text
                  style={[
                    styles.mandatoryBadgeText,
                    { color: palette.primaryText, fontSize: fs(13) },
                  ]}
                >
                  Etapa obrigatória de segurança
                </Text>
              </View>
            )}

            <Text style={[styles.title, { color: palette.textPrimary, fontSize: fs(26) }]}>
              {isAlreadyEnrolled ? (
                <>
                  {displayName ? `Olá de volta, ${displayName}! ` : 'Olá de volta! '}
                  Confirme seu <Text style={{ color: palette.primaryText }}>rosto</Text> para entrar
                </>
              ) : (
                <>
                  Vamos confirmar que é <Text style={{ color: palette.primaryText }}>você</Text>
                </>
              )}
            </Text>

            <Text style={[styles.subtitle, { color: palette.textSecondary, fontSize: fs(16) }]}>
              {isAlreadyEnrolled
                ? 'Por segurança contra golpes e acessos indevidos, faça uma rápida confirmação pela câmera frontal para liberar sua conta.'
                : 'Para proteger toda a comunidade 50+, faça uma rápida verificação pela câmera frontal para receber seu Selo de Verificado 50+ e entrar.'}
            </Text>

            <View
              style={[
                styles.ovalPreviewBox,
                { backgroundColor: palette.cameraPreviewBg, borderColor: palette.border },
              ]}
            >
              <View style={[styles.dashedOval, { borderColor: palette.textOnPrimary }]} />
              <View style={[styles.ovalHintPill, { backgroundColor: palette.surface }]}>
                <Text style={[styles.ovalHintText, { color: palette.textPrimary, fontSize: fs(14) }]}>
                  Olhe para a câmera com boa luz
                </Text>
              </View>
            </View>

            <View style={styles.tipsList}>
              <Text style={[styles.tipItem, { color: palette.textSecondary, fontSize: fs(15) }]}>
                ✓ Fique de frente e sem óculos escuros ou chapéu.
              </Text>
              <Text style={[styles.tipItem, { color: palette.textSecondary, fontSize: fs(15) }]}>
                ✓ A tela vai piscar cores suaves por poucos segundos — nada aparece no seu perfil.
              </Text>
            </View>

            <View style={styles.actions}>
              <AccessibleButton
                label={isAlreadyEnrolled ? 'Confirmar meu rosto' : 'Iniciar verificação facial'}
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
            <View
              style={[
                styles.successCircle,
                { backgroundColor: palette.verifiedBg, borderColor: palette.verifiedText },
              ]}
            >
              <CheckIcon size={38} color={palette.verifiedText} />
            </View>

            <Text
              style={[
                styles.title,
                styles.centered,
                { color: palette.textPrimary, fontSize: fs(26) },
              ]}
            >
              {isAlreadyEnrolled ? (
                <>
                  Identidade <Text style={{ color: palette.verifiedText }}>confirmada</Text> com
                  sucesso!
                </>
              ) : (
                <>
                  Tudo certo, seu perfil está{' '}
                  <Text style={{ color: palette.verifiedText }}>verificado</Text>.
                </>
              )}
            </Text>

            <View
              style={[
                styles.verifiedSummaryCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <View style={[styles.verifiedTag, { backgroundColor: palette.verifiedBg }]}>
                <ShieldCheckIcon size={18} color={palette.verifiedText} />
                <Text
                  style={[
                    styles.verifiedTagText,
                    { color: palette.verifiedText, fontSize: fs(14) },
                  ]}
                >
                  Selo de Verificado 50+
                </Text>
              </View>

              <Text
                style={[
                  styles.summaryDesc,
                  { color: palette.textSecondary, fontSize: fs(16) },
                ]}
              >
                {isAlreadyEnrolled
                  ? 'Seu acesso está protegido. Agora você pode continuar suas conversas com tranquilidade.'
                  : 'Agora as outras pessoas sabem que você é real. Isso traz mais tranquilidade para cada conversa.'}
              </Text>
            </View>

            <Text
              style={[
                styles.calmFooterText,
                { color: palette.textSecondary, fontSize: fs(15) },
              ]}
            >
              Tudo pronto para continuar no seu ritmo.
            </Text>

            <View style={styles.actionsFullWidth}>
              <AccessibleButton
                label={isAlreadyEnrolled ? 'Entrar no BeyondTime' : 'Começar a conhecer pessoas'}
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
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 32,
  },
  stageBlock: {
    gap: 18,
  },
  mandatoryBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  mandatoryBadgeText: {
    fontWeight: '700',
  },
  title: {
    fontWeight: '700',
    lineHeight: 34,
  },
  centered: {
    textAlign: 'center',
  },
  subtitle: {
    lineHeight: 24,
  },
  ovalPreviewBox: {
    height: 230,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 16,
  },
  dashedOval: {
    width: 116,
    height: 148,
    borderRadius: 60,
    borderWidth: 2,
    borderStyle: 'dashed',
  },
  ovalHintPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  ovalHintText: {
    fontWeight: '700',
  },
  tipsList: {
    gap: 8,
  },
  tipItem: {
    lineHeight: 22,
  },
  actions: {
    gap: 12,
    marginTop: 6,
  },
  completedBlock: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 20,
    paddingVertical: 20,
  },
  successCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifiedSummaryCard: {
    width: '100%',
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 18,
    gap: 12,
    alignItems: 'flex-start',
  },
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  verifiedTagText: {
    fontWeight: '700',
  },
  summaryDesc: {
    lineHeight: 24,
  },
  calmFooterText: {
    textAlign: 'center',
    lineHeight: 22,
  },
  actionsFullWidth: {
    width: '100%',
    marginTop: 8,
  },
});
