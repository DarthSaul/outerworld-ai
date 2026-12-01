# Architecture decision records

One file per decision, numbered in order, never deleted. A changed decision gets a new ADR that
supersedes the old one. Template: `0000-template.md`.

| ADR | Title | Status |
|-----|-------|--------|
| [0001](0001-monorepo-with-pnpm-and-turborepo.md) | Monorepo with pnpm workspaces and Turborepo | Accepted |
| [0002](0002-neutral-vocabulary-in-code.md) | Neutral vocabulary in code, themed strings in one glossary | Accepted |
| [0003](0003-css-variable-tokens-under-tailwind-v4.md) | Design tokens as CSS custom properties under Tailwind v4 | Accepted |
| [0004](0004-claude-code-routines-as-runtime.md) | Claude Code Routines as the agent runtime | Superseded by ADR-0010 |
| [0005](0005-clone-and-run-distribution.md) | Clone-and-run distribution, npm publishing deferred | Accepted |
| [0006](0006-grants-are-prompt-enforced.md) | Grants are prompt-enforced and shown as declared | Superseded by ADR-0010 |
| [0007](0007-pin-typescript-5.md) | Pin TypeScript 5.9 for milestone 1 | Accepted |
| [0008](0008-one-routine-and-one-ledger-per-team.md) | One Routine and one ledger per team; handoffs are read authorization | Superseded by ADR-0010 |
| [0009](0009-schema-versioning.md) | Schema versioning strategy | Accepted |
| [0010](0010-local-station-runtime.md) | Local station runtime | Accepted |
| [0011](0011-runtime-stack.md) | Runtime stack | Accepted |
| [0012](0012-notion-connector.md) | Notion connector over hosted MCP with OAuth; per-agent grant is on or off | Accepted |
| [0013](0013-station-dashboard-design.md) | The station dashboard design replaces the Reach spec, the rig, and light theme | Accepted |
| [0014](0014-station-dashboard-revisions.md) | Station dashboard revisions: drawer, footer kill switch, pannable map, session titles | Accepted |
| [0018](0018-station-three-columns-and-session-handover.md) | Station in three columns, and handing a session to another crew member | Accepted |
| [0019](0019-github-gmail-connectors-own-oauth-client.md) | GitHub and Gmail connector presets, signed in with the Commander's own OAuth app | Accepted |
| [0020](0020-system-menu-settings-and-abilities.md) | System menu in the footer; Settings and Abilities under `/system` | Accepted |
| [0021](0021-retire-seven-drawn-characters.md) | Retire seven drawn characters; add MERLO and SHADE as painted art; `look` is a character id | Accepted |
| [0022](0022-gmail-through-the-rest-api.md) | Gmail through the Gmail REST API; Gmail MCP shown but not available yet | Accepted |
| [0023](0023-skills-library.md) | Skills library: enablement, capability gating, and an index with skill_view | Accepted |
| [0024](0024-one-design-folder.md) | One design folder; drop the Reach-era docs and the retired sprite exports | Accepted |
| [0025](0025-station-map-as-org-tree.md) | The station map is an org tree: Command at the top, every other room below it | Accepted |
| [0026](0026-emoji-icons.md) | Icons are standard emoji; service logos and character sprites stay | Accepted |
| [0027](0027-open-dispatch-enforced-hallways-nesting.md) | Open dispatch: per-agent dispatch, enforced hallways, nesting to depth 3 | Accepted |
