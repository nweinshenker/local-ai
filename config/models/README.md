# Model profiles

Each `.env` file here describes one open model: where to download it and how to serve it. Pick one with `LOCAL_MODEL=` in `config/local.env`, or for one run with `LOCAL_MODEL=gemma-4-e4b bash scripts/start-server.sh`.

The server always names the model `local` (`llama-server --alias local`), so Hermes and OpenBot keep working when you swap models. See [ADR 0007](../../docs/decisions/0007-model-agnostic-local-endpoint.md).

## Open models that fit a 16 GB Mac (checked Dec 13, 2026)

| Profile | Model | Memory | Why you'd pick it | Source |
| --- | --- | --- | --- | --- |
| `qwen3.5-9b` (default) | Qwen3.5-9B Q4_K_M | 5.3 GB file, about 7 GB in use | Best all-rounder that fits; Hermes's Mac guide recommends it for 8 to 16 GB | Hermes Mac guide; [ModelFit, Oct 26 2026](https://modelfit.io/blog/best-llm-macbook-air-m5-16gb/) ranks it first |
| `mellum2.1-12b-a2.5b` | JetBrains Mellum2.1 12B-A2.5B Thinking Q4_K_M | about 8.1 GB in use | Built for repository coding and tool-calling agents; only 2.5B parameters active per token, so it's fast | [ModelFit](https://modelfit.io/blog/best-llm-macbook-air-m5-16gb/) |
| `mimo-v2.6-qwen-9b` | MiMo-V2.6-Distill-Qwen-9B Q4_K_M | about 5.8 GB in use | Agentic coding and tool calling in the smallest footprint | [ModelFit](https://modelfit.io/blog/best-llm-macbook-air-m5-16gb/) |
| `gemma-4-e4b` | Gemma 4 E4B Q4_K_M | 4.98 GB file | Small and fast, native tool use, 128K context, Apache 2.0 | [unsloth/gemma-4-e4b-it-GGUF](https://huggingface.co/unsloth/gemma-4-e4b-it-GGUF) |
| `gemma-4-12b` | Gemma 4 12B Q4_K_M | about 8 GB in use | Reads images and audio too; slower than the others | [ModelFit](https://modelfit.io/blog/best-llm-macbook-air-m5-16gb/) |

Memory figures marked "in use" are ModelFit's estimates, not measurements. The Mellum, MiMo and Gemma 12B profiles download by quant pattern because their exact file names weren't checked; `scripts/setup.sh` stops if nothing matches.

## Too big for 16 GB, good for a bigger machine later

| Model | Size | Notes | Source |
| --- | --- | --- | --- |
| gpt-oss-20b | 11.6 GB at Q4_K_M | Function calling built in, Apache 2.0; leaves no room for macOS on 16 GB | [unsloth/gpt-oss-20b-GGUF](https://huggingface.co/unsloth/gpt-oss-20b-GGUF) |
| Gemma 4 27B | about 16 GB at Q4_K_M | About 95% well-formed tool calls in one site's MCP tests | [PromptQuorum, Nov 20 2026](https://www.promptquorum.com/power-local-llm/best-local-models-tool-calling-2026) |
| Qwen3-Coder 30B | about 18 GB at Q4_K_M | About 96% well-formed calls on code tools in the same tests | [PromptQuorum](https://www.promptquorum.com/power-local-llm/best-local-models-tool-calling-2026) |
| Qwen4-35B-A3B | 24.7 GB at 4-bit | Newest Qwen; needs 32 GB | README, "Qwen 4 on 16 GB" |

## Adding a model

Copy a profile, change `HF_REPO` and `HF_INCLUDE`, and run `LOCAL_MODEL=<new name> bash scripts/setup.sh`. Then run the eval set before relying on it: a model that can't make tool calls through `--jinja` won't work with Hermes.
