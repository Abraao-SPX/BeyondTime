import { describe, expect, it } from 'vitest';
import {
  buildReportConfirmLabel,
  canSubmitReport,
  createInitialReportModalState,
  formatReportFailureMessage,
  REPORT_CONFIRM_DELAY_SECONDS,
  REPORT_DESCRIPTION_MAX_LENGTH,
  REPORT_REASONS,
  sanitizeReportDescription,
  tickReportCountdown,
} from './reportModalHelpers';

describe('ReportContactModalRF12 — Regras Defensivas RF-12 / RF-06', () => {
  it('inicia com temporizador defensivo obrigatório de 3 segundos e motivo padrão válido', () => {
    const state = createInitialReportModalState();
    expect(REPORT_CONFIRM_DELAY_SECONDS).toBe(3);
    expect(state.secondsLeft).toBe(3);
    expect(state.selectedReason).toBe('MONEY_OR_PIX_REQUEST');
    expect(state.description).toBe('');
    expect(REPORT_REASONS.some((r) => r.code === state.selectedReason)).toBe(true);
  });

  it('mantém confirmação bloqueada durante a contagem 3 → 2 → 1 e libera somente ao chegar em 0', () => {
    let seconds = REPORT_CONFIRM_DELAY_SECONDS;
    expect(canSubmitReport(seconds, false)).toBe(false);
    expect(buildReportConfirmLabel(seconds, false)).toBe('Aguarde 3s para confirmar...');

    seconds = tickReportCountdown(seconds);
    expect(seconds).toBe(2);
    expect(canSubmitReport(seconds, false)).toBe(false);
    expect(buildReportConfirmLabel(seconds, false)).toBe('Aguarde 2s para confirmar...');

    seconds = tickReportCountdown(seconds);
    expect(seconds).toBe(1);
    expect(canSubmitReport(seconds, false)).toBe(false);
    expect(buildReportConfirmLabel(seconds, false)).toBe('Aguarde 1s para confirmar...');

    seconds = tickReportCountdown(seconds);
    expect(seconds).toBe(0);
    expect(canSubmitReport(seconds, false)).toBe(true);
    expect(buildReportConfirmLabel(seconds, false)).toBe('Confirmar denúncia e bloquear');

    // Nunca fica negativo após 0
    expect(tickReportCountdown(0)).toBe(0);
  });

  it('bloqueia cliques duplicados enquanto a denúncia está sendo enviada', () => {
    expect(canSubmitReport(0, true)).toBe(false);
    expect(buildReportConfirmLabel(0, true)).toBe('Registrando denúncia...');
  });

  it('sanitiza descrição opcional e respeita limite rígido de 500 caracteres', () => {
    expect(sanitizeReportDescription('   ')).toBeUndefined();
    expect(sanitizeReportDescription('  Pediu Pix urgente  ')).toBe('Pediu Pix urgente');

    const oversized = 'A'.repeat(REPORT_DESCRIPTION_MAX_LENGTH + 120);
    const sanitized = sanitizeReportDescription(oversized);
    expect(sanitized).toBeDefined();
    expect(sanitized?.length).toBe(REPORT_DESCRIPTION_MAX_LENGTH);
  });

  it('trata falhas de rede/servidor no envio da denúncia com mensagem legível para 50+', () => {
    expect(
      formatReportFailureMessage(new Error('Sem conexão com o servidor BeyondTime.'))
    ).toBe('Sem conexão com o servidor BeyondTime.');

    expect(formatReportFailureMessage(new Error('   '))).toBe(
      'Não foi possível registrar sua denúncia agora. Tente novamente em instantes.'
    );
    expect(formatReportFailureMessage(null)).toBe(
      'Não foi possível registrar sua denúncia agora. Tente novamente em instantes.'
    );
  });

  it('redefine estado corretamente ao reabrir o modal para outro motivo padrão', () => {
    const state = createInitialReportModalState('FAKE_PROFILE');
    expect(state.selectedReason).toBe('FAKE_PROFILE');
    expect(state.secondsLeft).toBe(3);
    expect(state.description).toBe('');
  });
});
