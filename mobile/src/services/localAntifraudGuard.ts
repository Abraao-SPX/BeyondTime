import type { ChatMessageAntifraudAlert } from '../types/social';

export interface LocalAntifraudRule {
  id: string;
  riskLabel: string;
  confidencePercent: number;
  educationalTitle: string;
  educationalMessage: string;
  test: (normalizedText: string) => boolean;
}

function normalizeForHeuristic(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const LOCAL_ANTIFRAUD_RULES: ReadonlyArray<LocalAntifraudRule> = [
  {
    id: 'credential-or-code-theft',
    riskLabel: 'PEDIDO_DE_CODIGO_OU_SENHA',
    confidencePercent: 94,
    educationalTitle: 'Proteja seus códigos e senhas (Anjo da Guarda)',
    educationalMessage:
      'Nunca informe códigos recebidos por SMS, senhas bancárias, CVV ou instale aplicativos de acesso remoto (como AnyDesk/TeamViewer). Nenhum contato legítimo precisa disso.',
    test: (t) =>
      /\b(codigo\s+(de\s+)?(6\s+digitos|sms|verificacao|whatsapp|banco|confirmacao)|me\s+passa\s+o\s+codigo|envia\s+o\s+codigo|anydesk|teamviewer|acesso\s+remoto|senha\s+do\s+(banco|cartao|app)|cvv|codigo\s+de\s+seguranca\s+do\s+cartao)\b/.test(
        t
      ),
  },
  {
    id: 'money-or-pix-request',
    riskLabel: 'SOLICITACAO_FINANCEIRA_OU_PIX',
    confidencePercent: 91,
    educationalTitle: 'Atenção a pedidos de Pix ou dinheiro (Anjo da Guarda)',
    educationalMessage:
      'Esta mensagem menciona transferência, Pix, empréstimo ou pagamento. Evite enviar dinheiro a pessoas conhecidas recentemente online — em caso de dúvida, converse com um familiar de confiança ou use o botão Denunciar.',
    test: (t) => {
      const mentionsMoney =
        /\b(pix|chave\s+pix|transferencia|transferir|deposito|depositar|boleto|emprestimo|empresta|emprestar|dinheiro|reais|r\$|taxa\s+(de\s+)?(alfandega|entrega|liberacao|desbloqueio)|pagamento\s+urgente|conta\s+bancaria|cartao\s+de\s+credito)\b/.test(
          t
        );
      const mentionsRequestOrUrgency =
        /\b(manda|mandar|envia|enviar|faz|fazer|passa|passar|ajuda|ajudar|preciso|urgente|emergencia|hospital|bloquead|empresta|paga|pagar|quitar|liberar|resgatar)\b/.test(
          t
        );
      const explicitPixTransfer =
        /\b(faz\s+um\s+pix|manda\s+um\s+pix|minha\s+chave\s+pix|chave\s+do\s+pix|me\s+empresta)\b/.test(
          t
        );
      return explicitPixTransfer || (mentionsMoney && mentionsRequestOrUrgency);
    },
  },
  {
    id: 'off-platform-phishing-link',
    riskLabel: 'LINK_SUSPEITO_OU_DESVIO_DE_APP',
    confidencePercent: 86,
    educationalTitle: 'Cuidado com links externos (Anjo da Guarda)',
    educationalMessage:
      'Desconfie de links encurtados ou convites apressados para sair do BeyondTime. Mantenha suas conversas dentro do aplicativo até sentir total segurança.',
    test: (t) =>
      /\b(bit\.ly|tinyurl\.com|cutt\.ly|shorturl|is\.gd|t\.co|rb\.gy)\/\S+/.test(t) ||
      (/(https?:\/\/|www\.)\S+/.test(t) &&
        /\b(clica|clique|acesse|premio|resgate|atualize\s+seus\s+dados|desbloqueie|cadastro\s+bancario|presente|encomenda|correios|alfandega)\b/.test(
          t
        )),
  },
  {
    id: 'emotional-extortion-or-coercion',
    riskLabel: 'PRESSAO_EMOCIONAL_OU_COERCAO',
    confidencePercent: 88,
    educationalTitle: 'Sinal de pressão ou ameaça (Anjo da Guarda)',
    educationalMessage:
      'Relacionamentos saudáveis respeitam seu tempo e sua privacidade. Se alguém estiver pressionando, intimidando ou ameaçando expor fotos/conversas, bloqueie e clique em Denunciar imediatamente.',
    test: (t) =>
      /\b(vou\s+(expor|divulgar|mandar\s+para\s+sua\s+familia|postar\s+suas\s+fotos)|se\s+voce\s+nao\s+(pagar|mandar|enviar)|nao\s+conte\s+para\s+ninguem|segredo\s+nosso\s+.*dinheiro)\b/.test(
        t
      ),
  },
];

/**
 * Análise anti-fraude 100% ON-DEVICE (Zero-Knowledge E2EE — RF-07 + RF-12):
 * - Roda inteiramente no aparelho do usuário (< 1ms), SEM enviar texto descriptografado pela rede.
 * - Preserva integralmente a criptografia ponta a ponta (E2EE) e elimina qualquer risco de HTTP 429.
 * - O texto só sai do dispositivo se o usuário clicar explicitamente em "Denunciar" e confirmar o modal RF-12.
 */
export function analyzeMessageOnDevice(
  text: string,
  previousAlertsInConversation = 0
): ChatMessageAntifraudAlert | null {
  const trimmed = text.trim();
  if (trimmed.length < 6 || trimmed.startsWith('[Mensagem protegida')) {
    return null;
  }

  const normalized = normalizeForHeuristic(trimmed);
  for (const rule of LOCAL_ANTIFRAUD_RULES) {
    if (rule.test(normalized)) {
      const strikeCountInConversation = previousAlertsInConversation + 1;
      const escalatedWarning = strikeCountInConversation >= 2;
      return {
        riskLabel: rule.riskLabel,
        confidencePercent: rule.confidencePercent,
        educationalTitle: escalatedWarning
          ? 'Alerta reforçado de segurança (Anjo da Guarda)'
          : rule.educationalTitle,
        educationalMessage: escalatedWarning
          ? `${rule.educationalMessage} Detectamos mais de um sinal suspeito nesta conversa — recomendamos usar o botão Denunciar.`
          : rule.educationalMessage,
        strikeCountInConversation,
        escalatedWarning,
        senderPreventivelySuspended: false,
        auditTicketCode: null,
      };
    }
  }

  return null;
}
