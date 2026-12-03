package br.com.beyondtime.telemetry.service;

import br.com.beyondtime.auth.domain.User;
import br.com.beyondtime.auth.domain.UserRole;
import br.com.beyondtime.auth.repository.UserRepository;
import br.com.beyondtime.shared.exception.BusinessException;
import br.com.beyondtime.shared.util.XssSanitizer;
import br.com.beyondtime.telemetry.domain.SusEvaluation;
import br.com.beyondtime.telemetry.domain.SusPlatform;
import br.com.beyondtime.telemetry.domain.SusUsabilityGrade;
import br.com.beyondtime.telemetry.dto.SubmitSusEvaluationRequest;
import br.com.beyondtime.telemetry.dto.SusEvaluationResponse;
import br.com.beyondtime.telemetry.dto.SusFocusGroupSummaryResponse;
import br.com.beyondtime.telemetry.repository.SusEvaluationRepository;
import br.com.beyondtime.telemetry.repository.SusGradeCountProjection;
import br.com.beyondtime.telemetry.repository.SusSummaryAggregateProjection;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
public class SusEvaluationService {

    private static final Logger log = LoggerFactory.getLogger(SusEvaluationService.class);
    public static final String DEFAULT_COHORT = "GRUPO_FOCAL_50PLUS_SE";
    public static final long DEFAULT_COOLDOWN_HOURS = 24L;

    private final SusEvaluationRepository susEvaluationRepository;
    private final UserRepository userRepository;
    private final long submissionCooldownHours;

    public SusEvaluationService(
            SusEvaluationRepository susEvaluationRepository,
            UserRepository userRepository) {
        this(susEvaluationRepository, userRepository, DEFAULT_COOLDOWN_HOURS);
    }

    @Autowired
    public SusEvaluationService(
            SusEvaluationRepository susEvaluationRepository,
            UserRepository userRepository,
            @Value("${beyondtime.telemetry.sus.cooldown-hours:24}") long submissionCooldownHours) {
        this.susEvaluationRepository = susEvaluationRepository;
        this.userRepository = userRepository;
        this.submissionCooldownHours = Math.max(0L, submissionCooldownHours);
    }

    @Transactional
    public SusEvaluationResponse submitEvaluation(UUID authenticatedUserId, SubmitSusEvaluationRequest request) {
        User user = requireActiveUser(authenticatedUserId);

        if (XssSanitizer.containsMaliciousScript(request.focusGroupCohort())
                || XssSanitizer.containsMaliciousScript(request.comments())) {
            throw new BusinessException(
                    "XSS_PAYLOAD_DETECTED",
                    "Conteúdo não permitido detectado nos dados da avaliação.",
                    HttpStatus.BAD_REQUEST
            );
        }

        SusPlatform platform = request.platform() != null ? request.platform() : SusPlatform.WEB;
        String cohort = sanitizeCohort(request.focusGroupCohort());

        // Proteção contra duplicidade por turma (1 avaliação por usuário por turma do Grupo Focal)
        if (susEvaluationRepository.existsByUserIdAndFocusGroupCohortIgnoreCase(user.getId(), cohort)) {
            throw new BusinessException(
                    "SUS_COHORT_ALREADY_EVALUATED",
                    "Você já registrou sua avaliação SUS para esta turma do Grupo Focal. Obrigado pela participação!",
                    HttpStatus.CONFLICT
            );
        }

        // Proteção contra múltiplos envios consecutivos (cooldown anti-spam por usuário)
        if (submissionCooldownHours > 0) {
            susEvaluationRepository.findTopByUserIdOrderByCreatedAtDesc(user.getId())
                    .ifPresent(lastEvaluation -> {
                        OffsetDateTime nextAllowedAt = lastEvaluation.getCreatedAt().plusHours(submissionCooldownHours);
                        if (nextAllowedAt.isAfter(OffsetDateTime.now())) {
                            throw new BusinessException(
                                    "SUS_SUBMISSION_COOLDOWN",
                                    "Você já enviou uma avaliação recentemente. Aguarde " + submissionCooldownHours
                                            + " horas antes de registrar uma nova avaliação.",
                                    HttpStatus.TOO_MANY_REQUESTS
                            );
                        }
                    });
        }

        String sanitizedComments = XssSanitizer.sanitizeMultiLine(request.comments());
        if (sanitizedComments != null && sanitizedComments.isBlank()) {
            sanitizedComments = null;
        }

        BigDecimal susScore = SusScoreCalculator.calculate(
                request.q1(), request.q2(), request.q3(), request.q4(), request.q5(),
                request.q6(), request.q7(), request.q8(), request.q9(), request.q10()
        );
        SusUsabilityGrade grade = SusScoreCalculator.classify(susScore);

        SusEvaluation evaluation = new SusEvaluation(
                user.getId(),
                platform,
                cohort,
                request.q1().shortValue(),
                request.q2().shortValue(),
                request.q3().shortValue(),
                request.q4().shortValue(),
                request.q5().shortValue(),
                request.q6().shortValue(),
                request.q7().shortValue(),
                request.q8().shortValue(),
                request.q9().shortValue(),
                request.q10().shortValue(),
                susScore,
                grade,
                sanitizedComments
        );

        SusEvaluation saved;
        try {
            saved = susEvaluationRepository.saveAndFlush(evaluation);
        } catch (DataIntegrityViolationException ex) {
            throw new BusinessException(
                    "SUS_COHORT_ALREADY_EVALUATED",
                    "Você já registrou sua avaliação SUS para esta turma do Grupo Focal. Obrigado pela participação!",
                    HttpStatus.CONFLICT
            );
        }
        log.info("[BeyondTime RF-14 SUS] Avaliação id={} userId={} platform={} cohort={} score={} grade={}.",
                saved.getId(), user.getId(), platform, cohort, susScore, grade);

        return SusEvaluationResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public List<SusEvaluationResponse> listMyEvaluations(UUID authenticatedUserId) {
        requireActiveUser(authenticatedUserId);
        return susEvaluationRepository.findByUserIdOrderByCreatedAtDesc(authenticatedUserId)
                .stream()
                .map(SusEvaluationResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public SusFocusGroupSummaryResponse getFocusGroupSummary(UUID authenticatedUserId, String cohortFilter) {
        User user = requireActiveUser(authenticatedUserId);
        if (user.getRole() != UserRole.ADMIN && user.getRole() != UserRole.MODERATOR) {
            throw new BusinessException(
                    "FORBIDDEN",
                    "Acesso restrito à equipe de administração/moderação para visualização do painel agregado do Grupo Focal.",
                    HttpStatus.FORBIDDEN
            );
        }

        String normalizedCohort = (cohortFilter != null && !cohortFilter.isBlank())
                ? XssSanitizer.sanitizeSingleLine(cohortFilter).trim().toUpperCase(Locale.ROOT)
                : null;
        if (normalizedCohort != null && normalizedCohort.isBlank()) {
            normalizedCohort = null;
        }

        BigDecimal targetScore = SusScoreCalculator.FOCUS_GROUP_TARGET_SCORE;
        SusSummaryAggregateProjection aggregate = (normalizedCohort != null)
                ? susEvaluationRepository.aggregateSummaryByCohort(normalizedCohort, targetScore)
                : susEvaluationRepository.aggregateSummaryAll(targetScore);

        Map<String, Long> gradeBreakdown = new LinkedHashMap<>();
        for (SusUsabilityGrade grade : SusUsabilityGrade.values()) {
            gradeBreakdown.put(grade.name(), 0L);
        }

        long totalResponses = (aggregate != null && aggregate.getTotalResponses() != null)
                ? aggregate.getTotalResponses()
                : 0L;

        if (totalResponses == 0L) {
            return new SusFocusGroupSummaryResponse(
                    0L,
                    BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP),
                    BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP),
                    BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP),
                    targetScore,
                    false,
                    BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP),
                    normalizedCohort,
                    gradeBreakdown,
                    Map.of()
            );
        }

        List<SusGradeCountProjection> gradeCounts = (normalizedCohort != null)
                ? susEvaluationRepository.countByGradeByCohort(normalizedCohort)
                : susEvaluationRepository.countByGradeAll();
        for (SusGradeCountProjection row : gradeCounts) {
            if (row.getGrade() != null && row.getTotal() != null) {
                gradeBreakdown.put(row.getGrade().name(), row.getTotal());
            }
        }

        BigDecimal average = scaleDouble(aggregate.getAverageSusScore());
        BigDecimal min = aggregate.getMinSusScore() != null
                ? aggregate.getMinSusScore().setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal max = aggregate.getMaxSusScore() != null
                ? aggregate.getMaxSusScore().setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        long aboveTargetCount = aggregate.getAboveTargetCount() != null ? aggregate.getAboveTargetCount() : 0L;

        BigDecimal percentageAboveTarget = BigDecimal.valueOf(aboveTargetCount)
                .multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(totalResponses), 2, RoundingMode.HALF_UP);

        Map<String, BigDecimal> averageByQuestion = new LinkedHashMap<>();
        averageByQuestion.put("q1", scaleDouble(aggregate.getAvgQ1()));
        averageByQuestion.put("q2", scaleDouble(aggregate.getAvgQ2()));
        averageByQuestion.put("q3", scaleDouble(aggregate.getAvgQ3()));
        averageByQuestion.put("q4", scaleDouble(aggregate.getAvgQ4()));
        averageByQuestion.put("q5", scaleDouble(aggregate.getAvgQ5()));
        averageByQuestion.put("q6", scaleDouble(aggregate.getAvgQ6()));
        averageByQuestion.put("q7", scaleDouble(aggregate.getAvgQ7()));
        averageByQuestion.put("q8", scaleDouble(aggregate.getAvgQ8()));
        averageByQuestion.put("q9", scaleDouble(aggregate.getAvgQ9()));
        averageByQuestion.put("q10", scaleDouble(aggregate.getAvgQ10()));

        return new SusFocusGroupSummaryResponse(
                totalResponses,
                average,
                min,
                max,
                targetScore,
                SusScoreCalculator.meetsFocusGroupTarget(average),
                percentageAboveTarget,
                normalizedCohort,
                gradeBreakdown,
                averageByQuestion
        );
    }

    private BigDecimal scaleDouble(Double value) {
        if (value == null || !Double.isFinite(value)) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP);
    }

    private User requireActiveUser(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new BusinessException(
                        "USER_NOT_FOUND",
                        "Usuário não encontrado.",
                        HttpStatus.NOT_FOUND
                ));
        if (!user.isActive()) {
            throw new BusinessException(
                    "ACCOUNT_INACTIVE",
                    "Esta conta não está ativa para registrar avaliações.",
                    HttpStatus.FORBIDDEN
            );
        }
        return user;
    }

    private String sanitizeCohort(String rawCohort) {
        if (rawCohort == null || rawCohort.isBlank()) {
            return DEFAULT_COHORT;
        }
        String sanitized = XssSanitizer.sanitizeSingleLine(rawCohort).trim().toUpperCase(Locale.ROOT);
        return sanitized.isBlank() ? DEFAULT_COHORT : sanitized;
    }
}
