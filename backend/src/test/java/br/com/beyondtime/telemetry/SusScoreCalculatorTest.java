package br.com.beyondtime.telemetry;

import br.com.beyondtime.telemetry.domain.SusUsabilityGrade;
import br.com.beyondtime.telemetry.service.SusScoreCalculator;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SusScoreCalculatorTest {

    @Test
    void shouldCalculateMaximumScore100WhenOddsAre5AndEvensAre1() {
        BigDecimal score = SusScoreCalculator.calculate(5, 1, 5, 1, 5, 1, 5, 1, 5, 1);
        assertThat(score).isEqualByComparingTo("100.00");
        assertThat(SusScoreCalculator.classify(score)).isEqualTo(SusUsabilityGrade.EXCELENTE);
        assertThat(SusScoreCalculator.meetsFocusGroupTarget(score)).isTrue();
    }

    @Test
    void shouldCalculateMinimumScore0WhenOddsAre1AndEvensAre5() {
        BigDecimal score = SusScoreCalculator.calculate(1, 5, 1, 5, 1, 5, 1, 5, 1, 5);
        assertThat(score).isEqualByComparingTo("0.00");
        assertThat(SusScoreCalculator.classify(score)).isEqualTo(SusUsabilityGrade.CRITICO);
        assertThat(SusScoreCalculator.meetsFocusGroupTarget(score)).isFalse();
    }

    @Test
    void shouldCalculateNeutralScore50WhenAllAnswersAre3OrAllAnswersAre5() {
        assertThat(SusScoreCalculator.calculate(3, 3, 3, 3, 3, 3, 3, 3, 3, 3))
                .isEqualByComparingTo("50.00");
        assertThat(SusScoreCalculator.calculate(5, 5, 5, 5, 5, 5, 5, 5, 5, 5))
                .isEqualByComparingTo("50.00");
    }

    @Test
    void shouldEnforceInclusive85TargetForFocusGroup() {
        // 33 * 2.5 = 82.50 (< 85.00 — abaixo da meta)
        BigDecimal score825 = SusScoreCalculator.calculate(5, 2, 5, 2, 4, 2, 4, 2, 4, 1);
        assertThat(score825).isEqualByComparingTo("82.50");
        assertThat(SusScoreCalculator.meetsFocusGroupTarget(score825)).isFalse();
        assertThat(SusScoreCalculator.classify(score825)).isEqualTo(SusUsabilityGrade.BOM);

        // 34 * 2.5 = 85.00 (>= 85.00 — meta atingida)
        BigDecimal exact85 = SusScoreCalculator.calculate(5, 2, 5, 2, 4, 2, 5, 2, 4, 1);
        assertThat(exact85).isEqualByComparingTo("85.00");
        assertThat(SusScoreCalculator.meetsFocusGroupTarget(exact85)).isTrue();
        assertThat(SusScoreCalculator.classify(exact85)).isEqualTo(SusUsabilityGrade.EXCELENTE);

        // 35 * 2.5 = 87.50 (>= 85.00 — meta atingida)
        BigDecimal score875 = SusScoreCalculator.calculate(5, 2, 5, 2, 5, 2, 5, 2, 4, 1);
        assertThat(score875).isEqualByComparingTo("87.50");
        assertThat(SusScoreCalculator.meetsFocusGroupTarget(score875)).isTrue();
    }

    @Test
    void shouldClassifyAllUsabilityGradesAccurately() {
        assertThat(SusScoreCalculator.classify(new BigDecimal("85.00"))).isEqualTo(SusUsabilityGrade.EXCELENTE);
        assertThat(SusScoreCalculator.classify(new BigDecimal("72.50"))).isEqualTo(SusUsabilityGrade.BOM);
        assertThat(SusScoreCalculator.classify(new BigDecimal("52.50"))).isEqualTo(SusUsabilityGrade.REGULAR);
        assertThat(SusScoreCalculator.classify(new BigDecimal("50.00"))).isEqualTo(SusUsabilityGrade.CRITICO);
    }

    @Test
    void shouldRejectOutOfRangeAnswer() {
        assertThatThrownBy(() -> SusScoreCalculator.calculate(6, 1, 5, 1, 5, 1, 5, 1, 5, 1))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> SusScoreCalculator.calculate(5, 0, 5, 1, 5, 1, 5, 1, 5, 1))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
