-- RF-02, RF-03, RF-04, RF-06, RF-11 (H2 Test Migration):
-- Persistência de sessões de autenticação com validação biométrica obrigatória por login
-- e constraints de integridade obrigatórias diretamente no banco.

CREATE TABLE IF NOT EXISTS auth_sessions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    auth_provider VARCHAR(30) NOT NULL DEFAULT 'email',
    biometric_verified_at TIMESTAMP WITH TIME ZONE,
    biometric_verification_attempt_id UUID REFERENCES verification_attempts(id) ON DELETE SET NULL,
    revoked_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_auth_sessions_biometric_consistency CHECK (
        biometric_verification_attempt_id IS NULL OR biometric_verified_at IS NOT NULL
    )
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_active
    ON auth_sessions (user_id, created_at DESC);

ALTER TABLE refresh_tokens
    ADD COLUMN IF NOT EXISTS auth_session_id UUID REFERENCES auth_sessions(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_auth_session
    ON refresh_tokens (auth_session_id);

ALTER TABLE biometric_handoff_sessions
    ADD COLUMN IF NOT EXISTS auth_session_id UUID REFERENCES auth_sessions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_biometric_handoff_auth_session
    ON biometric_handoff_sessions (auth_session_id);

UPDATE profiles
   SET verification_status = 'VERIFIED',
       verified_at = COALESCE(verified_at, updated_at, CURRENT_TIMESTAMP)
 WHERE verified_badge_50plus = TRUE
   AND (verification_status <> 'VERIFIED' OR verified_at IS NULL);

ALTER TABLE users
    ADD CONSTRAINT chk_users_min_age_50
    CHECK (DATEDIFF('YEAR', birth_date, CAST(created_at AS DATE)) >= 50);

ALTER TABLE profiles
    ADD CONSTRAINT chk_profiles_verified_badge_consistency
    CHECK (
        verified_badge_50plus = FALSE
        OR (verification_status = 'VERIFIED' AND verified_at IS NOT NULL)
    );

ALTER TABLE profiles
    ADD CONSTRAINT chk_profiles_non_empty_names
    CHECK (LENGTH(TRIM(display_name)) >= 2 AND LENGTH(TRIM(first_name)) >= 1);

ALTER TABLE profile_interactions
    ADD CONSTRAINT chk_interactions_confirmed_via_modal
    CHECK (confirmed_via_modal = TRUE);

ALTER TABLE user_blocks
    ADD CONSTRAINT chk_blocks_confirmed_via_modal
    CHECK (confirmed_via_modal = TRUE);

ALTER TABLE lgpd_data_requests
    ADD CONSTRAINT chk_lgpd_confirmed_via_modal
    CHECK (confirmed_via_defensive_modal = TRUE);
