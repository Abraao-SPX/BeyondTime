package br.com.beyondtime.telemetry.dto;

import br.com.beyondtime.telemetry.domain.SusPlatform;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record SubmitSusEvaluationRequest(
        SusPlatform platform,

        @Size(max = 80, message = "O identificador do Grupo Focal deve ter no máximo 80 caracteres.")
        String focusGroupCohort,

        @NotNull(message = "Responda a pergunta 1.")
        @Min(value = 1, message = "A nota da pergunta 1 deve ser entre 1 e 5.")
        @Max(value = 5, message = "A nota da pergunta 1 deve ser entre 1 e 5.")
        Integer q1,

        @NotNull(message = "Responda a pergunta 2.")
        @Min(value = 1, message = "A nota da pergunta 2 deve ser entre 1 e 5.")
        @Max(value = 5, message = "A nota da pergunta 2 deve ser entre 1 e 5.")
        Integer q2,

        @NotNull(message = "Responda a pergunta 3.")
        @Min(value = 1, message = "A nota da pergunta 3 deve ser entre 1 e 5.")
        @Max(value = 5, message = "A nota da pergunta 3 deve ser entre 1 e 5.")
        Integer q3,

        @NotNull(message = "Responda a pergunta 4.")
        @Min(value = 1, message = "A nota da pergunta 4 deve ser entre 1 e 5.")
        @Max(value = 5, message = "A nota da pergunta 4 deve ser entre 1 e 5.")
        Integer q4,

        @NotNull(message = "Responda a pergunta 5.")
        @Min(value = 1, message = "A nota da pergunta 5 deve ser entre 1 e 5.")
        @Max(value = 5, message = "A nota da pergunta 5 deve ser entre 1 e 5.")
        Integer q5,

        @NotNull(message = "Responda a pergunta 6.")
        @Min(value = 1, message = "A nota da pergunta 6 deve ser entre 1 e 5.")
        @Max(value = 5, message = "A nota da pergunta 6 deve ser entre 1 e 5.")
        Integer q6,

        @NotNull(message = "Responda a pergunta 7.")
        @Min(value = 1, message = "A nota da pergunta 7 deve ser entre 1 e 5.")
        @Max(value = 5, message = "A nota da pergunta 7 deve ser entre 1 e 5.")
        Integer q7,

        @NotNull(message = "Responda a pergunta 8.")
        @Min(value = 1, message = "A nota da pergunta 8 deve ser entre 1 e 5.")
        @Max(value = 5, message = "A nota da pergunta 8 deve ser entre 1 e 5.")
        Integer q8,

        @NotNull(message = "Responda a pergunta 9.")
        @Min(value = 1, message = "A nota da pergunta 9 deve ser entre 1 e 5.")
        @Max(value = 5, message = "A nota da pergunta 9 deve ser entre 1 e 5.")
        Integer q9,

        @NotNull(message = "Responda a pergunta 10.")
        @Min(value = 1, message = "A nota da pergunta 10 deve ser entre 1 e 5.")
        @Max(value = 5, message = "A nota da pergunta 10 deve ser entre 1 e 5.")
        Integer q10,

        @Size(max = 1000, message = "O comentário deve ter no máximo 1000 caracteres.")
        String comments
) {
}
