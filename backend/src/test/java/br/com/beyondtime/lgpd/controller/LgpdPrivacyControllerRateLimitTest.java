package br.com.beyondtime.lgpd.controller;

import br.com.beyondtime.auth.domain.UserRole;
import br.com.beyondtime.lgpd.dto.LgpdExportResponse;
import br.com.beyondtime.lgpd.service.LgpdExportService;
import br.com.beyondtime.shared.exception.BusinessException;
import br.com.beyondtime.shared.security.AuthenticatedUser;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class LgpdPrivacyControllerRateLimitTest {

    @Mock
    private LgpdExportService lgpdExportService;

    @Test
    void deveExpurgarBucketsInativosEAplicarLimiteDeExportacao() {
        LgpdPrivacyController controller = new LgpdPrivacyController(lgpdExportService);
        UUID userId = UUID.randomUUID();
        AuthenticatedUser principal = new AuthenticatedUser(userId, "joao@beyondtime.com.br", UserRole.USER);
        when(lgpdExportService.exportUserData(userId)).thenReturn(mock(LgpdExportResponse.class));

        for (int i = 0; i < 10; i++) {
            controller.exportMyData(principal, false);
        }
        assertThat(controller.getTrackedBucketCount()).isEqualTo(1);

        assertThatThrownBy(() -> controller.exportMyData(principal, false))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));

        controller.evictInactiveBuckets(System.currentTimeMillis() + 120_000L);
        assertThat(controller.getTrackedBucketCount()).isZero();
    }
}
