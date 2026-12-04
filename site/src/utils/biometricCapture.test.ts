import { describe, expect, it } from 'vitest';
import { humanizeWebBiometricError } from './biometricCapture';

describe('biometricCapture — humanizeWebBiometricError (RF-11 Web)', () => {
  it('não acusa o usuário de fraude quando o modelo MiniFASNet está indisponível em fail-closed', () => {
    const res = humanizeWebBiometricError(
      'Modelo anti-spoofing MiniFASNet indisponível (modo fail-closed).'
    );
    expect(res.title).toBe('Serviço temporariamente instável');
    expect(res.body).not.toMatch(/fraude|minifasnet|tela/i);
  });

  it('classifica fraude real em tela ou foto impressa corretamente', () => {
    const res = humanizeWebBiometricError(
      'Tentativa de fraude detectada: foto impressa em papel identificada (21.0%).'
    );
    expect(res.title).toBe('Precisamos ver você ao vivo');
  });

  it('traduz falha de vídeo curto ou gravação incompleta sem confundir com câmera ou rede', () => {
    expect(humanizeWebBiometricError('Vídeo muito curto para análise (5 frames).').title).toBe(
      'A gravação não ficou completa'
    );
    expect(
      humanizeWebBiometricError('Não foi possível capturar o vídeo da câmera. Tente novamente.')
        .title
    ).toBe('A gravação não ficou completa');
    expect(
      humanizeWebBiometricError('Este navegador não suporta gravação de vídeo para prova de vida.')
        .title
    ).toBe('Navegador sem suporte para vídeo');
  });

  it('traduz erro de 1/3 cores validadas, rosto não reconhecido e HTTP 429', () => {
    const delta = humanizeWebBiometricError('Reflexo não compatível (1/3 cores validadas).');
    expect(delta.title).toBe('A luz não chegou bem ao seu rosto');
    expect(delta.body).not.toMatch(/1\/3|reflexo não compatível/i);

    expect(
      humanizeWebBiometricError(
        'Rosto não reconhecido ou prova de vida reprovada. Apenas o titular da conta pode entrar.'
      ).title
    ).toBe('Não reconhecemos você desta vez');

    expect(
      humanizeWebBiometricError('Muitas tentativas seguidas. Aguarde 1 minuto e tente novamente.')
        .title
    ).toBe('Vamos dar uma pequena pausa');
  });
});
