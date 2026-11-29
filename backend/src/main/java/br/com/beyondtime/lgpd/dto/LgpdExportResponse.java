package br.com.beyondtime.lgpd.dto;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * RF13 — Estrutura oficial de exportação de dados pessoais do titular em JSON (LGPD Art. 18).
 * Exclui terminantemente segredos (hash de senha, tokens, chaves privadas) e PII de terceiros.
 */
public record LgpdExportResponse(
        String schemaVersion,
        OffsetDateTime exportedAt,
        String controller,
        String legalBasis,
        AccountSection account,
        ProfileSection profile,
        SecurityAndPrivacySection securityAndPrivacy,
        List<String> privacyNotes
) {

    public record AccountSection(
            UUID userId,
            String email,
            String phone,
            LocalDate birthDate,
            String role,
            String status,
            List<String> oauthProviders,
            OffsetDateTime createdAt,
            OffsetDateTime updatedAt
    ) {
    }

    public record ProfileSection(
            UUID profileId,
            String displayName,
            String firstName,
            String bio,
            String city,
            List<String> hobbies,
            List<String> intents,
            String verificationStatus,
            boolean verifiedBadge50plus,
            OffsetDateTime verifiedAt,
            boolean hasAvatarPhoto
    ) {
    }

    public record ModerationReportSummary(
            String auditTicketCode,
            String reasonCode,
            String status,
            boolean preventiveFreezeApplied,
            OffsetDateTime createdAt
    ) {
    }

    public record VerificationAttemptSummary(
            String verificationType,
            String status,
            Boolean livenessPassed,
            OffsetDateTime createdAt
    ) {
    }

    public record LgpdRequestSummary(
            UUID requestId,
            String requestType,
            String status,
            OffsetDateTime createdAt,
            OffsetDateTime completedAt
    ) {
    }

    public record SecurityAndPrivacySection(
            int activeMatchesCount,
            int blockedContactsCount,
            List<OffsetDateTime> blockedContactDates,
            List<ModerationReportSummary> moderationReportsFiled,
            List<VerificationAttemptSummary> verificationAttempts,
            int icebreakerRequestsCount,
            boolean hasE2eeChatKeyRegistered,
            List<LgpdRequestSummary> lgpdRequestsHistory
    ) {
    }
}
