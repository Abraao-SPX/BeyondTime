package br.com.beyondtime.telemetry.repository;

import java.math.BigDecimal;

public interface SusSummaryAggregateProjection {
    Long getTotalResponses();
    Double getAverageSusScore();
    BigDecimal getMinSusScore();
    BigDecimal getMaxSusScore();
    Long getAboveTargetCount();
    Double getAvgQ1();
    Double getAvgQ2();
    Double getAvgQ3();
    Double getAvgQ4();
    Double getAvgQ5();
    Double getAvgQ6();
    Double getAvgQ7();
    Double getAvgQ8();
    Double getAvgQ9();
    Double getAvgQ10();
}
