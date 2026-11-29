package br.com.beyondtime.ai.service;

import br.com.beyondtime.ai.domain.IcebreakerTemplate;
import br.com.beyondtime.ai.dto.IcebreakerSuggestion;
import br.com.beyondtime.ai.repository.IcebreakerTemplateRepository;
import br.com.beyondtime.location.domain.SafePublicPlace;
import br.com.beyondtime.location.repository.SafePublicPlaceRepository;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * RF10 — Fallback local ultra-rápido (&lt; 50ms) para o BeyondAssistant.
 * Opera 100% no banco relacional local (icebreaker_templates + safe_public_places)
 * sem expor PII à rede externa e garantindo estritamente 3 frases corteses (&lt; 20 palavras)
 * adaptadas à cultura de Sergipe.
 */
@Service
public class LocalIcebreakerFallbackService {

    public static final int MAX_WORDS_EXCLUSIVE = 20;
    public static final int REQUIRED_SUGGESTIONS = 3;
    private static final Pattern FIRST_NAME_TOKEN = Pattern.compile("[\\p{L}][\\p{L}'-]{1,23}");

    private static final List<String> GENERIC_SERGIPE_TEMPLATES = List.of(
            "Olá {nome_b}! Que alegria nos conectarmos por aqui. Como tem sido sua semana em Sergipe?",
            "Oi {nome_b}! Adorei conhecer seu perfil. Você gosta de passear pela Orla de Atalaia?",
            "Olá {nome_b}! Que bom dar match com você. O que você mais gosta de fazer aos fins de semana?",
            "Oi {nome_b}! Nada como uma boa conversa tranquila. Qual lugar de Aracaju você mais aprecia?"
    );

    private final IcebreakerTemplateRepository templateRepository;
    private final SafePublicPlaceRepository safePublicPlaceRepository;

    public LocalIcebreakerFallbackService(
            IcebreakerTemplateRepository templateRepository,
            SafePublicPlaceRepository safePublicPlaceRepository) {
        this.templateRepository = templateRepository;
        this.safePublicPlaceRepository = safePublicPlaceRepository;
    }

    public List<IcebreakerSuggestion> generateLocalSuggestions(
            String peerFirstNameRaw,
            List<Integer> sharedHobbyIds,
            List<String> sharedHobbyNames,
            Integer cityId,
            String cityName) {
        String safePeerName = sanitizeFirstName(peerFirstNameRaw);
        List<SafePublicPlace> places = cityId != null
                ? safePublicPlaceRepository.findByCityIdAndActiveTrueOrderByNameAsc(cityId)
                : List.of();
        if (places.isEmpty()) {
            places = safePublicPlaceRepository.findByActiveTrueOrderByNameAsc();
        }
        Map<Integer, SafePublicPlace> placeById = places.stream()
                .collect(Collectors.toMap(SafePublicPlace::getId, Function.identity(), (a, b) -> a));

        List<IcebreakerSuggestion> results = new ArrayList<>();
        Set<String> seenNormalized = new LinkedHashSet<>();

        // 1. Prioriza templates parametrizados dos hobbies em comum
        if (sharedHobbyIds != null && !sharedHobbyIds.isEmpty()) {
            List<IcebreakerTemplate> matchedTemplates = new ArrayList<>(
                    templateRepository.findByActiveTrueAndHobbyIdIn(sharedHobbyIds)
            );
            Collections.shuffle(matchedTemplates);
            for (IcebreakerTemplate template : matchedTemplates) {
                if (results.size() >= REQUIRED_SUGGESTIONS) {
                    break;
                }
                String rendered = renderTemplate(template.getTemplateText(), safePeerName);
                String safePlaceHint = template.getSafePlaceId() != null && placeById.containsKey(template.getSafePlaceId())
                        ? placeById.get(template.getSafePlaceId()).getName()
                        : null;
                addIfValid(results, seenNormalized, rendered, "HOBBY_EM_COMUM", safePlaceHint);
            }
        }

        // 2. Se ainda faltam sugestões e há hobbies em comum sem template no banco, gera frase cortês parametrizada
        if (results.size() < REQUIRED_SUGGESTIONS && sharedHobbyNames != null && !sharedHobbyNames.isEmpty()) {
            for (String hobbyName : sharedHobbyNames) {
                if (results.size() >= REQUIRED_SUGGESTIONS) {
                    break;
                }
                String cleanHobby = sanitizeHobbyLabel(hobbyName);
                if (!cleanHobby.isBlank()) {
                    String candidate = String.format(
                            "Olá %s! Vi que também gosta de %s. O que você mais aprecia nessa atividade?",
                            safePeerName,
                            cleanHobby
                    );
                    addIfValid(results, seenNormalized, candidate, "HOBBY_EM_COMUM", null);
                }
            }
        }

        // 3. Adiciona até 1 sugestão amigável mencionando local público seguro em Sergipe
        if (results.size() < REQUIRED_SUGGESTIONS && !places.isEmpty()) {
            List<SafePublicPlace> shuffledPlaces = new ArrayList<>(places);
            Collections.shuffle(shuffledPlaces);
            for (SafePublicPlace place : shuffledPlaces) {
                if (results.size() >= REQUIRED_SUGGESTIONS) {
                    break;
                }
                String placeName = place.getName().trim();
                String candidate = String.format(
                        "Oi %s! Você costuma passear no %s? Dizem que é ótimo para uma boa prosa!",
                        safePeerName,
                        placeName
                );
                addIfValid(results, seenNormalized, candidate, "LOCAL_SEGURO_SERGIPE", placeName);
            }
        }

        // 4. Completa com outros templates ativos do catálogo local
        if (results.size() < REQUIRED_SUGGESTIONS) {
            List<IcebreakerTemplate> allActive = new ArrayList<>(templateRepository.findByActiveTrue());
            Collections.shuffle(allActive);
            for (IcebreakerTemplate template : allActive) {
                if (results.size() >= REQUIRED_SUGGESTIONS) {
                    break;
                }
                String rendered = renderTemplate(template.getTemplateText(), safePeerName);
                addIfValid(results, seenNormalized, rendered, "CULTURA_SERGIPANA", null);
            }
        }

        // 5. Fallback garantido em memória caso a tabela esteja vazia
        if (results.size() < REQUIRED_SUGGESTIONS) {
            String safeCity = (cityName != null && !cityName.isBlank()) ? cityName.trim() : "Sergipe";
            String cityCandidate = String.format(
                    "Olá %s! Que bom nos conectarmos por aqui em %s. Como está sendo o seu dia?",
                    safePeerName,
                    safeCity
            );
            addIfValid(results, seenNormalized, cityCandidate, "ACOLHIMENTO_SERGIPE", null);
            for (String generic : GENERIC_SERGIPE_TEMPLATES) {
                if (results.size() >= REQUIRED_SUGGESTIONS) {
                    break;
                }
                addIfValid(results, seenNormalized, renderTemplate(generic, safePeerName), "ACOLHIMENTO_SERGIPE", null);
            }
        }

        return List.copyOf(results.subList(0, Math.min(REQUIRED_SUGGESTIONS, results.size())));
    }

    public static String sanitizeFirstName(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            return "você";
        }
        String trimmed = rawName.trim();
        // Remove qualquer trecho com e-mail, URL ou dígitos (LGPD: zero PII)
        if (trimmed.contains("@") || trimmed.contains("http") || trimmed.matches(".*\\d.*")) {
            trimmed = trimmed.replaceAll("[^\\p{L}'\\-\\s]", " ").trim();
        }
        String[] tokens = trimmed.split("\\s+");
        for (String token : tokens) {
            if (FIRST_NAME_TOKEN.matcher(token).matches()) {
                return token.substring(0, 1).toUpperCase(Locale.ROOT)
                        + token.substring(1).toLowerCase(Locale.ROOT);
            }
        }
        return "você";
    }

    public static int countWords(String text) {
        if (text == null || text.isBlank()) {
            return 0;
        }
        return text.trim().split("\\s+").length;
    }

    public static String enforceMaxWords(String text) {
        if (text == null) {
            return "";
        }
        String normalized = text.replaceAll("\\s+", " ").trim();
        String[] words = normalized.split(" ");
        if (words.length < MAX_WORDS_EXCLUSIVE) {
            return normalized;
        }
        StringBuilder sb = new StringBuilder();
        int limit = MAX_WORDS_EXCLUSIVE - 1;
        for (int i = 0; i < limit; i++) {
            if (i > 0) sb.append(' ');
            sb.append(words[i]);
        }
        String truncated = sb.toString().replaceAll("[,;:\\-]+$", "");
        if (!truncated.endsWith("?") && !truncated.endsWith("!") && !truncated.endsWith(".")) {
            truncated = truncated + "?";
        }
        return truncated;
    }

    private String renderTemplate(String template, String safePeerName) {
        if (template == null) {
            return "";
        }
        return enforceMaxWords(template.replace("{nome_b}", safePeerName));
    }

    private String sanitizeHobbyLabel(String rawHobby) {
        if (rawHobby == null) {
            return "";
        }
        String clean = rawHobby.replaceAll("\\([^)]*\\)", "").replaceAll("[^\\p{L}\\s-]", "").trim();
        String[] words = clean.split("\\s+");
        if (words.length > 3) {
            return words[0] + " " + words[1];
        }
        return clean.toLowerCase(Locale.ROOT);
    }

    private void addIfValid(
            List<IcebreakerSuggestion> out,
            Set<String> seenNormalized,
            String candidate,
            String category,
            String safePlaceHint) {
        String enforced = enforceMaxWords(candidate);
        int words = countWords(enforced);
        if (words <= 0 || words >= MAX_WORDS_EXCLUSIVE) {
            return;
        }
        String key = enforced.toLowerCase(Locale.ROOT);
        if (seenNormalized.add(key)) {
            out.add(new IcebreakerSuggestion(enforced, category, words, safePlaceHint));
        }
    }
}
