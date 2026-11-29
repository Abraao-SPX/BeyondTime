import { useState } from 'react';
import { fetchLgpdDataExport, type LgpdExportResponseDto } from '../../services/wave2ApiClient';
import type { AuthSession } from '../../types/auth';

interface LgpdPrivacyPortalRF13Props {
  authSession: AuthSession;
  isPreviewMode?: boolean;
  onExportSuccess?: (message: string) => void;
}

export function LgpdPrivacyPortalRF13({
  authSession,
  isPreviewMode = false,
  onExportSuccess,
}: LgpdPrivacyPortalRF13Props) {
  const [exportData, setExportData] = useState<LgpdExportResponseDto | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadExport(): Promise<LgpdExportResponseDto | null> {
    if (isPreviewMode) {
      setError('A exportação LGPD exige login real conectado ao servidor.');
      return null;
    }
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchLgpdDataExport(authSession);
      setExportData(data);
      return data;
    } catch {
      setError('Não foi possível carregar seus dados LGPD agora. Tente novamente em instantes.');
      return null;
    } finally {
      setIsLoading(false);
    }
  }

  async function handleDownloadJson() {
    const data = exportData ?? (await loadExport());
    if (!data) return;
    try {
      const jsonString = JSON.stringify(data, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'beyondtime-meus-dados-lgpd.json';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      onExportSuccess?.('Arquivo JSON com seus dados LGPD baixado com sucesso.');
    } catch {
      setError('Não foi possível salvar o arquivo JSON no navegador.');
    }
  }

  return (
    <section
      className="editorial-profile__section lgpd-portal-card"
      aria-labelledby="lgpd-portal-heading"
    >
      <div className="editorial-profile__section-head">
        <h2 id="lgpd-portal-heading" className="editorial-profile__label">
          PORTAL DE PRIVACIDADE (LGPD — RF13)
        </h2>
      </div>
      <p className="editorial-profile__helper">
        Conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), você pode visualizar e
        baixar uma cópia completa dos seus dados pessoais em formato JSON a qualquer momento.
      </p>

      <div className="lgpd-portal-card__actions">
        <button
          type="button"
          className="btn btn--secondary lgpd-portal-btn"
          disabled={isLoading}
          onClick={() => void loadExport()}
        >
          {isLoading ? 'Carregando dados...' : 'Visualizar meus dados'}
        </button>
        <button
          type="button"
          className="btn btn--primary lgpd-portal-btn"
          disabled={isLoading}
          onClick={() => void handleDownloadJson()}
        >
          {isLoading ? 'Preparando arquivo...' : 'Exportar dados em JSON'}
        </button>
      </div>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      {exportData && (
        <div className="lgpd-portal-summary" role="region" aria-label="Resumo dos dados pessoais">
          <div className="lgpd-portal-summary__grid">
            <div>
              <strong>Conta</strong>
              <p>{exportData.account.email}</p>
              <p>Status: {exportData.account.status}</p>
            </div>
            <div>
              <strong>Perfil</strong>
              <p>{exportData.profile?.displayName || 'Não preenchido'}</p>
              <p>
                {exportData.profile?.city || 'Sergipe'} •{' '}
                {exportData.profile?.verifiedBadge50plus ? 'Verificado 50+' : 'Sem selo facial'}
              </p>
            </div>
            <div>
              <strong>Segurança e Histórico</strong>
              <p>Conexões ativas: {exportData.securityAndPrivacy.activeMatchesCount}</p>
              <p>Contatos bloqueados: {exportData.securityAndPrivacy.blockedContactsCount}</p>
              <p>
                Solicitações LGPD registradas:{' '}
                {exportData.securityAndPrivacy.lgpdRequestsHistory.length}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="text-link lgpd-portal-toggle"
            onClick={() => setShowRawJson((prev) => !prev)}
          >
            {showRawJson ? 'Ocultar prévia em JSON' : 'Ver prévia completa em JSON'}
          </button>

          {showRawJson && (
            <pre className="lgpd-portal-json" aria-label="Prévia do arquivo JSON LGPD">
              {JSON.stringify(exportData, null, 2)}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}
