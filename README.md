# llm-eval-promptfoo

Hands-on learning of LLM evaluation with [Promptfoo](https://www.promptfoo.dev/).

## Goal

Build practical experience in testing prompts and models: write test cases, run them, compare prompts and models, and record metrics and conclusions.

## What this repository will contain

- Test configurations (`promptfooconfig.yaml`) for each experiment
- Results: pass rates and before/after comparisons
- Short conclusions: how a change in a prompt or a model affected the answers

## Main result

[Does a small language model read the answer options, or just pick a letter?](reports/option-position-bias.md) Two local models, three ways of asking the same 198 questions. One model follows the content, the other mostly picks a letter. Lab notes with all experiments: [NOTES.md](NOTES.md).

## Status

Work in progress. Experiments are added step by step.

## Notes

- API keys are never stored in this repository; they are read from environment variables.
- Languages of test cases: English, Ukrainian, Russian.

## License

MIT

## Tools

`tools/unstable.js` reads a Promptfoo CSV export of a run with `--repeat` and lists the questions whose result changed between repeats, with the outputs of each repeat and a 95% confidence interval. It also warns when the file contains ERROR rows (failed requests, not wrong answers). Usage: `node tools/unstable.js path/to/results.csv`. Needs only Node.js.

`tools/judge_report.js` compares two checks named `strict` and `judge` in a Promptfoo CSV export. It separates real disagreements from rows where the judge call itself failed (for example HTTP 503), which Promptfoo shows as FAIL. Usage: `node tools/judge_report.js path/to/results.csv`. Needs only Node.js.
