package br.com.beyondtime.lgpd.controller;

import br.com.beyondtime.lgpd.dto.LgpdExportResponse;
import br.com.beyondtime.lgpd.service.LgpdExportService;
import br.com.beyondtime.shared.exception.BusinessException;
import br.com.beyondtime.shared.security.AuthenticatedUser;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.Deque;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * RF13 — Portal de Privacidade LGPD (Visualização e Exportação JSON).
 */
@RestController
@RequestMapping("/api/v1/lgpd")
public class LgpdPrivacyController {

    private static final long WINDOW_MILLIS = 60_000L;
    private static final int MAX_EXPORTS_PER_MINUTE = 10;
    private static final int MAX_BUCKETS = 10_000;
    private static final int CLEANUP_MASK = 255;

    private final LgpdExportService lgpdExportService;
    private final Map<UUID, Deque<Long>> requestTimestampsByUser = new ConcurrentHashMap<>();
    private final AtomicInteger requestCounter = new AtomicInteger(0);

    public LgpdPrivacyController(LgpdExportService lgpdExportService) {
        this.lgpdExportService = lgpdExportService;
    }

    @GetMapping(value = "/export", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<LgpdExportResponse> exportMyData(
            @AuthenticationPrincipal AuthenticatedUser currentUser,
            @RequestParam(name = "download", defaultValue = "false") boolean download) {
        if (currentUser == null) {
            throw new BusinessException("UNAUTHORIZED", "Autenticação necessária.", HttpStatus.UNAUTHORIZED);
        }
        enforceRateLimit(currentUser.userId());

        LgpdExportResponse payload = lgpdExportService.exportUserData(currentUser.userId());
        ResponseEntity.BodyBuilder builder = ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .contentType(MediaType.APPLICATION_JSON);

        if (download) {
            builder.header(
                    HttpHeaders.CONTENT_DISPOSITION,
                    ContentDisposition.attachment()
                            .filename("beyondtime-meus-dados-lgpd.json", StandardCharsets.UTF_8)
                            .build()
                            .toString()
            );
        }

        return builder.body(payload);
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
            if (deque.size() >= MAX_EXPORTS_PER_MINUTE) {
                limited.set(true);
            } else {
                deque.addLast(now);
            }
            return deque.isEmpty() ? null : deque;
        });

        if (limited.get()) {
            throw new BusinessException(
                    "LGPD_EXPORT_RATE_LIMITED",
                    "Muitas exportações em sequência. Aguarde um minuto para tentar novamente.",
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
