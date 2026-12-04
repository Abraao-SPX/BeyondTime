/**
 * Utilitários compartilhados de captura biométrica facial no navegador (RF-11).
 * SEC-CRIT-01: O navegador NUNCA envia vídeo diretamente para /biometrics/register ou /verify.
 * Toda submissão biométrica passa pelo backend Spring Boot autenticado (via token QR ou Bearer JWT),
 * que extrai o userId confiável no servidor e se comunica com o Python usando X-Internal-Api-Key.
 */

import { fetchWithSessionRefresh, type VerifyBiometricsResponse } from '../services/apiClient';
import type { AuthSession } from '../types/auth';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export interface ChallengePayload {
  session_token: string;
  colors: string[];
  flash_duration_ms: number;
}

export interface RecordedLivenessPayload {
  videoBlob: Blob;
  filename: string;
  expectedColors: string;
  sessionToken: string;
}

export interface FaceAlignmentResult {
  detected: boolean;
  centered: boolean;
  message?: string;
}

export interface HumanizedWebBiometricError {
  title: string;
  body: string;
  tips: string[];
}

export function humanizeWebBiometricError(rawMessage?: string | null): HumanizedWebBiometricError {
  const msg = (rawMessage || '').trim().toLowerCase();

  if (
    msg.includes('não suporta gravação') ||
    msg.includes('nao suporta gravacao') ||
    msg.includes('requer o aplicativo')
  ) {
    return {
      title: 'Navegador sem suporte para vídeo',
      body: 'Este navegador não conseguiu iniciar a gravação pela câmera. Tente abrir o link no Google Chrome ou Safari atualizado.',
      tips: [
        'Se estiver usando um navegador interno de aplicativo (ex.: WhatsApp), toque nos três pontos e escolha "Abrir no navegador".',
        'Use o Google Chrome (Android) ou Safari (iPhone) atualizado.',
      ],
    };
  }

  if (msg.includes('muitas tentativas') || msg.includes('429') || msg.includes('aguarde 1 minuto')) {
    return {
      title: 'Vamos dar uma pequena pausa',
      body: 'Você fez várias tentativas em sequência. Aguarde cerca de um minutinho para tentar de novo com calma.',
      tips: [
        'Aproveite para ir para um lugar com luz suave de frente para o rosto.',
        'Quando estiver pronto, toque no botão abaixo para recomeçar.',
      ],
    };
  }

  if (
    msg.includes('fail-closed') ||
    msg.includes('falha interna') ||
    msg.includes('modelo anti-spoofing') ||
    msg.includes('serviço de biometria indisponível') ||
    msg.includes('servico de biometria indisponivel') ||
    msg.includes('não configurado') ||
    msg.includes('nao configurado') ||
    msg.includes('processar a verificação facial') ||
    msg.includes('processar a verificacao facial') ||
    msg.includes('http 5')
  ) {
    return {
      title: 'Serviço temporariamente instável',
      body: 'Nosso sistema de verificação passou por uma instabilidade rápida agora. Não se preocupe — você não fez nada errado.',
      tips: [
        'Aguarde alguns segundos e toque para tentar novamente.',
        'Se o aviso continuar, tente novamente em alguns instantes.',
      ],
    };
  }

  if (
    msg.includes('gravação demorou') ||
    msg.includes('gravacao demorou') ||
    msg.includes('muito curto') ||
    msg.includes('frames insuficientes') ||
    msg.includes('arquivo de vídeo') ||
    msg.includes('arquivo de video') ||
    msg.includes('capturar o vídeo') ||
    msg.includes('capturar o video') ||
    msg.includes('capturar o vídeo da câmera') ||
    msg.includes('vídeo de prova de vida vazio') ||
    msg.includes('video de prova de vida vazio') ||
    msg.includes('tamanho máximo') ||
    msg.includes('tamanho maximo')
  ) {
    return {
      title: 'A gravação não ficou completa',
      body: 'O vídeo curto não terminou de gravar corretamente antes do envio. Basta tentar novamente sem fechar a página.',
      tips: [
        'Mantenha o celular firme e não bloqueie a tela enquanto as cores estiverem aparecendo.',
        'Se o aparelho estiver lento, feche outras abas abertas e tente de novo.',
      ],
    };
  }

  if (
    msg.includes('não reconhecido') ||
    msg.includes('nao reconhecido') ||
    msg.includes('não corresponde') ||
    msg.includes('nao corresponde') ||
    msg.includes('titular')
  ) {
    return {
      title: 'Não reconhecemos você desta vez',
      body: 'A imagem capturada ficou diferente do rosto cadastrado na sua conta. Vamos tentar novamente com calma.',
      tips: [
        'Retire óculos escuros, boné ou chapéu antes de começar.',
        'Mantenha o rosto de frente e em uma altura confortável para a câmera.',
      ],
    };
  }

  if (
    msg.includes('fraude detectada') ||
    msg.includes('tela/monitor') ||
    msg.includes('foto impressa') ||
    msg.includes('apresentação em tela') ||
    msg.includes('apresentacao em tela')
  ) {
    return {
      title: 'Precisamos ver você ao vivo',
      body: 'A confirmação facial precisa acontecer diretamente com você olhando para a câmera, sem fotos ou outra tela na frente.',
      tips: [
        'Olhe diretamente para a câmera frontal em um lugar bem iluminado.',
        'Evite reflexos fortes de óculos ou luzes piscando atrás de você.',
      ],
    };
  }

  if (
    msg.includes('reflexo') ||
    msg.includes('cores validadas') ||
    msg.includes('delta') ||
    msg.includes('prova de vida')
  ) {
    return {
      title: 'A luz não chegou bem ao seu rosto',
      body: 'Não deu para perceber o brilho das cores no seu rosto desta vez. Isso costuma acontecer quando a tela está escura ou há muita luz atrás de você.',
      tips: [
        'Aumente o brilho da tela quase ao máximo.',
        'Fique de frente para um lugar iluminado, sem janela ou lâmpada forte atrás da cabeça.',
        'Mantenha o rosto parado e olhando para a câmera até as cores terminarem.',
      ],
    };
  }

  if (
    msg.includes('nenhum rosto') ||
    msg.includes('isolar um rosto') ||
    msg.includes('rosto nítido') ||
    msg.includes('rosto nitido') ||
    msg.includes('detecção facial') ||
    msg.includes('deteccao facial')
  ) {
    return {
      title: 'Não conseguimos ver seu rosto com clareza',
      body: 'Para confirmar sua identidade, seu rosto precisa aparecer inteiro, de frente e bem nítido dentro da moldura.',
      tips: [
        'Deixe todo o rosto dentro da moldura, a cerca de um palmo e meio de distância.',
        'Limpe a câmera frontal com um pano macio se a imagem estiver embaçada.',
      ],
    };
  }

  if (
    msg.includes('expirad') ||
    msg.includes('token de sessão') ||
    msg.includes('token de sessao') ||
    msg.includes('token de desafio')
  ) {
    return {
      title: 'O tempo desta tentativa acabou',
      body: 'Essa confirmação ficou aberta por mais tempo do que o esperado. Basta iniciar uma nova tentativa agora.',
      tips: [
        'Toque no botão abaixo assim que estiver com o rosto enquadrado.',
        'Todo o processo leva cerca de cinco segundos.',
      ],
    };
  }

  if (
    msg.includes('permissão') ||
    msg.includes('permissao') ||
    msg.includes('navegador') ||
    msg.includes('https') ||
    msg.includes('câmera') ||
    msg.includes('camera')
  ) {
    return {
      title: 'Não conseguimos abrir a câmera agora',
      body: 'Verifique se o navegador tem permissão para usar a câmera frontal e tente novamente.',
      tips: [
        'Autorize o acesso à câmera quando o navegador perguntar.',
        'Feche outros aplicativos ou abas que estejam usando a câmera.',
      ],
    };
  }

  if (
    msg.includes('demorou') ||
    msg.includes('conectar') ||
    msg.includes('conexão') ||
    msg.includes('conexao') ||
    msg.includes('indisponível') ||
    msg.includes('indisponivel') ||
    msg.includes('internet') ||
    msg.includes('network')
  ) {
    return {
      title: 'A conexão oscilou por um instante',
      body: 'Não conseguimos concluir o envio da sua verificação agora. Confira se a internet está funcionando e tente de novo.',
      tips: [
        'Fique em um local com sinal estável de Wi-Fi ou dados móveis.',
        'Evite fechar a aba até aparecer a confirmação na tela.',
      ],
    };
  }

  return {
    title: 'Vamos tentar mais uma vez',
    body: 'Não foi possível concluir a confirmação do seu rosto agora, mas basta ajustar a luz e tentar novamente com tranquilidade.',
    tips: [
      'Aumente um pouco o brilho da tela e olhe de frente para a câmera.',
      'Mantenha o rosto parado até as cores terminarem.',
    ],
  };
}

export const BIOMETRIC_COLOR_HEX: Record<string, string> = {
  VERMELHO: '#FF0000',
  AZUL: '#0000FF',
  VERDE: '#00FF00',
};

export function resolveBiometricsBaseUrl(): string {
  const configured = import.meta.env.VITE_BIOMETRIA_API_URL as string | undefined;
  return configured && configured.trim().length > 0
    ? configured.trim().replace(/\/+$/, '')
    : '/biometrics';
}

export function isMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const uaMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return uaMobile || (coarsePointer && window.innerWidth <= 900);
}

export function pickSupportedVideoFormat(): { mimeType: string; filename: string } {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mimeType: '', filename: 'liveness.mp4' };
  }

  const candidates: Array<{ mimeType: string; filename: string }> = [
    { mimeType: 'video/mp4;codecs=avc1', filename: 'liveness.mp4' },
    { mimeType: 'video/mp4', filename: 'liveness.mp4' },
    { mimeType: 'video/webm;codecs=vp8', filename: 'liveness.webm' },
    { mimeType: 'video/webm;codecs=vp9', filename: 'liveness.webm' },
    { mimeType: 'video/webm', filename: 'liveness.webm' },
  ];

  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }

  return { mimeType: '', filename: 'liveness.webm' };
}

export const sleepMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Consulta via backend Java se o titular da sessão QR já possui biometria facial cadastrada.
 */
export async function checkHandoffEnrollmentStatus(handoffToken: string): Promise<boolean> {
  try {
    const res = await fetch(
      `${API_BASE_URL}/api/v1/biometrics/handoff/${encodeURIComponent(handoffToken)}/enrollment-status`
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { enrolled?: boolean };
    return Boolean(data.enrolled);
  } catch {
    return false;
  }
}

/**
 * Captura um frame leve do <video> e verifica se há um rosto centralizado no oval (/detect_face).
 */
export async function checkFaceAlignment(
  videoEl: HTMLVideoElement | null,
  biometricsBaseUrl: string
): Promise<FaceAlignmentResult> {
  if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
    return { detected: false, centered: false };
  }

  try {
    const targetWidth = 320;
    const scale = targetWidth / videoEl.videoWidth;
    const targetHeight = Math.max(1, Math.round(videoEl.videoHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { detected: false, centered: false };

    ctx.drawImage(videoEl, 0, 0, targetWidth, targetHeight);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.65);

    const res = await fetch(`${biometricsBaseUrl}/detect_face`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_base64: dataUrl }),
    });
    if (!res.ok) return { detected: false, centered: false };
    const payload = (await res.json()) as FaceAlignmentResult;
    return {
      detected: Boolean(payload.detected),
      centered: Boolean(payload.centered),
      message: payload.message,
    };
  } catch {
    return { detected: false, centered: false };
  }
}

/**
 * Solicita o desafio de cores (/biometrics/challenge) e grava o vídeo de prova de vida.
 */
export async function recordLivenessVideo(params: {
  stream: MediaStream;
  biometricsBaseUrl: string;
  onStatus: (message: string) => void;
  onFlashColor: (hex: string | null) => void;
}): Promise<RecordedLivenessPayload> {
  const { stream, biometricsBaseUrl, onStatus, onFlashColor } = params;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error(
      'Este navegador não suporta gravação de vídeo para prova de vida. Tente abrir no Chrome ou Safari atualizado.'
    );
  }

  onStatus('Preparando desafio de prova de vida...');
  const chRes = await fetch(`${biometricsBaseUrl}/challenge`);
  if (!chRes.ok) {
    throw new Error(`Serviço de biometria indisponível no momento (HTTP ${chRes.status}).`);
  }
  const challenge = (await chRes.json()) as ChallengePayload;

  const { mimeType, filename } = pickSupportedVideoFormat();
  const chunks: BlobPart[] = [];
  const recorderOptions: MediaRecorderOptions = { videoBitsPerSecond: 650_000 };
  if (mimeType) {
    recorderOptions.mimeType = mimeType;
  }
  const recorder = new MediaRecorder(stream, recorderOptions);

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const recordingDone = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    };
  });

  // Baseline escuro inicial (~400ms) sincronizado com validar_reflexo_delta_rgb
  onFlashColor('#000000');
  recorder.start();
  await sleepMs(400);

  // Flashes suaves e lentos (~1050ms por cor) para captar o reflexo real na pele
  const flashDuration = Math.max(950, challenge.flash_duration_ms || 1050);
  for (const color of challenge.colors) {
    onFlashColor(BIOMETRIC_COLOR_HEX[color] || '#FFFFFF');
    await sleepMs(flashDuration);
  }

  onFlashColor('#000000');
  await sleepMs(250);
  recorder.stop();
  onFlashColor(null);

  const videoBlob = await recordingDone;
  if (videoBlob.size === 0) {
    throw new Error('Não foi possível capturar o vídeo da câmera. Tente novamente.');
  }

  return {
    videoBlob,
    filename,
    expectedColors: challenge.colors.join(','),
    sessionToken: challenge.session_token,
  };
}

async function parseSubmitResponse(response: Response): Promise<VerifyBiometricsResponse> {
  const data = (await response.json().catch(() => ({}))) as Partial<VerifyBiometricsResponse> & {
    detail?: string;
    reason?: string;
    error?: string;
    title?: string;
  };

  if (response.status === 429) {
    throw new Error('Muitas tentativas seguidas. Aguarde 1 minuto e tente novamente.');
  }
  if (!response.ok || !data.verifiedBadge50plus) {
    throw new Error(
      data.detail ||
        data.reason ||
        data.error ||
        data.title ||
        'Não foi possível validar sua prova de vida. Fique de frente para a tela e tente novamente.'
    );
  }

  return data as VerifyBiometricsResponse;
}

/**
 * SEC-CRIT-01 — Submete o vídeo do fluxo QR diretamente ao backend Spring Boot autenticado pelo handoffToken.
 */
export async function submitHandoffLivenessVideo(
  handoffToken: string,
  recorded: RecordedLivenessPayload
): Promise<VerifyBiometricsResponse> {
  const form = new FormData();
  form.append('expected_colors', recorded.expectedColors);
  form.append('session_token', recorded.sessionToken);
  form.append('video', recorded.videoBlob, recorded.filename);

  const response = await fetch(
    `${API_BASE_URL}/api/v1/biometrics/handoff/${encodeURIComponent(handoffToken)}/submit-video`,
    {
      method: 'POST',
      body: form,
    }
  );
  return parseSubmitResponse(response);
}

/**
 * SEC-CRIT-01 — Submete o vídeo do fluxo direto no celular ao backend Spring Boot autenticado via Bearer JWT.
 */
export async function submitAuthedLivenessVideo(
  session: AuthSession,
  recorded: RecordedLivenessPayload
): Promise<VerifyBiometricsResponse> {
  const form = new FormData();
  form.append('expected_colors', recorded.expectedColors);
  form.append('session_token', recorded.sessionToken);
  form.append('video', recorded.videoBlob, recorded.filename);

  const response = await fetchWithSessionRefresh(
    session,
    '/api/v1/profiles/me/biometrics/submit-video',
    (token) => ({
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    })
  );
  return parseSubmitResponse(response);
}
