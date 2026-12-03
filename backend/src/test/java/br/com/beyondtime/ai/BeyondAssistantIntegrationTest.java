package br.com.beyondtime.ai;

import br.com.beyondtime.ai.repository.IcebreakerRequestLogRepository;
import br.com.beyondtime.ai.service.BeyondAssistantService;
import br.com.beyondtime.ai.service.LocalIcebreakerFallbackService;
import br.com.beyondtime.auth.domain.AuthSession;
import br.com.beyondtime.auth.domain.User;
import br.com.beyondtime.auth.repository.AuthSessionRepository;
import br.com.beyondtime.auth.repository.UserRepository;
import br.com.beyondtime.chat.domain.ChatMatch;
import br.com.beyondtime.chat.domain.Conversation;
import br.com.beyondtime.chat.repository.ChatMatchRepository;
import br.com.beyondtime.chat.repository.ConversationRepository;
import br.com.beyondtime.profile.domain.Hobby;
import br.com.beyondtime.profile.domain.Profile;
import br.com.beyondtime.profile.domain.ProfileHobby;
import br.com.beyondtime.profile.domain.ProfileIntent;
import br.com.beyondtime.profile.repository.ConnectionIntentRepository;
import br.com.beyondtime.profile.repository.HobbyRepository;
import br.com.beyondtime.profile.repository.ProfileHobbyRepository;
import br.com.beyondtime.profile.repository.ProfileIntentRepository;
import br.com.beyondtime.profile.repository.ProfileRepository;
import br.com.beyondtime.shared.security.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class BeyondAssistantIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AuthSessionRepository authSessionRepository;

    @Autowired
    private ProfileRepository profileRepository;

    @Autowired
    private HobbyRepository hobbyRepository;

    @Autowired
    private ProfileHobbyRepository profileHobbyRepository;

    @Autowired
    private ConnectionIntentRepository connectionIntentRepository;

    @Autowired
    private ProfileIntentRepository profileIntentRepository;

    @Autowired
    private ChatMatchRepository chatMatchRepository;

    @Autowired
    private ConversationRepository conversationRepository;

    @Autowired
    private IcebreakerRequestLogRepository requestLogRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtService jwtService;

    @Test
    void deveRetornarTresSugestoesSergipanasEGravarAuditoriaParaParticipanteDaConversa() throws Exception {
        User maria = createUser("maria.rf10@beyondtime.com.br");
        User joao = createUser("joao.rf10@beyondtime.com.br");
        User intruso = createUser("intruso.rf10@beyondtime.com.br");

        Profile mariaProfile = new Profile(maria.getId(), "Maria Helena Santos", "Maria", 1, "Bio Maria");
        mariaProfile.grantVerifiedBadge50Plus();
        mariaProfile = profileRepository.save(mariaProfile);

        Profile joaoProfile = new Profile(joao.getId(), "João Carlos Almeida", "João", 1, "Bio João");
        joaoProfile.grantVerifiedBadge50Plus();
        joaoProfile = profileRepository.save(joaoProfile);

        Profile intrusoProfile = new Profile(intruso.getId(), "Carlos Intruso", "Carlos", 1, "Bio Intruso");
        intrusoProfile.grantVerifiedBadge50Plus();
        intrusoProfile = profileRepository.save(intrusoProfile);

        List<Hobby> hobbies = hobbyRepository.findAll();
        assertThat(hobbies).hasSizeGreaterThanOrEqualTo(3);
        for (int i = 0; i < 3; i++) {
            Integer hobbyId = hobbies.get(i).getId();
            profileHobbyRepository.save(new ProfileHobby(mariaProfile.getId(), hobbyId));
            profileHobbyRepository.save(new ProfileHobby(joaoProfile.getId(), hobbyId));
            profileHobbyRepository.save(new ProfileHobby(intrusoProfile.getId(), hobbyId));
        }

        var intents = connectionIntentRepository.findAll();
        if (!intents.isEmpty()) {
            Short intentId = intents.get(0).getId();
            profileIntentRepository.save(new ProfileIntent(mariaProfile.getId(), intentId));
            profileIntentRepository.save(new ProfileIntent(joaoProfile.getId(), intentId));
            profileIntentRepository.save(new ProfileIntent(intrusoProfile.getId(), intentId));
        }

        ChatMatch match = chatMatchRepository.save(new ChatMatch(maria.getId(), joao.getId(), BigDecimal.valueOf(92.5), (short) 3));
        Conversation conversation = conversationRepository.save(new Conversation(match.getId()));

        AuthSession mariaSession = new AuthSession(maria, "email", OffsetDateTime.now().plusDays(1));
        mariaSession.markBiometricVerified(null, OffsetDateTime.now());
        mariaSession = authSessionRepository.save(mariaSession);

        AuthSession intrusoSession = new AuthSession(intruso, "email", OffsetDateTime.now().plusDays(1));
        intrusoSession.markBiometricVerified(null, OffsetDateTime.now());
        intrusoSession = authSessionRepository.save(intrusoSession);

        String mariaToken = jwtService.generateAccessToken(maria, mariaSession.getId());
        String intrusoToken = jwtService.generateAccessToken(intruso, intrusoSession.getId());

        // Sem autenticação -> 401
        mockMvc.perform(post("/api/v1/ai/icebreaker")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"conversationId\":\"" + conversation.getId() + "\"}"))
                .andExpect(status().isUnauthorized());

        // Intruso fora da conversa -> 403 (anti-IDOR)
        mockMvc.perform(post("/api/v1/ai/icebreaker")
                        .header("Authorization", "Bearer " + intrusoToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"conversationId\":\"" + conversation.getId() + "\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CONVERSATION_ACCESS_DENIED"));

        // Participante autorizado -> 200 OK com 3 sugestões < 20 palavras
        mockMvc.perform(post("/api/v1/ai/icebreaker")
                        .header("Authorization", "Bearer " + mariaToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"conversationId\":\"" + conversation.getId() + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.suggestions.length()").value(3))
                .andExpect(jsonPath("$.details.length()").value(3))
                .andExpect(jsonPath("$.source").value(BeyondAssistantService.SOURCE_LOCAL_FALLBACK))
                .andExpect(jsonPath("$.regionContext").value("Sergipe / Aracaju"))
                .andExpect(jsonPath("$.sharedHobbies.length()").value(3));

        var logs = requestLogRepository.findByRequestedByUserIdOrderByCreatedAtDesc(maria.getId());
        assertThat(logs).hasSize(1);
        assertThat(logs.get(0).getSource()).isEqualTo(BeyondAssistantService.SOURCE_LOCAL_FALLBACK);
        assertThat(logs.get(0).getResponseLatencyMs()).isLessThan(1000);
        assertThat(LocalIcebreakerFallbackService.countWords("teste")).isEqualTo(1);
    }

    private User createUser(String email) {
        User user = new User(
                email,
                null,
                passwordEncoder.encode("SenhaSegura50+!"),
                LocalDate.of(1960, 5, 10)
        );
        return userRepository.save(user);
    }
}
