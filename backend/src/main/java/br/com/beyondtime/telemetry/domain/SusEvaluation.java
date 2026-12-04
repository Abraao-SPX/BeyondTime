package br.com.beyondtime.telemetry.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "sus_evaluations")
public class SusEvaluation {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Enumerated(EnumType.STRING)
    @Column(name = "platform", nullable = false, length = 20)
    private SusPlatform platform = SusPlatform.WEB;

    @Column(name = "focus_group_cohort", length = 80)
    private String focusGroupCohort;

    @Column(name = "q1", nullable = false)
    private short q1;

    @Column(name = "q2", nullable = false)
    private short q2;

    @Column(name = "q3", nullable = false)
    private short q3;

    @Column(name = "q4", nullable = false)
    private short q4;

    @Column(name = "q5", nullable = false)
    private short q5;

    @Column(name = "q6", nullable = false)
    private short q6;

    @Column(name = "q7", nullable = false)
    private short q7;

    @Column(name = "q8", nullable = false)
    private short q8;

    @Column(name = "q9", nullable = false)
    private short q9;

    @Column(name = "q10", nullable = false)
    private short q10;

    @Column(name = "sus_score", nullable = false, precision = 5, scale = 2)
    private BigDecimal susScore;

    @Enumerated(EnumType.STRING)
    @Column(name = "usability_grade", nullable = false, length = 20)
    private SusUsabilityGrade usabilityGrade;

    @Column(name = "comments", columnDefinition = "TEXT")
    private String comments;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    protected SusEvaluation() {
    }

    public SusEvaluation(
            UUID userId,
            SusPlatform platform,
            String focusGroupCohort,
            short q1,
            short q2,
            short q3,
            short q4,
            short q5,
            short q6,
            short q7,
            short q8,
            short q9,
            short q10,
            BigDecimal susScore,
            SusUsabilityGrade usabilityGrade,
            String comments) {
        this.id = UUID.randomUUID();
        this.userId = userId;
        this.platform = platform != null ? platform : SusPlatform.WEB;
        this.focusGroupCohort = focusGroupCohort;
        this.q1 = q1;
        this.q2 = q2;
        this.q3 = q3;
        this.q4 = q4;
        this.q5 = q5;
        this.q6 = q6;
        this.q7 = q7;
        this.q8 = q8;
        this.q9 = q9;
        this.q10 = q10;
        this.susScore = susScore;
        this.usabilityGrade = usabilityGrade;
        this.comments = comments;
    }

    @PrePersist
    void onCreate() {
        if (this.id == null) {
            this.id = UUID.randomUUID();
        }
        if (this.createdAt == null) {
            this.createdAt = OffsetDateTime.now();
        }
    }

    public UUID getId() {
        return id;
    }

    public UUID getUserId() {
        return userId;
    }

    public SusPlatform getPlatform() {
        return platform;
    }

    public String getFocusGroupCohort() {
        return focusGroupCohort;
    }

    public short getQ1() {
        return q1;
    }

    public short getQ2() {
        return q2;
    }

    public short getQ3() {
        return q3;
    }

    public short getQ4() {
        return q4;
    }

    public short getQ5() {
        return q5;
    }

    public short getQ6() {
        return q6;
    }

    public short getQ7() {
        return q7;
    }

    public short getQ8() {
        return q8;
    }

    public short getQ9() {
        return q9;
    }

    public short getQ10() {
        return q10;
    }

    public BigDecimal getSusScore() {
        return susScore;
    }

    public SusUsabilityGrade getUsabilityGrade() {
        return usabilityGrade;
    }

    public String getComments() {
        return comments;
    }

    public OffsetDateTime getCreatedAt() {
        return createdAt;
    }
}
