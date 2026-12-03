package br.com.beyondtime.ai.controller;

import br.com.beyondtime.ai.dto.IcebreakerRequest;
import br.com.beyondtime.ai.dto.IcebreakerResponse;
import br.com.beyondtime.ai.service.BeyondAssistantService;
import br.com.beyondtime.auth.domain.UserRole;
import br.com.beyondtime.shared.exception.BusinessException;
import br.com.beyondtime.shared.security.AuthenticatedUser;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BeyondAssistantControllerRateLimitTest {

    @Mock
    private BeyondAssistantService beyondAssistantService;

    @Test
    void deveExpurgarBucketsInativosEAplicarLimitePorMinuto() {
        BeyondAssistantController controller = new BeyondAssistantController(beyondAssistantService, 2);
        when(beyondAssistantService.generateIcebreakers(any(), any())).thenReturn(
                new IcebreakerResponse(
                        List.of("Oi Maria!"),
                        List.of(),
                        List.of(),
                        "Sergipe",
                        BeyondAssistantService.SOURCE_LOCAL_FALLBACK,
                        BeyondAssistantService.LOCAL_MODEL_ID,
                        5L
                )
        );

        UUID userId = UUID.randomUUID();
        AuthenticatedUser principal = new AuthenticatedUser(userId, "maria@beyondtime.com.br", UserRole.USER);
        IcebreakerRequest req = new IcebreakerRequest(UUID.randomUUID(), null);

        controller.suggestIcebreakers(principal, req);
        controller.suggestIcebreakers(principal, req);
        assertThat(controller.getTrackedBucketCount()).isEqualTo(1);

        assertThatThrownBy(() -> controller.suggestIcebreakers(principal, req))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));

        controller.evictInactiveBuckets(System.currentTimeMillis() + 120_000L);
        assertThat(controller.getTrackedBucketCount()).isZero();
    }
}
