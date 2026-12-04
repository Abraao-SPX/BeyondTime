/**
 * Traduz mensagens técnicas de erro da biometria facial (RF-11) para um tom
 * humano, claro e acolhedor voltado ao público 50+, sem jargões técnicos.
 */

export interface HumanizedBiometricFeedback {
  title: string;
  body: string;
  tips: string[];
  actionLabel: string;
}

function normalizeMessage(rawMessage?: string | null): string {
  return (rawMessage || '').trim().toLowerCase();
}

export function humanizeBiometricError(rawMessage?: string | null): HumanizedBiometricFeedback {
  const msg = normalizeMessage(rawMessage);

  if (
    msg.includes('requer o aplicativo') ||
    msg.includes('não suporta gravação') ||
    msg.includes('nao suporta gravacao')
  ) {
    return {
      title: 'Use o aplicativo no celular',
      body: 'Para confirmar seu rosto com segurança pela gravação rápida, abra esta conta no aplicativo BeyondTime para Android ou iOS.',
      tips: [
        'Abra o aplicativo BeyondTime instalado no seu celular.',
        'Entre com seu e-mail e senha ou login social normalmente.',
      ],
      actionLabel: 'Voltar para entrar',
    };
  }

  if (
    msg.includes('sessão expirou') ||
    msg.includes('sessao expirou') ||
    msg.includes('faça login') ||
    msg.includes('faca login')
  ) {
    return {
      title: 'Sua sessão precisou ser renovada',
      body: 'Para proteger sua conta, precisamos que você entre novamente antes de concluir a confirmação facial.',
      tips: [
        'Volte para a tela inicial e acesse sua conta novamente.',
        'Depois, a confirmação pela câmera continua normalmente de onde você parou.',
      ],
      actionLabel: 'Voltar para entrar',
    };
  }

  if (
    msg.includes('muitas tentativas') ||
    msg.includes('429') ||
    msg.includes('aguarde 1 minuto')
  ) {
    return {
      title: 'Vamos dar uma pequena pausa',
      body: 'Você fez várias tentativas em sequência. Aguarde cerca de um minutinho para tentar de novo com calma.',
      tips: [
        'Aproveite para ir para um local com luz suave de frente para o rosto.',
        'Quando estiver pronto, toque no botão abaixo para recomeçar.',
      ],
      actionLabel: 'Tentar novamente',
    };
  }

  if (
    msg.includes('fail-closed') ||
    msg.includes('falha interna') ||
    msg.includes('modelo anti-spoofing') ||
    msg.includes('serviço de biometria indisponível') ||
    msg.includes('servico de biometria indisponivel') ||
    msg.includes('não configurado') ||
    msg.includes('nao configurado') ||
    msg.includes('processar a verificação facial') ||
    msg.includes('processar a verificacao facial') ||
    msg.includes('http 5')
  ) {
    return {
      title: 'Serviço temporariamente instável',
      body: 'Nosso sistema de verificação passou por uma instabilidade rápida agora. Não se preocupe — você não fez nada errado.',
      tips: [
        'Aguarde alguns segundos e toque para tentar novamente.',
        'Se o aviso continuar, tente novamente em alguns instantes.',
      ],
      actionLabel: 'Tentar novamente',
    };
  }

  if (
    msg.includes('gravação demorou') ||
    msg.includes('gravacao demorou') ||
    msg.includes('muito curto') ||
    msg.includes('frames insuficientes') ||
    msg.includes('arquivo de vídeo') ||
    msg.includes('arquivo de video') ||
    msg.includes('capturar o vídeo') ||
    msg.includes('capturar o video') ||
    msg.includes('vídeo de prova de vida vazio') ||
    msg.includes('video de prova de vida vazio') ||
    msg.includes('tamanho máximo') ||
    msg.includes('tamanho maximo')
  ) {
    return {
      title: 'A gravação não ficou completa',
      body: 'O vídeo curto não terminou de gravar corretamente neste aparelho antes do envio. Basta repetir sem sair da tela.',
      tips: [
        'Segure o celular firme e não bloqueie a tela enquanto as cores estiverem aparecendo.',
        'Se o aparelho estiver lento, feche outros aplicativos abertos e tente de novo.',
      ],
      actionLabel: 'Tentar novamente',
    };
  }

  if (
    msg.includes('não reconhecido') ||
    msg.includes('nao reconhecido') ||
    msg.includes('não corresponde') ||
    msg.includes('nao corresponde') ||
    msg.includes('titular')
  ) {
    return {
      title: 'Não reconhecemos você desta vez',
      body: 'A imagem capturada ficou diferente do rosto cadastrado na sua conta. Vamos tentar novamente com calma.',
      tips: [
        'Retire óculos escuros, boné ou chapéu antes de começar.',
        'Mantenha o rosto de frente e em uma altura confortável para a câmera.',
      ],
      actionLabel: 'Tentar novamente',
    };
  }

  if (
    msg.includes('fraude detectada') ||
    msg.includes('tela/monitor') ||
    msg.includes('foto impressa') ||
    msg.includes('apresentação em tela') ||
    msg.includes('apresentacao em tela')
  ) {
    return {
      title: 'Precisamos ver você ao vivo',
      body: 'A confirmação facial precisa acontecer diretamente com você olhando para a câmera do celular, sem fotos ou outra tela na frente.',
      tips: [
        'Olhe diretamente para a câmera frontal em um lugar bem iluminado.',
        'Evite reflexos fortes de óculos ou luzes piscando atrás de você.',
      ],
      actionLabel: 'Tentar novamente',
    };
  }

  if (
    msg.includes('reflexo') ||
    msg.includes('cores validadas') ||
    msg.includes('delta') ||
    msg.includes('prova de vida')
  ) {
    return {
      title: 'A luz não chegou bem ao seu rosto',
      body: 'Não deu para perceber o brilho das cores no seu rosto desta vez. Isso costuma acontecer quando a tela está escura ou há muita luz atrás de você.',
      tips: [
        'Aumente o brilho da tela do celular quase ao máximo.',
        'Fique de frente para um lugar iluminado, sem janela ou lâmpada forte atrás da cabeça.',
        'Mantenha o rosto parado e olhando para a câmera até as cores terminarem.',
      ],
      actionLabel: 'Tentar novamente',
    };
  }

  if (
    msg.includes('nenhum rosto') ||
    msg.includes('isolar um rosto') ||
    msg.includes('rosto nítido') ||
    msg.includes('rosto nitido') ||
    msg.includes('detecção facial') ||
    msg.includes('deteccao facial')
  ) {
    return {
      title: 'Não conseguimos ver seu rosto com clareza',
      body: 'Para confirmar sua identidade, seu rosto precisa aparecer inteiro, de frente e bem nítido dentro da moldura.',
      tips: [
        'Deixe todo o rosto dentro da moldura, a cerca de um palmo e meio de distância.',
        'Limpe a câmera frontal com um pano macio se a imagem estiver embaçada.',
        'Evite mexer o celular enquanto a gravação estiver acontecendo.',
      ],
      actionLabel: 'Tentar novamente',
    };
  }

  if (
    msg.includes('expirad') ||
    msg.includes('token de sessão') ||
    msg.includes('token de sessao') ||
    msg.includes('token de desafio')
  ) {
    return {
      title: 'O tempo desta tentativa acabou',
      body: 'Essa confirmação ficou aberta por mais tempo do que o esperado. Basta iniciar uma nova tentativa agora.',
      tips: [
        'Toque no botão abaixo assim que estiver com o rosto enquadrado.',
        'Todo o processo leva cerca de cinco segundos.',
      ],
      actionLabel: 'Tentar novamente',
    };
  }

  if (
    msg.includes('permissão') ||
    msg.includes('permissao') ||
    msg.includes('câmera') ||
    msg.includes('camera') ||
    msg.includes('https')
  ) {
    return {
      title: 'Não conseguimos abrir a câmera agora',
      body: 'A câmera frontal pode estar ocupada por outro aplicativo ou ainda se preparando neste aparelho.',
      tips: [
        'Feche outros aplicativos abertos que possam estar usando a câmera.',
        'Toque abaixo para abrir a câmera novamente.',
      ],
      actionLabel: 'Tentar novamente',
    };
  }

  if (
    msg.includes('demorou') ||
    msg.includes('conectar') ||
    msg.includes('conexão') ||
    msg.includes('conexao') ||
    msg.includes('indisponível') ||
    msg.includes('indisponivel') ||
    msg.includes('internet') ||
    msg.includes('network')
  ) {
    return {
      title: 'A conexão oscilou por um instante',
      body: 'Não conseguimos concluir o envio da sua verificação agora. Confira se o Wi-Fi ou os dados móveis estão funcionando e tente de novo.',
      tips: [
        'Fique em um local com sinal estável de internet.',
        'Evite minimizar o aplicativo até aparecer a confirmação na tela.',
      ],
      actionLabel: 'Tentar novamente',
    };
  }

  return {
    title: 'Vamos tentar mais uma vez',
    body: 'Não foi possível concluir a confirmação do seu rosto agora, mas basta ajustar a luz e tentar novamente com tranquilidade.',
    tips: [
      'Aumente um pouco o brilho da tela e olhe de frente para a câmera.',
      'Mantenha o rosto parado até a luz colorida terminar.',
    ],
    actionLabel: 'Tentar novamente',
  };
}
