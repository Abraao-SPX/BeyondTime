import type { AuthSession } from '../../services/authService';
import {
  requestIcebreakerSuggestions,
  type IcebreakerResponseDto,
} from '../../services/wave2ApiService';
import {
  mapBackendResponseToIcebreakers,
  withTimeout,
  type IcebreakerItem,
} from './icebreakerFallback';

export { withTimeout };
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
 * já existentes em wave2ApiService.ts, aplicando timeout estrito de 2,5 s no cliente.
 */
export async function fetchIcebreakersWithTimeout(
  session: AuthSession,
  params: { conversationId: string; targetUserId: string },
  timeoutMs = ICEBREAKER_CLIENT_TIMEOUT_MS
): Promise<FetchIcebreakerResult> {
  const response: IcebreakerResponseDto = await withTimeout(
    requestIcebreakerSuggestions(session, {
      conversationId: params.conversationId,
      targetUserId: params.targetUserId,
    }),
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
