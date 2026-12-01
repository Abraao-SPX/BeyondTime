import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LightbulbIcon } from '../../components/Icons';
import { TOUCH_TARGET_MIN } from '../../theme/theme';
import { useTheme } from '../../theme/ThemeContext';
import { IcebreakerChip, IcebreakerRegenerateChip } from './IcebreakerChip';
import type { IcebreakerItem } from './icebreakerFallback';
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
 * Cartão "Ideias para iniciar a conversa" — frame `Chat_Conversa_Individual` (RF-10):
 * - Branco, borda #EBD9DE, raio 16, fixo acima do composer enquanto o chat estiver vazio.
 * - 3 chips de sugestões (label + emoji) + 4º chip "Outras ideias" com ícone de recarregar.
 * - Estado de carregamento com 3 esqueletos estáticos (sem shimmer rápido) e anúncio ao leitor de tela.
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
          {isLoading
            ? 'Pensando em ideias para vocês...'
            : 'Toque em um assunto para enviar com carinho:'}
        </Text>

        {isLoading ? (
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
        ) : (
          <View style={styles.chipsGrid}>
            {suggestions.slice(0, 3).map((item) => (
              <IcebreakerChip
                key={item.id}
                item={item}
                selected={selectedId === item.id}
                onPress={onSelectSuggestion}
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
});
