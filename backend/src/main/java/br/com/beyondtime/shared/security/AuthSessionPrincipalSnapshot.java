package br.com.beyondtime.shared.security;

import br.com.beyondtime.auth.domain.UserRole;
import br.com.beyondtime.auth.domain.UserStatus;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * Projeção SQL leve (1 único round-trip) para validar conta ativa e sessão de login
 * em rotas não-core e em frames STOMP (SEND/SUBSCRIBE).
 */
public record AuthSessionPrincipalSnapshot(
        UUID userId,
        UserStatus userStatus,
        String email,
        UserRole role,
        UUID sessionId,
        OffsetDateTime sessionRevokedAt,
        OffsetDateTime sessionExpiresAt
) {
    public boolean isUserActive() {
        return userStatus == UserStatus.ACTIVE;
    }

    public boolean isSessionActiveAt(OffsetDateTime now) {
        return sessionId != null
                && sessionRevokedAt == null
                && sessionExpiresAt != null
                && sessionExpiresAt.isAfter(now);
    }
}
