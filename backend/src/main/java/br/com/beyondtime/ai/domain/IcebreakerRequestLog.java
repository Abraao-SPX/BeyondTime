package br.com.beyondtime.ai.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "icebreaker_requests_log")
public class IcebreakerRequestLog {

    @Id
    private UUID id;

    @Column(name = "conversation_id", nullable = false)
    private UUID conversationId;

    @Column(name = "requested_by_user_id", nullable = false)
    private UUID requestedByUserId;

    @Column(name = "source", nullable = false, length = 30)
    private String source;

    @Column(name = "provider_model", nullable = false, length = 60)
    private String providerModel;

    @Column(name = "response_latency_ms", nullable = false)
    private int responseLatencyMs;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    protected IcebreakerRequestLog() {
    }

    public IcebreakerRequestLog(
            UUID conversationId,
            UUID requestedByUserId,
            String source,
            String providerModel,
            int responseLatencyMs) {
        this.id = UUID.randomUUID();
        this.conversationId = conversationId;
        this.requestedByUserId = requestedByUserId;
        this.source = source;
        this.providerModel = providerModel;
        this.responseLatencyMs = Math.max(0, responseLatencyMs);
        this.createdAt = OffsetDateTime.now();
    }

    @PrePersist
    void onCreate() {
        if (this.id == null) {
            this.id = UUID.randomUUID();
        }
        if (this.createdAt == null) {
            this.createdAt = OffsetDateTime.now();
        }
    }

    public UUID getId() {
        return id;
    }

    public UUID getConversationId() {
        return conversationId;
    }

    public UUID getRequestedByUserId() {
        return requestedByUserId;
    }

    public String getSource() {
        return source;
    }

    public String getProviderModel() {
        return providerModel;
    }

    public int getResponseLatencyMs() {
        return responseLatencyMs;
    }

    public OffsetDateTime getCreatedAt() {
        return createdAt;
    }
}
