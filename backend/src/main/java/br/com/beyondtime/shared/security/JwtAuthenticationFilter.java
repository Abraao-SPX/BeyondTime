package br.com.beyondtime.shared.security;

import br.com.beyondtime.auth.domain.AuthSession;
import br.com.beyondtime.auth.domain.User;
import br.com.beyondtime.auth.repository.AuthSessionRepository;
import br.com.beyondtime.auth.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final String BEARER_PREFIX = "Bearer ";

    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final AuthSessionRepository authSessionRepository;
    private final MandatoryAccountComplianceService complianceService;

    @Autowired
    public JwtAuthenticationFilter(
            JwtService jwtService,
            UserRepository userRepository,
            AuthSessionRepository authSessionRepository,
            MandatoryAccountComplianceService complianceService) {
        this.jwtService = jwtService;
        this.userRepository = userRepository;
        this.authSessionRepository = authSessionRepository;
        this.complianceService = complianceService;
    }

    public JwtAuthenticationFilter(
            JwtService jwtService,
            UserRepository userRepository,
            AuthSessionRepository authSessionRepository) {
        this(jwtService, userRepository, authSessionRepository, null);
    }

    public JwtAuthenticationFilter(JwtService jwtService, UserRepository userRepository) {
        this(jwtService, userRepository, null, null);
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        String authHeader = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (authHeader == null || !authHeader.startsWith(BEARER_PREFIX)) {
            filterChain.doFilter(request, response);
            return;
        }

        String jwt = authHeader.substring(BEARER_PREFIX.length()).trim();
        if (!jwt.isEmpty() && SecurityContextHolder.getContext().getAuthentication() == null) {
            try {
                AuthenticatedUser tokenPrincipal = jwtService.parseAccessToken(jwt);
                UUID userId = tokenPrincipal.userId();
                UUID sessionId = tokenPrincipal.sessionId();

                // Em rotas core, consolida autenticação + sessão + conformidade em UMA ÚNICA query SQL
                if (complianceService != null && MandatoryComplianceFilter.requiresFullCompliance(request.getRequestURI())) {
                    var snapshotOpt = complianceService.loadAuthenticatedCompliance(userId, sessionId);
                    if (snapshotOpt.isPresent()) {
                        var snapshot = snapshotOpt.get();
                        AccountComplianceProjection projection = snapshot.projection();
                        if (projection.isUserActive() && snapshot.sessionActive()) {
                            request.setAttribute(
                                    MandatoryComplianceFilter.COMPLIANCE_REPORT_ATTR,
                                    snapshot.complianceReport()
                            );
                            populateSecurityContext(
                                    request,
                                    new AuthenticatedUser(
                                            projection.userId(),
                                            projection.email(),
                                            projection.role(),
                                            sessionId
                                    )
                            );
                        } else {
                            SecurityContextHolder.clearContext();
                        }
                    } else {
                        SecurityContextHolder.clearContext();
                    }
                    filterChain.doFilter(request, response);
                    return;
                }

                // Em rotas não-core com sessionId, consolida User + AuthSession em UMA ÚNICA query SQL
                if (sessionId != null) {
                    var principalOpt = userRepository.findAuthSessionPrincipalSnapshot(userId, sessionId);
                    if (principalOpt.isPresent()) {
                        AuthSessionPrincipalSnapshot principal = principalOpt.get();
                        if (principal.isUserActive() && principal.isSessionActiveAt(OffsetDateTime.now())) {
                            populateSecurityContext(
                                    request,
                                    new AuthenticatedUser(
                                            principal.userId(),
                                            principal.email(),
                                            principal.role(),
                                            sessionId
                                    )
                            );
                        } else {
                            SecurityContextHolder.clearContext();
                        }
                        filterChain.doFilter(request, response);
                        return;
                    }
                }

                // Fallback para tokens sem sessionId ou testes unitários com mocks de UserRepository
                var userOpt = userRepository.findById(userId);
                if (userOpt.isPresent() && userOpt.get().isActive()) {
                    User user = userOpt.get();
                    if (sessionId != null && authSessionRepository != null) {
                        boolean sessionActive = authSessionRepository.findByIdAndUserId(sessionId, user.getId())
                                .map(AuthSession::isActive)
                                .orElse(false);
                        if (!sessionActive) {
                            SecurityContextHolder.clearContext();
                            filterChain.doFilter(request, response);
                            return;
                        }
                    }

                    populateSecurityContext(
                            request,
                            new AuthenticatedUser(
                                    user.getId(),
                                    user.getEmail(),
                                    user.getRole(),
                                    sessionId
                            )
                    );
                } else {
                    SecurityContextHolder.clearContext();
                }
            } catch (Exception ignored) {
                SecurityContextHolder.clearContext();
            }
        }

        filterChain.doFilter(request, response);
    }

    private void populateSecurityContext(HttpServletRequest request, AuthenticatedUser verifiedPrincipal) {
        var authority = new SimpleGrantedAuthority("ROLE_" + verifiedPrincipal.role().name());
        var authToken = new UsernamePasswordAuthenticationToken(
                verifiedPrincipal,
                null,
                List.of(authority)
        );
        authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
        SecurityContextHolder.getContext().setAuthentication(authToken);
    }
}
