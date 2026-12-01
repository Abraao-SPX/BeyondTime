package br.com.beyondtime.auth;

import br.com.beyondtime.auth.domain.OAuthProvider;
import br.com.beyondtime.auth.dto.FirebaseTokenClaims;
import br.com.beyondtime.auth.service.FirebaseTokenVerifierService;
import br.com.beyondtime.shared.exception.BusinessException;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.proc.ConfigurableJWTProcessor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.util.Date;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class FirebaseTokenVerifierServiceTest {

    private static final String PROJECT_ID = "beyindtime";

    @Mock
    private ConfigurableJWTProcessor<SecurityContext> jwtProcessor;

    private FirebaseTokenVerifierService verifierService;

    @BeforeEach
    void setUp() {
        verifierService = new FirebaseTokenVerifierService(PROJECT_ID, jwtProcessor);
    }

    @Test
    void shouldThrowWhenTokenIsBlankOrNull() {
        assertThatThrownBy(() -> verifierService.verify(null))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> {
                    BusinessException be = (BusinessException) ex;
                    assertThat(be.getCode()).isEqualTo("INVALID_FIREBASE_TOKEN");
                    assertThat(be.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);
                });

        assertThatThrownBy(() -> verifierService.verify("   "))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    void shouldThrowWhenProjectIdNotConfigured() {
        FirebaseTokenVerifierService unconfigured = new FirebaseTokenVerifierService("", jwtProcessor);
        assertThatThrownBy(() -> unconfigured.verify("some-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> {
                    BusinessException be = (BusinessException) ex;
                    assertThat(be.getCode()).isEqualTo("SOCIAL_AUTH_NOT_CONFIGURED");
                    assertThat(be.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                });
    }

    @Test
    void shouldThrowWhenTokenIsExpired() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet expiredClaims = new JWTClaimsSet.Builder()
                .subject("firebase-uid-123")
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience(PROJECT_ID)
                .issueTime(new Date((nowSec - 3600) * 1000L))
                .expirationTime(new Date((nowSec - 60) * 1000L))
                .claim("auth_time", nowSec - 3600)
                .claim("email", "expired@beyondtime.com.br")
                .claim("firebase", Map.of("sign_in_provider", "google.com"))
                .build();

        when(jwtProcessor.process(eq("expired-token"), any())).thenReturn(expiredClaims);

        assertThatThrownBy(() -> verifierService.verify("expired-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getCode()).isEqualTo("INVALID_FIREBASE_TOKEN"));
    }

    @Test
    void shouldThrowWhenIssueTimeIsInTheFuture() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet futureIatClaims = new JWTClaimsSet.Builder()
                .subject("firebase-uid-123")
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience(PROJECT_ID)
                .issueTime(new Date((nowSec + 120) * 1000L))
                .expirationTime(new Date((nowSec + 3600) * 1000L))
                .claim("auth_time", nowSec - 10)
                .claim("email", "future-iat@beyondtime.com.br")
                .claim("firebase", Map.of("sign_in_provider", "google.com"))
                .build();

        when(jwtProcessor.process(eq("future-iat-token"), any())).thenReturn(futureIatClaims);

        assertThatThrownBy(() -> verifierService.verify("future-iat-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> {
                    BusinessException be = (BusinessException) ex;
                    assertThat(be.getCode()).isEqualTo("INVALID_FIREBASE_TOKEN");
                    assertThat(be.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);
                });
    }

    @Test
    void shouldThrowWhenAuthTimeIsInTheFuture() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet futureAuthTimeClaims = new JWTClaimsSet.Builder()
                .subject("firebase-uid-123")
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience(PROJECT_ID)
                .issueTime(new Date((nowSec - 10) * 1000L))
                .expirationTime(new Date((nowSec + 3600) * 1000L))
                .claim("auth_time", nowSec + 120)
                .claim("email", "future-auth@beyondtime.com.br")
                .claim("firebase", Map.of("sign_in_provider", "google.com"))
                .build();

        when(jwtProcessor.process(eq("future-auth-token"), any())).thenReturn(futureAuthTimeClaims);

        assertThatThrownBy(() -> verifierService.verify("future-auth-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> {
                    BusinessException be = (BusinessException) ex;
                    assertThat(be.getCode()).isEqualTo("INVALID_FIREBASE_TOKEN");
                    assertThat(be.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);
                });
    }

    @Test
    void shouldThrowWhenIssuerMismatch() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet badIssuerClaims = new JWTClaimsSet.Builder()
                .subject("firebase-uid-123")
                .issuer("https://securetoken.google.com/wrong-project")
                .audience(PROJECT_ID)
                .issueTime(new Date((nowSec - 10) * 1000L))
                .expirationTime(new Date((nowSec + 60) * 1000L))
                .claim("auth_time", nowSec - 10)
                .claim("email", "test@beyondtime.com.br")
                .claim("firebase", Map.of("sign_in_provider", "google.com"))
                .build();

        when(jwtProcessor.process(eq("bad-issuer-token"), any())).thenReturn(badIssuerClaims);

        assertThatThrownBy(() -> verifierService.verify("bad-issuer-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getCode()).isEqualTo("INVALID_FIREBASE_TOKEN"));
    }

    @Test
    void shouldThrowWhenAudienceMismatch() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet badAudienceClaims = new JWTClaimsSet.Builder()
                .subject("firebase-uid-123")
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience("wrong-audience")
                .issueTime(new Date((nowSec - 10) * 1000L))
                .expirationTime(new Date((nowSec + 60) * 1000L))
                .claim("auth_time", nowSec - 10)
                .claim("email", "test@beyondtime.com.br")
                .claim("firebase", Map.of("sign_in_provider", "google.com"))
                .build();

        when(jwtProcessor.process(eq("bad-aud-token"), any())).thenReturn(badAudienceClaims);

        assertThatThrownBy(() -> verifierService.verify("bad-aud-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getCode()).isEqualTo("INVALID_FIREBASE_TOKEN"));
    }

    @Test
    void shouldThrowWhenAudienceHasMultipleValues() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet multiAudienceClaims = new JWTClaimsSet.Builder()
                .subject("firebase-uid-123")
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience(List.of(PROJECT_ID, "other-project"))
                .issueTime(new Date((nowSec - 10) * 1000L))
                .expirationTime(new Date((nowSec + 60) * 1000L))
                .claim("auth_time", nowSec - 10)
                .claim("email", "test@beyondtime.com.br")
                .claim("firebase", Map.of("sign_in_provider", "google.com"))
                .build();

        when(jwtProcessor.process(eq("multi-aud-token"), any())).thenReturn(multiAudienceClaims);

        assertThatThrownBy(() -> verifierService.verify("multi-aud-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getCode()).isEqualTo("INVALID_FIREBASE_TOKEN"));
    }

    @Test
    void shouldThrowWhenSubjectExceeds128Chars() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        String oversizedSub = "a".repeat(129);
        JWTClaimsSet longSubClaims = new JWTClaimsSet.Builder()
                .subject(oversizedSub)
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience(PROJECT_ID)
                .issueTime(new Date((nowSec - 10) * 1000L))
                .expirationTime(new Date((nowSec + 60) * 1000L))
                .claim("auth_time", nowSec - 10)
                .claim("email", "test@beyondtime.com.br")
                .claim("firebase", Map.of("sign_in_provider", "google.com"))
                .build();

        when(jwtProcessor.process(eq("long-sub-token"), any())).thenReturn(longSubClaims);

        assertThatThrownBy(() -> verifierService.verify("long-sub-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getCode()).isEqualTo("INVALID_FIREBASE_TOKEN"));
    }

    @Test
    void shouldThrowWhenProviderUnsupported() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet unsupportedProviderClaims = new JWTClaimsSet.Builder()
                .subject("firebase-uid-123")
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience(PROJECT_ID)
                .issueTime(new Date((nowSec - 10) * 1000L))
                .expirationTime(new Date((nowSec + 60) * 1000L))
                .claim("auth_time", nowSec - 10)
                .claim("email", "test@beyondtime.com.br")
                .claim("firebase", Map.of("sign_in_provider", "twitter.com"))
                .build();

        when(jwtProcessor.process(eq("unsupported-token"), any())).thenReturn(unsupportedProviderClaims);

        assertThatThrownBy(() -> verifierService.verify("unsupported-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> assertThat(((BusinessException) ex).getCode()).isEqualTo("INVALID_FIREBASE_TOKEN"));
    }

    @Test
    void shouldVerifyGoogleTokenSuccessfully() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet googleClaims = new JWTClaimsSet.Builder()
                .subject("google-sub-789")
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience(List.of(PROJECT_ID))
                .issueTime(new Date((nowSec - 10) * 1000L))
                .expirationTime(new Date((nowSec + 60) * 1000L))
                .claim("auth_time", nowSec - 10)
                .claim("email", "maria.silva@beyondtime.com.br")
                .claim("email_verified", true)
                .claim("name", "Maria Silva")
                .claim("firebase", Map.of("sign_in_provider", "google.com"))
                .build();

        when(jwtProcessor.process(eq("valid-google-token"), any())).thenReturn(googleClaims);

        FirebaseTokenClaims claims = verifierService.verify("valid-google-token");

        assertThat(claims.uid()).isEqualTo("google-sub-789");
        assertThat(claims.email()).isEqualTo("maria.silva@beyondtime.com.br");
        assertThat(claims.name()).isEqualTo("Maria Silva");
        assertThat(claims.emailVerified()).isTrue();
        assertThat(claims.provider()).isEqualTo(OAuthProvider.GOOGLE);
    }

    @Test
    void shouldVerifyFacebookTokenSuccessfully() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet facebookClaims = new JWTClaimsSet.Builder()
                .subject("fb-sub-456")
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience(List.of(PROJECT_ID))
                .issueTime(new Date((nowSec - 10) * 1000L))
                .expirationTime(new Date((nowSec + 60) * 1000L))
                .claim("auth_time", nowSec - 10)
                .claim("email", "carlos.fb@beyondtime.com.br")
                .claim("email_verified", true)
                .claim("name", "Carlos FB")
                .claim("firebase", Map.of("sign_in_provider", "facebook.com"))
                .build();

        when(jwtProcessor.process(eq("valid-fb-token"), any())).thenReturn(facebookClaims);

        FirebaseTokenClaims claims = verifierService.verify("valid-fb-token");

        assertThat(claims.uid()).isEqualTo("fb-sub-456");
        assertThat(claims.email()).isEqualTo("carlos.fb@beyondtime.com.br");
        assertThat(claims.provider()).isEqualTo(OAuthProvider.FACEBOOK);
    }

    @Test
    void shouldFallbackToFirebaseIdentitiesEmailWhenTopLevelEmailMissing() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet facebookIdentityEmailClaims = new JWTClaimsSet.Builder()
                .subject("fb-sub-identity-email")
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience(List.of(PROJECT_ID))
                .issueTime(new Date((nowSec - 10) * 1000L))
                .expirationTime(new Date((nowSec + 60) * 1000L))
                .claim("auth_time", nowSec - 10)
                .claim("email_verified", false)
                .claim("name", "Ana Facebook")
                .claim("firebase", Map.of(
                        "sign_in_provider", "facebook.com",
                        "identities", Map.of("email", List.of("ana.fb@beyondtime.com.br"))
                ))
                .build();

        when(jwtProcessor.process(eq("fb-identity-email-token"), any())).thenReturn(facebookIdentityEmailClaims);

        FirebaseTokenClaims claims = verifierService.verify("fb-identity-email-token");

        assertThat(claims.uid()).isEqualTo("fb-sub-identity-email");
        assertThat(claims.email()).isEqualTo("ana.fb@beyondtime.com.br");
        assertThat(claims.emailVerified()).isFalse();
        assertThat(claims.provider()).isEqualTo(OAuthProvider.FACEBOOK);
    }

    @Test
    void shouldThrowSocialEmailRequiredWhenFacebookTokenHasNoEmail() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet noEmailClaims = new JWTClaimsSet.Builder()
                .subject("fb-sub-no-email")
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience(List.of(PROJECT_ID))
                .issueTime(new Date((nowSec - 10) * 1000L))
                .expirationTime(new Date((nowSec + 60) * 1000L))
                .claim("auth_time", nowSec - 10)
                .claim("firebase", Map.of("sign_in_provider", "facebook.com"))
                .build();

        when(jwtProcessor.process(eq("fb-no-email-token"), any())).thenReturn(noEmailClaims);

        assertThatThrownBy(() -> verifierService.verify("fb-no-email-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> {
                    BusinessException be = (BusinessException) ex;
                    assertThat(be.getCode()).isEqualTo("SOCIAL_EMAIL_REQUIRED");
                    assertThat(be.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(be.getMessage()).contains("Tente entrar com Google ou cadastre-se com seu e-mail.");
                });
    }

    @Test
    void shouldThrowGoogleSpecificGuidanceWhenGoogleTokenHasNoEmail() throws Exception {
        long nowSec = System.currentTimeMillis() / 1000L;
        JWTClaimsSet noEmailGoogleClaims = new JWTClaimsSet.Builder()
                .subject("google-sub-no-email")
                .issuer("https://securetoken.google.com/" + PROJECT_ID)
                .audience(List.of(PROJECT_ID))
                .issueTime(new Date((nowSec - 10) * 1000L))
                .expirationTime(new Date((nowSec + 60) * 1000L))
                .claim("auth_time", nowSec - 10)
                .claim("firebase", Map.of("sign_in_provider", "google.com"))
                .build();

        when(jwtProcessor.process(eq("google-no-email-token"), any())).thenReturn(noEmailGoogleClaims);

        assertThatThrownBy(() -> verifierService.verify("google-no-email-token"))
                .isInstanceOf(BusinessException.class)
                .satisfies(ex -> {
                    BusinessException be = (BusinessException) ex;
                    assertThat(be.getCode()).isEqualTo("SOCIAL_EMAIL_REQUIRED");
                    assertThat(be.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(be.getMessage()).contains("Verifique as permissões de e-mail da sua conta Google");
                    assertThat(be.getMessage()).doesNotContain("Tente entrar com Google");
                });
    }
}
