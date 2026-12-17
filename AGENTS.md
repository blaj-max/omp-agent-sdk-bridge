# Working on this repository

This bridge runs Claude through the official Agent SDK under the user's own Claude
login. Treat Anthropic's terms as a hard requirement, and do not describe undocumented
behavior as Anthropic-supported. The custom entrypoint described below is experimental:
its acceptability and any usage-limit effect remain unconfirmed. A change that breaks
a published rule does not ship, however useful it is. When a rule and a feature
conflict, drop the feature or put it behind an API key.

The sources, re-read before any change that touches auth, the prompt, the child
process or billing:

- Claude Code legal & compliance: https://code.claude.com/docs/en/legal-and-compliance
- Consumer Terms: https://www.anthropic.com/legal/consumer-terms
- Usage Policy (version effective 2026-11-12): https://www.anthropic.com/legal/aup
- Agent SDK with a Claude plan: https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan

## Compliance rules

1. **Unmodified binary.** Claude Code runs exactly as Anthropic publishes it. No
   patching, wrapping or replacing it, and no binary-level tricks.
2. **Never restrict its auth.** No default may remove, disable or restrict an
   authentication method built into Claude Code. `billing: "subscription"` stays an
   explicit opt-in, and the default (`inherit`) passes the environment through.
3. **Never touch credentials.** Don't read, store, forward, log or proxy claude.ai
   tokens or API keys. Login happens only through Claude Code's own flow, and the
   bridge never offers a claude.ai login of its own.
4. **Honest client identity.** Set `CLAUDE_CODE_ENTRYPOINT=omp-agent-sdk-bridge` and
   `CLAUDE_AGENT_SDK_CLIENT_APP=omp-agent-sdk-bridge/<version>`. Never claim to be
   `cli`, `opencode`, or another application. The entrypoint override is an
   undocumented, experimental compatibility setting; keep its use explicit and
   explain its uncertainty in the README.
5. **Documented interfaces except the one identity override.** Configure Claude Code
   through documented SDK options, CLI flags, settings and environment variables
   (https://code.claude.com/docs/en/env-vars, https://code.claude.com/docs/en/cli-reference,
   the SDK's typed options). The only undocumented exception is
   `CLAUDE_CODE_ENTRYPOINT=omp-agent-sdk-bridge`; do not add other undocumented or
   codename flags. Keep the exception in `EXPLICIT_CLIENT_IDENTITY_OVERRIDE` in
   `tests/unit-modules.mjs`. Fields the SDK delivers but doesn't type yet (such as a
   rate-limit event's `unifiedWindows`) may feed display only, must degrade cleanly
   when absent, and never drive billing, Extra Usage or turn control.
6. **No content manipulation.** Never reshape, rename or disguise user prompts to
   influence usage classification. Forward user content verbatim. The custom entrypoint
   is a host-application identity, not a prompt rewrite; document that Anthropic has
   not confirmed the effect of custom labels. If a request is classified as Extra
   Usage, report it and stop unless the user opted in with `allowExtraUsage`.
7. **Personal, ordinary use.** The subscription route is for one person's own
   interactive work. Don't add features that serve other people's requests through it,
   resell or proxy access, or run unattended (scheduled jobs, always-on agents, large
   fleets). Those go through `billing: "apiKey"`, and the docs must say so.
8. **No training on outputs.** Nothing in the bridge collects Claude's outputs for
   training or fine-tuning a model.
9. **Branding.** "Claude Code" and "Anthropic" never appear in product, feature or
   UI-label names. Plain factual mentions ("runs Claude Code") are fine.
10. **Agent actions stay the user's.** Tool, computer-use and browser actions are the
    user's responsibility under the Usage Policy. Don't add anything that bypasses
    approvals, safety checks, or the guardrails or terms of other services.

## Testing against the live service

Live runs use the user's own plan, so keep them small and few: a cheap model,
short prompts, and only as many runs as it takes to verify the change. Prefer the
unit and contract tests, which need no login.

## Checklist for every change

- Does it touch auth, credentials, the child environment, CLI flags, the prompt,
  attribution or billing? Re-check the rules above against the current pages.
- `npm test`, `npm run typecheck` and `npm run test:contract` pass.
- README's "Using it within the terms" section still matches what the code does.
