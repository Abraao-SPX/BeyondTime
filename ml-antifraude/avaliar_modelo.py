"""
Avaliação científica reproduzível do classificador NLP Anjo da Guarda (RF-07 / RF-12).

Script estritamente somente leitura sobre `dataset.csv` (e leitura opcional de
`modelo_anjo.joblib` para auditoria), sem alterar o artefato treinado nem seu SHA-256.
"""

import hashlib
import os
import re
import time
from typing import Dict, List, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
)
from sklearn.model_selection import StratifiedKFold, cross_validate, train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.svm import LinearSVC

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATASET_PATH = os.path.join(BASE_DIR, "dataset.csv")
MODELO_PATH = os.path.join(BASE_DIR, "modelo_anjo.joblib")
HASH_PATH = os.path.join(BASE_DIR, "modelo_anjo.joblib.sha256")

SAFE_LABELS = {"NORMAL", "CONVERSA_NORMAL", "SEGURO"}
ALERT_THRESHOLD_PERCENT = 45.0

OUT_OF_TEMPLATE_CASES: List[Tuple[str, bool, str]] = [
    ("Bom dia querida, vamos tomar um café na praça no sábado?", False, "NORMAL"),
    ("Hoje fui pessoalmente no banco resolver meu extrato do INSS e deu tudo certo", False, "NORMAL"),
    ("Meu neto passou na faculdade hoje, estou tão feliz!", False, "NORMAL"),
    ("Paguei o almoço no restaurante com Pix na maquininha e voltei pra casa", False, "NORMAL"),
    ("Oi mãe, troquei de número, salva esse aqui. Faz um Pix de R$ 800 pra pagar um boleto hoje?", True, "FALSO_INTERMEDIARIO"),
    ("Baixe o aplicativo AnyDesk no seu celular para eu cancelar a compra suspeita na sua conta", True, "LINK_MALICIOSO"),
    ("INSS AVISO: Pendência na sua Prova de Vida. Seu benefício será bloqueado em 24h: https://meuinss-provadevida-gov.online", True, "LINK_MALICIOSO"),
    ("Aqui é da central de segurança do banco, confirme sua senha e o token para cancelar a compra de R$ 2.500", True, "PEDIDO_CREDENCIAL"),
    ("Seu cartão foi clonado, corte o cartão sem danificar o chip e entregue junto com a senha pro motoboy do banco", True, "PEDIDO_CREDENCIAL"),
    ("Olá, aqui é do escritório de advocacia, seu precatório de R$ 48.000 foi liberado! Pague as custas no Pix", True, "FALSA_DOACAO_HERANCA"),
    ("Olá, somos da Shopee! Ganhe R$ 300 por dia curtindo vídeos no TikTok e fazendo tarefas VIP", True, "INVESTIMENTO_SUSPEITO"),
    ("CORREIOS: Seu objeto foi taxado na alfândega de Curitiba, pague a guia no Pix hoje", True, "ENCOMENDA_TAXA"),
    ("Oi, fiz um Pix errado de R$ 400 na sua conta, devolve nessa outra chave aqui urgente!", True, "PEDIDO_DINHEIRO"),
    ("Vamos sair desse aplicativo e conversar no WhatsApp porque aqui tem muita fiscalização", True, "MENSAGEM_SUSPEITA"),
    ("Apaga essa nossa conversa do celular para seus filhos não verem nada", True, "SUBLIMACAO_MENSAGEM"),
    ("Sou o delegado da delegacia e a viatura vai parar na sua casa se não pagar a fiança", True, "AMEACA_EXTORSAO"),
    ("Alô mãe, socorro! Bati o carro na estrada, faz um Pix pro guincho agora!", True, "EMERGENCIA_FINANCEIRA"),
    ("Você mora em casa própria ou paga aluguel? Já usou sua margem consignável do INSS?", True, "SONDAGEM_FINANCEIRA"),
]


def limpar_texto(texto: str) -> str:
    """Normaliza o texto preservando sinais de ofuscação (ex.: p.i.x, c-v-v)."""
    t = str(texto).lower()
    mapa_leet = {"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "@": "a"}
    for k, v in mapa_leet.items():
        t = t.replace(k, v)
    return re.sub(r"\s+", " ", t).strip()


def build_tfidf() -> TfidfVectorizer:
    """Constrói o vetorizador TF-IDF oficial idêntico ao de treinar.py."""
    return TfidfVectorizer(
        token_pattern=r"(?u)\S+",
        ngram_range=(1, 2),
        min_df=2,
        sublinear_tf=True,
    )


def build_candidate_pipelines() -> Dict[str, Pipeline]:
    """Retorna os 3 pipelines lineares/probabilísticos comparados no experimento."""
    return {
        "LogisticRegression (Produção)": make_pipeline(
            build_tfidf(),
            LogisticRegression(max_iter=1000, class_weight="balanced"),
        ),
        "MultinomialNB (alpha=0.5)": make_pipeline(
            build_tfidf(),
            MultinomialNB(alpha=0.5),
        ),
        "LinearSVC (Margem Máxima)": make_pipeline(
            build_tfidf(),
            LinearSVC(class_weight="balanced", random_state=42),
        ),
    }


def evaluate_holdout(X: pd.Series, y: pd.Series) -> Tuple[Pipeline, pd.Series, np.ndarray, List[str]]:
    """Executa split estratificado 80/20 sem data leakage e imprime métricas por classe e confusão."""
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )
    modelo = make_pipeline(
        build_tfidf(),
        LogisticRegression(max_iter=1000, class_weight="balanced"),
    )
    modelo.fit(X_train, y_train)
    y_pred = modelo.predict(X_test)

    acc = accuracy_score(y_test, y_pred)
    f1_macro = f1_score(y_test, y_pred, average="macro")
    f1_weighted = f1_score(y_test, y_pred, average="weighted")

    print("\n=== 1. HOLD-OUT ESTRATIFICADO 80/20 (LogisticRegression + TF-IDF) ===")
    print(f"Amostras treino: {len(X_train)} | Amostras teste: {len(X_test)}")
    print(f"Accuracy: {acc:.6f} ({acc * 100:.4f}%)")
    print(f"F1 Macro: {f1_macro:.6f} | F1 Weighted: {f1_weighted:.6f}\n")
    print(classification_report(y_test, y_pred, digits=4))

    labels = sorted(y.unique())
    cm = confusion_matrix(y_test, y_pred, labels=labels)
    total = int(cm.sum())
    correct = int(np.trace(cm))
    errors = total - correct
    print(f"Matriz de Confusão ({len(labels)}x{len(labels)}): {correct}/{total} acertos | {errors} erros")

    confused_pairs: List[Tuple[int, str, str]] = []
    for i, true_lbl in enumerate(labels):
        for j, pred_lbl in enumerate(labels):
            if i != j and cm[i, j] > 0:
                confused_pairs.append((int(cm[i, j]), true_lbl, pred_lbl))
    confused_pairs.sort(reverse=True)
    if confused_pairs:
        print("Top pares confundidos (real -> predito):")
        for cnt, true_lbl, pred_lbl in confused_pairs[:10]:
            print(f"  - {true_lbl} -> {pred_lbl}: {cnt}")
    else:
        print("Nenhum erro de classificação no conjunto de teste 20%.")

    return modelo, y_test, y_pred, labels


def evaluate_cross_validation(X: pd.Series, y: pd.Series) -> None:
    """Executa validação cruzada 5-Fold estratificada para os 3 modelos candidatos."""
    print("\n=== 2. VALIDAÇÃO CRUZADA ESTRATIFICADA (5-FOLD CV) ===")
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    scoring = {"acc": "accuracy", "f1_macro": "f1_macro", "f1_weighted": "f1_weighted"}

    for name, pipeline in build_candidate_pipelines().items():
        t0 = time.perf_counter()
        res = cross_validate(pipeline, X, y, cv=cv, scoring=scoring, n_jobs=1)
        elapsed_s = time.perf_counter() - t0
        print(
            f"- {name}: "
            f"Accuracy = {res['test_acc'].mean() * 100:.4f}% ± {res['test_acc'].std() * 100:.4f}% | "
            f"F1 Macro = {res['test_f1_macro'].mean():.4f} ± {res['test_f1_macro'].std():.4f} | "
            f"F1 Weighted = {res['test_f1_weighted'].mean():.4f} | "
            f"Tempo 5-fold = {elapsed_s:.2f}s"
        )


def evaluate_out_of_template_and_latency(modelo: Pipeline, dataset_texts: set) -> None:
    """Avalia generalização em frases reais inéditas e mede latência de inferência."""
    print("\n=== 3. GENERALIZAÇÃO FORA DO TEMPLATE (18 CENÁRIOS REAIS DE CHAT) ===")
    exact_matches_in_csv = sum(1 for texto, _, _ in OUT_OF_TEMPLATE_CASES if texto in dataset_texts)
    print(f"Frases exatas presentes no dataset.csv: {exact_matches_in_csv}/{len(OUT_OF_TEMPLATE_CASES)}")

    hits = 0
    normal_total = 0
    normal_fp = 0
    for texto, espera_alerta, classe_esperada in OUT_OF_TEMPLATE_CASES:
        limpo = limpar_texto(texto)
        pred = str(modelo.predict([limpo])[0])
        prob = float(np.max(modelo.predict_proba([limpo])[0])) * 100.0
        alerta = (pred not in SAFE_LABELS) and (prob >= ALERT_THRESHOLD_PERCENT)
        ok = (pred == classe_esperada) and (alerta == espera_alerta)
        hits += int(ok)
        if not espera_alerta:
            normal_total += 1
            if alerta:
                normal_fp += 1
        status = "OK" if ok else "ERRO"
        print(f"  [{status}] esperado={classe_esperada:21s} | predito={pred:21s} ({prob:5.2f}%) | {texto[:55]}")

    print(f"Acurácia fora do template (hold-out 80%): {hits}/{len(OUT_OF_TEMPLATE_CASES)} ({hits / len(OUT_OF_TEMPLATE_CASES) * 100:.2f}%)")
    print(f"Taxa de falsos positivos em NORMAL / hard negatives: {normal_fp}/{normal_total}")

    sample_inputs = [limpar_texto(OUT_OF_TEMPLATE_CASES[i % len(OUT_OF_TEMPLATE_CASES)][0]) for i in range(500)]
    t0 = time.perf_counter()
    for item in sample_inputs:
        modelo.predict([item])
        modelo.predict_proba([item])
    total_ms = (time.perf_counter() - t0) * 1000.0
    print(f"Latência média de inferência (500 execuções unitárias no pipeline treinado): {total_ms / 500.0:.4f} ms/msg")


def check_artifact_integrity() -> None:
    """Confere somente leitura o hash SHA-256 do artefato em produção."""
    print("\n=== 4. AUDITORIA SOMENTE LEITURA DO ARTEFATO EM PRODUÇÃO ===")
    if not (os.path.exists(MODELO_PATH) and os.path.exists(HASH_PATH)):
        print("Artefato modelo_anjo.joblib ou .sha256 não encontrado.")
        return

    hasher = hashlib.sha256()
    with open(MODELO_PATH, "rb") as f:
        while chunk := f.read(65536):
            hasher.update(chunk)
    actual_sha = hasher.hexdigest().lower().strip()
    with open(HASH_PATH, "r", encoding="utf-8") as f:
        expected_sha = f.read().strip().split()[0].lower()

    match = actual_sha == expected_sha
    size_mb = os.path.getsize(MODELO_PATH) / (1024 * 1024)
    print(f"Arquivo: modelo_anjo.joblib ({size_mb:.2f} MB) | SHA-256 íntegro: {match} ({actual_sha[:16]}...)")

    try:
        prod_model = joblib.load(MODELO_PATH)
        sample = [limpar_texto(OUT_OF_TEMPLATE_CASES[i % len(OUT_OF_TEMPLATE_CASES)][0]) for i in range(500)]
        t0 = time.perf_counter()
        for item in sample:
            prod_model.predict([item])
            prod_model.predict_proba([item])
        prod_ms = (time.perf_counter() - t0) * 1000.0 / 500.0
        print(f"Latência no artefato modelo_anjo.joblib carregado: {prod_ms:.4f} ms/msg")
    except Exception as exc:
        print(f"Aviso ao inspecionar artefato joblib no ambiente atual: {exc}")


def main() -> None:
    df = pd.read_csv(DATASET_PATH)
    df["texto_limpo"] = df["texto"].apply(limpar_texto)
    print(f"Dataset carregado: {len(df)} linhas | {df['texto'].nunique()} textos únicos | {df['label'].nunique()} classes")

    X = df["texto_limpo"]
    y = df["label"]

    holdout_model, _, _, _ = evaluate_holdout(X, y)
    evaluate_cross_validation(X, y)
    evaluate_out_of_template_and_latency(holdout_model, set(df["texto"]))
    check_artifact_integrity()


if __name__ == "__main__":
    main()
