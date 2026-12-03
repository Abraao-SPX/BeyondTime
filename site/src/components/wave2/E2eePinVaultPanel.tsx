import { useState } from 'react';
import {
  protectChatVaultWithPin,
  unlockChatVaultWithPin,
  type LocalChatKeyPair,
} from '../../services/chatE2eeCrypto';
import type { AuthSession } from '../../types/auth';

interface E2eePinVaultPanelProps {
  authSession: AuthSession;
  isPreviewMode?: boolean;
  needsUnlock?: boolean;
  onVaultUpdated?: (keyPair: LocalChatKeyPair, message: string) => void;
}

export function E2eePinVaultPanel({
  authSession,
  isPreviewMode = false,
  needsUnlock = false,
  onVaultUpdated,
}: E2eePinVaultPanelProps) {
  const [mode, setMode] = useState<'protect' | 'unlock'>(needsUnlock ? 'unlock' : 'protect');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPreviewMode) {
      setError('A configuração do PIN do cofre E2EE exige sessão real autenticada.');
      return;
    }

    const trimmedPin = pin.trim();
    if (trimmedPin.length < 6) {
      setError('Escolha um PIN ou frase curta com pelo menos 6 caracteres.');
      return;
    }

    if (mode === 'protect' && trimmedPin !== confirmPin.trim()) {
      setError('Os dois campos de PIN precisam ser iguais.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const keyPair =
        mode === 'protect'
          ? await protectChatVaultWithPin(authSession, trimmedPin)
          : await unlockChatVaultWithPin(authSession, trimmedPin);

      if (!keyPair) {
        setError(
          mode === 'unlock'
            ? 'PIN incorreto ou cofre indisponível. Verifique e tente novamente.'
            : 'Não foi possível atualizar a proteção do cofre agora.'
        );
        return;
      }

      const msg =
        mode === 'protect'
          ? 'Cofre de conversas protegido com seu PIN pessoal (Zero-Knowledge).'
          : 'Cofre de conversas desbloqueado com sucesso neste navegador.';
      setPin('');
      setConfirmPin('');
      setSuccessMessage(msg);
      onVaultUpdated?.(keyPair, msg);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível concluir a operação do cofre E2EE.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      className="editorial-profile__section e2ee-pin-card"
      aria-labelledby="e2ee-pin-heading"
    >
      <div className="editorial-profile__section-head">
        <h2 id="e2ee-pin-heading" className="editorial-profile__label">
          PIN DO COFRE DE CONVERSAS (E2EE ZERO-KNOWLEDGE)
        </h2>
      </div>
      <p className="editorial-profile__helper">
        Suas mensagens são criptografadas ponta a ponta. Com um PIN pessoal (mín. 6 caracteres),
        nem o servidor consegue restaurar suas chaves sem você. Guarde seu PIN em local seguro.
      </p>

      <div className="e2ee-pin-card__tabs" role="tablist" aria-label="Modo do cofre E2EE">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'protect'}
          className={`btn ${mode === 'protect' ? 'btn--primary' : 'btn--secondary'} lgpd-portal-btn`}
          onClick={() => {
            setMode('protect');
            setError(null);
            setSuccessMessage(null);
          }}
        >
          Definir / Atualizar PIN
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'unlock'}
          className={`btn ${mode === 'unlock' ? 'btn--primary' : 'btn--secondary'} lgpd-portal-btn`}
          onClick={() => {
            setMode('unlock');
            setError(null);
            setSuccessMessage(null);
          }}
        >
          Desbloquear com PIN
        </button>
      </div>

      <form className="e2ee-pin-form" onSubmit={(e) => void handleSubmit(e)}>
        <div className="e2ee-pin-form__field">
          <label htmlFor="e2ee-pin-input" className="editorial-profile__pref-label">
            {mode === 'protect' ? 'Novo PIN pessoal (mín. 6 caracteres)' : 'Digite seu PIN pessoal'}
          </label>
          <input
            id="e2ee-pin-input"
            type="password"
            className="form-input"
            value={pin}
            minLength={6}
            maxLength={64}
            autoComplete="off"
            placeholder="Ex.: 6 dígitos ou frase fácil de lembrar"
            onChange={(e) => {
              setPin(e.target.value);
              setError(null);
            }}
          />
        </div>

        {mode === 'protect' && (
          <div className="e2ee-pin-form__field">
            <label htmlFor="e2ee-pin-confirm" className="editorial-profile__pref-label">
              Confirme o PIN pessoal
            </label>
            <input
              id="e2ee-pin-confirm"
              type="password"
              className="form-input"
              value={confirmPin}
              minLength={6}
              maxLength={64}
              autoComplete="off"
              placeholder="Repita o mesmo PIN"
              onChange={(e) => {
                setConfirmPin(e.target.value);
                setError(null);
              }}
            />
          </div>
        )}

        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        {successMessage && (
          <p className="editorial-profile__helper" role="status">
            <strong>{successMessage}</strong>
          </p>
        )}

        <button
          type="submit"
          className="btn btn--primary lgpd-portal-btn"
          disabled={isSubmitting}
        >
          {isSubmitting
            ? 'Processando...'
            : mode === 'protect'
              ? 'Proteger cofre com PIN'
              : 'Desbloquear minhas conversas'}
        </button>
      </form>
    </section>
  );
}
