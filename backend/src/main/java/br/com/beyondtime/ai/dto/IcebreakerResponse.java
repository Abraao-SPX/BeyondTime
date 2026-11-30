package br.com.beyondtime.ai.dto;

import java.util.List;

public record IcebreakerResponse(
        List<String> suggestions,
        List<IcebreakerSuggestion> details,
        List<String> sharedHobbies,
        String regionContext,
        String source,
        String providerModel,
        long latencyMs
) {
}
