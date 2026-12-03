package br.com.beyondtime.biometrics;

import br.com.beyondtime.auth.dto.AuthResponse;
import br.com.beyondtime.auth.dto.LoginRequest;
import br.com.beyondtime.auth.dto.RefreshTokenRequest;
import br.com.beyondtime.auth.dto.RegisterRequest;
import br.com.beyondtime.biometrics.dto.CreateBiometricHandoffResponse;
import br.com.beyondtime.biometrics.dto.VerifyBiometricsRequest;
import br.com.beyondtime.shared.security.MandatoryAccountComplianceService;
import br.com.beyondtime.shared.util.AgeValidator;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import jakarta.persistence.PersistenceContext;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = {
        "beyondtime.biometrics.jwt.secret=test_biometric_secret_key_32_bytes_long_12345",
        "spring.jpa.properties.hibernate.generate_statistics=true"
})
class MandatoryComplianceGateIntegrationTest {

    private static final String BIOMETRIC_SECRET = "test_biometric_secret_key_32_bytes_long_12345";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @PersistenceContext
    private EntityManager entityManager;

    private String signBiometricJwt(UUID userId) throws Exception {
        String header = Base64.getUrlEncoder().withoutPadding()
                .encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
        String payload = Base64.getUrlEncoder().withoutPadding()
                .encodeToString(objectMapper.writeValueAsBytes(Map.of(
                        "sub", userId.toString(),
                        "verified", true,
                        "distance", 0.19,
                        "iss", "reconhecimento-facil-service",
                        "jti", UUID.randomUUID().toString(),
                        "exp", Instant.now().plusSeconds(300).getEpochSecond()
                )));
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(BIOMETRIC_SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String signature = Base64.getUrlEncoder().withoutPadding()
                .encodeToString(mac.doFinal((header + "." + payload).getBytes(StandardCharsets.UTF_8)));
        return header + "." + payload + "." + signature;
    }

    @Test
    @DisplayName("Banco e backend exigem perfil + hobbies + biometria no cadastro e exigem novo reconhecimento 1:1 em cada novo login")
    void deveExigirConformidadeNoBancoNoCadastroENoNovoLogin() throws Exception {
        String email = "clara.gate." + UUID.randomUUID() + "@beyondtime.com.br";
        String password = "SenhaForte50+.2026@";

        // 1. Cria conta -> sessão nasce no banco com biometric_verified_at = NULL
        RegisterRequest registerReq = new RegisterRequest(
                email,
                null,
                password,
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(61)
        );
        MvcResult regRes = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.biometricSessionVerified").value(false))
                .andReturn();

        AuthResponse regAuth = objectMapper.readValue(regRes.getResponse().getContentAsString(), AuthResponse.class);
        String regBearer = "Bearer " + regAuth.accessToken();

        // 2. Sem perfil salvo no banco -> bloqueio 403 PROFILE_INCOMPLETE em /api/v1/discovery
        mockMvc.perform(get("/api/v1/discovery").header(HttpHeaders.AUTHORIZATION, regBearer))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(MandatoryAccountComplianceService.CODE_PROFILE_INCOMPLETE));

        // 3. Completa perfil e 3 hobbies obrigatórios (RF-02 / RF-03)
        mockMvc.perform(put("/api/v1/profiles/me")
                        .header(HttpHeaders.AUTHORIZATION, regBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", "Clara Menezes",
                                "city", "Aracaju (SE)",
                                "goal", "Amizade",
                                "bio", "Adoro música e caminhadas.",
                                "hobbies", List.of("forro-tradicional", "caminhada-orla", "jardinagem")
                        ))))
                .andExpect(status().isOk());

        // 4. Ainda sem biometria facial -> bloqueio 403 BIOMETRIC_ENROLLMENT_REQUIRED no servidor (Discovery, Chat e IA)
        mockMvc.perform(get("/api/v1/discovery").header(HttpHeaders.AUTHORIZATION, regBearer))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(MandatoryAccountComplianceService.CODE_BIOMETRIC_ENROLLMENT_REQUIRED));

        mockMvc.perform(get("/api/v1/chat/conversations").header(HttpHeaders.AUTHORIZATION, regBearer))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(MandatoryAccountComplianceService.CODE_BIOMETRIC_ENROLLMENT_REQUIRED));

        mockMvc.perform(post("/api/v1/ai/icebreaker")
                        .header(HttpHeaders.AUTHORIZATION, regBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"conversationId\":\"" + UUID.randomUUID() + "\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(MandatoryAccountComplianceService.CODE_BIOMETRIC_ENROLLMENT_REQUIRED));

        // 4b. Simula redução de hobbies abaixo do mínimo (< 3) diretamente no banco -> bloqueio 403 HOBBIES_REQUIREMENT_NOT_MET
        UUID profileId = jdbcTemplate.queryForObject(
                "SELECT id FROM profiles WHERE user_id = ?",
                UUID.class,
                regAuth.userId()
        );
        jdbcTemplate.update(
                "DELETE FROM profile_hobbies WHERE profile_id = ? AND hobby_id = (SELECT MIN(hobby_id) FROM profile_hobbies WHERE profile_id = ?)",
                profileId,
                profileId
        );
        mockMvc.perform(get("/api/v1/discovery").header(HttpHeaders.AUTHORIZATION, regBearer))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(MandatoryAccountComplianceService.CODE_HOBBIES_REQUIREMENT_NOT_MET));

        // Restaura os 3 hobbies válidos via endpoint oficial RF-03
        mockMvc.perform(put("/api/v1/profiles/me")
                        .header(HttpHeaders.AUTHORIZATION, regBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", "Clara Menezes",
                                "city", "Aracaju (SE)",
                                "goal", "Amizade",
                                "bio", "Adoro música e caminhadas.",
                                "hobbies", List.of("forro-tradicional", "caminhada-orla", "jardinagem")
                        ))))
                .andExpect(status().isOk());

        // 5. Conclui biometria facial -> banco grava Selo 50+ e auth_sessions.biometric_verified_at
        mockMvc.perform(post("/api/v1/profiles/me/verify-biometrics")
                        .header(HttpHeaders.AUTHORIZATION, regBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new VerifyBiometricsRequest(signBiometricJwt(regAuth.userId())))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verifiedBadge50plus").value(true));

        // 6. GET /api/v1/auth/me confirma 100% pelo banco e /api/v1/discovery libera 200 OK
        mockMvc.perform(get("/api/v1/auth/me").header(HttpHeaders.AUTHORIZATION, regBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profileCompleted").value(true))
                .andExpect(jsonPath("$.hobbiesRequirementMet").value(true))
                .andExpect(jsonPath("$.biometricEnrolled").value(true))
                .andExpect(jsonPath("$.biometricSessionVerified").value(true))
                .andExpect(jsonPath("$.mandatoryComplianceMet").value(true));

        mockMvc.perform(get("/api/v1/discovery").header(HttpHeaders.AUTHORIZATION, regBearer))
                .andExpect(status().isOk());

        // 7. Refresh na mesma sessão preserva biometricSessionVerified = true direto do banco
        MvcResult refreshRes = mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(regAuth.refreshToken()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.biometricSessionVerified").value(true))
                .andReturn();
        AuthResponse refreshedAuth = objectMapper.readValue(refreshRes.getResponse().getContentAsString(), AuthResponse.class);

        mockMvc.perform(get("/api/v1/discovery").header(HttpHeaders.AUTHORIZATION, "Bearer " + refreshedAuth.accessToken()))
                .andExpect(status().isOk());

        // 8. NOVO LOGIN -> banco cria nova auth_session com biometric_verified_at = NULL -> exige novo reconhecimento 1:1
        MvcResult loginRes = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(email, password))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.biometricSessionVerified").value(false))
                .andReturn();
        AuthResponse loginAuth = objectMapper.readValue(loginRes.getResponse().getContentAsString(), AuthResponse.class);
        String loginBearer = "Bearer " + loginAuth.accessToken();

        // Verifica que JwtAuthenticationFilter + MandatoryComplianceFilter executam EXATAMENTE 1 query SQL consolidada
        entityManager.flush();
        Statistics stats = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        stats.clear();
        mockMvc.perform(get("/api/v1/discovery").header(HttpHeaders.AUTHORIZATION, loginBearer))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(MandatoryAccountComplianceService.CODE_BIOMETRIC_SESSION_VERIFICATION_REQUIRED));
        assertThat(stats.getPrepareStatementCount()).isEqualTo(1L);
        assertThat(stats.getQueryExecutionCount()).isEqualTo(1L);

        // 9. Conclui novo reconhecimento via QR Handoff (PC -> Celular) -> destrava a auth_session do PC no banco
        MvcResult handoffRes = mockMvc.perform(post("/api/v1/profiles/me/biometrics/handoff")
                        .header(HttpHeaders.AUTHORIZATION, loginBearer))
                .andExpect(status().isCreated())
                .andReturn();
        CreateBiometricHandoffResponse handoff = objectMapper.readValue(
                handoffRes.getResponse().getContentAsString(),
                CreateBiometricHandoffResponse.class
        );

        mockMvc.perform(post("/api/v1/biometrics/handoff/" + handoff.handoffToken() + "/complete")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new VerifyBiometricsRequest(signBiometricJwt(loginAuth.userId())))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verifiedBadge50plus").value(true));

        // 10. Sessão do novo login agora liberada no PostgreSQL!
        mockMvc.perform(get("/api/v1/auth/me").header(HttpHeaders.AUTHORIZATION, loginBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.biometricSessionVerified").value(true))
                .andExpect(jsonPath("$.mandatoryComplianceMet").value(true));

        mockMvc.perform(get("/api/v1/discovery").header(HttpHeaders.AUTHORIZATION, loginBearer))
                .andExpect(status().isOk());

        // 11. RF-14: Exclusão definitiva limpa auth_sessions sem erro de FK e invalida a sessão imediatamente
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/v1/auth/account")
                        .header(HttpHeaders.AUTHORIZATION, loginBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "password", password,
                                "confirmedViaDefensiveModal", true
                        ))))
                .andExpect(status().isNoContent());

        Integer remainingSessions = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM auth_sessions WHERE user_id = ?",
                Integer.class,
                loginAuth.userId()
        );
        assertThat(remainingSessions).isZero();
    }

    @Test
    @DisplayName("Constraints SQL da V17 bloqueiam no banco dados inválidos (selo inconsistente e menor de 50 anos inclusive por 1 dia)")
    void deveBloquearDadosInvalidosDiretoNoBancoViaCheckConstraints() {
        UUID fakeUserId = UUID.randomUUID();
        // Tenta inserir usuário menor de 50 anos diretamente via SQL -> bloqueado por chk_users_min_age_50
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO users (id, email, birth_date, role, status) VALUES (?, ?, ?, 'USER', 'ACTIVE')",
                fakeUserId,
                "menor-" + fakeUserId + "@beyondtime.test",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(25)
        )).isInstanceOf(DataIntegrityViolationException.class);

        // Tenta inserir usuário que faz 50 anos apenas amanhã (aniversário exato, não apenas ano civil)
        UUID almost50UserId = UUID.randomUUID();
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO users (id, email, birth_date, role, status) VALUES (?, ?, ?, 'USER', 'ACTIVE')",
                almost50UserId,
                "quase50-" + almost50UserId + "@beyondtime.test",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(50).plusDays(1)
        )).isInstanceOf(DataIntegrityViolationException.class);

        // Regressão de virada de dia UTC vs Sergipe (UTC-3):
        // Em 2026-12-03T00:43:05Z ainda é 2026-12-02 21:43:05 em America/Maceio -> nascido em 1976-12-03 ainda tem 49 anos
        OffsetDateTime utcNextDaySergipePrevDay = OffsetDateTime.parse("2026-12-03T00:43:05Z");
        UUID utcBoundaryBlockedUserId = UUID.randomUUID();
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO users (id, email, birth_date, role, status, created_at) VALUES (?, ?, ?, 'USER', 'ACTIVE', ?)",
                utcBoundaryBlockedUserId,
                "virada-utc-49-" + utcBoundaryBlockedUserId + "@beyondtime.test",
                LocalDate.of(1976, 12, 3),
                utcNextDaySergipePrevDay
        )).isInstanceOf(DataIntegrityViolationException.class);

        // Já nascido em 1976-12-02 tem 50 anos completos no mesmo instante (2026-12-02 21:43:05 em Sergipe)
        UUID utcBoundaryAllowedUserId = UUID.randomUUID();
        jdbcTemplate.update(
                "INSERT INTO users (id, email, birth_date, role, status, created_at) VALUES (?, ?, ?, 'USER', 'ACTIVE', ?)",
                utcBoundaryAllowedUserId,
                "virada-utc-50-" + utcBoundaryAllowedUserId + "@beyondtime.test",
                LocalDate.of(1976, 12, 2),
                utcNextDaySergipePrevDay
        );

        // Insere usuário 50+ válido e tenta inserir perfil com selo TRUE e status PENDING -> bloqueado por chk_profiles_verified_badge_consistency
        UUID validUserId = UUID.randomUUID();
        jdbcTemplate.update(
                "INSERT INTO users (id, email, birth_date, role, status) VALUES (?, ?, ?, 'USER', 'ACTIVE')",
                validUserId,
                "valido-" + validUserId + "@beyondtime.test",
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(60)
        );
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO profiles (id, user_id, display_name, first_name, city_id, verification_status, verified_badge_50plus) " +
                        "VALUES (?, ?, 'Ana Lima', 'Ana', 1, 'PENDING', TRUE)",
                UUID.randomUUID(),
                validUserId
        )).isInstanceOf(DataIntegrityViolationException.class);

        // Verifica que tabela auth_sessions existe e está operacional
        Integer count = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auth_sessions", Integer.class);
        assertThat(count).isNotNull();
    }
}
