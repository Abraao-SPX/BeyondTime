package br.com.beyondtime.ai.controller;

import br.com.beyondtime.ai.dto.IcebreakerRequest;
import br.com.beyondtime.ai.dto.IcebreakerResponse;
import br.com.beyondtime.ai.service.BeyondAssistantService;
import br.com.beyondtime.shared.exception.BusinessException;
import br.com.beyondtime.shared.security.AuthenticatedUser;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Deque;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * RF10 — Endpoint oficial do Assistente Virtual Quebra-Gelo (BeyondAssistant).
 */
@RestController
@RequestMapping("/api/v1/ai")
public class BeyondAssistantController {

    private static final long WINDOW_MILLIS = 60_000L;
    private static final int MAX_BUCKETS = 10_000;
    private static final int CLEANUP_MASK = 255;

    private final BeyondAssistantService beyondAssistantService;
    private final int maxRequestsPerMinute;
    private final Map<UUID, Deque<Long>> requestTimestampsByUser = new ConcurrentHashMap<>();
    private final AtomicInteger requestCounter = new AtomicInteger(0);

    @Autowired
    public BeyondAssistantController(
            BeyondAssistantService beyondAssistantService,
            @Value("${beyondtime.ai.rate-limit-per-minute:20}") int maxRequestsPerMinute) {
        this.beyondAssistantService = beyondAssistantService;
        this.maxRequestsPerMinute = Math.max(1, maxRequestsPerMinute);
    }

    @PostMapping("/icebreaker")
    public ResponseEntity<IcebreakerResponse> suggestIcebreakers(
            @AuthenticationPrincipal AuthenticatedUser currentUser,
            @RequestBody(required = false) IcebreakerRequest request) {
        if (currentUser == null) {
            throw new BusinessException("UNAUTHORIZED", "Autenticação necessária.", HttpStatus.UNAUTHORIZED);
        }
        enforceRateLimit(currentUser.userId());
        IcebreakerResponse response = beyondAssistantService.generateIcebreakers(currentUser.userId(), request);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(response);
    }

    private void enforceRateLimit(UUID userId) {
        long now = System.currentTimeMillis();
        long cutoff = now - WINDOW_MILLIS;

        if ((requestCounter.incrementAndGet() & CLEANUP_MASK) == 0 || requestTimestampsByUser.size() > MAX_BUCKETS) {
            evictInactiveBuckets(cutoff);
        }

        AtomicBoolean limited = new AtomicBoolean(false);

        requestTimestampsByUser.compute(userId, (key, existing) -> {
            Deque<Long> deque = existing != null ? existing : new ConcurrentLinkedDeque<>();
            while (true) {
                Long head = deque.peekFirst();
                if (head == null || head > cutoff) break;
                deque.pollFirst();
            }
            if (deque.size() >= maxRequestsPerMinute) {
                limited.set(true);
            } else {
                deque.addLast(now);
            }
            return deque.isEmpty() ? null : deque;
        });

        if (limited.get()) {
            throw new BusinessException(
                    "AI_RATE_LIMITED",
                    "Muitas solicitações de sugestões em sequência. Aguarde um instante.",
                    HttpStatus.TOO_MANY_REQUESTS
            );
        }
    }

    void evictInactiveBuckets(long cutoffMillis) {
        for (UUID key : requestTimestampsByUser.keySet()) {
            requestTimestampsByUser.computeIfPresent(key, (k, queue) -> {
                while (true) {
                    Long head = queue.peekFirst();
                    if (head == null || head > cutoffMillis) break;
                    queue.pollFirst();
                }
                return queue.isEmpty() ? null : queue;
            });
        }
    }

    int getTrackedBucketCount() {
        return requestTimestampsByUser.size();
    }
}
