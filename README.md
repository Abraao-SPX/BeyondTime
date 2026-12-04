# 💜 BeyondTime — Conexões Além do Tempo

> **Plataforma Web e Mobile de Relacionamento, Convivência, Amizade e Segurança voltada ao público 50+ (*Silver Economy*), com foco inicial no Estado de Sergipe.**

[![Edital](https://img.shields.io/badge/UNINASSAU%20Aracaju-Edital%20n%C2%BA%2002%2F2026-6B21A8)](docs/edital-02-2026-mvp-silver-economy.pdf)
[![Java](https://img.shields.io/badge/Java-21-ED8B00?logo=openjdk&logoColor=white)](backend/pom.xml)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.2.4-6DB33F?logo=springboot&logoColor=white)](backend/pom.xml)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20(3FN--5FN)-4169E1?logo=postgresql&logoColor=white)](backend/src/main/resources/db/migration)
[![React](https://img.shields.io/badge/Web-React%2018%20%2B%20Vite-61DAFB?logo=react&logoColor=black)](site/package.json)
[![React Native](https://img.shields.io/badge/Mobile-React%20Native%20%2B%20Expo-000020?logo=expo&logoColor=white)](mobile/package.json)
[![FastAPI](https://img.shields.io/badge/IA%20%26%20Biometria-Python%203.11%20%2B%20FastAPI-009688?logo=fastapi&logoColor=white)](docker-compose.yml)
[![Anjo da Guarda](https://img.shields.io/badge/IA%20Antifraude-Anjo%20da%20Guarda%20(13%20Classes)-FF6F00)](ml-antifraude/DOCUMENTACAO_IA.md)
[![WCAG AAA](https://img.shields.io/badge/Acessibilidade-WCAG%20AAA%20%7C%2050%2B-1E40AF)](site/src/components/AccessibilityPanelRF09.tsx)
[![LGPD](https://img.shields.io/badge/Privacidade-LGPD%20Compliant-059669)](backend/src/main/java/br/com/beyondtime/lgpd/controller/LgpdPrivacyController.java)

---

## 📑 Sumário

1. [Identificação e Enquadramento Acadêmico](#1-identificação-e-enquadramento-acadêmico)
2. [Visão Geral, Problema, Oportunidade e Público-Alvo](#2-visão-geral-problema-oportunidade-e-público-alvo)
3. [Objetivos e Escopo do MVP](#3-objetivos-e-escopo-do-mvp)
4. [Stack Tecnológica Obrigatória (Item 7.2 do Edital)](#4-stack-tecnológica-obrigatória-item-72-do-edital)
5. [Arquitetura do Ecossistema e Estrutura do Monorepo](#5-arquitetura-do-ecossistema-e-estrutura-do-monorepo)
6. [Roadmap Incremental (3 Ondas) e Matriz de Requisitos (RF01 a RF14)](#6-roadmap-incremental-3-ondas-e-matriz-de-requisitos-rf01-a-rf14)
7. [Inteligência Artificial (Anjo da Guarda), Biometria Facial e Assistente Quebra-Gelo](#7-inteligência-artificial-anjo-da-guarda-biometria-facial-e-assistente-quebra-gelo)
8. [UX Defensiva 50+, Acessibilidade WCAG AAA, Segurança e LGPD](#8-ux-defensiva-50-acessibilidade-wcag-aaa-segurança-e-lgpd)
9. [Persistência Relacional Normalizada (PostgreSQL — 3FN a 5FN)](#9-persistência-relacional-normalizada-postgresql--3fn-a-5fn)
10. [Mapa de Endpoints da API REST e WebSockets (STOMP)](#10-mapa-de-endpoints-da-api-rest-e-websockets-stomp)
11. [Como Executar o Projeto](#11-como-executar-o-projeto)
12. [Testes Automatizados e Integração Contínua (CI/CD)](#12-testes-automatizados-e-integração-contínua-cicd)
13. [Governança de Código, GitFlow, Kanban e Protocolo de Desvio Zero](#13-governança-de-código-gitflow-kanban-e-protocolo-de-desvio-zero)
14. [Equipe Técnica e Evidências de Participação](#14-equipe-técnica-e-evidências-de-participação)
15. [Documentação Oficial, Critérios de Aceite e Checklist de Entrega](#15-documentação-oficial-critérios-de-aceite-e-checklist-de-entrega)

---

## 1. Identificação e Enquadramento Acadêmico

Este projeto foi planejado e desenvolvido com estrita aderência ao **Edital nº 02/2026 — 1º MVP Tópicos Integradores (Silver Economy)** da **UNINASSAU Aracaju** e aos artefatos homologados na *Lean Inception* da equipe.

| Campo | Informação |
| :--- | :--- |
| **Nome do Produto** | **BeyondTime** — *Conexões além do tempo* |
| **Tema** | Solução digital de relacionamento, socialização, amizade e afinidade voltada à população de **50 anos ou mais** no Estado de **Sergipe** (*Silver Economy*). |
| **Proposta de Valor** | Plataforma humanizada para conexão por interesses reais, formação de vínculos autênticos, encontros presenciais seguros em ambientes públicos e combate ao isolamento social do público 50+. |
| **Foco Geográfico Inicial** | Estado de **Sergipe** — Região Metropolitana de Aracaju, Nossa Senhora do Socorro, São Cristóvão, Lagarto e demais municípios sergipanos. |
| **Instituição** | **UNINASSAU Aracaju** — Centro Universitário Maurício de Nassau |
| **Curso / Turma** | Análise e Desenvolvimento de Sistemas (**ADS B**) |
| **Disciplina** | Tópicos Integradores / Laboratório de Empreendimentos Inovadores (2026.2) |
| **Evento / Edital** | **1º MVP Tópicos Integradores – Silver Economy (Edital nº 02/2026)** |
| **Líder do Projeto (PO / SM)** | José Guilherme da Silva Nascimento (Mat. `16034504`) |
| **Equipe Técnica** | José Guilherme da Silva Nascimento, Abraão Silva Paixão, Paulo Rafael Cardoso Santos e Brigitte Lara Rodrigues Pereira da Silva Dantas |

---

## 2. Visão Geral, Problema, Oportunidade e Público-Alvo

### 📌 Visão Geral
O **BeyondTime** é uma plataforma digital Web e Mobile projetada para que pessoas de **50 anos ou mais** construam relacionamentos, amizades e redes de convivência com base em afinidades reais, hobbies e valores compartilhados. Combate a superficialidade dos aplicativos de encontros tradicionais ao oferecer navegação previsível, botões ampliados, acessibilidade dinâmica (**WCAG AAA**), verificação biométrica facial com prova de vida (**Selo de Verificado 50+**) e inteligência artificial empática para quebrar o gelo inicial.

O modelo do projeto prevê **acesso gratuito às funcionalidades essenciais** para o público 50+. A sustentabilidade futura prevê assinaturas *freemium*, parcerias com estabelecimentos culturais e gastronômicos locais e anúncios não invasivos.

### ❗ O Problema
O público sênior (50+) enfrenta barreiras críticas nos aplicativos digitais convencionais:
- **Receio de fraudes e perfis falsos (*catfishing*):** vulnerabilidade a golpes financeiros (*Pix*, falso parente, engenharia social) e falta de comprovação real de identidade.
- **Interfaces poluídas e excludentes:** fontes pequenas, baixo contraste, gestos ocultos (*swipe* obrigatório) que geram cliques acidentais e frustração.
- **Superficialidade e isolamento social:** aplicativos focados apenas em aparência descartável não acolhem quem busca companheirismo após divórcio, viuvez ou aposentadoria.
- **"Efeito tela em branco":** timidez, medo de rejeição e inibição ao tentar iniciar a primeira conversa após um *match*.

### 💡 A Oportunidade
Oferecer uma plataforma segura, acolhedora e regionalizada para Sergipe, combinando **UX Defensiva 50+**, **algoritmo de match por afinidade de hobbies e proximidade**, **verificação facial biométrica anti-spoofing**, **proteção antifraude no chat (Anjo da Guarda)** e o assistente conversacional **BeyondAssistant**, incentivando encontros presenciais seguros em espaços públicos sergipanos (ex.: Parque da Sementeira, Orla de Atalaia, centros culturais).

### 👥 Público-Alvo
- **Público Principal:** Homens e mulheres com **50 anos ou mais**, residentes em Sergipe, ativos, que utilizam smartphone ou computador para tarefas essenciais e buscam companheirismo autêntico (personas de referência da *Lean Inception*: *Mário Silva*, 61 anos, e *Lúcia Maria*).
- **Características Priorizadas:** Busca por segurança, aversão a jogos de desinteresse, necessidade de textos legíveis com alto contraste e preferência por diálogos diretos e respeitosos.
- **Públicos Complementares:** Estabelecimentos comerciais, espaços culturais e eventos locais parceiros em Sergipe para encontros presenciais seguros.

---

## 3. Objetivos e Escopo do MVP

### 🎯 Objetivo Geral
Desenvolver um **MVP Web e Mobile** de relacionamento, convivência e segurança acessível e acolhedor para o público **50+**, com conformidade integral às diretrizes técnicas, arquiteturais, de IA e de governança do **Edital nº 02/2026**.

### ✅ Objetivos Específicos
1. Implementar cadastro enxuto com autenticação segura (**JWT / Refresh Token**, hash **BCrypt**) e login social rápido (**Google / Facebook**), bloqueando automaticamente cadastros com idade inferior a **50 anos**.
2. Desenvolver taxonomia visual de hobbies e estilo de vida (seleção obrigatória de **3 a 10 interesses**) e motor de afinidade por proximidade nos municípios de Sergipe.
3. Oferecer interface com **UX Defensiva 50+** (botões `≥ 48×48dp/px`, confirmação dupla em 2 etapas, botão "Voltar" sempre visível e painel de acessibilidade dinâmica até `160%` com Alto Contraste **WCAG AAA**).
4. Disponibilizar chat de texto simplificado em tempo real via **WebSockets (STOMP)** com criptografia ponta a ponta (**E2EE**), bloqueio/desbloqueio instantâneo e denúncia rápida com congelamento cautelar.
5. Integrar a IA antifraude própria **Anjo da Guarda** (classificador NLP de golpes em 13 classes), o assistente quebra-gelo local **BeyondAssistant** (`< 50 ms`, sem envio de dados para terceiros), **validação facial biométrica** (*Selo de Verificado 50+*) e **Portal de Privacidade LGPD** (exportação JSON e exclusão definitiva).

---

## 4. Stack Tecnológica Obrigatória (Item 7.2 do Edital)

Todas as camadas atendem integralmente às exigências eliminatórias do **Item 7.2 do Edital nº 02/2026** e ao **Protocolo de Desvio Zero**:

| Camada | Exigência do Edital | Tecnologia Implementada no Repositório |
| :--- | :--- | :--- |
| **Back-end Principal** | Java + Spring Boot | **Java 21** + **Spring Boot 3.2.4** + **Spring Security** (JWT `jjwt 0.12.5` + Firebase OAuth2 + BCrypt) + **WebSockets (STOMP)** + **Resilience4j 2.2.0** |
| **ORM & Migrações** | Hibernate | **Hibernate / Spring Data JPA** (`ddl-auto=validate`, `open-in-view=false`) + **Flyway** (`V1` a `V17`) |
| **Banco Relacional** | PostgreSQL, MySQL ou MariaDB | **PostgreSQL 16 (Alpine)** — esquema relacional normalizado da **3FN à 5FN** |
| **Front-end Web** | React | **React 18.3** + **TypeScript 5.6** + **Vite 5.4** + **Nginx** + `@stomp/stompjs` + **Firebase Web SDK 11** + **Vitest** |
| **Front-end Mobile** | React Native | **React Native 0.74** + **Expo Framework (SDK 51 / EAS Update OTA)** + **TypeScript** + `@stomp/stompjs` + `@noble/curves` & `@noble/ciphers` (E2EE) + `expo-camera` + **Vitest** |
| **Inteligência Artificial — Antifraude NLP (RF07 / RF12)** | IA / Proteção contra Golpes | Microsserviço próprio **Anjo da Guarda** em **Python 3.11 + FastAPI + Scikit-Learn** (`TfidfVectorizer` + `LogisticRegression`, 50.000 frases / 13 classes, verificação SHA-256) |
| **Biometria Facial (RF11)** | Prova de Vida / Selo 50+ | Microsserviço **Python 3.11 + FastAPI + OpenCV** (`YuNet` + `SFace` + `MiniFASNetV2` + Flash Espectral Δ RGB + Token JWT HS256) |
| **Assistente Quebra-Gelo (RF10)** | Sugestões Contextuais no Chat | **BeyondAssistant** 100% local no Spring Boot 3 via `LocalIcebreakerFallbackService` (`< 50 ms`), combinando hobbies em comum, templates parametrizados (`icebreaker_templates`) e locais públicos seguros de Sergipe no PostgreSQL (sem dependência de APIs externas) |
| **Infraestrutura & CI** | Reprodutibilidade e Qualidade | **Docker & Docker Compose** (5 serviços com *healthchecks* e isolamento de rede) + **GitHub Actions CI** |

---

## 5. Arquitetura do Ecossistema e Estrutura do Monorepo

### 📐 Diagrama de Arquitetura Geral

```mermaid
flowchart TB
    subgraph Clients["Clientes 50+ (UX Defensiva & WCAG AAA)"]
        Web["Aplicação Web & Landing Page\nReact 18 + Vite + Nginx\nPorta 8085"]
        Mobile["Aplicativo Mobile\nReact Native + Expo + E2EE\nAndroid / iOS"]
    end

    subgraph Core["Backend Principal — Monólito Modular (Java 21 / Spring Boot 3)"]
        API["REST API + Spring Security JWT/OAuth2\nWebSockets STOMP (/ws)\nPorta 8080"]
        Modules["Módulos de Domínio:\nauth | profile | hobby | location | discovery\nchat | ai | biometrics | block | moderation | lgpd"]
        LocalAI["BeyondAssistant (RF10)\nLocalIcebreakerFallbackService (< 50 ms)"]
    end

    subgraph Data["Persistência Relacional (RF04)"]
        PG[("PostgreSQL 16\nSchema Normalizado 3FN–5FN\nFlyway V1–V17 | Porta 5432")]
        Uploads[("Armazenamento Seguro\nAvatares WebP & Mídia E2EE")]
    end

    subgraph AI_Sec["Camada de IA Própria & Biometria (Python / FastAPI)"]
        ML["Microsserviço IA Anjo da Guarda (RF07 / RF12)\nFastAPI + NLP Scikit-Learn (13 Classes / 50k frases)\nPorta 8001"]
        Bio["Microsserviço Biometria Facial (RF11)\nFastAPI + YuNet + SFace + MiniFASNetV2\nPorta 8000"]
    end

    Web -->|HTTPS / REST / WSS STOMP| API
    Mobile -->|HTTPS / REST / WSS STOMP| API
    API --> Modules
    Modules --> PG
    Modules --> Uploads
    Modules -->|POST /api/v1/ai/icebreaker| LocalAI
    LocalAI --> PG
    Modules -->|Proxy Stateless Antifraude| ML
    Modules -->|Validação HS256 / Handoff QR| Bio
```

### 🗂️ Estrutura do Repositório (Monorepo)

```text
BeyondTime/
├── backend/                     # API Principal Java 21 + Spring Boot 3 (Monólito Modular)
│   ├── src/main/java/br/com/beyondtime/
│   │   ├── ai/                  # RF10: BeyondAssistant 100% local (< 50 ms, templates de Sergipe no PostgreSQL)
│   │   ├── auth/                # RF01/RF14: JWT, Refresh 365d, OAuth2 Firebase, Recuperação, Exclusão
│   │   ├── biometrics/          # RF11: Validação HS256, Selo Verificado 50+, Handoff QR Code
│   │   ├── block/               # RF08: Bloqueio/desbloqueio com ocultação mútua instantânea
│   │   ├── chat/                # RF07: WebSocket STOMP, E2EE Vault, Mídia cifrada, Proxy Antifraude
│   │   ├── discovery/           # RF05/RF06: Algoritmo de Match por Afinidade em Sergipe + Modal Duplo
│   │   ├── hobby/               # RF03: Catálogo e taxonomia de hobbies (3 a 10 por perfil)
│   │   ├── lgpd/                # RF13: Portal de Privacidade, exportação JSON e exclusão LGPD
│   │   ├── location/            # Base geográfica de Sergipe (cidades, bairros e locais seguros)
│   │   ├── moderation/          # RF12: Denúncia rápida, congelamento cautelar e auditoria
│   │   ├── profile/             # RF02/RF09: Perfil 50+, upload WebP 400x400 e Acessibilidade
│   │   ├── telemetry/           # RF14: Coleta e cálculo de usabilidade SUS (Grupo Focal 50+)
│   │   └── shared/              # SecurityConfig, RateLimit, RFC 7807, AgeValidator, MandatoryComplianceFilter
│   ├── src/main/resources/db/migration/  # RF04: Migrations Flyway V1 a V17 (PostgreSQL 3FN–5FN)
│   ├── src/test/                # Suíte JUnit 5 + MockMvc (testes unitários e de integração)
│   ├── Dockerfile               # Imagem multi-stage não-root
│   └── pom.xml
├── site/                        # Front-end Web React 18 + TypeScript + Vite + Nginx
│   ├── src/components/          # Landing Page, Onboarding 7 etapas, Acessibilidade RF09, Workspace Wave 2/3
│   ├── src/services/            # Clientes REST, STOMP, E2EE Crypto, Firebase Auth
│   ├── nginx.conf               # Proxy reverso endurecido, CSP, cabeçalhos de segurança
│   └── Dockerfile
├── mobile/                      # Aplicativo Mobile React Native + Expo + TypeScript
│   ├── src/screens/             # Fluxos 50+, Discover, Chat E2EE, Captura Facial RF11, Onboarding
│   ├── src/components/          # Botões ≥ 48dp, Modais Defensivos, Denúncia RF12
│   ├── src/services/            # API REST, E2EE (@noble), Guardião Antifraude Local, Social Auth
│   └── eas.json                 # Perfis EAS Build e EAS Update (OTA)
├── reconhecimento-facial/       # RF11: Microsserviço Python FastAPI (YuNet + SFace + MiniFASNetV2)
│   ├── backend/                 # API REST, modelos ONNX, testes de liveness/estresse/adaptativo
│   └── README.md                # Documentação detalhada da prova de vida espectral
├── ml-antifraude/               # RF12/RF07: Microsserviço Anjo da Guarda (NLP 13 classes, 50k frases)
│   ├── api.py                   # API FastAPI com verificação SHA-256 do modelo_anjo.joblib
│   ├── treinar.py               # Pipeline TF-IDF + LogisticRegression
│   ├── avaliar_modelo.py        # Avaliação científica (hold-out 80/20, 5-Fold CV e generalização)
│   ├── gerar_dataset_massivo.py # Gerador de dataset balanceado com hard negatives
│   └── DOCUMENTACAO_IA.md       # Documentação e métricas reais medidas do modelo NLP
├── docs/                        # Documentação acadêmica oficial do projeto
│   ├── edital-02-2026-mvp-silver-economy.pdf  # Edital nº 02/2026 (UNINASSAU Aracaju)
│   └── relatorio-de-desenvolvimento.md        # Relatório de acompanhamento do Roadmap e evidências
├── site/public/docs/politica-de-governanca-beyondtime.pdf  # Política de Governança v1.0
├── projeto_beyondtime_v5.md     # Visão completa de produto e backlog evolutivo
├── .github/workflows/ci.yml     # Pipeline CI (Backend Maven, Web Vitest/Build, Mobile TS/Vitest, Python)
├── docker-compose.yml           # Orquestração completa dos 5 serviços com healthchecks
└── .env.example                 # Modelo seguro de variáveis de ambiente
```

---

## 6. Roadmap Incremental (3 Ondas) e Matriz de Requisitos (RF01 a RF14)

O desenvolvimento segue o **Sequenciador da Lean Inception** em **3 Releases Incrementais (Ondas)**, sob o **Protocolo de Desvio Zero** (nenhum dos 14 Requisitos Funcionais pode ser descartado ou suprimido).

### 🌊 As 3 Releases Incrementais (Ondas)

| Release / Onda | Objetivo Estratégico | Entregáveis Técnicos Principais | KPIs / Metas do Edital |
| :--- | :--- | :--- | :--- |
| **Release 1 (Onda 1 — Fundação)** | Infraestrutura resiliente, persistência segura e gestão de perfil. | • Arquitetura base (React 18/Vite, React Native/Expo, Spring Boot 3, PostgreSQL).<br>• Banco de dados normalizado (3FN a 5FN) versionado com Flyway.<br>• Autenticação JWT / Refresh Token / OAuth2 Google (e Facebook) + Logout.<br>• Cadastro de Perfil 50+ (bloqueio `< 50 anos`) e Taxonomia de Hobbies (3 a 10). | • Latência Auth `< 200 ms` (`< 2 s` máx.).<br>• 100% esquemas normalizados (3FN+).<br>• Zero falhas de login. |
| **Release 2 (Onda 2 — MVP Principal)** | Regras de negócio, motor de afinidade e mensageria defensiva. | • Algoritmo de Match por Afinidade e Proximidade em Sergipe.<br>• Interface com UX Defensiva (alvos `≥ 48×48dp`, confirmação dupla em 2 etapas).<br>• Chat simplificado em tempo real via WebSockets (STOMP) + E2EE.<br>• Bloqueio/Desbloqueio instantâneo e Painel de Acessibilidade Dinâmica. | • Taxa Match `> 80%`.<br>• Redução de `90%` em cliques acidentais.<br>• Contraste **WCAG AAA**. |
| **Release 3 (Onda 3 — IA, Segurança, LGPD & SUS)** | IA antifraude própria, biometria facial, quebra-gelo local, LGPD e avaliação SUS. | • IA Antifraude **Anjo da Guarda** (NLP 13 classes) + Denúncia Rápida com congelamento cautelar.<br>• Assistente Quebra-Gelo local (**BeyondAssistant**, `< 50 ms` via PostgreSQL).<br>• Validação Facial Biométrica com Prova de Vida e **Selo de Verificado 50+**.<br>• Portal de Privacidade LGPD (Exportação JSON e Exclusão Definitiva em até 48h).<br>• Avaliação de Usabilidade **SUS in-app** para Grupo Focal 50+ (`telemetry`, `V16`). | • Score SUS `≥ 85`.<br>• Detecção fake `> 98%`.<br>• Zero vazamentos LGPD. |

---

### 📋 Matriz Completa de Rastreabilidade dos 14 Requisitos Funcionais (RF01 a RF14)

A tabela abaixo concilia integralmente a **Matriz Técnica do Roadmap do Produto** com a **Tabela Funcional da Documentação Geral do MVP**:

| Código | Requisito (Matriz Técnica) | Correspondência Funcional (Doc. Geral MVP) | Onda | Módulo Técnico | Critério de Aceite Obrigatório |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **RF01** | **Autenticação JWT / OAuth2** | Criação de conta (e-mail/senha BCrypt), login social (Google/Facebook), recuperação de senha e logout. | Onda 1 | `auth` (`Security Service`) | Login em `< 2 s` (meta `< 200 ms`) com emissão de JWT (15 min) e Refresh Token com rotação. |
| **RF02** | **Cadastro de Perfil 50+** | Criação e edição de perfil pessoal com nome, idade (`≥ 50 anos`), bio, fotos (WebP) e localização em Sergipe. | Onda 1 | `profile` / `location` | **Bloqueio automático de cadastro para idade `< 50 anos`** + upload seguro de fotos. |
| **RF03** | **Taxonomia de Hobbies** | Catálogo parametrizado e seleção visual de hobbies e estilo de vida. | Onda 1 | `hobby` (`Master Data`) | **Seleção obrigatória de no mínimo 3 e no máximo 10 hobbies** por perfil. |
| **RF04** | **Persistência Relacional 3FN+** | Modelagem e estruturação do banco PostgreSQL em conformidade estrita com a 3FN (até 5FN). | Onda 1 | `db/migration` (`Database`) | Script DDL Flyway validado (`ddl-auto=validate`) sem anomalias de inserção, atualização ou exclusão. |
| **RF05** | **Match por Afinidade** | Visualização de perfis com cálculo de compatibilidade por hobbies, faixa etária e proximidade em Sergipe. | Onda 2 | `discovery` (`Match Engine`) | Feed ordenado por `% de afinidade` destacando hobbies em comum e cidade/bairro sergipano. |
| **RF06** | **UX Defensiva 50+** | Ação de curtir ou passar com confirmação explícita, botões ampliados e botão "Voltar" sempre visível. | Onda 2 | `site` / `mobile` (`UI`) | Botões `≥ 48×48dp/px`, zero *swipe* obrigatório e **confirmação dupla (modal em 2 etapas)** para curtidas e ações destrutivas. |
| **RF07** | **Chat Simplificado** | Lista de conexões e mensageria direta em tempo real via WebSockets (STOMP) com visualização limpa. | Onda 2 | `chat` (`Chat Service`) | Entrega em tempo real com latência `< 100 ms`, criptografia E2EE e alertas educativos antifraude. |
| **RF08** | **Bloqueio de Contatos** | Bloquear e desbloquear contatos a qualquer momento, cessando conversas imediatamente. | Onda 2 | `block` (`Social Safety`) | **Ocultação mútua imediata** no chat e no feed de descoberta. |
| **RF09** | **Painel de Acessibilidade** | Ajuste global de tamanho de fonte (`100%` a `160%`), **Modo Alto Contraste (WCAG AAA)** e **Modo Noturno**. | Onda 2 | `Accessibility` (`Web/Mobile`) | Alteração instantânea na interface sem recarregar a página, persistida nas preferências do usuário. |
| **RF10** | **Assistente Quebra-Gelo (`BeyondAssistant`)** | Sugestões automáticas de início de conversa e locais públicos seguros em Sergipe 100% locais via PostgreSQL. | Onda 3 | `ai` (`BeyondAssistant`) | Endpoint `POST /api/v1/ai/icebreaker` gerando **3 opções (`< 20 palavras`) com 1 toque** em `< 50 ms`, sem envio de PII para APIs externas. |
| **RF11** | **Biometria Facial e Selo 50+** | Validação facial com prova de vida (*anti-spoofing*) no onboarding atestando perfil real. | Onda 3 | `biometrics` + `reconhecimento-facial` | Concessão do **"Selo de Verificado 50+"** somente após validação aprovada e assinatura HS256 íntegra. |
| **RF12** | **Denúncia Rápida e Moderação** | Canal simplificado no perfil/chat para denunciar perfis ou comportamentos suspeitos. | Onda 3 | `moderation` + `ml-antifraude` | Congelamento/suspensão preventiva cautelar da interação + abertura automática de chamado de auditoria. |
| **RF13** | **Portal de Privacidade LGPD** | Visualização transparente, exportação JSON completa e exclusão definitiva da conta com SLA de até 48h. | Onda 3 | `lgpd` / `auth` (`Data Governance`) | Exportação auditável em **`JSON`** (`GET /api/v1/lgpd/export`) e exclusão definitiva (`DELETE /api/v1/auth/account`) com revogação de sessões e expurgo biométrico em até **48 horas**. |
| **RF14** | **Avaliação de Usabilidade SUS** | Coleta estruturada in-app da escala SUS (10 itens Likert) para o Grupo Focal 50+. | Onda 3 | `telemetry` (`V16`) | Cálculo automático (0–100), proteção contra duplicidade/cooldown e meta institucional **Score SUS `≥ 85`**. |

---

## 7. Inteligência Artificial (Anjo da Guarda), Biometria Facial e Assistente Quebra-Gelo

### 👼 7.1 Anjo da Guarda — IA Classificadora NLP Anti-Fraude no Chat (RF07 / RF12)

O microsserviço [`ml-antifraude/`](ml-antifraude/DOCUMENTACAO_IA.md) é a **camada de Inteligência Artificial própria do BeyondTime**, projetada para proteger o público 50+ contra golpes financeiros e engenharia social em tempo real — 100% executada localmente em container Python, sem depender de APIs externas de terceiros:
- **Dataset e Modelo Próprio:** Pipeline `TfidfVectorizer` + `LogisticRegression` treinado com **50.000 frases balanceadas em 13 classes** (`NORMAL`, `PEDIDO_DINHEIRO`, `FALSO_INTERMEDIARIO`, `PEDIDO_CREDENCIAL`, `INVESTIMENTO_SUSPEITO`, `LINK_MALICIOSO`, `MENSAGEM_SUSPEITA`, `SUBLIMACAO_MENSAGEM`, `EMERGENCIA_FINANCEIRA`, `AMEACA_EXTORSAO`, `ENCOMENDA_TAXA`, `FALSA_DOACAO_HERANCA` e `SONDAGEM_FINANCEIRA`), incluindo *hard negatives* para evitar falsos positivos em conversas legítimas.
- **Integridade de Artefato:** Verificação automática de hash **SHA-256** (`modelo_anjo.joblib.sha256`) antes do carregamento do modelo.
- **Avaliação Científica e Métricas Reais (`avaliar_modelo.py`):** Em validação cruzada estratificada **5-Fold CV** sem *data leakage* dentro do `Pipeline`, o modelo em produção (`LogisticRegression`) obteve **Accuracy `100,0000% ± 0,0000%`** e **F1 Macro `1,0000 ± 0,0000`** (superando `MultinomialNB`: `99,9980%` e sendo `3,5×` mais rápido no CV que `LinearSVC`: `39,98 s` vs `138,90 s`, com probabilidades calibradas nativas); obteve **`10.000/10.000`** acertos no hold-out 80/20 (`0` erros), **`18/18` (`100,00%`)** em frases reais inéditas fora do template (`0/4` falsos positivos em *hard negatives*) e latência média de **`3,62 ms/msg`** (`5,22 ms/msg` no `modelo_anjo.joblib` em produção).
- **Proxy Stateless & Alertas Educativos:** O backend Java aciona a análise em RAM com timeout curto (`600 ms`), exibe **alertas educativos claros** (sem acusar criminalmente) e registra *strikes* de risco (`V15`) para congelamento cautelar preventivo em padrões reincidentes de fraude; no Mobile com E2EE, a proteção roda 100% on-device via [`localAntifraudGuard.ts`](mobile/src/services/localAntifraudGuard.ts).

---

### 🛡️ 7.2 Biometria Facial com Prova de Vida & Selo de Verificado 50+ (RF11)

O microsserviço [`reconhecimento-facial/`](reconhecimento-facial/README.md) implementa verificação biométrica anti-spoofing 100% open source e local:
- **Prova de Vida Ativa (Flash Espectral Δ RGB):** Pisca uma sequência aleatória de cores na tela enquanto captura vídeo curto e valida fisicamente a reflexão de luz na pele do rosto, bloqueando fotos impressas, telas de outros celulares e máscaras.
- **Prova de Vida Passiva (`MiniFASNetV2`):** Rede neural leve contra ataques de apresentação.
- **Detecção e Reconhecimento 1:1 (`YuNet` + `SFace`):** Detecta 5 marcos faciais, alinha em `112×112 px` e valida distância de cosseno (`≤ 0.35`).
- **Handoff Desktop → Mobile via QR Code:** Permite que usuários na versão Web concluam a prova de vida usando a câmera do celular com sessão temporária autenticada (`V14__create_biometric_handoff_sessions.sql`).
- **Selo de Verificado 50+:** Somente concedido após o backend Java validar a assinatura HMAC-SHA256 do token biométrico (com proteção contra replay via `jti` único em `V13`) e isolar vetores biométricos do banco transacional público.

---

### 💬 7.3 `BeyondAssistant` — Assistente Quebra-Gelo 100% Local (RF10)

Combate o *"efeito tela em branco"* e a timidez após o *match* operando **100% localmente no backend Java / PostgreSQL** (sem envio de dados para APIs externas de terceiros):
- **Motor Local (`LocalIcebreakerFallbackService`, `< 50 ms`):** Cruza os hobbies em comum dos dois perfis com a tabela parametrizada `icebreaker_templates` e locais públicos seguros de Sergipe (`safe_public_places`, ex.: *Parque da Sementeira*, *Orla de Atalaia*, *Mercado Municipal*).
- **Privacidade Zero-PII (LGPD):** Sanitiza e utiliza apenas o primeiro nome do contato, hobbies em comum e município sergipano — nunca expõe CPF, sobrenome, telefone, e-mail ou endereço.
- **UX Defensiva 50+:** Retorna exatamente **3 opções curtas (`< 20 palavras`)** em `pt-BR` cortês, que apenas preenchem o campo de mensagem com 1 toque (nunca enviam automaticamente sem confirmação do usuário).

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuário 50+ (Web / Mobile)
    participant API as Spring Boot 3\nPOST /api/v1/ai/icebreaker
    participant Local as LocalIcebreakerFallbackService\n(Motor Local < 50 ms)
    participant PG as PostgreSQL 16\n(icebreaker_templates & safe_public_places)

    U->>API: Clica em "Sugira uma mensagem quebra-gelo" (Bearer JWT)
    API->>API: Valida match ativo, bloqueios e sanitiza primeiro nome (Zero-PII)
    API->>Local: Solicita 3 frases com hobbies em comum + cidade SE
    Local->>PG: Consulta templates parametrizados e locais seguros de Sergipe
    PG-->>Local: Templates e locais compatíveis
    Local-->>API: 3 sugestões corteses (< 20 palavras) em < 50 ms
    API-->>U: Exibe 3 opções (preenchimento com 1 toque, sem envio automático)
```

---

## 8. UX Defensiva 50+, Acessibilidade WCAG AAA, Segurança e LGPD

### ♿ Diretrizes de UX Defensiva e Acessibilidade (RF06 e RF09)
- **Alvos de Toque Ampliados:** Todos os botões e elementos interativos respeitam área mínima de **`48×48dp` (`48×48px`)** com espaçamento generoso.
- **Proibição de Gestos Obrigatórios:** Nenhum fluxo depende de *swipe* (arrastar) ou gestos ocultos; todos os ícones são acompanhados de **rótulo textual claro**.
- **Navegação Previsível:** Botão **"Voltar"** visível em todas as telas internas e linguagem acolhedora em português, sem jargões jovens ou estrangeirismos desnecessários.
- **Confirmação Dupla em 2 Etapas:** Ações de curtir/passar e ações destrutivas (bloquear contato, desfazer conexão, excluir conta) exigem **modal de confirmação explícita** (com temporizador defensivo para ações destrutivas), reduzindo em **90%** cliques acidentais.
- **Painel de Acessibilidade Dinâmica (RF09):** Ajuste escalar de fonte de **`100%` a `160%`**, **Modo de Alto Contraste (WCAG AAA)** projetado para catarata/vista cansada e **Modo Noturno**, com aplicação instantânea sem reload de página.

### 🔐 Segurança da Informação e Conformidade LGPD (RF13 e RF14)
- **Autenticação Robusta:** Senhas com hash **BCrypt**, JWT de curta duração (`15 min`), Refresh Token com rotação e armazenamento em hash **SHA-256**, bloqueio progressivo contra força bruta (`5` tentativas) e Rate Limiting por IP (`LoginRateLimitFilter`) compatível com proxy reverso.
- **Chat Privado com E2EE:** Chaves ponta a ponta com cofre protegido por PIN ou desbloqueio biométrico (`V9`, `V10`) e upload de mídia cifrada.
- **Tratamento de Erros Padronizado:** Respostas de erro no padrão **RFC 7807 (`ProblemDetail`)**, sem vazamento de *stack traces* ou entidades internas (`DTO` via Java `record`).
- **Proteção de Segredos:** Nenhuma chave de API, segredo JWT ou senha é versionada no Git (`.env` no `.gitignore`, containers de aplicação backend/Python rodando com usuário não-root `appuser` e portas internas restritas a `127.0.0.1`).
- **Direitos do Titular (LGPD — Lei nº 13.709/2018):**
  - **Minimização:** Telefone, e-mail e endereço residencial nunca são exibidos publicamente no perfil.
  - **Exportação (`RF13`):** Download completo dos dados pessoais em **`JSON`** via Portal de Privacidade.
  - **Exclusão Definitiva (`RF13`):** Confirmação dupla, deleção lógica imediata com revogação de tokens, remoção biométrica server-to-server e registro de SLA de expurgo/anonimização em até **48 horas**.

---

## 9. Persistência Relacional Normalizada (PostgreSQL — 3FN a 5FN)

O banco de dados relacional PostgreSQL 16 (RF04) é integralmente versionado por **17 migrations Flyway** em [`backend/src/main/resources/db/migration/`](backend/src/main/resources/db/migration/) e validado na inicialização pelo Hibernate (`spring.jpa.hibernate.ddl-auto=validate`):

| Migrations | Escopo e Entregas no Schema |
| :--- | :--- |
| **`V1`** | Schema relacional completo na **3FN–5FN** com **29 tabelas base** e índices estratégicos (usuários, OAuth2, tokens, perfis, fotos, taxonomia de hobbies, geografia de Sergipe, descoberta/matches, conversas/mensagens, bloqueios, denúncias, biometria, ML antifraude, templates de quebra-gelo e auditoria LGPD). |
| **`V2`** | *Seeds* oficiais de Sergipe (`1` estado `SE`, `8` municípios sergipanos, `15` bairros de Aracaju, `5` locais públicos seguros, catálogo inicial de hobbies, intenções de conexão, modelo ML e templates de quebra-gelo `< 20 palavras`). |
| **`V3` – `V4`** | Recuperação de senha com código numérico de 6 dígitos (`password_reset_tokens`) e hardening criptográfico de tokens. |
| **`V5` – `V8`** | Evolução da taxonomia 3FN de hobbies (`RF03`), expansão do catálogo 50+, rate limit de login, cascata de integridade referencial (`ON DELETE CASCADE`) e suporte à exclusão de conta (`RF14`). |
| **`V9` – `V12`** | Cofre criptográfico E2EE do chat (`V9`), desbloqueio biométrico do cofre (`V10`), motivo de bloqueio (`V11`) e índice composto de paginação de mensagens (`V12`). |
| **`V13` – `V15`** | Prevenção de replay biométrico por `jti` único (`V13`), sessões de *handoff* QR Code (`V14`) e tabela de *strikes* de risco antifraude (`V15`). |
| **`V16` – `V17`** | Tabela `sus_evaluations` (`RF14` — Grupo Focal 50+) na `V16`; `auth_sessions` com portão biométrico obrigatório por login, constraints `CHECK` (`chk_users_min_age_50`, `confirmed_via_modal`) e trigger `trg_profile_hobbies_max_10` na `V17`. |

---

## 10. Mapa de Endpoints da API REST e WebSockets (STOMP)

### ☕ Backend Principal (`http://localhost:8080`)

| Módulo / RF | Método & Rota | Descrição |
| :--- | :--- | :--- |
| **Auth (`RF01`)** | `POST /api/v1/auth/register` · `POST /login` · `POST /social` · `POST /refresh` · `POST /logout` | Cadastro 50+, login JWT, login social Firebase (Google/Facebook), rotação de token e logout. |
| **Auth (Senha & LGPD `RF13`)** | `POST /api/v1/auth/forgot-password` · `POST /verify-reset-code` · `POST /reset-password` · `PATCH /change-password` · `GET /me` · `DELETE /account` | Recuperação com código de 6 dígitos, troca de senha, sessão atual e exclusão definitiva LGPD (`RF13`). |
| **Perfil (`RF02`, `RF09`)** | `GET /api/v1/profiles/me` · `PUT /profiles/me` · `POST /profiles/me/avatar` · `GET /profiles/avatars/{filename}` | Gestão do perfil 50+, preferências de acessibilidade e upload seguro de avatar WebP `400×400`. |
| **Hobbies (`RF03`)** | `GET /api/v1/hobbies` · `GET /hobbies/catalog` · `GET/PUT /hobbies/users/{userId}/selection` | Catálogo categorizado de hobbies e validação rígida de **3 a 10 interesses** por perfil. |
| **Sergipe (`RF02`, `RF05`)** | `GET /api/v1/locations/states` · `GET /cities` · `GET /cities/{id}/neighborhoods` · `GET /safe-places` | Municípios sergipanos, bairros e locais públicos seguros sugeridos para encontros. |
| **Match (`RF05`, `RF06`)** | `GET /api/v1/discovery` · `POST /api/v1/matches/like` · `POST /matches/pass` · `GET /matches` | Feed ordenado por `% de afinidade` e interações com exigência de confirmação dupla defensiva. |
| **Chat (`RF07`)** | `GET /api/v1/chat/conversations` · `POST /with/{otherUserId}` · `GET/POST /{id}/messages` · `POST /{id}/read` · `STOMP /chat.send`, `/chat.read` | Mensageria em tempo real via WebSockets (STOMP) + histórico paginado. |
| **Chat E2EE & Mídia** | `GET/PUT /api/v1/chat/keys/me` · `GET /keys/{userId}` · `PUT /keys/me/biometric` · `POST /keys/me/unlock-biometric` · `POST/GET /api/v1/chat/media` | Gestão de chaves públicas E2EE, cofre biométrico/PIN e anexo de mídia cifrada. |
| **Antifraude (`RF07`, `RF12`)** | `POST /api/v1/chat/antifraud/check` | Proxy stateless para análise de risco NLP (Anjo da Guarda) e contagem de strikes cautelares. |
| **Bloqueio (`RF08`)** | `GET /api/v1/blocks` · `POST /api/v1/blocks` · `DELETE /api/v1/blocks/{id}` | Bloqueio e desbloqueio com ocultação mútua instantânea no chat e na descoberta. |
| **BeyondAssistant (`RF10`)** | `POST /api/v1/ai/icebreaker` | Gera **3 frases quebra-gelo (`< 20 palavras`)** 100% localmente em `< 50 ms` via PostgreSQL, sem envio de PII. |
| **Biometria (`RF11`)** | `POST /api/v1/profiles/me/verify-biometrics` · `POST /me/biometrics/handoff` · `POST /me/biometrics/submit-video` · `/api/v1/biometrics/handoff/{token}/*` | Verificação biométrica, *handoff* via QR Code e emissão do **Selo de Verificado 50+**. |
| **Moderação (`RF12`)** | `POST /api/v1/moderation/reports` · `GET /api/v1/moderation/reports/me` | Denúncia rápida com congelamento cautelar imediato da interação e chamado de auditoria. |
| **LGPD (`RF13`)** | `GET /api/v1/lgpd/export` | Exportação estruturada em `application/json` de todos os dados pessoais do titular. |
| **Telemetria SUS (`RF14`)** | `POST /api/v1/telemetry/sus` · `GET /me` · `GET /summary` | Coleta de avaliação SUS 50+ (`Q1`–`Q10`), histórico próprio e resumo agregado (`ADMIN`/`MODERATOR`). |

### 🐍 Microsserviços Python
- **Biometria Facial (`http://localhost:8000`):** `GET /health`, `GET /challenge`, `POST /register`, `POST /verify`, `GET /verify/token/validate`, `POST /detect_face`, `DELETE /users/{user_id}`, `GET /audit/logs`.
- **Anjo da Guarda Antifraude (`http://localhost:8001`):** `GET /health`, `POST /analisar`.

---

## 11. Como Executar o Projeto

### ⚙️ Pré-requisitos
- **Docker** e **Docker Compose** (recomendado para subir todo o ecossistema integrado).
- Para desenvolvimento local fora do Docker: **Java 21 + Maven 3.9+**, **Node.js 20/22 + npm**, **Python 3.11+** e **Expo Go** (para o aplicativo mobile).

### 1️⃣ Clonar o Repositório e Configurar Variáveis de Ambiente

```bash
git clone https://github.com/Abraao-SPX/BeyondTime.git
cd BeyondTime

# Crie o arquivo .env a partir do modelo oficial (NUNCA versione o .env no Git)
cp .env.example .env
```

Edite o `.env` preenchendo ao menos as credenciais obrigatórias:
- `POSTGRES_PASSWORD`: senha do banco PostgreSQL.
- `JWT_SECRET_KEY`: segredo aleatório forte (mínimo 256 bits / 32+ bytes) para autenticação RF01.
- `BIOMETRIA_JWT_SECRET_KEY` e `BIOMETRIA_INTERNAL_API_KEY`: chaves distintas para assinatura e comunicação interna do RF11.
- `ANTIFRAUD_INTERNAL_TOKEN`: segredo interno server-to-server entre o backend Java e o `ml-antifraude` (IA **Anjo da Guarda**).
- *(Opcional)* Variáveis `VITE_FIREBASE_*` / `FIREBASE_PROJECT_ID` para Login Social Google/Facebook e `SPRING_MAIL_*` para envio real de e-mail de recuperação de senha.

### 2️⃣ Execução Completa via Docker Compose (Recomendado)

```bash
docker compose up -d --build
```

Verifique a saúde de todos os containers:

```bash
docker compose ps
```

| Serviço | Container | Porta Local | Finalidade |
| :--- | :--- | :---: | :--- |
| **Site & App Web** | `beyondtime-site` | `http://localhost:8085` | Landing Page institucional + Aplicação Web React 18 (Nginx) |
| **Backend Principal** | `beyondtime-backend` | `http://127.0.0.1:8080` | API REST Spring Boot 3 + WebSockets STOMP |
| **Biometria Facial** | `beyondtime-reconhecimento-facial` | `http://127.0.0.1:8000` | Prova de vida espectral + YuNet/SFace/MiniFASNetV2 |
| **Anjo da Guarda** | `beyondtime-ia` | `http://127.0.0.1:8001` | API FastAPI NLP Antifraude (13 classes) |
| **PostgreSQL 16** | `beyondtime-postgres` | `127.0.0.1:5432` | Banco relacional normalizado (Flyway `V1`–`V17`) |

> **Dica:** Para encerrar os containers mantendo os volumes de dados: `docker compose down`.

### 3️⃣ Execução Local por Módulo (Modo Desenvolvimento)

<details>
<summary><strong>☕ Backend Java 21 + Spring Boot 3</strong></summary>

```bash
# Suba apenas o PostgreSQL no Docker (ou use uma instância local)
docker compose up -d postgres

# Carregue as variáveis do .env e inicie o Spring Boot
set -a && source .env && set +a
cd backend
mvn spring-boot:run
```
</details>

<details>
<summary><strong>🌐 Front-end Web (React 18 + Vite)</strong></summary>

```bash
cd site
npm ci
npm run dev
# Acesse http://localhost:5173
```
</details>

<details>
<summary><strong>📱 Aplicativo Mobile (React Native + Expo)</strong></summary>

```bash
cd mobile
npm ci
npx expo start
```
Escaneie o QR Code no app **Expo Go** (Android/iOS) conectado à mesma rede Wi-Fi, ou publique atualizações remotas via EAS Update:
```bash
npx eas-cli update --channel preview --message "Atualizacao OTA BeyondTime"
```
</details>

<details>
<summary><strong>🐍 Microsserviços Python (ML Antifraude & Biometria Facial)</strong></summary>

```bash
# 1. Anjo da Guarda (ML Antifraude — porta 8001)
cd ml-antifraude
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
uvicorn api:app --host 127.0.0.1 --port 8001 --reload

# 2. Biometria Facial (porta 8000)
cd reconhecimento-facial/backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```
</details>

---

## 12. Testes Automatizados e Integração Contínua (CI/CD)

O repositório conta com pipeline automatizado no GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) executado em `push` nas branches `develop`, `main`, `feature/**`, `bugfix/**` e `hotfix/**` e em `pull_request` para `develop` e `main`, cobrindo 4 jobs independentes:

```bash
# 1. Backend Java 21 — Testes unitários e de integração (JUnit 5 + MockMvc + H2)
cd backend && mvn -B test

# 2. Front-end Web React 18 — Testes Vitest + verificação TypeScript + Build Vite
cd site && npm ci && npm test && npm run build

# 3. Aplicativo Mobile Expo — Checagem estrita TypeScript + Testes Vitest
cd mobile && npm ci && npm run typecheck && npm test

# 4. Microsserviços Python — Validação de sintaxe no CI
python3 -m py_compile ml-antifraude/api.py ml-antifraude/treinar.py reconhecimento-facial/backend/main.py
```

Para executar localmente as suítes de testes dos microsserviços Python (fora do CI):
```bash
cd reconhecimento-facial/backend && pytest -v
```

---

## 13. Governança de Código, GitFlow, Kanban e Protocolo de Desvio Zero

A condução do projeto segue integralmente a **Política de Governança, Gestão de Código e Fidelidade ao Planejamento v1.0** (assegurando a pontuação máxima de **1,0 ponto** no critério *Fidelidade ao Planejamento* do Edital nº 02/2026).

### 🌿 GitFlow Simplificado
- **`main`**: Exclusivamente código estável, testado e homologado das Releases oficiais (`Release 1`, `Release 2`, `Release 3`). **Expressamente proibido commit direto.**
- **`develop`**: Tronco de integração contínua e homologação diária da equipe. **Proibido commit direto.**
- **`feature/rf-xx-<slug>`**: Toda nova funcionalidade nasce em branch vinculada ao Requisito Funcional (ex.: `feature/rf-01-auth-jwt`, `feature/rf-04-persistencia-3fn`, `feature/rf-10-assistente-ia`).
- **`bugfix/*` e `hotfix/*`**: Correções em desenvolvimento ou urgentes em produção.

### 📝 Conventional Commits
Estrutura obrigatória: `<tipo>(<escopo>): <descrição em tom imperativo>`
- `feat(rf-05): implementa algoritmo de match por afinidade em sergipe`
- `fix(rf-01): corrige expiracao incorreta de token JWT`
- `docs(roadmap): atualiza matriz de rastreabilidade ABNT`
- `style(rf-09): ajusta tamanho do texto para alto contraste AAA`
- `refactor(rf-07): simplifica fluxo de reconexao STOMP`
- `chore(docker): ajusta healthcheck do container postgresql`

### 🔍 Política de Pull Requests, Kanban e Decisões
- **Self-Review & Compilação:** O autor revisa o próprio código, garante 100% de compilação e aprovação nos testes antes de abrir o PR.
- **Peer Review Obrigatório:** Todo PR requer aprovação explícita de **pelo menos 1 outro integrante** (revisão final pelo PO; PRs do PO revisados por outro desenvolvedor) e **merge sem fast-forward (`--no-ff`)** para preservar a trilha auditável pela banca.
- **Quadro Kanban (GitHub Projects):** 4 raias estritas — `A Fazer (To Do)`, `Em Desenvolvimento (In Progress)` com **limite de WIP de no máximo 2 tarefas simultâneas por dev**, `Em Revisão / QA (Code Review)` e `Concluído (Done)` — com rastreabilidade bidirecional via tag `[RF-XX]`.
- **Protocolo de Desvio Zero:** É proibido suprimir qualquer requisito (`RF01` a `RF14`). Diante de imprevistos tecnológicos críticos, a equipe aciona mitigação em até **24 horas** (reunião extraordinária → readequação técnica preservando 100% da entrega funcional → **Ata de Registro de Mudança Técnica** submetida ao docente/orientador).
- **Tomada de Decisão:** `Discussão crítica → Busca de consenso → Votação (1 voto por integrante) → Em caso de empate, decisão final do PO`.
- **Uso Responsável de IA pela Equipe:** Ferramentas de IA não transferem responsabilidade — todo código incorporado deve ser compreendido, revisado, testado e justificável pelo autor.

> Consulte as regras completas na [Política de Governança, Gestão de Código e Fidelidade ao Planejamento (PDF)](site/public/docs/politica-de-governanca-beyondtime.pdf).

---

## 14. Equipe Técnica e Evidências de Participação

| Integrante | Matrícula | Papel Principal | Principais Entregas Auditáveis (Item 3.6.2) |
| :--- | :---: | :--- | :--- |
| **José Guilherme da Silva Nascimento** | `16034504` | Líder do Projeto, Product Owner (PO), Scrum Master e Desenvolvedor | Arquitetura geral, Web (`RF01`–`RF09`, Landing Page, WCAG AAA), Mobile/Backend, humanização biométrica `RF11` e janela Δ RGB (`359f472`), revisão de PRs e documentação final. |
| **Abraão Silva Paixão** | `16035780` | Desenvolvedor e UX | Infra Docker/Nginx/VPS (`bytime.me`), Biometria Facial (`YuNet`/`SFace`), base NLP `ml-antifraude`, `RF01` OAuth/ponte `/mobile-auth`, chat E2EE (`RF07`), `RF10`, `RF11`/`V17` e Portal LGPD (`RF13`). |
| **Paulo Rafael Cardoso Santos** | `16035887` | Desenvolvedor e UX | Desenvolvimento do aplicativo Mobile React Native/Expo (`RF01` REST, `RF05` descoberta/match animado, `RF06`, `RF07` chat STOMP/E2EE + mídia, `RF08` bloqueio e `RF10` BeyondAssistant + testes Vitest). |
| **Brigitte Lara Rodrigues Pereira da Silva Dantas** | `16035243` | Desenvolvedora e UX | Expansão do dataset NLP **Anjo da Guarda** para **50.000 frases** (`ml-antifraude`), integração ML ao chat E2EE e denúncia/suspensão cautelar (`RF12` — PRs `#43`/`#47`), além do módulo completo de Avaliação SUS 50+ (`RF14` — PR `#71`, `V16`, backend/Web/Mobile/testes). |

As contribuições individuais são auditáveis por meio do histórico de commits no GitHub, Pull Requests revisados, cartões concluídos no quadro Kanban (GitHub Projects) e atas das reuniões de acompanhamento.

---

## 15. Documentação Oficial, Critérios de Aceite e Checklist de Entrega

### 📚 Documentos Homologados no Repositório
- 📄 [Edital nº 02/2026 — 1º MVP Tópicos Integradores – Silver Economy (PDF)](docs/edital-02-2026-mvp-silver-economy.pdf)
- 📄 [Política de Governança, Gestão de Código e Fidelidade ao Planejamento v1.0 (PDF)](site/public/docs/politica-de-governanca-beyondtime.pdf)
- 📘 [Relatório de Desenvolvimento — Acompanhamento do Roadmap](docs/relatorio-de-desenvolvimento.md)
- 🤖 [Documentação e Avaliação Científica da IA Antifraude — Anjo da Guarda](ml-antifraude/DOCUMENTACAO_IA.md) · [Arquitetura de Inferência em Tempo Real](ml-antifraude/ARQUITETURA_CHAT_TEMPO_REAL.md)
- 🛡️ [Documentação da Biometria Facial](reconhecimento-facial/README.md)
- 📋 [Plano Completo do Projeto v5](projeto_beyondtime_v5.md) · [README Site Web](site/README.md) · [README Mobile](mobile/README.md)

### ✔️ Critérios de Aceite do MVP e Checklist de Entrega (Edital nº 02/2026)

- [x] Líder da equipe, integrantes e dados de identificação formalizados.
- [x] Canvas do MVP, *Lean Inception*, estudo de viabilidade (*Silver Economy*) e pitch consolidados.
- [x] Roadmap estruturado em 3 releases incrementais (Ondas 1, 2 e 3) com matriz de rastreabilidade RF01–RF14.
- [x] Política de Governança, GitFlow Simplificado, Conventional Commits, Peer Review e Kanban validados.
- [x] IA própria antifraude (**Anjo da Guarda** — 13 classes / 50k frases), biometria facial (**YuNet + SFace + MiniFASNetV2**) e assistente quebra-gelo local (**BeyondAssistant**, `< 50 ms`) implementados.
- [x] Conformidade integral com a Stack Obrigatória do Item 7.2: **React** (Web), **React Native** (Mobile), **Java + Spring Boot + Hibernate** (Back-end), **PostgreSQL** (Banco Relacional 3FN–5FN) e **Inteligência Artificial (Anjo da Guarda NLP + Biometria Facial)**.
- [x] Fluxos operacionais e auditáveis: cadastro 50+ e login social, perfil com fotos e hobbies (3 a 10), match por afinidade com confirmação dupla, chat simplificado em tempo real, bloqueio/denúncia rápida, biometria facial (Selo 50+) e Portal LGPD.
- [x] Histórico individual de contribuições e documentação completa mantidos no repositório oficial.

---

## 🎖️ Atribuições Open Source e Contexto de Licença

O **BeyondTime** é um projeto acadêmico desenvolvido no curso de **Análise e Desenvolvimento de Sistemas da UNINASSAU Aracaju** (Edital nº 02/2026 — Silver Economy), utilizando exclusivamente ícones, fontes, bibliotecas e modelos com licenças permissivas e gratuitas (*open source*), incluindo:
- **Spring Boot / Spring Security / Resilience4j / Flyway** (Apache 2.0)
- **PostgreSQL** (PostgreSQL License)
- **React / React Native / Expo / Vite / FastAPI / Scikit-Learn** (MIT / BSD)
- **OpenCV Zoo (`YuNet`, `SFace`) & `MiniFASNet`** (Apache 2.0 — ver [`reconhecimento-facial/LICENSE`](reconhecimento-facial/LICENSE))
