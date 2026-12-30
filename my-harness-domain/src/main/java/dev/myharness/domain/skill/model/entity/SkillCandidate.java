package dev.myharness.domain.skill.model.entity;

import dev.myharness.domain.skill.model.valobj.SkillInvocationPolicy;
import dev.myharness.domain.skill.model.valobj.SkillSource;
import java.util.Optional;

/**
 * SkillCandidate 表示SkillCandidate。
 */
public record SkillCandidate(
        String name,
        String description,
        Optional<String> whenToUse,
        SkillInvocationPolicy invocation,
        SkillSource source,
        String provider,
        Optional<String> path,
        int rank,
        String locator
) {}
