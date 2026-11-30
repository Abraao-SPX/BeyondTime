/**
 * BeyondTime Mobile (React Native Expo — br.com.beyondtime)
 * Seleção, pré-redução local (até 600px JPEG via expo-image-manipulator) e upload do avatar
 * para o Spring Boot, que valida o conteúdo real, recorta em 400x400 e converte para WebP (RF02).
 */

import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { API_BASE_URL } from '../config/env';
import { refreshSessionWithLock, type AuthSession } from './authService';

export interface AvatarUploadResponse {
  avatar: string;
  avatarUrl: string;
}

const AVATAR_UPLOAD_TIMEOUT_MS = 20000;

function inferMimeType(uri: string, explicitMimeType?: string): { mime: string; ext: string } {
  const lower = (explicitMimeType || uri).toLowerCase();
  if (lower.includes('png')) return { mime: 'image/png', ext: 'png' };
  if (lower.includes('webp')) return { mime: 'image/webp', ext: 'webp' };
  return { mime: 'image/jpeg', ext: 'jpg' };
}

function getCaseInsensitiveHeader(
  headers: Record<string, string> | undefined,
  headerName: string
): string | undefined {
  if (!headers) return undefined;
  const target = headerName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }
  return undefined;
}

export async function uploadPreResizedAvatar(
  tokenOrSession: string | AuthSession,
  localImageUri: string,
  explicitMimeType?: string
): Promise<AvatarUploadResponse> {
  const session = typeof tokenOrSession === 'string' ? null : tokenOrSession;
  let activeAccessToken =
    typeof tokenOrSession === 'string' ? tokenOrSession : tokenOrSession.accessToken;

  let uploadUri = localImageUri;
  let mimeInfo = inferMimeType(localImageUri, explicitMimeType);
  let downloadedTempUri: string | null = null;
  let manipulatedTempUri: string | null = null;

  try {
    // Se vier de provedor social (ex.: foto do Google https://lh3.googleusercontent.com/...),
    // baixa para o cache local primeiro porque Android OkHttp FormData e ImageManipulator exigem file:// (MOB-08)
    if (Platform.OS !== 'web' && /^https?:\/\//i.test(localImageUri.trim())) {
      if (!FileSystem.cacheDirectory) {
        throw new Error(
          'Não foi possível preparar o armazenamento temporário para sua foto do perfil social. Você pode escolher uma foto da galeria depois.'
        );
      }

      const targetCacheUri = `${FileSystem.cacheDirectory}social-avatar-${Date.now()}.jpg`;
      downloadedTempUri = targetCacheUri;

      let downloadRes: FileSystem.FileSystemDownloadResult;
      try {
        downloadRes = await FileSystem.downloadAsync(localImageUri.trim(), targetCacheUri);
      } catch {
        throw new Error(
          'Não foi possível baixar sua foto do perfil social agora. Você pode escolher uma foto da galeria depois.'
        );
      }

      if (downloadRes.status < 200 || downloadRes.status >= 300 || !downloadRes.uri) {
        throw new Error(
          'Não foi possível baixar sua foto do perfil social agora. Você pode escolher uma foto da galeria depois.'
        );
      }

      const contentType = getCaseInsensitiveHeader(downloadRes.headers, 'content-type')
        ?.split(';')[0]
        ?.trim()
        .toLowerCase();

      if (contentType && (contentType.includes('text/html') || !contentType.startsWith('image/'))) {
        throw new Error(
          'A foto do seu perfil social não pôde ser validada como imagem. Você pode escolher uma foto da galeria depois.'
        );
      }

      uploadUri = downloadRes.uri;
      downloadedTempUri = downloadRes.uri;
      mimeInfo = inferMimeType(downloadRes.uri, contentType || 'image/jpeg');
    }

    // Pré-redução real (<= 600px JPEG) removendo metadados pesados antes do upload (AUD-036)
    if (Platform.OS !== 'web') {
      try {
        const manipulated = await ImageManipulator.manipulateAsync(
          uploadUri,
          [{ resize: { width: 600 } }],
          { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG }
        );
        manipulatedTempUri = manipulated.uri !== uploadUri ? manipulated.uri : null;
        uploadUri = manipulated.uri;
        mimeInfo = { mime: 'image/jpeg', ext: 'jpg' };
      } catch {
        // Se o manipulador falhar, envia o arquivo local com o MIME inferido
      }
    }

    const executeUpload = async (token: string): Promise<Response> => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), AVATAR_UPLOAD_TIMEOUT_MS);

      try {
        const formData = new FormData();
        if (Platform.OS === 'web') {
          const blobRes = await fetch(uploadUri);
          const blob = await blobRes.blob();
          formData.append('file', blob, `avatar.${mimeInfo.ext}`);
        } else {
          formData.append('file', {
            uri: uploadUri,
            name: `avatar.${mimeInfo.ext}`,
            type: mimeInfo.mime,
          } as unknown as Blob);
        }

        return await fetch(`${API_BASE_URL}/api/v1/profiles/me/avatar`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
          body: formData,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }
    };

    let response = await executeUpload(activeAccessToken);
    if (response.status === 401 && session?.refreshToken) {
      const refreshed = await refreshSessionWithLock(session);
      if (refreshed?.accessToken) {
        activeAccessToken = refreshed.accessToken;
        response = await executeUpload(activeAccessToken);
      }
    }

    if (!response.ok) {
      const errorData = (await response.json().catch(() => ({}))) as { detail?: string };
      throw new Error(errorData.detail || 'Não foi possível enviar sua foto de perfil.');
    }

    const parsed = (await response.json()) as Partial<AvatarUploadResponse>;
    if (!parsed || typeof parsed.avatarUrl !== 'string') {
      throw new Error('Resposta inesperada ao salvar sua foto de perfil.');
    }
    return {
      avatar: parsed.avatar || '',
      avatarUrl: parsed.avatarUrl,
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('O envio da foto demorou demais. Verifique sua internet e tente novamente.');
    }
    if (err instanceof Error && /Network request failed/i.test(err.message)) {
      throw new Error('Sem conexão com o servidor para enviar sua foto agora.');
    }
    throw err instanceof Error
      ? err
      : new Error('Não foi possível enviar sua foto de perfil agora.');
  } finally {
    if (manipulatedTempUri) {
      void FileSystem.deleteAsync(manipulatedTempUri, { idempotent: true }).catch(() => undefined);
    }
    if (downloadedTempUri) {
      void FileSystem.deleteAsync(downloadedTempUri, { idempotent: true }).catch(() => undefined);
    }
  }
}
