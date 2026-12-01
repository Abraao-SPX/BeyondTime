package br.com.beyondtime.shared.security;

import br.com.beyondtime.auth.domain.AuthSession;
import br.com.beyondtime.auth.domain.User;
import br.com.beyondtime.auth.repository.AuthSessionRepository;
import br.com.beyondtime.auth.repository.UserRepository;
import br.com.beyondtime.profile.domain.Profile;
import br.com.beyondtime.profile.repository.ProfileHobbyRepository;
import br.com.beyondtime.profile.repository.ProfileIntentRepository;
import br.com.beyondtime.profile.repository.ProfileRepository;
import br.com.beyondtime.shared.util.AgeValidator;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * RF-02, RF-03, RF-11 — Avaliação centralizada e auditável no banco de dados (PostgreSQL)
 * de todos os requisitos obrigatórios para liberar acesso às funcionalidades core do BeyondTime:
 *  1. Conta ativa com idade >= 50 anos (RF-02)
 *  2. Perfil completo salvo em `profiles` com cidade em Sergipe (RF-02)
 *  3. Entre 3 e 10 hobbies persistidos em `profile_hobbies` (RF-03)
 *  4. Biometria facial cadastrada e Selo de Verificado 50+ ativo em `profiles` (RF-11)
 *  5. Sessão de login atual validada biometricamente em `auth_sessions.biometric_verified_at` (RF-11)
 */
@Service
public class MandatoryAccountComplianceService {

    public static final String CODE_AGE_REQUIREMENT_NOT_MET = "AGE_REQUIREMENT_NOT_MET";
    public static final String CODE_PROFILE_INCOMPLETE = "PROFILE_INCOMPLETE";
    public static final String CODE_HOBBIES_REQUIREMENT_NOT_MET = "HOBBIES_REQUIREMENT_NOT_MET";
    public static final String CODE_BIOMETRIC_ENROLLMENT_REQUIRED = "BIOMETRIC_ENROLLMENT_REQUIRED";
    public static final String CODE_BIOMETRIC_SESSION_VERIFICATION_REQUIRED = "BIOMETRIC_SESSION_VERIFICATION_REQUIRED";

    private static final int MIN_HOBBIES = 3;
    private static final int MAX_HOBBIES = 10;

    private final UserRepository userRepository;
    private final ProfileRepository profileRepository;
    private final ProfileHobbyRepository profileHobbyRepository;
    private final ProfileIntentRepository profileIntentRepository;
    private final AuthSessionRepository authSessionRepository;

    public MandatoryAccountComplianceService(
            UserRepository userRepository,
            ProfileRepository profileRepository,
            ProfileHobbyRepository profileHobbyRepository,
            ProfileIntentRepository profileIntentRepository,
            AuthSessionRepository authSessionRepository) {
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.profileHobbyRepository = profileHobbyRepository;
        this.profileIntentRepository = profileIntentRepository;
        this.authSessionRepository = authSessionRepository;
    }

    @Transactional(readOnly = true)
    public ComplianceReport evaluate(AuthenticatedUser authenticatedUser) {
        if (authenticatedUser == null || authenticatedUser.userId() == null) {
            return ComplianceReport.unauthenticated();
        }
        return evaluate(authenticatedUser.userId(), authenticatedUser.sessionId());
    }

    @Transactional(readOnly = true)
    public ComplianceReport evaluate(UUID userId, UUID sessionId) {
        List<String> missing = new ArrayList<>();

        Optional<User> userOpt = userRepository.findById(userId);
        if (userOpt.isEmpty() || !userOpt.get().isActive()) {
            missing.add("ACCOUNT_NOT_ACTIVE");
            return new ComplianceReport(
                    false, false, 0, false, false, false, false,
                    List.copyOf(missing),
                    "ACCOUNT_NOT_ACTIVE",
                    "Esta conta não está ativa para acessar o BeyondTime."
            );
        }

        User user = userOpt.get();
        boolean ageEligible = user.getBirthDate() != null
                && AgeValidator.calculateAge(user.getBirthDate()) >= AgeValidator.MINIMUM_AGE_BEYONDTIME;
        if (!ageEligible) {
            missing.add(CODE_AGE_REQUIREMENT_NOT_MET);
        }

        Optional<Profile> profileOpt = profileRepository.findByUserId(userId);
        boolean profileCompleted = false;
        int hobbiesCount = 0;
        boolean hobbiesRequirementMet = false;
        boolean biometricEnrolled = false;

        if (profileOpt.isEmpty()) {
            missing.add(CODE_PROFILE_INCOMPLETE);
            missing.add(CODE_HOBBIES_REQUIREMENT_NOT_MET);
            missing.add(CODE_BIOMETRIC_ENROLLMENT_REQUIRED);
        } else {
            Profile profile = profileOpt.get();
            boolean hasNamesAndCity = profile.getDisplayName() != null && profile.getDisplayName().trim().length() >= 2
                    && profile.getFirstName() != null && !profile.getFirstName().isBlank()
                    && profile.getCityId() != null;
            boolean hasIntent = !profileIntentRepository.findIntentIdsByProfileId(profile.getId()).isEmpty();
            profileCompleted = hasNamesAndCity && hasIntent;
            if (!profileCompleted) {
                missing.add(CODE_PROFILE_INCOMPLETE);
            }

            hobbiesCount = profileHobbyRepository.findHobbyIdsByProfileId(profile.getId()).size();
            hobbiesRequirementMet = hobbiesCount >= MIN_HOBBIES && hobbiesCount <= MAX_HOBBIES;
            if (!hobbiesRequirementMet) {
                missing.add(CODE_HOBBIES_REQUIREMENT_NOT_MET);
            }

            biometricEnrolled = profile.isVerifiedBadge50plus()
                    && "VERIFIED".equalsIgnoreCase(profile.getVerificationStatus())
                    && profile.getVerifiedAt() != null;
            if (!biometricEnrolled) {
                missing.add(CODE_BIOMETRIC_ENROLLMENT_REQUIRED);
            }
        }

        boolean biometricSessionVerified = false;
        if (sessionId != null) {
            OffsetDateTime now = OffsetDateTime.now();
            Optional<AuthSession> sessionOpt = authSessionRepository.findByIdAndUserId(sessionId, userId);
            if (sessionOpt.isPresent()) {
                AuthSession authSession = sessionOpt.get();
                biometricSessionVerified = authSession.isActiveAt(now) && authSession.isBiometricallyVerified();
            }
        }
        if (!biometricSessionVerified) {
            missing.add(CODE_BIOMETRIC_SESSION_VERIFICATION_REQUIRED);
        }

        boolean compliant = missing.isEmpty();
        String primaryCode = compliant ? null : missing.get(0);
        String primaryMessage = compliant ? null : resolveFriendlyMessage(primaryCode);

        return new ComplianceReport(
                ageEligible,
                profileCompleted,
                hobbiesCount,
                hobbiesRequirementMet,
                biometricEnrolled,
                biometricSessionVerified,
                compliant,
                List.copyOf(missing),
                primaryCode,
                primaryMessage
        );
    }

    @Transactional(readOnly = true)
    public boolean isCompliant(AuthenticatedUser authenticatedUser) {
        return evaluate(authenticatedUser).mandatoryComplianceMet();
    }

    private String resolveFriendlyMessage(String code) {
        if (code == null) {
            return null;
        }
        return switch (code) {
            case CODE_AGE_REQUIREMENT_NOT_MET ->
                    "O BeyondTime é exclusivo para pessoas com 50 anos ou mais (RF-02).";
            case CODE_PROFILE_INCOMPLETE ->
                    "Complete o cadastro obrigatório do seu perfil (nome, cidade em Sergipe e objetivo) antes de continuar (RF-02).";
            case CODE_HOBBIES_REQUIREMENT_NOT_MET ->
                    "Selecione entre 3 e 10 hobbies obrigatórios no seu perfil antes de continuar (RF-03).";
            case CODE_BIOMETRIC_ENROLLMENT_REQUIRED ->
                    "Conclua o cadastro biométrico facial obrigatório para ativar seu Selo de Verificado 50+ (RF-11).";
            case CODE_BIOMETRIC_SESSION_VERIFICATION_REQUIRED ->
                    "Por segurança, confirme sua identidade com reconhecimento facial neste login para continuar (RF-11).";
            default ->
                    "Conclua as etapas obrigatórias da sua conta antes de acessar este recurso.";
        };
    }

    public record ComplianceReport(
            boolean ageEligible,
            boolean profileCompleted,
            int hobbiesCount,
            boolean hobbiesRequirementMet,
            boolean biometricEnrolled,
            boolean biometricSessionVerified,
            boolean mandatoryComplianceMet,
            List<String> missingRequirements,
            String primaryBlockingCode,
            String primaryBlockingMessage
    ) {
        static ComplianceReport unauthenticated() {
            return new ComplianceReport(
                    false, false, 0, false, false, false, false,
                    List.of("UNAUTHORIZED"),
                    "UNAUTHORIZED",
                    "Autenticação necessária."
            );
        }
    }
}
