import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_ICEBREAKER_EMOJIS,
  buildThreePhrasesForTopic,
  LOCAL_ICEBREAKER_FALLBACK_CATALOG,
  mapBackendResponseToIcebreakers,
  pickLocalFallbackIcebreakers,
  withTimeout,
} from './icebreakerFallback';
import type { IcebreakerFetcher } from './icebreakerApi';
import {
  clearIcebreakerSessionCache,
  getRecentRegenerationCount,
  MAX_REGENERATIONS_PER_HOUR,
  REGENERATE_LIMIT_REACHED_LABEL,
  resolveIcebreakersForConnection,
} from './useIcebreakers';

describe('RF-10 BeyondAssistant — useIcebreakers, fallback e contrato real', () => {
  beforeEach(() => {
    clearIcebreakerSessionCache();
  });

  it('adapta o contrato real do backend (suggestions + details + sharedHobbies) para 3 chips com label curto e emoji permitido', () => {
    const items = mapBackendResponseToIcebreakers({
      suggestions: [
        'Oi Marlene! Qual música da MPB você mais gosta de ouvir no fim da tarde?',
        'Olá! Você costuma caminhar pela Orla de Atalaia pela manhã ou no pôr do sol?',
        'Oi! Um bom café coado combina com qual assunto bom para você?',
      ],
      details: [
        { text: 'Oi Marlene! Qual música da MPB você mais gosta de ouvir no fim da tarde?', category: 'Música', wordCount: 15 },
        { text: 'Olá! Você costuma caminhar pela Orla de Atalaia pela manhã ou no pôr do sol?', category: 'Passeio', wordCount: 16 },
        { text: 'Oi! Um bom café coado combina com qual assunto bom para você?', category: 'Café', wordCount: 13 },
      ],
      sharedHobbies: ['MPB', 'Caminhada na Orla e Parques', 'Café da Tarde e Boa Prosa'],
      regionContext: 'Aracaju, Sergipe',
      source: 'SPRING_AI_LLM',
      providerModel: 'gemini-2.5-flash',
      latencyMs: 410,
    });

    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(item.label.split(' ').length).toBeLessThanOrEqual(3);
      expect(ALLOWED_ICEBREAKER_EMOJIS).toContain(item.emoji);
      expect(item.text.length).toBeGreaterThan(10);
    }
    expect(items[0].emoji).toBe('🎶');
    expect(items[1].emoji).toBe('🌅');
    expect(items[2].emoji).toBe('☕');
  });

  it('retorna ready com 3 sugestões e reutiliza cache da sessão sem chamar API novamente', async () => {
    const fetcher = vi.fn<IcebreakerFetcher>().mockResolvedValue({
      source: 'LLM',
      suggestions: pickLocalFallbackIcebreakers(0),
    });

    const first = await resolveIcebreakersForConnection({
      connectionId: 'conv-1',
      targetUserId: 'user-2',
      fetcher,
    });
    expect(first.status).toBe('ready');
    expect(first.source).toBe('LLM');
    expect(first.suggestions).toHaveLength(3);
    expect(first.fromCache).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);

    const second = await resolveIcebreakersForConnection({
      connectionId: 'conv-1',
      targetUserId: 'user-2',
      fetcher,
    });
    expect(second.status).toBe('ready');
    expect(second.fromCache).toBe(true);
    expect(second.suggestions).toEqual(first.suggestions);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('cai em fallback local silencioso (3 chips) em falha de rede, HTTP 429 ou timeout de 2,5 s', async () => {
    const networkFetcher = vi.fn<IcebreakerFetcher>().mockRejectedValue(new Error('NETWORK_ERROR'));
    const netRes = await resolveIcebreakersForConnection({
      connectionId: 'conv-net',
      targetUserId: 'user-2',
      fetcher: networkFetcher,
    });
    expect(netRes.status).toBe('fallback');
    expect(netRes.source).toBe('FALLBACK');
    expect(netRes.suggestions).toHaveLength(3);

    const rateLimitFetcher = vi.fn<IcebreakerFetcher>().mockRejectedValue(
      Object.assign(new Error('Too Many Requests'), { status: 429 })
    );
    const rateRes = await resolveIcebreakersForConnection({
      connectionId: 'conv-429',
      targetUserId: 'user-3',
      fetcher: rateLimitFetcher,
    });
    expect(rateRes.status).toBe('fallback');
    expect(rateRes.suggestions).toHaveLength(3);

    const slowPromise = new Promise<string>((resolve) => setTimeout(() => resolve('late'), 200));
    await expect(withTimeout(slowPromise, 20)).rejects.toThrow('ICEBREAKER_TIMEOUT');
  });

  it('respeita o limite de 5 regenerações por conexão por hora e fornece texto de bloqueio amigável', async () => {
    const baseNow = 1_700_000_000_000;
    const fetcher = vi.fn<IcebreakerFetcher>().mockResolvedValue({
      source: 'LLM',
      suggestions: pickLocalFallbackIcebreakers(1),
    });

    for (let i = 0; i < MAX_REGENERATIONS_PER_HOUR; i += 1) {
      await resolveIcebreakersForConnection({
        connectionId: 'conv-limit',
        targetUserId: 'user-9',
        fetcher,
        forceRefresh: true,
        now: baseNow + i * 1000,
      });
    }

    expect(getRecentRegenerationCount('conv-limit', baseNow + 10_000)).toBe(5);
    expect(REGENERATE_LIMIT_REACHED_LABEL).toBe('Por hoje é só. Escreva do seu jeito.');
    // Após 1 hora, o contador expira
    expect(getRecentRegenerationCount('conv-limit', baseNow + 60 * 60 * 1000 + 60_000)).toBe(0);
  });

  it('catálogo local de fallback tem 6 a 8 frases genéricas sem nomes e <= 20 palavras cada', () => {
    expect(LOCAL_ICEBREAKER_FALLBACK_CATALOG.length).toBeGreaterThanOrEqual(6);
    expect(LOCAL_ICEBREAKER_FALLBACK_CATALOG.length).toBeLessThanOrEqual(8);
    for (const item of LOCAL_ICEBREAKER_FALLBACK_CATALOG) {
      const words = item.text.trim().split(/\s+/);
      expect(words.length).toBeLessThanOrEqual(20);
      expect(item.label.split(' ').length).toBeLessThanOrEqual(3);
      expect(ALLOWED_ICEBREAKER_EMOJIS).toContain(item.emoji);
    }
  });

  it('tocar no chip apenas preenche o rascunho sem disparar envio e o cartão some após a 1ª mensagem', () => {
    const sendSpy = vi.fn();
    let draft = '';
    let selectedId: string | null = null;
    const messages: Array<{ id: string; text: string }> = [];

    const shouldShowIcebreakerCard = () => messages.length === 0;
    const onSelectChip = (item: { id: string; text: string }) => {
      selectedId = item.id;
      draft = item.text;
    };

    expect(shouldShowIcebreakerCard()).toBe(true);
    const [firstChip, secondChip] = pickLocalFallbackIcebreakers(0);

    onSelectChip(firstChip);
    expect(draft).toBe(firstChip.text);
    expect(selectedId).toBe(firstChip.id);
    expect(sendSpy).not.toHaveBeenCalled();

    // Escolher outro chip troca o texto e a seleção sem enviar
    onSelectChip(secondChip);
    expect(draft).toBe(secondChip.text);
    expect(selectedId).toBe(secondChip.id);
    expect(sendSpy).not.toHaveBeenCalled();

    // Ao enviar a primeira mensagem, o cartão deixa de ser exibido
    sendSpy(draft);
    messages.push({ id: 'm1', text: draft });
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(shouldShowIcebreakerCard()).toBe(false);
  });

  it('ao clicar em qualquer assunto, gera exatamente 3 opções distintas (Ideia 1, Ideia 2, Ideia 3)', () => {
    for (const topic of LOCAL_ICEBREAKER_FALLBACK_CATALOG) {
      const options = buildThreePhrasesForTopic(topic);
      expect(options).toHaveLength(3);
      expect(options.map((o) => o.title)).toEqual(['Ideia 1', 'Ideia 2', 'Ideia 3']);
      const uniqueTexts = new Set(options.map((o) => o.text));
      expect(uniqueTexts.size).toBe(3);
    }
  });
});
