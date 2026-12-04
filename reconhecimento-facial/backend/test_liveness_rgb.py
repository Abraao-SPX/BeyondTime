import itertools
import unittest

from liveness_rgb import avaliar_sequencia_delta_rgb

DARK = (48.0, 50.0, 52.0)

FLASH_MAP = {
    "VERMELHO": (50.0, 52.0, 74.0),
    "AZUL": (74.0, 52.0, 54.0),
    "VERDE": (50.0, 74.0, 54.0),
}


def _simular_amostras(
    cores: list[str],
    fps: int = 30,
    baseline_s: float = 0.6,
    flash_s: float = 1.05,
    tail_s: float = 0.25,
    amostra_mapa: dict[str, tuple[float, float, float]] | None = None,
) -> list[tuple[float, float, float]]:
    mapa = amostra_mapa or FLASH_MAP
    amostras: list[tuple[float, float, float]] = [DARK] * max(0, int(round(fps * baseline_s)))
    for cor in cores:
        amostras.extend([mapa[cor]] * max(1, int(round(fps * flash_s))))
    amostras.extend([DARK] * max(0, int(round(fps * tail_s))))
    return amostras


class TestLivenessRgb(unittest.TestCase):
    def test_video_padrao_4s_aprovado(self) -> None:
        cores = ["AZUL", "VERMELHO", "VERDE"]
        amostras = _simular_amostras(cores, fps=30, baseline_s=0.6, flash_s=1.05, tail_s=0.25)
        ok, score, msg = avaliar_sequencia_delta_rgb(amostras, cores)
        self.assertTrue(ok, msg)
        self.assertEqual(score, 3)

    def test_regressao_apk_10s_com_cauda_preta_longa(self) -> None:
        cores = ["AZUL", "VERMELHO", "VERDE"]
        # 0.55s preto + 3 x 1.05s flashes + 6.30s cauda preta = 10.0s (antes falhava com 1/3)
        amostras = _simular_amostras(cores, fps=30, baseline_s=0.55, flash_s=1.05, tail_s=6.30)
        ok, score, msg = avaliar_sequencia_delta_rgb(amostras, cores)
        self.assertTrue(ok, msg)
        self.assertEqual(score, 3)

    def test_atraso_inicial_mediarecorder_sem_preto_no_inicio(self) -> None:
        cores = ["VERMELHO", "AZUL", "VERDE"]
        amostras = _simular_amostras(cores, fps=30, baseline_s=0.0, flash_s=1.05, tail_s=1.2)
        ok, score, msg = avaliar_sequencia_delta_rgb(amostras, cores)
        self.assertTrue(ok, msg)
        self.assertEqual(score, 3)

    def test_reflexo_sutil_sala_iluminada_com_frame_ruido_isolado_na_cauda(self) -> None:
        cores = ["VERDE", "VERMELHO", "AZUL"]
        base_clara = (140.0, 145.0, 150.0)
        mapa_sutil = {
            "VERDE": (140.0, 150.1, 150.0),      # +3.5% em G
            "VERMELHO": (140.0, 145.0, 155.3),   # +3.5% em R
            "AZUL": (144.9, 145.0, 150.0),       # +3.5% em B
        }
        amostras = [base_clara] * 18
        for cor in cores:
            amostras.extend([mapa_sutil[cor]] * 31)
        # Cauda longa escura/base com 1 frame isolado de ruido no meio
        cauda = [base_clara] * 180
        cauda[120] = mapa_sutil["VERMELHO"]
        amostras.extend(cauda)

        ok, score, msg = avaliar_sequencia_delta_rgb(amostras, cores)
        self.assertTrue(ok, msg)
        self.assertEqual(score, 3)

    def test_foto_estatica_reprovada(self) -> None:
        cores = ["VERMELHO", "AZUL", "VERDE"]
        amostras = [(112.0, 118.0, 125.0)] * 120
        ok, score, _ = avaliar_sequencia_delta_rgb(amostras, cores)
        self.assertFalse(ok)
        self.assertEqual(score, 0)

    def test_flash_branco_exposicao_uniforme_reprovado(self) -> None:
        cores = ["VERMELHO", "AZUL", "VERDE"]
        amostras = [DARK] * 18 + [(80.0, 82.0, 84.0)] * 95 + [DARK] * 10
        ok, score, _ = avaliar_sequencia_delta_rgb(amostras, cores)
        self.assertFalse(ok)
        self.assertEqual(score, 0)

    def test_replay_permutacoes_incorretas_reprovadas_4s_e_10s(self) -> None:
        esperadas = ["VERMELHO", "AZUL", "VERDE"]
        permutacoes_erradas = [
            list(p) for p in itertools.permutations(esperadas) if list(p) != esperadas
        ]
        self.assertEqual(len(permutacoes_erradas), 5)

        for tail_s in (0.25, 6.30):
            for perm in permutacoes_erradas:
                amostras = _simular_amostras(
                    perm, fps=30, baseline_s=0.55, flash_s=1.05, tail_s=tail_s
                )
                ok, score, _ = avaliar_sequencia_delta_rgb(amostras, esperadas)
                self.assertFalse(
                    ok,
                    f"Permutacao errada {perm} deveria falhar contra {esperadas} (tail={tail_s}, score={score})",
                )
                self.assertLessEqual(score, 1)


if __name__ == "__main__":
    unittest.main()
