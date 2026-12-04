import { describe, expect, it } from 'vitest';
import { humanizeBiometricError } from './biometricFeedback';

describe('biometricFeedback — Tradução humanizada de erros da biometria RF-11', () => {
  it('converte o erro técnico de reflexo ΔRGB em orientação simples sem vazar números técnicos', () => {
    const result = humanizeBiometricError('Reflexo não compatível (1/3 cores validadas).');
    expect(result.title).toBe('A luz não chegou bem ao seu rosto');
    expect(result.body).not.toMatch(/delta|rgb|1\/3|reflexo não compatível/i);
    expect(result.tips.length).toBeGreaterThanOrEqual(2);
    expect(result.actionLabel).toBe('Tentar novamente');
  });

  it('trata ausência ou nitidez de rosto de forma clara', () => {
    const result = humanizeBiometricError(
      'Nenhum rosto identificado no vídeo. Posicione o rosto no centro do oval.'
    );
    expect(result.title).toBe('Não conseguimos ver seu rosto com clareza');
    expect(result.tips.length).toBeGreaterThanOrEqual(2);
  });

  it('diferencia instabilidade fail-closed do servidor de detecção real de fraude', () => {
    const failClosed = humanizeBiometricError(
      'Modelo anti-spoofing MiniFASNet indisponível (modo fail-closed).'
    );
    expect(failClosed.title).toBe('Serviço temporariamente instável');
    expect(failClosed.body).not.toMatch(/fraude|minifasnet|tela/i);

    const internalFail = humanizeBiometricError(
      'Falha interna na validação anti-spoofing (modo fail-closed).'
    );
    expect(internalFail.title).toBe('Serviço temporariamente instável');

    const fraud = humanizeBiometricError(
      'Tentativa de fraude detectada: apresentação em tela/monitor de computador (18.4%).'
    );
    expect(fraud.title).toBe('Precisamos ver você ao vivo');
  });

  it('classifica corretamente falhas locais de gravação e plataforma web', () => {
    expect(
      humanizeBiometricError('A gravação demorou mais do que o esperado neste aparelho.').title
    ).toBe('A gravação não ficou completa');
    expect(humanizeBiometricError('Vídeo muito curto para análise (4 frames).').title).toBe(
      'A gravação não ficou completa'
    );
    expect(
      humanizeBiometricError('Não foi possível capturar o vídeo pela câmera. Tente novamente.').title
    ).toBe('A gravação não ficou completa');
    expect(humanizeBiometricError('Não foi possível abrir o arquivo de vídeo gravado.').title).toBe(
      'A gravação não ficou completa'
    );
    expect(
      humanizeBiometricError('A gravação de vídeo biométrica requer o aplicativo no Android ou iOS.')
        .title
    ).toBe('Use o aplicativo no celular');
  });

  it('trata rosto não reconhecido do titular antes do fallback de prova de vida', () => {
    const result = humanizeBiometricError(
      'Rosto não reconhecido ou prova de vida reprovada. Apenas o titular da conta pode entrar.'
    );
    expect(result.title).toBe('Não reconhecemos você desta vez');
  });

  it('trata bloqueio temporário por excesso de tentativas (HTTP 429)', () => {
    const result = humanizeBiometricError(
      'Muitas tentativas seguidas. Aguarde 1 minuto e tente novamente.'
    );
    expect(result.title).toBe('Vamos dar uma pequena pausa');
  });

  it('trata expiração de desafio e expiração de sessão corretamente', () => {
    expect(humanizeBiometricError('Token de sessão inválido ou expirado.').title).toBe(
      'O tempo desta tentativa acabou'
    );
    const sessionExpired = humanizeBiometricError(
      'Sua sessão expirou. Volte e faça login novamente para validar seu rosto.'
    );
    expect(sessionExpired.title).toBe('Sua sessão precisou ser renovada');
    expect(sessionExpired.actionLabel).toBe('Voltar para entrar');
  });

  it('trata câmera indisponível, oscilação de rede e fallback padrão', () => {
    expect(
      humanizeBiometricError('Não foi possível iniciar a câmera frontal neste aparelho.').title
    ).toBe('Não conseguimos abrir a câmera agora');
    expect(
      humanizeBiometricError('O servidor demorou para responder na validação facial.').title
    ).toBe('A conexão oscilou por um instante');
    expect(humanizeBiometricError('').title).toBe('Vamos tentar mais uma vez');
  });
});
