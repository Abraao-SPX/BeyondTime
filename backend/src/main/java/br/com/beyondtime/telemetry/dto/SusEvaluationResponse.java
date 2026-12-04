package br.com.beyondtime.telemetry.dto;

import br.com.beyondtime.telemetry.domain.SusEvaluation;
import br.com.beyondtime.telemetry.domain.SusPlatform;
import br.com.beyondtime.telemetry.domain.SusUsabilityGrade;
import br.com.beyondtime.telemetry.service.SusScoreCalculator;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

public record SusEvaluationResponse(
        UUID id,
        UUID userId,
        SusPlatform platform,
        String focusGroupCohort,
        int q1,
        int q2,
        int q3,
        int q4,
        int q5,
        int q6,
        int q7,
        int q8,
        int q9,
        int q10,
        BigDecimal susScore,
        SusUsabilityGrade usabilityGrade,
        boolean meetsTargetAbove85,
        String comments,
        OffsetDateTime createdAt
) {
    public static SusEvaluationResponse from(SusEvaluation evaluation) {
        return new SusEvaluationResponse(
                evaluation.getId(),
                evaluation.getUserId(),
                evaluation.getPlatform(),
                evaluation.getFocusGroupCohort(),
                evaluation.getQ1(),
                evaluation.getQ2(),
                evaluation.getQ3(),
                evaluation.getQ4(),
                evaluation.getQ5(),
                evaluation.getQ6(),
                evaluation.getQ7(),
                evaluation.getQ8(),
                evaluation.getQ9(),
                evaluation.getQ10(),
                evaluation.getSusScore(),
                evaluation.getUsabilityGrade(),
                SusScoreCalculator.meetsFocusGroupTarget(evaluation.getSusScore()),
                evaluation.getComments(),
                evaluation.getCreatedAt()
        );
    }
}
