package br.com.beyondtime.telemetry.dto;

import java.math.BigDecimal;
import java.util.Map;

public record SusFocusGroupSummaryResponse(
        long totalResponses,
        BigDecimal averageSusScore,
        BigDecimal minSusScore,
        BigDecimal maxSusScore,
        BigDecimal targetScore,
        boolean meetsTargetAbove85,
        BigDecimal percentageAboveTarget,
        String cohortFilter,
        Map<String, Long> gradeBreakdown,
        Map<String, BigDecimal> averageByQuestion
) {
}
