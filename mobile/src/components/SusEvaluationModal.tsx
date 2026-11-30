import React, { useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  submitSusEvaluation,
  type AuthSession,
  type SusEvaluationResponse,
  type SusUsabilityGrade,
} from '../services/authService';
import { TOUCH_TARGET_MIN } from '../theme/theme';
import { useTheme } from '../theme/ThemeContext';
import { AccessibleButton } from './AccessibleButton';

const SUS_QUESTIONS_50PLUS = [
  'Eu gostaria de usar o BeyondTime com frequência.',
  'Achei o BeyondTime mais complicado do que precisava ser.',
  'Achei o BeyondTime fácil de usar.',
  'Acho que precisaria da ajuda de alguém para conseguir usar o BeyondTime.',
  'As funções do BeyondTime (descobrir pessoas, conversar e perfil) estão bem organizadas.',
  'Achei que o BeyondTime tem muitas coisas confusas ou fora do lugar.',
  'Acredito que a maioria das pessoas 50+ aprenderia a usar o BeyondTime rapidamente.',
  'Achei cansativo ou difícil navegar pelas telas do BeyondTime.',
  'Me senti seguro(a) e confiante usando o BeyondTime.',
  'Precisei aprender muitas coisas novas antes de conseguir usar o BeyondTime.',
];

const LIKERT_OPTIONS = [
  { value: 1, label: 'Discordo totalmente' },
  { value: 2, label: 'Discordo' },
  { value: 3, label: 'Neutro (nem concordo, nem discordo)' },
  { value: 4, label: 'Concordo' },
  { value: 5, label: 'Concordo totalmente' },
] as const;

const DEFAULT_COHORT = 'GRUPO_FOCAL_50PLUS_SE';

function formatGradeLabel(grade: SusUsabilityGrade): string {
  switch (grade) {
    case 'EXCELENTE':
      return 'Excelente';
    case 'BOM':
      return 'Bom';
    case 'REGULAR':
      return 'Regular';
    default:
      return 'Precisa melhorar';
  }
}

interface SusEvaluationModalProps {
  visible: boolean;
  authSession: AuthSession;
  onClose: () => void;
  onCompleted?: (result: SusEvaluationResponse) => void;
}

export function SusEvaluationModal({
  visible,
  authSession,
  onClose,
  onCompleted,
}: SusEvaluationModalProps) {
  const { palette, fs } = useTheme();
  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<Array<number | null>>(() => Array(10).fill(null));
  const [cohort, setCohort] = useState(DEFAULT_COHORT);
  const [comments, setComments] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<SusEvaluationResponse | null>(null);

  const resetAndClose = () => {
    if (isSubmitting) return;
    setStepIndex(0);
    setAnswers(Array(10).fill(null));
    setCohort(DEFAULT_COHORT);
    setComments('');
    setErrorMessage(null);
    setResult(null);
    onClose();
  };

  const handleSelectOption = (value: number) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[stepIndex] = value;
      return next;
    });
    setErrorMessage(null);
  };

  const handleNext = () => {
    if (stepIndex < 10 && answers[stepIndex] === null) {
      setErrorMessage('Toque em uma das 5 opções abaixo para continuar.');
      return;
    }
    setErrorMessage(null);
    setStepIndex((prev) => Math.min(10, prev + 1));
  };

  const handlePrev = () => {
    setErrorMessage(null);
    setStepIndex((prev) => Math.max(0, prev - 1));
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    if (answers.some((item) => item === null)) {
      setErrorMessage('Responda todas as 10 perguntas antes de enviar.');
      return;
    }
    const vals = answers as number[];
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const platform =
        Platform.OS === 'android'
          ? 'MOBILE_ANDROID'
          : Platform.OS === 'ios'
            ? 'MOBILE_IOS'
            : 'MOBILE';
      const saved = await submitSusEvaluation(authSession, {
        platform,
        focusGroupCohort: cohort.trim() || DEFAULT_COHORT,
        q1: vals[0],
        q2: vals[1],
        q3: vals[2],
        q4: vals[3],
        q5: vals[4],
        q6: vals[5],
        q7: vals[6],
        q8: vals[7],
        q9: vals[8],
        q10: vals[9],
        comments: comments.trim() || null,
      });
      setResult(saved);
      onCompleted?.(saved);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar sua avaliação agora. Tente novamente.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const progressRatio = result ? 1 : Math.min(stepIndex, 10) / 10;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={resetAndClose}
    >
      <View style={styles.overlay}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <View style={styles.headerRow}>
            <Text style={[styles.badge, { color: palette.primaryText, fontSize: fs(13) }]}>
              Avaliação SUS • Grupo Focal 50+
            </Text>
            <TouchableOpacity
              onPress={resetAndClose}
              disabled={isSubmitting}
              accessibilityRole="button"
              accessibilityLabel="Fechar questionário"
              style={[styles.closeBtn, { borderColor: palette.border }]}
            >
              <Text style={{ color: palette.textPrimary, fontSize: fs(14), fontWeight: '700' }}>
                Fechar
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.progressTrack, { backgroundColor: palette.background, borderColor: palette.border }]}>
            <View
              style={[
                styles.progressFill,
                { backgroundColor: palette.primary, width: `${Math.round(progressRatio * 100)}%` },
              ]}
            />
          </View>
          <Text style={[styles.progressLabel, { color: palette.textSecondary, fontSize: fs(14) }]}>
            {result
              ? 'Avaliação concluída!'
              : stepIndex < 10
                ? `Pergunta ${stepIndex + 1} de 10`
                : 'Etapa final (comentário opcional)'}
          </Text>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {result ? (
              <View style={styles.resultBox}>
                <Text style={[styles.questionTitle, { color: palette.textPrimary, fontSize: fs(21) }]}>
                  Muito obrigado pela sua avaliação!
                </Text>
                <View
                  style={[
                    styles.scoreCard,
                    { backgroundColor: palette.background, borderColor: palette.primary },
                  ]}
                >
                  <Text style={[styles.scoreValue, { color: palette.primary, fontSize: fs(34) }]}>
                    {result.susScore.toFixed(1).replace('.', ',')} / 100
                  </Text>
                  <Text style={[styles.scoreGrade, { color: palette.textPrimary, fontSize: fs(17) }]}>
                    Classificação: {formatGradeLabel(result.usabilityGrade)}
                  </Text>
                  <Text style={[styles.scoreMeta, { color: palette.textSecondary, fontSize: fs(14) }]}>
                    {result.meetsTargetAbove85
                      ? 'Meta do Grupo Focal 50+ (> 85) atingida!'
                      : 'Sua resposta foi salva e ajudará a melhorar o aplicativo.'}
                  </Text>
                </View>

                <AccessibleButton
                  label="Voltar para o meu perfil"
                  variant="primary"
                  onPress={resetAndClose}
                />
              </View>
            ) : stepIndex < 10 ? (
              <View style={styles.stepBox}>
                <Text style={[styles.questionTitle, { color: palette.textPrimary, fontSize: fs(20) }]}>
                  {stepIndex + 1}. {SUS_QUESTIONS_50PLUS[stepIndex]}
                </Text>
                <Text style={[styles.helperText, { color: palette.textSecondary, fontSize: fs(15) }]}>
                  Toque na opção que melhor representa a sua opinião:
                </Text>

                <View style={styles.optionsWrap}>
                  {LIKERT_OPTIONS.map((opt) => {
                    const selected = answers[stepIndex] === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        onPress={() => handleSelectOption(opt.value)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: selected }}
                        style={[
                          styles.optionBtn,
                          {
                            backgroundColor: selected ? palette.primary : palette.background,
                            borderColor: selected ? palette.primary : palette.borderStrong,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.optionNumCircle,
                            { borderColor: selected ? palette.textOnPrimary : palette.textPrimary },
                          ]}
                        >
                          <Text
                            style={{
                              color: selected ? palette.textOnPrimary : palette.textPrimary,
                              fontSize: fs(15),
                              fontWeight: '700',
                            }}
                          >
                            {opt.value}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.optionLabel,
                            {
                              color: selected ? palette.textOnPrimary : palette.textPrimary,
                              fontSize: fs(16),
                            },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {errorMessage ? (
                  <Text style={{ color: palette.errorText, fontSize: fs(14) }}>{errorMessage}</Text>
                ) : null}

                <View style={styles.footerActions}>
                  <AccessibleButton
                    label={stepIndex === 9 ? 'Ir para etapa final' : 'Próxima pergunta'}
                    variant="primary"
                    onPress={handleNext}
                  />
                  {stepIndex > 0 ? (
                    <AccessibleButton
                      label="Pergunta anterior"
                      variant="outline"
                      onPress={handlePrev}
                    />
                  ) : null}
                </View>
              </View>
            ) : (
              <View style={styles.stepBox}>
                <Text style={[styles.questionTitle, { color: palette.textPrimary, fontSize: fs(20) }]}>
                  Quer deixar um comentário? (Opcional)
                </Text>
                <Text style={[styles.helperText, { color: palette.textSecondary, fontSize: fs(15) }]}>
                  Confirme a identificação do Grupo Focal 50+ e envie sua avaliação.
                </Text>

                <TextInput
                  value={cohort}
                  onChangeText={setCohort}
                  maxLength={80}
                  placeholder="Turma do Grupo Focal (ex.: GRUPO_FOCAL_50PLUS_SE)"
                  placeholderTextColor={palette.textMuted}
                  accessibilityLabel="Identificação do Grupo Focal 50+"
                  style={[
                    styles.input,
                    {
                      color: palette.textPrimary,
                      backgroundColor: palette.background,
                      borderColor: palette.borderStrong,
                      fontSize: fs(15),
                    },
                  ]}
                />

                <TextInput
                  value={comments}
                  onChangeText={setComments}
                  multiline
                  numberOfLines={4}
                  maxLength={1000}
                  placeholder="Conte o que achou fácil ou o que podemos melhorar..."
                  placeholderTextColor={palette.textMuted}
                  accessibilityLabel="Comentário opcional sobre a experiência"
                  style={[
                    styles.textArea,
                    {
                      color: palette.textPrimary,
                      backgroundColor: palette.background,
                      borderColor: palette.borderStrong,
                      fontSize: fs(15),
                    },
                  ]}
                />

                {errorMessage ? (
                  <Text style={{ color: palette.errorText, fontSize: fs(14) }}>{errorMessage}</Text>
                ) : null}

                <View style={styles.footerActions}>
                  <AccessibleButton
                    label={isSubmitting ? 'Enviando avaliação...' : 'Enviar minha avaliação'}
                    variant="primary"
                    loading={isSubmitting}
                    disabled={isSubmitting}
                    onPress={() => void handleSubmit()}
                  />
                  <AccessibleButton
                    label="Revisar pergunta 10"
                    variant="outline"
                    disabled={isSubmitting}
                    onPress={handlePrev}
                  />
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'center',
    padding: 16,
  },
  sheet: {
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 20,
    maxHeight: '90%',
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  badge: {
    fontWeight: '700',
    flex: 1,
  },
  closeBtn: {
    minWidth: TOUCH_TARGET_MIN,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 10,
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  progressLabel: {
    fontWeight: '700',
  },
  body: {
    paddingTop: 6,
    paddingBottom: 6,
  },
  stepBox: {
    gap: 14,
  },
  questionTitle: {
    fontWeight: '700',
    lineHeight: 28,
  },
  helperText: {
    lineHeight: 22,
  },
  optionsWrap: {
    gap: 10,
  },
  optionBtn: {
    minWidth: TOUCH_TARGET_MIN,
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 2,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  optionNumCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionLabel: {
    flex: 1,
    fontWeight: '700',
    lineHeight: 22,
  },
  input: {
    minHeight: TOUCH_TARGET_MIN,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  textArea: {
    minHeight: 104,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    textAlignVertical: 'top',
  },
  footerActions: {
    gap: 10,
    marginTop: 4,
  },
  resultBox: {
    gap: 16,
  },
  scoreCard: {
    borderRadius: 16,
    borderWidth: 2,
    padding: 18,
    alignItems: 'center',
    gap: 6,
  },
  scoreValue: {
    fontWeight: '800',
  },
  scoreGrade: {
    fontWeight: '700',
  },
  scoreMeta: {
    textAlign: 'center',
    lineHeight: 20,
  },
});
