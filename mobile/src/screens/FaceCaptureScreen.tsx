/**
 * RF-11 — Captura Biométrica Facial com Prova de Vida (Mobile Oficial BeyondTime)
 *
 * Experiência alinhada 100% à tela moderna do site (MobileFacialHandoffPage.tsx):
 *   1. Abre diretamente a câmera frontal dentro da moldura oval no tema oficial BeyondTime (RF-09)
 *      — sem telas intermediárias técnicas, sem botões manuais de "Cadastrar / Verificar"
 *      e sem exigir permissão de microfone (gravação sempre em mute).
 *   2. Ao tocar em "Começar" (ou no oval), executa contagem regressiva limpa de 3 segundos (3, 2, 1).
 *   3. Durante a contagem e os flashes de cor (ΔRGB), oculta todos os cartões/textos/botões e
 *      ilumina a tela inteira com as cores puras do desafio (/biometrics/challenge), reduzindo
 *      suavemente o oval para maximizar a luz refletida no rosto.
 *   4. Envia o vídeo exclusivamente pelo backend Java autenticado
 *      (POST /api/v1/profiles/me/biometrics/submit-video), que decide automaticamente entre
 *      cadastro inicial (/register) ou reconhecimento 1:1 (/verify) e concede o Selo 50+.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccessibleButton } from '../components/AccessibleButton';
import { CameraIcon, RefreshIcon, ShieldCheckIcon } from '../components/Icons';
import { OnboardingHeader } from '../components/OnboardingHeader';
import { BIOMETRIA_API_URL } from '../config/env';
import {
  submitMyBiometricVideo,
  type AuthSession,
  type VerifyBiometricsResponse,
} from '../services/authService';
import { useTheme } from '../theme/ThemeContext';
import {
  awaitRecordingWithFallbackStop,
  computeBiometricRecordingPlan,
} from '../utils/biometricRecordingPlan';

const CHALLENGE_TIMEOUT_MS = 15000;

const COLOR_MAP: Record<string, string> = {
  VERMELHO: '#FF0000',
  AZUL: '#0000FF',
  VERDE: '#00FF00',
};

type CaptureStage = 'ready' | 'countdown' | 'recording' | 'processing' | 'error';

interface ChallengeResponse {
  session_token: string;
  colors: string[];
  flash_duration_ms: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchChallenge(biometricsBaseUrl: string): Promise<ChallengeResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHALLENGE_TIMEOUT_MS);
  try {
    const res = await fetch(`${biometricsBaseUrl}/challenge`, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Serviço de biometria indisponível no momento (HTTP ${res.status}).`);
    }
    return (await res.json()) as ChallengeResponse;
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('O servidor demorou para responder. Verifique sua internet e tente novamente.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export interface FaceCaptureScreenProps {
  session?: AuthSession | null;
  isAlreadyEnrolled?: boolean;
  onCancel?: () => void;
  onVerified?: (photoUri: string, result: VerifyBiometricsResponse) => void;
}

export default function FaceCaptureScreen({
  session,
  isAlreadyEnrolled = false,
  onCancel,
  onVerified,
}: FaceCaptureScreenProps = {}) {
  const { palette, isDark, fs } = useTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [cameraPermission, requestCameraPermission, getCameraPermissions] = useCameraPermissions();

  const cameraRef = useRef<CameraView>(null);
  const isMountedRef = useRef(true);
  const sequenceLockRef = useRef(false);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [stage, setStage] = useState<CaptureStage>('ready');
  const [cameraReady, setCameraReady] = useState(false);
  const [finalizingCapture, setFinalizingCapture] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flashColor, setFlashColor] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clearCountdownTimer = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const handleCameraReady = useCallback(() => {
    setCameraReady(true);
  }, []);

  const handleCameraMountError = useCallback(() => {
    clearCountdownTimer();
    sequenceLockRef.current = false;
    setFinalizingCapture(false);
    setFlashColor(null);
    setCountdown(null);
    setErrorMessage(
      'Não foi possível iniciar a câmera frontal neste aparelho. Feche outros aplicativos que estejam usando a câmera e tente novamente.'
    );
    setStage('error');
  }, [clearCountdownTimer]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearCountdownTimer();
    };
  }, [clearCountdownTimer]);

  // Solicita permissão apenas da câmera (gravação sempre em mute — não exige microfone)
  useEffect(() => {
    if (cameraPermission && !cameraPermission.granted && cameraPermission.canAskAgain) {
      void requestCameraPermission();
    }
  }, [cameraPermission, requestCameraPermission]);

  // Revalida automaticamente a permissão ao voltar das Configurações do aparelho (Android/iOS)
  useEffect(() => {
    if (cameraPermission?.granted) return;
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void getCameraPermissions();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [cameraPermission?.granted, getCameraPermissions]);

  const executeRecordingSequence = useCallback(async () => {
    if (!isMountedRef.current) return;

    if (!session?.accessToken) {
      sequenceLockRef.current = false;
      setFinalizingCapture(false);
      setErrorMessage('Sua sessão expirou. Volte e faça login novamente para validar seu rosto.');
      setStage('error');
      return;
    }

    if (Platform.OS === 'web') {
      sequenceLockRef.current = false;
      setFinalizingCapture(false);
      setErrorMessage('A gravação de vídeo biométrica requer o aplicativo no Android ou iOS.');
      setStage('error');
      return;
    }

    if (!cameraRef.current) {
      sequenceLockRef.current = false;
      setFinalizingCapture(false);
      setErrorMessage('A câmera não está pronta ainda. Aguarde um instante e tente novamente.');
      setStage('error');
      return;
    }

    setStage('recording');
    setFinalizingCapture(false);
    setCountdown(null);
    setErrorMessage(null);

    try {
      const biometricsBaseUrl = BIOMETRIA_API_URL.trim().replace(/\/+$/, '');
      const challenge = await fetchChallenge(biometricsBaseUrl);
      if (!isMountedRef.current) return;

      const plan = computeBiometricRecordingPlan(
        challenge.colors.length,
        challenge.flash_duration_ms
      );

      // Baseline escuro inicial + flashes lentos sincronizados com validar_reflexo_delta_rgb
      setFlashColor('#000000');
      const recordPromise = cameraRef.current.recordAsync({
        maxDuration: plan.maxDurationSeconds,
      });
      await sleep(plan.baselineMs);
      if (!isMountedRef.current) {
        try {
          cameraRef.current?.stopRecording();
        } catch {
          // Silencia erro caso o gravador nativo já tenha encerrado durante desmontagem.
        }
        return;
      }

      for (const color of challenge.colors) {
        if (!isMountedRef.current) {
          try {
            cameraRef.current?.stopRecording();
          } catch {
            // Silencia erro caso o gravador nativo já tenha encerrado durante desmontagem.
          }
          return;
        }
        setFlashColor(COLOR_MAP[color] || '#FFFFFF');
        await sleep(plan.flashDurationMs);
      }

      setFlashColor('#000000');
      await sleep(plan.tailMs);

      setFinalizingCapture(true);
      setFlashColor(null);

      const video = await awaitRecordingWithFallbackStop({
        recordPromise,
        stopRecording: () => {
          cameraRef.current?.stopRecording();
        },
        timeoutMs: plan.finalizeTimeoutMs,
      });

      setFinalizingCapture(false);
      await sleep(250); // tempo para o SO finalizar a escrita do arquivo MP4

      if (!isMountedRef.current) return;
      if (!video?.uri) {
        throw new Error('Não foi possível capturar o vídeo pela câmera. Tente novamente.');
      }

      setStage('processing');
      const grantedBadge = await submitMyBiometricVideo(session, {
        videoUri: video.uri,
        expectedColors: challenge.colors.join(','),
        sessionToken: challenge.session_token,
      });

      if (!isMountedRef.current) return;

      if (!grantedBadge.verifiedBadge50plus) {
        throw new Error(
          grantedBadge.message ||
            'Não foi possível confirmar sua prova de vida. Fique de frente para a tela em um local bem iluminado e tente novamente.'
        );
      }

      sequenceLockRef.current = false;
      onVerified?.(video.uri, grantedBadge);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setFinalizingCapture(false);
      setFlashColor(null);
      setCountdown(null);
      sequenceLockRef.current = false;
      const raw = err instanceof Error ? err.message : '';
      const friendly =
        raw && !raw.includes('Network request failed')
          ? raw
          : 'Não foi possível concluir a verificação agora. Confira sua conexão com a internet e tente novamente.';
      setErrorMessage(friendly);
      setStage('error');
    }
  }, [onVerified, session]);

  const startCountdownAndCapture = useCallback(() => {
    if (sequenceLockRef.current || !cameraReady) return;
    sequenceLockRef.current = true;

    clearCountdownTimer();
    setFinalizingCapture(false);
    setErrorMessage(null);
    setFlashColor(null);
    setCountdown(3);
    setStage('countdown');

    let remaining = 3;
    countdownTimerRef.current = setInterval(() => {
      remaining -= 1;
      if (!isMountedRef.current) {
        clearCountdownTimer();
        return;
      }
      if (remaining > 0) {
        setCountdown(remaining);
      } else {
        clearCountdownTimer();
        setCountdown(null);
        void executeRecordingSequence();
      }
    }, 1000);
  }, [cameraReady, clearCountdownTimer, executeRecordingSequence]);

  const handleRetry = useCallback(() => {
    clearCountdownTimer();
    sequenceLockRef.current = false;
    setFinalizingCapture(false);
    setFlashColor(null);
    setCountdown(null);
    setErrorMessage(null);
    setCameraReady(false);
    setStage('ready');
  }, [clearCountdownTimer]);

  const handleCancel = useCallback(() => {
    clearCountdownTimer();
    sequenceLockRef.current = false;
    setFinalizingCapture(false);
    setFlashColor(null);
    setCountdown(null);
    onCancel?.();
  }, [clearCountdownTimer, onCancel]);

  // ---------------------------------------------------------------- Carregando permissão
  if (!cameraPermission) {
    return (
      <View style={[styles.centeredScreen, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  // ---------------------------------------------------------------- Permissão de câmera negada
  if (!cameraPermission.granted) {
    const isPermissionBlocked = cameraPermission.canAskAgain === false;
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
        {onCancel ? (
          <OnboardingHeader onBack={handleCancel} backLabel="Voltar" />
        ) : (
          <View style={styles.topSpacer} />
        )}
        <View style={styles.permissionContent}>
          <View
            style={[
              styles.permissionIconCircle,
              { backgroundColor: palette.primarySoft, borderColor: palette.border },
            ]}
          >
            <CameraIcon size={34} color={palette.primaryText} />
          </View>
          <Text style={[styles.title, { color: palette.textPrimary, fontSize: fs(24) }]}>
            {isPermissionBlocked
              ? 'Libere a câmera nas configurações'
              : 'Precisamos da sua câmera'}
          </Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary, fontSize: fs(16) }]}>
            {isPermissionBlocked
              ? 'A permissão da câmera foi bloqueada neste celular. Como o reconhecimento facial é obrigatório para sua segurança, toque no botão abaixo para abrir as configurações do aparelho e ativar a câmera do BeyondTime.'
              : 'A câmera frontal grava um vídeo curto de 3 segundos apenas para confirmar que é você mesmo. O vídeo não fica salvo no celular nem aparece no seu perfil.'}
          </Text>
          <View style={styles.actionsFullWidth}>
            {isPermissionBlocked ? (
              <>
                <AccessibleButton
                  label="Abrir configurações do celular"
                  variant="primary"
                  onPress={() => {
                    void Linking.openSettings();
                  }}
                  iconLeft={<CameraIcon size={20} color={palette.textOnPrimary} />}
                />
                <AccessibleButton
                  label="Já ativei a câmera"
                  variant="outline"
                  onPress={() => {
                    void getCameraPermissions();
                  }}
                  iconLeft={<RefreshIcon size={18} color={palette.primaryText} />}
                />
              </>
            ) : (
              <AccessibleButton
                label="Permitir câmera"
                variant="primary"
                onPress={() => {
                  void requestCameraPermission();
                }}
                iconLeft={<CameraIcon size={20} color={palette.textOnPrimary} />}
              />
            )}
            {onCancel && (
              <AccessibleButton label="Voltar" variant="outline" onPress={handleCancel} />
            )}
          </View>
        </View>
      </View>
    );
  }

  // ---------------------------------------------------------------- Processamento limpo
  if (stage === 'processing') {
    return (
      <View style={styles.processingScreen}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color="#10B981" />
        <Text style={[styles.processingTitle, { fontSize: fs(22) }]}>
          {isAlreadyEnrolled ? 'Reconhecendo seu rosto...' : 'Cadastrando sua biometria...'}
        </Text>
        <Text style={[styles.processingSubtitle, { fontSize: fs(15) }]}>
          Validando prova de vida com segurança. Aguarde alguns instantes.
        </Text>
      </View>
    );
  }

  // ---------------------------------------------------------------- Erro amigável
  if (stage === 'error') {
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
        {onCancel ? (
          <OnboardingHeader onBack={handleCancel} backLabel="Voltar" />
        ) : (
          <View style={styles.topSpacer} />
        )}
        <View style={styles.errorContent}>
          <View
            style={[
              styles.errorCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View
              style={[
                styles.errorIconCircle,
                { backgroundColor: palette.primarySoft, borderColor: palette.primary },
              ]}
            >
              <ShieldCheckIcon size={32} color={palette.primaryText} />
            </View>
            <Text style={[styles.title, { color: palette.textPrimary, fontSize: fs(23) }]}>
              Não foi possível confirmar agora
            </Text>
            <Text style={[styles.subtitle, { color: palette.textSecondary, fontSize: fs(16) }]}>
              {errorMessage ||
                'Fique de frente para a câmera em um ambiente iluminado e tente novamente.'}
            </Text>
            <Text style={[styles.errorHint, { color: palette.textMuted, fontSize: fs(14) }]}>
              Dica: aumente o brilho da tela e mantenha o rosto centralizado durante as cores.
            </Text>
          </View>

          <View style={styles.actionsFullWidth}>
            <AccessibleButton
              label="Tentar novamente"
              variant="primary"
              onPress={handleRetry}
              iconLeft={<RefreshIcon size={20} color={palette.textOnPrimary} />}
            />
            {onCancel && (
              <AccessibleButton label="Voltar" variant="outline" onPress={handleCancel} />
            )}
          </View>
        </View>
      </View>
    );
  }

  // ---------------------------------------------------------------- Câmera / Contagem 3s / Flashes
  // Mantém a mesma instância de <CameraView> montada entre ready -> countdown -> recording
  // para evitar reinicialização da câmera e falhas de recordAsync no Android.
  const isCleanFullscreen = stage === 'countdown' || stage === 'recording';
  const isColorFlash =
    stage === 'recording' && !finalizingCapture && flashColor !== null && flashColor !== '#000000';
  const activeBg = isCleanFullscreen ? flashColor || '#050811' : palette.background;

  // Mantém dimensões constantes durante todo isCleanFullscreen para não acionar relayout nativo do CameraView em gravação
  const ovalWidth = isCleanFullscreen
    ? Math.min(windowWidth * 0.54, 208)
    : Math.min(windowWidth * 0.68, 270);
  const ovalHeight = isCleanFullscreen
    ? Math.min(windowHeight * 0.35, 260)
    : Math.min(windowHeight * 0.42, 330);

  const ovalBorderColor =
    stage === 'countdown'
      ? '#10B981'
      : isColorFlash
        ? activeBg
        : stage === 'recording'
          ? '#FFFFFF'
          : palette.primary;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: activeBg,
          paddingTop: isCleanFullscreen ? 0 : insets.top,
          paddingBottom: isCleanFullscreen ? 0 : insets.bottom,
        },
        isCleanFullscreen && styles.fullscreenCenter,
      ]}
    >
      <StatusBar
        hidden={isCleanFullscreen}
        style={isCleanFullscreen ? 'light' : isDark ? 'light' : 'dark'}
      />

      {!isCleanFullscreen && onCancel && (
        <OnboardingHeader onBack={handleCancel} backLabel="Voltar" />
      )}

      <View style={isCleanFullscreen ? styles.fullscreenOvalWrap : styles.readyBody}>
        {!isCleanFullscreen && (
          <View style={styles.readyHeader}>
            <Text style={[styles.title, { color: palette.textPrimary, fontSize: fs(24) }]}>
              {isAlreadyEnrolled ? 'Confirme seu rosto' : 'Verificação Facial'}
            </Text>
            <Text style={[styles.subtitle, { color: palette.textSecondary, fontSize: fs(15) }]}>
              Posicione seu rosto dentro do oval e toque em{' '}
              <Text style={{ fontWeight: '700', color: palette.textPrimary }}>Começar</Text>.
            </Text>
          </View>
        )}

        <Pressable
          disabled={isCleanFullscreen || !cameraReady}
          onPress={startCountdownAndCapture}
          accessibilityRole="button"
          accessibilityLabel="Moldura da câmera frontal. Toque para iniciar a verificação facial."
          style={[
            styles.ovalMask,
            {
              width: ovalWidth,
              height: ovalHeight,
              borderRadius: Math.round(ovalWidth / 2),
              borderColor: ovalBorderColor,
            },
          ]}
        >
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="front"
            mode="video"
            mute
            videoQuality="480p"
            onCameraReady={handleCameraReady}
            onMountError={handleCameraMountError}
          />

          {/* Emissão extra de cor pura sobre o oval durante o flash para maximizar reflexo ΔRGB */}
          {isColorFlash && (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: activeBg, opacity: 0.42 },
              ]}
            />
          )}

          {/* Contagem regressiva limpa de 3 segundos (3, 2, 1) */}
          {stage === 'countdown' && countdown !== null && (
            <View pointerEvents="none" style={styles.countdownOverlay}>
              <Text style={styles.countdownDigit} accessibilityLiveRegion="assertive">
                {countdown}
              </Text>
            </View>
          )}
        </Pressable>

        {!isCleanFullscreen && (
          <View style={styles.readyFooter}>
            <Text style={[styles.readyTip, { color: palette.textMuted, fontSize: fs(14) }]}>
              A contagem regressiva de 3 segundos iniciará e a tela piscará cores suaves. Mantenha o
              rosto parado olhando para a câmera.
            </Text>
            <AccessibleButton
              label={cameraReady ? 'Começar' : 'Abrindo a câmera...'}
              variant="primary"
              disabled={!cameraReady}
              onPress={startCountdownAndCapture}
              iconLeft={<CameraIcon size={20} color={palette.textOnPrimary} />}
            />
          </View>
        )}
      </View>

      {/* Overlay de finalização mantendo o CameraView montado até recordPromise resolver */}
      {finalizingCapture && (
        <View style={styles.finalizingOverlay} accessibilityLiveRegion="polite">
          <ActivityIndicator size="large" color="#10B981" />
          <Text style={[styles.processingTitle, { fontSize: fs(22) }]}>
            Finalizando captura...
          </Text>
          <Text style={[styles.processingSubtitle, { fontSize: fs(15) }]}>
            Preparando seu vídeo com segurança. Aguarde um instante.
          </Text>
        </View>
      )}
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
  centeredScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  permissionContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 16,
  },
  permissionIconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  processingScreen: {
    flex: 1,
    backgroundColor: '#0B0F19',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 16,
  },
  processingTitle: {
    color: '#FFFFFF',
    fontWeight: '700',
    textAlign: 'center',
  },
  processingSubtitle: {
    color: '#CBD5E1',
    textAlign: 'center',
    lineHeight: 22,
  },
  finalizingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0B0F19',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 16,
    zIndex: 20,
  },
  errorContent: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 20,
  },
  errorCard: {
    borderRadius: 22,
    borderWidth: 1.5,
    padding: 22,
    alignItems: 'center',
    gap: 12,
  },
  errorIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorHint: {
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 4,
  },
  fullscreenCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenOvalWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  readyBody: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 4,
    paddingBottom: 24,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  readyHeader: {
    width: '100%',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 32,
  },
  subtitle: {
    textAlign: 'center',
    lineHeight: 22,
  },
  ovalMask: {
    overflow: 'hidden',
    borderWidth: 4,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countdownOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countdownDigit: {
    color: '#FFFFFF',
    fontSize: 80,
    fontWeight: '800',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 4 },
    textShadowRadius: 14,
  },
  readyFooter: {
    width: '100%',
    gap: 14,
  },
  readyTip: {
    textAlign: 'center',
    lineHeight: 20,
  },
  actionsFullWidth: {
    width: '100%',
    gap: 12,
    marginTop: 6,
  },
});
