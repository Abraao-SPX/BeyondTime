import type { IcebreakerResponseDto } from '../../services/wave2ApiService';

export interface IcebreakerItem {
  id: string;
  label: string;
  emoji: string;
  text: string;
}

export const ALLOWED_ICEBREAKER_EMOJIS = [
  '🎶',
  '🌅',
  '☕',
  '📚',
  '🌿',
  '🍲',
  '🎣',
  '🚶',
  '💃',
  '🎨',
] as const;

export const LOCAL_ICEBREAKER_FALLBACK_CATALOG: readonly IcebreakerItem[] = [
  {
    id: 'local-1',
    label: 'Música e MPB',
    emoji: '🎶',
    text: 'Olá! Qual música brasileira traz boas lembranças para você ouvir em um fim de tarde tranquilo?',
  },
  {
    id: 'local-2',
    label: 'Caminhada na orla',
    emoji: '🌅',
    text: 'Oi! Você prefere caminhar cedo para aproveitar a brisa ou no fim da tarde vendo o pôr do sol?',
  },
  {
    id: 'local-3',
    label: 'Tomar um café',
    emoji: '☕',
    text: 'Olá! Um bom café passado na hora combina com que tipo de conversa para você?',
  },
  {
    id: 'local-4',
    label: 'Livro favorito',
    emoji: '📚',
    text: 'Oi! Qual livro ou história marcou sua vida e você recomendaria para uma boa leitura?',
  },
  {
    id: 'local-5',
    label: 'Plantas e jardim',
    emoji: '🌿',
    text: 'Olá! Você gosta de cuidar de plantas em casa ou passear em praças arborizadas?',
  },
  {
    id: 'local-6',
    label: 'Receita de casa',
    emoji: '🍲',
    text: 'Oi! Qual prato caseiro tem cheiro de almoço de domingo e sempre alegra a sua mesa?',
  },
  {
    id: 'local-7',
    label: 'Passeio tranquilo',
    emoji: '🚶',
    text: 'Olá! Que lugar calmo da sua cidade você mais gosta de visitar no tempo livre?',
  },
  {
    id: 'local-8',
    label: 'Arte e cultura',
    emoji: '🎨',
    text: 'Oi! Você costuma gostar mais de música ao vivo, teatro ou um bom filme em casa?',
  },
];

export function pickLocalFallbackIcebreakers(batchIndex = 0): IcebreakerItem[] {
  const total = LOCAL_ICEBREAKER_FALLBACK_CATALOG.length;
  const start = ((batchIndex * 3) % total + total) % total;
  const picked: IcebreakerItem[] = [];
  for (let i = 0; i < 3; i += 1) {
    picked.push(LOCAL_ICEBREAKER_FALLBACK_CATALOG[(start + i) % total]);
  }
  return picked;
}

const KEYWORD_TO_LABEL_EMOJI: Array<{
  pattern: RegExp;
  label: string;
  emoji: (typeof ALLOWED_ICEBREAKER_EMOJIS)[number];
}> = [
  { pattern: /mpb|m[uú]sica|samba|choro|seresta|coral|sertanej/i, label: 'Música e MPB', emoji: '🎶' },
  { pattern: /forr[oó]|dan[cç]a|sal[aã]o/i, label: 'Dança e forró', emoji: '💃' },
  { pattern: /orla|praia|mar|p[oô]r do sol|sol/i, label: 'Caminhada na orla', emoji: '🌅' },
  { pattern: /caminh|passeio|parque|trilha|bicicleta|viag/i, label: 'Passeio tranquilo', emoji: '🚶' },
  { pattern: /caf[eé]|ch[aá]|prosa|conversa/i, label: 'Tomar um café', emoji: '☕' },
  { pattern: /livro|leitura|hist[oó]ria/i, label: 'Livro favorito', emoji: '📚' },
  { pattern: /planta|jardin|natureza|ecoturismo/i, label: 'Plantas e jardim', emoji: '🌿' },
  { pattern: /culin[aá]ria|comida|receita|cozinh|almo[cç]o|gastronom|feira/i, label: 'Culinária regional', emoji: '🍲' },
  { pattern: /pesca|rio|lago/i, label: 'Pesca tranquila', emoji: '🎣' },
  { pattern: /arte|pintura|artesanato|cinema|teatro|fotograf/i, label: 'Arte e cultura', emoji: '🎨' },
];

function shortenLabelToMax3Words(raw: string): string {
  const cleaned = raw
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Boa conversa';
  const words = cleaned.split(' ').slice(0, 3);
  return words.join(' ');
}

function resolveLabelAndEmoji(
  text: string,
  category?: string | null,
  hobby?: string | null,
  fallbackIndex = 0
): { label: string; emoji: string } {
  const haystack = `${hobby || ''} ${category || ''} ${text}`;
  for (const rule of KEYWORD_TO_LABEL_EMOJI) {
    if (rule.pattern.test(haystack)) {
      const label = hobby ? shortenLabelToMax3Words(hobby) : rule.label;
      return { label, emoji: rule.emoji };
    }
  }
  const fallbackItem = LOCAL_ICEBREAKER_FALLBACK_CATALOG[fallbackIndex % LOCAL_ICEBREAKER_FALLBACK_CATALOG.length];
  return {
    label: hobby ? shortenLabelToMax3Words(hobby) : category ? shortenLabelToMax3Words(category) : fallbackItem.label,
    emoji: fallbackItem.emoji,
  };
}

/**
 * Adapta o contrato real do backend (`IcebreakerResponseDto`: suggestions, details, sharedHobbies)
 * para os 3 chips do frame `Chat_Conversa_Individual` (`id`, `label`, `emoji`, `text`).
 */
export function mapBackendResponseToIcebreakers(
  response: IcebreakerResponseDto | null | undefined
): IcebreakerItem[] {
  if (!response) return [];
  const rawTexts =
    Array.isArray(response.suggestions) && response.suggestions.length > 0
      ? response.suggestions
      : Array.isArray(response.details)
        ? response.details.map((d) => d.text)
        : [];

  const seen = new Set<string>();
  const items: IcebreakerItem[] = [];

  for (let i = 0; i < rawTexts.length && items.length < 3; i += 1) {
    const cleanText = String(rawTexts[i] || '').trim();
    if (!cleanText || seen.has(cleanText)) continue;
    seen.add(cleanText);

    const detail = response.details?.[i];
    const sharedHobby = response.sharedHobbies?.[i];
    const { label, emoji } = resolveLabelAndEmoji(
      cleanText,
      detail?.category,
      sharedHobby,
      items.length
    );

    items.push({
      id: String(items.length + 1),
      label,
      emoji,
      text: cleanText,
    });
  }

  return items;
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('ICEBREAKER_TIMEOUT'));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}
