package br.com.beyondtime.auth.repository;

import br.com.beyondtime.auth.domain.User;
import br.com.beyondtime.auth.domain.UserStatus;
import br.com.beyondtime.shared.security.AccountComplianceProjection;
import br.com.beyondtime.shared.security.AuthSessionPrincipalSnapshot;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface UserRepository extends JpaRepository<User, UUID> {

    Optional<User> findByEmailIgnoreCase(String email);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM User u WHERE LOWER(u.email) = LOWER(:email)")
    Optional<User> findByEmailIgnoreCaseForUpdate(@Param("email") String email);

    boolean existsByEmailIgnoreCase(String email);

    boolean existsByPhone(String phone);

    boolean existsByIdAndStatus(UUID id, UserStatus status);

    @Query("""
            SELECT new br.com.beyondtime.shared.security.AccountComplianceProjection(
                u.id,
                u.status,
                u.email,
                u.role,
                u.birthDate,
                p.id,
                p.displayName,
                p.firstName,
                p.cityId,
                p.verifiedBadge50plus,
                p.verificationStatus,
                p.verifiedAt,
                (SELECT COUNT(pi) FROM ProfileIntent pi WHERE pi.id.profileId = p.id),
                (SELECT COUNT(ph) FROM ProfileHobby ph WHERE ph.id.profileId = p.id),
                s.id,
                s.revokedAt,
                s.expiresAt,
                s.biometricVerifiedAt
            )
            FROM User u
            LEFT JOIN Profile p ON p.userId = u.id
            LEFT JOIN AuthSession s ON s.id = :sessionId AND s.user.id = u.id
            WHERE u.id = :userId
            """)
    Optional<AccountComplianceProjection> findAccountComplianceSnapshot(
            @Param("userId") UUID userId,
            @Param("sessionId") UUID sessionId
    );

    @Query("""
            SELECT new br.com.beyondtime.shared.security.AccountComplianceProjection(
                u.id,
                u.status,
                u.email,
                u.role,
                u.birthDate,
                p.id,
                p.displayName,
                p.firstName,
                p.cityId,
                p.verifiedBadge50plus,
                p.verificationStatus,
                p.verifiedAt,
                (SELECT COUNT(pi) FROM ProfileIntent pi WHERE pi.id.profileId = p.id),
                (SELECT COUNT(ph) FROM ProfileHobby ph WHERE ph.id.profileId = p.id),
                CAST(null AS java.util.UUID),
                CAST(null AS java.time.OffsetDateTime),
                CAST(null AS java.time.OffsetDateTime),
                CAST(null AS java.time.OffsetDateTime)
            )
            FROM User u
            LEFT JOIN Profile p ON p.userId = u.id
            WHERE u.id = :userId
            """)
    Optional<AccountComplianceProjection> findAccountComplianceSnapshotWithoutSession(
            @Param("userId") UUID userId
    );

    @Query("""
            SELECT new br.com.beyondtime.shared.security.AuthSessionPrincipalSnapshot(
                u.id,
                u.status,
                u.email,
                u.role,
                s.id,
                s.revokedAt,
                s.expiresAt
            )
            FROM User u
            LEFT JOIN AuthSession s ON s.id = :sessionId AND s.user.id = u.id
            WHERE u.id = :userId
            """)
    Optional<AuthSessionPrincipalSnapshot> findAuthSessionPrincipalSnapshot(
            @Param("userId") UUID userId,
            @Param("sessionId") UUID sessionId
    );
}
