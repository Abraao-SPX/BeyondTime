package br.com.beyondtime.lgpd.service;

import br.com.beyondtime.ai.repository.IcebreakerRequestLogRepository;
import br.com.beyondtime.auth.domain.LgpdDataRequest;
import br.com.beyondtime.auth.domain.User;
import br.com.beyondtime.auth.domain.UserOAuthAccount;
import br.com.beyondtime.auth.repository.LgpdDataRequestRepository;
import br.com.beyondtime.auth.repository.UserOAuthAccountRepository;
import br.com.beyondtime.auth.repository.UserRepository;
import br.com.beyondtime.biometrics.repository.VerificationAttemptRepository;
import br.com.beyondtime.chat.domain.ChatUserBlock;
import br.com.beyondtime.chat.repository.ChatMatchRepository;
import br.com.beyondtime.chat.repository.ChatUserBlockRepository;
import br.com.beyondtime.chat.repository.UserChatKeyRepository;
import br.com.beyondtime.lgpd.dto.LgpdExportResponse;
import br.com.beyondtime.location.domain.City;
import br.com.beyondtime.location.repository.CityRepository;
import br.com.beyondtime.moderation.repository.ModerationReportRepository;
import br.com.beyondtime.profile.domain.ConnectionIntent;
import br.com.beyondtime.profile.domain.Hobby;
import br.com.beyondtime.profile.domain.Profile;
import br.com.beyondtime.profile.repository.ConnectionIntentRepository;
import br.com.beyondtime.profile.repository.HobbyRepository;
import br.com.beyondtime.profile.repository.ProfileHobbyRepository;
import br.com.beyondtime.profile.repository.ProfileIntentRepository;
import br.com.beyondtime.profile.repository.ProfilePhotoRepository;
import br.com.beyondtime.profile.repository.ProfileRepository;
import br.com.beyondtime.shared.exception.ResourceNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * RF13 — Serviço de Portal de Privacidade LGPD (Visualização e Exportação JSON).
 */
@Service
public class LgpdExportService {

    private static final String SCHEMA_VERSION = "1.0";
    private static final String CONTROLLER = "BeyondTime — Plataforma Silver Economy (50+) — UNINASSAU Aracaju";
    private static final String LEGAL_BASIS = "Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — Art. 18, incisos II e V)";

    private final UserRepository userRepository;
    private final UserOAuthAccountRepository userOAuthAccountRepository;
    private final LgpdDataRequestRepository lgpdDataRequestRepository;
    private final ProfileRepository profileRepository;
    private final ProfileHobbyRepository profileHobbyRepository;
    private final HobbyRepository hobbyRepository;
    private final ProfileIntentRepository profileIntentRepository;
    private final ConnectionIntentRepository connectionIntentRepository;
    private final ProfilePhotoRepository profilePhotoRepository;
    private final CityRepository cityRepository;
    private final ChatMatchRepository chatMatchRepository;
    private final ChatUserBlockRepository chatUserBlockRepository;
    private final UserChatKeyRepository userChatKeyRepository;
    private final ModerationReportRepository moderationReportRepository;
    private final VerificationAttemptRepository verificationAttemptRepository;
    private final IcebreakerRequestLogRepository icebreakerRequestLogRepository;

    public LgpdExportService(
            UserRepository userRepository,
            UserOAuthAccountRepository userOAuthAccountRepository,
            LgpdDataRequestRepository lgpdDataRequestRepository,
            ProfileRepository profileRepository,
            ProfileHobbyRepository profileHobbyRepository,
            HobbyRepository hobbyRepository,
            ProfileIntentRepository profileIntentRepository,
            ConnectionIntentRepository connectionIntentRepository,
            ProfilePhotoRepository profilePhotoRepository,
            CityRepository cityRepository,
            ChatMatchRepository chatMatchRepository,
            ChatUserBlockRepository chatUserBlockRepository,
            UserChatKeyRepository userChatKeyRepository,
            ModerationReportRepository moderationReportRepository,
            VerificationAttemptRepository verificationAttemptRepository,
            IcebreakerRequestLogRepository icebreakerRequestLogRepository) {
        this.userRepository = userRepository;
        this.userOAuthAccountRepository = userOAuthAccountRepository;
        this.lgpdDataRequestRepository = lgpdDataRequestRepository;
        this.profileRepository = profileRepository;
        this.profileHobbyRepository = profileHobbyRepository;
        this.hobbyRepository = hobbyRepository;
        this.profileIntentRepository = profileIntentRepository;
        this.connectionIntentRepository = connectionIntentRepository;
        this.profilePhotoRepository = profilePhotoRepository;
        this.cityRepository = cityRepository;
        this.chatMatchRepository = chatMatchRepository;
        this.chatUserBlockRepository = chatUserBlockRepository;
        this.userChatKeyRepository = userChatKeyRepository;
        this.moderationReportRepository = moderationReportRepository;
        this.verificationAttemptRepository = verificationAttemptRepository;
        this.icebreakerRequestLogRepository = icebreakerRequestLogRepository;
    }

    @Transactional
    public LgpdExportResponse exportUserData(UUID currentUserId) {
        OffsetDateTime now = OffsetDateTime.now();

        User user = userRepository.findById(currentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Usuário", currentUserId));

        // Registra trilha auditável de exportação LGPD (Art. 18 / RF13)
        lgpdDataRequestRepository.save(LgpdDataRequest.createCompletedJsonExport(currentUserId, now));

        List<String> oauthProviders = userOAuthAccountRepository.findAllByUserId(currentUserId).stream()
                .map(UserOAuthAccount::getProvider)
                .map(Enum::name)
                .distinct()
                .toList();

        LgpdExportResponse.AccountSection accountSection = new LgpdExportResponse.AccountSection(
                user.getId(),
                user.getEmail(),
                user.getPhone(),
                user.getBirthDate(),
                user.getRole().name(),
                user.getStatus().name(),
                oauthProviders,
                user.getCreatedAt(),
                user.getUpdatedAt()
        );

        LgpdExportResponse.ProfileSection profileSection = profileRepository.findByUserId(currentUserId)
                .map(this::buildProfileSection)
                .orElse(null);

        int activeMatchesCount = chatMatchRepository.findActiveMatchesForUser(currentUserId).size();
        List<ChatUserBlock> blocks = chatUserBlockRepository.findByBlockerUserIdOrderByCreatedAtDesc(currentUserId);
        List<OffsetDateTime> blockedDates = blocks.stream()
                .map(ChatUserBlock::getCreatedAt)
                .toList();

        List<LgpdExportResponse.ModerationReportSummary> reports = moderationReportRepository
                .findByReporterUserIdOrderByCreatedAtDesc(currentUserId)
                .stream()
                .map(r -> new LgpdExportResponse.ModerationReportSummary(
                        r.getAuditTicketCode(),
                        r.getReasonCode(),
                        r.getStatus(),
                        r.isPreventiveFreezeApplied(),
                        r.getCreatedAt()
                ))
                .toList();

        List<LgpdExportResponse.VerificationAttemptSummary> verifications = verificationAttemptRepository
                .findByUserIdOrderByCreatedAtDesc(currentUserId)
                .stream()
                .map(v -> new LgpdExportResponse.VerificationAttemptSummary(
                        v.getVerificationType() != null ? v.getVerificationType().name() : null,
                        v.getStatus() != null ? v.getStatus().name() : null,
                        v.getLivenessPassed(),
                        v.getCreatedAt()
                ))
                .toList();

        int icebreakerRequestsCount = icebreakerRequestLogRepository
                .findByRequestedByUserIdOrderByCreatedAtDesc(currentUserId)
                .size();

        boolean hasE2eeKey = userChatKeyRepository.existsById(currentUserId);

        List<LgpdExportResponse.LgpdRequestSummary> lgpdHistory = lgpdDataRequestRepository
                .findByUserIdOrderByCreatedAtDesc(currentUserId)
                .stream()
                .map(req -> new LgpdExportResponse.LgpdRequestSummary(
                        req.getId(),
                        req.getRequestType(),
                        req.getStatus(),
                        req.getCreatedAt(),
                        req.getCompletedAt()
                ))
                .toList();

        LgpdExportResponse.SecurityAndPrivacySection securitySection = new LgpdExportResponse.SecurityAndPrivacySection(
                activeMatchesCount,
                blocks.size(),
                blockedDates,
                reports,
                verifications,
                icebreakerRequestsCount,
                hasE2eeKey,
                lgpdHistory
        );

        List<String> privacyNotes = List.of(
                "Por segurança, hashes de senha, tokens de sessão e chaves privadas nunca são incluídos nesta exportação.",
                "Mensagens do chat utilizam criptografia ponta a ponta (E2EE) e não podem ser lidas em texto claro pelos servidores do BeyondTime.",
                "Vetores biométricos faciais (RF11) são armazenados de forma cifrada (AES-256-GCM) em serviço isolado e removidos automaticamente em caso de exclusão definitiva (RF14).",
                "Para minimizar exposição de terceiros, contatos bloqueados e denúncias incluem apenas metadados e protocolos próprios."
        );

        return new LgpdExportResponse(
                SCHEMA_VERSION,
                now,
                CONTROLLER,
                LEGAL_BASIS,
                accountSection,
                profileSection,
                securitySection,
                privacyNotes
        );
    }

    private LgpdExportResponse.ProfileSection buildProfileSection(Profile profile) {
        String cityName = profile.getCityId() != null
                ? cityRepository.findById(profile.getCityId()).map(City::getName).orElse(null)
                : null;

        List<Integer> hobbyIds = profileHobbyRepository.findHobbyIdsByProfileId(profile.getId());
        List<String> hobbies = hobbyIds.isEmpty()
                ? List.of()
                : hobbyRepository.findAllById(hobbyIds).stream()
                        .map(Hobby::getName)
                        .sorted()
                        .toList();

        List<Short> intentIds = profileIntentRepository.findIntentIdsByProfileId(profile.getId());
        List<String> intents = intentIds.isEmpty()
                ? List.of()
                : connectionIntentRepository.findAllById(intentIds).stream()
                        .map(ConnectionIntent::getLabel)
                        .sorted()
                        .toList();

        boolean hasAvatar = !profilePhotoRepository.findAllByProfileIdOrderByPositionAsc(profile.getId()).isEmpty();

        return new LgpdExportResponse.ProfileSection(
                profile.getId(),
                profile.getDisplayName(),
                profile.getFirstName(),
                profile.getBio(),
                cityName,
                hobbies,
                intents,
                profile.getVerificationStatus(),
                profile.isVerifiedBadge50plus(),
                profile.getVerifiedAt(),
                hasAvatar
        );
    }
}
