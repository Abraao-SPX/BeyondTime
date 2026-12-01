package br.com.beyondtime.telemetry.service;

import br.com.beyondtime.telemetry.domain.SusUsabilityGrade;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Implementação oficial do algoritmo System Usability Scale (SUS — John Brooke, 1986).
 *
 * Itens ímpares (Q1, Q3, Q5, Q7, Q9 — afirmações positivas): contribuição = (resposta - 1)
 * Itens pares   (Q2, Q4, Q6, Q8, Q10 — afirmações negativas): contribuição = (5 - resposta)
 * Índice final SUS = soma das contribuições * 2.5 (escala de 0.00 a 100.00).
 */
public final class SusScoreCalculator {

    public static final BigDecimal FOCUS_GROUP_TARGET_SCORE = new BigDecimal("85.00");
    private static final BigDecimal SUS_MULTIPLIER = new BigDecimal("2.5");

    private SusScoreCalculator() {
    }

    public static BigDecimal calculate(
            int q1, int q2, int q3, int q4, int q5,
            int q6, int q7, int q8, int q9, int q10) {
        validateAnswer("q1", q1);
        validateAnswer("q2", q2);
        validateAnswer("q3", q3);
        validateAnswer("q4", q4);
        validateAnswer("q5", q5);
        validateAnswer("q6", q6);
        validateAnswer("q7", q7);
        validateAnswer("q8", q8);
        validateAnswer("q9", q9);
        validateAnswer("q10", q10);

        int oddContribution = (q1 - 1) + (q3 - 1) + (q5 - 1) + (q7 - 1) + (q9 - 1);
        int evenContribution = (5 - q2) + (5 - q4) + (5 - q6) + (5 - q8) + (5 - q10);
        int totalContribution = oddContribution + evenContribution;

        return BigDecimal.valueOf(totalContribution)
                .multiply(SUS_MULTIPLIER)
                .setScale(2, RoundingMode.HALF_UP);
    }

    public static SusUsabilityGrade classify(BigDecimal susScore) {
        if (susScore == null) {
            return SusUsabilityGrade.CRITICO;
        }
        if (susScore.compareTo(FOCUS_GROUP_TARGET_SCORE) >= 0) {
            return SusUsabilityGrade.EXCELENTE;
        }
        if (susScore.compareTo(new BigDecimal("72.00")) >= 0) {
            return SusUsabilityGrade.BOM;
        }
        if (susScore.compareTo(new BigDecimal("52.00")) >= 0) {
            return SusUsabilityGrade.REGULAR;
        }
        return SusUsabilityGrade.CRITICO;
    }

    /**
     * Meta do Grupo Focal 50+ definida na Issue #15 (RF-14): Score SUS >= 85.00.
     */
    public static boolean meetsFocusGroupTarget(BigDecimal susScore) {
        return susScore != null && susScore.compareTo(FOCUS_GROUP_TARGET_SCORE) >= 0;
    }

    private static void validateAnswer(String questionName, int value) {
        if (value < 1 || value > 5) {
            throw new IllegalArgumentException(
                    "A resposta da pergunta " + questionName + " deve estar entre 1 e 5."
            );
        }
    }
}
