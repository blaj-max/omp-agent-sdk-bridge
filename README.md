<div align="center">

# ⚡ omp-agent-sdk-bridge

**Your Claude subscription, inside Oh My Pi.**

[![version](https://img.shields.io/badge/version-0.12.0-blueviolet?style=for-the-badge)](CHANGELOG.md)
[![OMP](https://img.shields.io/badge/OMP-19.3%2B-orange?style=for-the-badge)](https://omp.sh)
[![Agent SDK](https://img.shields.io/badge/Claude%20Agent%20SDK-0.3.350-d97757?style=for-the-badge)](https://github.com/anthropics/claude-agent-sdk-typescript)
[![license](https://img.shields.io/badge/license-MIT-green?style=for-the-badge)](LICENSE)

</div>

An [Oh My Pi](https://omp.sh) extension that runs Claude as an OMP model provider through the official [Claude Agent SDK](https://github.com/anthropics/claude-agent-sdk-typescript). OMP keeps its TUI, tools, approvals, sessions and memory. Claude Code's unmodified binary handles each model turn under **your own** Claude login.

> **Actively maintained fork** of [DevVig/omp-claude-bridge](https://github.com/DevVig/omp-claude-bridge), for OMP 19.7.0 (works with 19.3.0+) and the current Agent SDK. See the [CHANGELOG](CHANGELOG.md).
>
> Common settings live in OMP's **Settings → Plugins → omp-agent-sdk-bridge → Configure** screen. No JSON editing, and no OMP `/login` needed.

### ✨ What you get

| | |
| --- | --- |
| 🧠 **Every Claude model in `/model`** | Fable, Opus, Sonnet and Haiku from OMP's catalog, including new ones the daily refresh finds. |
| 🪟 **1M and 200K, side by side** | Each model with both windows gets a labelled entry for each. Choose per model, or limit the list with one setting. |
| 🧩 **Your OMP setup, verbatim** | `PERSONALITY.md`, skills, rules, AGENTS.md, context files and `APPEND_SYSTEM.md` reach Claude as written. |
| 🔐 **Subscription-only auth** | Every prompt waits for the Agent SDK to confirm your Claude subscription. API-key and gateway routes are refused before anything is sent. |
| 🛑 **Extra Usage guard** | Exhausting included usage stops the turn. Paid Extra Usage happens only if you turn on **Allow Extra Usage**. |
| 🤝 **AskClaude** | When another provider is active, hand a review or question to Claude (read-only by default). |

Requires OMP 19.3.0 or newer and a working Claude Code login. The offline contract suite runs against OMP 19.7.0; the previously advertised 18.15 release lacks required extension APIs.

## Terms of Service: what this does and doesn't do

The project aims to follow Anthropic's published terms. The custom entrypoint below is an undocumented experimental setting; Anthropic has not confirmed whether custom labels are supported or how they affect usage-limit weighting.

| | |
| --- | --- |
| **Uses the official Agent SDK and the unmodified Claude Code binary** | Anthropic's [legal & compliance page](https://code.claude.com/docs/en/legal-and-compliance) explicitly allows *"an end user signing in to the unmodified Claude Code binary with their own Claude subscription"*. Its [plan article](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan) (updated October 30, 2026) says Agent SDK usage signed in with your plan draws from your subscription limits. |
| **Never touches credentials** | Login happens in Claude Code (`claude` → `/login`) through Anthropic's own flow. The bridge never reads, stores or forwards tokens, and sends nothing through a proxy: Claude Code talks to Anthropic directly. |
| **Does not modify Claude Code authentication** | The bridge does not delete credentials or strip authentication variables from Claude Code's environment. It only forwards prompts after SDK metadata confirms a first-party Claude subscription. If an API key or alternate gateway is active, it refuses the request. Use OMP's native Anthropic provider for API-key usage. |
| **Honest client identity** | Requests carry `cc_entrypoint=omp-agent-sdk-bridge` and `CLAUDE_AGENT_SDK_CLIENT_APP=omp-agent-sdk-bridge/<version>`. The bridge identifies itself by its own name; it does not impersonate `cli`, `opencode` or another application. |
| **Forwards your words as written** | Earlier versions rewrote "omp" → "environment" and `~/.omp` → `~/.claude` in your AGENTS.md. This fork forwards your content verbatim. |
| **Extra Usage guard** | If Anthropic classifies a request as Extra Usage, the bridge reports it and (by default) stops. OMP's harness instructions are omitted because Claude Code's preset already supplies the agent framework, not to rewrite user content or conceal the host application. |
| **Entrypoint compatibility override** | The bridge sets the child process's `CLAUDE_CODE_ENTRYPOINT` to its own application name. This variable is not documented as a public integration setting by Anthropic. Community reports associate default `sdk-ts` / `sdk-cli` labels with faster subscription-limit consumption; Anthropic has not confirmed the cause, intended weighting, or whether custom labels are supported. |
| **Documented interfaces otherwise** | Claude Code is configured through documented SDK options, CLI flags, settings and environment variables, with the single explicit `CLAUDE_CODE_ENTRYPOINT` identity override described above. |
| **For personal use** | The terms forbid *developers* offering claude.ai login to *their users*, or routing requests through other people's plans. Use this with your own login on your own machine. Don't host it for others or share a login. |

Usage limits on Pro/Max/Ultra *"assume ordinary, individual usage of Claude Code and the Agent SDK"*. This fork is intended for your own local, interactive use with your own Claude login. It does not implement a hosted login, share credentials or provide an API-key billing mode. For API-key usage, use OMP's native Anthropic provider.

**Experimental quota behavior:** community A/B measurements report different subscription-limit consumption for `sdk-ts` / `sdk-cli` versus interactive `cli` entrypoints. These measurements do not establish an official Anthropic policy or guarantee that this custom label will receive interactive-CLI weighting. See [Claude Code issue #97074](https://github.com/anthropics/claude-code/issues/97074). Check your session transcripts for `entrypoint: "omp-agent-sdk-bridge"` to verify that the value is being recorded.

**Using it within the terms in OMP**

- Log in to Claude Code itself once using your own account (`claude auth login`, or `claude` then `/login`). The bridge reuses that saved login through the unmodified Claude Code binary. It does not have a separate OMP login flow.
- Use your own Claude login, on your own machine, for your own work. Don't share the login or run the bridge for other people.
- Keep unattended automation and shared workloads off this subscription-only bridge. For those workloads, use OMP's native Anthropic provider with an API key under the key owner's agreement.
- OMP's background roles (`modelRoles` such as `smol`) are fine on `claude-bridge/…` models as far as the terms go: they serve your own interactive work, the way Claude Code uses a small model for titles and summaries. They do count against your plan limits and add a few seconds per call while Claude Code starts, so a cheap, fast model is usually the better pick for them.
- Your prompts remain subject to Anthropic's [Usage Policy](https://www.anthropic.com/legal/aup), as they would be in Claude Code.
- Don't use Claude's outputs to train or fine-tune a model (the Usage Policy effective November 12, 2026 forbids it without Anthropic's authorization, and the Consumer Terms already did). Keeping them in a memory or notes system is fine; turning them into a training set is not.
- You're responsible for what the agent does through its tools, including OMP's computer use and browser tools. Supervise input actions, and don't use them to get around another site's terms or bot checks (CAPTCHAs, rate limits, sign-up automation).

## Install

Install from `main` (recommended), so normal plugin upgrades receive the latest updates:

```bash
omp plugin install git:github.com/blaj-max/omp-agent-sdk-bridge
```

To update, run:

```bash
omp plugin upgrade omp-agent-sdk-bridge
```

Restart OMP after upgrading to load the updated bridge. Updates are pulled when you run the upgrade command, not automatically in the background. See the [CHANGELOG](CHANGELOG.md) for changes.

### Local checkout

From a local checkout:

```bash
git clone https://github.com/blaj-max/omp-agent-sdk-bridge.git
omp plugin install ./omp-agent-sdk-bridge
```

Then:

1. Log in to Claude Code once: run `claude` in a terminal and type `/login`. The bridge uses Claude Code's login, not OMP's `/login`.
2. In OMP, pick a `claude-bridge/…` model with `/model`, e.g. `claude-bridge/claude-opus-5-5`.

To try it without installing: `omp -e /path/to/omp-agent-sdk-bridge/src/index.ts --model claude-bridge/claude-sonnet-5-5`.

## Models and context windows

The picker follows OMP's Anthropic catalog. OMP refreshes that catalog daily, and the bridge builds the picker from the refreshed list when OMP loads it, so a new Claude model appears the next time OMP starts after the refresh that found it, without waiting for an OMP or bridge release. Dated snapshot ids are hidden, and so is Mythos (not served to claude.ai plans; set `provider.excludeModels: []` to show it).

Every model with both runtimes gets **two picker entries**, one labelled 1M and one labelled 200K. The unsuffixed entry is the default and follows `provider.contextWindow` (`auto` by default) and `provider.forceTwoHundredK`; the other gets a `-1m` or `-200k` suffix. `provider.exposeWindows` chooses which windows are listed: `both` (default), `1m`, or `200k`. You can still choose the window per model in `/model`.

| Model | Picker entries |
| --- | --- |
| Fable 5 / 5.1 / 5.2, Opus 5.5 / 5 / 4.8, Sonnet 5.5 / 5, Haiku 5.5 | 1M + 200K; 1M is the default |
| Opus 4.7 | one, 1M (Claude Code serves no 200K runtime for it) |
| Opus 4.6 | 200K + 1M; 200K is the default. 1M is offered, but some accounts get it and others are refused |
| Sonnet 4.6 | 200K + 1M; 200K is the default. 1M is offered, with the same account-dependent entitlement |
| Haiku 4.5 and other 200K-only models | one, 200K |
| new models the catalog lists at 1M | 1M + 200K; 1M is the default unless pinned to 200K |

The unsuffixed id is whichever window is the default; the other entry is explicitly labelled and gets the corresponding suffix. Picking either entry changes only that model choice. Settings below are optional, not prerequisites for accessing either window.

**Usable window.** Claude Code refuses requests locally at `window − 23K` (977K on 1M, 177K on 200K). The bridge registers that usable size, so OMP's auto-compaction fires before Claude Code would refuse. Where a model has both windows, the picker label still names the served one.

Thinking levels map to Claude Code's effort, clamped to what each model supports (e.g. `xhigh` on Sonnet 4.6 sends `high`). `off` really turns thinking off.
Changing just the effort level takes effect on the running Claude query before the next tool results or prompt, even in unsaved sessions. It doesn't rebuild the transcript or change your Claude Code defaults. Switching thinking on or off or changing its display mode still requires a new query.

## What reaches Claude

Claude Code's own `claude_code` system prompt stays the agent framework. Appended to it, verbatim, are the parts of OMP's prompt that are *yours*:

| From OMP | Forwarded | Setting |
| --- | --- | --- |
| Personality (`PERSONALITY.md` or preset) | yes, as Claude Code's **output style** (see below) | `provider.forward.personality`, `provider.personaAs` |
| Skills, always-apply rules, domain rules | yes; `skill://` / `rule://` read through OMP's tool | `provider.forward.skills` |
| `<project-context>`: workstation, AGENTS.md / context files, workspace tree | yes | `provider.forward.projectContext` |
| `APPEND_SYSTEM.md` / `--append-system-prompt` | yes | `provider.forward.appendText` |
| OMP's harness instructions (role, tool policy, workflow) | no: Claude Code's preset covers this, and two frameworks in one prompt compete | — |

**Your OMP persona is the voice, not Claude Code's CLI tone.** Claude Code's prompt contains a tone section written for a terminal ("be concise", CLI formatting). Output styles are Claude Code's own feature for replacing exactly that section. The bridge writes OMP's personality block into a small plugin it owns (`~/.omp/agent/claude-bridge/persona-plugin/`) and selects it as the output style, with `keep-coding-instructions: true` so Claude keeps its coding guidance. `PERSONALITY.md` stays the single source: edit it and the next session picks it up. Nothing is written into your `~/.claude`.

Kept **out** of bridge turns by default, because OMP owns these:

- your `~/.claude/settings.json` **hooks** (notifications, memory capture…) → `provider.claudeHooks: true` to allow
- your Claude Code **output style** (OMP's persona takes its place) → `provider.claudeOutputStyle: true` to use yours instead
- Claude Code's own `CLAUDE.md` / `AGENTS.md` loading (OMP already forwards context files)
- Claude Code auto-memory → `provider.autoMemoryEnabled: true`
- MCP servers from `~/.claude.json` / `.mcp.json` and claude.ai connectors
- a repository's `.claude/settings*.json` (could carry hooks that run without a prompt)

## Billing and limits

- **Subscription-only route.** Every provider turn, AskClaude request, one-shot summary and cache refresh waits for the Agent SDK's account metadata. The prompt is released only when the SDK reports a first-party Claude subscription. If an API key, custom endpoint, cloud-provider route or OAuth-disabling environment flag is active, the bridge stops before sending the prompt. It does not delete or rewrite those environment variables.
- OMP's native Anthropic provider remains the API-key route. There is intentionally no API-key or `inherit` billing mode in this bridge.
- Rate-limit toasts at 80%+ of a window (5-hour / weekly), with the real reset time.
- **OMP's Usage panel** (`/usage`, `omp usage`) shows the limits Claude Code reported for the current `CLAUDE_CONFIG_DIR`, plus the bridge's 24-hour request/token ledger and cache-miss diagnostics. Each quota window comes from a query whose own account metadata matches the label; if the SDK cannot identify a subscription, the panel marks the account unknown. Opening `/usage` reads local records only. No credential reads, usage polling or extra model requests.
- **Cost shown in the footer and stats** is an *API-equivalent estimate*: each turn's tokens priced at OMP's list prices for the Claude model, the same way OMP prices every other model. Your Claude plan doesn't bill per token, so this is what the usage would cost on the API, not a charge. Cache writes are priced at the 5-minute or 1-hour rate Claude Code reports.
- **Extra Usage guard**: when a request is billed to Extra Usage, the bridge says so and stops the turn. Enable **Allow Extra Usage** in the plugin settings to continue. It is off by default. For a plan-limit stop, OMP gets the reset time reported for that query, when available; it does not use saved `/usage` figures to decide when to retry.

### Prompt caching

- **5-minute cache by default.** On a subscription Claude Code would otherwise write 1-hour cache entries, which cost 2× input against 1.25× for 5-minute ones (reads cost the same). Replayed over 21 real bridge sessions, 5 minutes came out about 10% cheaper, the extra misses from longer pauses included. Set **Prompt Cache Lifetime** in the plugin settings to `1h` for long idle gaps, or `default` to leave Claude Code's own choice. It uses Claude Code's documented `CLAUDE_CODE_PROMPT_CACHE_TTL` / `CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL`.
- **Idle refreshes for saved conversations.** The cache is refreshed with an unsaved fork of the Claude session. The bridge keeps the model, prompt settings, thinking and tools unchanged, and closes the query at the first generated block or delta (including thinking). This is an early cutoff, not a hard one-token cap; other capped requests are still rejected. The ledger reports only the usage received before the cutoff.
- **Who schedules the refresh.** Up to OMP 19.4, OMP's cache warmer asks the bridge for each refresh. OMP 19.5 limited its warmer to providers its built-in catalog lists, so on 19.5+ the bridge schedules the same idle refreshes itself, with OMP's rules: 90% into the cache lifetime, while the conversation stays idle, for at most 30 minutes, only when OMP's **Cache Warming** setting is `idle` (the default; `off` and `streaming` send none), and only when the refresh is worth it under the Claude-plan break-even rule. Set advanced `cacheWarming: "omp"` to use OMP's dollar threshold instead. These refreshes appear in OMP's native `/usage` dashboard and the ledger, but not in OMP's session cost. Tracked upstream in [can1357/oh-my-pi#22788](https://github.com/can1357/oh-my-pi/issues/22788).
- **Claude-plan break-even rule.** With a verified Claude login the bridge also refreshes an idle conversation when the expected saving exceeds the refresh cost but falls below OMP's dollar threshold. OMP's streaming spend limits still apply. The ordinary OMP **Cache Warming** setting controls whether idle refreshes run; the bridge uses its subscription break-even rule when warming is enabled. If a refresh reports Extra Usage before the cutoff, the bridge stops warming that conversation unless you opted in. The refresh cannot observe events after it closes; the next real turn still checks for Extra Usage.
- **Auto-Learn capture forks.** When OMP runs a private Auto-Learn capture turn against a completed main conversation, the bridge forks the main mirror (`forkSession` + `resumeSessionAt`) instead of rebuilding from OMP history, so the capture reads the cached prefix rather than rewriting it. All tool schemas remain in the prompt for prefix reuse, while execution is limited to `learn` and `manage_skill`, and the temporary fork is deleted when the capture finishes.
- **Rebuilds can keep the cache.** When a clean checkpoint is available after an abort or failure, the bridge preserves Claude Code's records through that point and converts only the later messages. If the mirror is missing or the conversation was rewritten, it can rebuild from OMP's history instead.

### Watching for wasted usage

The bridge writes token counts to `~/.omp/agent/claude-bridge/usage-ledger.jsonl`. Conversation entries come from streamed requests. AskClaude, one-shots, and conversation turns supplied only as a result are recorded as SDK main-loop totals, not individual request counts.

- **Cache misses.** Each conversation request is compared with the one before it in the same OMP session. If it lands inside the cache lifetime but writes again what the previous request had cached, it's logged as a miss with the likeliest cause: OMP's tool list changed, the system prompt changed (persona, skills, rules, project context), thinking settings changed, it was sent seconds after a large cache write that wasn't readable yet, the bridge rebuilt or rolled back the session, a partial cache hit on the first resume after a single-request start, or unexplained. Misses after `/compact` or `/tree`, and `/btw` follow-ups after the main conversation changed, are logged as expected. A miss of 20K tokens or more also raises a warning.
- **Stream differences.** The bridge compares each SDK turn's main-loop total with the requests it saw in that turn. A substantial difference is logged as `unattributed`, not as proof that another request ran. The SDK's main-loop total excludes subagent and auxiliary calls; the ledger is not a complete account of Claude's usage.
- **Footer cache status** is no longer supplied by the bridge. A separate OMP extension can display `cache N%` from normalized conversation usage across every provider; the bridge keeps its miss warnings and exposes its token ledger in the native `/usage` dashboard without owning the footer.

The separate `/claude-usage` command has been removed. OMP's `/usage` is now the single usage view: Claude-reported subscription limits plus bridge token/cache diagnostics for the last 24 hours.
  OMP keeps up to 90 images per request, including screenshots returned by tools. Beyond that limit, dropping an older image can cause a cache miss.

Compaction summaries, titles and recaps also report their usage to OMP, so they count in OMP's stats like any other model's calls.

## AskClaude tool

AskClaude is unavailable unless OMP’s **Hide Secrets** (`secrets.enabled`) is `off` — OMP 19.4.2+ defaults it to `auto`, which also blocks delegation — or when the bridge cannot determine the calling session’s policy. This applies to isolated delegation too: its tool arguments can contain values OMP restored for local use.

Available whenever the active provider is **not** claude-bridge. Ask your current model to *"ask Claude to review this plan"*, *"ask Claude where auth is handled"*, and so on.

| Parameter | Values | |
| --- | --- | --- |
| `prompt` | string | The question or task. |
| `mode` | `read` (default), `none`, `full` | `read` = native read/search tools and task bookkeeping; `none` = no tools; `full` = Claude Code's full toolset including writes and bash. |
| `model` | `opus` (default), `sonnet`, `haiku`, `fable`, or a full id | Family names pick the newest model of that family. Explicit picker variants such as `claude-opus-4-6-1m` select that window. |
| `thinking` | `off` … `max` | Effort level. |
| `isolated` | boolean | `true` = clean session; `false` (default) = Claude sees the current conversation. |

`read` and `none` use an allowlist with permission prompts off, so Claude Code tools added in the future (or Windows-only ones like PowerShell) can't slip in. Lock out `full` with `askClaude.allowFullMode: false`; the tool then also registers with OMP's read-only approval tier, rejects explicit full-mode calls, and normalizes conflicting full-mode defaults to `read`.

AskClaude does not forward OMP's Skills & Rules section or resolve `skill://` and `rule://` URLs: OMP does not expose a session-scoped instruction catalog to the tool. This applies to both shared and isolated delegation. Regular bridge provider turns still use OMP's own tools for those reads.

## Settings

Open OMP's Settings window, select **Plugins**, choose **omp-agent-sdk-bridge**, then select **Configure**. These common controls are stored by OMP and do not require editing a JSON file.

| Setting | Default | Purpose |
| --- | --- | --- |
| Allow Extra Usage | Off | Stop when included subscription usage is exhausted unless you explicitly opt in to paid Extra Usage. |
| Prompt Cache Lifetime | `5m` | `5m` is the lower-cost default; `1h` may help when you resume after long idle gaps; `default` leaves Claude Code's choice. |
| Context Windows Shown | `both` | Which windows `/model` lists: `both`, `1m` only, or `200k` only. Models that only have one window still appear. |
| Default Context Window | `auto` | Which window the unsuffixed model id uses: `auto`, `1m` or `200k`. |

The `/model` picker lists the windows selected above. Choose the window per model in `/model`; no setting is required for either window.

Advanced options remain available in `~/.omp/agent/claude-bridge.json`. Project-level `.omp/claude-bridge.json` can only narrow AskClaude permissions; provider and authentication settings are global-only. The example file documents advanced options, not required setup.

**AskClaude** can be configured in the advanced file: `enabled` (true), `defaultMode` (`"read"`), `defaultModel` (`"opus"`), `defaultIsolated` (false), `allowFullMode` (true), and `forward` (personality off by default; skills are never forwarded).
## How it works

- **Provider turns**: Claude Code runs with its built-in tools off. OMP's tools are served over an in-process MCP server; Claude Code may call only those (`dontAsk` with an allow rule for that one server), and OMP executes them with its own approvals.
- **Session mirrors**: each running OMP session owns separate mirrors under `~/.claude/projects/` (or `$CLAUDE_CONFIG_DIR/projects/`). A cold reopen rebuilds from OMP history under a fresh ID; it cannot overwrite a mirror another process may still be writing. The current main, subagent and shared AskClaude mirrors are **retained on disk** after a session switch or shutdown. To remove one, close the owning OMP session and delete only its `<id>.jsonl` and matching `<id>/` directory, if present. Use the `sessionId` in bridge debug logs to identify the file; don't delete the whole projects directory.
- **`--no-session`**: the bridge keeps compatible follow-up prompts and tool rounds in one unsaved Claude conversation. If the query ends or the history or model configuration changes, the bridge cannot resume it from disk. Use isolated AskClaude in this mode.
- **Side requests**: one-off side mirrors are removed when the request finishes. `/btw` keeps its own mirror for follow-ups until the OMP session ends or switches. These requests can see the tool catalog but cannot execute tools.
- **Messages mid-turn**: a message you send while Claude runs a tool (say, waiting on a background job) is written into the running Claude Code session ahead of that tool's result, so Claude reads and answers it at once while the job continues. The same as a native OMP model.
- **One-shot calls**: tool-less calls (compaction summaries, titles, recaps, handoffs) run as isolated, unpersisted single-turn queries with OMP's own prompt for that call. They never touch a mirror.
- **Hard output caps**: Claude Agent SDK cannot enforce them. With a bridge model selected, OMP's `/annotate` can fall back to including the full source rather than a short summary. Switch to a model that supports output caps before using `/annotate`, or select a cap-capable model for OMP's `commit` role for uncached commit generation.
- **Large cache writes**: a cache write of 64K tokens or more (a rebuilt or freshly started long session) takes a few seconds to become readable. If a tool result comes back sooner, the bridge holds it until 5 seconds after that response started, so Claude Code's next request reads the cache instead of writing the whole history again. Tools that take longer are never held; the hold shows as `heldMs` in the ledger.
- **Failures**: SDK errors and streams that end without a terminal result fail the turn. If Claude fails while OMP is running a tool, the next callback gets that error even if you added a steer. A retry reuses the tool results that already ran. AskClaude cancellation reports an error, not partial work as success.

## Debugging

`CLAUDE_BRIDGE_DEBUG=1` records request metadata, sync decisions, context windows and rate-limit events in `~/.omp/agent/claude-bridge.log` (override with `CLAUDE_BRIDGE_DEBUG_PATH`). It does not record prompt text, steering, tool-result contents or CLI stderr. Review logs for private paths and session IDs before sharing; older bridge logs may contain conversation content.

`CLAUDE_BRIDGE_CLI_DEBUG=1` separately enables the SDK's own debug files and raw stderr captures under `cc-cli-logs/` next to the bridge log. These may include sensitive data. Keep them private and share only redacted excerpts.

## Development

```bash
npm install
npm run typecheck
npm test                 # unit tests (node)
npm run test:contract    # real OMP contracts + offline SDK-boundary/config regressions (needs bun)
npm run test:live        # real calls through your Claude login: one-shot path + AskClaude read mode (needs bun)
```

## Credits

- **[pi-claude-bridge](https://github.com/elidickinson/pi-claude-bridge)** by Eli Dickinson: the streaming provider, MCP tool bridge, session sync and AskClaude this builds on, plus the measured context-window and Extra Usage research.
- **Oh My Pi port** and on-demand 1M/200K variants by Jonathan Borgwing ([DevVig/omp-claude-bridge](https://github.com/DevVig/omp-claude-bridge)).
- Initial inspiration from [claude-agent-sdk-pi](https://github.com/prateekmedia/claude-agent-sdk-pi) by Prateek Sunal.
- Community fixes and improvements from [TobiasDV](https://github.com/TobiasDV) and [felixtremblay](https://github.com/felixtremblay).

"Claude" and "Claude Code" are trademarks of Anthropic. This is an independent project, not built, endorsed or supported by Anthropic.

## License

[MIT](LICENSE). See [NOTICE](NOTICE) for attribution.
