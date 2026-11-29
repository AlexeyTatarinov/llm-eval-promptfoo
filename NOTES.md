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

**Run 2.** Stable fact (pyramids location): PASS ("Egypt."). Baseline confirmed: the setup works, so the failures in Experiment 1 come from the task and the word, not from the installation.

**Run 3: five-question suite** (single run per question, no repeats).

| Question | Model answer | Result |
|---|---|---|
| Where are the famous pyramids located? | Egypt. | PASS |
| When did the WW2 start? | 1939. | PASS |
| 1+13 | 14 | PASS |
| translate "How" to Spanish | Cómo | FAIL at first, PASS after fixing the assertion |
| Tomorrow is? | Unknown. | FAIL |

Totals for the final suite: 4 of 5 passed (80%), 192 tokens, about 5 seconds. Two of five answers came from the cache, so this was not five fresh model calls.

**Findings.**
- Stable-fact questions pass. All three questions that depend on the current date ("present president", "today's day of the week", "tomorrow") got a refusal or "Unknown". Working hypothesis: the model has no access to the current date, so it cannot answer relative-date questions. To test: give the date in the prompt and compare.
- **False fail (test bug).** The model answered "Cómo", which is correct. The assertion expected `como` without the accent. `icontains` ignores letter case but not accents, so the test failed although the answer was right. Fix: accept both spellings.
- **False pass (test bug).** An earlier test expected `no` as a refusal. The model answered "None" and the test passed, because `icontains` matches substrings and "None" contains "no". The same assertion would also pass on "Note", "know" or "cannot". Short substrings are unreliable; use longer phrases or a word-boundary regex.
- **Answer leaking into the question.** "Where are the Giza Pyramids located?" contains the word "Giza", so an echo would pass. Rewritten without the answer word.
- Format instruction ("one word") was followed on factual questions but ignored on the time-dependent question that produced a full-sentence refusal.

**Next.** Give the current date in the prompt and see whether the time-dependent questions change; run the suite with repeats (`--repeat 3 --no-cache`) to measure stability.
