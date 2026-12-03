package br.com.beyondtime.lgpd;

import br.com.beyondtime.auth.domain.User;
import br.com.beyondtime.auth.repository.LgpdDataRequestRepository;
import br.com.beyondtime.auth.repository.UserRepository;
import br.com.beyondtime.profile.domain.Hobby;
import br.com.beyondtime.profile.domain.Profile;
import br.com.beyondtime.profile.domain.ProfileHobby;
import br.com.beyondtime.profile.repository.HobbyRepository;
import br.com.beyondtime.profile.repository.ProfileHobbyRepository;
import br.com.beyondtime.profile.repository.ProfileRepository;
import br.com.beyondtime.shared.security.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class LgpdPrivacyExportIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ProfileRepository profileRepository;

    @Autowired
    private HobbyRepository hobbyRepository;

    @Autowired
    private ProfileHobbyRepository profileHobbyRepository;

    @Autowired
    private LgpdDataRequestRepository lgpdDataRequestRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtService jwtService;

    @Test
    void deveExportarDadosJsonDoTitularSemSegredosERegistrarAuditoriaLgpd() throws Exception {
        User titular = userRepository.save(new User(
                "helena.lgpd@beyondtime.com.br",
                "79999990000",
                passwordEncoder.encode("SenhaSuperSecreta50+!"),
                LocalDate.of(1958, 3, 15)
        ));
        Profile profile = profileRepository.save(new Profile(
                titular.getId(),
                "Helena Maria",
                "Helena",
                1,
                "Amo música e caminhadas em Aracaju."
        ));

        List<Hobby> hobbies = hobbyRepository.findAll();
        for (int i = 0; i < 3; i++) {
            profileHobbyRepository.save(new ProfileHobby(profile.getId(), hobbies.get(i).getId()));
        }

        String token = jwtService.generateAccessToken(titular);

        // Sem autenticação -> 401
        mockMvc.perform(get("/api/v1/lgpd/export"))
                .andExpect(status().isUnauthorized());

        // Autenticado -> 200 OK com dados completos e sem hash de senha
        MvcResult result = mockMvc.perform(get("/api/v1/lgpd/export?download=true")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, org.hamcrest.Matchers.containsString("beyondtime-meus-dados-lgpd.json")))
                .andExpect(jsonPath("$.schemaVersion").value("1.0"))
                .andExpect(jsonPath("$.account.email").value("helena.lgpd@beyondtime.com.br"))
                .andExpect(jsonPath("$.profile.displayName").value("Helena Maria"))
                .andExpect(jsonPath("$.profile.city").value("Aracaju"))
                .andExpect(jsonPath("$.profile.hobbies.length()").value(3))
                .andExpect(jsonPath("$.securityAndPrivacy.lgpdRequestsHistory[0].requestType").value("EXPORT_DATA_JSON"))
                .andReturn();

        String body = result.getResponse().getContentAsString();
        assertThat(body).doesNotContain("passwordHash");
        assertThat(body).doesNotContain("$2a$");
        assertThat(body).doesNotContain("SenhaSuperSecreta");

        var requests = lgpdDataRequestRepository.findByUserIdOrderByCreatedAtDesc(titular.getId());
        assertThat(requests).hasSize(1);
        assertThat(requests.get(0).getRequestType()).isEqualTo("EXPORT_DATA_JSON");
        assertThat(requests.get(0).getStatus()).isEqualTo("COMPLETED");
    }
}
