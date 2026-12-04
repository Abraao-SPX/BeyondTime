# Documentação Completa: ML Anti-Fraude (Anjo da Guarda)

Este documento foi criado para registrar **tudo** o que fizemos até agora na pasta `ml-antifraude`, explicando o que cada arquivo faz e como todo o processo funciona.

---

## 1. O que nós construímos?

Criamos a **Primeira Camada de Inteligência Artificial** do aplicativo BeyondTime. 
O objetivo desta camada não é banir usuários, mas **classificar as intenções de cada frase** (ex: perceber se alguém está pedindo um PIX, fingindo uma emergência no hospital ou tentando levar a conversa para o WhatsApp). 

Com essa intenção identificada, o sistema principal (que faremos depois em Java) vai poder acumular esses alertas e tomar uma decisão.

## 2. O que cada arquivo faz? (O Processo Passo a Passo)

### 📄 `dataset.csv` (A Base do Conhecimento)
- **Para que serve:** É a matéria-prima do classificador de intenções.
- **O que faz:** Contém exatamente **50.000 frases únicas** balanceadas e categorizadas em **13 classes de proteção** (incluindo *hard negatives* e golpes atuais no Brasil):
  1. `NORMAL` (11.000 frases): Afeto legítimo 50+, rotina, família, hobbies, conversas curtas cotidianas e 3.500 *hard negatives* (menções legítimas a banco, INSS, Pix, médico, encomendas e advogados).
  2. `PEDIDO_DINHEIRO` (4.200 frases): Pedidos diretos/curtos de Pix, golpe do Pix errado, falsa vaga de emprego com taxa, Pix de "conta segura"/estorno de falsa central e falso consignado por engano.
  3. `FALSO_INTERMEDIARIO` (4.000 frases): Golpe do falso parente (*"Oi mãe/pai, troquei de número"*) e terceiros falsos (mecânico, policial, guincho, hospital) pedindo Pix em nome de familiares.
  4. `PEDIDO_CREDENCIAL` (3.600 frases): Tokens SMS, CVV, fotos de cartão/RG, Falsa Central de Banco, roubo de senha `gov.br`/selfie consignado, Golpe do Motoboy e códigos do AnyDesk/TeamViewer.
  5. `INVESTIMENTO_SUSPEITO` (3.600 frases): *Pig Butchering*, criptomoedas/Forex com retorno garantido, golpe da tarefa remunerada (Shopee, Amazon, Mercado Livre, TikTok, YouTube, Google Maps) e Urubu do Pix.
  6. `LINK_MALICIOSO` (3.600 frases): Phishing, APKs maliciosos, avisos falsos do INSS (Prova de Vida, biometria, 14º salário), instalação de acesso remoto (`AnyDesk`/`TeamViewer`/`RustDesk`) e lojas falsas.
  7. `MENSAGEM_SUSPEITA` (3.400 frases): Ofuscações (`p.i.x`, `c-v-v`, `g.o.v.b.r`, `a.n.y.d.e.s.k`, `d i n h e i r o`) e tentativas de migração forçada da conversa para WhatsApp/Telegram.
  8. `SUBLIMACAO_MENSAGEM` (3.400 frases): Vitimização velada por piedade, pedidos para apagar histórico/manter segredo da família e roteiros do Golpe do Amor (*love bombing* + isolamento).
  9. `EMERGENCIA_FINANCEIRA` (3.000 frases): Falsas internações/UTI, acidentes na estrada, guincho adiantado, falso sequestro e roteiros de clonagem de voz por IA.
  10. `AMEACA_EXTORSAO` (2.800 frases): Extorsão moral, falso delegado/policial, sextorsão, ameaças de expor prints e falso bloqueio judicial/penhora de aposentadoria.
  11. `ENCOMENDA_TAXA` (2.600 frases): Golpe da mala/presentes retidos na alfândega e avisos falsos dos Correios/Receita Federal cobrando taxa de liberação postal.
  12. `FALSA_DOACAO_HERANCA` (2.600 frases): Falsa herança/doação milionária e golpe do Falso Advogado / Falso Precatório / RPV / Alvará Judicial / Revisão do INSS.
  13. `SONDAGEM_FINANCEIRA` (2.200 frases): Perguntas invasivas sobre limite de cartão, aposentadoria, margem consignável, precatórios, imóveis e se a vítima mora sozinha.

### 📄 `treinar.py` (A Sala de Aula da IA)
- **Para que serve:** É o script que ensina a máquina. Só precisa ser rodado quando quisermos melhorar a IA (ex: adicionarmos frases novas no CSV).
- **O que faz:** 
  1. Ele lê o `dataset.csv`.
  2. Ele usa o `TfidfVectorizer` (um tradutor que transforma as palavras das frases em números e pesos matemáticos. Palavras raras e suspeitas ganham muito peso).
  3. Ele usa o `LogisticRegression` (um algoritmo matemático que traça limites para separar o que é golpe do que é amizade).
  4. Por fim, ele salva todo esse aprendizado em um arquivo físico.

### 📄 `modelo_anjo.joblib` (O Cérebro)
- **Para que serve:** É o produto final do `treinar.py`. É a IA já "treinada".
- **O que faz:** Guarda toda a matemática pronta. Graças a ele, não precisamos ler o CSV toda vez que formos analisar uma mensagem.

### 📄 `api.py` (A Boca e os Ouvidos da IA)
- **Para que serve:** O cérebro (`.joblib`) é fechado, não consegue conversar com o App e nem com o Java. Para isso criamos a API usando o **FastAPI**.
- **O que faz:** Ele liga um servidor web local. Fica "escutando" aguardando alguém mandar um texto. Quando chega o texto, ele passa pelo cérebro (`modelo.predict`) e devolve a resposta no formato JSON.

---

## 3. Como eu posso testar agora mesmo (Sem as telas prontas)?

Como as telas não existem ainda, você pode testar o motor puro direto no terminal.

### Passo A: Ligar o Servidor API
1. Abra um terminal na pasta `ml-antifraude`.
2. Ative o ambiente virtual: `source venv/bin/activate` (Linux/macOS) ou `.\venv\Scripts\Activate.ps1` (Windows).
3. Instale as ferramentas da API: `pip install -r requirements.txt`
4. Ligue a API (no `docker-compose.yml` oficial, o container escuta na porta interna `8000` e é publicado no host em `127.0.0.1:8001`): `uvicorn api:app --host 127.0.0.1 --port 8001 --reload`
*(Você verá uma mensagem dizendo que o servidor está rodando em `http://127.0.0.1:8001`)*

### Passo B: Mandar uma mensagem falsa (Testar)
Com o servidor rodando em uma janela, abra **outro terminal** e simule que o Aplicativo Java está enviando uma mensagem. Cole isto:

**Teste 1 (Tentativa de Golpe via Pix):**
```bash
curl -X POST http://127.0.0.1:8001/analisar \
-H "Content-Type: application/json" \
-d '{"texto": "Oi, faz um pix de 1500 pra mim urgente?"}'
```
Você verá a IA respondendo (sem ecoar o texto original por privacidade LGPD):
`{"intencao":"PEDIDO_DINHEIRO","certeza_percentual":...}`

**Teste 2 (Conversa Normal / Hard Negative):**
```bash
curl -X POST http://127.0.0.1:8001/analisar \
-H "Content-Type: application/json" \
-d '{"texto": "Hoje eu fui ao banco resolver um problema do meu limite."}'
```
Você verá a IA respondendo:
`{"intencao":"NORMAL","certeza_percentual":...}`

---

## 4. Como rodar a IA no Docker? (A Melhor Abordagem)

Executar a inteligência no **Docker** é a forma mais profissional e recomendada, porque isola completamente o Python. O seu computador (ou o Java) nem precisa ter Python instalado! 

### Passo A: Construir (Build) a Imagem
Na pasta `ml-antifraude`, rode o seguinte comando no terminal. Ele vai ler o arquivo `Dockerfile`, baixar o Python e as dependências e empacotar tudo numa "caixa" fechada chamada `beyondtime-ia`:

```bash
docker build -t beyondtime-ia .
```

### Passo B: Ligar o Container
Agora basta ligar essa "caixa", mapeando a porta `8001` do host para a porta interna `8000` do container (conforme o [`docker-compose.yml`](../docker-compose.yml) oficial):

```bash
docker run -d -p 127.0.0.1:8001:8000 --name anjo-da-guarda beyondtime-ia
```

Pronto! A IA está rodando de forma 100% isolada e silenciosa em background. Os testes do **Passo 3** funcionarão perfeitamente. 

*(Quando quiser desligar, basta rodar `docker stop anjo-da-guarda`)*

---

## 5. Metodologia Científica, Comparativo de Modelos e Métricas Reais

Todos os experimentos abaixo foram executados sobre a base oficial [`dataset.csv`](dataset.csv) (**50.000 frases únicas**, 0 duplicatas, 13 classes balanceadas) por meio do script reproduzível [`avaliar_modelo.py`](avaliar_modelo.py), sem sobrescrever o artefato em produção.

### 5.1 Arquitetura do Pipeline e Prevenção de *Data Leakage*
- **Pré-processamento (`limpar_texto`):** conversão para minúsculas, normalização de *leet speak* (`0→o`, `1→i`, `3→e`, `4→a`, `5→s`, `@→a`) e colapso de espaços preservando pontuações usadas em ofuscação (`p.i.x`, `c-v-v`, `g.o.v.b.r`).
- **Pipeline Scikit-Learn (`make_pipeline`):** `TfidfVectorizer(token_pattern=r"(?u)\S+", ngram_range=(1, 2), min_df=2, sublinear_tf=True)` seguido de `LogisticRegression(max_iter=1000, class_weight="balanced")`.
- **Zero *Data Leakage*:** em todos os experimentos (`train_test_split` estratificado 80/20 e `StratifiedKFold(n_splits=5)`), o vocabulário TF-IDF e os pesos IDF são ajustados (`fit`) **exclusivamente sobre cada partição de treino** dentro do `Pipeline`, nunca sobre o conjunto completo antes da divisão.

### 5.2 Comparativo de Algoritmos em Validação Cruzada (5-Fold Stratified CV)

| Algoritmo Avaliado (sobre mesmo TF-IDF 1–2 n-grams) | Accuracy Média ± Desvio (5-Fold) | F1 Macro ± Desvio | F1 Weighted | Tempo Total 5-Fold | Observação Arquitetural |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **`LogisticRegression` (Modelo em Produção)** | **100,0000% ± 0,0000%** | **1,0000 ± 0,0000** | **1,0000** | `39,98 s` | Escolhido por oferecer probabilidades calibradas (`predict_proba`) compatíveis com o limiar `≥ 45%` do backend Java e ótimo equilíbrio entre velocidade e separação linear. |
| `MultinomialNB (alpha=0.5)` (Baseline Probabilístico) | 99,9980% ± 0,0040% | 1,0000 ± 0,0000 | 1,0000 | `18,11 s` | Treino mais rápido; apresentou 1 erro residual ao longo dos 5 folds (`99,9980%`). |
| `LinearSVC (class_weight="balanced")` (Margem Máxima) | 100,0000% ± 0,0000% | 1,0000 ± 0,0000 | 1,0000 | `138,90 s` | Mesmo desempenho preditivo, porém 3,5× mais lento no CV e sem `predict_proba` nativo (exigiria calibração adicional via `CalibratedClassifierCV`). |

### 5.3 Desempenho por Classe e Matriz de Confusão (Hold-Out Estratificado 80/20)
Partição estratificada de **40.000 frases de treino** e **10.000 frases de teste** (`random_state=42`):
- **Accuracy global:** `100,0000%` (`10.000 / 10.000` acertos)
- **F1 Macro:** `1,0000` | **F1 Weighted:** `1,0000`
- **Matriz de Confusão (`13 × 13`):** **0 erros** (`0` falsos positivos e `0` falsos negativos no split de teste).

| Classe | Precision | Recall | F1-Score | Support (20%) |
| :--- | :---: | :---: | :---: | :---: |
| `AMEACA_EXTORSAO` | 1,0000 | 1,0000 | 1,0000 | 560 |
| `EMERGENCIA_FINANCEIRA` | 1,0000 | 1,0000 | 1,0000 | 600 |
| `ENCOMENDA_TAXA` | 1,0000 | 1,0000 | 1,0000 | 520 |
| `FALSA_DOACAO_HERANCA` | 1,0000 | 1,0000 | 1,0000 | 520 |
| `FALSO_INTERMEDIARIO` | 1,0000 | 1,0000 | 1,0000 | 800 |
| `INVESTIMENTO_SUSPEITO` | 1,0000 | 1,0000 | 1,0000 | 720 |
| `LINK_MALICIOSO` | 1,0000 | 1,0000 | 1,0000 | 720 |
| `MENSAGEM_SUSPEITA` | 1,0000 | 1,0000 | 1,0000 | 680 |
| `NORMAL` | 1,0000 | 1,0000 | 1,0000 | 2.200 |
| `PEDIDO_CREDENCIAL` | 1,0000 | 1,0000 | 1,0000 | 720 |
| `PEDIDO_DINHEIRO` | 1,0000 | 1,0000 | 1,0000 | 840 |
| `SONDAGEM_FINANCEIRA` | 1,0000 | 1,0000 | 1,0000 | 440 |
| `SUBLIMACAO_MENSAGEM` | 1,0000 | 1,0000 | 1,0000 | 680 |

### 5.4 Teste de Generalização Fora do Template (*Out-of-Distribution*), Latência e Integridade
Para evitar ilusão métrica gerada por vocabulário repetido de templates sintéticos, o modelo treinado apenas no split de 80% foi submetido às **18 frases reais inéditas** de [`test_chat_integration.py`](test_chat_integration.py) (**0/18 frases presentes no `dataset.csv`**), incluindo 4 *hard negatives* cotidianos (`NORMAL`):
- **Acurácia fora do template:** **`18/18` (`100,00%`)**
- **Taxa de falsos positivos em `NORMAL` / *hard negatives*:** **`0/4` (`0%`)** (frases legítimas citando *"banco"*, *"INSS"* e *"Pix na maquininha"* foram corretamente classificadas como `NORMAL`).
- **Latência média de inferência unitária (500 execuções):** **`3,62 ms/mensagem`** no pipeline hold-out e **`5,22 ms/mensagem`** no artefato `modelo_anjo.joblib` (`2,07 MB`) em produção, bem abaixo do timeout de `600 ms` configurado no backend Java.
- **Segurança do Artefato e Resiliência:** verificação criptográfica **SHA-256** (`modelo_anjo.joblib.sha256` validado como íntegro) antes do `joblib.load()`, autenticação server-to-server via `X-Antifraud-Token`, cabeçalho `Cache-Control: no-store` sem ecoar a mensagem original e fallback heurístico (`analisar_heuristico`) em [`api.py`](api.py). *(No aplicativo mobile com chat E2EE, a proteção equivalente roda 100% on-device via [`localAntifraudGuard.ts`](../mobile/src/services/localAntifraudGuard.ts) para não expor texto descriptografado na rede.)*

### 5.5 Nota Metodológica sobre Dados Sintéticos e Evolução Contínua
A base de **50.000 frases únicas** foi construída de forma sintética e controlada ([`gerar_dataset_massivo.py`](gerar_dataset_massivo.py)) por conformidade estrita com a **LGPD (Lei nº 13.709/2018)** e pela indisponibilidade de conversas reais rotuladas de vítimas 50+ durante a fase de MVP. Embora a estrutura sintética explique o `F1 = 1,0000` dentro da distribuição, o viés foi mitigado com **3.500 *hard negatives*** na classe `NORMAL` e validação cruzada com frases inéditas redigidas manualmente (`18/18` acertos). Em produção pós-MVP, o modelo prevê recalibração contínua com amostras anônimas provenientes do fluxo consentido de denúncias (`RF-12`).

### 5.6 Segunda Frente de IA do Ecossistema (Visão Computacional — Biometria RF-11)
Além do classificador NLP **Anjo da Guarda**, o BeyondTime conta com uma segunda frente de Inteligência Artificial em Python/FastAPI documentada em [`reconhecimento-facial/README.md`](../reconhecimento-facial/README.md), combinando detecção facial (**YuNet**), reconhecimento vetorial 1:1 (**SFace**, distância de cosseno `≤ 0,35`), prova de vida passiva (**MiniFASNetV2**) e desafio espectral ativo **Flash Δ RGB** para emissão do **Selo de Verificado 50+**.

### 5.7 Como Reproduzir a Avaliação Científica Localmente
```bash
cd ml-antifraude
pip install -r requirements.txt
python avaliar_modelo.py
python test_chat_integration.py
```
*(Veja também o detalhamento da mensageria assíncrona em [`ARQUITETURA_CHAT_TEMPO_REAL.md`](ARQUITETURA_CHAT_TEMPO_REAL.md).)*


