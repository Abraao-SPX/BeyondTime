package br.com.beyondtime.auth;

import br.com.beyondtime.auth.domain.LgpdDataRequest;
import br.com.beyondtime.auth.domain.OAuthProvider;
import br.com.beyondtime.auth.domain.User;
import br.com.beyondtime.auth.domain.UserOAuthAccount;
import br.com.beyondtime.auth.domain.UserStatus;
import br.com.beyondtime.auth.dto.AuthResponse;
import br.com.beyondtime.auth.dto.ChangePasswordRequest;
import br.com.beyondtime.auth.dto.DeleteAccountRequest;
import br.com.beyondtime.auth.dto.FirebaseTokenClaims;
import br.com.beyondtime.auth.dto.ForgotPasswordRequest;
import br.com.beyondtime.auth.dto.ForgotPasswordResponse;
import br.com.beyondtime.auth.dto.LoginRequest;
import br.com.beyondtime.auth.dto.LogoutRequest;
import br.com.beyondtime.auth.dto.RefreshTokenRequest;
import br.com.beyondtime.auth.dto.RegisterRequest;
import br.com.beyondtime.auth.dto.ResetPasswordRequest;
import br.com.beyondtime.auth.dto.SocialLoginRequest;
import br.com.beyondtime.auth.dto.VerifyResetCodeRequest;
import br.com.beyondtime.auth.repository.LgpdDataRequestRepository;
import br.com.beyondtime.auth.repository.UserOAuthAccountRepository;
import br.com.beyondtime.auth.repository.UserRepository;
import br.com.beyondtime.auth.service.FirebaseTokenVerifierService;
import br.com.beyondtime.shared.exception.BusinessException;
import br.com.beyondtime.shared.security.LoginRateLimitFilter;
import br.com.beyondtime.shared.util.AgeValidator;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Locale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "beyondtime.security.password-reset.expose-debug-code=true")
@AutoConfigureMockMvc
@Transactional
class AuthControllerIntegrationTest {

    private static final long ONE_YEAR_IN_SECONDS = 365L * 24 * 60 * 60;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private LgpdDataRequestRepository lgpdDataRequestRepository;

    @Autowired
    private UserOAuthAccountRepository oauthAccountRepository;

    @Autowired
    private LoginRateLimitFilter loginRateLimitFilter;

    @MockBean
    private FirebaseTokenVerifierService firebaseTokenVerifierService;

    @BeforeEach
    void clearRateLimitBuckets() {
        loginRateLimitFilter.clearBuckets();
    }

    @Test
    void shouldBlockRegistrationWhenUserIsUnder50YearsOld() throws Exception {
        RegisterRequest under50Request = new RegisterRequest(
                "jovem@beyondtime.com.br",
                "79999990001",
                "SenhaSegura123!",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(49).minusMonths(11)
        );

        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(under50Request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("UNDER_MINIMUM_AGE_50")))
                .andExpect(jsonPath("$.detail", is("O BeyondTime é uma plataforma exclusiva para pessoas com 50 anos ou mais.")));
    }

    @Test
    void shouldRegister50PlusUserLoginRefreshAndLogoutSuccessfully() throws Exception {
        RegisterRequest valid50PlusRequest = new RegisterRequest(
                "helena.aracaju@beyondtime.com.br",
                "79999887766",
                "HelenaSergipe2026!",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(64)
        );

        MvcResult registerResult = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(valid50PlusRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.email", is("helena.aracaju@beyondtime.com.br")))
                .andExpect(jsonPath("$.age", is(64)))
                .andExpect(jsonPath("$.accessToken", notNullValue()))
                .andExpect(jsonPath("$.refreshToken", notNullValue()))
                .andExpect(jsonPath("$.tokenType", is("Bearer")))
                .andExpect(jsonPath("$.expiresInSeconds", is(900)))
                .andExpect(jsonPath("$.refreshExpiresInSeconds", is((int) ONE_YEAR_IN_SECONDS)))
                .andReturn();

        AuthResponse authResponse = objectMapper.readValue(
                registerResult.getResponse().getContentAsString(), AuthResponse.class);

        mockMvc.perform(get("/api/v1/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + authResponse.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email", is("helena.aracaju@beyondtime.com.br")))
                .andExpect(jsonPath("$.role", is("USER")))
                .andExpect(jsonPath("$.hasPassword", is(true)));

        LoginRequest loginRequest = new LoginRequest(
                "helena.aracaju@beyondtime.com.br",
                "HelenaSergipe2026!"
        );

        MvcResult loginResult = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(loginRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authProvider", is("email")))
                .andExpect(jsonPath("$.hasPassword", is(true)))
                .andExpect(jsonPath("$.accessToken", notNullValue()))
                .andExpect(jsonPath("$.refreshExpiresInSeconds", is((int) ONE_YEAR_IN_SECONDS)))
                .andReturn();
        AuthResponse loginAuth = objectMapper.readValue(
                loginResult.getResponse().getContentAsString(), AuthResponse.class);

        // 1. Logout legítimo na sessão de login encerra refresh token e auth_session
        mockMvc.perform(post("/api/v1/auth/logout")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + loginAuth.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LogoutRequest(loginAuth.refreshToken()))))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(loginAuth.refreshToken()))))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + loginAuth.accessToken()))
                .andExpect(status().isUnauthorized());

        // 2. Rotação de refresh token e detecção de reuso (revoga todas as sessões ativas no banco)
        RefreshTokenRequest refreshRequest = new RefreshTokenRequest(authResponse.refreshToken());
        MvcResult refreshResult = mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(refreshRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authProvider", is("email")))
                .andExpect(jsonPath("$.hasPassword", is(true)))
                .andExpect(jsonPath("$.accessToken", notNullValue()))
                .andExpect(jsonPath("$.refreshToken", notNullValue()))
                .andExpect(jsonPath("$.refreshExpiresInSeconds", is((int) ONE_YEAR_IN_SECONDS)))
                .andReturn();

        AuthResponse rotatedAuth = objectMapper.readValue(
                refreshResult.getResponse().getContentAsString(), AuthResponse.class);
        assertThat(rotatedAuth.refreshToken()).isNotEqualTo(authResponse.refreshToken());

        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(refreshRequest)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is("EXPIRED_OR_REVOKED_REFRESH_TOKEN")));

        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(rotatedAuth.refreshToken()))))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + rotatedAuth.accessToken()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void shouldRecoverPasswordWithAssortedAlphanumericCodeAndRevokeActiveRefreshTokens() throws Exception {
        RegisterRequest registerRequest = new RegisterRequest(
                "antonio.atalaia@beyondtime.com.br",
                "79988776655",
                "SenhaAntiga2026!",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(71)
        );

        MvcResult registerResult = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerRequest)))
                .andExpect(status().isCreated())
                .andReturn();

        AuthResponse initialAuth = objectMapper.readValue(
                registerResult.getResponse().getContentAsString(), AuthResponse.class);

        MvcResult forgotResult = mockMvc.perform(post("/api/v1/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ForgotPasswordRequest("antonio.atalaia@beyondtime.com.br"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.expiresInSeconds", is(900)))
                .andExpect(jsonPath("$.debugResetCode", notNullValue()))
                .andReturn();

        ForgotPasswordResponse forgotResponse = objectMapper.readValue(
                forgotResult.getResponse().getContentAsString(), ForgotPasswordResponse.class);
        String assortedCode = forgotResponse.debugResetCode();
        assertThat(assortedCode).matches("^[0-9A-Z]{6}$");

        mockMvc.perform(post("/api/v1/auth/verify-reset-code")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new VerifyResetCodeRequest(
                                "antonio.atalaia@beyondtime.com.br",
                                assortedCode.toLowerCase(Locale.ROOT)
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valid", is(true)));

        ResetPasswordRequest resetRequest = new ResetPasswordRequest(
                "antonio.atalaia@beyondtime.com.br",
                assortedCode,
                "NovaSenhaForte2026!",
                "NovaSenhaForte2026!"
        );

        mockMvc.perform(post("/api/v1/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(resetRequest)))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/v1/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ResetPasswordRequest(
                                "antonio.atalaia@beyondtime.com.br",
                                assortedCode,
                                "OutraSenha2026!",
                                "OutraSenha2026!"
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("INVALID_OR_EXPIRED_RESET_CODE")));

        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(initialAuth.refreshToken()))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is("INVALID_REFRESH_TOKEN")));

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest("antonio.atalaia@beyondtime.com.br", "SenhaAntiga2026!"))))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest("antonio.atalaia@beyondtime.com.br", "NovaSenhaForte2026!"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken", notNullValue()));
    }

    @Test
    void shouldInvalidateResetCodeAfterFiveFailedBruteForceAttempts() throws Exception {
        RegisterRequest registerRequest = new RegisterRequest(
                "roberto.coroa@beyondtime.com.br",
                "79981234567",
                "RobertoSenha123!",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(66)
        );

        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerRequest)))
                .andExpect(status().isCreated());

        MvcResult forgotResult = mockMvc.perform(post("/api/v1/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ForgotPasswordRequest("roberto.coroa@beyondtime.com.br"))))
                .andExpect(status().isOk())
                .andReturn();

        ForgotPasswordResponse forgotResponse = objectMapper.readValue(
                forgotResult.getResponse().getContentAsString(), ForgotPasswordResponse.class);
        String validCode = forgotResponse.debugResetCode();
        String wrongCode = validCode.equals("ZZZZZZ") ? "000000" : "ZZZZZZ";

        for (int i = 1; i <= 4; i++) {
            mockMvc.perform(post("/api/v1/auth/verify-reset-code")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(new VerifyResetCodeRequest("roberto.coroa@beyondtime.com.br", wrongCode))))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code", is("INVALID_OR_EXPIRED_RESET_CODE")));
        }

        mockMvc.perform(post("/api/v1/auth/verify-reset-code")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new VerifyResetCodeRequest("roberto.coroa@beyondtime.com.br", wrongCode))))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code", is("TOO_MANY_RESET_CODE_ATTEMPTS")));

        mockMvc.perform(post("/api/v1/auth/verify-reset-code")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new VerifyResetCodeRequest("roberto.coroa@beyondtime.com.br", validCode))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("INVALID_OR_EXPIRED_RESET_CODE")));
    }

    @Test
    void shouldBlockJwtAccessImmediatelyWhenUserAccountIsSuspended() throws Exception {
        RegisterRequest registerRequest = new RegisterRequest(
                "suspenso.teste@beyondtime.com.br",
                "79981119999",
                "SenhaValida2026!",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(60)
        );

        MvcResult registerResult = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerRequest)))
                .andExpect(status().isCreated())
                .andReturn();

        AuthResponse auth = objectMapper.readValue(
                registerResult.getResponse().getContentAsString(), AuthResponse.class);

        User user = userRepository.findById(auth.userId()).orElseThrow();
        user.setStatus(UserStatus.SUSPENDED_PREVENTIVE);
        userRepository.saveAndFlush(user);

        mockMvc.perform(get("/api/v1/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + auth.accessToken()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is("UNAUTHORIZED")));
    }

    @Test
    void shouldNotEnumerateNonExistentEmailsOnForgotPassword() throws Exception {
        mockMvc.perform(post("/api/v1/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ForgotPasswordRequest("naoexiste@beyondtime.com.br"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.expiresInSeconds", is(900)))
                .andExpect(jsonPath("$.debugResetCode").doesNotExist());
    }

    @Test
    void shouldChangePasswordWhenAuthenticatedAndRevokePreviousRefreshTokens() throws Exception {
        RegisterRequest registerRequest = new RegisterRequest(
                "clara.jardins@beyondtime.com.br",
                "79991112233",
                "ClaraInicial123!",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(58)
        );

        MvcResult registerResult = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerRequest)))
                .andExpect(status().isCreated())
                .andReturn();

        AuthResponse auth = objectMapper.readValue(
                registerResult.getResponse().getContentAsString(), AuthResponse.class);

        ChangePasswordRequest changeRequest = new ChangePasswordRequest(
                "ClaraInicial123!",
                "ClaraNovaSenha2026!",
                "ClaraNovaSenha2026!"
        );

        mockMvc.perform(patch("/api/v1/auth/change-password")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + auth.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(changeRequest)))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(auth.refreshToken()))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is("INVALID_REFRESH_TOKEN")));

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest("clara.jardins@beyondtime.com.br", "ClaraNovaSenha2026!"))))
                .andExpect(status().isOk());
    }

    @Test
    void shouldReturn401ProblemDetailWhenAccessingProtectedEndpointWithoutJwt() throws Exception {
        mockMvc.perform(get("/api/v1/auth/me")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is("UNAUTHORIZED")))
                .andExpect(jsonPath("$.status", is(401)));
    }

    @Test
    void shouldEnforceStrongPasswordPolicyAndAcceptDotCommaAndAtSpecialCharacters() throws Exception {
        String[] weakPasswords = {
                "semmaiuscula1!",
                "SEMMINUSCULA1!",
                "SemNumeroAqui!",
                "SemCaractereEspecial123",
                "Com Espaco123!",
                "Cur1!"
        };

        for (String weakPassword : weakPasswords) {
            RegisterRequest invalidReq = new RegisterRequest(
                    "teste.senha@beyondtime.com.br",
                    null,
                    weakPassword,
                    LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(55)
            );

            mockMvc.perform(post("/api/v1/auth/register")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(invalidReq)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code", is("VALIDATION_ERROR")));
        }

        RegisterRequest validWithDotAndComma = new RegisterRequest(
                "maria.ponto@beyondtime.com.br",
                "79991234567",
                "Maria50+,Sergipe.2026@",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(62)
        );

        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validWithDotAndComma)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.email", is("maria.ponto@beyondtime.com.br")))
                .andExpect(jsonPath("$.accessToken", notNullValue()));
    }

    @Test
    void shouldLockAccountTemporarilyAfterFiveFailedLoginAttempts() throws Exception {
        RegisterRequest registerRequest = new RegisterRequest(
                "bloqueio.login@beyondtime.com.br",
                "79991110022",
                "SenhaCorreta2026!",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(61)
        );

        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerRequest)))
                .andExpect(status().isCreated());

        LoginRequest wrongLogin = new LoginRequest("bloqueio.login@beyondtime.com.br", "SenhaErrada999!");

        for (int i = 1; i <= 4; i++) {
            mockMvc.perform(post("/api/v1/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(wrongLogin)))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code", is("INVALID_CREDENTIALS")));
        }

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(wrongLogin)))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code", is("TOO_MANY_LOGIN_ATTEMPTS")));

        // Mesmo informando a senha correta enquanto bloqueado, deve rejeitar com 429
        LoginRequest correctLogin = new LoginRequest("bloqueio.login@beyondtime.com.br", "SenhaCorreta2026!");
        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(correctLogin)))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code", is("TOO_MANY_LOGIN_ATTEMPTS")));
    }

    @Test
    void shouldDeleteAccountDefinitivelyAndRecordLgpdAuditTrail() throws Exception {
        RegisterRequest registerRequest = new RegisterRequest(
                "excluir.conta@beyondtime.com.br",
                "79993334455",
                "ExcluirConta2026!",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(65)
        );

        MvcResult registerResult = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerRequest)))
                .andExpect(status().isCreated())
                .andReturn();

        AuthResponse auth = objectMapper.readValue(
                registerResult.getResponse().getContentAsString(), AuthResponse.class);

        // Rejeita exclusão com senha incorreta
        mockMvc.perform(delete("/api/v1/auth/account")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + auth.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new DeleteAccountRequest("SenhaErrada123!", true))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is("INVALID_PASSWORD_FOR_DELETION")));

        // Exclui conta definitivamente com senha correta e confirmação defensiva RF06
        mockMvc.perform(delete("/api/v1/auth/account")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + auth.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new DeleteAccountRequest("ExcluirConta2026!", true))))
                .andExpect(status().isNoContent());

        // Verifica bloqueio imediato do JWT
        mockMvc.perform(get("/api/v1/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + auth.accessToken()))
                .andExpect(status().isUnauthorized());

        // Verifica anonimização no banco e registro na tabela lgpd_data_requests
        User deletedUser = userRepository.findById(auth.userId()).orElseThrow();
        assertThat(deletedUser.getStatus()).isEqualTo(UserStatus.DELETED);
        assertThat(deletedUser.getPasswordHash()).isNull();
        assertThat(deletedUser.getPhone()).isNull();
        assertThat(deletedUser.getBirthDate()).isEqualTo(LocalDate.of(1900, 1, 1));
        assertThat(deletedUser.getEmail()).startsWith("deleted-");

        var lgpdRequests = lgpdDataRequestRepository.findByUserIdOrderByCreatedAtDesc(auth.userId());
        assertThat(lgpdRequests).hasSize(1);
        LgpdDataRequest auditReq = lgpdRequests.get(0);
        assertThat(auditReq.getRequestType()).isEqualTo("DEFINITIVE_ACCOUNT_DELETION");
        // SEC-ALTA-02 Outbox: inicia em PROCESSING quando o microserviço biométrico remoto está offline
        // e avança para COMPLETED assim que o DELETE biométrico é confirmado (200/404).
        assertThat(auditReq.getStatus()).isIn("PROCESSING", "COMPLETED");
        assertThat(auditReq.isConfirmedViaDefensiveModal()).isTrue();
    }

    @Test
    void shouldRejectGoogleAccountTakeoverWhenLocalPasswordAccountExistsWithoutGoogleLink() throws Exception {
        RegisterRequest registerRequest = new RegisterRequest(
                "local.seguro@beyondtime.com.br",
                "79994445566",
                "SenhaLocal2026!",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(59)
        );

        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerRequest)))
                .andExpect(status().isCreated());

        // Google com emailVerified=true NÃO deve auto-vincular silenciosamente sobre conta local (BE-01)
        when(firebaseTokenVerifierService.verify(eq("verified-google-over-local-token")))
                .thenReturn(new FirebaseTokenClaims(
                        "attacker-google-uid-888",
                        "local.seguro@beyondtime.com.br",
                        true,
                        "Verified Google",
                        OAuthProvider.GOOGLE
                ));

        mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SocialLoginRequest("verified-google-over-local-token", null))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code", is("LOCAL_ACCOUNT_EXISTS_LINK_REQUIRED")));

        // Facebook com emailVerified=false sobre conta local também retorna 409 LOCAL_ACCOUNT_EXISTS_LINK_REQUIRED
        when(firebaseTokenVerifierService.verify(eq("unverified-email-social-token")))
                .thenReturn(new FirebaseTokenClaims(
                        "attacker-fb-uid-999",
                        "local.seguro@beyondtime.com.br",
                        false,
                        "Unverified Social",
                        OAuthProvider.FACEBOOK
                ));

        mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SocialLoginRequest("unverified-email-social-token", null))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code", is("LOCAL_ACCOUNT_EXISTS_LINK_REQUIRED")));
    }

    @Test
    void shouldRejectCrossProviderAutoLinkingBetweenGoogleAndFacebook() throws Exception {
        // Cria conta Google existente
        User googleUser = userRepository.save(new User(
                "cross.provider@beyondtime.com.br",
                null,
                null,
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(60)
        ));
        oauthAccountRepository.save(new UserOAuthAccount(googleUser, OAuthProvider.GOOGLE, "google-uid-cross-1"));

        // Facebook (emailVerified=false) tentando acessar e-mail já cadastrado com Google -> 409 ACCOUNT_EXISTS_WITH_DIFFERENT_PROVIDER
        when(firebaseTokenVerifierService.verify(eq("fb-over-google-token")))
                .thenReturn(new FirebaseTokenClaims(
                        "fb-uid-cross-1",
                        "cross.provider@beyondtime.com.br",
                        false,
                        "Facebook Cross",
                        OAuthProvider.FACEBOOK
                ));

        mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SocialLoginRequest("fb-over-google-token", null))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code", is("ACCOUNT_EXISTS_WITH_DIFFERENT_PROVIDER")));

        // Cria conta Facebook existente
        User fbUser = userRepository.save(new User(
                "fb.original@beyondtime.com.br",
                null,
                null,
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(62)
        ));
        oauthAccountRepository.save(new UserOAuthAccount(fbUser, OAuthProvider.FACEBOOK, "fb-uid-orig-1"));

        // Google (emailVerified=true) tentando acessar e-mail já cadastrado com Facebook -> 409 ACCOUNT_EXISTS_WITH_DIFFERENT_PROVIDER (evita pre-account takeover)
        when(firebaseTokenVerifierService.verify(eq("google-over-fb-token")))
                .thenReturn(new FirebaseTokenClaims(
                        "google-uid-over-fb-1",
                        "fb.original@beyondtime.com.br",
                        true,
                        "Google Over FB",
                        OAuthProvider.GOOGLE
                ));

        mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SocialLoginRequest("google-over-fb-token", null))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code", is("ACCOUNT_EXISTS_WITH_DIFFERENT_PROVIDER")));
    }

    @Test
    void shouldRejectNewGoogleAccountWhenEmailIsNotVerified() throws Exception {
        when(firebaseTokenVerifierService.verify(eq("unverified-new-google-token")))
                .thenReturn(new FirebaseTokenClaims(
                        "unverified-google-uid-777",
                        "nao.verificado@beyondtime.com.br",
                        false,
                        "Google Unverified",
                        OAuthProvider.GOOGLE
                ));

        LocalDate birthDate = LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(57);
        mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SocialLoginRequest("unverified-new-google-token", birthDate))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code", is("EMAIL_NOT_VERIFIED_BY_PROVIDER")));
    }

    @Test
    void shouldRejectChangePasswordForSocialAccountWithoutLocalPassword() throws Exception {
        when(firebaseTokenVerifierService.verify(eq("social-changepw-token")))
                .thenReturn(new FirebaseTokenClaims(
                        "social-changepw-uid-600",
                        "social.semsenha@beyondtime.com.br",
                        true,
                        "Social Sem Senha",
                        OAuthProvider.GOOGLE
                ));

        LocalDate birthDate = LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(56);
        MvcResult socialResult = mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SocialLoginRequest("social-changepw-token", birthDate))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authProvider", is("google")))
                .andExpect(jsonPath("$.hasPassword", is(false)))
                .andReturn();

        AuthResponse socialAuth = objectMapper.readValue(
                socialResult.getResponse().getContentAsString(), AuthResponse.class);

        mockMvc.perform(get("/api/v1/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + socialAuth.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasPassword", is(false)));

        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(socialAuth.refreshToken()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authProvider", is("google")))
                .andExpect(jsonPath("$.hasPassword", is(false)));

        ChangePasswordRequest changeReq = new ChangePasswordRequest(
                "QualquerSenha123!",
                "NovaSenhaForte2026!",
                "NovaSenhaForte2026!"
        );

        mockMvc.perform(patch("/api/v1/auth/change-password")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + socialAuth.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(changeReq)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("SOCIAL_ACCOUNT_NO_LOCAL_PASSWORD")));
    }

    @Test
    void shouldRejectAccountDeletionWithoutDefensiveModalConfirmation() throws Exception {
        RegisterRequest registerRequest = new RegisterRequest(
                "defensivo.modal@beyondtime.com.br",
                "79995556677",
                "ModalSeguro2026!",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(63)
        );

        MvcResult registerResult = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerRequest)))
                .andExpect(status().isCreated())
                .andReturn();

        AuthResponse auth = objectMapper.readValue(
                registerResult.getResponse().getContentAsString(), AuthResponse.class);

        mockMvc.perform(delete("/api/v1/auth/account")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + auth.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new DeleteAccountRequest("ModalSeguro2026!", false))))
                .andExpect(status().isBadRequest());

        mockMvc.perform(delete("/api/v1/auth/account")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + auth.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void shouldRevokeAllActiveRefreshTokensWhenRevokedRefreshTokenIsReused() throws Exception {
        RegisterRequest registerRequest = new RegisterRequest(
                "reuso.token@beyondtime.com.br",
                "79996667788",
                "TokenSeguro2026!",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(67)
        );

        MvcResult registerResult = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerRequest)))
                .andExpect(status().isCreated())
                .andReturn();

        AuthResponse initialAuth = objectMapper.readValue(
                registerResult.getResponse().getContentAsString(), AuthResponse.class);

        MvcResult rotatedResult = mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(initialAuth.refreshToken()))))
                .andExpect(status().isOk())
                .andReturn();

        AuthResponse rotatedAuth = objectMapper.readValue(
                rotatedResult.getResponse().getContentAsString(), AuthResponse.class);

        // Reutiliza o refresh token já revogado -> deve revogar toda a família de tokens
        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(initialAuth.refreshToken()))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is("EXPIRED_OR_REVOKED_REFRESH_TOKEN")));

        // O token rotacionado também deve ter sido revogado defensivamente
        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(rotatedAuth.refreshToken()))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is("EXPIRED_OR_REVOKED_REFRESH_TOKEN")));
    }

    @Test
    void shouldLoginSocialWithGoogleAndFacebookForExistingUsers() throws Exception {
        // Cria usuário 50+ existente
        User user = new User("soc.existente@beyondtime.com.br", null, null, LocalDate.now().minusYears(55));
        user = userRepository.save(user);

        oauthAccountRepository.save(new UserOAuthAccount(user, OAuthProvider.GOOGLE, "firebase-google-uid-100"));
        oauthAccountRepository.save(new UserOAuthAccount(user, OAuthProvider.FACEBOOK, "firebase-fb-uid-200"));

        // Mock para token Google
        when(firebaseTokenVerifierService.verify(eq("valid-google-id-token")))
                .thenReturn(new FirebaseTokenClaims("firebase-google-uid-100", "soc.existente@beyondtime.com.br", true, "Soc Google", OAuthProvider.GOOGLE));

        long startGoogle = System.currentTimeMillis();
        mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SocialLoginRequest("valid-google-id-token", null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email", is("soc.existente@beyondtime.com.br")))
                .andExpect(jsonPath("$.authProvider", is("google")))
                .andExpect(jsonPath("$.hasPassword", is(false)))
                .andExpect(jsonPath("$.accessToken", notNullValue()))
                .andExpect(jsonPath("$.refreshToken", notNullValue()));
        long durationGoogle = System.currentTimeMillis() - startGoogle;
        assertThat(durationGoogle).isLessThan(2000); // RF01

        // Mock para token Facebook
        when(firebaseTokenVerifierService.verify(eq("valid-facebook-id-token")))
                .thenReturn(new FirebaseTokenClaims("firebase-fb-uid-200", "soc.existente@beyondtime.com.br", true, "Soc Facebook", OAuthProvider.FACEBOOK));

        mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SocialLoginRequest("valid-facebook-id-token", null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email", is("soc.existente@beyondtime.com.br")))
                .andExpect(jsonPath("$.authProvider", is("facebook")))
                .andExpect(jsonPath("$.hasPassword", is(false)))
                .andExpect(jsonPath("$.accessToken", notNullValue()));
    }

    @Test
    void shouldRequireBirthDateForNewSocialAccountWith428PreconditionRequired() throws Exception {
        when(firebaseTokenVerifierService.verify(eq("new-user-id-token")))
                .thenReturn(new FirebaseTokenClaims("new-firebase-uid-300", "novo.social@beyondtime.com.br", true, "Novo Social", OAuthProvider.GOOGLE));

        mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SocialLoginRequest("new-user-id-token", null))))
                .andExpect(status().isPreconditionRequired())
                .andExpect(jsonPath("$.code", is("BIRTH_DATE_REQUIRED_FOR_NEW_OAUTH_ACCOUNT")))
                .andExpect(jsonPath("$.detail", is("Para concluir seu primeiro acesso com Google ou Facebook, informe sua data de nascimento para validarmos a regra 50+.")));
    }

    @Test
    void shouldBlockNewSocialAccountWhenUnder50YearsOld() throws Exception {
        when(firebaseTokenVerifierService.verify(eq("under-50-id-token")))
                .thenReturn(new FirebaseTokenClaims("under-50-uid-400", "jovem.social@beyondtime.com.br", true, "Jovem Social", OAuthProvider.GOOGLE));

        SocialLoginRequest under50Request = new SocialLoginRequest("under-50-id-token", LocalDate.now().minusYears(49).minusMonths(11));

        mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(under50Request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("UNDER_MINIMUM_AGE_50")));
    }

    @Test
    void shouldRegisterNewSocialAccountWhen50PlusAndCreateOAuthAccount() throws Exception {
        when(firebaseTokenVerifierService.verify(eq("valid-50plus-id-token")))
                .thenReturn(new FirebaseTokenClaims("valid-50plus-uid-500", "elena.fb@beyondtime.com.br", true, "Elena FB", OAuthProvider.FACEBOOK));

        LocalDate expectedBirthDate = LocalDate.now(br.com.beyondtime.shared.util.AgeValidator.SERGIPE_ZONE).minusYears(58);
        SocialLoginRequest valid50PlusRequest = new SocialLoginRequest("valid-50plus-id-token", expectedBirthDate);

        mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(valid50PlusRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email", is("elena.fb@beyondtime.com.br")))
                .andExpect(jsonPath("$.age", is(58)))
                .andExpect(jsonPath("$.accessToken", notNullValue()))
                .andExpect(jsonPath("$.refreshToken", notNullValue()));

        // Verifica persistência no banco (3FN/5FN - RF04)
        User savedUser = userRepository.findByEmailIgnoreCase("elena.fb@beyondtime.com.br").orElseThrow();
        assertThat(savedUser.getBirthDate()).isEqualTo(expectedBirthDate);

        boolean oauthExists = oauthAccountRepository.findByProviderAndProviderUserId(OAuthProvider.FACEBOOK, "valid-50plus-uid-500").isPresent();
        assertThat(oauthExists).isTrue();
    }

    @Test
    void shouldRejectInvalidOrExpiredSocialTokenWith401() throws Exception {
        when(firebaseTokenVerifierService.verify(eq("invalid-token")))
                .thenThrow(new BusinessException("INVALID_FIREBASE_TOKEN", "Não foi possível validar sua autenticação social. Tente novamente.", HttpStatus.UNAUTHORIZED));

        mockMvc.perform(post("/api/v1/auth/social")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new SocialLoginRequest("invalid-token", null))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is("INVALID_FIREBASE_TOKEN")))
                .andExpect(jsonPath("$.status", is(401)));
    }
}
