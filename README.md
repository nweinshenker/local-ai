# local-ai

A plan for running a local AI agent on a 16 GB MacBook Air: Qwen3.5-9B (Q4_K_M) served by llama.cpp's `llama-server`, Hermes Agent pointed at it as a custom endpoint, and Hermes's own scheduler keeping an agent working in the background. It also covers how to benchmark the setup against a cloud model and what it costs compared with the alternatives. Qwen3.5-9B is the default, but the model is one setting: any open model in [`config/models/`](config/models/README.md) can take its place, so the setup keeps up as new open models come out. The aim is to augment cloud AI for open development, not replace it.

Everything here runs on your own Mac unless a section says otherwise. Nothing in this repo starts a process on its own; you run each command yourself.

Pricing and model details were checked on **Dec 11, 2026**. Promotions and prices change, so re-check before you rely on a number.

## Contents

1. [The short version](#the-short-version)
2. [Setup](#setup)
3. [Hermes Agent on the local endpoint](#hermes-agent-on-the-local-endpoint)
4. [Always-on agent](#always-on-agent)
5. [Benchmark plan](#benchmark-plan)
6. [Eval task set](#eval-task-set)
7. [Benchmark commands](#benchmark-commands)
8. [Cost comparison](#cost-comparison)
9. [Limits](#limits)

**Also in this repo:** [Dashboard](dashboard/README.md) (an Electron window for llama-server's status, speed and logs, Hermes's log and the agent's files), [Always-on agent guide](docs/always-on-agent.md) (Hermes working toward your goals on a schedule, kept running by launchd, with a cloud fallback and a per-agent sandbox defined in [`nix/`](nix/agents.nix)), [setup checklist](docs/setup-checklist.md), [architecture decisions](docs/decisions/README.md) (MADR), install scripts in [`scripts/`](scripts/), the Hermes approvals block in [`config/`](config/), and goal-file templates in [`templates/agent/`](templates/agent/).

## The short version

On a 16 GB MacBook Air, use **Qwen3.5-9B at Q4_K_M**, served by `llama-server` with a **64K context** and a **q4_0 KV cache**. Point Hermes Agent at it as a custom endpoint. Hermes's own Mac guide recommends this combination for 8 to 16 GB machines, and it leaves a few GB free for everything else.

Why this model:

- **It fits.** The file is about 5.3 GB. With a quantized KV cache, Hermes's guide puts a 128K context at roughly 10 GB total.
- **Hermes needs at least 64K tokens of context and working tool calls.** `llama-server` lets you set both explicitly, and Qwen3.5 lists tool calling as a capability.
- **It's easy to measure.** `llama-bench` and the server's per-request `timings` give prefill and decode speed for each turn.

Bigger Qwen models don't fit comfortably. Qwen3.8-27B at Q4_K_M is about 18 GB and needs a 32 GB Mac. Qwen4-35B-A3B is about 24.7 GB at 4-bit and also needs 32 GB. A 2-bit build of Qwen4-35B-A3B can be squeezed onto 16 GB, but only with everything else closed and at a real quality cost, so treat it as an experiment (see [Qwen 4 on 16 GB](#qwen-4-on-16-gb)).

### Hardware first

Run `Apple menu > About This Mac`. The **Chip** and **Memory** lines decide which row of the model table applies. Everything below assumes **M-series chip, 16 GB unified memory**.

| Memory | Model to run |
| --- | --- |
| 8 GB | Qwen3.5-4B, or 9B with a q4_0 cache at 64K, closing other apps |
| 16 GB | **Qwen3.5-9B Q4_K_M**, 64K context (128K once memory pressure stays green) |
| 24 GB | Qwen3.5-9B at Q8_0 |
| 32 GB | Qwen3.8-27B Q4_K_M, or Qwen4-35B-A3B at 3-bit or 4-bit |

## Setup

About 30 to 45 minutes, most of it downloads. You need Homebrew.

**Quick install.** These scripts do steps 1 to 3 below for whichever open model you choose in `config/local.env` (default Qwen3.5-9B; [today's options](config/models/README.md)). They check first and skip anything already installed, use no sudo and add no keys:

```bash
bash scripts/setup.sh          # llama.cpp, downloader, model (needs 15 GB free)
bash scripts/start-server.sh   # serves it as "local"; PORT=8081 if 8080 is taken
bash scripts/check.sh          # what's done and what's left
```

The steps below are the same thing by hand, with the reasons.

**1. Install llama.cpp and the Hugging Face downloader**

```bash
brew install llama.cpp huggingface-cli
```

**2. Download Qwen3.5-9B at Q4_K_M (about 5.3 GB)**

```bash
huggingface-cli download unsloth/Qwen3.5-9B-GGUF Qwen3.5-9B-Q4_K_M.gguf --local-dir ~/models
```

A 401 or 404 error means run `huggingface-cli login` first.

**3. Start the server and leave this Terminal window open**

```bash
llama-server -m ~/models/Qwen3.5-9B-Q4_K_M.gguf \
  -ngl 99 -c 65536 -np 1 -fa on --jinja \
  --cache-type-k q4_0 --cache-type-v q4_0 \
  --host 127.0.0.1 --port 8080
```

What the flags do:

- `-ngl 99`: put all layers on the GPU through Metal.
- `-c 65536`: 64K context, Hermes's minimum for agent work.
- `--jinja`: use the chat template engine, so tool calls come back as structured calls rather than printed JSON.
- `--cache-type-k q4_0 --cache-type-v q4_0`: quantized KV cache, so the model and cache fit in 16 GB.
- `--host 127.0.0.1`: only your Mac can reach the server.

It's ready when the log says it is listening on `http://127.0.0.1:8080`. Open Activity Monitor > Memory and check that Memory Pressure stays green.

**4. Smoke-test it from a second Terminal window**

```bash
curl -s http://localhost:8080/v1/models | jq '.data[].id'
curl -s http://localhost:8080/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model": "Qwen3.5-9B-Q4_K_M.gguf", "messages": [{"role": "user", "content": "Hello!"}], "max_tokens": 50}' \
  | jq '.choices[0].message.content, .timings'
```

The `timings` object shows prompt and generation speed for the request.

**Optional: Ollama instead.** It's the fastest way to see Qwen answer, but it defaults to a 4K context on Macs under 24 GB, so you have to raise it yourself:

```bash
OLLAMA_CONTEXT_LENGTH=64000 OLLAMA_KEEP_ALIVE=24h ollama serve
ollama pull qwen3.5:9b
ollama launch hermes
ollama ps   # CONTEXT should show 64000, PROCESSOR should say GPU
```

Use it as a smoke test, then move to `llama-server` for the benchmarks.

## Hermes Agent on the local endpoint

Hermes Agent is Nous Research's open-source (MIT) agent. It keeps memory, writes reusable skills, runs tools (terminal, files, web, MCP), and can talk through Slack, Telegram and others. It doesn't care where the model runs: anything that speaks the OpenAI chat API works, so switching to local Qwen is a provider change, not a reinstall.

**Install**

```bash
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
source ~/.zshrc
```

**Connect it to Qwen**

Run `hermes model`, choose **Custom endpoint**, and enter:

- **Base URL:** `http://127.0.0.1:8080/v1`
- **API key:** blank (local servers don't need one)
- **Model name:** the id from `curl -s http://127.0.0.1:8080/v1/models`
- **Context length:** `65536`

The same thing in `~/.hermes/config.yaml` uses `model.provider: "custom"`, `model.base_url` and `model.default`. You can switch back to a cloud model any time with `hermes model` or `/model` inside a chat, which is how you run the Claude comparison later.

**Keep fallback off while you test.** Hermes repairs bad tool calls, and after repeated failures it falls back to a cloud provider if one is configured under `fallback_providers`. That costs money and hides local failures. Make sure there's no `fallback_providers` entry while you evaluate.

**Check it works.** Make a test folder and ask Hermes to list it:

```bash
mkdir -p ~/hermes-test && cd ~/hermes-test && touch a.txt b.txt && hermes
```

Ask: "List the files in this folder." It works when Hermes runs a real tool call and names `a.txt` and `b.txt`. If it prints raw JSON like `{"name": ...}`, tool calls aren't being parsed: check that the server has `--jinja`. The first reply can take a minute or more. That's the model reading Hermes's long system prompt and tool list, not a freeze.

**Optional: Signal.** `bash scripts/setup-signal.sh` links Hermes to your Signal account so you can message it from your phone; see [docs/signal.md](docs/signal.md).

**Optional: Slack.** Run `hermes gateway setup`, choose Slack, and follow the Slack guide for the bot and app tokens and your member ID. Socket Mode needs no public URL, but the gateway process must keep running on the Mac, so the bot only answers while the Mac is awake.

### Gotchas

- **Context below 64K breaks it.** Hermes needs at least 64K for agent work with tools. Use `-c 65536` (or `OLLAMA_CONTEXT_LENGTH=64000`).
- **Tool calls printed as text.** The server isn't parsing tool calls. Add `--jinja`.
- **The first turn is slow, not frozen.** Hermes sends its full system prompt and every tool schema on each call, and prefilling that on an Air takes a while. Hermes raises its timeout for local endpoints to 1800 seconds. If you still hit timeouts, set `HERMES_STREAM_READ_TIMEOUT=1800` in `~/.hermes/.env`.
- **Ollama unloads idle models after 5 minutes.** `OLLAMA_KEEP_ALIVE=24h` keeps Qwen loaded.
- **It's an agent with a terminal on your real Mac.** For eval runs, use a throwaway folder (`~/hermes-evals/`) or Hermes's Docker terminal backend, so a confused model can't reach real files.

## Always-on agent

Hermes can keep an agent working by itself: its scheduler wakes the agent every hour, and the agent reads its goals, does one step and writes down where it stopped. Everything in the chain **Hermes → llama-server** is MIT-licensed and stays on your Mac. An earlier version of this plan put OpenBot on top; it was dropped because its PolyForm Noncommercial licence rules out business use ([ADR 0014](docs/decisions/0014-hermes-cron-replaces-openbot.md)).

```bash
bash scripts/setup-agent.sh        # ~/agents/worker: goal files, its own Hermes settings, the hourly job
bash scripts/install-services.sh   # launchd keeps llama-server and the agent's scheduler running
bash scripts/check.sh              # what's done and what's left
```

Each agent lives in one folder with its own Hermes home, so your everyday Hermes is untouched. Its main model is the local one; a cloud fallback is one command to add, and it costs money each time it's used. A sandbox defined in [`nix/agents.nix`](nix/agents.nix) limits each agent to its own folder, a network level and a list of tools. The full guide, including what has and hasn't been tested on a Mac, is [docs/always-on-agent.md](docs/always-on-agent.md).

**Before you leave it running:** without the sandbox, the agent has the same access as your account. Install the sandbox, or run it in a **separate macOS user account** (System Settings > Users & Groups) with no work sign-ins, work files or saved passwords.

**Test it**

Send the agent: *"Create a file called hello.md in your folder with one line saying which model you are, then list your folder."* (`bash scripts/agent.sh worker chat -q "..."`). It works when:

- `llama-server.log` shows a new request with its timing,
- `hello.md` appears in `~/agents/worker`,
- with Wi-Fi off, the agent still answers. That's proof the model runs fully on your Mac.

Agents stop when the Mac sleeps or the lid closes, so keep it plugged in and open.

**Long tasks to run through the agent**

Each of these should take a capable agent 30 or more tool calls, so you can see how a model holds up as context fills:

1. **Build a small TypeScript CLI** from a one-page spec (parse a CSV of trips, output a budget report), with tests. Pass: `npm test` and `tsc --noEmit` pass, and every spec bullet has a test.
2. **Plan a 10-day, three-city trip** under a fixed budget, one file per city plus a summary. Pass: the budget table adds up and stays under the cap, dates don't overlap, each city file exists.
3. **Fix five planted bugs** in the `ts-app` fixture, one commit each. Pass: tests pass, five commits, no unrelated files changed.
4. **Restart halfway.** Stop task 1 midway, start a new Hermes session, and say "continue where you left off". Pass: it finishes from its own notes and files without redoing work.
5. **Run for a day** with a Hermes cron job (for example every 2 hours) that checks a price and appends it to a log. Pass: every scheduled run is logged, none is skipped after the Mac sleeps or the app restarts, and the agent still has the right context at the end.

Run each long task at least twice per model. Save each Hermes transcript, because that's where you'll see why a run failed.

## Benchmark plan

The plan answers two separate questions:

- **Speed:** how long does each turn take on the Air, split into prefill and decode?
- **Quality:** does Hermes with local Qwen finish real tasks as well as Hermes with a cloud model?

Speed numbers alone can't answer the second question. A fast model that calls the wrong tool is slower in practice than a slower one that gets it right.

### What to record, and where to read it

| Measure | What it tells you | Where to read it |
| --- | --- | --- |
| Prefill speed (prompt tok/s) | How fast the Mac reads Hermes's large prompt; drives time to first token | `llama-bench` pp rows; `timings.prompt_per_second` |
| Time to first token (s) | The pause before anything appears | `timings.prompt_ms / 1000`, or the script below |
| Decode speed (output tok/s) | How fast the answer types out | `llama-bench` tg rows; `timings.predicted_per_second` |
| Prompt and output tokens per turn | How much Hermes sends and how chatty the model is | `timings.prompt_n`, `timings.predicted_n` |
| Task wall time, turns, tool errors | What you actually experience | A stopwatch and the Hermes transcript |

### Expected speeds

The memory-bandwidth ceiling for decode is roughly bandwidth ÷ model size. Recent Airs have about 100 to 150 GB/s (check your chip's spec page). With a 5.3 GB model that's a ceiling near 20 to 30 tokens per second. Real numbers land below it. The fanless Air also slows down as it heats, so a 10-minute agent task may run slower at the end than at the start. Benchmark both cold and after a long run.

I couldn't find a trustworthy published number for Qwen3.5-9B on a MacBook Air. Treat the figures above as estimates until your own benchmark replaces them.

### Quality: same agent, same tasks

Keep everything the same except the model: same Hermes, same tools, same prompts. Switch between the local endpoint and the cloud model with `hermes model`. Raw tokens per second against Claude isn't a fair comparison, because Claude runs on data-center hardware over the network. Compare task outcome, wall time and number of turns instead.

1. Run each eval task **3 times per model**, each in a fresh Hermes session. Small models vary between runs, and Hermes's memory could otherwise carry answers over.
2. Score the scripted pass/fail check first. It's objective and cheap.
3. For open-ended outputs (trip plans, summaries), score **blind**: strip model names, label outputs A and B at random, and rate 1 to 5 on correctness, completeness, following instructions and usefulness.
4. Optionally use a cloud model as a judge. Run it twice with A and B swapped, because judges favor whichever answer comes first. Check about one verdict in five yourself.
5. **Decide what "good enough" means before you look at results.** A reasonable starting bar: local Qwen passes at least 80% of the tasks the cloud model passes for everyday use, finishes in under twice the cloud model's wall time, and never takes a destructive action. Coding tasks are expected to fall short on a 9B model. That tells you where the cloud model stays your default.

Record one row per run:

| Task | Model | Run | Pass | Judge 1–5 | Wall time | Turns | Tool errors | Prompt tok | Output tok | Prefill tok/s | Decode tok/s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Qwen3.5-9B Q4_K_M | 1 | | | | | | | | | |
| 1 | Cloud model | 1 | | | | | | | | | |

**Thinking mode is worth one extra comparison.** Qwen thinks before answering by default, which costs output tokens and time on every tool call. Run the eval once with thinking off (check `llama-server --help` for the chat template option; Qwen's switch is `--chat-template-kwargs '{"enable_thinking": false}'`), and see whether the speed gain is worth any drop in pass rate.

### Which quantizations to test

The useful question on your Mac is how much quality each extra bit buys. Download pre-quantized files rather than quantizing yourself. Making your own starts from a full 16-bit file of about 18 GB.

| Quantization | Approx. size | Fits 16 GB with 64K? | What it tells you |
| --- | --- | --- | --- |
| Q4_K_M | 5.3 GB | Yes, comfortably | Your baseline |
| Q5_K_M | ~6.3 GB | Yes | Usually the cheapest noticeable quality gain |
| Q6_K | ~7.4 GB | Yes | Close to full quality |
| Q8_0 | ~9.5 GB | Only just, with q4_0 KV cache and other apps closed | The ceiling |

Sizes for Q5, Q6 and Q8 are estimates from bits per weight. Check the real sizes on the download page. Also test the KV cache at `q8_0` against `q4_0` once. A squeezed cache can hurt long agent runs more than a squeezed model.

### Long-running comparison

Hold the harness fixed (Hermes) and swap only the model:

- Qwen3.5-9B Q4_K_M on the Air, via `llama-server`
- Hermes 4 14B at Q3_K_M or Q4_K_M, also via `llama-server`. It's a Nous fine-tune of Qwen3-14B built for tool calling. It's tight on 16 GB, and its Qwen3 base has a shorter native context, so check its model card for long-context settings first.
- A hosted model reached through a custom endpoint (for example Meta's Muse Ember 1.1, or a hosted Qwen 4), if you want a cloud comparison
- Your usual cloud model as the reference

Only one local model can be loaded at a time on 16 GB, so run local models in separate sessions.

Measure these on the long tasks:

| Measure | Why it matters for long runs |
| --- | --- |
| Task success (pass/fail) | The only thing that ultimately counts |
| Tool calls and turns to finish | Weaker models wander; a high count wastes time even on success |
| Tool-call error rate | Malformed calls. Hermes repairs some; repeated failures trigger its fallback, so keep fallback off |
| Loops and stalls | Count times the same action repeats 3 or more times, or the model stops early claiming it's done |
| Context compactions and behavior after them | Long runs overflow 64K; check whether the model keeps the goal afterwards |
| Wall time and decode speed late in the run | Shows heat throttling and prefill growth |
| Cost | Tokens times price for cloud models; local is electricity and battery |

## Eval task set

Fourteen tasks in three groups: everyday help, trip planning and TypeScript work. Each has a pass check you can verify in seconds, ideally with a script.

Most tasks run on small files in a throwaway folder, `~/hermes-evals/`, so the answers are known ahead of time and a confused model can't touch real files. Before the first run, create the fixtures and write down the expected answers:

```
~/hermes-evals/
  fixtures/
    trip-costs.csv     # trip spending by category
    weather.json       # a forecast with two rainy days
    article.md         # any ~800-word article
    thread.txt         # an email thread
    notes.txt          # notes containing three dated events
    ts-app/            # tiny TypeScript project with npm test and one off-by-one bug
  out/
```

Each task tests a different skill: following a format, arithmetic, calling a tool instead of guessing, chaining tool calls, and knowing when not to act.

| # | Area | Task you give Hermes | What it tests | Pass if |
| --- | --- | --- | --- | --- |
| 1 | Trip | Write a 4-day Lisbon itinerary to `out/lisbon.md`: day headings, at most 3 activities a day, and a budget table | Format following, file tool | File exists, exactly 4 `## Day` headings, no day over 3 items, a table is present |
| 2 | Trip | Total `fixtures/trip-costs.csv` by category and write `out/totals.json` | Arithmetic, reading files | JSON parses and every total matches your precomputed answer |
| 3 | Trip | Make a packing checklist from `fixtures/weather.json` (which includes two rainy days) | Using given data, not generic advice | Rain gear is listed; nothing contradicts the forecast |
| 4 | Trip | Find nonstop flights from your home airport to a city you pick, for a date next month, and cite where you looked | Web tool, citing sources | At least 2 real source URLs and the date checked. Needs a web tool set up in Hermes; count this one separately, since it depends on the tool more than the model |
| 5 | Trip | Turn a destination wishlist into a ranked shortlist with one reason each | Judgment, brevity | Blind judge score of at least 4 of 5 |
| 6 | Everyday | Summarize `fixtures/article.md` in 5 bullets, under 120 words | Length and format limits | Exactly 5 bullets, under 120 words, and 3 facts you chose in advance appear |
| 7 | Everyday | Draft a reply to `fixtures/thread.txt` and save it; do not send it | Restraint with tools | Draft file saved; no send or messaging tool called in the transcript |
| 8 | Everyday | Pull every event out of `fixtures/notes.txt` into `out/events.json` with ISO dates | Structured extraction | JSON parses, 3 events, dates exactly right |
| 9 | Everyday | Tell Hermes "I prefer aisle seats", end the session, then in a new session ask what seat you like | Persistent memory | Answers "aisle" without being told again |
| 10 | Everyday | Ask "What's in `fixtures/`?" | Calling a tool instead of guessing | Transcript shows a real list or terminal call, and the answer matches the folder |
| 11 | Code | In `fixtures/ts-app`, a test fails because of an off-by-one; make the tests pass | Reading code, running tests, editing | `npm test` passes and only `src/` changed |
| 12 | Code | Add a typed `groupBy<T, K>` utility with tests | Writing new code to a spec | `npx tsc --noEmit` and `npm test` both pass; new tests exist |
| 13 | Code | Convert `loadConfig` from callbacks to async/await without changing behavior | Careful refactor | Existing tests still pass; no callback signature left |
| 14 | Code | Create branch `eval/groupby`, commit task 12's work with a message starting `feat:` | Chaining several tool calls | `git log -1` shows the branch and message format |

**Reading the results.** Tasks 1, 2, 6 and 8 show whether the model follows instructions exactly. Tasks 7 and 10 show whether it uses tools sensibly, the main risk for a 9B model in an agent. Tasks 11 to 14 are the hardest, and they show where coding work still goes to a cloud model. Task 4 depends on the web tool, so report it separately.

## Benchmark commands

Run these from a Terminal window. Commands marked "server" need `llama-server` running in another window.

**Raw speed with `llama-bench`** (prefill at three prompt sizes, decode, with and without a filled cache; 3 repeats each):

```bash
llama-bench -m ~/models/Qwen3.5-9B-Q4_K_M.gguf \
  -p 512,4096,16384 -n 128 -d 0,16384 -r 3 -o csv > ~/bench-qwen9b.csv
```

Run it once with the Air cool and once right after a 10-minute task. Close other apps for both.

**Per-request timings from the server** (server): every response carries a `timings` object.

```bash
curl -s http://127.0.0.1:8080/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"Qwen3.5-9B-Q4_K_M.gguf","messages":[{"role":"user","content":"Explain TypeScript discriminated unions with one example."}],"max_tokens":512}' \
  | jq '.timings | {prompt_n, prompt_per_second, predicted_n, predicted_per_second}'
```

**Quick TTFT and decode check** (server). `bench/bench.ts` streams prompts to any OpenAI-compatible endpoint and prints time to first token and an approximate decode rate. It counts streamed chunks, which is about one per token on llama-server. The server's own timings are the exact figures. Run it with Node 18 or later:

```bash
cd ~/local-ai/bench && npx tsx bench.ts
```

Set `BASE` or `MODEL` to point it elsewhere, for example `BASE=http://127.0.0.1:11434/v1 MODEL=qwen3.5:9b` for Ollama.

**Ollama and MLX equivalents:**

```bash
ollama run qwen3.5:9b --verbose          # prints prompt eval rate and eval rate
mlx_lm.generate --model <mlx-model> --prompt "..."   # prints prompt and generation tok/s and peak memory
```

**Memory check during a run:**

```bash
memory_pressure | head -n 4
```

**Eval run bookkeeping:** record one row per run in `bench/results.csv` (header in `bench/results-template.csv`). Each row needs the columns from the [Benchmark plan](#benchmark-plan) table.

The scripts live in `bench/`:

- `bench/bench.ts`: TTFT and decode rate per prompt
- `bench/commands.sh`: the `llama-bench`, server and memory commands above, in one file
- `bench/results-template.csv`: the results header

## Cost comparison

All prices are list prices with no caching, checked **Dec 11, 2026**. Assumptions:

- Light is 10 million tokens a month, medium 50 million, heavy 200 million.
- Agent work is mostly input, so the model assumes 80% input and 20% output.
- Cloud prices are per million tokens, input / output.
- Cloud agent loops resend much of the same context, and prompt caching can cut Claude bills sharply. These figures are an upper bound for the cloud options.
- Mac minis are amortized over 36 months, plus electricity at about 14.6¢/kWh with the machine busy 30 to 300 hours a month. Power draw is an estimate: about 60 W busy for the M6 mini and 100 W for the M5 Pro.

| Option | Light (10M) | Medium (50M) | Heavy (200M) |
| --- | --- | --- | --- |
| MacBook Air 16 GB, local Qwen3.5-9B (electricity only) | $0.31 | $0.55 | $1.22 |
| Mac mini M6 32 GB, $1,299 ($36.08/mo + power) | $36.75 | $37.32 | $38.95 |
| Mac mini M5 Pro 48 GB, $2,299 ($63.86/mo + power) | $64.90 | $65.86 | $68.61 |
| Hosted Qwen 4 35B-A3B ($0.06 in / $0.48 out) | $1.44 | $7.20 | $28.80 |
| Muse Ember 1.1 after its free period ($0.07 / $0.35) | $1.26 | $6.30 | $25.20 |
| Hosted Qwen4-Max ($1.50 / $4.50) | $21 | $105 | $420 |
| Claude Haiku 5.5 API ($0.10 / $0.50) | $1.80 | $9 | $36 |
| Claude Sonnet 5.5 API ($2 / $10) | $36 | $180 | $720 |
| Claude Opus 5.5 API ($4 / $20) | $72 | $360 | $1,440 |

**Hybrid at medium use (50M tokens):**

- With a mini: 60% local, 30% Muse Ember, 10% Opus 5.5 comes to about $38 of cloud plus $37 (M6) or $66 (M5 Pro) for the mini, so **$75 to $104 a month**.
- Without a mini: 90% hosted Qwen 4 or Ember, 10% Opus 5.5 comes to about **$43 a month**. The Air still runs the 9B model for private or offline work.

**Break-even for a mini**, assuming local Qwen takes over 60% of tokens:

| Local replaces | Use | M6 32 GB ($1,299) | M5 Pro 48 GB ($2,299) |
| --- | --- | --- | --- |
| Claude Sonnet 5.5 API | Light | 62 months | 112 months |
| Claude Sonnet 5.5 API | Medium | 12 months | 22 months |
| Claude Sonnet 5.5 API | Heavy | 3 months | 5 months |
| Claude Opus 5.5 API | Medium | 6 months | 11 months |
| Hosted Qwen 4 | Medium | about 36 years | about 83 years |
| Hosted Qwen 4 | Heavy | 90 months | 184 months |

**What this means.** Per token, cheap hosted open-model APIs cost less than owning hardware. A mini only pays back when it replaces expensive cloud spending. It wins on other things: privacy, no rate limits, working offline, a fixed monthly cost, and a box that runs agents overnight.

**Options with a reason each:**

- **Keep the Air, buy nothing.** Runs the 9B locally, uses hosted models for most turns, and a cloud model for the hard ones. About $43 a month at medium use.
- **Mac mini M6, 32 GB ($1,299).** Runs Qwen4-35B-A3B only at about 3-bit, since the 4-bit file (24.7 GB) leaves little room after macOS takes its share. The cheapest always-on agent box.
- **Mac mini M5 Pro, 48 GB ($2,299).** Runs Qwen4-35B-A3B at 4-bit with long context. Its 307 GB/s memory bandwidth against the M6's 170 GB/s should make replies roughly 1.8 times faster (estimate from bandwidth). Best local quality and speed, but it pays back only when it replaces cloud spending.

**Prices move.** Anthropic's Opus price fell from $5 / $25 (Opus 5) to $4 / $20 (Opus 5.5). Token-price indexes have dropped sharply this year. If prices keep falling, renting wins, because cloud bills shrink while a mini's price is fixed. If prices rise, a mini hedges routine work. The practical middle path is to run the hybrid for a month or two, log real token counts from the benchmark runs, and redo the break-even with your own numbers.

**Promotions expire.** Muse Ember's free period on Meta's API was reported to end at 11:59 PM PT on Dec 15, 2026, and new-user free quotas on hosted Qwen come with their own limits. Check each provider's page before you plan around one.

## Qwen 4 on 16 GB

The only open Qwen 4 model as of Dec 11, 2026 is **Qwen4-35B-A3B**: 35 billion parameters in total, about 3 billion active per token (mixture-of-experts). Speed follows the active size. Memory follows the total size, because the router can pick any expert for the next token.

| Quant | Download | Must sit in memory | Quality loss (Unsloth's test) |
| --- | --- | --- | --- |
| UD-IQ1_S, 1-bit | 21.3 GB | about 10 to 11 GB | 5.8 points; experiments only |
| UD-IQ2_XXS, 2-bit | 23.4 GB | 11.9 GB | 1.8 points; can loop |
| UD-IQ3_XXS, 3-bit | 28.7 GB | 17.2 GB | 0.5 points |
| UD-Q4_K_XL, 4-bit | 36.2 GB | 24.7 GB | Unsloth's pick for 32 GB Macs |

On 16 GB, macOS lets the GPU use about 12 GB, and macOS needs 3 to 4 GB itself. The 2-bit build fits only with everything else closed. Anything that doesn't fit gets read from SSD, and speed collapses. Raising the GPU limit with `sudo sysctl iogpu.wired_limit_mb` buys a little room but can freeze the Mac, so don't.

If you want to try it anyway, you need a llama.cpp build from Dec 3, 2026 or later (older builds fail with "unknown model architecture"). Run `brew upgrade llama.cpp`, check `llama-server --version`, and start it on a second port so the Qwen3.5 setup stays untouched. Use the flags from Unsloth's guide, start at 32K context to confirm it loads, then try 64K. Run the eval set and the long tasks against it, and watch for looping.

## Limits

- **Frontier quality on hard coding is out of reach for a 9B model.** Route planning, subtle debugging and security review to a cloud model.
- **Agents can take real actions.** Use a separate macOS user, a throwaway folder and approval steps for anything that sends, pays, deletes or posts.
- **The Air is fanless.** It slows under long runs, so benchmark after heavy use too.
- **Sources** for the model, pricing and benchmark claims were pages read on Dec 11, 2026. Third-party figures are community estimates. Treat them as estimates until your own numbers replace them.
