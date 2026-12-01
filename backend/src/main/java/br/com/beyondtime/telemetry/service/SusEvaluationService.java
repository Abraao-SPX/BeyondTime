package br.com.beyondtime.telemetry.service;

import br.com.beyondtime.auth.domain.User;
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
        requireActiveUser(authenticatedUserId);

        String normalizedCohort = (cohortFilter != null && !cohortFilter.isBlank())
                ? XssSanitizer.sanitizeSingleLine(cohortFilter)
                : null;

        List<SusEvaluation> evaluations = (normalizedCohort != null && !normalizedCohort.isBlank())
                ? susEvaluationRepository.findByFocusGroupCohortIgnoreCaseOrderByCreatedAtDesc(normalizedCohort)
                : susEvaluationRepository.findAllByOrderByCreatedAtDesc();

        Map<String, Long> gradeBreakdown = new LinkedHashMap<>();
        for (SusUsabilityGrade grade : SusUsabilityGrade.values()) {
            gradeBreakdown.put(grade.name(), 0L);
        }

        if (evaluations.isEmpty()) {
            return new SusFocusGroupSummaryResponse(
                    0L,
                    BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP),
                    BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP),
                    BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP),
                    SusScoreCalculator.FOCUS_GROUP_TARGET_SCORE,
                    false,
                    BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP),
                    normalizedCohort,
                    gradeBreakdown,
                    Map.of()
            );
        }

        BigDecimal sum = BigDecimal.ZERO;
        BigDecimal min = null;
        BigDecimal max = null;
        long aboveTargetCount = 0;
        long[] qSums = new long[10];

        for (SusEvaluation eval : evaluations) {
            BigDecimal score = eval.getSusScore();
            sum = sum.add(score);
            if (min == null || score.compareTo(min) < 0) {
                min = score;
            }
            if (max == null || score.compareTo(max) > 0) {
                max = score;
            }
            if (SusScoreCalculator.meetsFocusGroupTarget(score)) {
                aboveTargetCount++;
            }
            gradeBreakdown.merge(eval.getUsabilityGrade().name(), 1L, Long::sum);

            qSums[0] += eval.getQ1();
            qSums[1] += eval.getQ2();
            qSums[2] += eval.getQ3();
            qSums[3] += eval.getQ4();
            qSums[4] += eval.getQ5();
            qSums[5] += eval.getQ6();
            qSums[6] += eval.getQ7();
            qSums[7] += eval.getQ8();
            qSums[8] += eval.getQ9();
            qSums[9] += eval.getQ10();
        }

        BigDecimal count = BigDecimal.valueOf(evaluations.size());
        BigDecimal average = sum.divide(count, 2, RoundingMode.HALF_UP);
        BigDecimal percentageAboveTarget = BigDecimal.valueOf(aboveTargetCount)
                .multiply(BigDecimal.valueOf(100))
                .divide(count, 2, RoundingMode.HALF_UP);

        Map<String, BigDecimal> averageByQuestion = new LinkedHashMap<>();
        for (int i = 0; i < 10; i++) {
            averageByQuestion.put(
                    "q" + (i + 1),
                    BigDecimal.valueOf(qSums[i]).divide(count, 2, RoundingMode.HALF_UP)
            );
        }

        return new SusFocusGroupSummaryResponse(
                evaluations.size(),
                average,
                min.setScale(2, RoundingMode.HALF_UP),
                max.setScale(2, RoundingMode.HALF_UP),
                SusScoreCalculator.FOCUS_GROUP_TARGET_SCORE,
                SusScoreCalculator.meetsFocusGroupTarget(average),
                percentageAboveTarget,
                normalizedCohort,
                gradeBreakdown,
                averageByQuestion
        );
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
