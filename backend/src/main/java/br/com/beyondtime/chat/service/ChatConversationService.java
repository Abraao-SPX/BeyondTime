package br.com.beyondtime.chat.service;

import br.com.beyondtime.auth.domain.User;
import br.com.beyondtime.auth.repository.UserRepository;
import br.com.beyondtime.chat.domain.ChatMatch;
import br.com.beyondtime.chat.domain.Conversation;
import br.com.beyondtime.chat.domain.UserChatKey;
import br.com.beyondtime.chat.dto.ConversationSummaryResponse;
import br.com.beyondtime.chat.dto.EncryptedMessageResponse;
import br.com.beyondtime.chat.repository.ChatMatchRepository;
import br.com.beyondtime.chat.repository.ChatUserBlockRepository;
import br.com.beyondtime.chat.repository.ConversationRepository;
import br.com.beyondtime.chat.repository.EncryptedMessageRepository;
import br.com.beyondtime.chat.repository.UserChatKeyRepository;
import br.com.beyondtime.location.domain.City;
import br.com.beyondtime.location.repository.CityRepository;
import br.com.beyondtime.profile.domain.Hobby;
import br.com.beyondtime.profile.domain.Profile;
import br.com.beyondtime.profile.domain.ProfilePhoto;
import br.com.beyondtime.profile.repository.ConnectionIntentRepository;
import br.com.beyondtime.profile.repository.HobbyRepository;
import br.com.beyondtime.profile.repository.ProfileHobbyRepository;
import br.com.beyondtime.profile.repository.ProfileIntentRepository;
import br.com.beyondtime.profile.repository.ProfilePhotoRepository;
import br.com.beyondtime.profile.repository.ProfileRepository;
import br.com.beyondtime.profile.service.AvatarService;
import br.com.beyondtime.shared.exception.BusinessException;
import br.com.beyondtime.shared.exception.ResourceNotFoundException;
import br.com.beyondtime.shared.util.AgeValidator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Period;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class ChatConversationService {

    private final ChatMatchRepository chatMatchRepository;
    private final ConversationRepository conversationRepository;
    private final EncryptedMessageRepository encryptedMessageRepository;
    private final UserChatKeyRepository userChatKeyRepository;
    private final ChatUserBlockRepository chatUserBlockRepository;
    private final UserRepository userRepository;
    private final ProfileRepository profileRepository;
    private final ProfilePhotoRepository profilePhotoRepository;
    private final ProfileHobbyRepository profileHobbyRepository;
    private final HobbyRepository hobbyRepository;
    private final ProfileIntentRepository profileIntentRepository;
    private final ConnectionIntentRepository connectionIntentRepository;
    private final CityRepository cityRepository;
    private final AvatarService avatarService;
    private final TransactionTemplate requiresNewTx;

    public ChatConversationService(
            ChatMatchRepository chatMatchRepository,
            ConversationRepository conversationRepository,
            EncryptedMessageRepository encryptedMessageRepository,
            UserChatKeyRepository userChatKeyRepository,
            ChatUserBlockRepository chatUserBlockRepository,
            UserRepository userRepository,
            ProfileRepository profileRepository,
            ProfilePhotoRepository profilePhotoRepository,
            ProfileHobbyRepository profileHobbyRepository,
            HobbyRepository hobbyRepository,
            ProfileIntentRepository profileIntentRepository,
            ConnectionIntentRepository connectionIntentRepository,
            CityRepository cityRepository,
            AvatarService avatarService) {
        this(
                chatMatchRepository,
                conversationRepository,
                encryptedMessageRepository,
                userChatKeyRepository,
                chatUserBlockRepository,
                userRepository,
                profileRepository,
                profilePhotoRepository,
                profileHobbyRepository,
                hobbyRepository,
                profileIntentRepository,
                connectionIntentRepository,
                cityRepository,
                avatarService,
                null
        );
    }

    @Autowired
    public ChatConversationService(
            ChatMatchRepository chatMatchRepository,
            ConversationRepository conversationRepository,
            EncryptedMessageRepository encryptedMessageRepository,
            UserChatKeyRepository userChatKeyRepository,
            ChatUserBlockRepository chatUserBlockRepository,
            UserRepository userRepository,
            ProfileRepository profileRepository,
            ProfilePhotoRepository profilePhotoRepository,
            ProfileHobbyRepository profileHobbyRepository,
            HobbyRepository hobbyRepository,
            ProfileIntentRepository profileIntentRepository,
            ConnectionIntentRepository connectionIntentRepository,
            CityRepository cityRepository,
            AvatarService avatarService,
            PlatformTransactionManager transactionManager) {
        this.chatMatchRepository = chatMatchRepository;
        this.conversationRepository = conversationRepository;
        this.encryptedMessageRepository = encryptedMessageRepository;
        this.userChatKeyRepository = userChatKeyRepository;
        this.chatUserBlockRepository = chatUserBlockRepository;
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.profilePhotoRepository = profilePhotoRepository;
        this.profileHobbyRepository = profileHobbyRepository;
        this.hobbyRepository = hobbyRepository;
        this.profileIntentRepository = profileIntentRepository;
        this.connectionIntentRepository = connectionIntentRepository;
        this.cityRepository = cityRepository;
        this.avatarService = avatarService;
        if (transactionManager != null) {
            TransactionTemplate tpl = new TransactionTemplate(transactionManager);
            tpl.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            this.requiresNewTx = tpl;
        } else {
            this.requiresNewTx = null;
        }
    }

    @Transactional
    public ConversationSummaryResponse openOrCreateConversation(UUID currentUserId, UUID otherUserId) {
        if (currentUserId.equals(otherUserId)) {
            throw new BusinessException(
                    "SELF_CONVERSATION_NOT_ALLOWED",
                    "Não é possível iniciar uma conversa consigo mesmo.",
                    HttpStatus.BAD_REQUEST
            );
        }

        if (chatUserBlockRepository.existsBlockBetween(currentUserId, otherUserId)) {
            throw new BusinessException(
                    "CONTACT_BLOCKED",
                    "Esta conversa está indisponível devido a um bloqueio ativo.",
                    HttpStatus.FORBIDDEN
            );
        }

        boolean currentActive = userRepository.findById(currentUserId)
                .map(User::isActive)
                .orElse(false);
        boolean otherActive = userRepository.findById(otherUserId)
                .map(User::isActive)
                .orElse(false);

        UUID userA = currentUserId.toString().compareTo(otherUserId.toString()) < 0 ? currentUserId : otherUserId;
        UUID userB = currentUserId.toString().compareTo(otherUserId.toString()) < 0 ? otherUserId : currentUserId;

        ChatMatch match = (currentActive && otherActive)
                ? chatMatchRepository.findByPair(userA, userB)
                        .filter(m -> "ACTIVE".equalsIgnoreCase(m.getStatus()))
                        .orElse(null)
                : null;

        if (match == null) {
            throw new BusinessException(
                    "CONVERSATION_NOT_ALLOWED",
                    "Você precisa ter uma conexão ativa com esta pessoa para iniciar a conversa.",
                    HttpStatus.FORBIDDEN
            );
        }

        Conversation conversation = conversationRepository.findByMatchId(match.getId())
                .orElseGet(() -> createConversationSafely(match.getId()));

        return buildSummary(currentUserId, match, conversation);
    }

    private Conversation createConversationSafely(UUID matchId) {
        try {
            if (requiresNewTx != null) {
                Conversation created = requiresNewTx.execute(
                        status -> conversationRepository.saveAndFlush(new Conversation(matchId))
                );
                if (created != null) {
                    return created;
                }
            }
            return conversationRepository.saveAndFlush(new Conversation(matchId));
        } catch (DataIntegrityViolationException ex) {
            // Como a tentativa de inserção rodou em REQUIRES_NEW, a transação principal do PostgreSQL
            // permanece íntegra (sem SQLSTATE 25P02) e pode ler a conversa criada pela outra requisição.
            return conversationRepository.findByMatchId(matchId).orElseThrow(() -> ex);
        }
    }

    @Transactional(readOnly = true)
    public List<ConversationSummaryResponse> listMyConversations(UUID currentUserId) {
        List<ChatMatch> activeMatches = chatMatchRepository.findActiveMatchesForUser(currentUserId);
        if (activeMatches.isEmpty()) {
            return List.of();
        }

        // Pré-carrega em lote dados do próprio usuário, usuários de contato e chaves E2EE (AUD-028)
        Set<Integer> myHobbyIds = profileRepository.findByUserId(currentUserId)
                .map(p -> new HashSet<>(profileHobbyRepository.findHobbyIdsByProfileId(p.getId())))
                .orElseGet(HashSet::new);

        List<UUID> contactIds = activeMatches.stream()
                .map(m -> m.getOtherUserId(currentUserId))
                .distinct()
                .toList();
        Map<UUID, User> usersById = userRepository.findAllById(contactIds).stream()
                .collect(Collectors.toMap(User::getId, Function.identity(), (a, b) -> a, HashMap::new));
        Map<UUID, UserChatKey> keysById = userChatKeyRepository.findAllById(contactIds).stream()
                .collect(Collectors.toMap(UserChatKey::getUserId, Function.identity(), (a, b) -> a, HashMap::new));

        List<ConversationSummaryResponse> summaries = new ArrayList<>();

        for (ChatMatch match : activeMatches) {
            UUID otherUserId = match.getOtherUserId(currentUserId);
            User otherUser = usersById.get(otherUserId);
            if (otherUser == null || !otherUser.isActive()) {
                continue;
            }
            if (chatUserBlockRepository.existsBlockBetween(currentUserId, otherUserId)) {
                continue;
            }
            Optional<Conversation> convOpt = conversationRepository.findByMatchId(match.getId());
            if (convOpt.isEmpty() || !"ACTIVE".equalsIgnoreCase(convOpt.get().getStatus())) {
                continue;
            }
            summaries.add(buildSummary(
                    currentUserId,
                    match,
                    convOpt.get(),
                    Optional.of(otherUser),
                    Optional.ofNullable(keysById.get(otherUserId)),
                    myHobbyIds
            ));
        }

        summaries.sort(Comparator.comparing(
                ConversationSummaryResponse::updatedAt,
                Comparator.nullsLast(Comparator.reverseOrder())
        ));

        return summaries;
    }

    @Transactional(readOnly = true)
    public ConversationParticipants validateParticipationAndAccess(UUID conversationId, UUID currentUserId) {
        Conversation conversation = conversationRepository.findById(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversa", conversationId));

        ChatMatch match = chatMatchRepository.findById(conversation.getMatchId())
                .orElseThrow(() -> new ResourceNotFoundException("Conexão", conversation.getMatchId()));

        if (!match.involves(currentUserId)) {
            throw new BusinessException(
                    "CONVERSATION_ACCESS_DENIED",
                    "Você não tem permissão para acessar esta conversa.",
                    HttpStatus.FORBIDDEN
            );
        }

        UUID otherUserId = match.getOtherUserId(currentUserId);
        if (chatUserBlockRepository.existsBlockBetween(currentUserId, otherUserId)) {
            throw new BusinessException(
                    "CONTACT_BLOCKED",
                    "Conversa indisponível devido a bloqueio ativo.",
                    HttpStatus.FORBIDDEN
            );
        }

        if (!"ACTIVE".equalsIgnoreCase(conversation.getStatus()) || !"ACTIVE".equalsIgnoreCase(match.getStatus())) {
            throw new BusinessException(
                    "CONVERSATION_INACTIVE",
                    "Esta conversa foi congelada ou encerrada.",
                    HttpStatus.FORBIDDEN
            );
        }

        boolean currentActive = userRepository.findById(currentUserId).map(User::isActive).orElse(false);
        boolean otherActive = userRepository.findById(otherUserId).map(User::isActive).orElse(false);
        if (!currentActive || !otherActive) {
            throw new BusinessException(
                    "CONVERSATION_INACTIVE",
                    "Esta conversa não está disponível porque uma das contas está inativa ou foi excluída.",
                    HttpStatus.FORBIDDEN
            );
        }

        return new ConversationParticipants(conversation, match, currentUserId, otherUserId);
    }

    private ConversationSummaryResponse buildSummary(UUID currentUserId, ChatMatch match, Conversation conversation) {
        UUID contactId = match.getOtherUserId(currentUserId);
        Set<Integer> myHobbyIds = profileRepository.findByUserId(currentUserId)
                .map(p -> new HashSet<>(profileHobbyRepository.findHobbyIdsByProfileId(p.getId())))
                .orElseGet(HashSet::new);
        return buildSummary(
                currentUserId,
                match,
                conversation,
                userRepository.findById(contactId),
                userChatKeyRepository.findById(contactId),
                myHobbyIds
        );
    }

    private ConversationSummaryResponse buildSummary(
            UUID currentUserId,
            ChatMatch match,
            Conversation conversation,
            Optional<User> userOpt,
            Optional<UserChatKey> keyOpt,
            Set<Integer> myHobbyIds) {
        UUID contactId = match.getOtherUserId(currentUserId);

        Optional<Profile> profileOpt = profileRepository.findByUserId(contactId);

        String contactName = profileOpt.map(Profile::getDisplayName)
                .filter(name -> name != null && !name.isBlank())
                .orElse("Contato BeyondTime");

        Integer contactAge = userOpt.map(User::getBirthDate)
                .map(birthDate -> Period.between(birthDate, LocalDate.now(AgeValidator.SERGIPE_ZONE)).getYears())
                .orElse(null);

        String contactCity = profileOpt.map(Profile::getCityId)
                .flatMap(cityRepository::findById)
                .map(City::getName)
                .orElse("Sergipe");

        String avatarUrl = profileOpt
                .flatMap(p -> profilePhotoRepository.findByProfileIdAndPosition(p.getId(), (short) 1))
                .filter(photo -> "ACTIVE".equalsIgnoreCase(photo.getStatus()))
                .map(ProfilePhoto::getObjectKey)
                .map(avatarService::buildAvatarUrl)
                .orElse(null);

        String contactGoal = resolveContactGoal(profileOpt.orElse(null));
        boolean contactVerified = profileOpt.map(Profile::isVerifiedBadge50plus).orElse(false);
        int affinityPercent = match.getAffinityPercentage() != null
                ? match.getAffinityPercentage().setScale(0, RoundingMode.HALF_UP).intValue()
                : 85;
        List<String> sharedHobbies = resolveSharedHobbies(myHobbyIds, profileOpt.orElse(null));

        long unreadCount = encryptedMessageRepository.countByConversationIdAndRecipientIdAndReadAtIsNull(
                conversation.getId(), currentUserId
        );

        EncryptedMessageResponse lastMessage = encryptedMessageRepository
                .findTopByConversationIdOrderBySentAtDesc(conversation.getId())
                .map(EncryptedMessageResponse::from)
                .orElse(null);

        return new ConversationSummaryResponse(
                conversation.getId(),
                match.getId(),
                contactId,
                contactName,
                contactAge,
                contactCity,
                avatarUrl,
                contactGoal,
                contactVerified,
                affinityPercent,
                sharedHobbies,
                keyOpt.isPresent(),
                keyOpt.map(UserChatKey::getPublicKeyJwk).orElse(null),
                keyOpt.map(UserChatKey::getKeyVersion).orElse(null),
                unreadCount,
                lastMessage,
                conversation.getUpdatedAt()
        );
    }

    private String resolveContactGoal(Profile profile) {
        if (profile == null || profile.getId() == null) {
            return "Amizade";
        }
        List<Short> intentIds = profileIntentRepository.findIntentIdsByProfileId(profile.getId());
        if (intentIds.isEmpty()) {
            return "Amizade";
        }
        return connectionIntentRepository.findById(intentIds.get(0))
                .map(ci -> switch (ci.getCode().toUpperCase(Locale.ROOT)) {
                    case "RELATIONSHIP" -> "Relacionamento";
                    case "COMPANIONSHIP" -> "Companhia";
                    default -> "Amizade";
                })
                .orElse("Amizade");
    }

    private List<String> resolveSharedHobbies(Set<Integer> myHobbyIds, Profile contactProfile) {
        if (contactProfile == null || contactProfile.getId() == null || myHobbyIds == null || myHobbyIds.isEmpty()) {
            return List.of();
        }
        List<Integer> sharedIds = profileHobbyRepository.findHobbyIdsByProfileId(contactProfile.getId())
                .stream()
                .filter(myHobbyIds::contains)
                .toList();
        if (sharedIds.isEmpty()) {
            return List.of();
        }
        return hobbyRepository.findAllById(sharedIds).stream()
                .map(Hobby::getName)
                .toList();
    }

    public record ConversationParticipants(
            Conversation conversation,
            ChatMatch match,
            UUID currentUserId,
            UUID otherUserId
    ) {
    }
}
