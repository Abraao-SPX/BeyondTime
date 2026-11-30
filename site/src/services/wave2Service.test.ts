import { describe, expect, it } from 'vitest';
import {
  buildIcebreakerSuggestions,
  computeAffinityCandidates,
  getHobbyLabel,
} from './wave2Service';
import type { ChatThread, Wave2State } from '../types/wave2';

const EMPTY_WAVE2_STATE: Wave2State = {
  likedIds: [],
  passedIds: [],
  threads: [],
  blockedContacts: [],
};

describe('wave2Service.ts — Match por Afinidade em Sergipe (RF-05) e Quebra-Gelo (RF-10)', () => {
  it('prioriza candidatos da mesma cidade e com hobbies em comum (RF-05)', () => {
    const ranked = computeAffinityCandidates(
      ['caminhada', 'leitura', 'mpb', 'cafe-e-prosa'],
      'Aracaju',
      'Amizade',
      EMPTY_WAVE2_STATE
    );

    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0].city).toBe('Aracaju');
    expect(ranked[0].sameCity).toBe(true);
    expect(ranked[0].sharedHobbies.length).toBeGreaterThanOrEqual(2);
    expect(ranked[0].affinityPercent).toBeGreaterThanOrEqual(70);
  });

  it('oculta imediatamente contatos bloqueados ou já interagidos (RF-08)', () => {
    const all = computeAffinityCandidates(['mpb', 'leitura', 'caminhada'], 'Aracaju', null, EMPTY_WAVE2_STATE);
    const firstId = all[0].id;

    const filtered = computeAffinityCandidates(['mpb', 'leitura', 'caminhada'], 'Aracaju', null, {
      ...EMPTY_WAVE2_STATE,
      blockedContacts: [
        {
          id: firstId,
          fullName: all[0].fullName,
          age: all[0].age,
          city: all[0].city,
          avatarUrl: all[0].avatarUrl,
          blockedAt: new Date().toISOString(),
        },
      ],
    });

    expect(filtered.some((c) => c.id === firstId)).toBe(false);
  });

  it('gera 3 sugestões quebra-gelo curtas e usa apenas o primeiro nome (RF-10)', () => {
    const thread: ChatThread = {
      contactId: 'u-1',
      contactName: 'Helena Tavares Silva',
      contactAge: 62,
      contactCity: 'Aracaju (SE)',
      contactGoal: 'Amizade',
      contactAvatarUrl: '/assets/perfil-helena.svg',
      affinityPercent: 92,
      verifiedIdentity: true,
      sharedHobbies: ['mpb', 'caminhada'],
      messages: [],
      unreadCount: 0,
    };

    const suggestions = buildIcebreakerSuggestions(thread);
    expect(suggestions).toHaveLength(3);
    expect(suggestions[0]).toContain('Helena');
    expect(suggestions[0]).not.toContain('Tavares');
    expect(suggestions[0]).not.toContain('Silva');
    expect(getHobbyLabel('mpb')).toBeTruthy();
  });
});
