package br.com.beyondtime.ai.service;

import br.com.beyondtime.ai.dto.IcebreakerSuggestion;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Cliente opcional de LLM externa (OpenAI gpt-4o-mini / compatível) com sanitização estrita LGPD.
 * Só envia: primeiro nome de A, primeiro nome de B, hobbies em comum e contexto macro de Sergipe.
 * Nunca envia CPF, sobrenome, e-mail, telefone, fotos ou endereço exato.
 */
@Component
public class ExternalLlmIcebreakerClient {

    private static final Pattern FORBIDDEN_PII_OR_LINK = Pattern.compile(
            "(https?://|www\\.|@|\\b\\d{3}\\.?\\d{3}\\.?\\d{3}-?\\d{2}\\b|\\b\\d{8,}\\b)",
            Pattern.CASE_INSENSITIVE
    );

    private final boolean enabled;
    private final String apiUrl;
    private final String apiKey;
    private final String model;
    private final RestTemplate restTemplate;
    private final ObjectMapper objectMapper;

    public ExternalLlmIcebreakerClient(
            @Value("${beyondtime.ai.llm.enabled:false}") boolean enabled,
            @Value("${beyondtime.ai.llm.api-url:https://api.openai.com/v1/chat/completions}") String apiUrl,
            @Value("${beyondtime.ai.llm.api-key:}") String apiKey,
            @Value("${beyondtime.ai.llm.model:gpt-4o-mini}") String model,
            @Value("${beyondtime.ai.timeout-ms:2000}") int timeoutMs,
            ObjectMapper objectMapper) {
        this.enabled = enabled;
        this.apiUrl = apiUrl;
        this.apiKey = apiKey != null ? apiKey.trim() : "";
        this.model = model != null && !model.isBlank() ? model.trim() : "gpt-4o-mini";
        this.objectMapper = objectMapper;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        int boundedTimeout = Math.max(500, Math.min(timeoutMs, 2000));
        factory.setConnectTimeout(boundedTimeout);
        factory.setReadTimeout(boundedTimeout);
        this.restTemplate = new RestTemplate(factory);
    }

    public boolean isConfigured() {
        return enabled && !apiKey.isBlank() && apiUrl != null && !apiUrl.isBlank();
    }

    public String getModel() {
        return model;
    }

    public List<IcebreakerSuggestion> requestSuggestions(
            String firstNameA,
            String firstNameB,
            List<String> sharedHobbies,
            String macroRegion) {
        if (!isConfigured()) {
            throw new IllegalStateException("LLM externa desabilitada ou sem chave configurada.");
        }

        String safeA = LocalIcebreakerFallbackService.sanitizeFirstName(firstNameA);
        String safeB = LocalIcebreakerFallbackService.sanitizeFirstName(firstNameB);
        String hobbiesText = (sharedHobbies == null || sharedHobbies.isEmpty())
                ? "conversa tranquila e passeios culturais"
                : String.join(", ", sharedHobbies.stream().limit(5).toList());
        String regionText = (macroRegion != null && !macroRegion.isBlank()) ? macroRegion : "Sergipe / Aracaju";

        String systemPrompt = "Você é o BeyondAssistant, assistente respeitoso para pessoas 50+ em Sergipe. "
                + "Responda EXCLUSIVAMENTE em JSON válido no formato {\"suggestions\":[\"...\",\"...\",\"...\"]}. "
                + "Gere exatamente 3 frases quebra-gelo em português do Brasil, tom cortês, acolhedor, "
                + "adaptadas à cultura sergipana, com MENOS de 20 palavras por frase, sem links, telefones ou dados pessoais.";

        String userPrompt = String.format(
                "Usuário A: %s. Usuário B: %s. Hobbies em comum: %s. Região macro: %s. "
                        + "Crie 3 opções curtas para %s puxar assunto com %s.",
                safeA, safeB, hobbiesText, regionText, safeA, safeB
        );

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(apiKey);

        Map<String, Object> body = Map.of(
                "model", model,
                "temperature", 0.7,
                "max_tokens", 220,
                "response_format", Map.of("type", "json_object"),
                "messages", List.of(
                        Map.of("role", "system", "content", systemPrompt),
                        Map.of("role", "user", "content", userPrompt)
                )
        );

        ResponseEntity<String> response = restTemplate.postForEntity(apiUrl, new HttpEntity<>(body, headers), String.class);
        if (!response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
            throw new IllegalStateException("Resposta inválida da LLM externa: " + response.getStatusCode());
        }

        return parseAndValidateSuggestions(response.getBody());
    }

    List<IcebreakerSuggestion> parseAndValidateSuggestions(String rawJson) {
        try {
            JsonNode root = objectMapper.readTree(rawJson);
            JsonNode contentNode = root.path("choices").path(0).path("message").path("content");
            JsonNode payload = contentNode.isTextual() ? objectMapper.readTree(contentNode.asText()) : root;
            JsonNode arrayNode = payload.path("suggestions");
            if (!arrayNode.isArray()) {
                throw new IllegalStateException("Campo suggestions ausente na resposta da LLM.");
            }

            List<IcebreakerSuggestion> out = new ArrayList<>();
            Set<String> seen = new LinkedHashSet<>();
            for (JsonNode item : arrayNode) {
                if (!item.isTextual()) continue;
                String candidate = item.asText().replaceAll("\\s+", " ").trim();
                if (candidate.isBlank() || FORBIDDEN_PII_OR_LINK.matcher(candidate).find()) {
                    continue;
                }
                int words = LocalIcebreakerFallbackService.countWords(candidate);
                if (words <= 0 || words >= LocalIcebreakerFallbackService.MAX_WORDS_EXCLUSIVE) {
                    continue;
                }
                if (seen.add(candidate.toLowerCase(Locale.ROOT))) {
                    out.add(new IcebreakerSuggestion(candidate, "IA_BEYOND_ASSISTANT", words, null));
                }
                if (out.size() == LocalIcebreakerFallbackService.REQUIRED_SUGGESTIONS) {
                    break;
                }
            }
            if (out.size() < LocalIcebreakerFallbackService.REQUIRED_SUGGESTIONS) {
                throw new IllegalStateException("LLM retornou menos de 3 sugestões válidas (< 20 palavras).");
            }
            return List.copyOf(out);
        } catch (Exception ex) {
            throw new IllegalStateException("Falha ao interpretar sugestões da LLM externa.", ex);
        }
    }
}
