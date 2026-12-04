import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { BottomTabBar } from '../components/BottomTabBar';
import { ReportContactModalRF12 } from '../components/ReportContactModalRF12';
import { resolveApiAssetUrl } from '../config/env';
import { ChatThreadScreen } from '../screens/ChatThreadScreen';
import { ConversationsScreen } from '../screens/ConversationsScreen';
import { DiscoverScreen, type LikeActionResult } from '../screens/DiscoverScreen';
import { FacialVerificationFlowScreen } from '../screens/FacialVerificationFlowScreen';
import { HomePlaceholderScreen } from '../screens/HomePlaceholderScreen';
import { LoginScreen, type MobileSocialOnboardingDraft } from '../screens/LoginScreen';
import { OnboardingFlowScreen } from '../screens/OnboardingFlowScreen';
import { SplashWelcomeScreen } from '../screens/SplashWelcomeScreen';
import {
  ApiError,
  clearStoredAuthSession,
  deleteAccountDefinitively,
  fetchAuthMe,
  fetchMyProfile,
  loadStoredAuthSession,
  loginWithSocial,
  logoutAccount,
  markSessionBiometricVerified,
  needsMandatoryBiometricGate,
  saveStoredAuthSession,
  setOnComplianceRequired,
  setOnSessionRefreshed,
  type AuthSession,
  type ServerProfile,
} from '../services/authService';
import { clearLocalChatE2eeData } from '../services/chatE2eeCrypto';
import { fetchIcebreakersWithTimeout } from '../features/chat/icebreakerApi';
import { clearIcebreakerSessionCache } from '../features/chat/useIcebreakers';
import { analyzeMessageOnDevice } from '../services/localAntifraudGuard';
import {
  clearPendingSocialAuth,
  consumePendingSocialAuthUrl,
  type MobileSocialAuthResult,
} from '../services/socialAuthService';
import {
  createBlockContact,
  createChatStompConnection,
  createModerationReport,
  decryptChatMediaToUri,
  deleteBlockContact,
  encodeChatPayload,
  encryptMediaBytes,
  fetchBlockedContacts,
  fetchChatConversations,
  fetchConversationMessages,
  fetchDiscoveryProfiles,
  fetchLgpdDataExport,
  formatIsoDateToBr,
  initMobileChatE2ee,
  mapBlockDtoToBlockedContact,
  mapConversationDtoToChatConversation,
  mapDiscoveryDtoToRankedProfile,
  mapKindToMessageType,
  mapMessageDtoToChatMessage,
  markConversationReadRest,
  openOrCreateConversation,
  readLocalUriAsBytes,
  sendEncryptedMessageRest,
  sendMatchInteraction,
  uploadEncryptedChatMedia,
  type ChatStompConnection,
  type EncryptedMessageDto,
  type LocalChatKeyPair,
  type ReadReceiptEventDto,
  type SendEncryptedMessageDto,
} from '../services/wave2ApiService';
import { TOUCH_TARGET_MIN } from '../theme/theme';
import { useTheme } from '../theme/ThemeContext';
import {
  AppRoute,
  INITIAL_ONBOARDING_DATA,
  OnboardingData,
  RelationshipGoal,
} from '../types/onboarding';
import type {
  BlockedContactMobile,
  ChatConversation,
  ChatMessage,
  MainTab,
  ModerationReasonCode,
  RankedDiscoveryProfile,
  SendMessageOptions,
} from '../types/social';

interface PendingReportTargetMobile {
  id: string;
  fullName: string;
  age: number;
  city: string;
  photoUrl: string;
  conversationId?: string;
  defaultReasonCode: ModerationReasonCode;
}

function mapRiskLabelToDefaultReason(riskLabel?: string): ModerationReasonCode {
  switch ((riskLabel || '').toUpperCase()) {
    case 'AMEACA_EXTORSAO':
      return 'HARASSMENT';
    case 'LINK_MALICIOSO':
    case 'MENSAGEM_SUSPEITA':
      return 'SPAM';
    default:
      return 'MONEY_OR_PIX_REQUEST';
  }
}

function parseGoal(goal?: string): RelationshipGoal {
  const lower = (goal || '').trim().toLowerCase();
  if (lower === 'relacionamento' || lower === 'companhia' || lower === 'amizade') {
    return lower;
  }
  return 'amizade';
}

function getFriendlyApiError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.code === 'CONVERSATION_NOT_ALLOWED') {
      return 'Você precisa ter uma conexão ativa com esta pessoa para iniciar a conversa.';
    }
    if (error.code === 'INVALID_CHAT_MEDIA') {
      return 'Não foi possível anexar esta foto ou mensagem de voz. Tente enviar novamente.';
    }
    if (error.status === 413 || error.code === 'MEDIA_TOO_LARGE') {
      return 'O arquivo escolhido é muito grande (máximo 8 MB). Escolha uma foto ou grave um áudio menor.';
    }
    if (error.message) {
      return error.message;
    }
  }
  return fallback;
}

function mergeMessagesUnique(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const indexById = new Map<string, number>();
  const merged: ChatMessage[] = [];
  for (const msg of [...existing, ...incoming]) {
    const existingIndex = indexById.get(msg.id);
    if (existingIndex === undefined) {
      indexById.set(msg.id, merged.length);
      merged.push(msg);
      continue;
    }
    const prev = merged[existingIndex];
    if (
      (!prev.antifraudAlert && msg.antifraudAlert) ||
      (!prev.photoUrl && msg.photoUrl) ||
      (!prev.audioUri && msg.audioUri) ||
      (!prev.read && msg.read)
    ) {
      merged[existingIndex] = {
        ...prev,
        antifraudAlert: prev.antifraudAlert ?? msg.antifraudAlert,
        photoUrl: prev.photoUrl ?? msg.photoUrl,
        audioUri: prev.audioUri ?? msg.audioUri,
        read: Boolean(prev.read || msg.read),
      };
    }
  }
  return merged;
}

function buildOnboardingDataFromAuth(
  contact: string,
  profile: ServerProfile | null,
  socialDraft?: MobileSocialOnboardingDraft
): OnboardingData {
  const resolvedAvatar = profile?.avatarUrl ? resolveApiAssetUrl(profile.avatarUrl) : '';
  return {
    ...INITIAL_ONBOARDING_DATA,
    contact,
    fullName:
      profile?.fullName ||
      socialDraft?.fullName ||
      (profile ? contact.split('@')[0] : ''),
    birthDate: socialDraft?.birthDate || '',
    profilePhotoUri: resolvedAvatar || socialDraft?.photoUrl || null,
    city: profile?.city || INITIAL_ONBOARDING_DATA.city,
    selectedHobbies:
      profile?.hobbies && profile.hobbies.length > 0
        ? profile.hobbies
        : INITIAL_ONBOARDING_DATA.selectedHobbies,
    goal: parseGoal(profile?.goal),
    isFaceVerified: Boolean(profile?.verifiedBadge50plus),
  };
}

/**
 * Controlador de Navegação Mobile BeyondTime (Onda 1 + Onda 2 integrada: RF-05, RF-07 e RF-08):
 * Splash -> Login / Cadastro (7 etapas) -> Reconhecimento Facial -> Abas (Descobrir, Conversas, Meu Perfil).
 */
export function AppNavigator() {
  const { palette, isDark, fs } = useTheme();
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [route, setRoute] = useState<AppRoute>('splash');
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [onboardingData, setOnboardingData] = useState<OnboardingData>(
    INITIAL_ONBOARDING_DATA
  );
  const [recoveredLoginSocialAuth, setRecoveredLoginSocialAuth] =
    useState<MobileSocialAuthResult | null>(null);
  const [recoveredOnboardingSocialAuth, setRecoveredOnboardingSocialAuth] =
    useState<MobileSocialAuthResult | null>(null);
  const [recoveredAuthError, setRecoveredAuthError] = useState<string | null>(null);

  // Estado das abas principais (RF-05, RF-07 e RF-08 integrados à API real)
  const [activeTab, setActiveTab] = useState<MainTab>('discover');
  const [remoteDiscoveryProfiles, setRemoteDiscoveryProfiles] = useState<
    RankedDiscoveryProfile[]
  >([]);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [blockedContacts, setBlockedContacts] = useState<BlockedContactMobile[]>([]);
  const [isLoadingWave2, setIsLoadingWave2] = useState(false);
  const [wave2Error, setWave2Error] = useState<string | null>(null);
  const [safetyFeedback, setSafetyFeedback] = useState<string | null>(null);
  const [pendingReport, setPendingReport] = useState<PendingReportTargetMobile | null>(null);
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const stompRef = useRef<ChatStompConnection | null>(null);
  const myKeyPairRef = useRef<LocalChatKeyPair | null>(null);
  const checkedAntifraudIdsRef = useRef<Set<string>>(new Set());
  const activeConversationIdRef = useRef<string | null>(activeConversationId);
  const conversationsRef = useRef<ChatConversation[]>(conversations);
  const activeSessionRef = useRef<AuthSession | null>(authSession);

  activeConversationIdRef.current = activeConversationId;
  conversationsRef.current = conversations;
  activeSessionRef.current = authSession;

  const clearRecoveredSocialState = useCallback(() => {
    setRecoveredLoginSocialAuth(null);
    setRecoveredOnboardingSocialAuth(null);
    setRecoveredAuthError(null);
  }, []);

  // Sincroniza renovações automáticas de JWT (401 -> refresh) e bloqueios de conformidade (403 -> portão biométrico/onboarding)
  useEffect(() => {
    setOnSessionRefreshed((refreshed) => {
      activeSessionRef.current = refreshed;
      setAuthSession((prev) =>
        prev && prev.userId === refreshed.userId ? { ...refreshed } : prev
      );
    });
    setOnComplianceRequired((code) => {
      const current = activeSessionRef.current;
      if (!current) return;
      if (
        code === 'BIOMETRIC_SESSION_VERIFICATION_REQUIRED' ||
        code === 'BIOMETRIC_ENROLLMENT_REQUIRED'
      ) {
        const unsynced: AuthSession = { ...current, biometricSessionVerified: false };
        activeSessionRef.current = unsynced;
        setAuthSession(unsynced);
        void saveStoredAuthSession(unsynced);
        if (code === 'BIOMETRIC_ENROLLMENT_REQUIRED') {
          setOnboardingData((prev) => ({ ...prev, isFaceVerified: false }));
        }
        if (stompRef.current) {
          stompRef.current.disconnect();
          stompRef.current = null;
        }
        setActiveConversationId(null);
        setRoute('facialVerification');
      } else if (code === 'PROFILE_INCOMPLETE' || code === 'HOBBIES_REQUIREMENT_NOT_MET') {
        if (stompRef.current) {
          stompRef.current.disconnect();
          stompRef.current = null;
        }
        setActiveConversationId(null);
        setRoute('onboarding');
      }
    });
    return () => {
      setOnSessionRefreshed(null);
      setOnComplianceRequired(null);
    };
  }, []);

  // Boot: recupera callback social de cold-start (MOB-01) e reidrata sessão segura do SecureStore (MOB-10)
  useEffect(() => {
    let cancelled = false;

    async function bootstrapAppSession() {
      try {
        // 1. Recuperação de callback social em cold-start (quando o Android recriou o processo)
        const initialUrl = await Linking.getInitialURL().catch(() => null);
        if (!cancelled && initialUrl) {
          try {
            const recovered = await consumePendingSocialAuthUrl(initialUrl);
            if (!cancelled && recovered) {
              const { result, sourceRoute } = recovered;
              try {
                const session = await loginWithSocial(result.idToken, undefined, result.provider);
                if (cancelled) return;
                await saveStoredAuthSession(session);

                let profile: ServerProfile | null = null;
                try {
                  profile = await fetchMyProfile(session);
                } catch (profileErr: unknown) {
                  if (profileErr instanceof ApiError && profileErr.status === 404) {
                    profile = null;
                  } else {
                    throw profileErr;
                  }
                }
                if (cancelled) return;

                activeSessionRef.current = session;
                setAuthSession(session);
                setOnboardingData(
                  buildOnboardingDataFromAuth(result.email || session.email, profile, {
                    fullName: result.fullName || undefined,
                    photoUrl: result.photoUrl,
                  })
                );
                if (!profile) {
                  setRoute('onboarding');
                } else if (needsMandatoryBiometricGate(session, profile)) {
                  setActiveTab('discover');
                  setActiveConversationId(null);
                  setRoute('facialVerification');
                } else {
                  setActiveTab('discover');
                  setActiveConversationId(null);
                  setRoute('home');
                }
                return;
              } catch (apiErr: unknown) {
                if (cancelled) return;
                if (
                  apiErr instanceof ApiError &&
                  apiErr.code === 'BIRTH_DATE_REQUIRED_FOR_NEW_OAUTH_ACCOUNT'
                ) {
                  if (sourceRoute === 'onboarding') {
                    setOnboardingData(
                      buildOnboardingDataFromAuth(result.email || '', null, {
                        fullName: result.fullName || undefined,
                        photoUrl: result.photoUrl,
                      })
                    );
                    setRecoveredOnboardingSocialAuth(result);
                    setRoute('onboarding');
                  } else {
                    setRecoveredLoginSocialAuth(result);
                    setRoute('login');
                  }
                  return;
                }
                const friendlyMsg =
                  apiErr instanceof Error
                    ? apiErr.message
                    : `Não foi possível concluir o acesso com ${result.provider}. Tente novamente.`;
                setRecoveredAuthError(friendlyMsg);
                setRoute(sourceRoute);
                return;
              }
            }
          } catch (callbackErr: unknown) {
            if (!cancelled) {
              setRecoveredAuthError(
                callbackErr instanceof Error
                  ? callbackErr.message
                  : 'Não foi possível validar o retorno do login social. Tente novamente.'
              );
              setRoute('login');
              return;
            }
          }
        }

        // 2. Reidratação da sessão persistida no SecureStore
        const storedSession = await loadStoredAuthSession();
        if (cancelled || !storedSession) return;

        try {
          const [profile, me] = await Promise.all([
            fetchMyProfile(storedSession),
            fetchAuthMe(storedSession).catch(() => null),
          ]);
          if (cancelled) return;
          // RF-11: Fonte da verdade no PostgreSQL (auth_sessions.biometric_verified_at)
          const syncedSession: AuthSession = {
            ...storedSession,
            biometricSessionVerified:
              me && typeof me.biometricSessionVerified === 'boolean'
                ? me.biometricSessionVerified
                : storedSession.biometricSessionVerified,
          };
          await saveStoredAuthSession(syncedSession);
          activeSessionRef.current = syncedSession;
          setAuthSession(syncedSession);
          setOnboardingData(buildOnboardingDataFromAuth(syncedSession.email, profile));
          setActiveTab('discover');
          setActiveConversationId(null);
          setRoute(
            needsMandatoryBiometricGate(syncedSession, profile) ? 'facialVerification' : 'home'
          );
        } catch (err: unknown) {
          if (cancelled) return;
          if (err instanceof ApiError && err.status === 404) {
            const syncedSession: AuthSession = { ...storedSession };
            activeSessionRef.current = syncedSession;
            setAuthSession(syncedSession);
            setOnboardingData(buildOnboardingDataFromAuth(syncedSession.email, null));
            setRoute('onboarding');
          } else if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            await clearStoredAuthSession();
            activeSessionRef.current = null;
            setAuthSession(null);
            setOnboardingData(INITIAL_ONBOARDING_DATA);
            setRoute('splash');
          } else {
            // Falha transitória de rede no boot: mantém tela inicial segura sem corromper o SecureStore
            setRoute('splash');
          }
        }
      } finally {
        if (!cancelled) {
          setIsBootstrapping(false);
        }
      }
    }

    void bootstrapAppSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const isSessionCurrent = useCallback((session: AuthSession): boolean => {
    const current = activeSessionRef.current;
    return current !== null && current.userId === session.userId;
  }, []);

  const currentUserId = authSession?.userId ?? null;
  const icebreakerFetcher = useMemo(
    () =>
      currentUserId
        ? (params: { conversationId: string; targetUserId: string }) => {
            const latestSession = activeSessionRef.current;
            if (!latestSession) {
              return Promise.reject(new Error('NO_ACTIVE_SESSION'));
            }
            return fetchIcebreakersWithTimeout(latestSession, params);
          }
        : null,
    [currentUserId]
  );

  const hydrateMessageMedia = useCallback(
    async (
      session: AuthSession,
      conversationId: string,
      msg: ChatMessage,
      peerPublicKeyJwk: string | null | undefined
    ): Promise<ChatMessage> => {
      if (!msg.mediaId || !msg.mediaIv) return msg;
      if (msg.kind === 'photo' && msg.photoUrl) return msg;
      if (msg.kind === 'audio' && msg.audioUri) return msg;
      if (msg.kind !== 'photo' && msg.kind !== 'audio') return msg;

      const resolvedUri = await decryptChatMediaToUri(
        session,
        msg.mediaId,
        msg.mediaIv,
        conversationId,
        myKeyPairRef.current,
        peerPublicKeyJwk,
        msg.mediaMimeType,
        msg.kind
      );
      if (!resolvedUri) return msg;
      return msg.kind === 'photo'
        ? { ...msg, photoUrl: resolvedUri }
        : { ...msg, audioUri: resolvedUri };
    },
    []
  );

  /**
   * Análise anti-fraude 100% on-device (Zero-Knowledge E2EE — RF-07 + RF-12):
   * Nunca transmite o texto descriptografado do chat pela rede e nunca gera chamadas HTTP em lote.
   */
  const enrichMessageWithLocalAntifraud = useCallback(
    (conversationId: string, msg: ChatMessage): ChatMessage => {
      if (msg.sender !== 'other') return msg;
      if (msg.kind && msg.kind !== 'text') return msg;
      if (msg.antifraudAlert) return msg;
      if (checkedAntifraudIdsRef.current.has(msg.id)) return msg;
      checkedAntifraudIdsRef.current.add(msg.id);

      const existingConv = conversationsRef.current.find((c) => c.id === conversationId);
      const previousAlerts =
        existingConv?.messages.filter((m) => m.sender === 'other' && Boolean(m.antifraudAlert))
          .length ?? 0;

      const localAlert = analyzeMessageOnDevice(msg.text ?? '', previousAlerts);
      if (!localAlert) return msg;
      return { ...msg, antifraudAlert: localAlert };
    },
    []
  );

  const blockedProfileIds = useMemo(
    () => blockedContacts.map((b) => b.id),
    [blockedContacts]
  );

  const totalUnreadCount = useMemo(
    () => conversations.reduce((sum, conv) => sum + conv.unreadCount, 0),
    [conversations]
  );

  const activeConversation = useMemo(
    () => conversations.find((conv) => conv.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const reloadDiscovery = useCallback(async (session: AuthSession) => {
    setIsLoadingWave2(true);
    try {
      const dtos = await fetchDiscoveryProfiles(session, { limit: 30 });
      if (!isSessionCurrent(session)) return;
      setRemoteDiscoveryProfiles(dtos.map(mapDiscoveryDtoToRankedProfile));
      setWave2Error(null);
    } catch (error) {
      if (!isSessionCurrent(session)) return;
      setWave2Error(
        getFriendlyApiError(
          error,
          'Não foi possível carregar as sugestões de pessoas agora. Tente novamente em instantes.'
        )
      );
    } finally {
      if (isSessionCurrent(session)) {
        setIsLoadingWave2(false);
      }
    }
  }, [isSessionCurrent]);

  const reloadConversations = useCallback(async (session: AuthSession) => {
    try {
      const convDtos = await fetchChatConversations(session);
      if (!isSessionCurrent(session)) return;
      const mapped = await Promise.all(
        convDtos.map((dto) =>
          mapConversationDtoToChatConversation(dto, session.userId, myKeyPairRef.current)
        )
      );
      if (!isSessionCurrent(session)) return;
      setConversations((prev) => {
        const prevById = new Map(prev.map((c) => [c.id, c]));
        return mapped.map((nextConv) => {
          const existing = prevById.get(nextConv.id);
          if (existing && existing.messages.length > nextConv.messages.length) {
            return {
              ...nextConv,
              messages: mergeMessagesUnique(existing.messages, nextConv.messages),
            };
          }
          return nextConv;
        });
      });
    } catch (error) {
      if (!isSessionCurrent(session)) return;
      setWave2Error(
        getFriendlyApiError(
          error,
          'Não foi possível atualizar suas conversas agora. Verifique sua conexão.'
        )
      );
    }
  }, [isSessionCurrent]);

  const appendMessageDeduplicated = useCallback(
    (conversationId: string, msg: ChatMessage, markUnreadIfInactive: boolean) => {
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conversationId);
        if (!exists) return prev;

        const updated = prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          if (conv.messages.some((m) => m.id === msg.id)) {
            return conv;
          }
          const isOpenNow = activeConversationIdRef.current === conversationId;
          const nextUnread =
            markUnreadIfInactive && msg.sender === 'other' && !isOpenNow
              ? conv.unreadCount + 1
              : isOpenNow
                ? 0
                : conv.unreadCount;

          return {
            ...conv,
            unreadCount: nextUnread,
            lastTimestamp: msg.timestamp,
            messages: [...conv.messages, msg],
          };
        });

        const current = updated.find((c) => c.id === conversationId);
        const others = updated.filter((c) => c.id !== conversationId);
        return current ? [current, ...others] : updated;
      });
    },
    []
  );

  const currentSessionUserId = authSession?.userId ?? null;

  // RF-11: Portão Biométrico Obrigatório (fail-closed) — impede entrada na Home sem cadastro ou reconhecimento 1:1
  const isFacialVerificationMandatory =
    authSession !== null &&
    (!onboardingData.isFaceVerified || authSession.biometricSessionVerified !== true);

  // Carrega RF-05, RF-07 e RF-08 em paralelo e conecta WebSocket STOMP (/ws-chat) ao entrar na home autenticado
  useEffect(() => {
    const initialSession = activeSessionRef.current;
    if (
      route !== 'home' ||
      isFacialVerificationMandatory ||
      !currentSessionUserId ||
      !initialSession
    ) {
      setIsLoadingWave2(false);
      if (stompRef.current) {
        stompRef.current.disconnect();
        stompRef.current = null;
      }
      return;
    }

    const session: AuthSession = initialSession;
    let cancelled = false;

    async function bootstrapDiscoveryAndBlocks() {
      setIsLoadingWave2(true);
      setWave2Error(null);
      try {
        const [discResult, blockResult] = await Promise.allSettled([
          fetchDiscoveryProfiles(session, { limit: 30 }),
          fetchBlockedContacts(session),
        ]);
        if (cancelled) return;

        if (discResult.status === 'fulfilled') {
          setRemoteDiscoveryProfiles(discResult.value.map(mapDiscoveryDtoToRankedProfile));
        } else {
          setWave2Error(
            getFriendlyApiError(
              discResult.reason,
              'Não foi possível conectar ao servidor BeyondTime para carregar seus dados.'
            )
          );
        }

        if (blockResult.status === 'fulfilled') {
          setBlockedContacts(blockResult.value.map(mapBlockDtoToBlockedContact));
        }
      } catch (error) {
        if (!cancelled) {
          setWave2Error(
            getFriendlyApiError(
              error,
              'Não foi possível conectar ao servidor BeyondTime para carregar seus dados.'
            )
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingWave2(false);
        }
      }
    }

    // E2EE (PBKDF2 210k iterações no Hermes) + Conversas rodam em segundo plano sem travar a tela inicial
    async function bootstrapChatAndE2eeInBackground() {
      try {
        const [keyPair, convDtos] = await Promise.all([
          initMobileChatE2ee(session).catch(() => null),
          fetchChatConversations(session).catch(() => null),
        ]);
        if (cancelled) return;

        myKeyPairRef.current = keyPair;
        if (keyPair?.warningMessage) {
          setWave2Error((prev) => prev ?? keyPair.warningMessage ?? null);
        }

        if (convDtos) {
          const mappedConvs = await Promise.all(
            convDtos.map((dto) =>
              mapConversationDtoToChatConversation(dto, session.userId, myKeyPairRef.current)
            )
          );
          if (!cancelled) {
            setConversations(mappedConvs);
          }
        }
      } catch {
        // Falha em segundo plano no chat/E2EE não bloqueia o feed Descobrir
      }
    }

    void bootstrapDiscoveryAndBlocks();
    void bootstrapChatAndE2eeInBackground();

    const stomp = createChatStompConnection(session, {
      onMessage: (incoming: EncryptedMessageDto) => {
        void (async () => {
          if (cancelled) return;
          const existingConv = conversationsRef.current.find(
            (c) => c.id === incoming.conversationId
          );
          const peerKey = existingConv?.contactPublicKeyJwk ?? null;
          const baseMsg = await mapMessageDtoToChatMessage(
            incoming,
            session.userId,
            myKeyPairRef.current,
            peerKey
          );
          if (cancelled) return;

          const mappedMsg = await hydrateMessageMedia(
            session,
            incoming.conversationId,
            baseMsg,
            peerKey
          );
          if (cancelled) return;

          if (!existingConv) {
            await reloadConversations(session);
          }

          const enrichedMsg = enrichMessageWithLocalAntifraud(incoming.conversationId, mappedMsg);
          appendMessageDeduplicated(incoming.conversationId, enrichedMsg, true);

          if (
            mappedMsg.sender === 'other' &&
            activeConversationIdRef.current === incoming.conversationId
          ) {
            const sentViaStomp = stompRef.current?.sendReadReceipt(incoming.conversationId);
            if (!sentViaStomp) {
              void markConversationReadRest(session, incoming.conversationId).catch(
                () => undefined
              );
            }
          }
        })();
      },
      onReadReceipt: (receipt: ReadReceiptEventDto) => {
        if (cancelled) return;
        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== receipt.conversationId) return conv;
            if (receipt.readerId === session.userId) {
              return { ...conv, unreadCount: 0 };
            }
            return {
              ...conv,
              messages: conv.messages.map((m) =>
                m.sender === 'me' ? { ...m, read: true } : m
              ),
            };
          })
        );
      },
      onError: (friendlyMessage: string) => {
        if (!cancelled && isSessionCurrent(session)) {
          setWave2Error(friendlyMessage);
        }
      },
      onReconnect: () => {
        if (!cancelled && isSessionCurrent(session)) {
          void reloadConversations(session);
        }
      },
    });
    stompRef.current = stomp;

    return () => {
      cancelled = true;
      setIsLoadingWave2(false);
      stomp.disconnect();
      if (stompRef.current === stomp) {
        stompRef.current = null;
      }
    };
  }, [
    appendMessageDeduplicated,
    currentSessionUserId,
    enrichMessageWithLocalAntifraud,
    hydrateMessageMedia,
    isFacialVerificationMandatory,
    isSessionCurrent,
    reloadConversations,
    route,
  ]);

  // Suporte defensivo ao botão físico Voltar no Android
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (route === 'login') {
        setRoute('splash');
        return true;
      }
      if (route === 'facialVerification') {
        // Quando obrigatória (pós-cadastro ou pós-login), o botão Voltar do Android não pode pular para a Home
        if (isFacialVerificationMandatory) {
          return true;
        }
        setActiveTab('profile');
        setActiveConversationId(null);
        setRoute('home');
        return true;
      }
      if (route === 'home' && activeTab !== 'discover' && !activeConversationId) {
        setActiveTab('discover');
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [activeConversationId, activeTab, isFacialVerificationMandatory, route]);

  const isSocialAccount =
    authSession !== null &&
    authSession.authProvider !== undefined &&
    authSession.authProvider !== 'email';

  const requiresPasswordForDelete = authSession?.hasPassword ?? !isSocialAccount;

  const handleDeleteAccount = async (password?: string): Promise<void> => {
    if (!authSession) {
      throw new Error('Sua sessão expirou. Entre novamente para excluir sua conta.');
    }
    const currentSession = authSession;
    await deleteAccountDefinitively(currentSession, password);
    activeSessionRef.current = null;
    myKeyPairRef.current = null;
    checkedAntifraudIdsRef.current.clear();
    if (stompRef.current) {
      stompRef.current.disconnect();
      stompRef.current = null;
    }
    await Promise.allSettled([
      clearStoredAuthSession(),
      clearPendingSocialAuth(),
      clearLocalChatE2eeData(currentSession.userId),
    ]);
    clearIcebreakerSessionCache();
    setAuthSession(null);
    setOnboardingData(INITIAL_ONBOARDING_DATA);
    setRemoteDiscoveryProfiles([]);
    setConversations([]);
    setBlockedContacts([]);
    setActiveConversationId(null);
    setPendingReport(null);
    setSafetyFeedback(null);
    setWave2Error(null);
    setActiveTab('discover');
    setRoute('splash');
  };

  const handleResetAndExit = async (): Promise<void> => {
    const currentSession = authSession;
    activeSessionRef.current = null;
    myKeyPairRef.current = null;
    checkedAntifraudIdsRef.current.clear();
    if (stompRef.current) {
      stompRef.current.disconnect();
      stompRef.current = null;
    }
    await Promise.allSettled([
      clearStoredAuthSession(),
      clearPendingSocialAuth(),
      clearLocalChatE2eeData(currentSession?.userId),
      currentSession ? logoutAccount(currentSession) : Promise.resolve(),
    ]);
    clearIcebreakerSessionCache();
    setAuthSession(null);
    setOnboardingData(INITIAL_ONBOARDING_DATA);
    setRemoteDiscoveryProfiles([]);
    setConversations([]);
    setBlockedContacts([]);
    setActiveConversationId(null);
    setPendingReport(null);
    setSafetyFeedback(null);
    setWave2Error(null);
    setActiveTab('discover');
    setRoute('splash');
  };

  const handleSwitchOnboardingToLogin = async (): Promise<void> => {
    const orphanSession = authSession;
    if (orphanSession) {
      activeSessionRef.current = null;
      await Promise.allSettled([
        clearStoredAuthSession(),
        clearPendingSocialAuth(),
        logoutAccount(orphanSession),
      ]);
      setAuthSession(null);
      setOnboardingData(INITIAL_ONBOARDING_DATA);
    }
    setRoute('login');
  };

  const handleLikeProfile = async (
    profile: RankedDiscoveryProfile
  ): Promise<LikeActionResult> => {
    if (!authSession) {
      setWave2Error('Faça login novamente para curtir perfis.');
      return { matched: false, conversationId: null };
    }
    const session = authSession;
    try {
      const response = await sendMatchInteraction(session, 'like', profile.id);
      if (!isSessionCurrent(session)) return { matched: false, conversationId: null };
      setWave2Error(null);
      setRemoteDiscoveryProfiles((prev) => prev.filter((p) => p.id !== profile.id));

      if (response.matched) {
        await reloadConversations(session);
        return { matched: true, conversationId: response.conversationId };
      }
      return { matched: false, conversationId: null };
    } catch (error) {
      if (!isSessionCurrent(session)) return { matched: false, conversationId: null };
      setWave2Error(
        getFriendlyApiError(
          error,
          'Não foi possível registrar sua curtida agora. Tente novamente.'
        )
      );
      return { matched: false, conversationId: null };
    }
  };

  const handlePassProfile = async (profile: RankedDiscoveryProfile): Promise<void> => {
    if (!authSession) {
      setWave2Error('Faça login novamente para avançar nos perfis.');
      return;
    }
    const session = authSession;
    try {
      await sendMatchInteraction(session, 'pass', profile.id);
      if (!isSessionCurrent(session)) return;
      setWave2Error(null);
      setRemoteDiscoveryProfiles((prev) => prev.filter((p) => p.id !== profile.id));
    } catch (error) {
      if (!isSessionCurrent(session)) return;
      setWave2Error(
        getFriendlyApiError(
          error,
          'Não foi possível avançar para o próximo perfil agora. Tente novamente.'
        )
      );
    }
  };

  const handleOpenConversation = useCallback(
    (conversationId: string) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))
      );
      setActiveConversationId(conversationId);

      if (!authSession) return;
      const session = authSession;

      void (async () => {
        try {
          const dtos = await fetchConversationMessages(session, conversationId, 100);
          if (!isSessionCurrent(session)) return;
          const convObj = conversationsRef.current.find((c) => c.id === conversationId);
          const peerKey = convObj?.contactPublicKeyJwk ?? null;
          const decodedBase = await Promise.all(
            dtos.map((dto) =>
              mapMessageDtoToChatMessage(dto, session.userId, myKeyPairRef.current, peerKey)
            )
          );
          if (!isSessionCurrent(session)) return;
          const decoded = await Promise.all(
            decodedBase.map((msg) =>
              hydrateMessageMedia(session, conversationId, msg, peerKey)
            )
          );
          if (!isSessionCurrent(session)) return;
          const decodedWithLocalGuard = decoded.map((msg) =>
            enrichMessageWithLocalAntifraud(conversationId, msg)
          );
          setConversations((prev) =>
            prev.map((conv) => {
              if (conv.id !== conversationId) return conv;
              const merged = mergeMessagesUnique(decodedWithLocalGuard, conv.messages);
              const lastMsg = merged[merged.length - 1];
              return {
                ...conv,
                unreadCount: 0,
                lastTimestamp: lastMsg ? lastMsg.timestamp : conv.lastTimestamp,
                messages: merged,
              };
            })
          );
          setWave2Error(null);
        } catch (error) {
          if (!isSessionCurrent(session)) return;
          setWave2Error(
            getFriendlyApiError(
              error,
              'Não foi possível carregar o histórico desta conversa agora.'
            )
          );
        }

        if (!isSessionCurrent(session)) return;
        const sentViaStomp = stompRef.current?.sendReadReceipt(conversationId);
        if (!sentViaStomp) {
          void markConversationReadRest(session, conversationId).catch(() => undefined);
        }
      })();
    },
    [authSession, enrichMessageWithLocalAntifraud, hydrateMessageMedia, isSessionCurrent]
  );

  const handleMutualConnection = (
    profile: RankedDiscoveryProfile,
    openChatNow: boolean,
    conversationId?: string | null
  ) => {
    if (!openChatNow || !authSession) return;
    const session = authSession;

    void (async () => {
      try {
        let targetConvId = conversationId ?? null;
        if (!targetConvId) {
          const convDto = await openOrCreateConversation(session, profile.id);
          if (!isSessionCurrent(session)) return;
          const mappedConv = await mapConversationDtoToChatConversation(
            convDto,
            session.userId,
            myKeyPairRef.current
          );
          if (!isSessionCurrent(session)) return;
          targetConvId = mappedConv.id;
          setConversations((prev) =>
            prev.some((c) => c.id === mappedConv.id) ? prev : [mappedConv, ...prev]
          );
        } else if (!conversationsRef.current.some((c) => c.id === targetConvId)) {
          await reloadConversations(session);
        }

        if (!isSessionCurrent(session)) return;
        if (targetConvId) {
          setActiveTab('conversations');
          handleOpenConversation(targetConvId);
        }
      } catch (error) {
        if (!isSessionCurrent(session)) return;
        setWave2Error(
          getFriendlyApiError(
            error,
            'Não foi possível abrir a conversa com esta pessoa agora.'
          )
        );
      }
    })();
  };

  const handleSendMessage = async (
    conversationId: string,
    text: string,
    options?: SendMessageOptions
  ): Promise<boolean> => {
    if (!authSession) {
      setWave2Error('Sua sessão expirou. Entre novamente para enviar mensagens.');
      return false;
    }
    const session = authSession;

    try {
      const targetConv = conversationsRef.current.find((c) => c.id === conversationId);
      const peerKey = targetConv?.contactPublicKeyJwk ?? null;

      let mediaId: string | null = null;
      let mediaIv: string | null = null;
      let mediaMimeType: string | null = null;

      const MAX_ENCRYPTED_MEDIA_BYTES = 8 * 1024 * 1024;
      if (options?.kind === 'photo' && options.photoUrl) {
        const plainBytes = await readLocalUriAsBytes(options.photoUrl);
        if (!isSessionCurrent(session)) return false;
        const encryptedMedia = await encryptMediaBytes(
          plainBytes,
          myKeyPairRef.current,
          peerKey,
          conversationId
        );
        if (encryptedMedia.encryptedBytes.byteLength > MAX_ENCRYPTED_MEDIA_BYTES) {
          throw new ApiError(
            'A foto escolhida é muito grande (máximo 8 MB). Escolha uma imagem menor.',
            413,
            'MEDIA_TOO_LARGE'
          );
        }
        const uploaded = await uploadEncryptedChatMedia(
          session,
          conversationId,
          'IMAGE',
          encryptedMedia.encryptedBytes
        );
        if (!isSessionCurrent(session)) return false;
        mediaId = uploaded.mediaId;
        mediaIv = encryptedMedia.mediaIv;
        mediaMimeType = options.mimeType || 'image/jpeg';
      } else if (options?.kind === 'audio' && options.audioUri) {
        const plainBytes = await readLocalUriAsBytes(options.audioUri);
        if (!isSessionCurrent(session)) return false;
        const encryptedMedia = await encryptMediaBytes(
          plainBytes,
          myKeyPairRef.current,
          peerKey,
          conversationId
        );
        if (encryptedMedia.encryptedBytes.byteLength > MAX_ENCRYPTED_MEDIA_BYTES) {
          throw new ApiError(
            'A mensagem de voz excede o limite de 8 MB. Tente gravar um áudio mais curto.',
            413,
            'MEDIA_TOO_LARGE'
          );
        }
        const uploaded = await uploadEncryptedChatMedia(
          session,
          conversationId,
          'AUDIO',
          encryptedMedia.encryptedBytes
        );
        if (!isSessionCurrent(session)) return false;
        mediaId = uploaded.mediaId;
        mediaIv = encryptedMedia.mediaIv;
        mediaMimeType = options.mimeType || 'audio/mp4';
      }

      const encoded = await encodeChatPayload(
        text,
        conversationId,
        myKeyPairRef.current,
        peerKey
      );
      if (!isSessionCurrent(session)) return false;

      const rawDuration = options?.audioDurationSec ?? 1;
      const safeDuration =
        options?.kind === 'audio'
          ? Math.min(600, Math.max(1, Number.isFinite(rawDuration) ? Math.floor(rawDuration) : 1))
          : null;

      const payload: SendEncryptedMessageDto = {
        conversationId,
        ciphertext: encoded.ciphertext,
        iv: encoded.iv,
        messageType: mapKindToMessageType(options?.kind),
        mediaId,
        mediaIv,
        mediaMimeType,
        mediaDurationSeconds: safeDuration,
        senderKeyVersion: encoded.senderKeyVersion,
      };

      const sentViaStomp = stompRef.current?.sendMessage(payload);
      if (!sentViaStomp) {
        const savedDto = await sendEncryptedMessageRest(session, payload);
        if (!isSessionCurrent(session)) return false;
        const baseMsg = await mapMessageDtoToChatMessage(
          savedDto,
          session.userId,
          myKeyPairRef.current,
          peerKey
        );
        const mappedMsg: ChatMessage = {
          ...baseMsg,
          photoUrl: options?.kind === 'photo' ? options.photoUrl : baseMsg.photoUrl,
          audioUri: options?.kind === 'audio' ? options.audioUri : baseMsg.audioUri,
        };
        if (!isSessionCurrent(session)) return false;
        appendMessageDeduplicated(conversationId, mappedMsg, false);
      }
      setWave2Error(null);
      return true;
    } catch (error) {
      if (isSessionCurrent(session)) {
        setWave2Error(
          getFriendlyApiError(
            error,
            'Não foi possível enviar sua mensagem agora. Verifique sua conexão e tente novamente.'
          )
        );
      }
      return false;
    }
  };

  const handleBlockContact = (profileId: string, _fullName: string, reason?: string) => {
    if (!authSession) {
      setWave2Error('Sua sessão expirou. Entre novamente para bloquear contatos.');
      return;
    }
    const session = authSession;

    void (async () => {
      try {
        const blockedDto = await createBlockContact(session, profileId, reason);
        if (!isSessionCurrent(session)) return;
        const mappedBlock = mapBlockDtoToBlockedContact(blockedDto);

        setBlockedContacts((prev) =>
          prev.some((b) => b.id === mappedBlock.id) ? prev : [mappedBlock, ...prev]
        );
        setConversations((prev) => prev.filter((c) => c.profileId !== profileId));
        setRemoteDiscoveryProfiles((prev) => prev.filter((p) => p.id !== profileId));
        setActiveConversationId(null);
        setWave2Error(null);
      } catch (error) {
        if (!isSessionCurrent(session)) return;
        setWave2Error(
          getFriendlyApiError(
            error,
            'Não foi possível bloquear este contato agora. Tente novamente.'
          )
        );
      }
    })();
  };

  const handleConfirmReport = (reasonCode: ModerationReasonCode, description?: string) => {
    if (!pendingReport || isSubmittingReport) return;
    if (!authSession) {
      setPendingReport(null);
      setWave2Error('Sua sessão expirou. Entre novamente para registrar uma denúncia.');
      return;
    }

    const session = authSession;
    const target = pendingReport;
    setReportError(null);
    setIsSubmittingReport(true);

    void (async () => {
      try {
        const report = await createModerationReport(session, {
          reportedUserId: target.id,
          conversationId: target.conversationId ?? null,
          reasonCode,
          description: description ?? null,
          confirmedViaModal: true,
          alsoBlock: true,
        });
        if (!isSessionCurrent(session)) return;

        const blockedEntry: BlockedContactMobile = {
          id: target.id,
          fullName: target.fullName,
          age: target.age,
          city: target.city,
          photoUrl: target.photoUrl,
          blockedAt: formatIsoDateToBr(report.createdAt),
          reason: `Denúncia registrada (${report.auditTicketCode})`,
        };

        setBlockedContacts((prev) =>
          prev.some((b) => b.id === blockedEntry.id) ? prev : [blockedEntry, ...prev]
        );
        setConversations((prev) => prev.filter((c) => c.profileId !== target.id));
        setRemoteDiscoveryProfiles((prev) => prev.filter((p) => p.id !== target.id));
        if (
          activeConversationIdRef.current &&
          target.conversationId &&
          activeConversationIdRef.current === target.conversationId
        ) {
          setActiveConversationId(null);
        }
        setPendingReport(null);
        setReportError(null);
        setWave2Error(null);
        setSafetyFeedback(
          `Denúncia registrada (protocolo ${report.auditTicketCode}). A conta de ${target.fullName} entrou em congelamento cautelar para auditoria e foi ocultada das suas conversas e do seu feed.`
        );
      } catch (error) {
        if (!isSessionCurrent(session)) return;
        setReportError(
          getFriendlyApiError(
            error,
            'Não foi possível registrar sua denúncia agora. Tente novamente em instantes.'
          )
        );
      } finally {
        if (isSessionCurrent(session)) {
          setIsSubmittingReport(false);
        }
      }
    })();
  };

  const handleUnblockContact = (profileId: string) => {
    if (!authSession) {
      setWave2Error('Sua sessão expirou. Entre novamente para desbloquear contatos.');
      return;
    }
    const session = authSession;

    void (async () => {
      try {
        await deleteBlockContact(session, profileId);
        if (!isSessionCurrent(session)) return;
        setBlockedContacts((prev) => prev.filter((b) => b.id !== profileId));
        setWave2Error(null);
        await reloadDiscovery(session);
      } catch (error) {
        if (!isSessionCurrent(session)) return;
        setWave2Error(
          getFriendlyApiError(
            error,
            'Não foi possível desbloquear este contato agora. Tente novamente.'
          )
        );
      }
    })();
  };

  if (isBootstrapping) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.bootstrapLoading}>
          <ActivityIndicator size="large" color={palette.primary} />
          <Text style={[styles.bootstrapText, { color: palette.textSecondary, fontSize: fs(16) }]}>
            Carregando seu acesso seguro...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const isShowingFacialVerification =
    route === 'facialVerification' || (route === 'home' && isFacialVerificationMandatory);

  return (
    <SafeAreaView
      edges={isShowingFacialVerification ? [] : ['top', 'right', 'bottom', 'left']}
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {route === 'splash' && (
        <SplashWelcomeScreen
          onCreateAccount={() => {
            setOnboardingData(INITIAL_ONBOARDING_DATA);
            setRoute('onboarding');
          }}
          onLogin={() => setRoute('login')}
        />
      )}

      {route === 'login' && (
        <LoginScreen
          onBack={() => setRoute('splash')}
          onGoToRegister={() => {
            setOnboardingData(INITIAL_ONBOARDING_DATA);
            setRoute('onboarding');
          }}
          initialPendingSocialResult={recoveredLoginSocialAuth}
          initialErrorMessage={recoveredAuthError}
          onClearInitialSocialState={clearRecoveredSocialState}
          onLoginSuccess={(contact, session, profile, socialDraft) => {
            void saveStoredAuthSession(session);
            activeSessionRef.current = session;
            setAuthSession(session);
            setOnboardingData(buildOnboardingDataFromAuth(contact, profile, socialDraft));
            // Qualquer conta (e-mail ou social) sem perfil criado segue para o onboarding (MOB-04)
            if (!profile) {
              setRoute('onboarding');
              return;
            }
            setActiveTab('discover');
            setActiveConversationId(null);
            // RF-11: Todo novo login exige confirmação facial 1:1 (ou cadastro facial se ainda não possui)
            setRoute(needsMandatoryBiometricGate(session, profile) ? 'facialVerification' : 'home');
          }}
        />
      )}

      {route === 'onboarding' && (
        <OnboardingFlowScreen
          data={onboardingData}
          existingSocialSession={authSession}
          initialPendingSocialAuth={recoveredOnboardingSocialAuth}
          initialErrorMessage={recoveredAuthError}
          onClearInitialSocialState={clearRecoveredSocialState}
          initialStep={
            authSession
              ? onboardingData.fullName.trim() && onboardingData.birthDate.trim()
                ? 3
                : 2
              : recoveredOnboardingSocialAuth
                ? 2
                : 1
          }
          onChangeData={setOnboardingData}
          onExitToSplash={() => {
            void handleResetAndExit();
          }}
          onSwitchToLogin={() => {
            void handleSwitchOnboardingToLogin();
          }}
          onSessionCreated={(session) => {
            activeSessionRef.current = session;
            setAuthSession(session);
          }}
          onSocialExistingLogin={(contact, session, profile, socialDraft) => {
            void saveStoredAuthSession(session);
            activeSessionRef.current = session;
            setAuthSession(session);
            setOnboardingData(buildOnboardingDataFromAuth(contact, profile, socialDraft));
            if (!profile) {
              return;
            }
            setActiveTab('discover');
            setActiveConversationId(null);
            // RF-11: Conta existente via login social também passa pelo portão biométrico 1:1
            setRoute(needsMandatoryBiometricGate(session, profile) ? 'facialVerification' : 'home');
          }}
          onCompleteToFacial={(session) => {
            void saveStoredAuthSession(session);
            activeSessionRef.current = session;
            setAuthSession(session);
            setRoute('facialVerification');
          }}
        />
      )}

      {(route === 'facialVerification' ||
        (route === 'home' && isFacialVerificationMandatory)) && (
        <FacialVerificationFlowScreen
          session={authSession}
          firstName={onboardingData.fullName.trim().split(/\s+/)[0] || 'Usuário'}
          mandatory={isFacialVerificationMandatory}
          initialEnrolled={onboardingData.isFaceVerified}
          onBack={
            isFacialVerificationMandatory
              ? undefined
              : () => {
                  setActiveTab('profile');
                  setActiveConversationId(null);
                  setRoute('home');
                }
          }
          onLogout={() => {
            void handleResetAndExit();
          }}
          onVerificationComplete={(selfieUri) => {
            void (async () => {
              const current = activeSessionRef.current ?? authSession;
              if (current) {
                const verifiedSession = await markSessionBiometricVerified(current);
                activeSessionRef.current = verifiedSession;
                setAuthSession(verifiedSession);
              }
              setOnboardingData((prev) => ({
                ...prev,
                isFaceVerified: true,
                verifiedSelfieUri: selfieUri,
              }));
              setActiveTab('discover');
              setActiveConversationId(null);
              setRoute('home');
            })();
          }}
        />
      )}

      {route === 'home' && !isFacialVerificationMandatory && (
        <View style={styles.mainShell}>
          {wave2Error ? (
            <View
              accessibilityRole="alert"
              style={[
                styles.errorBanner,
                {
                  backgroundColor: isDark ? '#3A1820' : '#FDECEF',
                  borderBottomColor: palette.primary,
                },
              ]}
            >
              <Text
                style={[
                  styles.errorBannerText,
                  { color: isDark ? '#FFD5DD' : '#6A0F24', fontSize: fs(14) },
                ]}
              >
                {wave2Error}
              </Text>
              <TouchableOpacity
                onPress={() => setWave2Error(null)}
                accessibilityRole="button"
                accessibilityLabel="Fechar aviso de erro"
                style={[
                  styles.errorDismissBtn,
                  { borderColor: isDark ? '#FF9EB2' : '#6A0F24' },
                ]}
              >
                <Text
                  style={[
                    styles.errorDismissText,
                    { color: isDark ? '#FFD5DD' : '#6A0F24', fontSize: fs(13) },
                  ]}
                >
                  Fechar
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {safetyFeedback ? (
            <View
              accessibilityRole="alert"
              style={[
                styles.errorBanner,
                {
                  backgroundColor: palette.verifiedBg,
                  borderBottomColor: palette.verifiedText,
                },
              ]}
            >
              <Text
                style={[
                  styles.errorBannerText,
                  { color: palette.verifiedText, fontSize: fs(14) },
                ]}
              >
                {safetyFeedback}
              </Text>
              <TouchableOpacity
                onPress={() => setSafetyFeedback(null)}
                accessibilityRole="button"
                accessibilityLabel="Fechar aviso de segurança"
                style={[
                  styles.errorDismissBtn,
                  { borderColor: palette.verifiedText },
                ]}
              >
                <Text
                  style={[
                    styles.errorDismissText,
                    { color: palette.verifiedText, fontSize: fs(13) },
                  ]}
                >
                  Fechar
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {activeConversation ? (
            <ChatThreadScreen
              conversation={activeConversation}
              onBackToList={() => setActiveConversationId(null)}
              onSendMessage={handleSendMessage}
              onBlockContact={handleBlockContact}
              onReportContact={(conv, suggestedRiskLabel) =>
                setPendingReport({
                  id: conv.profileId,
                  fullName: conv.fullName,
                  age: conv.age,
                  city: conv.city,
                  photoUrl: conv.photoUrl,
                  conversationId: conv.id,
                  defaultReasonCode: mapRiskLabelToDefaultReason(suggestedRiskLabel),
                })
              }
              icebreakerFetcher={icebreakerFetcher}
            />
          ) : (
            <>
              <View style={styles.tabContent}>
                {activeTab === 'discover' && (
                  <DiscoverScreen
                    userName={onboardingData.fullName || 'Você'}
                    userCity={onboardingData.city}
                    userHobbies={onboardingData.selectedHobbies}
                    remoteProfiles={remoteDiscoveryProfiles}
                    blockedProfileIds={blockedProfileIds}
                    isLoading={isLoadingWave2}
                    errorMessage={wave2Error}
                    onLikeProfile={handleLikeProfile}
                    onPassProfile={handlePassProfile}
                    onReportProfile={(profile) =>
                      setPendingReport({
                        id: profile.id,
                        fullName: profile.fullName,
                        age: profile.age,
                        city: profile.city,
                        photoUrl: profile.photoUrl,
                        defaultReasonCode: 'FAKE_PROFILE',
                      })
                    }
                    onRefreshProfiles={() => {
                      if (authSession) {
                        void reloadDiscovery(authSession);
                      }
                    }}
                    onMutualConnection={handleMutualConnection}
                  />
                )}

                {activeTab === 'conversations' && (
                  <ConversationsScreen
                    conversations={conversations}
                    onSelectConversation={handleOpenConversation}
                  />
                )}

                {activeTab === 'profile' && (
                  <HomePlaceholderScreen
                    authSession={authSession}
                    userData={onboardingData}
                    isSocialAccount={isSocialAccount}
                    requiresPasswordForDelete={requiresPasswordForDelete}
                    blockedContacts={blockedContacts}
                    onUnblockContact={handleUnblockContact}
                    onExportLgpdData={async () => {
                      if (!authSession) return null;
                      return fetchLgpdDataExport(authSession);
                    }}
                    onSignOut={() => {
                      void handleResetAndExit();
                    }}
                    onDeleteAccount={handleDeleteAccount}
                  />
                )}
              </View>

              <BottomTabBar
                activeTab={activeTab}
                unreadCount={totalUnreadCount}
                onSelectTab={(tab) => {
                  setActiveConversationId(null);
                  setActiveTab(tab);
                }}
              />
            </>
          )}

          <ReportContactModalRF12
            visible={pendingReport !== null}
            contactName={pendingReport?.fullName ?? ''}
            defaultReasonCode={pendingReport?.defaultReasonCode ?? 'MONEY_OR_PIX_REQUEST'}
            isSubmitting={isSubmittingReport}
            errorMessage={reportError}
            onConfirm={handleConfirmReport}
            onCancel={() => {
              if (!isSubmittingReport) {
                setPendingReport(null);
                setReportError(null);
              }
            }}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  bootstrapLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  bootstrapText: {
    fontWeight: '600',
    textAlign: 'center',
  },
  mainShell: {
    flex: 1,
  },
  tabContent: {
    flex: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1.5,
  },
  errorBannerText: {
    flex: 1,
    fontWeight: '600',
    lineHeight: 20,
  },
  errorDismissBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorDismissText: {
    fontWeight: '700',
  },
});
