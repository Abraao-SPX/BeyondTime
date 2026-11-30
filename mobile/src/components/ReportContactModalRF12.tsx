import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { TOUCH_TARGET_MIN } from '../theme/theme';
import { useTheme } from '../theme/ThemeContext';
import type { ModerationReasonCode } from '../types/social';
import { ShieldAlertIcon } from './Icons';
import {
  buildReportConfirmLabel,
  canSubmitReport,
  REPORT_CONFIRM_DELAY_SECONDS,
  REPORT_DESCRIPTION_MAX_LENGTH,
  REPORT_REASONS,
  sanitizeReportDescription,
  tickReportCountdown,
} from './reportModalHelpers';

interface ReportContactModalRF12Props {
  visible: boolean;
  contactName: string;
  defaultReasonCode?: ModerationReasonCode;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onConfirm: (reasonCode: ModerationReasonCode, description?: string) => void;
  onCancel: () => void;
}

/**
 * Modal de Denúncia Rápida e Moderação Preventiva (RF-12 + RF-06 UX Defensiva 50+):
 * - Seleção explícita de motivo + detalhes opcionais (máx. 500 caracteres).
 * - Área de toque >= 48dp em todos os controles.
 * - Temporizador defensivo de 3 segundos antes de liberar a confirmação destrutiva.
 */
export function ReportContactModalRF12({
  visible,
  contactName,
  defaultReasonCode = 'MONEY_OR_PIX_REQUEST',
  isSubmitting = false,
  errorMessage = null,
  onConfirm,
  onCancel,
}: ReportContactModalRF12Props) {
  const { palette, isDark, fs } = useTheme();
  const [selectedReason, setSelectedReason] = useState<ModerationReasonCode>(defaultReasonCode);
  const [description, setDescription] = useState('');
  const [secondsLeft, setSecondsLeft] = useState<number>(REPORT_CONFIRM_DELAY_SECONDS);

  useEffect(() => {
    if (visible) {
      setSelectedReason(defaultReasonCode);
      setDescription('');
      setSecondsLeft(REPORT_CONFIRM_DELAY_SECONDS);
    }
  }, [visible, defaultReasonCode, contactName]);

  useEffect(() => {
    if (!visible || secondsLeft <= 0) return;
    const timer = setTimeout(() => {
      setSecondsLeft((prev) => tickReportCountdown(prev));
    }, 1000);
    return () => clearTimeout(timer);
  }, [visible, secondsLeft]);

  const confirmDisabled = !canSubmitReport(secondsLeft, isSubmitting);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <KeyboardAvoidingView
        style={[styles.overlay, { backgroundColor: palette.overlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.dialog,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            <View
              style={[
                styles.badge,
                { backgroundColor: palette.errorBg, borderColor: palette.errorText },
              ]}
            >
              <ShieldAlertIcon size={16} color={palette.errorText} />
              <Text style={[styles.badgeText, { color: palette.errorText, fontSize: fs(12) }]}>
                Denúncia Rápida • RF-12
              </Text>
            </View>

            <Text
              accessibilityRole="header"
              style={[styles.title, { color: palette.textPrimary, fontSize: fs(21) }]}
            >
              Denunciar e bloquear {contactName}?
            </Text>

            <Text style={[styles.description, { color: palette.textSecondary, fontSize: fs(15) }]}>
              Ao confirmar, a conta de <Text style={styles.bold}>{contactName}</Text> entrará em{' '}
              <Text style={styles.bold}>congelamento cautelar imediato</Text> com abertura de
              chamado de auditoria, e o contato será bloqueado e removido das suas conversas e do
              seu feed. O conteúdo da conversa continua protegido.
            </Text>

            <Text style={[styles.sectionLabel, { color: palette.textPrimary, fontSize: fs(15) }]}>
              Selecione o motivo da denúncia:
            </Text>

            <View style={styles.reasonsList} accessibilityRole="radiogroup">
              {REPORT_REASONS.map((item) => {
                const isSelected = selectedReason === item.code;
                return (
                  <TouchableOpacity
                    key={item.code}
                    activeOpacity={0.8}
                    onPress={() => setSelectedReason(item.code)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isSelected }}
                    accessibilityLabel={item.label}
                    style={[
                      styles.reasonOption,
                      {
                        backgroundColor: isSelected ? palette.primarySoft : palette.background,
                        borderColor: isSelected ? palette.primary : palette.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.radioOuter,
                        { borderColor: isSelected ? palette.primary : palette.textMuted },
                      ]}
                    >
                      {isSelected ? (
                        <View style={[styles.radioInner, { backgroundColor: palette.primary }]} />
                      ) : null}
                    </View>
                    <Text
                      style={[
                        styles.reasonLabel,
                        {
                          color: palette.textPrimary,
                          fontWeight: isSelected ? '700' : '500',
                          fontSize: fs(14),
                        },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.notesWrap}>
              <Text style={[styles.sectionLabel, { color: palette.textPrimary, fontSize: fs(15) }]}>
                Detalhes adicionais (opcional):
              </Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                multiline
                numberOfLines={3}
                maxLength={REPORT_DESCRIPTION_MAX_LENGTH}
                placeholder="Ex.: pediu transferência via Pix ou código do celular."
                placeholderTextColor={palette.textMuted}
                accessibilityLabel="Detalhes adicionais da denúncia (opcional)"
                style={[
                  styles.notesInput,
                  {
                    backgroundColor: palette.background,
                    borderColor: palette.border,
                    color: palette.textPrimary,
                    fontSize: fs(15),
                  },
                ]}
              />
              <Text style={[styles.charCount, { color: palette.textMuted, fontSize: fs(12) }]}>
                {description.length}/{REPORT_DESCRIPTION_MAX_LENGTH}
              </Text>
            </View>

            {errorMessage ? (
              <View
                accessibilityRole="alert"
                style={[
                  styles.errorBox,
                  { backgroundColor: palette.errorBg, borderColor: palette.errorText },
                ]}
              >
                <Text style={[styles.errorText, { color: palette.errorText, fontSize: fs(14) }]}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            <View style={styles.actions}>
              <TouchableOpacity
                onPress={onCancel}
                disabled={isSubmitting}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Cancelar denúncia"
                style={[
                  styles.cancelBtn,
                  {
                    backgroundColor: palette.background,
                    borderColor: palette.borderStrong,
                  },
                ]}
              >
                <Text style={[styles.cancelBtnText, { color: palette.textPrimary, fontSize: fs(16) }]}>
                  Cancelar
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  if (confirmDisabled) return;
                  onConfirm(selectedReason, sanitizeReportDescription(description));
                }}
                disabled={confirmDisabled}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityState={{ disabled: confirmDisabled }}
                accessibilityLabel={
                  secondsLeft > 0
                    ? `Aguarde ${secondsLeft} segundos para confirmar denúncia`
                    : 'Confirmar denúncia e bloquear'
                }
                style={[
                  styles.confirmBtn,
                  {
                    backgroundColor: confirmDisabled
                      ? isDark
                        ? '#563940'
                        : '#C7A9B0'
                      : '#8B1E28',
                  },
                ]}
              >
                <Text style={[styles.confirmBtnText, { fontSize: fs(16) }]}>
                  {buildReportConfirmLabel(secondsLeft, isSubmitting)}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  dialog: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '90%',
    borderRadius: 20,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  scrollContent: {
    padding: 20,
    gap: 14,
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  badgeText: {
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  title: {
    fontWeight: '800',
    lineHeight: 28,
  },
  description: {
    lineHeight: 22,
  },
  bold: {
    fontWeight: '700',
  },
  sectionLabel: {
    fontWeight: '700',
    marginTop: 2,
  },
  reasonsList: {
    gap: 8,
  },
  reasonOption: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 11,
    height: 11,
    borderRadius: 6,
  },
  reasonLabel: {
    flex: 1,
    lineHeight: 20,
  },
  notesWrap: {
    gap: 6,
  },
  notesInput: {
    minHeight: 78,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    textAlignVertical: 'top',
  },
  charCount: {
    textAlign: 'right',
  },
  errorBox: {
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    fontWeight: '600',
    lineHeight: 20,
  },
  actions: {
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  cancelBtnText: {
    fontWeight: '700',
  },
  confirmBtn: {
    minHeight: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    textAlign: 'center',
  },
});
