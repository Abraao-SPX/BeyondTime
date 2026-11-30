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
            assertThat(s.text().toLowerCase()).doesNotContain("aracaju");
            assertThat(s.text().toLowerCase()).doesNotContain("orla de atalaia");
        });
        assertThat(suggestions).anyMatch(s -> s.text().contains("Lagarto"));
    }

    @Test
    void deveAdaptarTemplatesRegionaisParaMunicipiosDoInteriorDeSergipe() {
        when(safePublicPlaceRepository.findByCityIdAndActiveTrueOrderByNameAsc(6)).thenReturn(List.of());
        when(safePublicPlaceRepository.findByCityIdAndActiveTrueOrderByNameAsc(7)).thenReturn(List.of());
        when(templateRepository.findByActiveTrue()).thenReturn(List.of(
                new IcebreakerTemplate(10, 1, null, "Oi {nome_b}! Você costuma caminhar na Orla de Atalaia?", (short) 9, true),
                new IcebreakerTemplate(11, 2, null, "Olá {nome_b}! Qual prato sergipano você mais gosta?", (short) 8, true)
        ));

        List<IcebreakerSuggestion> itabaiana = fallbackService.generateLocalSuggestions(
                "Clara", List.of(), List.of(), 6, "Itabaiana"
        );
        assertThat(itabaiana).hasSize(3);
        assertThat(itabaiana).anyMatch(s -> s.text().contains("Itabaiana"));
        assertThat(itabaiana).allSatisfy(s -> {
            assertThat(s.wordCount()).isLessThan(20);
            assertThat(s.text().toLowerCase()).doesNotContain("aracaju");
            assertThat(s.text().toLowerCase()).doesNotContain("orla de atalaia");
        });

        List<IcebreakerSuggestion> estancia = fallbackService.generateLocalSuggestions(
                "Roberto", List.of(), List.of(), 7, "Estância"
        );
        assertThat(estancia).hasSize(3);
        assertThat(estancia).anyMatch(s -> s.text().contains("Estância"));
        assertThat(estancia).allSatisfy(s -> {
            assertThat(s.wordCount()).isLessThan(20);
            assertThat(s.text().toLowerCase()).doesNotContain("aracaju");
            assertThat(s.text().toLowerCase()).doesNotContain("orla de atalaia");
        });
    }

    @Test
    void deveSanitizarPrimeiroNomeRemovendoDadosSensiveis() {
        assertThat(LocalIcebreakerFallbackService.sanitizeFirstName("  ana.paula@gmail.com 99999 ")).isEqualTo("Ana");
        assertThat(LocalIcebreakerFallbackService.sanitizeFirstName("12345678900")).isEqualTo("você");
        assertThat(LocalIcebreakerFallbackService.sanitizeFirstName("José Guilherme Nascimento")).isEqualTo("José");
    }
}
