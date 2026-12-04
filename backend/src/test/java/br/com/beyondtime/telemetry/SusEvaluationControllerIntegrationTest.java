package br.com.beyondtime.telemetry;

import br.com.beyondtime.auth.dto.AuthResponse;
import br.com.beyondtime.auth.dto.DeleteAccountRequest;
import br.com.beyondtime.auth.dto.LoginRequest;
import br.com.beyondtime.auth.dto.RegisterRequest;
import br.com.beyondtime.shared.security.LoginRateLimitFilter;
import br.com.beyondtime.shared.util.AgeValidator;
import br.com.beyondtime.telemetry.domain.SusEvaluation;
import br.com.beyondtime.telemetry.domain.SusPlatform;
import br.com.beyondtime.telemetry.dto.SubmitSusEvaluationRequest;
import br.com.beyondtime.telemetry.repository.SusEvaluationRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.closeTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class SusEvaluationControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private SusEvaluationRepository susEvaluationRepository;

    @Autowired
    private LoginRateLimitFilter loginRateLimitFilter;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @PersistenceContext
    private EntityManager entityManager;

    @BeforeEach
    void resetRateLimit() {
        loginRateLimitFilter.clearBuckets();
    }

    @Test
    void shouldRejectUnauthenticatedRequestsToSusTelemetry() throws Exception {
        mockMvc.perform(get("/api/v1/telemetry/sus/me"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/telemetry/sus/summary"))
                .andExpect(status().isUnauthorized());

        SubmitSusEvaluationRequest payload = new SubmitSusEvaluationRequest(
                SusPlatform.WEB, "GRUPO_FOCAL_50PLUS_SE",
                5, 1, 5, 1, 5, 1, 5, 1, 5, 1, "Muito fácil!"
        );
        mockMvc.perform(post("/api/v1/telemetry/sus")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(payload)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void shouldSubmitSusEvaluationPersistScoreAndComputeFocusGroupSummary() throws Exception {
        AuthResponse userA = registerUser("sus.participante1@beyondtime.com.br", "79995010001", "SenhaSus2026!", 64);
        AuthResponse userB = registerUser("sus.participante2@beyondtime.com.br", "79995010002", "SenhaSus2026!", 58);

        // Participante 1: Score SUS = 95.00 (Meta > 85 atingida)
        SubmitSusEvaluationRequest evalA = new SubmitSusEvaluationRequest(
                SusPlatform.WEB,
                "GRUPO_FOCAL_ARACAJU_T1",
                5, 1, 5, 2, 5, 1, 5, 1, 4, 1,
                "Botões grandes e fáceis de ler, adorei usar no computador."
        );

        mockMvc.perform(post("/api/v1/telemetry/sus")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userA.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(evalA)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id", notNullValue()))
                .andExpect(jsonPath("$.platform", is("WEB")))
                .andExpect(jsonPath("$.focusGroupCohort", is("GRUPO_FOCAL_ARACAJU_T1")))
                .andExpect(jsonPath("$.susScore", closeTo(95.0, 0.01)))
                .andExpect(jsonPath("$.usabilityGrade", is("EXCELENTE")))
                .andExpect(jsonPath("$.meetsTargetAbove85", is(true)));

        // Participante 2: Score SUS = 87.50 (Meta > 85 atingida)
        SubmitSusEvaluationRequest evalB = new SubmitSusEvaluationRequest(
                SusPlatform.MOBILE_ANDROID,
                "GRUPO_FOCAL_ARACAJU_T1",
                5, 2, 5, 2, 5, 2, 5, 2, 4, 1,
                "Muito simples no celular!"
        );

        mockMvc.perform(post("/api/v1/telemetry/sus")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userB.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(evalB)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.susScore", closeTo(87.5, 0.01)))
                .andExpect(jsonPath("$.usabilityGrade", is("EXCELENTE")))
                .andExpect(jsonPath("$.meetsTargetAbove85", is(true)));

        // Verifica persistência no banco
        List<SusEvaluation> persistedA = susEvaluationRepository.findByUserIdOrderByCreatedAtDesc(userA.userId());
        assertThat(persistedA).hasSize(1);
        assertThat(persistedA.get(0).getSusScore()).isEqualByComparingTo("95.00");

        // Consulta histórico individual /me
        mockMvc.perform(get("/api/v1/telemetry/sus/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userA.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].susScore", closeTo(95.0, 0.01)));

        // Usuário comum (ROLE_USER) NÃO pode consultar o painel agregado /summary -> 403 Forbidden
        mockMvc.perform(get("/api/v1/telemetry/sus/summary")
                        .param("cohort", "GRUPO_FOCAL_ARACAJU_T1")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userA.accessToken()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code", is("FORBIDDEN")));

        // Administrador (ROLE_ADMIN) acessa resumo agregado em SQL do Grupo Focal 50+ (média = (95 + 87.5) / 2 = 91.25 >= 85)
        AuthResponse admin = registerPrivilegedUser("sus.admin@beyondtime.com.br", "79995010099", "SenhaAdmin2026!", "ADMIN");

        mockMvc.perform(get("/api/v1/telemetry/sus/summary")
                        .param("cohort", "GRUPO_FOCAL_ARACAJU_T1")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + admin.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalResponses", is(2)))
                .andExpect(jsonPath("$.averageSusScore", closeTo(91.25, 0.01)))
                .andExpect(jsonPath("$.minSusScore", closeTo(87.5, 0.01)))
                .andExpect(jsonPath("$.maxSusScore", closeTo(95.0, 0.01)))
                .andExpect(jsonPath("$.targetScore", closeTo(85.0, 0.01)))
                .andExpect(jsonPath("$.meetsTargetAbove85", is(true)))
                .andExpect(jsonPath("$.percentageAboveTarget", closeTo(100.0, 0.01)))
                .andExpect(jsonPath("$.gradeBreakdown.EXCELENTE", is(2)))
                .andExpect(jsonPath("$.averageByQuestion.q1", closeTo(5.0, 0.01)))
                .andExpect(jsonPath("$.averageByQuestion.q2", closeTo(1.5, 0.01)));

        // Consulta global em SQL (sem filtro de cohort) também funciona para ADMIN
        mockMvc.perform(get("/api/v1/telemetry/sus/summary")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + admin.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalResponses", is(2)))
                .andExpect(jsonPath("$.averageSusScore", closeTo(91.25, 0.01)));
    }

    @Test
    void shouldRejectInvalidAnswerRangeAndXssPayload() throws Exception {
        AuthResponse user = registerUser("sus.validacao@beyondtime.com.br", "79995010003", "SenhaSus2026!", 62);

        SubmitSusEvaluationRequest invalidRange = new SubmitSusEvaluationRequest(
                SusPlatform.WEB, "GRUPO_FOCAL_50PLUS_SE",
                6, 1, 5, 1, 5, 1, 5, 1, 5, 1, null
        );
        mockMvc.perform(post("/api/v1/telemetry/sus")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + user.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRange)))
                .andExpect(status().isBadRequest());

        SubmitSusEvaluationRequest xssAttempt = new SubmitSusEvaluationRequest(
                SusPlatform.WEB, "GRUPO_FOCAL_50PLUS_SE",
                5, 1, 5, 1, 5, 1, 5, 1, 5, 1, "<script>alert(1)</script>"
        );
        mockMvc.perform(post("/api/v1/telemetry/sus")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + user.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(xssAttempt)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("XSS_PAYLOAD_DETECTED")));
    }

    @Test
    void shouldUseDefaultsReturnEmptyCohortSummaryAndCleanupOnAccountDeletion() throws Exception {
        AuthResponse user = registerUser("sus.defaults@beyondtime.com.br", "79995010004", "SenhaSus2026!", 67);

        // Envia sem platform e sem cohort -> deve aplicar defaults WEB e GRUPO_FOCAL_50PLUS_SE
        SubmitSusEvaluationRequest minimalPayload = new SubmitSusEvaluationRequest(
                null,
                "   ",
                4, 2, 4, 2, 4, 2, 4, 2, 4, 2,
                "   "
        );

        mockMvc.perform(post("/api/v1/telemetry/sus")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + user.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(minimalPayload)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.platform", is("WEB")))
                .andExpect(jsonPath("$.focusGroupCohort", is("GRUPO_FOCAL_50PLUS_SE")))
                .andExpect(jsonPath("$.susScore", closeTo(75.0, 0.01)))
                .andExpect(jsonPath("$.usabilityGrade", is("BOM")))
                .andExpect(jsonPath("$.meetsTargetAbove85", is(false)));

        // Cohort inexistente retorna resumo zerado sem erro para MODERATOR
        AuthResponse moderator = registerPrivilegedUser("sus.moderator@beyondtime.com.br", "79995010098", "SenhaMod2026!", "MODERATOR");

        mockMvc.perform(get("/api/v1/telemetry/sus/summary")
                        .param("cohort", "TURMA_INEXISTENTE_2026")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + moderator.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalResponses", is(0)))
                .andExpect(jsonPath("$.averageSusScore", closeTo(0.0, 0.01)))
                .andExpect(jsonPath("$.meetsTargetAbove85", is(false)));

        // Exclusão definitiva de conta (LGPD) deve remover as avaliações SUS do usuário
        assertThat(susEvaluationRepository.findByUserIdOrderByCreatedAtDesc(user.userId())).hasSize(1);
        mockMvc.perform(delete("/api/v1/auth/account")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + user.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new DeleteAccountRequest("SenhaSus2026!", true))))
                .andExpect(status().isNoContent());

        assertThat(susEvaluationRepository.findByUserIdOrderByCreatedAtDesc(user.userId())).isEmpty();
    }

    @Test
    void shouldBlockDuplicateCohortSubmissionAndRapidConsecutiveSubmissions() throws Exception {
        AuthResponse user = registerUser("sus.antispam@beyondtime.com.br", "79995010005", "SenhaSus2026!", 61);

        SubmitSusEvaluationRequest firstEval = new SubmitSusEvaluationRequest(
                SusPlatform.WEB,
                "grupo_focal_aracaju_t2",
                5, 2, 5, 2, 4, 2, 5, 2, 4, 1,
                "Primeira avaliação válida (score exato 85.00)."
        );

        // 1º envio: aceito com score 85.00 (>= 85.00 atinge a meta)
        mockMvc.perform(post("/api/v1/telemetry/sus")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + user.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(firstEval)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.focusGroupCohort", is("GRUPO_FOCAL_ARACAJU_T2")))
                .andExpect(jsonPath("$.susScore", closeTo(85.0, 0.01)))
                .andExpect(jsonPath("$.meetsTargetAbove85", is(true)));

        // 2º envio na mesma turma (mesmo mudando caixa): bloqueado com 409 Conflict
        SubmitSusEvaluationRequest duplicateSameCohort = new SubmitSusEvaluationRequest(
                SusPlatform.WEB,
                "GRUPO_FOCAL_ARACAJU_T2",
                5, 1, 5, 1, 5, 1, 5, 1, 5, 1,
                "Tentativa duplicada na mesma turma."
        );
        mockMvc.perform(post("/api/v1/telemetry/sus")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + user.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(duplicateSameCohort)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code", is("SUS_COHORT_ALREADY_EVALUATED")));

        // 3º envio seguido tentando burlar trocando a turma: bloqueado pelo cooldown com 429 Too Many Requests
        SubmitSusEvaluationRequest rapidDifferentCohort = new SubmitSusEvaluationRequest(
                SusPlatform.WEB,
                "GRUPO_FOCAL_OUTRA_TURMA",
                5, 1, 5, 1, 5, 1, 5, 1, 5, 1,
                "Tentativa seguida mudando turma."
        );
        mockMvc.perform(post("/api/v1/telemetry/sus")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + user.accessToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(rapidDifferentCohort)))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code", is("SUS_SUBMISSION_COOLDOWN")));

        // Garante que apenas 1 avaliação foi persistida para o usuário
        assertThat(susEvaluationRepository.findByUserIdOrderByCreatedAtDesc(user.userId())).hasSize(1);
    }

    private AuthResponse registerPrivilegedUser(String email, String phone, String password, String role) throws Exception {
        AuthResponse created = registerUser(email, phone, password, 55);
        entityManager.flush();
        jdbcTemplate.update("UPDATE users SET role = ? WHERE id = ?", role, created.userId());
        entityManager.clear();
        MvcResult loginResult = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(email, password))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(loginResult.getResponse().getContentAsString(), AuthResponse.class);
    }

    private AuthResponse registerUser(String email, String phone, String password, int ageYears) throws Exception {
        RegisterRequest req = new RegisterRequest(
                email,
                phone,
                password,
                LocalDate.now(AgeValidator.SERGIPE_ZONE).minusYears(ageYears)
        );
        MvcResult result = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(), AuthResponse.class);
    }
}
