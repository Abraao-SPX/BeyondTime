package br.com.beyondtime.shared.security;

import br.com.beyondtime.auth.domain.User;
import br.com.beyondtime.auth.domain.UserRole;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Date;
import java.util.HexFormat;
import java.util.UUID;

@Service
public class JwtService {

    public static final String INSECURE_DEFAULT_SECRET =
            "beyondtime_dev_secret_key_for_local_testing_minimum_256_bits_2026_uninassau";

    private static final String ISSUER = "beyondtime-api";

    private final SecretKey secretKey;
    private final long accessTokenExpirationMinutes;
    private final long refreshTokenExpirationDays;
    private final SecureRandom secureRandom = new SecureRandom();

    @Autowired
    public JwtService(
            @Value("${beyondtime.security.jwt.secret:}") String secret,
            @Value("${beyondtime.security.jwt.access-token-expiration-minutes:15}") long accessTokenExpirationMinutes,
            @Value("${beyondtime.security.jwt.refresh-token-expiration-days:365}") long refreshTokenExpirationDays,
            Environment environment) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("JWT_SECRET_KEY é obrigatória e não pode estar vazia (fail-closed). Configure a variável de ambiente JWT_SECRET_KEY.");
        }
        if (secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalArgumentException("JWT_SECRET_KEY deve possuir no mínimo 32 bytes (256 bits).");
        }
        boolean isDevOrTest = environment != null && environment.acceptsProfiles(Profiles.of("test", "dev", "local"));
        if (!isDevOrTest && INSECURE_DEFAULT_SECRET.equals(secret)) {
            throw new IllegalStateException("JWT_SECRET_KEY insegura detectada em perfil produtivo. Defina uma chave forte única via variável de ambiente.");
        }
        this.secretKey = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.accessTokenExpirationMinutes = accessTokenExpirationMinutes;
        this.refreshTokenExpirationDays = refreshTokenExpirationDays;
    }

    public JwtService(String secret, long accessTokenExpirationMinutes, long refreshTokenExpirationDays) {
        this(secret, accessTokenExpirationMinutes, refreshTokenExpirationDays, null);
    }

    public String generateAccessToken(User user) {
        return generateAccessToken(user, null);
    }

    public String generateAccessToken(User user, UUID sessionId) {
        Instant now = Instant.now();
        Instant expiration = now.plus(accessTokenExpirationMinutes, ChronoUnit.MINUTES);

        var builder = Jwts.builder()
                .id(UUID.randomUUID().toString())
                .issuer(ISSUER)
                .subject(user.getId().toString())
                .claim("email", user.getEmail())
                .claim("role", user.getRole().name())
                .issuedAt(Date.from(now))
                .expiration(Date.from(expiration));

        if (sessionId != null) {
            builder.claim("sid", sessionId.toString());
        }

        return builder
                .signWith(secretKey)
                .compact();
    }

    public AuthenticatedUser parseAccessToken(String token) {
        Claims claims = Jwts.parser()
                .verifyWith(secretKey)
                .requireIssuer(ISSUER)
                .build()
                .parseSignedClaims(token)
                .getPayload();

        UUID userId = UUID.fromString(claims.getSubject());
        String email = claims.get("email", String.class);
        String roleStr = claims.get("role", String.class);
        UserRole role = UserRole.valueOf(roleStr);
        String sidStr = claims.get("sid", String.class);
        UUID sessionId = (sidStr != null && !sidStr.isBlank()) ? UUID.fromString(sidStr) : null;

        return new AuthenticatedUser(userId, email, role, sessionId);
    }

    public String generateRawRefreshToken() {
        byte[] randomBytes = new byte[48];
        secureRandom.nextBytes(randomBytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);
    }

    public String hashRefreshToken(String rawRefreshToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashBytes = digest.digest(rawRefreshToken.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashBytes);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("Algoritmo SHA-256 indisponível na JVM.", ex);
        }
    }

    public String hashWithSecretPepper(String input) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(secretKey);
            byte[] hmacBytes = mac.doFinal(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hmacBytes);
        } catch (NoSuchAlgorithmException | InvalidKeyException ex) {
            throw new IllegalStateException("Algoritmo HmacSHA256 indisponível ou chave inválida.", ex);
        }
    }

    public long getAccessTokenExpirationSeconds() {
        return accessTokenExpirationMinutes * 60;
    }

    public long getRefreshTokenExpirationDays() {
        return refreshTokenExpirationDays;
    }

    public long getRefreshTokenExpirationSeconds() {
        return refreshTokenExpirationDays * 24 * 60 * 60;
    }
}
