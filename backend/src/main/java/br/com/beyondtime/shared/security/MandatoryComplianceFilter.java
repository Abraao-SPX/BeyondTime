package br.com.beyondtime.shared.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.time.Instant;
import java.util.List;

/**
 * RF-02, RF-03, RF-11 — Filtro fail-closed de conformidade obrigatória no servidor.
 * Impede acesso às rotas core (descoberta, interações, matches, chat, bloqueios, denúncias e IA)
 * enquanto o banco de dados não confirmar: perfil completo (50+), 3..10 hobbies,
 * Selo de Verificado 50+ e validação facial na sessão de login atual.
 *
 * Rotas de onboarding/auth/perfil/biometria/LGPD permanecem acessíveis para que o usuário
 * possa cumprir as etapas obrigatórias ou exercer seus direitos LGPD (RF-13 / RF-14).
 */
@Component
public class MandatoryComplianceFilter extends OncePerRequestFilter {

    public static final String COMPLIANCE_REPORT_ATTR =
            MandatoryComplianceFilter.class.getName() + ".COMPLIANCE_REPORT";

    private static final List<String> GATED_CORE_PREFIXES = List.of(
            "/api/v1/discovery",
            "/api/v1/interactions",
            "/api/v1/matches",
            "/api/v1/chat",
            "/api/v1/blocks",
            "/api/v1/moderation",
            "/api/v1/ai"
    );

    private final MandatoryAccountComplianceService complianceService;
    private final ObjectMapper objectMapper;

    public MandatoryComplianceFilter(
            MandatoryAccountComplianceService complianceService,
            ObjectMapper objectMapper) {
        this.complianceService = complianceService;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        String path = request.getRequestURI();
        if (!requiresFullCompliance(path)) {
            filterChain.doFilter(request, response);
            return;
        }

        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof AuthenticatedUser principal)) {
            filterChain.doFilter(request, response);
            return;
        }

        Object cached = request.getAttribute(COMPLIANCE_REPORT_ATTR);
        MandatoryAccountComplianceService.ComplianceReport report =
                (cached instanceof MandatoryAccountComplianceService.ComplianceReport preloaded)
                        ? preloaded
                        : complianceService.evaluate(principal);
        if (report.mandatoryComplianceMet()) {
            filterChain.doFilter(request, response);
            return;
        }

        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(
                HttpStatus.FORBIDDEN,
                report.primaryBlockingMessage() != null
                        ? report.primaryBlockingMessage()
                        : "Conclua as etapas obrigatórias da sua conta para continuar."
        );
        pd.setTitle("Etapa Obrigatória Pendente");
        pd.setType(URI.create("https://api.beyondtime.com.br/errors/mandatory-compliance-required"));
        pd.setProperty("code", report.primaryBlockingCode());
        pd.setProperty("missingRequirements", report.missingRequirements());
        pd.setProperty("timestamp", Instant.now());
        objectMapper.writeValue(response.getOutputStream(), pd);
    }

    public static boolean requiresFullCompliance(String requestUri) {
        if (requestUri == null || requestUri.isBlank()) {
            return false;
        }
        for (String prefix : GATED_CORE_PREFIXES) {
            if (requestUri.equals(prefix) || requestUri.startsWith(prefix + "/")) {
                return true;
            }
        }
        return false;
    }
}
