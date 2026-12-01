package br.com.beyondtime.auth.service;

import br.com.beyondtime.auth.domain.OAuthProvider;
import br.com.beyondtime.auth.dto.FirebaseTokenClaims;
import br.com.beyondtime.shared.exception.BusinessException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.jwk.source.JWKSourceBuilder;
import com.nimbusds.jose.proc.JWSKeySelector;
import com.nimbusds.jose.proc.JWSVerificationKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jose.util.DefaultResourceRetriever;
import com.nimbusds.jose.util.ResourceRetriever;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.proc.ConfigurableJWTProcessor;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URL;
import java.util.Date;
import java.util.List;
import java.util.Map;

@Service
public class FirebaseTokenVerifierService {

    private static final Logger log = LoggerFactory.getLogger(FirebaseTokenVerifierService.class);
    private static final String FIREBASE_JWK_URL =
            "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
    private static final long CLOCK_SKEW_MS = 30_000L;
    private static final int MAX_SUBJECT_LENGTH = 128;
    private static final int JWK_CONNECT_TIMEOUT_MS = 3_000;
    private static final int JWK_READ_TIMEOUT_MS = 3_000;
    private static final int JWK_SIZE_LIMIT_BYTES = 512 * 1024;
    private static final long JWK_CACHE_TTL_MS = 21_600_000L;
    private static final long JWK_CACHE_REFRESH_TIMEOUT_MS = 300_000L;
    private static final long JWK_OUTAGE_TOLERANT_TTL_MS = 86_400_000L;

    private final String firebaseProjectId;
    private final ConfigurableJWTProcessor<SecurityContext> jwtProcessor;

    @org.springframework.beans.factory.annotation.Autowired
    public FirebaseTokenVerifierService(
            @Value("${beyondtime.security.firebase.project-id:}") String firebaseProjectId) {
        this(firebaseProjectId, createDefaultJwtProcessor());
    }

    public FirebaseTokenVerifierService(
            String firebaseProjectId,
            ConfigurableJWTProcessor<SecurityContext> jwtProcessor) {
        this.firebaseProjectId = firebaseProjectId != null ? firebaseProjectId.trim() : "";
        this.jwtProcessor = jwtProcessor;
        if (this.firebaseProjectId.isBlank()) {
            log.warn("[FirebaseTokenVerifier] beyondtime.security.firebase.project-id (FIREBASE_PROJECT_ID) não está configurado. O login social (Google/Facebook) responderá HTTP 503 até que o ID do projeto Firebase seja definido.");
        }
    }

    public FirebaseTokenClaims verify(String idToken) {
        if (idToken == null || idToken.isBlank()) {
            throw new BusinessException(
                    "INVALID_FIREBASE_TOKEN",
                    "Token de autenticação social ausente.",
                    HttpStatus.UNAUTHORIZED
            );
        }

        if (firebaseProjectId.isBlank()) {
            log.error("[FirebaseTokenVerifier] beyondtime.security.firebase.project-id não configurado no servidor.");
            throw new BusinessException(
                    "SOCIAL_AUTH_NOT_CONFIGURED",
                    "A autenticação social não está disponível no momento. Entre com e-mail e senha.",
                    HttpStatus.SERVICE_UNAVAILABLE
            );
        }

        try {
            JWTClaimsSet claimsSet = jwtProcessor.process(idToken.trim(), null);

            long nowMs = System.currentTimeMillis();
            Date minValidExpiration = new Date(nowMs - CLOCK_SKEW_MS);
            Date maxValidPastTime = new Date(nowMs + CLOCK_SKEW_MS);

            Date expirationTime = claimsSet.getExpirationTime();
            if (expirationTime == null || expirationTime.before(minValidExpiration)) {
                log.warn("[FirebaseTokenVerifier] idToken expirado. exp={}, minValidExpiration={}", expirationTime, minValidExpiration);
                throw new BusinessException(
                        "INVALID_FIREBASE_TOKEN",
                        "Não foi possível validar sua autenticação social. Tente novamente.",
                        HttpStatus.UNAUTHORIZED
                );
            }

            Date issueTime = claimsSet.getIssueTime();
            if (issueTime == null || issueTime.after(maxValidPastTime)) {
                log.warn("[FirebaseTokenVerifier] Claim 'iat' ausente ou no futuro. iat={}, maxValidPastTime={}", issueTime, maxValidPastTime);
                throw new BusinessException(
                        "INVALID_FIREBASE_TOKEN",
                        "Não foi possível validar sua autenticação social. Tente novamente.",
                        HttpStatus.UNAUTHORIZED
                );
            }

            Date authTime = claimsSet.getDateClaim("auth_time");
            if (authTime == null || authTime.after(maxValidPastTime)) {
                log.warn("[FirebaseTokenVerifier] Claim 'auth_time' ausente ou no futuro. auth_time={}, maxValidPastTime={}", authTime, maxValidPastTime);
                throw new BusinessException(
                        "INVALID_FIREBASE_TOKEN",
                        "Não foi possível validar sua autenticação social. Tente novamente.",
                        HttpStatus.UNAUTHORIZED
                );
            }

            String expectedIssuer = "https://securetoken.google.com/" + firebaseProjectId;
            if (!expectedIssuer.equals(claimsSet.getIssuer())) {
                log.warn("[FirebaseTokenVerifier] Emissor inválido: esperado {}, recebido {}", expectedIssuer, claimsSet.getIssuer());
                throw new BusinessException(
                        "INVALID_FIREBASE_TOKEN",
                        "Não foi possível validar sua autenticação social. Tente novamente.",
                        HttpStatus.UNAUTHORIZED
                );
            }

            List<String> audience = claimsSet.getAudience();
            if (audience == null || audience.size() != 1 || !audience.contains(firebaseProjectId)) {
                log.warn("[FirebaseTokenVerifier] Audiência inválida para o projeto {}: {}", firebaseProjectId, audience);
                throw new BusinessException(
                        "INVALID_FIREBASE_TOKEN",
                        "Não foi possível validar sua autenticação social. Tente novamente.",
                        HttpStatus.UNAUTHORIZED
                );
            }

            String sub = claimsSet.getSubject();
            if (sub == null || sub.isBlank() || sub.trim().length() > MAX_SUBJECT_LENGTH) {
                log.warn("[FirebaseTokenVerifier] Subject (sub) ausente ou inválido no idToken.");
                throw new BusinessException(
                        "INVALID_FIREBASE_TOKEN",
                        "Não foi possível validar sua autenticação social. Tente novamente.",
                        HttpStatus.UNAUTHORIZED
                );
            }

            Map<String, Object> firebaseClaim = claimsSet.getJSONObjectClaim("firebase");
            if (firebaseClaim == null) {
                log.warn("[FirebaseTokenVerifier] Claim 'firebase' ausente no token.");
                throw new BusinessException(
                        "INVALID_FIREBASE_TOKEN",
                        "Não foi possível validar sua autenticação social. Tente novamente.",
                        HttpStatus.UNAUTHORIZED
                );
            }

            Object rawSignInProvider = firebaseClaim.get("sign_in_provider");
            String signInProvider = rawSignInProvider instanceof String s ? s : null;
            OAuthProvider provider;
            if ("google.com".equalsIgnoreCase(signInProvider)) {
                provider = OAuthProvider.GOOGLE;
            } else if ("facebook.com".equalsIgnoreCase(signInProvider)) {
                provider = OAuthProvider.FACEBOOK;
            } else {
                log.warn("[FirebaseTokenVerifier] Provedor social não suportado: {}", signInProvider);
                throw new BusinessException(
                        "INVALID_FIREBASE_TOKEN",
                        "Não foi possível validar sua autenticação social. Tente novamente.",
                        HttpStatus.UNAUTHORIZED
                );
            }

            String email = extractEmail(claimsSet, firebaseClaim);
            if (email == null || email.isBlank()) {
                log.warn("[FirebaseTokenVerifier] E-mail não encontrado no idToken do provedor {}", provider);
                String guidance = provider == OAuthProvider.FACEBOOK
                        ? "Sua conta do Facebook não compartilhou um endereço de e-mail. Tente entrar com Google ou cadastre-se com seu e-mail."
                        : "Sua conta do Google não compartilhou um endereço de e-mail. Verifique as permissões de e-mail da sua conta Google ou cadastre-se com seu e-mail.";
                throw new BusinessException(
                        "SOCIAL_EMAIL_REQUIRED",
                        guidance,
                        HttpStatus.BAD_REQUEST
                );
            }

            Boolean emailVerifiedClaim = claimsSet.getBooleanClaim("email_verified");
            boolean emailVerified = Boolean.TRUE.equals(emailVerifiedClaim);
            String name = claimsSet.getStringClaim("name");

            return new FirebaseTokenClaims(sub.trim(), email.trim(), emailVerified, name, provider);
        } catch (BusinessException be) {
            throw be;
        } catch (Exception ex) {
            log.warn("[FirebaseTokenVerifier] Erro ao validar assinatura do idToken do Firebase: {}", ex.getMessage());
            throw new BusinessException(
                    "INVALID_FIREBASE_TOKEN",
                    "Não foi possível validar sua autenticação social. Tente novamente.",
                    HttpStatus.UNAUTHORIZED
            );
        }
    }

    private static String extractEmail(JWTClaimsSet claimsSet, Map<String, Object> firebaseClaim) throws java.text.ParseException {
        String email = claimsSet.getStringClaim("email");
        if (email != null && !email.isBlank()) {
            return email.trim();
        }
        Object rawIdentities = firebaseClaim.get("identities");
        if (rawIdentities instanceof Map<?, ?> identities) {
            Object rawEmailList = identities.get("email");
            if (rawEmailList instanceof List<?> emailList) {
                for (Object item : emailList) {
                    if (item instanceof String candidate && !candidate.isBlank()) {
                        return candidate.trim();
                    }
                }
            }
        }
        return null;
    }

    private static ConfigurableJWTProcessor<SecurityContext> createDefaultJwtProcessor() {
        try {
            URL jwkUrl = URI.create(FIREBASE_JWK_URL).toURL();
            ResourceRetriever resourceRetriever = new DefaultResourceRetriever(
                    JWK_CONNECT_TIMEOUT_MS,
                    JWK_READ_TIMEOUT_MS,
                    JWK_SIZE_LIMIT_BYTES
            );
            JWKSource<SecurityContext> keySource = JWKSourceBuilder.create(jwkUrl, resourceRetriever)
                    .cache(JWK_CACHE_TTL_MS, JWK_CACHE_REFRESH_TIMEOUT_MS)
                    .retrying(true)
                    .outageTolerant(JWK_OUTAGE_TOLERANT_TTL_MS)
                    .build();
            JWSKeySelector<SecurityContext> keySelector =
                    new JWSVerificationKeySelector<>(JWSAlgorithm.RS256, keySource);
            ConfigurableJWTProcessor<SecurityContext> processor = new DefaultJWTProcessor<>();
            processor.setJWSKeySelector(keySelector);
            return processor;
        } catch (Exception ex) {
            log.error("[FirebaseTokenVerifier] Erro ao inicializar JWKSource do Firebase", ex);
            throw new IllegalStateException("Falha ao inicializar JWKSource do Firebase para verificação de tokens sociais.", ex);
        }
    }
}
