import { describe, expect, it } from 'vitest';
import { dataUrlToBytes } from './chatE2eeCrypto';

describe('chatE2eeCrypto — dataUrlToBytes (compatibilidade CSP)', () => {
  it('decodifica Data URL base64 de imagem ou áudio sem usar fetch()', () => {
    const raw = 'BeyondTime 50+ E2EE';
    const b64 = btoa(raw);
    const bytes = dataUrlToBytes(`data:image/jpeg;base64,${b64}`);
    expect(new TextDecoder().decode(bytes)).toBe(raw);
  });

  it('decodifica Data URL texto url-encoded', () => {
    const bytes = dataUrlToBytes('data:text/plain,Ola%20Sergipe');
    expect(new TextDecoder().decode(bytes)).toBe('Ola Sergipe');
  });

  it('rejeita Data URL malformada sem vírgula separadora', () => {
    expect(() => dataUrlToBytes('invalid-data-url')).toThrow();
  });
});
