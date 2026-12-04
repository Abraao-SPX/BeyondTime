package br.com.beyondtime.telemetry.repository;

import br.com.beyondtime.telemetry.domain.SusEvaluation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SusEvaluationRepository extends JpaRepository<SusEvaluation, UUID> {

    List<SusEvaluation> findByUserIdOrderByCreatedAtDesc(UUID userId);

    Optional<SusEvaluation> findTopByUserIdOrderByCreatedAtDesc(UUID userId);

    boolean existsByUserIdAndFocusGroupCohortIgnoreCase(UUID userId, String focusGroupCohort);

    @Query("""
            SELECT
                COUNT(e.id) AS totalResponses,
                AVG(e.susScore) AS averageSusScore,
                MIN(e.susScore) AS minSusScore,
                MAX(e.susScore) AS maxSusScore,
                COALESCE(SUM(CASE WHEN e.susScore >= :targetScore THEN 1L ELSE 0L END), 0L) AS aboveTargetCount,
                AVG(e.q1) AS avgQ1,
                AVG(e.q2) AS avgQ2,
                AVG(e.q3) AS avgQ3,
                AVG(e.q4) AS avgQ4,
                AVG(e.q5) AS avgQ5,
                AVG(e.q6) AS avgQ6,
                AVG(e.q7) AS avgQ7,
                AVG(e.q8) AS avgQ8,
                AVG(e.q9) AS avgQ9,
                AVG(e.q10) AS avgQ10
            FROM SusEvaluation e
            """)
    SusSummaryAggregateProjection aggregateSummaryAll(@Param("targetScore") BigDecimal targetScore);

    @Query("""
            SELECT
                COUNT(e.id) AS totalResponses,
                AVG(e.susScore) AS averageSusScore,
                MIN(e.susScore) AS minSusScore,
                MAX(e.susScore) AS maxSusScore,
                COALESCE(SUM(CASE WHEN e.susScore >= :targetScore THEN 1L ELSE 0L END), 0L) AS aboveTargetCount,
                AVG(e.q1) AS avgQ1,
                AVG(e.q2) AS avgQ2,
                AVG(e.q3) AS avgQ3,
                AVG(e.q4) AS avgQ4,
                AVG(e.q5) AS avgQ5,
                AVG(e.q6) AS avgQ6,
                AVG(e.q7) AS avgQ7,
                AVG(e.q8) AS avgQ8,
                AVG(e.q9) AS avgQ9,
                AVG(e.q10) AS avgQ10
            FROM SusEvaluation e
            WHERE LOWER(e.focusGroupCohort) = LOWER(:cohort)
            """)
    SusSummaryAggregateProjection aggregateSummaryByCohort(
            @Param("cohort") String cohort,
            @Param("targetScore") BigDecimal targetScore);

    @Query("""
            SELECT e.usabilityGrade AS grade, COUNT(e.id) AS total
            FROM SusEvaluation e
            GROUP BY e.usabilityGrade
            """)
    List<SusGradeCountProjection> countByGradeAll();

    @Query("""
            SELECT e.usabilityGrade AS grade, COUNT(e.id) AS total
            FROM SusEvaluation e
            WHERE LOWER(e.focusGroupCohort) = LOWER(:cohort)
            GROUP BY e.usabilityGrade
            """)
    List<SusGradeCountProjection> countByGradeByCohort(@Param("cohort") String cohort);
}
