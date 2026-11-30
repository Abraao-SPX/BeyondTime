package br.com.beyondtime.ai.service;

import br.com.beyondtime.ai.domain.IcebreakerTemplate;
import br.com.beyondtime.ai.dto.IcebreakerSuggestion;
import br.com.beyondtime.ai.repository.IcebreakerTemplateRepository;
import br.com.beyondtime.location.domain.SafePublicPlace;
import br.com.beyondtime.location.repository.SafePublicPlaceRepository;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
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
 * adaptadas à cultura de todos os municípios de Sergipe.
 */
@Service
public class LocalIcebreakerFallbackService {

    public static final int MAX_WORDS_EXCLUSIVE = 20;
    public static final int REQUIRED_SUGGESTIONS = 3;
    private static final Pattern FIRST_NAME_TOKEN = Pattern.compile("[\\p{L}][\\p{L}'-]{1,23}");
    private static final Pattern DIACRITICS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");

    private static final List<String> GENERIC_SERGIPE_TEMPLATES = List.of(
            "Olá {nome_b}! Que alegria nos conectarmos por aqui. Como tem sido sua semana em {cidade}?",
            "Oi {nome_b}! Adorei conhecer seu perfil. Qual cantinho de {cidade} você mais gosta de visitar?",
            "Olá {nome_b}! Que bom nos conectarmos. O que você mais gosta de fazer no fim de semana?",
            "Oi {nome_b}! Nada como uma boa conversa tranquila. Qual tradição de Sergipe você mais aprecia?"
    );

    private static final Map<String, List<String>> REGIONAL_CITY_TEMPLATES = Map.ofEntries(
            Map.entry("aracaju", List.of(
                    "Oi {nome_b}! Você costuma passear pela Orla de Atalaia ou pelo Parque da Sementeira?"
            )),
            Map.entry("itabaiana", List.of(
                    "Oi {nome_b}! Que alegria conhecer alguém de Itabaiana. Você gosta de passear perto da Serra?"
            )),
            Map.entry("lagarto", List.of(
                    "Oi {nome_b}! Adorei ver que é de Lagarto. Qual praça ou café você mais aprecia aí?"
            )),
            Map.entry("estancia", List.of(
                    "Oi {nome_b}! Que bom conhecer alguém de Estância. Você aprecia a cultura junina e as praias daí?"
            )),
            Map.entry("sao cristovao", List.of(
                    "Oi {nome_b}! São Cristóvão tem tanta história. Qual praça histórica você mais aprecia visitar?"
            )),
            Map.entry("nossa senhora do socorro", List.of(
                    "Oi {nome_b}! Que alegria conectar com alguém de Socorro. Qual passeio você mais gosta por aí?"
            )),
            Map.entry("barra dos coqueiros", List.of(
                    "Oi {nome_b}! Adorei seu perfil na Barra dos Coqueiros. Você gosta de caminhar pela orla?"
            )),
            Map.entry("propria", List.of(
                    "Oi {nome_b}! Que bom conhecer alguém de Propriá. Você gosta de passear perto do São Francisco?"
            ))
    );

    private static final List<String> ARACAJU_ONLY_MARKERS = List.of(
            "aracaju",
            "orla de atalaia",
            "parque da sementeira"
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
        String safeCity = sanitizeCityName(cityName);
        String normalizedCity = normalizeKey(safeCity);
        boolean aracajuContext = isAracajuContext(normalizedCity);

        List<SafePublicPlace> places = cityId != null
                ? safePublicPlaceRepository.findByCityIdAndActiveTrueOrderByNameAsc(cityId)
                : safePublicPlaceRepository.findByActiveTrueOrderByNameAsc();
        if (cityId != null && places.isEmpty() && aracajuContext) {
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
                if (!aracajuContext && isAracajuSpecific(template.getTemplateText())) {
                    continue;
                }
                String rendered = renderTemplate(template.getTemplateText(), safePeerName, safeCity);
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

        // 3. Adiciona sugestão amigável mencionando local público seguro da cidade ou referência regional do município
        if (results.size() < REQUIRED_SUGGESTIONS && !places.isEmpty() && (cityId != null || aracajuContext)) {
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
        } else if (results.size() < REQUIRED_SUGGESTIONS) {
            List<String> regionalTemplates = REGIONAL_CITY_TEMPLATES.getOrDefault(normalizedCity, List.of());
            for (String regional : regionalTemplates) {
                if (results.size() >= REQUIRED_SUGGESTIONS) {
                    break;
                }
                addIfValid(results, seenNormalized, renderTemplate(regional, safePeerName, safeCity), "CULTURA_SERGIPANA", null);
            }
        }

        // 4. Completa com outros templates ativos do catálogo local coerentes com o município
        if (results.size() < REQUIRED_SUGGESTIONS) {
            List<IcebreakerTemplate> allActive = new ArrayList<>(templateRepository.findByActiveTrue());
            Collections.shuffle(allActive);
            for (IcebreakerTemplate template : allActive) {
                if (results.size() >= REQUIRED_SUGGESTIONS) {
                    break;
                }
                if (!aracajuContext && isAracajuSpecific(template.getTemplateText())) {
                    continue;
                }
                String rendered = renderTemplate(template.getTemplateText(), safePeerName, safeCity);
                addIfValid(results, seenNormalized, rendered, "CULTURA_SERGIPANA", null);
            }
        }

        // 5. Fallback garantido em memória parametrizado pelo município de Sergipe
        if (results.size() < REQUIRED_SUGGESTIONS) {
            List<String> regionalTemplates = REGIONAL_CITY_TEMPLATES.getOrDefault(normalizedCity, List.of());
            for (String regional : regionalTemplates) {
                if (results.size() >= REQUIRED_SUGGESTIONS) {
                    break;
                }
                addIfValid(results, seenNormalized, renderTemplate(regional, safePeerName, safeCity), "ACOLHIMENTO_SERGIPE", null);
            }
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
                addIfValid(results, seenNormalized, renderTemplate(generic, safePeerName, safeCity), "ACOLHIMENTO_SERGIPE", null);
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

    private String renderTemplate(String template, String safePeerName, String safeCity) {
        if (template == null) {
            return "";
        }
        return enforceMaxWords(
                template.replace("{nome_b}", safePeerName)
                        .replace("{cidade}", safeCity)
        );
    }

    static String sanitizeCityName(String rawCity) {
        if (rawCity == null || rawCity.isBlank()) {
            return "Sergipe";
        }
        String clean = rawCity.replaceAll("[^\\p{L}\\s'-]", "").replaceAll("\\s+", " ").trim();
        return clean.isBlank() ? "Sergipe" : clean;
    }

    private static String normalizeKey(String value) {
        if (value == null || value.isBlank()) {
            return "";
        }
        String decomposed = Normalizer.normalize(value.trim(), Normalizer.Form.NFD);
        return DIACRITICS.matcher(decomposed).replaceAll("").toLowerCase(Locale.ROOT);
    }

    private static boolean isAracajuContext(String normalizedCity) {
        return normalizedCity.isBlank()
                || "aracaju".equals(normalizedCity)
                || "sergipe".equals(normalizedCity);
    }

    private static boolean isAracajuSpecific(String text) {
        String normalized = normalizeKey(text);
        for (String marker : ARACAJU_ONLY_MARKERS) {
            if (normalized.contains(marker)) {
                return true;
            }
        }
        return false;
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
