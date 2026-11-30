package br.com.beyondtime.telemetry.repository;

import br.com.beyondtime.telemetry.domain.SusEvaluation;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SusEvaluationRepository extends JpaRepository<SusEvaluation, UUID> {

    List<SusEvaluation> findByUserIdOrderByCreatedAtDesc(UUID userId);

    List<SusEvaluation> findAllByOrderByCreatedAtDesc();

    List<SusEvaluation> findByFocusGroupCohortIgnoreCaseOrderByCreatedAtDesc(String focusGroupCohort);
}
