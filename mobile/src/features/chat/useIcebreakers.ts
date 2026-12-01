import { useCallback, useEffect, useRef, useState } from 'react';
import {
  pickLocalFallbackIcebreakers,
  type IcebreakerItem,
} from './icebreakerFallback';
import type { IcebreakerFetcher } from './icebreakerApi';

export type IcebreakerStatus = 'idle' | 'loading' | 'ready' | 'fallback';

export const MAX_REGENERATIONS_PER_HOUR = 5;
export const REGENERATION_WINDOW_MS = 60 * 60 * 1000;
export const REGENERATE_LIMIT_REACHED_LABEL = 'Por hoje é só. Escreva do seu jeito.';

interface CachedIcebreakerEntry {
  status: 'ready' | 'fallback';
  suggestions: IcebreakerItem[];
  source: 'LLM' | 'FALLBACK';
  fallbackBatch: number;
}

const sessionCacheByConnection = new Map<string, CachedIcebreakerEntry>();
const regenerationTimestampsByConnection = new Map<string, number[]>();

export function clearIcebreakerSessionCache(): void {
  sessionCacheByConnection.clear();
  regenerationTimestampsByConnection.clear();
}

export function getRecentRegenerationCount(connectionId: string, now = Date.now()): number {
  const cutoff = now - REGENERATION_WINDOW_MS;
  const list = regenerationTimestampsByConnection.get(connectionId) ?? [];
  const recent = list.filter((ts) => ts > cutoff);
  if (recent.length > 0) {
    regenerationTimestampsByConnection.set(connectionId, recent);
  } else {
    regenerationTimestampsByConnection.delete(connectionId);
  }
  return recent.length;
}

function recordRegeneration(connectionId: string, now = Date.now()): number {
  const cutoff = now - REGENERATION_WINDOW_MS;
  const list = regenerationTimestampsByConnection.get(connectionId) ?? [];
  const recent = list.filter((ts) => ts > cutoff);
  recent.push(now);
  regenerationTimestampsByConnection.set(connectionId, recent);
  return recent.length;
}

export interface IcebreakerResolution {
  status: 'ready' | 'fallback';
  source: 'LLM' | 'FALLBACK';
  suggestions: IcebreakerItem[];
  fromCache: boolean;
}

/**
 * Lógica pura de carregamento + cache por sessão + fallback silencioso + limite de 5x/hora.
 * Exportada para testes unitários diretos em Vitest sem depender de DOM/RN.
 */
export async function resolveIcebreakersForConnection(params: {
  connectionId: string;
  targetUserId: string;
  fetcher?: IcebreakerFetcher | null;
  forceRefresh?: boolean;
  now?: number;
}): Promise<IcebreakerResolution> {
  const { connectionId, targetUserId, fetcher, forceRefresh = false, now = Date.now() } = params;

  if (!forceRefresh) {
    const cached = sessionCacheByConnection.get(connectionId);
    if (cached && cached.suggestions.length > 0) {
      return {
        status: cached.status,
        source: cached.source,
        suggestions: cached.suggestions,
        fromCache: true,
      };
    }
  } else {
    recordRegeneration(connectionId, now);
  }

  const prevBatch = sessionCacheByConnection.get(connectionId)?.fallbackBatch ?? -1;
  const nextBatch = prevBatch + 1;

  if (!fetcher) {
    const fallbackSuggestions = pickLocalFallbackIcebreakers(nextBatch);
    sessionCacheByConnection.set(connectionId, {
      status: 'fallback',
      source: 'FALLBACK',
      suggestions: fallbackSuggestions,
      fallbackBatch: nextBatch,
    });
    return {
      status: 'fallback',
      source: 'FALLBACK',
      suggestions: fallbackSuggestions,
      fromCache: false,
    };
  }

  try {
    const result = await fetcher({
      conversationId: connectionId,
      targetUserId,
    });
    if (result.suggestions.length >= 3) {
      const topThree = result.suggestions.slice(0, 3);
      sessionCacheByConnection.set(connectionId, {
        status: 'ready',
        source: result.source,
        suggestions: topThree,
        fallbackBatch: prevBatch,
      });
      return {
        status: 'ready',
        source: result.source,
        suggestions: topThree,
        fromCache: false,
      };
    }
  } catch {
    // Falha de rede, 429, 5xx ou timeout 2,5 s -> fallback local silencioso sem mensagem de erro
  }

  const fallbackSuggestions = pickLocalFallbackIcebreakers(nextBatch);
  sessionCacheByConnection.set(connectionId, {
    status: 'fallback',
    source: 'FALLBACK',
    suggestions: fallbackSuggestions,
    fallbackBatch: nextBatch,
  });
  return {
    status: 'fallback',
    source: 'FALLBACK',
    suggestions: fallbackSuggestions,
    fromCache: false,
  };
}

export interface UseIcebreakersOptions {
  connectionId: string;
  targetUserId: string;
  isEmptyConversation: boolean;
  fetcher?: IcebreakerFetcher | null;
}

export interface UseIcebreakersResult {
  status: IcebreakerStatus;
  suggestions: IcebreakerItem[];
  source: 'LLM' | 'FALLBACK';
  isRegenerateDisabled: boolean;
  regenerationsUsed: number;
  regenerate: () => Promise<void>;
}

export function useIcebreakers({
  connectionId,
  targetUserId,
  isEmptyConversation,
  fetcher,
}: UseIcebreakersOptions): UseIcebreakersResult {
  const initialCached = isEmptyConversation
    ? sessionCacheByConnection.get(connectionId)
    : undefined;

  const [status, setStatus] = useState<IcebreakerStatus>(() =>
    !isEmptyConversation
      ? 'idle'
      : initialCached
        ? initialCached.status
        : 'loading'
  );
  const [suggestions, setSuggestions] = useState<IcebreakerItem[]>(
    () => initialCached?.suggestions ?? []
  );
  const [source, setSource] = useState<'LLM' | 'FALLBACK'>(
    () => initialCached?.source ?? 'FALLBACK'
  );
  const [regenerationsUsed, setRegenerationsUsed] = useState<number>(() =>
    getRecentRegenerationCount(connectionId)
  );

  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isEmptyConversation) {
      setStatus('idle');
      return;
    }

    setRegenerationsUsed(getRecentRegenerationCount(connectionId));

    const cached = sessionCacheByConnection.get(connectionId);
    if (cached && cached.suggestions.length > 0) {
      setStatus(cached.status);
      setSuggestions(cached.suggestions);
      setSource(cached.source);
      return;
    }

    const seq = ++requestSeqRef.current;
    setStatus('loading');

    void resolveIcebreakersForConnection({
      connectionId,
      targetUserId,
      fetcher,
      forceRefresh: false,
    }).then((res) => {
      if (!mountedRef.current || requestSeqRef.current !== seq) return;
      setStatus(res.status);
      setSuggestions(res.suggestions);
      setSource(res.source);
    });
  }, [connectionId, targetUserId, isEmptyConversation, fetcher]);

  const regenerate = useCallback(async () => {
    if (!isEmptyConversation || status === 'loading') return;
    const currentCount = getRecentRegenerationCount(connectionId);
    setRegenerationsUsed(currentCount);
    if (currentCount >= MAX_REGENERATIONS_PER_HOUR) {
      return;
    }

    const seq = ++requestSeqRef.current;
    setStatus('loading');

    const res = await resolveIcebreakersForConnection({
      connectionId,
      targetUserId,
      fetcher,
      forceRefresh: true,
    });

    if (!mountedRef.current || requestSeqRef.current !== seq) return;
    setStatus(res.status);
    setSuggestions(res.suggestions);
    setSource(res.source);
    setRegenerationsUsed(getRecentRegenerationCount(connectionId));
  }, [connectionId, targetUserId, isEmptyConversation, fetcher, status]);

  return {
    status,
    suggestions,
    source,
    isRegenerateDisabled: regenerationsUsed >= MAX_REGENERATIONS_PER_HOUR,
    regenerationsUsed,
    regenerate,
  };
}
