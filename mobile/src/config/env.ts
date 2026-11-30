/**
 * BeyondTime Mobile (React Native Expo — br.com.beyondtime)
 * Módulo central de configuração de URLs públicas e fallbacks seguros (MOB-05).
 * - Em builds de release (!__DEV__), endereços locais (localhost, 127.0.0.1, 10.0.2.2)
 *   caem automaticamente para a produção oficial https://bytime.me.
 * - Zero segredos ou chaves de API neste módulo (Protocolo de Vazamento Zero).
 */

const PRODUCTION_BASE_URL = 'https://bytime.me';
const DEV_API_FALLBACK_URL = 'http://10.0.2.2:8080';
const DEV_BIOMETRIA_FALLBACK_URL = 'http://10.0.2.2:8000';

const IS_DEV = typeof __DEV__ !== 'undefined' && __DEV__;

function stripTrailingSlashes(value: string | undefined): string {
  return (value || '').trim().replace(/\/+$/, '');
}

function isLocalLoopbackUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?(\/|$)/i.test(url);
}

function resolveApiBaseUrl(): string {
  const configured = stripTrailingSlashes(process.env.EXPO_PUBLIC_API_BASE_URL);
  if (!configured) {
    return IS_DEV ? DEV_API_FALLBACK_URL : PRODUCTION_BASE_URL;
  }
  if (!IS_DEV && isLocalLoopbackUrl(configured)) {
    return PRODUCTION_BASE_URL;
  }
  return configured;
}

export const API_BASE_URL: string = resolveApiBaseUrl();

function resolveWebAuthBridgeUrl(): string {
  const configured = stripTrailingSlashes(process.env.EXPO_PUBLIC_WEB_AUTH_BASE_URL);
  if (configured && (IS_DEV || !isLocalLoopbackUrl(configured))) {
    return configured;
  }
  if (/^https:\/\//i.test(API_BASE_URL)) {
    return API_BASE_URL;
  }
  return PRODUCTION_BASE_URL;
}

export const WEB_AUTH_BRIDGE_URL: string = resolveWebAuthBridgeUrl();

function resolveBiometriaApiUrl(): string {
  const configured = stripTrailingSlashes(process.env.EXPO_PUBLIC_BIOMETRIA_API_URL);
  if (configured && (IS_DEV || !isLocalLoopbackUrl(configured))) {
    return configured;
  }
  if (IS_DEV) {
    return DEV_BIOMETRIA_FALLBACK_URL;
  }
  return `${API_BASE_URL}/biometrics`;
}

export const BIOMETRIA_API_URL: string = resolveBiometriaApiUrl();

export function resolveApiAssetUrl(url?: string | null): string {
  if (!url || !url.trim()) return '';
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) {
    return trimmed;
  }
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${API_BASE_URL}${normalizedPath}`;
}
