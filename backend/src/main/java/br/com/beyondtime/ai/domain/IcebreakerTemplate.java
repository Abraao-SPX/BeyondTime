package br.com.beyondtime.ai.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;

@Entity
@Table(name = "icebreaker_templates")
public class IcebreakerTemplate {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "hobby_id")
    private Integer hobbyId;

    @Column(name = "safe_place_id")
    private Integer safePlaceId;

    @Column(name = "template_text", nullable = false, length = 200)
    private String templateText;

    @Column(name = "word_count", nullable = false)
    private short wordCount;

    @Column(name = "active", nullable = false)
    private boolean active = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    protected IcebreakerTemplate() {
    }

    public IcebreakerTemplate(Integer id, Integer hobbyId, Integer safePlaceId, String templateText, short wordCount, boolean active) {
        this.id = id;
        this.hobbyId = hobbyId;
        this.safePlaceId = safePlaceId;
        this.templateText = templateText;
        this.wordCount = wordCount;
        this.active = active;
        this.createdAt = OffsetDateTime.now();
    }

    public Integer getId() {
        return id;
    }

    public Integer getHobbyId() {
        return hobbyId;
    }

    public Integer getSafePlaceId() {
        return safePlaceId;
    }

    public String getTemplateText() {
        return templateText;
    }

    public short getWordCount() {
        return wordCount;
    }

    public boolean isActive() {
        return active;
    }

    public OffsetDateTime getCreatedAt() {
        return createdAt;
    }
}
