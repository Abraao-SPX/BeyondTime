package br.com.beyondtime.ai.repository;

import br.com.beyondtime.ai.domain.IcebreakerTemplate;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface IcebreakerTemplateRepository extends JpaRepository<IcebreakerTemplate, Integer> {

    List<IcebreakerTemplate> findByActiveTrueAndHobbyIdIn(Collection<Integer> hobbyIds);

    List<IcebreakerTemplate> findByActiveTrue();
}
