package br.com.beyondtime.auth.dto;

import br.com.beyondtime.auth.domain.UserRole;

import java.util.UUID;

public record AuthMeResponse(
        UUID userId,
        String email,
        UserRole role,
        boolean hasPassword
) {
}
