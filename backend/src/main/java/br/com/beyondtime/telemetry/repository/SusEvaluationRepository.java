package br.com.beyondtime.telemetry.repository;

import br.com.beyondtime.telemetry.domain.SusEvaluation;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SusEvaluationRepository extends JpaRepository<SusEvaluation, UUID> {

    List<SusEvaluation> findByUserIdOrderByCreatedAtDesc(UUID userId);

    Optional<SusEvaluation> findTopByUserIdOrderByCreatedAtDesc(UUID userId);

    boolean existsByUserIdAndFocusGroupCohortIgnoreCase(UUID userId, String focusGroupCohort);

    List<SusEvaluation> findAllByOrderByCreatedAtDesc();

    List<SusEvaluation> findByFocusGroupCohortIgnoreCaseOrderByCreatedAtDesc(String focusGroupCohort);
}
