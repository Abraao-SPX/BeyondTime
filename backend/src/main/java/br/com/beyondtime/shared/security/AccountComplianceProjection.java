package br.com.beyondtime.shared.security;

import br.com.beyondtime.auth.domain.UserRole;
import br.com.beyondtime.auth.domain.UserStatus;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * Projeção SQL consolidada (1 único round-trip) para autenticação JWT e avaliação
 * completa de conformidade obrigatória (RF-02, RF-03, RF-11).
 */
public record AccountComplianceProjection(
        UUID userId,
        UserStatus userStatus,
        String email,
        UserRole role,
        LocalDate birthDate,
        UUID profileId,
        String displayName,
        String firstName,
        Integer cityId,
        Boolean verifiedBadge50plus,
        String verificationStatus,
        OffsetDateTime verifiedAt,
        Long intentsCount,
        Long hobbiesCount,
        UUID sessionId,
        OffsetDateTime sessionRevokedAt,
        OffsetDateTime sessionExpiresAt,
        OffsetDateTime sessionBiometricVerifiedAt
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

    public boolean isSessionBiometricallyVerifiedAt(OffsetDateTime now) {
        return isSessionActiveAt(now) && sessionBiometricVerifiedAt != null;
    }
}
