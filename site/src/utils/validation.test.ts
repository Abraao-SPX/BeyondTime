import { describe, expect, it } from 'vitest';
import {
  calculateAgeFromBirthDate,
  containsDangerousXss,
  sanitizeTextInput,
  validateBirthDate50Plus,
  validateContactValue,
  validateHobbiesSelection,
  validatePasswordMatch,
  validateStrongPassword,
} from './validation';

describe('validation.ts — Regras Críticas RF-01, RF-02, RF-03 e Segurança XSS', () => {
  it('bloqueia menores de 50 anos e aceita 50+ (RF-02)', () => {
    const refDate = new Date(2026, 10, 29);
    expect(calculateAgeFromBirthDate('15/03/1958', refDate)).toBe(68);
    expect(calculateAgeFromBirthDate('29/11/1976', refDate)).toBe(50);
    expect(calculateAgeFromBirthDate('30/11/1976', refDate)).toBe(49);

    expect(validateBirthDate50Plus('15/03/1958')).toBeNull();
    expect(validateBirthDate50Plus('01/01/2000')).toContain('50+');
    expect(validateBirthDate50Plus('31/02/1960')).toContain('inválida');
  });

  it('exige entre 3 e 10 hobbies distintos (RF-03)', () => {
    expect(validateHobbiesSelection(['mpb', 'leitura'])).toContain('3');
    expect(validateHobbiesSelection(['mpb', 'MPB', 'leitura'])).toContain('3');
    expect(validateHobbiesSelection(['mpb', 'leitura', 'forro'])).toBeNull();
    expect(
      validateHobbiesSelection([
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'h7',
        'h8',
        'h9',
        'h10',
        'h11',
      ])
    ).toContain('10');
  });

  it('detecta e remove payloads XSS / scripts / entidades codificadas', () => {
    expect(containsDangerousXss('<script>alert(1)</script>')).toBe(true);
    expect(containsDangerousXss('javascript:alert(1)')).toBe(true);
    expect(containsDangerousXss('&lt;img onerror=alert(1)&gt;')).toBe(true);
    expect(containsDangerousXss('Maria Helena, Aracaju - SE')).toBe(false);

    expect(sanitizeTextInput('<script>alert(1)</script>Olá Sergipe')).toBe('Olá Sergipe');
  });

  it('valida política de senha forte e confirmação (RF-01)', () => {
    expect(validateStrongPassword('fraca')).not.toBeNull();
    expect(validateStrongPassword('SemNumero!')).not.toBeNull();
    expect(validateStrongPassword('Com Espaco1!')).not.toBeNull();
    expect(validateStrongPassword('Beyond50+!')).toBeNull();
    expect(validatePasswordMatch('Beyond50+!', 'Outra50+!')).not.toBeNull();
    expect(validatePasswordMatch('Beyond50+!', 'Beyond50+!')).toBeNull();
  });

  it('valida e-mail e celular com DDD', () => {
    expect(validateContactValue('maria@beyondtime.com.br')).toBeNull();
    expect(validateContactValue('(79) 99999-1234')).toBeNull();
    expect(validateContactValue('invalido')).not.toBeNull();
  });
});
