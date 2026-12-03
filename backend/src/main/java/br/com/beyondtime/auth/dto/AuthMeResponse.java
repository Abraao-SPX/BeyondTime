package br.com.beyondtime.auth.dto;

import br.com.beyondtime.auth.domain.UserRole;

import java.util.List;
import java.util.UUID;

public record AuthMeResponse(
        UUID userId,
        String email,
        UserRole role,
        boolean hasPassword,
        boolean profileCompleted,
        int hobbiesCount,
        boolean hobbiesRequirementMet,
        boolean biometricEnrolled,
        boolean biometricSessionVerified,
        boolean mandatoryComplianceMet,
        List<String> missingRequirements
) {
}
