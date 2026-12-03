package br.com.beyondtime.auth.dto;

import br.com.beyondtime.auth.domain.User;
import br.com.beyondtime.shared.util.AgeValidator;

import java.util.UUID;

public record AuthResponse(
        UUID userId,
        String email,
        int age,
        String role,
        String status,
        String authProvider,
        boolean hasPassword,
        boolean biometricSessionVerified,
        String accessToken,
        String refreshToken,
        String tokenType,
        long expiresInSeconds,
        long refreshExpiresInSeconds
) {
    public static AuthResponse of(
            User user,
            String accessToken,
            String refreshToken,
            long expiresInSeconds,
            long refreshExpiresInSeconds) {
        return of(user, "email", false, accessToken, refreshToken, expiresInSeconds, refreshExpiresInSeconds);
    }

    public static AuthResponse of(
            User user,
            String authProvider,
            String accessToken,
            String refreshToken,
            long expiresInSeconds,
            long refreshExpiresInSeconds) {
        return of(user, authProvider, false, accessToken, refreshToken, expiresInSeconds, refreshExpiresInSeconds);
    }

    public static AuthResponse of(
            User user,
            String authProvider,
            boolean biometricSessionVerified,
            String accessToken,
            String refreshToken,
            long expiresInSeconds,
            long refreshExpiresInSeconds) {
        String resolvedProvider = (authProvider != null && !authProvider.isBlank())
                ? authProvider
                : "email";
        return new AuthResponse(
                user.getId(),
                user.getEmail(),
                AgeValidator.calculateAge(user.getBirthDate()),
                user.getRole().name(),
                user.getStatus().name(),
                resolvedProvider,
                user.getPasswordHash() != null,
                biometricSessionVerified,
                accessToken,
                refreshToken,
                "Bearer",
                expiresInSeconds,
                refreshExpiresInSeconds
        );
    }
}
