import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  fetchMySusEvaluations,
  fetchSusFocusGroupSummary,
  submitSusEvaluation,
  type SusEvaluationResponse,
  type SusFocusGroupSummaryResponse,
  type SusUsabilityGrade,
} from '../../services/apiClient';
import type { AuthSession } from '../../types/auth';

interface SusQuestion {
  index: number;
  key: 'q1' | 'q2' | 'q3' | 'q4' | 'q5' | 'q6' | 'q7' | 'q8' | 'q9' | 'q10';
  text: string;
}

const SUS_QUESTIONS_50PLUS: SusQuestion[] = [
  { index: 1, key: 'q1', text: 'Eu gostaria de usar o BeyondTime com frequência.' },
  { index: 2, key: 'q2', text: 'Achei o BeyondTime mais complicado do que precisava ser.' },
  { index: 3, key: 'q3', text: 'Achei o BeyondTime fácil de usar.' },
  {
    index: 4,
    key: 'q4',
    text: 'Acho que precisaria da ajuda de alguém para conseguir usar o BeyondTime.',
  },
  {
    index: 5,
    key: 'q5',
    text: 'As funções do BeyondTime (descobrir pessoas, conversar e perfil) estão bem organizadas.',
  },
  {
    index: 6,
    key: 'q6',
    text: 'Achei que o BeyondTime tem muitas coisas confusas ou fora do lugar.',
  },
  {
    index: 7,
    key: 'q7',
    text: 'Acredito que a maioria das pessoas 50+ aprenderia a usar o BeyondTime rapidamente.',
  },
  {
    index: 8,
    key: 'q8',
    text: 'Achei cansativo ou difícil navegar pelas telas do BeyondTime.',
  },
  { index: 9, key: 'q9', text: 'Me senti seguro(a) e confiante usando o BeyondTime.' },
  {
    index: 10,
    key: 'q10',
    text: 'Precisei aprender muitas coisas novas antes de conseguir usar o BeyondTime.',
  },
];

const LIKERT_OPTIONS = [
  { value: 1, shortLabel: '1', label: 'Discordo totalmente' },
  { value: 2, shortLabel: '2', label: 'Discordo' },
  { value: 3, shortLabel: '3', label: 'Neutro (nem concordo, nem discordo)' },
  { value: 4, shortLabel: '4', label: 'Concordo' },
  { value: 5, shortLabel: '5', label: 'Concordo totalmente' },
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

function formatScoreBr(score: number): string {
  return score.toFixed(1).replace('.', ',');
}

function formatDateBr(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

function computeLocalSusPreview(answers: number[]): {
  score: number;
  grade: SusUsabilityGrade;
} {
  let total = 0;
  for (let i = 0; i < 10; i += 1) {
    const val = answers[i] ?? 3;
    total += i % 2 === 0 ? val - 1 : 5 - val;
  }
  const score = Number((total * 2.5).toFixed(2));
  const grade: SusUsabilityGrade =
    score >= 85 ? 'EXCELENTE' : score >= 72 ? 'BOM' : score >= 52 ? 'REGULAR' : 'CRITICO';
  return { score, grade };
}

interface SusEvaluationSectionRF14Props {
  authSession: AuthSession;
  isPreviewMode: boolean;
}

export function SusEvaluationSectionRF14({
  authSession,
  isPreviewMode,
}: SusEvaluationSectionRF14Props) {
  const [myEvaluations, setMyEvaluations] = useState<SusEvaluationResponse[]>([]);
  const [summary, setSummary] = useState<SusFocusGroupSummaryResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0); // 0..9 perguntas, 10 = comentário e envio
  const [answers, setAnswers] = useState<Array<number | null>>(() => Array(10).fill(null));
  const [cohort, setCohort] = useState(DEFAULT_COHORT);
  const [comments, setComments] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<SusEvaluationResponse | null>(null);

  const canViewFocusGroupSummary =
    authSession.role === 'ADMIN' || authSession.role === 'MODERATOR';

  const loadTelemetry = useCallback(async () => {
    if (isPreviewMode) {
      setSummary({
        totalResponses: 12,
        averageSusScore: 91.25,
        minSusScore: 82.5,
        maxSusScore: 97.5,
        targetScore: 85,
        meetsTargetAbove85: true,
        percentageAboveTarget: 91.67,
        cohortFilter: null,
        gradeBreakdown: { EXCELENTE: 11, BOM: 1, REGULAR: 0, CRITICO: 0 },
        averageByQuestion: {},
      });
      setLoadError(null);
      return;
    }

    try {
      const mine = await fetchMySusEvaluations(authSession);
      setMyEvaluations(mine);

      if (canViewFocusGroupSummary) {
        try {
          const focusSummary = await fetchSusFocusGroupSummary(authSession);
          setSummary(focusSummary);
        } catch (summaryErr) {
          if (!(summaryErr instanceof ApiError && summaryErr.status === 403)) {
            throw summaryErr;
          }
          setSummary(null);
        }
      } else {
        setSummary(null);
      }

      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível carregar o resumo de avaliações SUS agora.'
      );
    }
  }, [authSession, canViewFocusGroupSummary, isPreviewMode]);

  useEffect(() => {
    void loadTelemetry();
  }, [loadTelemetry]);

  function handleOpenQuestionnaire() {
    setAnswers(Array(10).fill(null));
    setStepIndex(0);
    setCohort(DEFAULT_COHORT);
    setComments('');
    setSubmitError(null);
    setSubmittedResult(null);
    setIsModalOpen(true);
  }

  function handleCloseModal() {
    if (isSubmitting) return;
    setIsModalOpen(false);
  }

  function handleSelectAnswer(value: number) {
    setAnswers((prev) => {
      const next = [...prev];
      next[stepIndex] = value;
      return next;
    });
    setSubmitError(null);
  }

  function handleNextStep() {
    if (stepIndex < 10) {
      if (answers[stepIndex] === null) {
        setSubmitError('Toque em uma das 5 opções abaixo para responder antes de continuar.');
        return;
      }
      setSubmitError(null);
      setStepIndex((prev) => prev + 1);
    }
  }

  function handlePrevStep() {
    setSubmitError(null);
    setStepIndex((prev) => Math.max(0, prev - 1));
  }

  async function handleSubmit() {
    if (isSubmitting) return;
    if (answers.some((a) => a === null)) {
      setSubmitError('Por favor, responda todas as 10 perguntas antes de enviar.');
      return;
    }

    const numericAnswers = answers as number[];
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      if (isPreviewMode) {
        const preview = computeLocalSusPreview(numericAnswers);
        const mockRes: SusEvaluationResponse = {
          id: `preview-${Date.now()}`,
          userId: authSession.userId,
          platform: 'WEB',
          focusGroupCohort: cohort.trim() || DEFAULT_COHORT,
          q1: numericAnswers[0],
          q2: numericAnswers[1],
          q3: numericAnswers[2],
          q4: numericAnswers[3],
          q5: numericAnswers[4],
          q6: numericAnswers[5],
          q7: numericAnswers[6],
          q8: numericAnswers[7],
          q9: numericAnswers[8],
          q10: numericAnswers[9],
          susScore: preview.score,
          usabilityGrade: preview.grade,
          meetsTargetAbove85: preview.score >= 85,
          comments: comments.trim() || null,
          createdAt: new Date().toISOString(),
        };
        setSubmittedResult(mockRes);
        setMyEvaluations((prev) => [mockRes, ...prev]);
        return;
      }

      const response = await submitSusEvaluation(authSession, {
        platform: 'WEB',
        focusGroupCohort: cohort.trim() || DEFAULT_COHORT,
        q1: numericAnswers[0],
        q2: numericAnswers[1],
        q3: numericAnswers[2],
        q4: numericAnswers[3],
        q5: numericAnswers[4],
        q6: numericAnswers[5],
        q7: numericAnswers[6],
        q8: numericAnswers[7],
        q9: numericAnswers[8],
        q10: numericAnswers[9],
        comments: comments.trim() || null,
      });

      setSubmittedResult(response);
      await loadTelemetry();
    } catch (err) {
      setSubmitError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível enviar sua avaliação agora. Verifique sua conexão e tente novamente.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const currentQuestion = stepIndex < 10 ? SUS_QUESTIONS_50PLUS[stepIndex] : null;
  const latestEvaluation = myEvaluations[0] ?? null;
  const progressPercent = submittedResult
    ? 100
    : Math.round(((Math.min(stepIndex, 10)) / 10) * 100);

  return (
    <section className="sus-card" aria-labelledby="sus-section-heading">
      <div className="sus-card__head">
        <div>
          <span className="sus-card__badge">Grupo Focal 50+ • Avaliação SUS (RF-14)</span>
          <h2 id="sus-section-heading" className="sus-card__title">
            Como está sendo usar o BeyondTime?
          </h2>
          <p className="sus-card__subtitle">
            Sua opinião ajuda a deixar o aplicativo cada vez mais simples, legível e acolhedor. O
            questionário rápido tem 10 frases curtas e leva menos de 2 minutos.
          </p>
        </div>
      </div>

      {loadError && (
        <p className="form-error" role="alert">
          {loadError}
        </p>
      )}

      <div className="sus-card__metrics">
        {latestEvaluation && (
          <div className="sus-card__metric">
            <span className="sus-card__metric-value">
              {formatScoreBr(latestEvaluation.susScore)} / 100
            </span>
            <span className="sus-card__metric-label">
              Sua última nota ({formatGradeLabel(latestEvaluation.usabilityGrade)}) •{' '}
              {formatDateBr(latestEvaluation.createdAt)}
            </span>
          </div>
        )}

        {summary && summary.totalResponses > 0 && (
          <div className="sus-card__metric">
            <span className="sus-card__metric-value">
              Média {formatScoreBr(summary.averageSusScore)}
            </span>
            <span className="sus-card__metric-label">
              Grupo Focal ({summary.totalResponses}{' '}
              {summary.totalResponses === 1 ? 'avaliação' : 'avaliações'}) • Meta &ge; 85:{' '}
              {summary.meetsTargetAbove85 ? 'Atingida' : 'Em acompanhamento'}
            </span>
          </div>
        )}
      </div>

      <div className="sus-card__actions">
        <button
          type="button"
          className="btn btn--primary sus-card__cta"
          onClick={handleOpenQuestionnaire}
        >
          {latestEvaluation
            ? 'Responder avaliação de usabilidade novamente'
            : 'Avaliar experiência no BeyondTime (SUS)'}
        </button>
      </div>

      {isModalOpen && (
        <div
          className="sus-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sus-modal-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !isSubmitting) {
              e.preventDefault();
              handleCloseModal();
            }
          }}
        >
          <div className="sus-modal">
            <div className="sus-modal__top">
              <span className="sus-card__badge">Avaliação de Usabilidade SUS — 50+</span>
              <button
                type="button"
                className="btn btn--secondary sus-modal__close"
                disabled={isSubmitting}
                onClick={handleCloseModal}
                aria-label="Fechar questionário de avaliação"
              >
                Fechar
              </button>
            </div>

            <div className="sus-progress" aria-label="Progresso da avaliação">
              <div className="sus-progress__track">
                <div
                  className="sus-progress__fill"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <span className="sus-progress__text">
                {submittedResult
                  ? 'Avaliação concluída!'
                  : stepIndex < 10
                    ? `Pergunta ${stepIndex + 1} de 10`
                    : 'Etapa final (comentário opcional)'}
              </span>
            </div>

            {submittedResult ? (
              <div className="sus-result" aria-live="polite">
                <h3 id="sus-modal-title" className="sus-modal__title">
                  Muito obrigado pela sua avaliação!
                </h3>
                <p className="sus-modal__desc">
                  Suas respostas foram registradas com segurança no banco de dados do BeyondTime.
                </p>

                <div className="sus-result__score-box">
                  <span className="sus-result__score-number">
                    {formatScoreBr(submittedResult.susScore)}
                  </span>
                  <span className="sus-result__score-max">de 100 pontos (Índice SUS)</span>
                  <span className="sus-result__grade">
                    Classificação: {formatGradeLabel(submittedResult.usabilityGrade)}
                  </span>
                  <span className="sus-result__target">
                    {submittedResult.meetsTargetAbove85
                      ? 'Meta do Grupo Focal 50+ (≥ 85) atingida!'
                      : 'Obrigado! Usaremos seu retorno para melhorar a experiência 50+.'}
                  </span>
                </div>

                <div className="sus-modal__footer">
                  <button
                    type="button"
                    className="btn btn--primary sus-nav-btn"
                    onClick={handleCloseModal}
                  >
                    Voltar para o meu perfil
                  </button>
                </div>
              </div>
            ) : currentQuestion ? (
              <div className="sus-step">
                <h3 id="sus-modal-title" className="sus-modal__title">
                  {currentQuestion.index}. {currentQuestion.text}
                </h3>
                <p className="sus-modal__desc">
                  Escolha o botão que mais combina com a sua experiência:
                </p>

                <div className="sus-options" role="radiogroup" aria-label={currentQuestion.text}>
                  {LIKERT_OPTIONS.map((opt) => {
                    const isSelected = answers[stepIndex] === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        className={`sus-option-btn${isSelected ? ' sus-option-btn--selected' : ''}`}
                        onClick={() => handleSelectAnswer(opt.value)}
                      >
                        <span className="sus-option-btn__num">{opt.shortLabel}</span>
                        <span className="sus-option-btn__text">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {submitError && (
                  <p className="form-error" role="alert">
                    {submitError}
                  </p>
                )}

                <div className="sus-modal__footer">
                  <button
                    type="button"
                    className="btn btn--secondary sus-nav-btn"
                    disabled={stepIndex === 0}
                    onClick={handlePrevStep}
                  >
                    ← Pergunta anterior
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary sus-nav-btn"
                    onClick={handleNextStep}
                  >
                    {stepIndex === 9 ? 'Ir para etapa final →' : 'Próxima pergunta →'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="sus-step">
                <h3 id="sus-modal-title" className="sus-modal__title">
                  Quer deixar alguma sugestão ou elogio? (Opcional)
                </h3>
                <p className="sus-modal__desc">
                  Se estiver participando de uma sessão do Grupo Focal 50+, confirme a turma abaixo
                  e clique em enviar.
                </p>

                <div className="form-group">
                  <label className="form-label" htmlFor="sus-cohort-input">
                    Identificação do Grupo Focal 50+
                  </label>
                  <input
                    id="sus-cohort-input"
                    type="text"
                    className="form-input"
                    maxLength={80}
                    value={cohort}
                    onChange={(e) => setCohort(e.target.value)}
                    placeholder="Ex.: GRUPO_FOCAL_50PLUS_SE"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="sus-comments-input">
                    Comentário livre (opcional)
                  </label>
                  <textarea
                    id="sus-comments-input"
                    className="form-input sus-textarea"
                    rows={4}
                    maxLength={1000}
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    placeholder="Conte o que achou fácil ou o que podemos melhorar..."
                  />
                </div>

                {submitError && (
                  <p className="form-error" role="alert">
                    {submitError}
                  </p>
                )}

                <div className="sus-modal__footer">
                  <button
                    type="button"
                    className="btn btn--secondary sus-nav-btn"
                    disabled={isSubmitting}
                    onClick={handlePrevStep}
                  >
                    ← Revisar pergunta 10
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary sus-nav-btn"
                    disabled={isSubmitting}
                    aria-busy={isSubmitting}
                    onClick={() => void handleSubmit()}
                  >
                    {isSubmitting ? 'Calculando e enviando...' : 'Enviar minha avaliação'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
