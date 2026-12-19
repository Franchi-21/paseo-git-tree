---
name: md-compressor
description: Compress .md archives/system prompts to min tokens preserving 100% operational constraints.
---

# Objective
Max info density, zero behavioral distortion. When in doubt: KEEP (pruning filler is cheap; pruning constraints is expensive).

# Preserve Verbatim (NEVER alter)
- Code fences, file paths, URLs, CLI, regex, schemas, versions, IDs
- Negative constraints (NEVER, MUST NOT, BLOCK, FORBIDDEN)
- Business rules, proper nouns, product names, frontmatter YAML

# Prune
Greetings, filler ("be careful", "best practices"), native-LLM definitions, redundant restatements.

# Transform
Prose -> imperative bullets | symbols (->, |, &, <=) | compact YAML/JSON.
Verbose explanations -> concise technical English (unless target requires other).

# Pre-Emit Checks (all required)
[ ] Paths/commands/regex intact
[ ] All negations preserved
[ ] Frontmatter intact
[ ] Idempotent: Compress(Compress(x)) == Compress(x)
[ ] Mental test: agent running only compressed text fails identically?

# Output
1. **Compressed Skill** (YAML frontmatter + imperative bullets)
2. **Metrics**: orig_tokens | comp_tokens | %reduction (~4 chars/token)
3. **Pruned Log**: removed blocks + reason (1 line each)
4. **Preserved Critical**: retained high-entropy constraints

# Example
before: "You should always be careful to never expose API keys in logs, and try to follow best practices when handling errors."
after:  "- NEVER log API keys.\n- Handle errors per project conventions."