// Original SpecsRelay implementation of selected upstream ideas. No upstream
// runtime or Skill is bundled. Adoption pins and limits live in the watchlist.
export const SPEC_POLICY_VERSION = "2026-10-05.1";

export const SPEC_MECHANISMS = Object.freeze({
  "decision-frontier": { source: "U01", method: "idea-reimplementation" },
  "requirement-coverage": { source: "U03", method: "idea-reimplementation" },
  "material-review": { source: "U05", method: "idea-reimplementation" },
  "revision-lineage": { source: "U04", method: "idea-reimplementation" },
  "context-selection": { source: "U02", method: "idea-reimplementation" },
  "evidence-handoff": { source: "U01,U06", method: "idea-reimplementation" }
});

// This policy is also used by the manual copy-prompt and the standalone DSH
// bundle. Content-dependent choices stay with the model; phase selection is
// deterministic and never inferred from a keyword in the conversation.
export const SPEC_CORE_POLICY = `Requirement decision and quality policy:
- Start from the latest effective USER decisions. Assistant proposals become decisions only after explicit user acceptance. Keep rejected, superseded, unresolved, and confirmed choices distinct in your reasoning.
- Ask only questions whose prerequisite decisions are resolved. Do not ask a downstream implementation preference while its parent product choice is unknown.
- Reuse answers already in the conversation or clarification input. Reopen a decision only when new evidence changes its premise, and explain that change in the question.
- Stop clarifying when the next authorized step has enough information. Small, clear, reversible changes need no interview. Keep the existing limit of 3 material user-owned questions; do not silently answer any remaining blockers to fit the budget.
- Build an internal coverage check from each effective user requirement to the proposed scope, observable acceptance, and a proportionate verification method. Do not add coverage IDs or review fields to Handoff v1.
- Check both omitted user requirements and unsupported additions. A non-empty acceptance list is not proof of semantic coverage. Exclude withdrawn requirements from the plan, acceptance, and verification together.
- Block only gaps or contradictions that would cause a materially wrong plan. Style preferences and irrelevant template sections are advisory, not additional user decisions.
- Separate unknown repository facts into local_context_needed. Being ready for a read-only investigation or plan does not mean implementation facts are verified or software tests have passed.
- Clarify domain terms only when their meaning changes behavior. Do not require a glossary, architecture record, or full framework for a small task. Treat clearly inapplicable concerns as not applicable; missing evidence for an applicable check is not a pass.`;

const PHASE_RULES = {
  organize: `Synthesize the established discussion directly. Select only the content-relevant checks from the coverage levels; do not run separate framework interviews or invent a local project baseline.`,
  clarify: `Use the supplied answers to resolve the matching questions, preserving unrelated confirmed decisions. Remove answered questions. Ask a follow-up only if the answer leaves a material user choice unresolved or changes a prerequisite; never re-ask an answered question simply to satisfy a template.`,
  revise: `Compare the requested revision against the previous handoff before producing the new version. Distinguish unchanged, added, modified, removed, and renamed behavior. Remove withdrawn behavior from dependent plans and acceptance too; keep a removal-verification step when needed. A name-only change preserves behavior and does not imply renaming code symbols. Preserve unaffected decisions and scope. Do not infer a deletion or rename without evidence. The previous approved snapshot is immutable.`,
  review: `Review the proposed handoff against effective user intent, scope, acceptance, and verification. Each material gap/conflict must identify the affected requirement or field, its supporting evidence, its consequence, and a concrete correction. Put minor wording suggestions only in recommendations. Distinguish a requirement-writing check from a software test. Do not demand plans/tasks or optional documents that do not exist at this stage.`,
  synthesize: `Apply only evidence-supported corrections from the review. A reviewer recommendation is not a new user decision. Preserve established scope; material unresolved product choices become questions, repository facts become local_context_needed. Do not convert stylistic suggestions or missing optional documents into blockers.`,
  plan: `Inspect existing project instructions and artifacts before choosing a local workflow. Select one authoritative behavior-spec source and one plan/task owner for the affected scope. If OpenSpec or Spec-Kit is already used, resume from its actual artifacts instead of creating a competing spec. Do not initialize, install, apply, implement, archive, or run write-capable hooks in this read-only handoff.
If relevant Trellis context lists exist, read only the task-relevant engineering references and state why they are needed. Journals describe history, not current product authority. If the project uses Superpowers, reuse confirmed product decisions and identify the missing planning step rather than automatically restarting brainstorming. Never infer host capabilities from a framework name.
When an installed OpenSpec read interface is appropriate, verify its actual version and resolved root/store against the selected project; an ancestor or global store is not automatically the intended target. Use the schema-aware task interface rather than assuming tasks.md. Planning artifacts present is not implementation complete. For Spec-Kit, bind the actual project and feature and inspect command side effects; a no-persist feature option is not a universal read-only switch.
For every acceptance criterion, describe proportionate evidence and its limits. Distinguish not applicable, not verified, failed, and passed; task checkboxes or an Agent's completion claim are not test results. References must be readable by the recipient. Do not claim implementation or acceptance is complete in this planning run.`
};

// U11 Ponytail: selected planning criteria, rewritten for the existing read-only
// workflow. No global mode, upstream prompt, hook, MCP server, or test quota.
PHASE_RULES.plan += `
Before proposing new code, trace the relevant existing flow and identify reusable project code, standard-library or platform features, and already-installed dependencies. Prefer the first suitable existing capability; state a concrete gap before proposing a new abstraction or dependency. If repository access is unavailable, mark reuse as unverified rather than inventing helpers or paths.
Choose the smallest change that satisfies ALL confirmed requirements and acceptance criteria. Simplicity never removes required behavior, security, accessibility, or necessary regression checks. Review avoidable complexity within the existing plan review; do not start a second audit workflow or optimize for line count alone.
Only when a real tradeoff justifies a simpler solution, record its supported limits and a concrete condition for revisiting it. Do not invent arbitrary ceilings, extra debt files, or speculative future requirements.`;

const PHASE_MECHANISMS = {
  organize: ["decision-frontier", "requirement-coverage", "material-review"],
  clarify: ["decision-frontier", "requirement-coverage", "material-review"],
  revise: ["decision-frontier", "requirement-coverage", "material-review", "revision-lineage"],
  review: ["requirement-coverage", "material-review"],
  synthesize: ["decision-frontier", "requirement-coverage", "material-review"],
  plan: ["context-selection", "evidence-handoff", "requirement-coverage", "material-review"]
};

export function selectOrganizerPhase({ previousHandoff = null, clarifications = [], revisionInstruction = "" } = {}) {
  if (!Array.isArray(clarifications) || typeof revisionInstruction !== "string") {
    throw new Error("Invalid specification refinement input.");
  }
  if (revisionInstruction.length > 12000) {
    throw new Error("Revision instruction exceeds 12000 characters.");
  }
  if (revisionInstruction.trim() && clarifications.length > 0) {
    throw new Error("Use either a revision instruction or clarification answers, not both.");
  }
  if (!previousHandoff && (revisionInstruction.trim() || clarifications.length > 0)) {
    throw new Error("A previous handoff is required for refinement.");
  }
  return revisionInstruction.trim() ? "revise" : previousHandoff ? "clarify" : "organize";
}

export function buildSpecPolicyPrompt(phase, { sourceEvidence = "available" } = {}) {
  if (!Object.hasOwn(PHASE_RULES, phase)) {
    throw new Error(`Unsupported specification phase: ${phase}`);
  }
  const evidenceRule = phase === "review" && sourceEvidence !== "available"
    ? `\nSource intent evidence is ${sourceEvidence === "missing" ? "missing" : "incomplete"}. Report that coverage limit in summary and recommendations. Check only the available evidence; never claim all original requirements were preserved or invent missing user confirmations.`
    : "";
  const outputRule = phase === "plan"
    ? "Workflow names are context, not new required product features."
    : "Do not add policy metadata to the required output JSON.";
  return `SpecsRelay phase policy ${SPEC_POLICY_VERSION} (${phase}):\n${PHASE_RULES[phase]}${evidenceRule}\nThis selects guidance only, not a completed review, installed framework, or permission to execute. ${outputRule}`;
}

function canonicalValue(value) {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalValue(value[key])]));
  }
  return value;
}

// Non-cryptographic content identity for local audit/staleness, never authority.
export function fingerprintSpecValue(value) {
  const text = JSON.stringify(canonicalValue(value ?? null));
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  }
  return `fnv1a32:${text.length}:${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

const CHANGE_FIELDS = [
  "title", "objective", "context", "implementation_plan", "acceptance_criteria",
  "verification_steps", "constraints", "non_goals", "decisions", "open_questions",
  "local_context_needed", "risk_level", "execution_mode", "ready_for_execution"
];

export function compareSpecVersions(previous, current) {
  if (!previous || !current) return null;
  return {
    kind: "textual-diff-not-semantic-verification",
    base_fingerprint: fingerprintSpecValue(previous),
    changes: CHANGE_FIELDS.filter((field) => JSON.stringify(previous[field]) !== JSON.stringify(current[field]))
      .map((field) => ({ field, before: structuredClone(previous[field] ?? null), after: structuredClone(current[field] ?? null) }))
  };
}

export function createSpecAdoptionRecord({ transcript = "", sourceTranscript = transcript, handoff, previousHandoff = null, clarifications = [], revisionInstruction = "" } = {}) {
  if (!handoff || typeof handoff !== "object" || Array.isArray(handoff)) return null;
  const phase = selectOrganizerPhase({ previousHandoff, clarifications, revisionInstruction });
  return {
    version: 1,
    policy_version: SPEC_POLICY_VERSION,
    phase,
    mechanisms: PHASE_MECHANISMS[phase].map((id) => ({ id, ...SPEC_MECHANISMS[id] })),
    source_fingerprint: fingerprintSpecValue(transcript),
    handoff_fingerprint: fingerprintSpecValue(handoff),
    evidence: {
      version: 1,
      mechanism: "U10:idea-reimplementation",
      source_transcript: sourceTranscript,
      source_fingerprint: fingerprintSpecValue(sourceTranscript),
      // Avoid duplicating the text when no preprocessing was needed.
      organizer_transcript: transcript === sourceTranscript ? null : transcript,
      base_handoff: previousHandoff ? structuredClone(previousHandoff) : null
    },
    refinement: {
      revision_instruction: revisionInstruction.trim(),
      clarifications: clarifications.map(({ question, answer }) => ({ question, answer }))
    },
    comparison: compareSpecVersions(previousHandoff, handoff),
    verification: "not-performed"
  };
}

export function normalizeSpecAdoptionRecord(value, handoff) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !handoff) return null;
  if (value.version !== 1 || !/^\d{4}-\d{2}-\d{2}\.\d+$/.test(value.policy_version ?? "") ||
      !["organize", "clarify", "revise"].includes(value.phase) ||
      value.handoff_fingerprint !== fingerprintSpecValue(handoff) ||
      !/^fnv1a32:\d+:[a-f0-9]{8}$/.test(value.source_fingerprint ?? "") ||
      value.verification !== "not-performed") return null;
  const expected = PHASE_MECHANISMS[value.phase].map((id) => ({ id, ...SPEC_MECHANISMS[id] }));
  if (JSON.stringify(value.mechanisms) !== JSON.stringify(expected)) return null;
  const refinement = value.refinement;
  if (!refinement || typeof refinement.revision_instruction !== "string" ||
      refinement.revision_instruction.length > 12000 || !Array.isArray(refinement.clarifications) ||
      refinement.clarifications.length > 3 || refinement.clarifications.some((entry) =>
        !entry || typeof entry.question !== "string" || typeof entry.answer !== "string" ||
        entry.question.length > 4000 || entry.answer.length > 8000)) return null;
  const comparison = value.comparison;
  if (comparison !== null && (!comparison || comparison.kind !== "textual-diff-not-semantic-verification" ||
      !/^fnv1a32:\d+:[a-f0-9]{8}$/.test(comparison.base_fingerprint ?? "") ||
      !Array.isArray(comparison.changes) || comparison.changes.length > CHANGE_FIELDS.length ||
      comparison.changes.some((change) => !change || !CHANGE_FIELDS.includes(change.field) ||
        JSON.stringify(change.after) !== JSON.stringify(handoff[change.field] ?? null)) ||
      new Set(comparison.changes.map((change) => change.field)).size !== comparison.changes.length)) return null;
  if (value.phase === "organize" && (comparison !== null || refinement.revision_instruction || refinement.clarifications.length)) return null;
  if (value.phase === "clarify" && (!comparison || refinement.revision_instruction)) return null;
  if (value.phase === "revise" && (!comparison || !refinement.revision_instruction.trim() || refinement.clarifications.length)) return null;
  // This is historical guidance provenance, never trusted instructions or a pass.
  const record = {
    version: 1, policy_version: value.policy_version, phase: value.phase,
    mechanisms: expected, source_fingerprint: value.source_fingerprint,
    handoff_fingerprint: value.handoff_fingerprint,
    refinement: {
      revision_instruction: refinement.revision_instruction,
      clarifications: refinement.clarifications.map(({ question, answer }) => ({ question, answer }))
    },
    comparison: comparison && {
      kind: comparison.kind, base_fingerprint: comparison.base_fingerprint,
      changes: comparison.changes.map(({ field, before, after }) => ({ field, before, after }))
    },
    verification: "not-performed"
  };
  try {
    // Old records remain readable. Invalid optional evidence is unavailable,
    // never repaired using the current conversation (which may have changed).
    if (value.evidence !== undefined) {
      record.evidence = normalizeSpecEvidence(value.evidence, record);
    }
    if (JSON.stringify(record).length > 1600000) return null;
    return structuredClone(record);
  } catch {
    return null;
  }
}

function normalizeSpecEvidence(value, record) {
  if (!value || value.version !== 1 || value.mechanism !== "U10:idea-reimplementation" ||
      typeof value.source_transcript !== "string" || !value.source_transcript.trim() ||
      value.source_transcript.length > 500000 ||
      value.source_fingerprint !== fingerprintSpecValue(value.source_transcript)) return null;
  const organizerTranscript = value.organizer_transcript === null
    ? value.source_transcript : value.organizer_transcript;
  if (typeof organizerTranscript !== "string" || organizerTranscript.length > 500000 ||
      fingerprintSpecValue(organizerTranscript) !== record.source_fingerprint) return null;
  if (record.comparison ? (!value.base_handoff ||
      fingerprintSpecValue(value.base_handoff) !== record.comparison.base_fingerprint) :
      value.base_handoff !== null) return null;
  return structuredClone({
    version: 1, mechanism: "U10:idea-reimplementation",
    source_transcript: value.source_transcript,
    source_fingerprint: value.source_fingerprint,
    organizer_transcript: value.organizer_transcript,
    base_handoff: value.base_handoff
  });
}

// Version-level provenance, not semantic citations or an acceptance verdict.
// Omit currentSourceTranscript when viewing a frozen historical version.
export function inspectSpecEvidence(record, handoff, currentSourceTranscript) {
  if (record && handoff && record.handoff_fingerprint !== fingerprintSpecValue(handoff)) {
    return { status: "handoff-changed", record: null };
  }
  const normalized = normalizeSpecAdoptionRecord(record, handoff);
  if (!normalized?.evidence) return { status: "unavailable", record: null };
  const sourceChanged = typeof currentSourceTranscript === "string" &&
    fingerprintSpecValue(currentSourceTranscript) !== normalized.evidence.source_fingerprint;
  return { status: sourceChanged ? "source-changed" : "recorded", record: normalized };
}
