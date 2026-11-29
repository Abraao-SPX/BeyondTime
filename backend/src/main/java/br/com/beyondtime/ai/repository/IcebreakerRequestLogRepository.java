package br.com.beyondtime.ai.repository;

import br.com.beyondtime.ai.domain.IcebreakerRequestLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface IcebreakerRequestLogRepository extends JpaRepository<IcebreakerRequestLog, UUID> {

    List<IcebreakerRequestLog> findByRequestedByUserIdOrderByCreatedAtDesc(UUID requestedByUserId);
}
