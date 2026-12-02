package br.com.beyondtime.chat.config;

import java.security.Principal;
import java.util.UUID;

public record StompUserPrincipal(UUID userId, String email, UUID sessionId) implements Principal {

    public StompUserPrincipal(UUID userId, String email) {
        this(userId, email, null);
    }

    @Override
    public String getName() {
        return userId.toString();
    }
}
