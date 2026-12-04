/**
 * Utilitário puro de temporização e finalização resiliente para captura de vídeo
 * de prova de vida (ΔRGB) no mobile, sem dependências nativas para testes em Vitest.
 */

export interface BiometricRecordingPlan {
  baselineMs: number;
  flashDurationMs: number;
  tailMs: number;
  totalSequenceMs: number;
  maxDurationSeconds: number;
  finalizeTimeoutMs: number;
}

export function computeBiometricRecordingPlan(
  colorsCount: number,
  serverFlashDurationMs?: number
): BiometricRecordingPlan {
  const safeCount = Math.max(1, Math.min(6, Math.floor(colorsCount || 3)));
  const baselineMs = 700;
  const rawFlashDuration =
    typeof serverFlashDurationMs === 'number' &&
    Number.isFinite(serverFlashDurationMs) &&
    serverFlashDurationMs > 0
      ? Math.round(serverFlashDurationMs)
      : 1050;
  const flashDurationMs = Math.max(950, rawFlashDuration);
  const tailMs = 200;
  const totalSequenceMs = baselineMs + safeCount * flashDurationMs + tailMs;
  const maxDurationSeconds = Math.max(4, Math.ceil((totalSequenceMs + 450) / 1000));
  const finalizeTimeoutMs = (maxDurationSeconds + 4) * 1000;

  return {
    baselineMs,
    flashDurationMs,
    tailMs,
    totalSequenceMs,
    maxDurationSeconds,
    finalizeTimeoutMs,
  };
}

export async function awaitRecordingWithFallbackStop<T>({
  recordPromise,
  stopRecording,
  retryStopAfterMs = 350,
  timeoutMs,
}: {
  recordPromise: Promise<T>;
  stopRecording: () => void;
  retryStopAfterMs?: number;
  timeoutMs: number;
}): Promise<T> {
  let settled = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

  const safeStop = () => {
    try {
      stopRecording();
    } catch {
      // Silencia erros de parada redundante quando o gravador nativo já encerrou.
    }
  };

  safeStop();

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('A gravação demorou mais do que o esperado neste aparelho. Tente novamente.'));
    }, timeoutMs);
  });

  if (retryStopAfterMs > 0 && retryStopAfterMs < timeoutMs) {
    retryTimer = setTimeout(() => {
      if (!settled) {
        safeStop();
      }
    }, retryStopAfterMs);
  }

  const guardedRecordPromise = recordPromise.finally(() => {
    settled = true;
  });

  try {
    return await Promise.race([guardedRecordPromise, timeoutPromise]);
  } finally {
    settled = true;
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
    }
    if (timeoutTimer !== null) {
      clearTimeout(timeoutTimer);
    }
  }
}
