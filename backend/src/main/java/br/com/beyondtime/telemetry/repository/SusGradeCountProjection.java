package br.com.beyondtime.telemetry.repository;

import br.com.beyondtime.telemetry.domain.SusUsabilityGrade;

public interface SusGradeCountProjection {
    SusUsabilityGrade getGrade();
    Long getTotal();
}
