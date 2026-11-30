import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { buildIcebreakerSuggestions, getHobbyLabel } from '../../services/wave2Service';
import type { ChatThread, OutgoingMessagePayload } from '../../types/wave2';

interface SimplifiedChatRF07Props {
  threads: ChatThread[];
  isLoading?: boolean;
  isSendingDisabled?: boolean;
  activeThreadId: string | null;
  onSelectThread: (contactId: string) => void;
  onSendMessage: (
    contactId: string,
    payload: string | OutgoingMessagePayload
  ) => Promise<boolean> | boolean | void;
  onRequestBlock: (thread: ChatThread) => void;
  onRequestReport: (thread: ChatThread, suggestedRiskLabel?: string) => void;
  onRequestIcebreakers?: (thread: ChatThread) => Promise<string[]>;
  onGoToDiscover: () => void;
}

const MAX_CHAT_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_CHAT_IMAGE_DIMENSION = 1600;
const MAX_AUDIO_RECORDING_SECONDS = 600;

function stripImageExifViaCanvas(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const tempUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { naturalWidth: width, naturalHeight: height } = img;
        if (width > MAX_CHAT_IMAGE_DIMENSION || height > MAX_CHAT_IMAGE_DIMENSION) {
          const ratio = Math.min(
            MAX_CHAT_IMAGE_DIMENSION / width,
            MAX_CHAT_IMAGE_DIMENSION / height
          );
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas indisponível'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(tempUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      reject(new Error('Falha ao carregar imagem'));
    };
    img.src = tempUrl;
  });
}
const AUDIO_MIME_CANDIDATES = [
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
];

function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  return AUDIO_MIME_CANDIDATES.find((mime) => {
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  });
}

function canBrowserPlayAudioUrl(audioUrl: string): boolean {
  if (typeof document === 'undefined') return true;
  const match = /^data:(audio\/[^;,]+)/i.exec(audioUrl);
  if (!match) return true;
  const probe = document.createElement('audio');
  if (typeof probe.canPlayType !== 'function') return true;
  return probe.canPlayType(match[1]) !== '';
}

function formatSeconds(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds)
    ? Math.min(MAX_AUDIO_RECORDING_SECONDS, Math.max(0, Math.floor(totalSeconds)))
    : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SimplifiedChatRF07({
  threads,
  isLoading = false,
  isSendingDisabled = false,
  activeThreadId,
  onSelectThread,
  onSendMessage,
  onRequestBlock,
  onRequestReport,
  onRequestIcebreakers,
  onGoToDiscover,
}: SimplifiedChatRF07Props) {
  const [draftByContact, setDraftByContact] = useState<Record<string, string>>({});
  const [mobileViewingChat, setMobileViewingChat] = useState(Boolean(activeThreadId));
  const [pendingImageByContact, setPendingImageByContact] = useState<
    Record<string, { url: string; name: string } | null>
  >({});
  const [failedAudioByContact, setFailedAudioByContact] = useState<
    Record<string, { url: string; durationLabel: string } | null>
  >({});
  const [isSending, setIsSending] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [unplayableAudioIds, setUnplayableAudioIds] = useState<Record<string, boolean>>({});
  const [dismissedAlertIds, setDismissedAlertIds] = useState<Record<string, boolean>>({});
  const [aiSuggestionsByContact, setAiSuggestionsByContact] = useState<Record<string, string[]>>({});
  const [isLoadingIcebreakers, setIsLoadingIcebreakers] = useState(false);
  const [icebreakerError, setIcebreakerError] = useState<string | null>(null);
  const sendingBlocked = isSending || isSendingDisabled;

  const isMountedRef = useRef(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const recordingTimerRef = useRef<number | null>(null);
  const cancelRecordingFlagRef = useRef(false);
  const recordingSecondsRef = useRef(0);
  const isStartingRecordingRef = useRef(false);

  const activeThread =
    threads.find((item) => item.contactId === activeThreadId) ?? threads[0] ?? null;
  const activeContactId = activeThread?.contactId ?? null;
  const draft = activeContactId ? (draftByContact[activeContactId] ?? '') : '';
  const pendingImage = activeContactId ? (pendingImageByContact[activeContactId] ?? null) : null;
  const failedAudio = activeContactId ? (failedAudioByContact[activeContactId] ?? null) : null;

  function setDraftForContact(contactId: string, value: string) {
    setDraftByContact((prev) => ({ ...prev, [contactId]: value }));
  }

  function setPendingImageForContact(
    contactId: string,
    value: { url: string; name: string } | null
  ) {
    setPendingImageByContact((prev) => ({ ...prev, [contactId]: value }));
  }

  function setFailedAudioForContact(
    contactId: string,
    value: { url: string; durationLabel: string } | null
  ) {
    setFailedAudioByContact((prev) => ({ ...prev, [contactId]: value }));
  }

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancelRecordingFlagRef.current = true;
      if (recordingTimerRef.current !== null) {
        window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignora se já finalizado
        }
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (activeThreadId) {
      setMobileViewingChat(true);
    }
  }, [activeThreadId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeThread?.contactId, activeThread?.messages.length]);

  function cleanupRecordingStream() {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    mediaRecorderRef.current = null;
    if (isMountedRef.current) {
      setIsRecording(false);
      setRecordingSeconds(0);
    }
    recordingSecondsRef.current = 0;
  }

  function handleSelect(contactId: string) {
    onSelectThread(contactId);
    setMobileViewingChat(true);
    setMediaNotice(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeThread || sendingBlocked) return;
    const contactId = activeThread.contactId;
    const trimmed = draft.trim();
    if (!trimmed && !pendingImage) return;

    setIsSending(true);
    try {
      if (pendingImage) {
        const ok = await onSendMessage(contactId, {
          text: trimmed,
          imageUrl: pendingImage.url,
          imageName: pendingImage.name,
        });
        if (ok !== false && isMountedRef.current) {
          setPendingImageForContact(contactId, null);
          setDraftForContact(contactId, '');
          setMediaNotice(null);
        }
        return;
      }

      const ok = await onSendMessage(contactId, trimmed);
      if (ok !== false && isMountedRef.current) {
        setDraftForContact(contactId, '');
        setMediaNotice(null);
      }
    } finally {
      if (isMountedRef.current) {
        setIsSending(false);
      }
    }
  }

  function handleIcebreakerClick(contactId: string, suggestion: string) {
    if (sendingBlocked) return;
    // RF-10: preenche com 1 toque sem nunca enviar automaticamente sem confirmação
    setDraftForContact(contactId, suggestion);
    setIcebreakerError(null);
    window.setTimeout(() => {
      messageInputRef.current?.focus();
    }, 30);
  }

  async function handleRequestBeyondAssistant() {
    if (!activeThread || isLoadingIcebreakers || sendingBlocked) return;
    const contactId = activeThread.contactId;
    setIsLoadingIcebreakers(true);
    setIcebreakerError(null);
    try {
      let suggestions: string[] = [];
      if (onRequestIcebreakers) {
        suggestions = await onRequestIcebreakers(activeThread);
      }
      if (!suggestions || suggestions.length === 0) {
        suggestions = buildIcebreakerSuggestions(activeThread);
      }
      if (isMountedRef.current) {
        setAiSuggestionsByContact((prev) => ({
          ...prev,
          [contactId]: suggestions.slice(0, 3),
        }));
      }
    } catch {
      const localFallback = buildIcebreakerSuggestions(activeThread);
      if (isMountedRef.current) {
        setAiSuggestionsByContact((prev) => ({
          ...prev,
          [contactId]: localFallback.slice(0, 3),
        }));
        setIcebreakerError(null);
      }
    } finally {
      if (isMountedRef.current) {
        setIsLoadingIcebreakers(false);
      }
    }
  }

  async function handleRetryFailedAudio() {
    if (!activeThread || !failedAudio || sendingBlocked) return;
    const contactId = activeThread.contactId;
    setIsSending(true);
    setMediaNotice(null);
    try {
      const ok = await onSendMessage(contactId, {
        text: '',
        audioUrl: failedAudio.url,
        audioDurationLabel: failedAudio.durationLabel,
      });
      if (ok !== false && isMountedRef.current) {
        setFailedAudioForContact(contactId, null);
      } else if (isMountedRef.current) {
        setMediaNotice('Não foi possível reenviar o áudio agora. Tente novamente em instantes.');
      }
    } finally {
      if (isMountedRef.current) {
        setIsSending(false);
      }
    }
  }

  function handlePhotoPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !activeThread || sendingBlocked) return;
    const targetContactId = activeThread.contactId;

    if (!file.type.startsWith('image/')) {
      setMediaNotice('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).');
      return;
    }
    if (file.size > MAX_CHAT_IMAGE_BYTES) {
      setMediaNotice('A foto escolhida é muito grande. Use uma imagem de até 5 MB.');
      return;
    }

    void stripImageExifViaCanvas(file)
      .then((cleanDataUrl) => {
        if (isMountedRef.current) {
          setPendingImageForContact(targetContactId, { url: cleanDataUrl, name: file.name });
          setMediaNotice(null);
        }
      })
      .catch(() => {
        if (isMountedRef.current) {
          setMediaNotice('Não foi possível preparar a foto escolhida. Tente selecionar outra imagem.');
        }
      });
  }

  async function handleStartRecording() {
    if (
      !activeThread ||
      sendingBlocked ||
      isRecording ||
      isStartingRecordingRef.current ||
      streamRef.current ||
      mediaRecorderRef.current
    ) {
      return;
    }
    setMediaNotice(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMediaNotice(
        'Seu navegador não suporta gravação de áudio aqui. Você pode enviar mensagens por texto ou foto.'
      );
      return;
    }

    isStartingRecordingRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!isMountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      audioChunksRef.current = [];
      cancelRecordingFlagRef.current = false;

      const preferredMime = pickSupportedAudioMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      const targetContactId = activeThread.contactId;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelRecordingFlagRef.current;
        const clampedSeconds = Math.min(
          MAX_AUDIO_RECORDING_SECONDS,
          Math.max(1, Number.isFinite(recordingSecondsRef.current) ? recordingSecondsRef.current : 1)
        );
        const durationLabel = formatSeconds(clampedSeconds);
        const chunks = [...audioChunksRef.current];
        cleanupRecordingStream();

        if (wasCancelled || chunks.length === 0) {
          return;
        }

        const resolvedMime = (recorder.mimeType || preferredMime || 'audio/mp4').split(';')[0];
        const blob = new Blob(chunks, { type: resolvedMime });
        const reader = new FileReader();
        reader.onerror = () => {
          if (isMountedRef.current) {
            setMediaNotice('Não foi possível preparar o áudio gravado. Tente gravar novamente.');
          }
        };
        reader.onloadend = () => {
          if (typeof reader.result !== 'string' || !isMountedRef.current) return;
          const audioDataUrl = reader.result;
          void (async () => {
            setIsSending(true);
            try {
              const ok = await onSendMessage(targetContactId, {
                text: '',
                audioUrl: audioDataUrl,
                audioDurationLabel: durationLabel,
              });
              if (ok === false && isMountedRef.current) {
                setFailedAudioForContact(targetContactId, {
                  url: audioDataUrl,
                  durationLabel,
                });
                setMediaNotice(
                  'Não foi possível enviar o áudio agora. Ele foi mantido abaixo para você tentar novamente.'
                );
              } else if (isMountedRef.current) {
                setFailedAudioForContact(targetContactId, null);
              }
            } finally {
              if (isMountedRef.current) {
                setIsSending(false);
              }
            }
          })();
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingSecondsRef.current = 0;
      recordingTimerRef.current = window.setInterval(() => {
        recordingSecondsRef.current += 1;
        setRecordingSeconds(recordingSecondsRef.current);
        if (recordingSecondsRef.current >= MAX_AUDIO_RECORDING_SECONDS) {
          setMediaNotice('Limite de 10 minutos atingido. Enviando seu áudio.');
          handleStopAndSendRecording();
        }
      }, 1000);
    } catch {
      cleanupRecordingStream();
      if (isMountedRef.current) {
        setMediaNotice(
          'Não foi possível acessar o microfone. Verifique a permissão no navegador e tente novamente.'
        );
      }
    } finally {
      isStartingRecordingRef.current = false;
    }
  }

  function handleStopAndSendRecording() {
    cancelRecordingFlagRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecordingStream();
    }
  }

  function handleCancelRecording() {
    cancelRecordingFlagRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecordingStream();
    }
  }

  if (isLoading && threads.length === 0) {
    return (
      <section className="wave2-section" aria-label="Conversas">
        <div className="wave2-empty-card" role="status" aria-live="polite">
          <h1 className="wave2-empty-card__title">Carregando suas conversas...</h1>
          <p className="wave2-empty-card__text">
            Aguarde um instante enquanto buscamos suas mensagens protegidas.
          </p>
        </div>
      </section>
    );
  }

  if (threads.length === 0) {
    return (
      <section className="wave2-section" aria-label="Conversas">
        <div className="wave2-empty-card">
          <h1 className="wave2-empty-card__title">Nenhuma conversa ainda</h1>
          <p className="wave2-empty-card__text">
            Curta pessoas na aba Descobrir para começar a conversar por aqui.
          </p>
          <div className="wave2-empty-card__actions">
            <button type="button" className="btn btn--primary" onClick={onGoToDiscover}>
              Ir para Descobrir
            </button>
          </div>
        </div>
      </section>
    );
  }

  const icebreakers = activeThread ? buildIcebreakerSuggestions(activeThread) : [];
  const canSubmit = draft.trim().length > 0 || pendingImage !== null;

  return (
    <section className="wa-chat-section" aria-label="Conversas">
      <div className={`wa-shell${mobileViewingChat ? ' wa-shell--chat-open' : ''}`}>
        {/* Coluna Esquerda: Lista de Conexões (estilo WhatsApp Web) */}
        <aside className="wa-sidebar" aria-label="Suas conexões">
          <header className="wa-sidebar__header">
            <h1 className="wa-sidebar__title">Conversas</h1>
            <span className="wa-sidebar__count">{threads.length}</span>
          </header>

          <ul className="wa-thread-list">
            {threads.map((thread) => {
              const isSelected = activeThread?.contactId === thread.contactId;
              const lastMsg = thread.messages[thread.messages.length - 1];
              const previewText = lastMsg
                ? lastMsg.text ||
                  (lastMsg.audioUrl
                    ? `Mensagem de voz (${lastMsg.audioDurationLabel || '00:01'})`
                    : lastMsg.imageUrl
                      ? 'Foto enviada'
                      : '')
                : 'Nova conexão — envie uma mensagem';

              return (
                <li key={thread.contactId}>
                  <button
                    type="button"
                    className={`wa-thread-item${isSelected ? ' wa-thread-item--active' : ''}`}
                    onClick={() => handleSelect(thread.contactId)}
                    aria-current={isSelected ? 'true' : undefined}
                  >
                    <img
                      src={thread.contactAvatarUrl}
                      alt=""
                      className="wa-thread-item__avatar"
                      aria-hidden="true"
                    />
                    <div className="wa-thread-item__body">
                      <div className="wa-thread-item__top">
                        <strong className="wa-thread-item__name">{thread.contactName}</strong>
                        {lastMsg && (
                          <span className="wa-thread-item__time">{lastMsg.sentAt}</span>
                        )}
                      </div>
                      <div className="wa-thread-item__bottom">
                        <span className="wa-thread-item__preview">{previewText}</span>
                        {thread.unreadCount > 0 && (
                          <span
                            className="chat-unread-badge"
                            aria-label={`${thread.unreadCount} ${
                              thread.unreadCount === 1 ? 'mensagem não lida' : 'mensagens não lidas'
                            }`}
                          >
                            {thread.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Coluna Direita: Área Ampla de Conversa */}
        {activeThread && (
          <div className="wa-main">
            <header className="wa-main__header">
              <button
                type="button"
                className="wa-mobile-back"
                onClick={() => setMobileViewingChat(false)}
                aria-label="Voltar para lista de conversas"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m15 18-6-6 6-6" />
                </svg>
                <span>Conversas</span>
              </button>

              <div className="wa-main__contact">
                <img
                  src={activeThread.contactAvatarUrl}
                  alt={`Foto de ${activeThread.contactName}`}
                  className="wa-main__avatar"
                />
                <div>
                  <h2 className="wa-main__name">
                    {activeThread.contactName}, {activeThread.contactAge}
                  </h2>
                  <p className="wa-main__meta">
                    {activeThread.contactCity} • {activeThread.contactGoal}
                  </p>
                </div>
              </div>

              <div className="wa-main__header-actions">
                <button
                  type="button"
                  className="btn btn--secondary chat-block-btn"
                  onClick={() => onRequestReport(activeThread)}
                >
                  Denunciar
                </button>
                <button
                  type="button"
                  className="btn btn--secondary chat-block-btn"
                  onClick={() => onRequestBlock(activeThread)}
                >
                  Bloquear contato
                </button>
              </div>
            </header>

            <div className="wa-safety-bar" role="note">
              Converse com calma por aqui e nunca envie dinheiro, códigos ou dados bancários.
            </div>

            {activeThread.sharedHobbies.length > 0 && (
              <div className="wa-shared-bar">
                <span className="wa-shared-bar__label">Em comum:</span>
                {activeThread.sharedHobbies.map((hobbyId) => (
                  <span key={hobbyId} className="candidate-hobby-chip candidate-hobby-chip--shared">
                    {getHobbyLabel(hobbyId)}
                  </span>
                ))}
              </div>
            )}

            <div
              className="wa-messages"
              role="log"
              aria-live="polite"
              aria-label="Mensagens da conversa"
            >
              {activeThread.messages.length === 0 ? (
                <div className="wa-empty-thread">
                  <p>Escolha uma frase para começar a conversa ou escreva abaixo:</p>
                  <div className="chat-icebreakers">
                    {icebreakers.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        className="chat-icebreaker-btn"
                        disabled={sendingBlocked}
                        onClick={() => void handleIcebreakerClick(activeThread.contactId, suggestion)}
                      >
                        “{suggestion}”
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                activeThread.messages.map((msg) => {
                  const showAntifraudCard =
                    msg.sender === 'them' &&
                    Boolean(msg.antifraudAlert) &&
                    !dismissedAlertIds[msg.id];

                  return (
                    <div
                      key={msg.id}
                      className={`chat-bubble-row chat-bubble-row--${msg.sender}`}
                    >
                      <div className="chat-message-group">
                        <div className={`chat-bubble chat-bubble--${msg.sender}`}>
                          {msg.imageUrl && (
                            <img
                              src={msg.imageUrl}
                              alt={msg.imageName || 'Foto enviada na conversa'}
                              className="chat-bubble__image"
                            />
                          )}
                          {msg.audioUrl && (
                            <div className="chat-bubble__audio-wrap">
                              <span className="chat-bubble__audio-label">
                                Mensagem de voz ({msg.audioDurationLabel || '00:01'})
                              </span>
                              {unplayableAudioIds[msg.id] || !canBrowserPlayAudioUrl(msg.audioUrl) ? (
                                <p className="chat-bubble__text">
                                  Este áudio não pode ser tocado neste navegador.
                                </p>
                              ) : (
                                <audio
                                  controls
                                  src={msg.audioUrl}
                                  className="chat-bubble__audio"
                                  aria-label="Reproduzir mensagem de voz"
                                  onError={() =>
                                    setUnplayableAudioIds((prev) => ({ ...prev, [msg.id]: true }))
                                  }
                                />
                              )}
                            </div>
                          )}
                          {msg.text && <p className="chat-bubble__text">{msg.text}</p>}
                          <span className="chat-bubble__time">
                            {msg.sentAt} {msg.sender === 'me' ? '• Enviada' : ''}
                          </span>
                        </div>

                        {showAntifraudCard && msg.antifraudAlert && (
                          <aside
                            className={`chat-antifraud-card${
                              msg.antifraudAlert.escalatedWarning ||
                              msg.antifraudAlert.senderPreventivelySuspended
                                ? ' chat-antifraud-card--escalated'
                                : ''
                            }`}
                            role="note"
                            aria-label="Dica de Segurança do Anjo da Guarda"
                          >
                            <div className="chat-antifraud-card__header">
                              <svg
                                viewBox="0 0 24 24"
                                width="22"
                                height="22"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                <path d="M12 8v4" />
                                <path d="M12 16h.01" />
                              </svg>
                              <strong className="chat-antifraud-card__title">
                                {msg.antifraudAlert.educationalTitle}
                              </strong>
                            </div>
                            <p className="chat-antifraud-card__body">
                              {msg.antifraudAlert.educationalMessage}
                            </p>
                            {msg.antifraudAlert.auditTicketCode && (
                              <p className="chat-antifraud-card__meta">
                                Protocolo de auditoria: <strong>{msg.antifraudAlert.auditTicketCode}</strong>
                              </p>
                            )}
                            <div className="chat-antifraud-card__actions">
                              <button
                                type="button"
                                className="btn btn--secondary chat-antifraud-card__btn"
                                onClick={() =>
                                  setDismissedAlertIds((prev) => ({ ...prev, [msg.id]: true }))
                                }
                              >
                                Entendi
                              </button>
                              <button
                                type="button"
                                className="btn btn--danger chat-antifraud-card__btn"
                                onClick={() =>
                                  onRequestReport(activeThread, msg.antifraudAlert?.riskLabel)
                                }
                              >
                                Denunciar e bloquear
                              </button>
                              <button
                                type="button"
                                className="btn btn--secondary chat-antifraud-card__btn"
                                onClick={() => onRequestBlock(activeThread)}
                              >
                                Apenas bloquear
                              </button>
                            </div>
                          </aside>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {mediaNotice && (
              <div className="wa-media-notice" role="alert">
                <span>{mediaNotice}</span>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => setMediaNotice(null)}
                >
                  Fechar
                </button>
              </div>
            )}

            {failedAudio && activeContactId && (
              <div className="wa-attachment-bar" role="status">
                <div className="wa-attachment-bar__info">
                  <div>
                    <strong>Áudio pendente ({failedAudio.durationLabel})</strong>
                    <span className="wa-attachment-bar__name">
                      O envio falhou. Você pode tentar novamente.
                    </span>
                  </div>
                </div>
                <div className="wa-recording-actions">
                  <button
                    type="button"
                    className="btn btn--secondary wa-attachment-bar__cancel"
                    disabled={sendingBlocked}
                    onClick={() => setFailedAudioForContact(activeContactId, null)}
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary wa-attachment-bar__cancel"
                    disabled={sendingBlocked}
                    onClick={() => void handleRetryFailedAudio()}
                  >
                    {isSending ? 'Enviando...' : 'Reenviar áudio'}
                  </button>
                </div>
              </div>
            )}

            {pendingImage && activeContactId && (
              <div className="wa-attachment-bar">
                <div className="wa-attachment-bar__info">
                  <img
                    src={pendingImage.url}
                    alt="Pré-visualização da foto selecionada"
                    className="wa-attachment-bar__thumb"
                  />
                  <div>
                    <strong>Foto pronta para enviar</strong>
                    <span className="wa-attachment-bar__name">{pendingImage.name}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn--secondary wa-attachment-bar__cancel"
                  disabled={isSending}
                  onClick={() => setPendingImageForContact(activeContactId, null)}
                >
                  Remover foto
                </button>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={handlePhotoPick}
              aria-hidden="true"
              tabIndex={-1}
            />

            {activeContactId && !isRecording && (
              <div className="wa-icebreaker-bar" aria-label="Assistente Quebra-Gelo BeyondAssistant">
                <div className="wa-icebreaker-bar__top">
                  <button
                    type="button"
                    className="btn btn--secondary wa-icebreaker-trigger"
                    disabled={sendingBlocked || isLoadingIcebreakers}
                    onClick={() => void handleRequestBeyondAssistant()}
                  >
                    {isLoadingIcebreakers
                      ? 'Gerando sugestões...'
                      : 'Sugira uma mensagem quebra-gelo'}
                  </button>
                  {aiSuggestionsByContact[activeContactId]?.length ? (
                    <button
                      type="button"
                      className="text-link wa-icebreaker-close"
                      onClick={() =>
                        setAiSuggestionsByContact((prev) => {
                          const next = { ...prev };
                          delete next[activeContactId];
                          return next;
                        })
                      }
                    >
                      Ocultar sugestões
                    </button>
                  ) : null}
                </div>
                {icebreakerError && (
                  <p className="wa-icebreaker-hint" role="alert">
                    {icebreakerError}
                  </p>
                )}
                {aiSuggestionsByContact[activeContactId]?.length ? (
                  <div className="wa-icebreaker-tray" role="region" aria-label="Sugestões do BeyondAssistant">
                    <p className="wa-icebreaker-hint">
                      Toque em uma frase para preencher o campo abaixo (você revisa antes de enviar):
                    </p>
                    <div className="chat-icebreakers">
                      {aiSuggestionsByContact[activeContactId].map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          className="chat-icebreaker-btn"
                          disabled={sendingBlocked}
                          onClick={() => handleIcebreakerClick(activeContactId, suggestion)}
                        >
                          “{suggestion}”
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {isRecording ? (
              <div className="wa-composer wa-composer--recording" role="status" aria-live="polite">
                <div className="wa-recording-status">
                  <span className="wa-recording-dot" aria-hidden="true" />
                  <strong>Gravando áudio... {formatSeconds(recordingSeconds)}</strong>
                </div>
                <div className="wa-recording-actions">
                  <button
                    type="button"
                    className="btn btn--secondary wa-recording-btn"
                    onClick={handleCancelRecording}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary wa-recording-btn"
                    onClick={handleStopAndSendRecording}
                  >
                    Enviar áudio
                  </button>
                </div>
              </div>
            ) : (
              <form className="wa-composer" onSubmit={handleSubmit}>
                <button
                  type="button"
                  className="wa-media-btn"
                  disabled={sendingBlocked}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Enviar foto"
                  title="Enviar foto"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="22"
                    height="22"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                    <circle cx="12" cy="13" r="3" />
                  </svg>
                </button>

                <button
                  type="button"
                  className="wa-media-btn"
                  disabled={sendingBlocked}
                  onClick={handleStartRecording}
                  aria-label="Gravar mensagem de voz"
                  title="Gravar áudio"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="22"
                    height="22"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" x2="12" y1="19" y2="22" />
                  </svg>
                </button>

                <label htmlFor="chat-message-input" className="sr-only">
                  Escreva sua mensagem para {activeThread.contactName}
                </label>
                <input
                  ref={messageInputRef}
                  id="chat-message-input"
                  type="text"
                  className="form-input wa-composer__input"
                  disabled={isSendingDisabled}
                  placeholder={
                    isSendingDisabled
                      ? 'Proteção de mensagens indisponível. Clique em "Tentar de novo" acima.'
                      : pendingImage
                        ? 'Adicione uma legenda opcional...'
                        : `Digite uma mensagem para ${activeThread.contactName.split(' ')[0]}...`
                  }
                  value={draft}
                  onChange={(event) => {
                    if (activeContactId) {
                      setDraftForContact(activeContactId, event.target.value);
                    }
                  }}
                  autoComplete="off"
                />
                <button
                  type="submit"
                  className="btn btn--primary wa-composer__send"
                  disabled={!canSubmit || sendingBlocked}
                >
                  <span>{isSending ? 'Enviando...' : 'Enviar'}</span>
                  <svg
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 12h14" />
                    <path d="m12 5 7 7-7 7" />
                  </svg>
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
