import { describe, expect, it, vi } from 'vitest';
import { analyzeMessageOnDevice } from './localAntifraudGuard';

describe('localAntifraudGuard — Proteção Anti-Fraude 100% On-Device (Zero-Knowledge E2EE)', () => {
  it('nunca dispara requisições de rede (fetch) ao analisar mensagens descriptografadas', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const alert = analyzeMessageOnDevice('Por favor faz um Pix urgente de 500 reais para meu hospital');
    expect(alert).not.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('detecta pedido de Pix/dinheiro com urgência', () => {
    const alert = analyzeMessageOnDevice('Estou em emergência, pode fazer uma transferência via Pix?');
    expect(alert).not.toBeNull();
    expect(alert?.riskLabel).toBe('SOLICITACAO_FINANCEIRA_OU_PIX');
    expect(alert?.strikeCountInConversation).toBe(1);
    expect(alert?.escalatedWarning).toBe(false);
  });

  it('detecta pedido de código SMS ou acesso remoto', () => {
    const alert = analyzeMessageOnDevice('Me passa o código de 6 dígitos que chegou no seu SMS agora');
    expect(alert).not.toBeNull();
    expect(alert?.riskLabel).toBe('PEDIDO_DE_CODIGO_OU_SENHA');
    expect(alert?.confidencePercent).toBeGreaterThanOrEqual(90);
  });

  it('detecta links encurtados suspeitos e phishing', () => {
    const alert = analyzeMessageOnDevice('Clique aqui no presente: https://bit.ly/premio-50mais');
    expect(alert).not.toBeNull();
    expect(alert?.riskLabel).toBe('LINK_SUSPEITO_OU_DESVIO_DE_APP');
  });

  it('escala alerta visual a partir do segundo sinal suspeito na conversa', () => {
    const alert = analyzeMessageOnDevice('Manda um Pix por favor para me ajudar hoje', 1);
    expect(alert).not.toBeNull();
    expect(alert?.strikeCountInConversation).toBe(2);
    expect(alert?.escalatedWarning).toBe(true);
  });

  it('não gera falso positivo em mensagens normais de convivência 50+ ou placeholders criptografados', () => {
    expect(analyzeMessageOnDevice('Bom dia! Vamos caminhar na Orla de Atalaia às 17h?')).toBeNull();
    expect(analyzeMessageOnDevice('Adorei nossa conversa sobre MPB e culinária sergipana.')).toBeNull();
    expect(analyzeMessageOnDevice('[Mensagem protegida neste dispositivo]')).toBeNull();
    expect(analyzeMessageOnDevice('Oi!')).toBeNull();
  });
});
