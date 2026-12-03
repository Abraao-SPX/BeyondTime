import { useCallback, useEffect, useRef, useState } from 'react';
import {
  pickLocalFallbackIcebreakers,
  type IcebreakerItem,
} from './icebreakerFallback';
import type { IcebreakerFetcher } from './icebreakerApi';

export type IcebreakerStatus = 'idle' | 'loading' | 'ready' | 'fallback';

export const MAX_REGENERATIONS_PER_HOUR = 5;
export const REGENERATION_WINDOW_MS = 60 * 60 * 1000;
export const REGENERATE_LIMIT_REACHED_LABEL =
  'Aguarde um pouco para gerar novas ideias ou escreva do seu jeito.';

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
  rateLimited: boolean;
}

/**
 * Lógica pura de carregamento + cache por sessão + fallback silencioso + trava real de 5x/hora.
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
        rateLimited: false,
      };
    }
  } else {
    // Valida limite de 5 regenerações/hora também na camada pura antes de chamar a API
    if (getRecentRegenerationCount(connectionId, now) >= MAX_REGENERATIONS_PER_HOUR) {
      const cached = sessionCacheByConnection.get(connectionId);
      if (cached && cached.suggestions.length > 0) {
        return {
          status: cached.status,
          source: cached.source,
          suggestions: cached.suggestions,
          fromCache: true,
          rateLimited: true,
        };
      }
      const fallbackSuggestions = pickLocalFallbackIcebreakers(0);
      return {
        status: 'fallback',
        source: 'FALLBACK',
        suggestions: fallbackSuggestions,
        fromCache: false,
        rateLimited: true,
      };
    }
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
      rateLimited: false,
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
        rateLimited: false,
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
    rateLimited: false,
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
  // Estabiliza referência do fetcher para não re-disparar efeito em auto-refresh 401
  const fetcherRef = useRef<IcebreakerFetcher | null | undefined>(fetcher);
  fetcherRef.current = fetcher;
  const hasFetcher = Boolean(fetcher);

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
      fetcher: fetcherRef.current,
      forceRefresh: false,
    }).then((res) => {
      if (!mountedRef.current || requestSeqRef.current !== seq) return;
      setStatus(res.status);
      setSuggestions(res.suggestions);
      setSource(res.source);
    });
  }, [connectionId, targetUserId, isEmptyConversation, hasFetcher]);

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
      fetcher: fetcherRef.current,
      forceRefresh: true,
    });

    if (!mountedRef.current || requestSeqRef.current !== seq) return;
    setStatus(res.status);
    setSuggestions(res.suggestions);
    setSource(res.source);
    setRegenerationsUsed(getRecentRegenerationCount(connectionId));
  }, [connectionId, targetUserId, isEmptyConversation, status]);

  return {
    status,
    suggestions,
    source,
    isRegenerateDisabled: regenerationsUsed >= MAX_REGENERATIONS_PER_HOUR,
    regenerationsUsed,
    regenerate,
  };
}
