-- RF-14 — Coleta In-App de Avaliação SUS (System Usability Scale — Grupo Focal 50+)
CREATE TABLE IF NOT EXISTS sus_evaluations (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform VARCHAR(20) NOT NULL DEFAULT 'WEB'
        CHECK (platform IN ('WEB', 'MOBILE_ANDROID', 'MOBILE_IOS', 'MOBILE')),
    focus_group_cohort VARCHAR(80),
    q1 SMALLINT NOT NULL CHECK (q1 BETWEEN 1 AND 5),
    q2 SMALLINT NOT NULL CHECK (q2 BETWEEN 1 AND 5),
    q3 SMALLINT NOT NULL CHECK (q3 BETWEEN 1 AND 5),
    q4 SMALLINT NOT NULL CHECK (q4 BETWEEN 1 AND 5),
    q5 SMALLINT NOT NULL CHECK (q5 BETWEEN 1 AND 5),
    q6 SMALLINT NOT NULL CHECK (q6 BETWEEN 1 AND 5),
    q7 SMALLINT NOT NULL CHECK (q7 BETWEEN 1 AND 5),
    q8 SMALLINT NOT NULL CHECK (q8 BETWEEN 1 AND 5),
    q9 SMALLINT NOT NULL CHECK (q9 BETWEEN 1 AND 5),
    q10 SMALLINT NOT NULL CHECK (q10 BETWEEN 1 AND 5),
    sus_score NUMERIC(5,2) NOT NULL CHECK (sus_score BETWEEN 0 AND 100),
    usability_grade VARCHAR(20) NOT NULL
        CHECK (usability_grade IN ('EXCELENTE', 'BOM', 'REGULAR', 'CRITICO')),
    comments TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_sus_evaluations_user_cohort UNIQUE (user_id, focus_group_cohort)
);

CREATE INDEX IF NOT EXISTS idx_sus_evaluations_user_created
    ON sus_evaluations (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sus_evaluations_cohort_created
    ON sus_evaluations (focus_group_cohort, created_at DESC);
