<p align="center">
  <img src="https://raw.githubusercontent.com/RentProg/rentprog-claude-plugin/main/.claude-plugin/icon.png" alt="RentProg" width="96" height="96">
</p>

<h1 align="center">RentProg CLI</h1>

<p align="center">
  <b>Official command-line tool by RentProg</b> · <code>@rentprog/cli</code> on npm
</p>

<p align="center">
  <a href="https://rentprog.com/en">Website</a> ·
  <a href="https://docs.rentprog.com/settings/ai-agents">Documentation</a> ·
  <a href="https://rentprog.com/en/tariffs">Pricing</a> ·
  <a href="https://rentprog.com/en/privacy">Privacy policy</a> ·
  <a href="https://rentprog.com/en/contacts">Contact</a>
</p>

> [!NOTE]
> **This is the official repository of [RentProg](https://rentprog.com/en)**, published and maintained by RentProg Unipessoal Lda (Portugal), the company behind the RentProg rental management software. The package is published to npm from this repository by GitHub Actions with [provenance](https://www.npmjs.com/package/@rentprog/cli), and the key window in RentProg gives the same `npx -y @rentprog/cli@1` command shown below.

RentProg in the terminal for AI agents and scripts. Every tool of your RentProg MCP catalog becomes a command:
bookings, cars, clients, CRM, money, staff — exactly what your key allows.

Made for agents that run shell commands and for your own scripts. Requires Node.js 20.18 or newer.

Claude (web, desktop, Claude Code) and ChatGPT do not need the CLI: they connect to RentProg directly as a connector,
signing in with your RentProg account, no key needed — see the [setup guide](https://docs.rentprog.com/settings/ai-agents).
Use the CLI when an agent can only run commands, or when you script RentProg yourself.

## Connect

In RentProg open **Profile → AI agent keys**, create a key and copy the CLI command from the key window. It already
contains your key and the server address of your region:

```bash
echo rpa_… | npx -y @rentprog/cli@1 login --key-stdin --url https://…/mcp
```

The key goes in on stdin, so it never appears in the process list. The command checks the key, prints whose key it is and what it may do, and saves it for the next commands
(`~/.config/rentprog/config.json`, readable only by you). Install globally to type `rentprog` instead of the `npx` prefix:

```bash
npm i -g @rentprog/cli
```

Coming from 0.x: commands, flags and the saved key are unchanged — replace `@rentprog/cli@0` with `@rentprog/cli@1` in
saved commands, or run `npm i -g @rentprog/cli@latest`.

Other ways to pass the key: a hidden prompt (`rentprog login --url …` in a terminal), or the `RENTPROG_API_KEY` and
`RENTPROG_MCP_URL` environment variables (nothing is saved). `rentprog login rpa_… --url …` still works but prints a
warning: a key in the command line can be seen by other users of the computer and stays in shell history.
`rentprog logout` removes the saved key.

## Use

```bash
rentprog tools                     # what this key can do; --read, --write, --grep <text>
rentprog help list_bookings        # arguments of a tool and how to pass them
rentprog whoami                    # owner of the key and its levels
rentprog list_bookings --active --per-page 50
rentprog list_bookings --all --format csv > bookings.csv
```

- Flags come from the tool arguments: `per_page` → `--per-page`, booleans `--x` / `--no-x`, lists `--kinds a,b` or a repeated
  flag (text lists only by repeating), objects and mixed types as JSON, any argument also in `--args '<json>'` or
  `--args @file.json`.
- Output: a table in a terminal, JSON otherwise; `--format json|table|csv` or `RENTPROG_FORMAT`.
- `--all` reads every page of a paged list (up to `--max-pages`, 20 by default) into one result.

## Writes

Writes follow the level of your key. On the preview level the CLI shows what would change and applies only on
confirmation: `y` in a terminal, or `--yes`. Without confirmation it prints how to apply the same preview later
(`--idempotency-key K --preview-token T` added to the same command). Every write carries an idempotency key: repeat a
failed write only with the same `--idempotency-key`. When the change needs approval in RentProg, `--wait [seconds]`
waits for the decision (120 seconds by default); to wait later, use `rentprog operation_status --operation-id N --wait`.

## Exit codes

| Code | Meaning | What to do |
|---|---|---|
| 0 | done | — |
| 2 | wrong command, flag or argument; not connected | fix the command (`rentprog help <tool>`) |
| 3 | refused: key, role, validation, rejected | do not repeat as is |
| 4 | not done: network before sending, rate limit, temporary error | repeat later; a write — with the same `--idempotency-key` |
| 5 | the write may have been applied | check the result before repeating, then repeat only with the same key |
| 6 | preview expired or data changed | start a new preview |
| 10 | waiting for approval or still running | `rentprog operation_status --operation-id … --wait` (do not rerun the write) |
| 11 | preview shown, nothing applied | confirm with `--yes` or the printed continuation |

Errors go to stderr as JSON (`error`, `message`, `details`, `exit_code`) unless both stdin and stdout are a terminal; `--no-input`
or `RENTPROG_NO_INPUT=1` forces JSON and never asks questions.

## Agent sandboxes

- **Any agent:** set `RENTPROG_NO_INPUT=1` (or pass `--no-input`) so the CLI never waits for a y/N answer, even in a
  pseudo-terminal; confirm previews with `--yes` or the printed continuation.
- **ChatGPT agent mode** — works as is; the CLI uses the sandbox proxy from `HTTPS_PROXY`. (In regular ChatGPT conversations, connect RentProg as an app instead — see the setup guide.)
- **Codex CLI** — its default sandbox has no network: run `login` outside the sandbox once and allow network for the
  commands (cloud Codex: allow `registry.npmjs.org` and your MCP address).
- Behind a corporate proxy set `HTTPS_PROXY` (and `NO_PROXY`); extra root certificates — `NODE_EXTRA_CA_CERTS`.

## Security

The key is sent only to RentProg servers and to `localhost`; another address is refused unless you pass `--allow-host`
together with `RENTPROG_API_KEY` (and only over https). The saved key is
never sent to a different address than the one it was checked against. The CLI prints only the last 4 characters of a key.
Requests to `localhost` always go direct, never through `HTTP_PROXY`.

Data in your RentProg account can be written by your clients (names, CRM messages). The CLI treats it as data: control
characters are shown as text in a terminal (`\x1b`), and in CSV a text cell that a spreadsheet would read as a formula
(`=`, `@`, `+`/`-` followed by more than a number) starts with an apostrophe. JSON output is exact.

## Support

- Setup guide: [How to connect an AI agent to RentProg](https://docs.rentprog.com/settings/ai-agents)
- Help center: [docs.rentprog.com](https://docs.rentprog.com)
- Questions about your account or plan: [contact RentProg](https://rentprog.com/en/contacts) or write to support in the RentProg app
- Problems with the CLI itself: [open an issue](https://github.com/RentProg/rentprog-cli/issues)
- Claude Code users: the [RentProg plugin](https://github.com/RentProg/rentprog-claude-plugin) adds ready-made skills on top of the same tools

## License

MIT
