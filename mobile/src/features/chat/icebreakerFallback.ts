import type { IcebreakerResponseDto } from '../../services/wave2ApiService';

export interface IcebreakerItem {
  id: string;
  label: string;
  emoji: string;
  text: string;
}

export interface IcebreakerPhraseOption {
  id: string;
  title: string;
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
    label: 'Caminhada ao ar livre',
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
  { pattern: /forr[oó]|dan[cç]a|sal[aã]o/i, label: 'Dança e música', emoji: '💃' },
  { pattern: /orla|praia|mar|p[oô]r do sol|sol/i, label: 'Fim de tarde', emoji: '🌅' },
  { pattern: /caminh|passeio|parque|trilha|bicicleta|viag/i, label: 'Passeio tranquilo', emoji: '🚶' },
  { pattern: /caf[eé]|ch[aá]|prosa|conversa/i, label: 'Tomar um café', emoji: '☕' },
  { pattern: /livro|leitura|hist[oó]ria/i, label: 'Livro favorito', emoji: '📚' },
  { pattern: /planta|jardin|natureza|ecoturismo/i, label: 'Plantas e jardim', emoji: '🌿' },
  { pattern: /culin[aá]ria|comida|receita|cozinh|almo[cç]o|gastronom|feira/i, label: 'Receita de casa', emoji: '🍲' },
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
  const fallbackItem =
    LOCAL_ICEBREAKER_FALLBACK_CATALOG[fallbackIndex % LOCAL_ICEBREAKER_FALLBACK_CATALOG.length];
  return {
    label: hobby
      ? shortenLabelToMax3Words(hobby)
      : category
        ? shortenLabelToMax3Words(category)
        : fallbackItem.label,
    emoji: fallbackItem.emoji,
  };
}

let apiBatchCounter = 0;

export function resetApiBatchCounterForTests(): void {
  apiBatchCounter = 0;
}

/**
 * Adapta o contrato real do backend (`IcebreakerResponseDto`: suggestions, details, sharedHobbies)
 * para os 3 chips do frame `Chat_Conversa_Individual` com IDs únicos por lote.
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

  const batchId = ++apiBatchCounter;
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
      id: `api-${batchId}-${items.length + 1}`,
      label,
      emoji,
      text: cleanText,
    });
  }

  return items;
}

export function withAbortableTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number
): Promise<T> {
  const controller = new AbortController();

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error('ICEBREAKER_TIMEOUT'));
    }, timeoutMs);

    task(controller.signal).then(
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

const TOPIC_EXTRA_PHRASES: Array<{ pattern: RegExp; phrases: readonly string[] }> = [
  {
    pattern: /mpb|m[uú]sica|samba|choro|seresta|coral|sertanej/i,
    phrases: [
      'Qual cantor ou cantora marcou a sua vida e você sempre gosta de ouvir?',
      'Tem alguma música antiga que você nunca esqueceu e adora relembrar?',
      'Qual canção combina com um fim de tarde calmo na sua casa?',
    ],
  },
  {
    pattern: /forr[oó]|dan[cç]a|sal[aã]o/i,
    phrases: [
      'Você prefere uma música mais animada ou uma melodia bem calma para dançar?',
      'Qual ritmo ou canção sempre traz boas lembranças de festas em família?',
      'Costuma ouvir música para dançar em casa ou prefere apresentações ao vivo?',
    ],
  },
  {
    pattern: /orla|praia|mar|p[oô]r do sol|sol/i,
    phrases: [
      'Você prefere aproveitar a manhã bem cedo ou o fim de tarde vendo o pôr do sol?',
      'Tem algum lugar ao ar livre onde você gosta de sentar e conversar com calma?',
      'Caminhar ao ar livre renova o dia, não é? Costuma sair quantas vezes na semana?',
    ],
  },
  {
    pattern: /caminh|passeio|parque|trilha|bicicleta|viag/i,
    phrases: [
      'Qual passeio tranquilo você mais gosta de fazer para relaxar no fim de semana?',
      'Você prefere passear em parques arborizados ou conhecer lugares novos por perto?',
      'Se pudesse escolher um destino calmo para a próxima viagem, para onde iria?',
    ],
  },
  {
    pattern: /caf[eé]|ch[aá]|prosa|conversa/i,
    phrases: [
      'Um café coado na hora combina com pão de queijo ou bolo caseiro para você?',
      'Você é do time do café forte pela manhã ou de um chá calmo no fim da tarde?',
      'Nada melhor que uma boa prosa sem pressa. Qual assunto rende horas de conversa com você?',
    ],
  },
  {
    pattern: /livro|leitura|hist[oó]ria/i,
    phrases: [
      'Qual livro marcou a sua vida e você indicaria com carinho para alguém ler?',
      'Você prefere histórias reais, romances tranquilos ou crônicas do dia a dia?',
      'Está lendo algum livro bom agora ou tem um autor favorito de sempre?',
    ],
  },
  {
    pattern: /planta|jardin|natureza|ecoturismo/i,
    phrases: [
      'Você tem alguma planta ou flor em casa de que cuida com mais carinho?',
      'Gosta mais de cultivar temperos e folhagens ou flores coloridas no jardim?',
      'Qual praça ou lugar cercado de verde traz mais paz para o seu dia?',
    ],
  },
  {
    pattern: /culin[aá]ria|comida|receita|cozinh|almo[cç]o|gastronom|feira/i,
    phrases: [
      'Qual prato caseiro tem cheiro de almoço de domingo e sempre alegra a sua mesa?',
      'Você gosta de cozinhar receitas de família ou experimentar sabores novos?',
      'Tem alguma receita afetiva que você faz questão de preparar em dias especiais?',
    ],
  },
  {
    pattern: /pesca|rio|lago/i,
    phrases: [
      'O que você mais gosta na pescaria: a tranquilidade do lugar ou a boa companhia?',
      'Qual lugar perto da água você guarda na memória como o melhor para descansar?',
      'Costuma aproveitar a manhã bem cedinho ao ar livre para relaxar?',
    ],
  },
  {
    pattern: /arte|pintura|artesanato|cinema|teatro|fotograf/i,
    phrases: [
      'Você costuma gostar mais de cinema, teatro ou de apreciar artesanato e exposições?',
      'Tem algum filme clássico que você assiste de novo e sempre se emociona?',
      'Qual atividade artística ou manual faz o seu tempo passar sem perceber?',
    ],
  },
];

const GENERIC_TOPIC_PHRASES: readonly string[] = [
  'Que bom nos conectarmos por aqui! Como começou o seu interesse por esse assunto?',
  'Adorei ver que temos esse gosto em comum. Costuma aproveitar isso com frequência?',
  'Qual lembrança boa esse assunto traz para você hoje?',
];

/**
 * Gera exatamente 3 opções distintas de frase (`Ideia 1`, `Ideia 2`, `Ideia 3`)
 * para o assunto clicado, preservando SEMPRE a frase principal (`topic.text`) vinda do backend.
 */
export function buildThreePhrasesForTopic(
  topic: IcebreakerItem,
  variantOffset = 0
): IcebreakerPhraseOption[] {
  const haystack = `${topic.label} ${topic.emoji} ${topic.text}`;
  const matchedRule = TOPIC_EXTRA_PHRASES.find((rule) => rule.pattern.test(haystack));
  const pool = matchedRule ? matchedRule.phrases : GENERIC_TOPIC_PHRASES;

  const candidates: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (raw: string) => {
    const clean = raw.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    candidates.push(clean);
  };

  // Preserva sempre a frase principal retornada pela API/catálogo como Ideia 1
  pushUnique(topic.text);

  for (let i = 0; i < pool.length; i += 1) {
    pushUnique(pool[(i + variantOffset) % pool.length]);
  }
  for (let i = 0; i < GENERIC_TOPIC_PHRASES.length; i += 1) {
    pushUnique(GENERIC_TOPIC_PHRASES[(i + variantOffset) % GENERIC_TOPIC_PHRASES.length]);
  }

  return candidates.slice(0, 3).map((text, idx) => ({
    id: `${topic.id}-opt-${variantOffset}-${idx + 1}`,
    title: `Ideia ${idx + 1}`,
    text,
  }));
}

export function shouldShowIcebreakerCard(
  messageCount: number,
  isRecording: boolean
): boolean {
  return messageCount === 0 && !isRecording;
}

export function reconcileSelectionAfterManualEdit(
  selectedId: string | null,
  selectedText: string | null,
  nextDraft: string
): { selectedId: string | null; selectedText: string | null } {
  if (!selectedId || nextDraft === selectedText) {
    return { selectedId, selectedText };
  }
  return { selectedId: null, selectedText: null };
}
