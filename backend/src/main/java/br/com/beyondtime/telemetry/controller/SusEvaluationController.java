package br.com.beyondtime.telemetry.controller;

import br.com.beyondtime.shared.exception.BusinessException;
import br.com.beyondtime.shared.security.AuthenticatedUser;
import br.com.beyondtime.telemetry.dto.SubmitSusEvaluationRequest;
import br.com.beyondtime.telemetry.dto.SusEvaluationResponse;
import br.com.beyondtime.telemetry.dto.SusFocusGroupSummaryResponse;
import br.com.beyondtime.telemetry.service.SusEvaluationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * RF-14 — Coleta In-App de Avaliação SUS (System Usability Scale — Grupo Focal 50+).
 */
@RestController
@RequestMapping("/api/v1/telemetry/sus")
public class SusEvaluationController {

    private final SusEvaluationService susEvaluationService;

    public SusEvaluationController(SusEvaluationService susEvaluationService) {
        this.susEvaluationService = susEvaluationService;
    }

    @PostMapping
    public ResponseEntity<SusEvaluationResponse> submitEvaluation(
            @AuthenticationPrincipal AuthenticatedUser currentUser,
            @Valid @RequestBody SubmitSusEvaluationRequest request) {
        AuthenticatedUser user = requireAuthenticatedUser(currentUser);
        SusEvaluationResponse response = susEvaluationService.submitEvaluation(user.userId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping("/me")
    public ResponseEntity<List<SusEvaluationResponse>> listMyEvaluations(
            @AuthenticationPrincipal AuthenticatedUser currentUser) {
        AuthenticatedUser user = requireAuthenticatedUser(currentUser);
        return ResponseEntity.ok(susEvaluationService.listMyEvaluations(user.userId()));
    }

    @GetMapping("/summary")
    @PreAuthorize("hasAnyRole('ADMIN', 'MODERATOR')")
    public ResponseEntity<SusFocusGroupSummaryResponse> getFocusGroupSummary(
            @AuthenticationPrincipal AuthenticatedUser currentUser,
            @RequestParam(name = "cohort", required = false) String cohort) {
        AuthenticatedUser user = requireAuthenticatedUser(currentUser);
        return ResponseEntity.ok(susEvaluationService.getFocusGroupSummary(user.userId(), cohort));
    }

    private AuthenticatedUser requireAuthenticatedUser(AuthenticatedUser currentUser) {
        if (currentUser == null || currentUser.userId() == null) {
            throw new BusinessException(
                    "UNAUTHORIZED",
                    "Autenticação necessária. Faça login novamente para enviar sua avaliação.",
                    HttpStatus.UNAUTHORIZED
            );
        }
        return currentUser;
    }
}
