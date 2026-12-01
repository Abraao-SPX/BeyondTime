import type { ModerationReasonCode } from '../types/social';

export const REPORT_CONFIRM_DELAY_SECONDS = 3;
export const REPORT_DESCRIPTION_MAX_LENGTH = 500;

export const REPORT_REASONS: ReadonlyArray<{ code: ModerationReasonCode; label: string }> = [
  { code: 'MONEY_OR_PIX_REQUEST', label: 'Pedido de dinheiro, Pix, códigos ou suspeita de golpe' },
  { code: 'FAKE_PROFILE', label: 'Perfil falso ou se passando por outra pessoa' },
  { code: 'HARASSMENT', label: 'Ameaça, pressão emocional ou desrespeito' },
  { code: 'SPAM', label: 'Links suspeitos ou insistência para sair do aplicativo' },
  { code: 'INAPPROPRIATE_CONTENT', label: 'Conteúdo inadequado ou ofensivo' },
  { code: 'OTHER', label: 'Outro motivo de segurança' },
];

export interface ReportModalState {
  selectedReason: ModerationReasonCode;
  description: string;
  secondsLeft: number;
}

export function createInitialReportModalState(
  defaultReasonCode: ModerationReasonCode = 'MONEY_OR_PIX_REQUEST'
): ReportModalState {
  return {
    selectedReason: defaultReasonCode,
    description: '',
    secondsLeft: REPORT_CONFIRM_DELAY_SECONDS,
  };
}

export function tickReportCountdown(secondsLeft: number): number {
  if (!Number.isFinite(secondsLeft) || secondsLeft <= 0) {
    return 0;
  }
  return Math.max(0, Math.floor(secondsLeft) - 1);
}

export function canSubmitReport(secondsLeft: number, isSubmitting: boolean): boolean {
  return secondsLeft <= 0 && !isSubmitting;
}

export function sanitizeReportDescription(raw: string): string | undefined {
  const trimmed = raw.trim().slice(0, REPORT_DESCRIPTION_MAX_LENGTH);
  return trimmed.length > 0 ? trimmed : undefined;
}

export function buildReportConfirmLabel(secondsLeft: number, isSubmitting: boolean): string {
  if (isSubmitting) {
    return 'Registrando denúncia...';
  }
  if (secondsLeft > 0) {
    return `Aguarde ${secondsLeft}s para confirmar...`;
  }
  return 'Confirmar denúncia e bloquear';
}

export function formatReportFailureMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.trim();
  }
  return 'Não foi possível registrar sua denúncia agora. Tente novamente em instantes.';
}
