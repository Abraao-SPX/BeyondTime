import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Image,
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
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import {
  CameraIcon,
  CheckIcon,
  ChevronLeftIcon,
  CloseXIcon,
  HeartIcon,
  MicIcon,
  MoreHorizontalIcon,
  PlayIcon,
  SendIcon,
  ShieldAlertIcon,
} from '../components/Icons';
import { IcebreakerCard } from '../features/chat/IcebreakerCard';
import type { IcebreakerFetcher } from '../features/chat/icebreakerApi';
import {
  reconcileSelectionAfterManualEdit,
  shouldShowIcebreakerCard,
  type IcebreakerItem,
} from '../features/chat/icebreakerFallback';
import { useIcebreakers } from '../features/chat/useIcebreakers';
import { getHobbyLabelById } from '../services/discoveryService';
import { TOUCH_TARGET_MIN } from '../theme/theme';
import { useTheme } from '../theme/ThemeContext';
import type { ChatConversation, ChatMessage, SendMessageOptions } from '../types/social';

interface ChatThreadScreenProps {
  conversation: ChatConversation;
  onBackToList: () => void;
  onSendMessage: (
    conversationId: string,
    text: string,
    options?: SendMessageOptions
  ) => Promise<boolean> | boolean | void;
  onBlockContact?: (profileId: string, fullName: string) => void;
  onReportContact?: (conversation: ChatConversation, suggestedRiskLabel?: string) => void;
  icebreakerFetcher?: IcebreakerFetcher | null;
}

interface PendingPhotoSelection {
  uri: string;
  mimeType: string;
  label: string;
}

const WAVEFORM_BARS = [10, 18, 13, 24, 16, 28, 14, 22, 18, 26, 15, 20, 12];
const MAX_AUDIO_DURATION_SECONDS = 600;
const BLOCK_CONFIRM_DELAY_SECONDS = 3;

function clampAudioDuration(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 1) return 1;
  return Math.min(MAX_AUDIO_DURATION_SECONDS, Math.floor(seconds));
}

function promptOpenSettings(title: string, message: string): void {
  if (Platform.OS === 'web') return;
  Alert.alert(title, message, [
    { text: 'Agora não', style: 'cancel' },
    {
      text: 'Abrir Configurações',
      onPress: () => {
        void Linking.openSettings().catch(() => undefined);
      },
    },
  ]);
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = String(seconds % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

/**
 * Tela Dedicada de Conversa (50+):
 * - Topo limpo à esquerda: Voltar + foto + nome, idade + status verificado.
 * - Faixa discreta de segurança financeira.
 * - Bolhas de texto, foto e áudio (com botão play e ondas sonoras).
 * - Rodapé em duas linhas amplas: campo "Escreva para [Nome]..." + botões Foto, Áudio e Enviar.
 */
export function ChatThreadScreen({
  conversation,
  onBackToList,
  onSendMessage,
  onBlockContact,
  onReportContact,
  icebreakerFetcher,
}: ChatThreadScreenProps) {
  const { palette, isDark, fs } = useTheme();
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [showBlockModal, setShowBlockModal] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [blockSecondsLeft, setBlockSecondsLeft] = useState(BLOCK_CONFIRM_DELAY_SECONDS);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<Record<string, boolean>>({});
  const [selectedIcebreakerId, setSelectedIcebreakerId] = useState<string | null>(null);
  const [selectedIcebreakerText, setSelectedIcebreakerText] = useState<string | null>(null);

  // Gravação e reprodução real de voz (expo-av, toque único sem precisar segurar)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  // Bandeja de envio de foto real (galeria ou câmera via expo-image-picker)
  const [showPhotoTray, setShowPhotoTray] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhotoSelection | null>(null);

  const scrollRef = useRef<ScrollView>(null);
  const inputRef = useRef<TextInput>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const handleSendAudioRef = useRef<() => Promise<void>>(async () => undefined);

  const firstName = conversation.fullName.split(' ')[0] || conversation.fullName;
  const isEmptyConversation = conversation.messages.length === 0;

  const {
    status: icebreakerStatus,
    suggestions: icebreakerSuggestions,
    isRegenerateDisabled,
    regenerate: handleRegenerateIcebreakers,
  } = useIcebreakers({
    connectionId: conversation.id,
    targetUserId: conversation.profileId,
    isEmptyConversation,
    fetcher: icebreakerFetcher,
  });

  useEffect(() => {
    setSelectedIcebreakerId(null);
    setSelectedIcebreakerText(null);
    setShowMoreMenu(false);
  }, [conversation.id]);

  const handleSelectIcebreaker = (item: IcebreakerItem) => {
    setSelectedIcebreakerId(item.id);
    setSelectedIcebreakerText(item.text);
    setDraft(item.text);
    inputRef.current?.focus();
  };

  const sharedHobbiesSummary =
    conversation.sharedHobbyIds.length > 0
      ? conversation.sharedHobbyIds
          .slice(0, 3)
          .map((id) => getHobbyLabelById(id))
          .join(', ')
      : 'boas conversas e momentos tranquilos';

  useEffect(() => {
    return () => {
      const activeRec = recordingRef.current;
      recordingRef.current = null;
      if (activeRec) {
        void activeRec.stopAndUnloadAsync().catch(() => undefined);
      }
      const activeSound = soundRef.current;
      soundRef.current = null;
      if (activeSound) {
        void activeSound.unloadAsync().catch(() => undefined);
      }
    };
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBackToList();
      return true;
    });
    return () => sub.remove();
  }, [onBackToList]);

  useEffect(() => {
    setImgError(false);
  }, [conversation.id, conversation.photoUrl]);

  useEffect(() => {
    if (!showBlockModal) {
      setBlockSecondsLeft(BLOCK_CONFIRM_DELAY_SECONDS);
      return;
    }
    if (blockSecondsLeft <= 0) return;
    const timer = setTimeout(() => {
      setBlockSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [showBlockModal, blockSecondsLeft]);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [conversation.messages.length]);

  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => {
      setRecordingSeconds((prev) => {
        if (prev >= MAX_AUDIO_DURATION_SECONDS) {
          void handleSendAudioRef.current();
          return MAX_AUDIO_DURATION_SECONDS;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  const handleSendText = async () => {
    const clean = draft.trim();
    if (!clean || isSending) return;
    setIsSending(true);
    try {
      const result = await onSendMessage(conversation.id, clean, { kind: 'text' });
      if (result !== false) {
        setDraft('');
        setSelectedIcebreakerId(null);
        setSelectedIcebreakerText(null);
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleStartRecording = async () => {
    setShowPhotoTray(false);
    setPendingPhoto(null);
    setMediaNotice(null);
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        const msg =
          'Permita o acesso ao microfone nas configurações do aparelho para gravar mensagens de voz.';
        setMediaNotice(msg);
        if (!perm.canAskAgain) {
          promptOpenSettings('Permissão de Microfone', msg);
        }
        return;
      }
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setRecordingSeconds(1);
      setIsRecording(true);
    } catch {
      setMediaNotice(
        'Não foi possível iniciar a gravação de áudio neste aparelho. Você pode enviar texto ou foto.'
      );
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  };

  const handleCancelRecording = async () => {
    const activeRec = recordingRef.current;
    recordingRef.current = null;
    setIsRecording(false);
    setRecordingSeconds(0);
    if (activeRec) {
      try {
        await activeRec.stopAndUnloadAsync();
      } catch {
        // ignora erro ao descartar gravação
      }
    }
    try {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
    } catch {
      // ignora
    }
  };

  const handleSendAudio = async () => {
    if (isSending) return;
    const activeRec = recordingRef.current;
    recordingRef.current = null;
    const duration = clampAudioDuration(recordingSeconds);
    setIsRecording(false);
    setRecordingSeconds(0);

    let recordedUri: string | undefined;
    if (activeRec) {
      try {
        await activeRec.stopAndUnloadAsync();
        recordedUri = activeRec.getURI() ?? undefined;
      } catch {
        // ignora erro ao finalizar gravação
      }
    }
    try {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
    } catch {
      // ignora
    }

    if (!recordedUri) {
      setMediaNotice('Não foi possível salvar o áudio gravado. Tente novamente.');
      return;
    }

    setIsSending(true);
    try {
      const ok = await onSendMessage(
        conversation.id,
        `Mensagem de voz (${formatDuration(duration)})`,
        {
          kind: 'audio',
          audioDurationSec: duration,
          audioUri: recordedUri,
          mimeType: Platform.OS === 'web' ? 'audio/webm' : 'audio/mp4',
        }
      );
      if (ok === false) {
        setMediaNotice('Não foi possível enviar o áudio agora. Tente novamente.');
      } else if (Platform.OS !== 'web' && recordedUri.startsWith('file://')) {
        void FileSystem.deleteAsync(recordedUri, { idempotent: true }).catch(() => undefined);
      }
    } finally {
      setIsSending(false);
    }
  };
  handleSendAudioRef.current = handleSendAudio;

  const handleTogglePlayAudio = async (msg: ChatMessage) => {
    if (playingMessageId === msg.id) {
      const currentSound = soundRef.current;
      soundRef.current = null;
      setPlayingMessageId(null);
      if (currentSound) {
        void currentSound.stopAsync().then(() => currentSound.unloadAsync()).catch(() => undefined);
      }
      return;
    }

    if (soundRef.current) {
      const prev = soundRef.current;
      soundRef.current = null;
      void prev.stopAsync().then(() => prev.unloadAsync()).catch(() => undefined);
    }

    if (!msg.audioUri) {
      setMediaNotice('Este áudio ainda está sendo carregado ou não possui arquivo anexado.');
      return;
    }

    try {
      setMediaNotice(null);
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      });
      const { sound } = await Audio.Sound.createAsync(
        { uri: msg.audioUri },
        { shouldPlay: true }
      );
      soundRef.current = sound;
      setPlayingMessageId(msg.id);
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          setPlayingMessageId((curr) => (curr === msg.id ? null : curr));
          void sound.unloadAsync().catch(() => undefined);
          if (soundRef.current === sound) {
            soundRef.current = null;
          }
        }
      });
    } catch {
      setPlayingMessageId(null);
      setMediaNotice('Não foi possível reproduzir esta mensagem de voz agora.');
    }
  };

  const handlePickPhotoFromLibrary = async () => {
    setMediaNotice(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        const msg = 'Permita o acesso às fotos do aparelho para escolher uma imagem.';
        setMediaNotice(msg);
        if (!perm.canAskAgain) {
          promptOpenSettings('Permissão de Fotos', msg);
        }
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.78,
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        const asset = result.assets[0];
        setPendingPhoto({
          uri: asset.uri,
          mimeType: asset.mimeType || 'image/jpeg',
          label: asset.fileName || 'Foto enviada',
        });
      }
    } catch {
      setMediaNotice('Não foi possível abrir a galeria de fotos agora.');
    }
  };

  const handleTakePhotoWithCamera = async () => {
    setMediaNotice(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        const msg = 'Permita o acesso à câmera do aparelho para tirar uma foto.';
        setMediaNotice(msg);
        if (!perm.canAskAgain) {
          promptOpenSettings('Permissão de Câmera', msg);
        }
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.78,
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        const asset = result.assets[0];
        setPendingPhoto({
          uri: asset.uri,
          mimeType: asset.mimeType || 'image/jpeg',
          label: 'Foto da câmera',
        });
      }
    } catch {
      setMediaNotice('Não foi possível abrir a câmera agora.');
    }
  };

  const handleSendSelectedPhoto = async () => {
    if (!pendingPhoto || isSending) return;
    setIsSending(true);
    try {
      const ok = await onSendMessage(conversation.id, draft.trim() || pendingPhoto.label, {
        kind: 'photo',
        photoUrl: pendingPhoto.uri,
        mimeType: pendingPhoto.mimeType,
      });
      if (ok !== false) {
        setPendingPhoto(null);
        setShowPhotoTray(false);
        setDraft('');
        setMediaNotice(null);
      } else {
        setMediaNotice('Não foi possível enviar a foto agora. Tente novamente.');
      }
    } finally {
      setIsSending(false);
    }
  };

  const initials = conversation.fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const safetyBannerBg = isDark ? '#2D2416' : '#FEF6DC';
  const safetyBannerText = isDark ? '#F5DFAA' : '#5B4318';

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: palette.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Cabeçalho fiel ao frame Chat_Conversa_Individual */}
      <View
        style={[
          styles.header,
          { backgroundColor: palette.surface, borderBottomColor: palette.border },
        ]}
      >
        <TouchableOpacity
          onPress={onBackToList}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Voltar para Conversas"
          style={[
            styles.headerCircleBtn,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <ChevronLeftIcon size={22} color={palette.textPrimary} />
        </TouchableOpacity>

        <View style={styles.contactBlock}>
          <View style={styles.headerAvatarWrap}>
            {!imgError && conversation.photoUrl ? (
              <Image
                source={{ uri: conversation.photoUrl }}
                style={styles.headerAvatar}
                onError={() => setImgError(true)}
              />
            ) : (
              <View
                style={[
                  styles.headerAvatarFallback,
                  { backgroundColor: palette.primarySoft, borderColor: palette.border },
                ]}
              >
                <Text style={[styles.initials, { color: palette.primaryText }]}>
                  {initials}
                </Text>
              </View>
            )}
            {conversation.verified ? (
              <View
                accessibilityLabel="Perfil verificado"
                style={[
                  styles.avatarVerifiedBadge,
                  { backgroundColor: palette.verifiedText, borderColor: palette.surface },
                ]}
              >
                <CheckIcon size={11} color="#FFFFFF" />
              </View>
            ) : null}
          </View>

          <View style={styles.contactTextCol}>
            <Text
              numberOfLines={1}
              style={[
                styles.contactName,
                { color: palette.textPrimary, fontSize: fs(19) },
              ]}
            >
              {conversation.fullName}, {conversation.age}
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.contactStatus,
                {
                  color: conversation.verified ? palette.verifiedText : palette.textSecondary,
                  fontSize: fs(13),
                },
              ]}
            >
              {conversation.verified
                ? `Verificado · ${conversation.city}`
                : conversation.city}
            </Text>
          </View>
        </View>

        {(onBlockContact || onReportContact) ? (
          <TouchableOpacity
            onPress={() => setShowMoreMenu(true)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`Opções de segurança para ${conversation.fullName}`}
            style={[
              styles.headerOptionsBtn,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <MoreHorizontalIcon size={18} color={palette.textPrimary} />
            <Text
              style={[
                styles.headerOptionsBtnText,
                { color: palette.textPrimary, fontSize: fs(13) },
              ]}
            >
              Opções
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Faixa suave e discreta contra pedidos financeiros + atalho Denúncia Rápida RF-12 */}
      <View
        style={[
          styles.safetyBanner,
          { backgroundColor: safetyBannerBg, borderBottomColor: palette.border },
        ]}
      >
        <Text
          style={[
            styles.safetyText,
            { color: safetyBannerText, fontSize: fs(14) },
          ]}
        >
          Nunca envie dinheiro, códigos ou dados do banco.
        </Text>
        {onReportContact ? (
          <TouchableOpacity
            onPress={() => onReportContact(conversation)}
            activeOpacity={0.78}
            accessibilityRole="button"
            accessibilityLabel={`Denunciar ${conversation.fullName}`}
            accessibilityHint="Abre a denúncia rápida com congelamento cautelar e bloqueio"
            style={[
              styles.reportSafetyBtn,
              {
                backgroundColor: palette.errorBg,
                borderColor: palette.errorText,
              },
            ]}
          >
            <ShieldAlertIcon size={16} color={palette.errorText} />
            <Text style={[styles.reportSafetyBtnText, { color: palette.errorText, fontSize: fs(13) }]}>
              Denunciar
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Corpo das mensagens */}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.messagesContainer}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {conversation.messages.length === 0 ? (
          <View style={styles.emptyConversationWrap}>
            {/* Cartão de conexão — frame Chat_Conversa_Individual */}
            <View
              style={[
                styles.connectionCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={styles.connectionHeaderRow}>
                <View style={styles.connectionTitleWrap}>
                  <HeartIcon size={18} color={palette.primaryText} filled />
                  <Text
                    style={[
                      styles.connectionTitle,
                      { color: palette.primaryText, fontSize: fs(15) },
                    ]}
                  >
                    Vocês se conectaram!
                  </Text>
                </View>
                <Text
                  style={[
                    styles.connectionSubtag,
                    { color: palette.textMuted, fontSize: fs(13) },
                  ]}
                >
                  No seu tempo
                </Text>
              </View>
              <Text
                style={[
                  styles.connectionBody,
                  { color: palette.textSecondary, fontSize: fs(14), lineHeight: fs(21) },
                ]}
              >
                Vocês dois gostam de {sharedHobbiesSummary}. Sintam-se à vontade para puxar
                assunto com calma.
              </Text>
            </View>

            {/* Pílula centralizada "Hoje" */}
            <View
              style={[
                styles.todayPill,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.todayPillText,
                  { color: palette.textSecondary, fontSize: fs(13) },
                ]}
              >
                Hoje
              </Text>
            </View>
          </View>
        ) : (
          conversation.messages.map((msg) => {
            const isMe = msg.sender === 'me';
            const isPlaying = playingMessageId === msg.id;

            return (
              <View
                key={msg.id}
                style={[
                  styles.messageGroup,
                  isMe ? styles.alignRight : styles.alignLeft,
                ]}
              >
                <View
                  style={[
                    styles.bubble,
                    isMe
                      ? {
                          backgroundColor: palette.primaryHover,
                          borderColor: palette.primaryHover,
                        }
                      : {
                          backgroundColor: palette.surface,
                          borderColor: palette.border,
                        },
                  ]}
                >
                  {msg.kind === 'photo' && msg.photoUrl ? (
                    <View style={styles.photoMsgWrap}>
                      <Image
                        source={{ uri: msg.photoUrl }}
                        style={styles.msgPhoto}
                        accessibilityLabel={msg.text}
                      />
                      <Text
                        style={[
                          styles.bubbleText,
                          {
                            color: isMe ? palette.textOnPrimary : palette.textPrimary,
                            fontSize: fs(16),
                          },
                        ]}
                      >
                        {msg.text}
                      </Text>
                    </View>
                  ) : msg.kind === 'audio' ? (
                    <TouchableOpacity
                      onPress={() => void handleTogglePlayAudio(msg)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={
                        isPlaying ? 'Pausar mensagem de voz' : 'Ouvir mensagem de voz'
                      }
                      style={styles.audioBubbleRow}
                    >
                      <View
                        style={[
                          styles.audioPlayCircle,
                          {
                            backgroundColor: isMe
                              ? palette.surface
                              : palette.primaryHover,
                          },
                        ]}
                      >
                        <PlayIcon
                          size={18}
                          color={isMe ? palette.primaryHover : '#FFFFFF'}
                        />
                      </View>

                      <View style={styles.waveformWrap}>
                        {WAVEFORM_BARS.map((barHeight, barIdx) => (
                          <View
                            key={barIdx}
                            style={[
                              styles.waveformBar,
                              {
                                height: barHeight,
                                backgroundColor: isMe
                                  ? isPlaying && barIdx % 2 === 0
                                    ? '#FFFFFF'
                                    : 'rgba(255,255,255,0.75)'
                                  : isPlaying && barIdx % 2 === 0
                                    ? palette.primary
                                    : palette.textSecondary,
                              },
                            ]}
                          />
                        ))}
                      </View>

                      <Text
                        style={[
                          styles.audioDuration,
                          {
                            color: isMe ? '#FFFFFF' : palette.textPrimary,
                            fontSize: fs(15),
                          },
                        ]}
                      >
                        {formatDuration(msg.audioDurationSec ?? 1)}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <Text
                      style={[
                        styles.bubbleText,
                        {
                          color: isMe ? palette.textOnPrimary : palette.textPrimary,
                          fontSize: fs(16),
                        },
                      ]}
                    >
                      {msg.text}
                    </Text>
                  )}
                </View>

                <Text
                  style={[
                    styles.metaOutside,
                    { color: palette.textMuted, fontSize: fs(13) },
                  ]}
                >
                  {msg.kind === 'audio'
                    ? `${msg.timestamp} • Mensagem de voz`
                    : isMe
                      ? msg.read
                        ? `${msg.timestamp} • Lida`
                        : `${msg.timestamp} • Enviada`
                      : msg.timestamp}
                </Text>

                {!isMe && msg.antifraudAlert && !dismissedAlertIds[msg.id] ? (
                  <View
                    accessibilityRole="alert"
                    style={[
                      styles.antifraudCard,
                      {
                        backgroundColor:
                          msg.antifraudAlert.escalatedWarning ||
                          msg.antifraudAlert.senderPreventivelySuspended
                            ? palette.errorBg
                            : safetyBannerBg,
                        borderColor:
                          msg.antifraudAlert.escalatedWarning ||
                          msg.antifraudAlert.senderPreventivelySuspended
                            ? palette.errorText
                            : isDark
                              ? '#8A6B2F'
                              : '#D6A441',
                      },
                    ]}
                  >
                    <View style={styles.antifraudHeader}>
                      <ShieldAlertIcon
                        size={18}
                        color={
                          msg.antifraudAlert.escalatedWarning ||
                          msg.antifraudAlert.senderPreventivelySuspended
                            ? palette.errorText
                            : safetyBannerText
                        }
                      />
                      <Text
                        style={[
                          styles.antifraudTitle,
                          {
                            color:
                              msg.antifraudAlert.escalatedWarning ||
                              msg.antifraudAlert.senderPreventivelySuspended
                                ? palette.errorText
                                : safetyBannerText,
                            fontSize: fs(15),
                          },
                        ]}
                      >
                        {msg.antifraudAlert.educationalTitle}
                      </Text>
                    </View>

                    <Text
                      style={[
                        styles.antifraudBody,
                        { color: palette.textPrimary, fontSize: fs(14) },
                      ]}
                    >
                      {msg.antifraudAlert.educationalMessage}
                    </Text>

                    {msg.antifraudAlert.auditTicketCode ? (
                      <Text
                        style={[
                          styles.antifraudMeta,
                          { color: palette.textSecondary, fontSize: fs(13) },
                        ]}
                      >
                        Protocolo de auditoria: {msg.antifraudAlert.auditTicketCode}
                      </Text>
                    ) : null}

                    <View style={styles.antifraudActions}>
                      <TouchableOpacity
                        onPress={() =>
                          setDismissedAlertIds((prev) => ({ ...prev, [msg.id]: true }))
                        }
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Entendi o aviso de segurança"
                        style={[
                          styles.antifraudBtnOutline,
                          {
                            backgroundColor: palette.surface,
                            borderColor: palette.borderStrong,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.antifraudBtnOutlineText,
                            { color: palette.textPrimary, fontSize: fs(14) },
                          ]}
                        >
                          Entendi
                        </Text>
                      </TouchableOpacity>

                      {onReportContact ? (
                        <TouchableOpacity
                          onPress={() =>
                            onReportContact(conversation, msg.antifraudAlert?.riskLabel)
                          }
                          activeOpacity={0.82}
                          accessibilityRole="button"
                          accessibilityLabel={`Denunciar ${conversation.fullName} agora`}
                          style={[styles.antifraudBtnDanger, { backgroundColor: '#8B1E28' }]}
                        >
                          <Text
                            style={[styles.antifraudBtnDangerText, { fontSize: fs(14) }]}
                          >
                            Denunciar
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      {mediaNotice ? (
        <View
          style={[
            styles.safetyBanner,
            { backgroundColor: palette.primarySoft, borderBottomColor: palette.border },
          ]}
        >
          <Text style={[styles.safetyText, { color: palette.textPrimary, fontSize: fs(14) }]}>
            {mediaNotice}
          </Text>
        </View>
      ) : null}

      {/* Bandeja acessível de envio de foto real (galeria ou câmera) */}
      {showPhotoTray && !isRecording ? (
        <View
          style={[
            styles.photoTray,
            { backgroundColor: palette.surface, borderTopColor: palette.border },
          ]}
        >
          <Text
            style={[
              styles.trayTitle,
              { color: palette.textPrimary, fontSize: fs(15) },
            ]}
          >
            Escolha uma foto do seu aparelho
          </Text>

          {pendingPhoto ? (
            <View style={styles.photoChoicesRow}>
              <View
                style={[
                  styles.photoChoiceCard,
                  {
                    backgroundColor: palette.primarySoft,
                    borderColor: palette.primary,
                  },
                ]}
              >
                <Image source={{ uri: pendingPhoto.uri }} style={styles.photoChoiceThumb} />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.photoChoiceLabel,
                    { color: palette.textPrimary, fontSize: fs(13) },
                  ]}
                >
                  {pendingPhoto.label}
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.trayActionsRow}>
              <TouchableOpacity
                onPress={() => void handlePickPhotoFromLibrary()}
                accessibilityRole="button"
                accessibilityLabel="Escolher foto da galeria"
                style={[
                  styles.trayBtnOutline,
                  { backgroundColor: palette.background, borderColor: palette.borderStrong },
                ]}
              >
                <CameraIcon size={18} color={palette.textPrimary} />
                <Text
                  style={[
                    styles.trayBtnText,
                    { color: palette.textPrimary, fontSize: fs(15) },
                  ]}
                >
                  Galeria
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => void handleTakePhotoWithCamera()}
                accessibilityRole="button"
                accessibilityLabel="Tirar foto com a câmera"
                style={[
                  styles.trayBtnOutline,
                  { backgroundColor: palette.background, borderColor: palette.borderStrong },
                ]}
              >
                <CameraIcon size={18} color={palette.textPrimary} />
                <Text
                  style={[
                    styles.trayBtnText,
                    { color: palette.textPrimary, fontSize: fs(15) },
                  ]}
                >
                  Câmera
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.trayActionsRow}>
            <TouchableOpacity
              onPress={() => {
                setPendingPhoto(null);
                setShowPhotoTray(false);
                setMediaNotice(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Cancelar envio de foto"
              style={[
                styles.trayBtnOutline,
                { backgroundColor: palette.background, borderColor: palette.borderStrong },
              ]}
            >
              <CloseXIcon size={18} color={palette.textPrimary} />
              <Text
                style={[
                  styles.trayBtnText,
                  { color: palette.textPrimary, fontSize: fs(15) },
                ]}
              >
                Cancelar
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void handleSendSelectedPhoto()}
              disabled={!pendingPhoto || isSending}
              accessibilityRole="button"
              accessibilityLabel="Enviar foto selecionada"
              style={[
                styles.trayBtnPrimary,
                {
                  backgroundColor:
                    pendingPhoto && !isSending ? palette.primaryHover : palette.border,
                },
              ]}
            >
              <SendIcon size={18} color={palette.textOnPrimary} />
              <Text
                style={[
                  styles.trayBtnText,
                  { color: palette.textOnPrimary, fontSize: fs(15) },
                ]}
              >
                {isSending ? 'Enviando...' : 'Enviar foto'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* RF-10: Cartão "Ideias para iniciar a conversa" — visível apenas enquanto o chat estiver vazio */}
      {shouldShowIcebreakerCard(conversation.messages.length, isRecording) ? (
        <IcebreakerCard
          status={icebreakerStatus}
          suggestions={icebreakerSuggestions}
          selectedId={selectedIcebreakerId}
          isRegenerateDisabled={isRegenerateDisabled}
          onSelectSuggestion={handleSelectIcebreaker}
          onRegenerate={() => {
            setSelectedIcebreakerId(null);
            setSelectedIcebreakerText(null);
            void handleRegenerateIcebreakers();
          }}
        />
      ) : null}

      {/* Rodapé: Gravação de voz (sem precisar segurar) OU Caixa ampla + [Foto] [Áudio] [Enviar →] */}
      {isRecording ? (
        <View
          style={[
            styles.recordingBar,
            { backgroundColor: palette.surface, borderTopColor: palette.border },
          ]}
        >
          <View style={styles.recordingStatusRow}>
            <View style={[styles.recordingDot, { backgroundColor: palette.primary }]} />
            <Text
              style={[
                styles.recordingTitle,
                { color: palette.textPrimary, fontSize: fs(16) },
              ]}
            >
              Gravando áudio • {formatDuration(recordingSeconds)}
            </Text>
          </View>

          <View style={styles.recordingActionsRow}>
            <TouchableOpacity
              onPress={handleCancelRecording}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Cancelar gravação de áudio"
              style={[
                styles.trayBtnOutline,
                { backgroundColor: palette.background, borderColor: palette.borderStrong },
              ]}
            >
              <CloseXIcon size={18} color={palette.textPrimary} />
              <Text
                style={[
                  styles.trayBtnText,
                  { color: palette.textPrimary, fontSize: fs(15) },
                ]}
              >
                Cancelar
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleSendAudio}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel="Enviar áudio gravado"
              style={[styles.trayBtnPrimary, { backgroundColor: palette.primaryHover }]}
            >
              <SendIcon size={18} color={palette.textOnPrimary} />
              <Text
                style={[
                  styles.trayBtnText,
                  { color: palette.textOnPrimary, fontSize: fs(15) },
                ]}
              >
                Enviar áudio
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View
          style={[
            styles.composerWrapper,
            { backgroundColor: palette.surface, borderTopColor: palette.border },
          ]}
        >
          <TouchableOpacity
            onPress={() => setShowPhotoTray((prev) => !prev)}
            activeOpacity={0.78}
            accessibilityRole="button"
            accessibilityLabel="Enviar foto"
            accessibilityState={{ expanded: showPhotoTray }}
            style={[
              styles.composerCircleOutlineBtn,
              {
                backgroundColor: showPhotoTray ? palette.primarySoft : palette.surface,
                borderColor: showPhotoTray ? palette.primary : palette.border,
              },
            ]}
          >
            <CameraIcon
              size={22}
              color={showPhotoTray ? palette.primaryText : palette.textSecondary}
            />
          </TouchableOpacity>

          <View
            style={[
              styles.inputPill,
              {
                backgroundColor: palette.background,
                borderColor: palette.border,
              },
            ]}
          >
            <TextInput
              ref={inputRef}
              value={draft}
              onChangeText={(text) => {
                setDraft(text);
                const reconciled = reconcileSelectionAfterManualEdit(
                  selectedIcebreakerId,
                  selectedIcebreakerText,
                  text
                );
                if (reconciled.selectedId !== selectedIcebreakerId) {
                  setSelectedIcebreakerId(reconciled.selectedId);
                  setSelectedIcebreakerText(reconciled.selectedText);
                }
              }}
              multiline
              maxLength={1000}
              placeholder="Inicie uma conversa..."
              placeholderTextColor={palette.textMuted}
              accessibilityLabel={`Escreva uma mensagem para ${firstName}`}
              style={[
                styles.inputBox,
                {
                  color: palette.textPrimary,
                  fontSize: fs(16),
                  lineHeight: fs(22),
                },
              ]}
            />
          </View>

          <TouchableOpacity
            onPress={handleStartRecording}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Gravar mensagem de voz"
            accessibilityHint="Toque uma vez para gravar áudio sem precisar segurar"
            style={[
              styles.composerMicBtn,
              { backgroundColor: palette.primarySoft },
            ]}
          >
            <MicIcon size={22} color={palette.primaryText} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleSendText}
            disabled={isSending || draft.trim().length === 0}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Enviar mensagem"
            accessibilityState={{ disabled: isSending || draft.trim().length === 0 }}
            style={[
              styles.circleActionBtn,
              {
                backgroundColor: palette.primary,
                opacity: isSending || draft.trim().length === 0 ? 0.55 : 1,
              },
            ]}
          >
            <SendIcon size={20} color={palette.textOnPrimary} />
          </TouchableOpacity>
        </View>
      )}

      {showMoreMenu && (
        <Modal
          visible={showMoreMenu}
          transparent
          animationType="fade"
          onRequestClose={() => setShowMoreMenu(false)}
        >
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.blockModalBox,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text
                style={[
                  styles.blockModalTitle,
                  { color: palette.textPrimary, fontSize: fs(19) },
                ]}
              >
                Opções da conversa
              </Text>
              {onBlockContact ? (
                <TouchableOpacity
                  onPress={() => {
                    setShowMoreMenu(false);
                    setShowBlockModal(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Bloquear ${conversation.fullName}`}
                  style={[styles.moreMenuOptionBtn, { borderColor: palette.border }]}
                >
                  <Text style={{ color: palette.textPrimary, fontSize: fs(16), fontWeight: '600' }}>
                    Bloquear {firstName}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {onReportContact ? (
                <TouchableOpacity
                  onPress={() => {
                    setShowMoreMenu(false);
                    onReportContact(conversation);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Denunciar ${conversation.fullName}`}
                  style={[styles.moreMenuOptionBtn, { borderColor: palette.errorText }]}
                >
                  <Text style={{ color: palette.errorText, fontSize: fs(16), fontWeight: '700' }}>
                    Denunciar {firstName}
                  </Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() => setShowMoreMenu(false)}
                accessibilityRole="button"
                accessibilityLabel="Fechar opções da conversa"
                style={[styles.moreMenuOptionBtn, { borderColor: palette.border }]}
              >
                <Text style={{ color: palette.textSecondary, fontSize: fs(15), fontWeight: '600' }}>
                  Fechar
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}

      {showBlockModal && (
        <Modal
          visible={showBlockModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowBlockModal(false)}
        >
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.blockModalBox,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <View style={[styles.blockBadge, { backgroundColor: palette.primarySoft }]}>
                <Text style={[styles.blockBadgeText, { color: palette.primaryText }]}>
                  Segurança e Privacidade
                </Text>
              </View>

              <Text style={[styles.blockModalTitle, { color: palette.textPrimary, fontSize: fs(20) }]}>
                Bloquear {conversation.fullName}?
              </Text>

              <Text style={[styles.blockModalBody, { color: palette.textSecondary, fontSize: fs(15) }]}>
                Ao confirmar, essa conversa será encerrada e vocês não verão mais o perfil um do outro no aplicativo. Essa pessoa não receberá nenhum aviso.
              </Text>

              <View style={styles.blockModalActions}>
                <TouchableOpacity
                  onPress={() => setShowBlockModal(false)}
                  style={[styles.modalCancelBtn, { borderColor: palette.border }]}
                  accessibilityRole="button"
                  accessibilityLabel="Cancelar e manter contato"
                >
                  <Text style={[styles.modalCancelBtnText, { color: palette.textPrimary, fontSize: fs(15) }]}>
                    Cancelar
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    if (blockSecondsLeft > 0) return;
                    setShowBlockModal(false);
                    onBlockContact?.(conversation.profileId, conversation.fullName);
                  }}
                  disabled={blockSecondsLeft > 0}
                  style={[
                    styles.modalConfirmBlockBtn,
                    {
                      backgroundColor:
                        blockSecondsLeft > 0
                          ? isDark
                            ? '#563940'
                            : '#C7A9B0'
                          : '#8B1E28',
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: blockSecondsLeft > 0 }}
                  accessibilityLabel={
                    blockSecondsLeft > 0
                      ? `Aguarde ${blockSecondsLeft} segundos para confirmar bloqueio`
                      : 'Confirmar bloqueio'
                  }
                >
                  <Text style={[styles.modalConfirmBlockBtnText, { fontSize: fs(15) }]}>
                    {blockSecondsLeft > 0
                      ? `Aguarde ${blockSecondsLeft}s...`
                      : 'Confirmar bloqueio'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 8,
  },
  backIconBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactBlock: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  headerAvatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontWeight: '700',
    fontSize: 16,
  },
  contactTextCol: {
    flex: 1,
    gap: 2,
  },
  contactName: {
    fontWeight: '800',
  },
  contactStatus: {
    fontWeight: '700',
  },
  safetyBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  safetyText: {
    flex: 1,
    minWidth: 180,
    fontWeight: '600',
    lineHeight: 20,
  },
  reportSafetyBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  reportSafetyBtnText: {
    fontWeight: '800',
  },
  antifraudCard: {
    width: '92%',
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 14,
    gap: 10,
    marginTop: 4,
  },
  antifraudHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  antifraudTitle: {
    flex: 1,
    fontWeight: '800',
    lineHeight: 21,
  },
  antifraudBody: {
    lineHeight: 21,
  },
  antifraudMeta: {
    fontWeight: '700',
  },
  antifraudActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  antifraudBtnOutline: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  antifraudBtnOutlineText: {
    fontWeight: '700',
  },
  antifraudBtnDanger: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  antifraudBtnDangerText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  messagesContainer: {
    flexGrow: 1,
    padding: 16,
    gap: 16,
  },
  emptyHistoryBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  emptyHistoryText: {
    textAlign: 'center',
    lineHeight: 24,
  },
  messageGroup: {
    width: '100%',
    gap: 6,
  },
  alignLeft: {
    alignItems: 'flex-start',
  },
  alignRight: {
    alignItems: 'flex-end',
  },
  bubble: {
    maxWidth: '86%',
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  bubbleText: {
    lineHeight: 24,
  },
  metaOutside: {
    fontWeight: '500',
    paddingHorizontal: 4,
  },
  photoMsgWrap: {
    gap: 10,
  },
  msgPhoto: {
    width: 230,
    height: 155,
    borderRadius: 12,
  },
  audioBubbleRow: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  audioPlayCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveformWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
  },
  waveformBar: {
    width: 3.5,
    borderRadius: 2,
  },
  audioDuration: {
    fontWeight: '700',
    marginLeft: 2,
  },
  photoTray: {
    borderTopWidth: 1.5,
    padding: 14,
    gap: 12,
  },
  trayTitle: {
    fontWeight: '700',
  },
  photoChoicesRow: {
    flexDirection: 'row',
    gap: 10,
  },
  photoChoiceCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 8,
    alignItems: 'center',
    gap: 6,
  },
  photoChoiceThumb: {
    width: '100%',
    height: 76,
    borderRadius: 10,
  },
  photoChoiceLabel: {
    fontWeight: '600',
    textAlign: 'center',
  },
  trayActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  recordingBar: {
    borderTopWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  recordingStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  recordingDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  recordingTitle: {
    fontWeight: '700',
  },
  recordingActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  trayBtnOutline: {
    flex: 1,
    minHeight: 50,
    borderRadius: 16,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  trayBtnPrimary: {
    flex: 1,
    minHeight: 50,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  trayBtnText: {
    fontWeight: '700',
  },
  composerWrapper: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderTopWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  inputPill: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    maxHeight: 124,
    borderRadius: 24,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  inputBox: {
    flex: 1,
    minHeight: 36,
    maxHeight: 108,
    paddingVertical: 4,
    textAlignVertical: 'center',
  },
  pillCameraBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleActionBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockHeaderBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  blockHeaderBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  blockModalBox: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 22,
    gap: 14,
  },
  blockBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  blockBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  blockModalTitle: {
    fontWeight: '800',
  },
  blockModalBody: {
    lineHeight: 22,
  },
  blockModalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  modalCancelBtnText: {
    fontWeight: '600',
  },
  modalConfirmBlockBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  modalConfirmBlockBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  emptyConversationWrap: {
    gap: 14,
    paddingTop: 4,
  },
  connectionCard: {
    borderRadius: 16,
    borderWidth: 1.2,
    padding: 16,
    gap: 8,
  },
  connectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  connectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  connectionTitle: {
    fontWeight: '700',
  },
  connectionSubtag: {
    fontWeight: '500',
  },
  connectionBody: {
    fontWeight: '400',
  },
  todayPill: {
    alignSelf: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  todayPillText: {
    fontWeight: '600',
  },
  composerCircleOutlineBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: TOUCH_TARGET_MIN / 2,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCircleBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: TOUCH_TARGET_MIN / 2,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarWrap: {
    position: 'relative',
  },
  avatarVerifiedBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerOptionsBtn: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: TOUCH_TARGET_MIN / 2,
    borderWidth: 1.2,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  headerOptionsBtnText: {
    fontWeight: '700',
  },
  moreMenuOptionBtn: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: 12,
    borderWidth: 1.2,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerMicBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: TOUCH_TARGET_MIN / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
