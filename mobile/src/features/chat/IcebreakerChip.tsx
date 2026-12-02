import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CheckIcon, RefreshIcon } from '../../components/Icons';
import { TOUCH_TARGET_MIN } from '../../theme/theme';
import { useTheme } from '../../theme/ThemeContext';
import type { IcebreakerItem } from './icebreakerFallback';

interface IcebreakerChipProps {
  item: IcebreakerItem;
  selected: boolean;
  onPress: (item: IcebreakerItem) => void;
}

export function IcebreakerChip({ item, selected, onPress }: IcebreakerChipProps) {
  const { palette, fs } = useTheme();

  return (
    <TouchableOpacity
      onPress={() => onPress(item)}
      activeOpacity={0.82}
      accessibilityRole="button"
      accessibilityLabel={`Ver 3 opções de frase sobre ${item.label}`}
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? palette.primarySoft : palette.surface,
          borderColor: selected ? palette.primary : palette.border,
          borderWidth: selected ? 2 : 1.2,
        },
      ]}
    >
      {selected ? (
        <View style={styles.iconLead}>
          <CheckIcon size={16} color={palette.primaryText} />
        </View>
      ) : null}
      <Text
        style={[
          styles.chipText,
          {
            color: selected ? palette.primaryText : palette.textPrimary,
            fontSize: fs(14),
            lineHeight: fs(19),
            fontWeight: selected ? '700' : '600',
          },
        ]}
      >
        {item.emoji ? `${item.label} ${item.emoji}` : item.label}
      </Text>
    </TouchableOpacity>
  );
}

interface IcebreakerRegenerateChipProps {
  disabled: boolean;
  label: string;
  onPress: () => void;
}

export function IcebreakerRegenerateChip({
  disabled,
  label,
  onPress,
}: IcebreakerRegenerateChipProps) {
  const { palette, fs } = useTheme();

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.82}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={[
        styles.chip,
        disabled ? styles.chipFullWidth : null,
        {
          backgroundColor: disabled ? palette.background : palette.surface,
          borderColor: disabled ? palette.border : palette.borderStrong,
          borderWidth: 1.2,
          opacity: disabled ? 0.72 : 1,
        },
      ]}
    >
      {!disabled ? (
        <View style={styles.iconLead}>
          <RefreshIcon size={16} color={palette.primaryText} />
        </View>
      ) : null}
      <Text
        style={[
          styles.chipText,
          {
            color: disabled ? palette.textSecondary : palette.primaryText,
            fontSize: fs(14),
            lineHeight: fs(19),
            fontWeight: '700',
          },
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
    flexBasis: '46%',
  },
  chipFullWidth: {
    flexBasis: '100%',
  },
  iconLead: {
    marginRight: 6,
  },
  chipText: {
    textAlign: 'center',
    flexShrink: 1,
  },
});
