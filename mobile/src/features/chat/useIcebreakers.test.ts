import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_ICEBREAKER_EMOJIS,
  buildThreePhrasesForTopic,
  LOCAL_ICEBREAKER_FALLBACK_CATALOG,
  mapBackendResponseToIcebreakers,
  pickLocalFallbackIcebreakers,
  reconcileSelectionAfterManualEdit,
  resetApiBatchCounterForTests,
  shouldShowIcebreakerCard,
  withAbortableTimeout,
} from './icebreakerFallback';
import type { IcebreakerFetcher } from './icebreakerApi';
import {
  clearIcebreakerSessionCache,
  getRecentRegenerationCount,
  MAX_REGENERATIONS_PER_HOUR,
  REGENERATE_LIMIT_REACHED_LABEL,
  resolveIcebreakersForConnection,
} from './useIcebreakers';

describe('RF-10 BeyondAssistant — useIcebreakers, fallback, AbortController e regras reais', () => {
  beforeEach(() => {
    clearIcebreakerSessionCache();
    resetApiBatchCounterForTests();
  });

  it('adapta o contrato real do backend e gera IDs únicos por lote para não colidir entre regenerações', () => {
    const payload = {
      suggestions: [
        'Oi! Qual música da MPB você mais gosta de ouvir no fim da tarde?',
        'Olá! Você costuma caminhar cedo ou no fim do dia para relaxar?',
        'Oi! Um bom café coado combina com qual assunto bom para você?',
      ],
      details: [
        { text: 'Oi! Qual música da MPB você mais gosta de ouvir no fim da tarde?', category: 'Música', wordCount: 14 },
        { text: 'Olá! Você costuma caminhar cedo ou no fim do dia para relaxar?', category: 'Passeio', wordCount: 13 },
        { text: 'Oi! Um bom café coado combina com qual assunto bom para você?', category: 'Café', wordCount: 13 },
      ],
      sharedHobbies: ['MPB', 'Caminhada ao ar livre', 'Café da Tarde'],
      regionContext: 'Aracaju, Sergipe',
      source: 'SPRING_AI_LLM',
      providerModel: 'gemini-2.5-flash',
      latencyMs: 410,
    };

    const batch1 = mapBackendResponseToIcebreakers(payload);
    const batch2 = mapBackendResponseToIcebreakers(payload);

    expect(batch1).toHaveLength(3);
    expect(batch2).toHaveLength(3);
    expect(batch1.map((i) => i.id)).not.toEqual(batch2.map((i) => i.id));
    for (const item of batch1) {
      expect(item.label.split(' ').length).toBeLessThanOrEqual(3);
      expect(ALLOWED_ICEBREAKER_EMOJIS).toContain(item.emoji);
    }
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
    expect(first.rateLimited).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);

    const second = await resolveIcebreakersForConnection({
      connectionId: 'conv-1',
      targetUserId: 'user-2',
      fetcher,
    });
    expect(second.status).toBe('ready');
    expect(second.fromCache).toBe(true);
    expect(second.rateLimited).toBe(false);
    expect(second.suggestions).toEqual(first.suggestions);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('cai em fallback local silencioso em erro de rede/429 e cancela requisição real via AbortController no timeout', async () => {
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

    let capturedSignal: AbortSignal | null = null;
    await expect(
      withAbortableTimeout((signal) => {
        capturedSignal = signal;
        return new Promise<string>((resolve) => setTimeout(() => resolve('late'), 200));
      }, 20)
    ).rejects.toThrow('ICEBREAKER_TIMEOUT');
    expect(capturedSignal).not.toBeNull();
    expect(capturedSignal!.aborted).toBe(true);
  });

  it('bloqueia efetivamente a 6ª regeneração em 1 hora na função pura sem chamar o fetcher', async () => {
    const baseNow = 1_700_000_000_000;
    const fetcher = vi.fn<IcebreakerFetcher>().mockResolvedValue({
      source: 'LLM',
      suggestions: pickLocalFallbackIcebreakers(1),
    });

    for (let i = 0; i < MAX_REGENERATIONS_PER_HOUR; i += 1) {
      const res = await resolveIcebreakersForConnection({
        connectionId: 'conv-limit',
        targetUserId: 'user-9',
        fetcher,
        forceRefresh: true,
        now: baseNow + i * 1000,
      });
      expect(res.rateLimited).toBe(false);
    }

    expect(fetcher).toHaveBeenCalledTimes(5);
    expect(getRecentRegenerationCount('conv-limit', baseNow + 10_000)).toBe(5);

    // 6ª tentativa dentro da janela de 1 hora deve ser bloqueada sem chamar fetcher
    const blocked = await resolveIcebreakersForConnection({
      connectionId: 'conv-limit',
      targetUserId: 'user-9',
      fetcher,
      forceRefresh: true,
      now: baseNow + 15_000,
    });
    expect(blocked.rateLimited).toBe(true);
    expect(blocked.fromCache).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(5);

    // Copy alinhada à janela real de 1 hora (não contradiz com "Por hoje é só")
    expect(REGENERATE_LIMIT_REACHED_LABEL).not.toMatch(/por hoje/i);
    expect(getRecentRegenerationCount('conv-limit', baseNow + 60 * 60 * 1000 + 60_000)).toBe(0);
  });

  it('preserva sempre a frase real do backend em buildThreePhrasesForTopic mesmo ao variar offset e sem viés geográfico fixo', () => {
    const backendTopic = {
      id: 'api-1-1',
      label: 'Música e MPB',
      emoji: '🎶',
      text: 'Oi! Qual disco de MPB marcou uma fase especial da sua vida?',
    };

    const optionsOffset0 = buildThreePhrasesForTopic(backendTopic, 0);
    const optionsOffset1 = buildThreePhrasesForTopic(backendTopic, 1);

    expect(optionsOffset0).toHaveLength(3);
    expect(optionsOffset0[0].text).toBe(backendTopic.text);
    expect(optionsOffset1).toHaveLength(3);
    expect(optionsOffset1[0].text).toBe(backendTopic.text);

    // Verifica ausência de viés geográfico fixo no catálogo local e nas variações
    const biasPattern = /orla|atalaia|sergipan|s[aã]o jo[aã]o/i;
    for (const item of LOCAL_ICEBREAKER_FALLBACK_CATALOG) {
      expect(item.text).not.toMatch(biasPattern);
      const opts = buildThreePhrasesForTopic(item, 0);
      expect(opts).toHaveLength(3);
      expect(new Set(opts.map((o) => o.text)).size).toBe(3);
      for (const opt of opts) {
        expect(opt.text).not.toMatch(biasPattern);
      }
    }
  });

  it('controla visibilidade do cartão e limpeza da seleção após edição manual via helpers reais do módulo', () => {
    expect(shouldShowIcebreakerCard(0, false)).toBe(true);
    expect(shouldShowIcebreakerCard(0, true)).toBe(false);
    expect(shouldShowIcebreakerCard(1, false)).toBe(false);

    const same = reconcileSelectionAfterManualEdit('opt-1', 'Frase original', 'Frase original');
    expect(same).toEqual({ selectedId: 'opt-1', selectedText: 'Frase original' });

    const edited = reconcileSelectionAfterManualEdit('opt-1', 'Frase original', 'Frase editada');
    expect(edited).toEqual({ selectedId: null, selectedText: null });
  });
});
