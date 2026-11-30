package br.com.beyondtime.ai.service;

import br.com.beyondtime.ai.dto.IcebreakerRequest;
import br.com.beyondtime.ai.dto.IcebreakerResponse;
import br.com.beyondtime.ai.dto.IcebreakerSuggestion;
import br.com.beyondtime.ai.repository.IcebreakerRequestLogRepository;
import br.com.beyondtime.chat.domain.ChatMatch;
import br.com.beyondtime.chat.domain.Conversation;
import br.com.beyondtime.chat.repository.ChatMatchRepository;
import br.com.beyondtime.chat.repository.ChatUserBlockRepository;
import br.com.beyondtime.chat.repository.ConversationRepository;
import br.com.beyondtime.location.domain.City;
import br.com.beyondtime.location.repository.CityRepository;
import br.com.beyondtime.profile.domain.Profile;
import br.com.beyondtime.profile.repository.HobbyRepository;
import br.com.beyondtime.profile.repository.ProfileHobbyRepository;
import br.com.beyondtime.profile.repository.ProfileRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BeyondAssistantServiceExecutorTest {

    @Mock private ConversationRepository conversationRepository;
    @Mock private ChatMatchRepository chatMatchRepository;
    @Mock private ChatUserBlockRepository chatUserBlockRepository;
    @Mock private ProfileRepository profileRepository;
    @Mock private ProfileHobbyRepository profileHobbyRepository;
    @Mock private HobbyRepository hobbyRepository;
    @Mock private CityRepository cityRepository;
    @Mock private IcebreakerRequestLogRepository requestLogRepository;
    @Mock private ExternalLlmIcebreakerClient externalLlmClient;
    @Mock private LocalIcebreakerFallbackService localFallbackService;

    @Test
    void deveUsarPoolElasticoSemFilaIlimitadaEFazerFailFastQuandoSaturado() throws Exception {
        BeyondAssistantService service = new BeyondAssistantService(
                conversationRepository,
                chatMatchRepository,
                chatUserBlockRepository,
                profileRepository,
                profileHobbyRepository,
                hobbyRepository,
                cityRepository,
                requestLogRepository,
                externalLlmClient,
                localFallbackService,
                2000,
                2,
                2
        );

        try {
            ThreadPoolExecutor executor = service.getLlmExecutor();
            assertThat(executor.getCorePoolSize()).isEqualTo(2);
            assertThat(executor.getMaximumPoolSize()).isEqualTo(2);
            assertThat(executor.getQueue()).isInstanceOf(SynchronousQueue.class);
            assertThat(executor.allowsCoreThreadTimeOut()).isTrue();

            UUID userA = UUID.randomUUID();
            UUID userB = UUID.randomUUID();
            UUID matchId = UUID.randomUUID();
            UUID convId = UUID.randomUUID();

            ChatMatch match = new ChatMatch(userA, userB, BigDecimal.TEN, (short) 1);
            Conversation conv = new Conversation(matchId);
            Profile profileA = new Profile(userA, "Maria Souza", "Maria", 6, "Bio A");
            Profile profileB = new Profile(userB, "José Silva", "José", 6, "Bio B");

            when(conversationRepository.findById(convId)).thenReturn(Optional.of(conv));
            when(chatMatchRepository.findById(matchId)).thenReturn(Optional.of(match));
            when(chatUserBlockRepository.existsBlockBetween(userA, userB)).thenReturn(false);
            when(profileRepository.findByUserId(userA)).thenReturn(Optional.of(profileA));
            when(profileRepository.findByUserId(userB)).thenReturn(Optional.of(profileB));
            when(profileHobbyRepository.findHobbyIdsByProfileId(any())).thenReturn(List.of());
            when(cityRepository.findById(6)).thenReturn(Optional.of(new City(6, null, "Itabaiana", false, null, null)));
            when(externalLlmClient.isConfigured()).thenReturn(true);
            when(localFallbackService.generateLocalSuggestions(anyString(), anyList(), anyList(), any(), anyString()))
                    .thenReturn(List.of(
                            new IcebreakerSuggestion("Oi José! Que alegria conhecer alguém de Itabaiana.", "ACOLHIMENTO_SERGIPE", 8, null),
                            new IcebreakerSuggestion("Olá José! Como tem sido sua semana em Itabaiana?", "ACOLHIMENTO_SERGIPE", 9, null),
                            new IcebreakerSuggestion("Oi José! Qual tradição de Sergipe você mais aprecia?", "ACOLHIMENTO_SERGIPE", 9, null)
                    ));

            CountDownLatch started = new CountDownLatch(2);
            CountDownLatch release = new CountDownLatch(1);
            for (int i = 0; i < 2; i++) {
                executor.execute(() -> {
                    started.countDown();
                    try {
                        release.await(5, TimeUnit.SECONDS);
                    } catch (InterruptedException ignored) {
                        Thread.currentThread().interrupt();
                    }
                });
            }
            assertThat(started.await(2, TimeUnit.SECONDS)).isTrue();

            long t0 = System.nanoTime();
            IcebreakerResponse response = service.generateIcebreakers(userA, new IcebreakerRequest(convId, null));
            long elapsedMs = (System.nanoTime() - t0) / 1_000_000L;

            release.countDown();

            assertThat(response.source()).isEqualTo(BeyondAssistantService.SOURCE_LOCAL_FALLBACK);
            assertThat(response.regionContext()).isEqualTo("Sergipe / Itabaiana");
            assertThat(response.suggestions()).hasSize(3);
            assertThat(elapsedMs).isLessThan(500L);
        } finally {
            service.shutdownExecutor();
        }
    }
}
