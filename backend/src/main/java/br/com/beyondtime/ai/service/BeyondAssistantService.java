package br.com.beyondtime.ai.service;

import br.com.beyondtime.ai.domain.IcebreakerRequestLog;
import br.com.beyondtime.ai.dto.IcebreakerRequest;
import br.com.beyondtime.ai.dto.IcebreakerResponse;
import br.com.beyondtime.ai.dto.IcebreakerSuggestion;
import br.com.beyondtime.ai.repository.IcebreakerRequestLogRepository;
import br.com.beyondtime.chat.domain.ChatMatch;
import br.com.beyondtime.chat.domain.Conversation;
import br.com.beyondtime.chat.repository.ChatMatchRepository;
import br.com.beyondtime.chat.repository.ChatUserBlockRepository;
import br.com.beyondtime.chat.repository.ConversationRepository;
import br.com.beyondtime.location.domain.City;
import br.com.beyondtime.location.repository.CityRepository;
import br.com.beyondtime.profile.domain.Hobby;
import br.com.beyondtime.profile.domain.Profile;
import br.com.beyondtime.profile.repository.HobbyRepository;
import br.com.beyondtime.profile.repository.ProfileHobbyRepository;
import br.com.beyondtime.profile.repository.ProfileRepository;
import br.com.beyondtime.shared.exception.BusinessException;
import br.com.beyondtime.shared.exception.ResourceNotFoundException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import io.github.resilience4j.timelimiter.TimeLimiter;
import io.github.resilience4j.timelimiter.TimeLimiterConfig;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Collectors;

/**
 * RF10 — Orquestrador do Assistente Virtual Quebra-Gelo (BeyondAssistant).
 * Aplica sanitização estrita LGPD (apenas primeiro nome, hobbies em comum e cidade em Sergipe),
 * Circuit Breaker + TimeLimiter Resilience4j (máximo 2000ms) e fallback local imediato (&lt; 50ms).
 */
@Service
public class BeyondAssistantService {

    public static final String SOURCE_SPRING_AI_LLM = "SPRING_AI_LLM";
    public static final String SOURCE_LOCAL_FALLBACK = "LOCAL_FALLBACK_RESILIENCE4J";
    public static final String LOCAL_MODEL_ID = "local-sergipe-templates-v1";

    private static final Logger log = LoggerFactory.getLogger(BeyondAssistantService.class);

    private final ConversationRepository conversationRepository;
    private final ChatMatchRepository chatMatchRepository;
    private final ChatUserBlockRepository chatUserBlockRepository;
    private final ProfileRepository profileRepository;
    private final ProfileHobbyRepository profileHobbyRepository;
    private final HobbyRepository hobbyRepository;
    private final CityRepository cityRepository;
    private final IcebreakerRequestLogRepository requestLogRepository;
    private final ExternalLlmIcebreakerClient externalLlmClient;
    private final LocalIcebreakerFallbackService localFallbackService;
    private final CircuitBreaker circuitBreaker;
    private final TimeLimiter timeLimiter;
    private final ExecutorService llmExecutor;

    public BeyondAssistantService(
            ConversationRepository conversationRepository,
            ChatMatchRepository chatMatchRepository,
            ChatUserBlockRepository chatUserBlockRepository,
            ProfileRepository profileRepository,
            ProfileHobbyRepository profileHobbyRepository,
            HobbyRepository hobbyRepository,
            CityRepository cityRepository,
            IcebreakerRequestLogRepository requestLogRepository,
            ExternalLlmIcebreakerClient externalLlmClient,
            LocalIcebreakerFallbackService localFallbackService,
            @Value("${beyondtime.ai.timeout-ms:2000}") int timeoutMs) {
        this.conversationRepository = conversationRepository;
        this.chatMatchRepository = chatMatchRepository;
        this.chatUserBlockRepository = chatUserBlockRepository;
        this.profileRepository = profileRepository;
        this.profileHobbyRepository = profileHobbyRepository;
        this.hobbyRepository = hobbyRepository;
        this.cityRepository = cityRepository;
        this.requestLogRepository = requestLogRepository;
        this.externalLlmClient = externalLlmClient;
        this.localFallbackService = localFallbackService;

        int boundedTimeoutMs = Math.max(200, Math.min(timeoutMs, 2000));
        CircuitBreakerConfig cbConfig = CircuitBreakerConfig.custom()
                .failureRateThreshold(50.0f)
                .slidingWindowSize(6)
                .minimumNumberOfCalls(3)
                .waitDurationInOpenState(Duration.ofSeconds(30))
                .permittedNumberOfCallsInHalfOpenState(2)
                .build();
        this.circuitBreaker = CircuitBreaker.of("beyondAssistantIcebreaker", cbConfig);

        TimeLimiterConfig tlConfig = TimeLimiterConfig.custom()
                .timeoutDuration(Duration.ofMillis(boundedTimeoutMs))
                .cancelRunningFuture(true)
                .build();
        this.timeLimiter = TimeLimiter.of("beyondAssistantIcebreaker", tlConfig);
        this.llmExecutor = Executors.newFixedThreadPool(8, runnable -> {
            Thread thread = new Thread(runnable, "beyond-assistant-llm");
            thread.setDaemon(true);
            return thread;
        });
    }

    @PreDestroy
    void shutdownExecutor() {
        llmExecutor.shutdownNow();
    }

    public IcebreakerResponse generateIcebreakers(UUID currentUserId, IcebreakerRequest request) {
        long startedAt = System.nanoTime();
        if (request == null || (request.conversationId() == null && request.targetUserId() == null)) {
            throw new BusinessException(
                    "INVALID_ICEBREAKER_TARGET",
                    "Informe a conversa ou o contato para sugerir mensagens quebra-gelo.",
                    HttpStatus.BAD_REQUEST
            );
        }

        ConversationContext ctx = resolveAuthorizedContext(currentUserId, request);

        Profile myProfile = profileRepository.findByUserId(currentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Perfil", currentUserId));
        Profile peerProfile = profileRepository.findByUserId(ctx.peerUserId())
                .orElseThrow(() -> new ResourceNotFoundException("Perfil", ctx.peerUserId()));

        // Interseção de hobbies (RF03 + RF10)
        Set<Integer> myHobbyIds = new HashSet<>(profileHobbyRepository.findHobbyIdsByProfileId(myProfile.getId()));
        List<Integer> peerHobbyIds = profileHobbyRepository.findHobbyIdsByProfileId(peerProfile.getId());
        List<Integer> sharedHobbyIds = peerHobbyIds.stream()
                .filter(myHobbyIds::contains)
                .distinct()
                .toList();

        Map<Integer, String> hobbyNamesById = sharedHobbyIds.isEmpty()
                ? Map.of()
                : hobbyRepository.findAllById(sharedHobbyIds).stream()
                        .collect(Collectors.toMap(Hobby::getId, Hobby::getName, (a, b) -> a));

        List<String> sharedHobbyNames = new ArrayList<>();
        for (Integer hobbyId : sharedHobbyIds) {
            String name = hobbyNamesById.get(hobbyId);
            if (name != null && !name.isBlank()) {
                sharedHobbyNames.add(name);
            }
        }

        Integer cityId = peerProfile.getCityId() != null ? peerProfile.getCityId() : myProfile.getCityId();
        String cityName = cityId != null
                ? cityRepository.findById(cityId).map(City::getName).orElse("Aracaju")
                : "Aracaju";
        String regionContext = "Sergipe / " + cityName;

        // Sanitização LGPD: apenas primeiro nome
        String safeMyFirstName = LocalIcebreakerFallbackService.sanitizeFirstName(myProfile.getFirstName());
        String safePeerFirstName = LocalIcebreakerFallbackService.sanitizeFirstName(peerProfile.getFirstName());

        List<IcebreakerSuggestion> details;
        String source;
        String providerModel;

        if (externalLlmClient.isConfigured()) {
            try {
                Callable<List<IcebreakerSuggestion>> timedCall = TimeLimiter.decorateFutureSupplier(
                        timeLimiter,
                        () -> CompletableFuture.supplyAsync(
                                () -> externalLlmClient.requestSuggestions(
                                        safeMyFirstName,
                                        safePeerFirstName,
                                        sharedHobbyNames,
                                        regionContext
                                ),
                                llmExecutor
                        )
                );
                Callable<List<IcebreakerSuggestion>> protectedCall =
                        CircuitBreaker.decorateCallable(circuitBreaker, timedCall);
                details = protectedCall.call();
                source = SOURCE_SPRING_AI_LLM;
                providerModel = externalLlmClient.getModel();
            } catch (Exception ex) {
                log.warn("BeyondAssistant LLM falhou ou excedeu timeout (2000ms); acionando LocalIcebreakerFallbackService: {}", ex.getMessage());
                details = localFallbackService.generateLocalSuggestions(
                        safePeerFirstName,
                        sharedHobbyIds,
                        sharedHobbyNames,
                        cityId,
                        cityName
                );
                source = SOURCE_LOCAL_FALLBACK;
                providerModel = LOCAL_MODEL_ID;
            }
        } else {
            details = localFallbackService.generateLocalSuggestions(
                    safePeerFirstName,
                    sharedHobbyIds,
                    sharedHobbyNames,
                    cityId,
                    cityName
            );
            source = SOURCE_LOCAL_FALLBACK;
            providerModel = LOCAL_MODEL_ID;
        }

        long latencyMs = Math.max(0L, (System.nanoTime() - startedAt) / 1_000_000L);

        if (ctx.conversationId() != null) {
            try {
                requestLogRepository.save(new IcebreakerRequestLog(
                        ctx.conversationId(),
                        currentUserId,
                        source,
                        providerModel,
                        (int) Math.min(Integer.MAX_VALUE, latencyMs)
                ));
            } catch (Exception auditEx) {
                log.debug("Não foi possível gravar auditoria de quebra-gelo: {}", auditEx.getMessage());
            }
        }

        List<String> suggestions = details.stream().map(IcebreakerSuggestion::text).toList();
        return new IcebreakerResponse(
                suggestions,
                details,
                List.copyOf(sharedHobbyNames),
                regionContext,
                source,
                providerModel,
                latencyMs
        );
    }

    private ConversationContext resolveAuthorizedContext(UUID currentUserId, IcebreakerRequest request) {
        if (request.conversationId() != null) {
            Conversation conversation = conversationRepository.findById(request.conversationId())
                    .orElseThrow(() -> new ResourceNotFoundException("Conversa", request.conversationId()));
            ChatMatch match = chatMatchRepository.findById(conversation.getMatchId())
                    .orElseThrow(() -> new ResourceNotFoundException("Conexão", conversation.getMatchId()));
            if (!match.involves(currentUserId)) {
                throw new BusinessException(
                        "CONVERSATION_ACCESS_DENIED",
                        "Você não tem permissão para solicitar sugestões nesta conversa.",
                        HttpStatus.FORBIDDEN
                );
            }
            if (!"ACTIVE".equalsIgnoreCase(conversation.getStatus())) {
                throw new BusinessException(
                        "CONVERSATION_NOT_ACTIVE",
                        "Esta conversa está bloqueada ou pausada por segurança.",
                        HttpStatus.FORBIDDEN
                );
            }
            UUID peerUserId = match.getOtherUserId(currentUserId);
            ensureNotBlocked(currentUserId, peerUserId);
            return new ConversationContext(conversation.getId(), peerUserId);
        }

        UUID targetUserId = request.targetUserId();
        if (currentUserId.equals(targetUserId)) {
            throw new BusinessException(
                    "INVALID_ICEBREAKER_TARGET",
                    "Não é possível gerar quebra-gelo para o próprio perfil.",
                    HttpStatus.BAD_REQUEST
            );
        }
        ensureNotBlocked(currentUserId, targetUserId);

        UUID userA = currentUserId.toString().compareTo(targetUserId.toString()) < 0 ? currentUserId : targetUserId;
        UUID userB = currentUserId.toString().compareTo(targetUserId.toString()) < 0 ? targetUserId : currentUserId;
        ChatMatch match = chatMatchRepository.findByPair(userA, userB)
                .filter(m -> "ACTIVE".equalsIgnoreCase(m.getStatus()))
                .orElseThrow(() -> new BusinessException(
                        "MATCH_REQUIRED",
                        "Você precisa ter uma conexão ativa com esta pessoa para usar o BeyondAssistant.",
                        HttpStatus.FORBIDDEN
                ));
        UUID conversationId = conversationRepository.findByMatchId(match.getId())
                .map(Conversation::getId)
                .orElse(null);
        return new ConversationContext(conversationId, targetUserId);
    }

    private void ensureNotBlocked(UUID userA, UUID userB) {
        if (chatUserBlockRepository.existsBlockBetween(userA, userB)) {
            throw new BusinessException(
                    "USER_BLOCKED",
                    "Interação indisponível pois há um bloqueio ativo entre os perfis.",
                    HttpStatus.FORBIDDEN
            );
        }
    }

    private record ConversationContext(UUID conversationId, UUID peerUserId) {
    }
}
