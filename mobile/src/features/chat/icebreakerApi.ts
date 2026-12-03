import type { AuthSession } from '../../services/authService';
import {
  requestIcebreakerSuggestions,
  type IcebreakerResponseDto,
} from '../../services/wave2ApiService';
import {
  mapBackendResponseToIcebreakers,
  withAbortableTimeout,
  type IcebreakerItem,
} from './icebreakerFallback';

export { withAbortableTimeout };
export const ICEBREAKER_CLIENT_TIMEOUT_MS = 2500;

export interface FetchIcebreakerResult {
  source: 'LLM' | 'FALLBACK';
  suggestions: IcebreakerItem[];
}

export type IcebreakerFetcher = (params: {
  conversationId: string;
  targetUserId: string;
}) => Promise<FetchIcebreakerResult>;

function normalizeSource(rawSource?: string | null): 'LLM' | 'FALLBACK' {
  const upper = (rawSource || '').toUpperCase();
  if (upper.includes('LLM')) return 'LLM';
  return 'FALLBACK';
}

/**
 * Chama POST /api/v1/ai/icebreaker reutilizando o cliente HTTP autenticado e o JWT
 * já existentes em wave2ApiService.ts, com cancelamento real via AbortController em 2,5 s.
 */
export async function fetchIcebreakersWithTimeout(
  session: AuthSession,
  params: { conversationId: string; targetUserId: string },
  timeoutMs = ICEBREAKER_CLIENT_TIMEOUT_MS
): Promise<FetchIcebreakerResult> {
  const response: IcebreakerResponseDto = await withAbortableTimeout(
    (signal) =>
      requestIcebreakerSuggestions(
        session,
        {
          conversationId: params.conversationId,
          targetUserId: params.targetUserId,
        },
        { signal }
      ),
    timeoutMs
  );

  const mapped = mapBackendResponseToIcebreakers(response);
  if (mapped.length < 3) {
    throw new Error('ICEBREAKER_INVALID_PAYLOAD');
  }

  return {
    source: normalizeSource(response.source),
    suggestions: mapped.slice(0, 3),
  };
}
