-- RF-02, RF-03, RF-04, RF-06, RF-11:
-- Persistência de sessões de autenticação com validação biométrica obrigatória por login
-- e constraints de integridade obrigatórias diretamente no PostgreSQL (3FN/5FN).

-- 1. Sessões de autenticação (cada cadastro/login cria uma sessão que exige validação facial RF-11)
CREATE TABLE IF NOT EXISTS auth_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    auth_provider VARCHAR(30) NOT NULL DEFAULT 'email',
    biometric_verified_at TIMESTAMPTZ,
    biometric_verification_attempt_id UUID REFERENCES verification_attempts(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_auth_sessions_biometric_consistency CHECK (
        biometric_verification_attempt_id IS NULL OR biometric_verified_at IS NOT NULL
    )
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_active
    ON auth_sessions (user_id, created_at DESC);

-- 2. Vincula refresh_tokens à família de sessão de login (mantém validação biométrica durante rotações de refresh)
ALTER TABLE refresh_tokens
    ADD COLUMN IF NOT EXISTS auth_session_id UUID REFERENCES auth_sessions(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_auth_session
    ON refresh_tokens (auth_session_id);

-- 3. Vincula sessões efêmeras de QR Code (handoff PC -> Celular) à auth_session que solicitou o acesso
ALTER TABLE biometric_handoff_sessions
    ADD COLUMN IF NOT EXISTS auth_session_id UUID REFERENCES auth_sessions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_biometric_handoff_auth_session
    ON biometric_handoff_sessions (auth_session_id);

-- 4. Normaliza eventuais registros legados antes de aplicar constraints de integridade obrigatórias
UPDATE profiles
   SET verification_status = 'VERIFIED',
       verified_at = COALESCE(verified_at, updated_at, NOW())
 WHERE verified_badge_50plus = TRUE
   AND (verification_status <> 'VERIFIED' OR verified_at IS NULL);

-- 5. Constraints obrigatórias no PostgreSQL (RF-02, RF-06, RF-11)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_min_age_50') THEN
        ALTER TABLE users
            ADD CONSTRAINT chk_users_min_age_50
            CHECK (birth_date <= ((created_at AT TIME ZONE 'UTC')::date - INTERVAL '50 years'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_verified_badge_consistency') THEN
        ALTER TABLE profiles
            ADD CONSTRAINT chk_profiles_verified_badge_consistency
            CHECK (
                verified_badge_50plus = FALSE
                OR (verification_status = 'VERIFIED' AND verified_at IS NOT NULL)
            );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_non_empty_names') THEN
        ALTER TABLE profiles
            ADD CONSTRAINT chk_profiles_non_empty_names
            CHECK (LENGTH(TRIM(display_name)) >= 2 AND LENGTH(TRIM(first_name)) >= 1);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_interactions_confirmed_via_modal') THEN
        ALTER TABLE profile_interactions
            ADD CONSTRAINT chk_interactions_confirmed_via_modal
            CHECK (confirmed_via_modal = TRUE);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_blocks_confirmed_via_modal') THEN
        ALTER TABLE user_blocks
            ADD CONSTRAINT chk_blocks_confirmed_via_modal
            CHECK (confirmed_via_modal = TRUE);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_lgpd_confirmed_via_modal') THEN
        ALTER TABLE lgpd_data_requests
            ADD CONSTRAINT chk_lgpd_confirmed_via_modal
            CHECK (confirmed_via_defensive_modal = TRUE);
    END IF;
END $$;

-- 6. RF-03: Garante no PostgreSQL o teto máximo de 10 hobbies por perfil
CREATE OR REPLACE FUNCTION enforce_profile_hobbies_max_10()
RETURNS TRIGGER AS $$
DECLARE
    hobby_count INT;
BEGIN
    SELECT COUNT(*) INTO hobby_count
      FROM profile_hobbies
     WHERE profile_id = NEW.profile_id;

    IF hobby_count >= 10 THEN
        RAISE EXCEPTION 'Violação RF-03: um perfil pode possuir no máximo 10 hobbies cadastrados.';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_profile_hobbies_max_10 ON profile_hobbies;
CREATE TRIGGER trg_profile_hobbies_max_10
    BEFORE INSERT ON profile_hobbies
    FOR EACH ROW
    EXECUTE FUNCTION enforce_profile_hobbies_max_10();
