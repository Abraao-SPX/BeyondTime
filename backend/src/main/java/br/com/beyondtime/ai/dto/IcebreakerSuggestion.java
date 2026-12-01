package br.com.beyondtime.ai.dto;

public record IcebreakerSuggestion(
        String text,
        String category,
        int wordCount,
        String safePlaceHint
) {
}
