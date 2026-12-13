# Goals

Each goal has a priority, a status (open, blocked, done) and a "done when" test
the agent can check by itself. These two are starters: they stay inside the
agent's folder, need nothing installed, and are easy to check. Replace them
with your own once the loop works.

## 1. Quantization study guide (priority: high, status: open)
Write notes/quantization.md explaining quantization, unified memory and the KV
cache for a beginner.
Done when: 5 short sections, each with an example, plus a 5-question quiz with
answers.

## 2. Tiny todo CLI (priority: medium, status: open)
Build projects/todo-cli in plain JavaScript on Node, no npm install, tests with
node --test.
Done when: add, list and done commands work and `node --test` passes.
