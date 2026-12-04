import { describe, expect, it, vi } from 'vitest';
import {
  awaitRecordingWithFallbackStop,
  computeBiometricRecordingPlan,
} from './biometricRecordingPlan';

describe('biometricRecordingPlan — Temporização e finalização da gravação RF-11', () => {
  it('calcula o plano padrão para 3 cores com flash de 1050ms', () => {
    expect(computeBiometricRecordingPlan(3, 1050)).toEqual({
      baselineMs: 700,
      flashDurationMs: 1050,
      tailMs: 200,
      totalSequenceMs: 4050,
      maxDurationSeconds: 5,
      finalizeTimeoutMs: 9000,
    });
  });

  it('aplica piso de 950ms em flashDurationMs quando o servidor envia valor menor', () => {
    const plan = computeBiometricRecordingPlan(3, 400);
    expect(plan.flashDurationMs).toBe(950);
    expect(plan.totalSequenceMs).toBe(700 + 3 * 950 + 200);
    expect(plan.maxDurationSeconds).toBe(5);
  });

  it('resolve imediatamente sem disparar retry quando recordPromise encerra logo após o primeiro stopRecording', async () => {
    vi.useFakeTimers();
    try {
      const stopRecording = vi.fn();
      let resolveRecord!: (value: { uri: string }) => void;
      const recordPromise = new Promise<{ uri: string }>((resolve) => {
        resolveRecord = resolve;
      });

      const pending = awaitRecordingWithFallbackStop({
        recordPromise,
        stopRecording,
        retryStopAfterMs: 350,
        timeoutMs: 9000,
      });

      expect(stopRecording).toHaveBeenCalledTimes(1);
      resolveRecord({ uri: 'file:///cache/liveness.mp4' });
      const result = await pending;

      expect(result).toEqual({ uri: 'file:///cache/liveness.mp4' });
      await vi.advanceTimersByTimeAsync(1000);
      expect(stopRecording).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('executa 1 retry defensivo de stopRecording após retryStopAfterMs quando a gravação demora a finalizar', async () => {
    vi.useFakeTimers();
    try {
      const stopRecording = vi.fn();
      let resolveRecord!: (value: { uri: string }) => void;
      const recordPromise = new Promise<{ uri: string }>((resolve) => {
        resolveRecord = resolve;
      });

      const pending = awaitRecordingWithFallbackStop({
        recordPromise,
        stopRecording,
        retryStopAfterMs: 350,
        timeoutMs: 9000,
      });

      expect(stopRecording).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(350);
      expect(stopRecording).toHaveBeenCalledTimes(2);

      resolveRecord({ uri: 'file:///cache/liveness-retry.mp4' });
      await expect(pending).resolves.toEqual({ uri: 'file:///cache/liveness-retry.mp4' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejeita com mensagem amigável se recordPromise travar além do timeoutMs', async () => {
    vi.useFakeTimers();
    try {
      const stopRecording = vi.fn();
      const neverSettling = new Promise<{ uri: string }>(() => {});

      const pending = awaitRecordingWithFallbackStop({
        recordPromise: neverSettling,
        stopRecording,
        retryStopAfterMs: 350,
        timeoutMs: 2000,
      });

      const rejection = expect(pending).rejects.toThrow(
        'A gravação demorou mais do que o esperado neste aparelho. Tente novamente.'
      );
      await vi.advanceTimersByTimeAsync(2000);
      await rejection;
      expect(stopRecording).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
