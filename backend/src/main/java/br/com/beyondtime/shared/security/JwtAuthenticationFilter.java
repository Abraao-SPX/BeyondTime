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
import java.util.List;
import java.util.UUID;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final String BEARER_PREFIX = "Bearer ";

    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final AuthSessionRepository authSessionRepository;

    @Autowired
    public JwtAuthenticationFilter(
            JwtService jwtService,
            UserRepository userRepository,
            AuthSessionRepository authSessionRepository) {
        this.jwtService = jwtService;
        this.userRepository = userRepository;
        this.authSessionRepository = authSessionRepository;
    }

    public JwtAuthenticationFilter(JwtService jwtService, UserRepository userRepository) {
        this(jwtService, userRepository, null);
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
                var userOpt = userRepository.findById(tokenPrincipal.userId());
                if (userOpt.isPresent() && userOpt.get().isActive()) {
                    User user = userOpt.get();
                    UUID sessionId = tokenPrincipal.sessionId();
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

                    AuthenticatedUser verifiedPrincipal = new AuthenticatedUser(
                            user.getId(),
                            user.getEmail(),
                            user.getRole(),
                            sessionId
                    );
                    var authority = new SimpleGrantedAuthority("ROLE_" + user.getRole().name());
                    var authToken = new UsernamePasswordAuthenticationToken(
                            verifiedPrincipal,
                            null,
                            List.of(authority)
                    );
                    authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(authToken);
                } else {
                    SecurityContextHolder.clearContext();
                }
            } catch (Exception ignored) {
                SecurityContextHolder.clearContext();
            }
        }

        filterChain.doFilter(request, response);
    }
}
