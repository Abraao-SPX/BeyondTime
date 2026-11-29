package br.com.beyondtime.ai.service;

import br.com.beyondtime.ai.domain.IcebreakerTemplate;
import br.com.beyondtime.ai.dto.IcebreakerSuggestion;
import br.com.beyondtime.ai.repository.IcebreakerTemplateRepository;
import br.com.beyondtime.location.domain.SafePublicPlace;
import br.com.beyondtime.location.repository.SafePublicPlaceRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class LocalIcebreakerFallbackServiceTest {

    @Mock
    private IcebreakerTemplateRepository templateRepository;

    @Mock
    private SafePublicPlaceRepository safePublicPlaceRepository;

    @InjectMocks
    private LocalIcebreakerFallbackService fallbackService;

    @Test
    void deveGerarExatamenteTresSugestoesCurtasESemPiiEmMenosDe50ms() {
        when(templateRepository.findByActiveTrueAndHobbyIdIn(anyCollection())).thenReturn(List.of(
                new IcebreakerTemplate(1, 10, 1, "Olá {nome_b}! Vi que também aprecia MPB. Qual música mais marcou sua história?", (short) 13, true),
                new IcebreakerTemplate(2, 11, null, "Oi {nome_b}! Que tal conversarmos sobre plantas e passeios no Parque da Sementeira?", (short) 13, true)
        ));
        when(safePublicPlaceRepository.findByCityIdAndActiveTrueOrderByNameAsc(1)).thenReturn(List.of(
                new SafePublicPlace(1, null, null, "Parque da Sementeira", "PARQUE", "Área verde segura.", true)
        ));

        long startNs = System.nanoTime();
        List<IcebreakerSuggestion> suggestions = fallbackService.generateLocalSuggestions(
                "Maria da Silva 123.456.789-00 maria@email.com",
                List.of(10, 11),
                List.of("MPB", "Jardinagem"),
                1,
                "Aracaju"
        );
        long elapsedMs = (System.nanoTime() - startNs) / 1_000_000L;

        assertThat(suggestions).hasSize(3);
        assertThat(elapsedMs).isLessThan(50L);
        for (IcebreakerSuggestion s : suggestions) {
            assertThat(s.wordCount()).isBetween(1, 19);
            assertThat(LocalIcebreakerFallbackService.countWords(s.text())).isLessThan(20);
            assertThat(s.text()).contains("Maria");
            assertThat(s.text()).doesNotContain("Silva");
            assertThat(s.text()).doesNotContain("123.456");
            assertThat(s.text()).doesNotContain("@");
        }
    }

    @Test
    void deveFuncionarComZeroHobbiesEmComumETabelaVazia() {
        when(safePublicPlaceRepository.findByActiveTrueOrderByNameAsc()).thenReturn(List.of());
        when(templateRepository.findByActiveTrue()).thenReturn(List.of());

        List<IcebreakerSuggestion> suggestions = fallbackService.generateLocalSuggestions(
                "João",
                List.of(),
                List.of(),
                null,
                "Lagarto"
        );

        assertThat(suggestions).hasSize(3);
        assertThat(suggestions).allSatisfy(s -> {
            assertThat(s.wordCount()).isLessThan(20);
            assertThat(s.text()).contains("João");
        });
    }

    @Test
    void deveSanitizarPrimeiroNomeRemovendoDadosSensiveis() {
        assertThat(LocalIcebreakerFallbackService.sanitizeFirstName("  ana.paula@gmail.com 99999 ")).isEqualTo("Ana");
        assertThat(LocalIcebreakerFallbackService.sanitizeFirstName("12345678900")).isEqualTo("você");
        assertThat(LocalIcebreakerFallbackService.sanitizeFirstName("José Guilherme Nascimento")).isEqualTo("José");
    }
}
