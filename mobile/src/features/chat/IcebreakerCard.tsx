import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  CheckIcon,
  ChevronLeftIcon,
  LightbulbIcon,
  RefreshIcon,
} from '../../components/Icons';
import { TOUCH_TARGET_MIN } from '../../theme/theme';
import { useTheme } from '../../theme/ThemeContext';
import { IcebreakerChip, IcebreakerRegenerateChip } from './IcebreakerChip';
import {
  buildThreePhrasesForTopic,
  type IcebreakerItem,
  type IcebreakerPhraseOption,
} from './icebreakerFallback';
import {
  REGENERATE_LIMIT_REACHED_LABEL,
  type IcebreakerStatus,
} from './useIcebreakers';

interface IcebreakerCardProps {
  status: IcebreakerStatus;
  suggestions: IcebreakerItem[];
  selectedId: string | null;
  isRegenerateDisabled: boolean;
  onSelectSuggestion: (item: IcebreakerItem) => void;
  onRegenerate: () => void;
}

/**
 * Cartão "Ideias para iniciar a conversa" (RF-10):
 * - Visão 1 (Assuntos): chips de assunto (2 por linha) + "Outras ideias".
 * - Visão 2 (3 opções do assunto escolhido): botão "‹ Outros assuntos",
 *   subtítulo "Escolha uma frase sobre {assunto} {emoji}:", 3 cartões
 *   (Ideia 1, Ideia 2, Ideia 3) com selo "✓ Escolhida" ao selecionar e
 *   rodapé com "Você escolhe e pode mudar o texto antes de enviar." + "Outras ideias".
 * - Tocar num assunto NÃO preenche o chat; só tocar em uma das 3 frases preenche o campo.
 */
export function IcebreakerCard({
  status,
  suggestions,
  selectedId,
  isRegenerateDisabled,
  onSelectSuggestion,
  onRegenerate,
}: IcebreakerCardProps) {
  const { palette, fs } = useTheme();
  const isLoading = status === 'loading';

  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [topicVariantOffset, setTopicVariantOffset] = useState(0);

  const activeTopic = useMemo(
    () => suggestions.find((item) => item.id === activeTopicId) ?? null,
    [suggestions, activeTopicId]
  );

  // Se a lista de assuntos mudar completamente (ex.: regeneração), mantém coerência
  useEffect(() => {
    if (activeTopicId && !suggestions.some((item) => item.id === activeTopicId)) {
      setActiveTopicId(null);
      setTopicVariantOffset(0);
    }
  }, [suggestions, activeTopicId]);

  const phraseOptions: IcebreakerPhraseOption[] = useMemo(() => {
    if (!activeTopic) return [];
    return buildThreePhrasesForTopic(activeTopic, topicVariantOffset);
  }, [activeTopic, topicVariantOffset]);

  const handleOpenTopic = (topic: IcebreakerItem) => {
    setActiveTopicId(topic.id);
    setTopicVariantOffset(0);
  };

  const handlePickPhrase = (option: IcebreakerPhraseOption) => {
    if (!activeTopic) return;
    onSelectSuggestion({
      id: option.id,
      label: activeTopic.label,
      emoji: activeTopic.emoji,
      text: option.text,
    });
  };

  const handleMoreTopicIdeas = () => {
    if (isRegenerateDisabled) return;
    setTopicVariantOffset((prev) => prev + 1);
    onRegenerate();
  };

  return (
    <View style={styles.outerWrap}>
      <View
        style={[
          styles.card,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <LightbulbIcon size={20} color={palette.primaryText} />
          <Text
            style={[
              styles.title,
              {
                color: palette.textPrimary,
                fontSize: fs(16),
                lineHeight: fs(22),
              },
            ]}
          >
            Ideias para iniciar a conversa
          </Text>
        </View>

        {isLoading ? (
          <>
            <Text
              accessibilityLiveRegion="polite"
              style={[
                styles.subtitle,
                {
                  color: palette.textSecondary,
                  fontSize: fs(14),
                  lineHeight: fs(20),
                },
              ]}
            >
              Pensando em ideias para vocês...
            </Text>
            <View
              style={styles.chipsGrid}
              accessibilityLabel="Carregando três ideias para iniciar a conversa"
            >
              {[0, 1, 2].map((idx) => (
                <View
                  key={idx}
                  style={[
                    styles.skeletonChip,
                    {
                      backgroundColor: palette.primarySoft,
                      borderColor: palette.border,
                    },
                  ]}
                />
              ))}
            </View>
          </>
        ) : activeTopic ? (
          <>
            <TouchableOpacity
              onPress={() => {
                setActiveTopicId(null);
                setTopicVariantOffset(0);
              }}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel="Voltar para outros assuntos"
              style={styles.backTopicsBtn}
            >
              <ChevronLeftIcon size={16} color={palette.textSecondary} />
              <Text
                style={[
                  styles.backTopicsText,
                  { color: palette.textSecondary, fontSize: fs(14) },
                ]}
              >
                Outros assuntos
              </Text>
            </TouchableOpacity>

            <Text
              style={[
                styles.subtitle,
                {
                  color: palette.textPrimary,
                  fontSize: fs(14),
                  lineHeight: fs(20),
                },
              ]}
            >
              Escolha uma frase sobre {activeTopic.label}
              {activeTopic.emoji ? ` ${activeTopic.emoji}` : ''}:
            </Text>

            <ScrollView
              style={styles.optionsScroll}
              contentContainerStyle={styles.optionsList}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              {phraseOptions.map((option) => {
                const isSelected = selectedId === option.id;
                return (
                  <TouchableOpacity
                    key={option.id}
                    onPress={() => handlePickPhrase(option)}
                    activeOpacity={0.82}
                    accessibilityRole="button"
                    accessibilityLabel={`Usar a ideia: ${option.text}`}
                    accessibilityState={{ selected: isSelected }}
                    style={[
                      styles.phraseOptionCard,
                      {
                        backgroundColor: isSelected
                          ? palette.primarySoft
                          : palette.surface,
                        borderColor: isSelected ? palette.primary : palette.border,
                        borderWidth: isSelected ? 2 : 1.2,
                      },
                    ]}
                  >
                    <View style={styles.phraseOptionTopRow}>
                      <Text
                        style={[
                          styles.phraseOptionTitle,
                          { color: palette.primaryText, fontSize: fs(14) },
                        ]}
                      >
                        {option.title}
                      </Text>

                      {isSelected ? (
                        <View style={styles.chosenBadge}>
                          <CheckIcon size={15} color={palette.primaryText} />
                          <Text
                            style={[
                              styles.chosenBadgeText,
                              { color: palette.primaryText, fontSize: fs(13) },
                            ]}
                          >
                            Escolhida
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <Text
                      style={[
                        styles.phraseOptionText,
                        {
                          color: palette.textPrimary,
                          fontSize: fs(15),
                          lineHeight: fs(21),
                        },
                      ]}
                    >
                      {option.text}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View
              style={[
                styles.optionsFooterRow,
                { borderTopColor: palette.border },
              ]}
            >
              <Text
                style={[
                  styles.optionsFooterNote,
                  { color: palette.textSecondary, fontSize: fs(13), lineHeight: fs(18) },
                ]}
              >
                Você escolhe e pode mudar o texto antes de enviar.
              </Text>

              <TouchableOpacity
                onPress={handleMoreTopicIdeas}
                disabled={isRegenerateDisabled}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel={
                  isRegenerateDisabled
                    ? REGENERATE_LIMIT_REACHED_LABEL
                    : 'Outras ideias'
                }
                accessibilityState={{ disabled: isRegenerateDisabled }}
                style={[
                  styles.footerRegenBtn,
                  {
                    backgroundColor: isRegenerateDisabled
                      ? palette.background
                      : palette.surface,
                    borderColor: isRegenerateDisabled
                      ? palette.border
                      : palette.borderStrong,
                    opacity: isRegenerateDisabled ? 0.72 : 1,
                  },
                ]}
              >
                {!isRegenerateDisabled ? (
                  <RefreshIcon size={15} color={palette.primaryText} />
                ) : null}
                <Text
                  style={[
                    styles.footerRegenText,
                    {
                      color: isRegenerateDisabled
                        ? palette.textSecondary
                        : palette.primaryText,
                      fontSize: fs(13),
                    },
                  ]}
                >
                  {isRegenerateDisabled
                    ? REGENERATE_LIMIT_REACHED_LABEL
                    : 'Outras ideias'}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <>
            <Text
              accessibilityLiveRegion="polite"
              style={[
                styles.subtitle,
                {
                  color: palette.textSecondary,
                  fontSize: fs(14),
                  lineHeight: fs(20),
                },
              ]}
            >
              Toque em um assunto para ver 3 opções de frase:
            </Text>

            <View style={styles.chipsGrid}>
              {suggestions.slice(0, 3).map((item) => (
                <IcebreakerChip
                  key={item.id}
                  item={item}
                  selected={false}
                  onPress={handleOpenTopic}
                />
              ))}

              <IcebreakerRegenerateChip
                disabled={isRegenerateDisabled}
                label={
                  isRegenerateDisabled
                    ? REGENERATE_LIMIT_REACHED_LABEL
                    : 'Outras ideias'
                }
                onPress={onRegenerate}
              />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerWrap: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 6,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1.2,
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontWeight: '700',
    flexShrink: 1,
  },
  subtitle: {
    fontWeight: '400',
  },
  chipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  skeletonChip: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: 999,
    borderWidth: 1,
    flexGrow: 1,
    flexBasis: '46%',
  },
  backTopicsBtn: {
    alignSelf: 'flex-start',
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingRight: 10,
    marginVertical: -6,
  },
  backTopicsText: {
    fontWeight: '600',
  },
  optionsScroll: {
    maxHeight: 280,
  },
  optionsList: {
    gap: 10,
  },
  phraseOptionCard: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  phraseOptionTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  phraseOptionTitle: {
    fontWeight: '700',
  },
  chosenBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  chosenBadgeText: {
    fontWeight: '700',
  },
  phraseOptionText: {
    fontWeight: '400',
  },
  optionsFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    flexWrap: 'wrap',
  },
  optionsFooterNote: {
    flex: 1,
    minWidth: 140,
  },
  footerRegenBtn: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: 999,
    borderWidth: 1.2,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerRegenText: {
    fontWeight: '700',
  },
});
