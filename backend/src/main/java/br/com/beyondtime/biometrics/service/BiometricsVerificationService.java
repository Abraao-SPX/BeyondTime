package br.com.beyondtime.biometrics.service;

import br.com.beyondtime.auth.repository.AuthSessionRepository;
import br.com.beyondtime.biometrics.domain.VerificationAttempt;
import br.com.beyondtime.biometrics.domain.VerificationStatus;
import br.com.beyondtime.biometrics.domain.VerificationType;
import br.com.beyondtime.biometrics.dto.VerifyBiometricsRequest;
import br.com.beyondtime.biometrics.dto.VerifyBiometricsResponse;
import br.com.beyondtime.biometrics.repository.VerificationAttemptRepository;
import br.com.beyondtime.chat.repository.UsedBiometricUnlockJtiRepository;
import br.com.beyondtime.profile.domain.Profile;
import br.com.beyondtime.profile.repository.ProfileRepository;
import br.com.beyondtime.shared.exception.BusinessException;
import br.com.beyondtime.shared.exception.ResourceNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.util.UUID;

@Service
public class BiometricsVerificationService {

    private static final Logger log = LoggerFactory.getLogger(BiometricsVerificationService.class);

    private final BiometricTokenValidator tokenValidator;
    private final ProfileRepository profileRepository;
    private final VerificationAttemptRepository verificationAttemptRepository;
    private final UsedBiometricUnlockJtiRepository usedBiometricUnlockJtiRepository;
    private final AuthSessionRepository authSessionRepository;

    public BiometricsVerificationService(
            BiometricTokenValidator tokenValidator,
            ProfileRepository profileRepository,
            VerificationAttemptRepository verificationAttemptRepository,
            UsedBiometricUnlockJtiRepository usedBiometricUnlockJtiRepository,
            AuthSessionRepository authSessionRepository) {
        this.tokenValidator = tokenValidator;
        this.profileRepository = profileRepository;
        this.verificationAttemptRepository = verificationAttemptRepository;
        this.usedBiometricUnlockJtiRepository = usedBiometricUnlockJtiRepository;
        this.authSessionRepository = authSessionRepository;
    }

    @Transactional
    public VerifyBiometricsResponse verifyAndGrantBadge(UUID authenticatedUserId, VerifyBiometricsRequest request) {
        return verifyAndGrantBadge(authenticatedUserId, null, request);
    }

    @Transactional
    public VerifyBiometricsResponse verifyAndGrantBadge(
            UUID authenticatedUserId,
            UUID authSessionId,
            VerifyBiometricsRequest request) {
        if (authenticatedUserId == null) {
            throw new BusinessException("UNAUTHENTICATED", "Usuário não autenticado.", HttpStatus.UNAUTHORIZED);
        }

        // 1. Valida o token gerado pelo microserviço Python de reconhecimento facial
        BiometricTokenValidator.BiometricClaims claims = tokenValidator.validateAndParse(request.biometricToken());

        // 2. Confirma se o subject do token corresponde ao usuário autenticado (ou ao seu alias UUID)
        UUID claimedUserId;
        try {
            claimedUserId = UUID.fromString(claims.sub());
        } catch (IllegalArgumentException e) {
            log.warn("Subject do token biométrico não é UUID padrão: {}", claims.sub());
            // Se o sub não for UUID, mas igual a string do id autenticado
            if (!claims.sub().equalsIgnoreCase(authenticatedUserId.toString())) {
                throw new BusinessException(
                        "BIOMETRIC_IDENTITY_MISMATCH",
                        "O token biométrico apresentado não pertence ao usuário autenticado.",
                        HttpStatus.FORBIDDEN
                );
            }
            claimedUserId = authenticatedUserId;
        }

        if (!authenticatedUserId.equals(claimedUserId)) {
            throw new BusinessException(
                    "BIOMETRIC_IDENTITY_MISMATCH",
                    "O token biométrico apresentado pertence a outro usuário.",
                    HttpStatus.FORBIDDEN
            );
        }

        // 3. Busca o perfil do usuário
        Profile profile = profileRepository.findByUserId(authenticatedUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Perfil do usuário", authenticatedUserId));

        // 4. Proteção anti-replay (incluindo anti-replay cruzado com cofre E2EE — SEC-MED-02): impede reutilização do mesmo token biométrico (jti único)
        String jwtIdentifier = claims.jti().trim();
        if (verificationAttemptRepository.existsByBiometricServiceJwtId(jwtIdentifier)
                || usedBiometricUnlockJtiRepository.existsById(jwtIdentifier)) {
            throw new BusinessException(
                    "BIOMETRIC_TOKEN_REPLAY",
                    "Este token de verificação facial já foi utilizado. Realize uma nova captura.",
                    HttpStatus.CONFLICT
            );
        }

        // 5. Converte a distância euclidiana/cosseno para persistência
        BigDecimal distance = null;
        if (claims.distance() != null) {
            distance = BigDecimal.valueOf(claims.distance()).setScale(4, RoundingMode.HALF_UP);
        }

        // 6. Registra a tentativa de verificação para fins de auditoria (RF11 / LGPD)
        VerificationAttempt attempt = new VerificationAttempt(
                authenticatedUserId,
                VerificationType.FACIAL_LIVENESS_YUNET_SFACE,
                VerificationStatus.VERIFIED,
                true,
                distance,
                jwtIdentifier
        );
        VerificationAttempt savedAttempt = verificationAttemptRepository.save(attempt);

        // 7. Concede o Selo de Verificado 50+ e atualiza status do perfil no PostgreSQL
        profile.grantVerifiedBadge50Plus();
        profileRepository.save(profile);

        // 8. RF-11: Grava a aprovação biométrica diretamente na sessão de login atual (auth_sessions)
        if (authSessionId != null && authSessionRepository != null) {
            authSessionRepository.findByIdAndUserId(authSessionId, authenticatedUserId).ifPresent(authSession -> {
                authSession.markBiometricVerified(savedAttempt.getId(), OffsetDateTime.now());
                authSessionRepository.save(authSession);
            });
        }

        log.info("Selo de Verificado 50+ concedido com sucesso para o usuário {} (perfil {})", authenticatedUserId, profile.getId());

        return new VerifyBiometricsResponse(
                true,
                "Selo de Verificado 50+ concedido com sucesso após prova de vida e validação facial.",
                profile.getId(),
                authenticatedUserId,
                profile.isVerifiedBadge50plus(),
                VerificationStatus.valueOf(profile.getVerificationStatus()),
                profile.getVerifiedAt(),
                distance,
                true
        );
    }
}
