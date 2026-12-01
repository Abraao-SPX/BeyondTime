package br.com.beyondtime.auth.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * RF-01 / RF-11: Sessão de autenticação persistida no banco (PostgreSQL).
 * Cada cadastro ou novo login cria uma sessão com biometric_verified_at = NULL,
 * exigindo validação facial obrigatória no servidor antes de liberar o uso do app.
 */
@Entity
@Table(name = "auth_sessions")
public class AuthSession {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "auth_provider", nullable = false, length = 30)
    private String authProvider = "email";

    @Column(name = "biometric_verified_at")
    private OffsetDateTime biometricVerifiedAt;

    @Column(name = "biometric_verification_attempt_id")
    private UUID biometricVerificationAttemptId;

    @Column(name = "revoked_at")
    private OffsetDateTime revokedAt;

    @Column(name = "expires_at", nullable = false)
    private OffsetDateTime expiresAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    protected AuthSession() {
    }

    public AuthSession(User user, String authProvider, OffsetDateTime expiresAt) {
        this.user = user;
        this.authProvider = (authProvider != null && !authProvider.isBlank()) ? authProvider : "email";
        this.expiresAt = expiresAt;
    }

    @PrePersist
    void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = OffsetDateTime.now();
        }
    }

    public UUID getId() {
        return id;
    }

    public User getUser() {
        return user;
    }

    public String getAuthProvider() {
        return authProvider;
    }

    public OffsetDateTime getBiometricVerifiedAt() {
        return biometricVerifiedAt;
    }

    public UUID getBiometricVerificationAttemptId() {
        return biometricVerificationAttemptId;
    }

    public OffsetDateTime getRevokedAt() {
        return revokedAt;
    }

    public OffsetDateTime getExpiresAt() {
        return expiresAt;
    }

    public OffsetDateTime getCreatedAt() {
        return createdAt;
    }

    public boolean isBiometricallyVerified() {
        return this.biometricVerifiedAt != null;
    }

    public boolean isActiveAt(OffsetDateTime now) {
        return this.revokedAt == null && this.expiresAt.isAfter(now);
    }

    public boolean isActive() {
        return isActiveAt(OffsetDateTime.now());
    }

    public void markBiometricVerified(UUID verificationAttemptId, OffsetDateTime verifiedAt) {
        this.biometricVerifiedAt = verifiedAt != null ? verifiedAt : OffsetDateTime.now();
        this.biometricVerificationAttemptId = verificationAttemptId;
    }

    public void extendExpiration(OffsetDateTime newExpiresAt) {
        if (newExpiresAt != null && newExpiresAt.isAfter(this.expiresAt)) {
            this.expiresAt = newExpiresAt;
        }
    }

    public void revoke(OffsetDateTime now) {
        if (this.revokedAt == null) {
            this.revokedAt = now != null ? now : OffsetDateTime.now();
        }
    }
}
