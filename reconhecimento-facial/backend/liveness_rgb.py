"""
Analise temporal e espectral pura (Delta RGB) para prova de vida facial (RF-11).
Separada de dependencias nativas (OpenCV/NumPy) para permitir testes unitarios
deterministas de regressao e anti-spoofing em qualquer ambiente Python 3.11+.
"""

from typing import Sequence

SampleBGR = tuple[float, float, float]


def cor_dominante_frame(
    b: float,
    g: float,
    r: float,
    b_base: float,
    g_base: float,
    r_base: float,
) -> str | None:
    """Identifica o canal dominante sobre o baseline escuro inicial."""
    delta_r = (r - r_base) / r_base
    delta_g = (g - g_base) / g_base
    delta_b = (b - b_base) / b_base

    diff_r = r - r_base
    diff_g = g - g_base
    diff_b = b - b_base

    # Mantem os mesmos limiares calibrados contra fotos estaticas e flashes uniformes.
    if delta_r > max(delta_g, delta_b) * 1.05 and (delta_r > 0.022 or diff_r > 1.4):
        return "VERMELHO"
    if delta_b > max(delta_r, delta_g) * 1.05 and (delta_b > 0.022 or diff_b > 1.4):
        return "AZUL"
    if delta_g > max(delta_r, delta_b) * 1.05 and (delta_g > 0.022 or diff_g > 1.4):
        return "VERDE"
    return None


def contar_cores_na_janela(
    rotulos: Sequence[str | None],
    cores_esperadas: Sequence[str],
) -> int:
    """Conta quantas cores esperadas ocorrem em ordem cronologica na janela informada."""
    num_cores = len(cores_esperadas)
    if num_cores == 0 or len(rotulos) < num_cores * 2:
        return 0

    segmento = max(1, len(rotulos) // num_cores)
    respostas_corretas = 0

    for cor_idx, cor in enumerate(cores_esperadas):
        cor_esperada = cor.strip().upper()
        margem = max(1, segmento // 5) if segmento >= 5 else 0
        inicio = cor_idx * segmento + margem
        fim = (cor_idx + 1) * segmento - margem
        janela = rotulos[inicio : max(inicio + 1, fim)]

        if any(rot == cor_esperada for rot in janela):
            respostas_corretas += 1

    return respostas_corretas


def _media_baseline(fatia: Sequence[SampleBGR]) -> SampleBGR:
    total = float(len(fatia))
    b_base = max(sum(float(v[0]) for v in fatia) / total, 1.0)
    g_base = max(sum(float(v[1]) for v in fatia) / total, 1.0)
    r_base = max(sum(float(v[2]) for v in fatia) / total, 1.0)
    return b_base, g_base, r_base


def avaliar_sequencia_delta_rgb(
    amostras_bgr: Sequence[SampleBGR],
    cores_esperadas: Sequence[str],
) -> tuple[bool, int, str]:
    """
    Valida a prova de vida espectral tolerando cauda escura longa no gravador nativo
    sem afrouxar o bloqueio contra fotos estaticas, flashes brancos ou replays fora de ordem.
    """
    total_frames = len(amostras_bgr)
    if total_frames < 9:
        return False, 0, f"Vídeo muito curto para análise ({total_frames} frames)."

    num_cores = len(cores_esperadas)
    if num_cores == 0:
        return False, 0, "Nenhuma cor esperada informada para prova de vida."

    base_count = max(1, min(6, int(total_frames * 0.10)))
    start_base = _media_baseline(amostras_bgr[:base_count])
    end_base = _media_baseline(amostras_bgr[-base_count:])

    def _avaliar_com_baseline(base: SampleBGR) -> int:
        b_base, g_base, r_base = base
        rotulos = [
            cor_dominante_frame(float(b), float(g), float(r), b_base, g_base, r_base)
            for b, g, r in amostras_bgr
        ]

        # Janela A: janela fixa original (~10% ate ~94% do video).
        start_color_idx = min(base_count, max(1, total_frames - 6))
        end_color_idx = max(start_color_idx + num_cores * 2, int(total_frames * 0.94))
        score_full = contar_cores_na_janela(
            rotulos[start_color_idx : min(total_frames, end_color_idx)],
            cores_esperadas,
        )

        # Janela B: recorte automatico do intervalo ativo com flashes (elimina cauda preta longa).
        if total_frames >= 30:
            active_indices = [
                i
                for i in range(total_frames)
                if rotulos[i] is not None
                and sum(
                    1
                    for j in range(max(0, i - 1), min(total_frames, i + 2))
                    if rotulos[j] is not None
                )
                >= 2
            ]
        else:
            active_indices = [i for i in range(total_frames) if rotulos[i] is not None]

        score_active = 0
        if active_indices:
            first_active = active_indices[0]
            last_active = active_indices[-1]
            if (last_active + 1 - first_active) >= num_cores * 2:
                score_active = contar_cores_na_janela(
                    rotulos[first_active : last_active + 1],
                    cores_esperadas,
                )

        return max(score_full, score_active)

    melhor = _avaliar_com_baseline(start_base)
    minimo_exigido = 2 if num_cores >= 3 else num_cores

    # Fallback para atraso inicial do MediaRecorder: usa o preto da cauda se for mais escuro.
    if melhor < num_cores and sum(end_base) < sum(start_base) * 0.95:
        melhor = max(melhor, _avaliar_com_baseline(end_base))

    if melhor >= minimo_exigido:
        return True, melhor, "Reflexo espectral correspondente à pele real."

    return False, melhor, f"Reflexo não compatível ({melhor}/{num_cores} cores validadas)."
