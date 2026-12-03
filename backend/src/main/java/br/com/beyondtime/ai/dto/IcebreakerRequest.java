package br.com.beyondtime.ai.dto;

import java.util.UUID;

public record IcebreakerRequest(
        UUID conversationId,
        UUID targetUserId
) {
}
