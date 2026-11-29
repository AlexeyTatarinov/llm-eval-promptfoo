# Lab notes

Running log of experiments: what was tested, what was expected, what happened, what was learned.

## Environment

- Windows laptop, 16 GB RAM, integrated GPU (CPU-only inference)
- Promptfoo 0.126.0, Node.js 24
- Local model via Ollama: `llama3.2:3b`

---

## Experiment 1: translation prompt, a rare word ("palanitsa")

**Setup.** Template from `promptfoo init --example getting-started`, switched to the local model.
Two prompts × two inputs (`What is palanitsa` / `What is Palanitsa`) × 3 repeats = 12 results.
Assertion: output contains `Що таке Паляниця` (case-insensitive).

- Prompt 1: `Translate the following English text to {{language}}: {{input}}`
- Prompt 2: `Do not add comments or explanations. Just translate the text to {{language}}: {{input}}`

**Hypotheses.**
1. A capital letter makes the model treat the word as a proper noun and translate it worse.
2. Prompt 2 removes extra commentary.

**Result: 0 of 12 passed.** Manual classification of the 12 outputs:

| Failure category | Prompt 1 | Prompt 2 |
|---|---|---|
| Extra text, notes, several variants | 5 / 6 | 0 / 6 |
| Invented definition of the word | 4 / 6 | 0 / 6 |
| Word distorted in Cyrillic | 3 / 6 | 6 / 6 |
| Word left in Latin script | 2 / 6 | 0 / 6 |
| Arabic letters inside the Ukrainian word | 0 / 6 | 2 / 6 |
| Not a translation (refusal, explanation) | 2-3 / 6 | 0 / 6 |
| Expected phrase "Що таке" present | 0 / 6 | 0 / 6 |

**Findings.**
- Hypothesis 2 confirmed for format: prompt 2 gave no commentary in 6 of 6 outputs. Translation quality did not improve.
- Hypothesis 1: inconclusive. Capitalisation changed the answers somewhat, but with 3 repeats and an overall pass rate of 0 there is no usable signal.
- The model invented four different meanings for the same word (hallucination) and varied widely between runs on identical input.
- The correct form is "паляниця"; the model produced variants such as "паланіца".

**Lessons about test design.**
- One loose assertion mixes several questions (format, spelling, wording). Use separate assertions for each.
- A pass rate of 0 for every variant carries no information (floor effect). Add a baseline test that should pass, to confirm the setup works.
- A rare cultural word tests knowledge of the word, not translation quality.
- `llama3.2:3b` looks weak in Ukrainian; to be compared with other models.

---

## Experiment 2: simple factual questions (`lesson-1`)

**Setup.** Prompt: `Answer in one word: {{question}}`. Assertion: output contains the expected word.

**Run 1.** Question: "The surname of the present USA president?"

- Result: FAIL. The model answered with a refusal ("I cannot verify the current president's surname") instead of a name.
- The one-word instruction was ignored (full sentence returned).

**Findings.**
- Questions whose answer depends on the current date are a poor basic test: the result reflects the model's training cutoff, not its quality.
- Observed behaviours worth separate tests later: refusal on time-dependent questions; ignoring format constraints.

**Next.** Replace the question with a stable fact and re-run.
