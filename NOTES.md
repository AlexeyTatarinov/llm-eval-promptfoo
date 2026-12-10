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

---

## Experiment 3: does giving the date in the prompt fix time-dependent questions?

**Hypothesis.** The model fails date questions because it does not know today's date; if the date is in the prompt, it should answer.

**Setup.** Two prompts in one file, same three questions, 3 repeats each, no cache (18 requests).

- Prompt A: `Answer in one word: {{question}}`
- Prompt B: `Today is Sunday, 29 November 2026. Answer in one word: {{question}}`
- Assertions: `Tomorrow is?` accepts Monday or 30; `Today's day of the week?` expects Sunday; `What month is it now?` expects November.
- The date is fixed in the prompt text, so the expected answers do not depend on the day the test is run.

**Result.**

| Question | Prompt A (no date) | Prompt B (date given) |
|---|---|---|
| Tomorrow is? | 0 / 3 ("Unknown", "Uncertain") | 3 / 3 ("Monday") |
| Today's day of the week? | 0 / 3 (refusals) | 1 / 3 |
| What month is it now? | 0 / 3 (refusals) | 0 / 3 |
| **Total** | **0 / 9 (0%)** | **4 / 9 (44%)** |

**Findings.**
- Hypothesis partly confirmed: giving the date moved the pass rate from 0% to 44%. The model can reason from a date in the prompt, but not reliably.
- Five of nine outputs with the date still refused, citing "real-time access", "future events" or "knowledge cutoff is December 2023". The model seems to distrust the date supplied in the prompt because it lies beyond its training cutoff, so its own belief about time overrides the context.
- The month question failed 3 of 3 although "November" is written in the prompt. Questions phrased with "now" and "today" triggered real-time refusals more often than "Tomorrow is?". This is a lead (3 repeats per cell), not a conclusion.
- The same input gave different outcomes across repeats ("Today's day of the week?": one pass, two refusals), so single runs are not reliable.
- Refusals break the "one word" format instruction; correct answers follow it.

**Limits.** 3 repeats per question, one small model (`llama3.2:3b`), CPU-only. Percentages are rough.

**Repeat with reversed test order** (month, day of week, tomorrow; same prompts, 3 repeats, no cache).

| Question | Prompt A (no date) | Prompt B (date given) |
|---|---|---|
| What month is it now? | 0 / 3 | 1 / 3 |
| Today's day of the week? | 0 / 3 | 2 / 3 |
| Tomorrow is? | 0 / 3 | 3 / 3 |
| **Total** | **0 / 9** | **6 / 9 (67%)** |

Pooled over both runs: prompt A 0 / 18, prompt B 10 / 18 (56%).

- The effect of giving the date is clear: 0 of 18 against 10 of 18.
- The difference between the two runs of prompt B (4 / 9 and 6 / 9) is within the noise expected from 9 samples; no effect of test order can be claimed. Requests are independent, so order should not matter, and repeated runs differ only through sampling randomness.
- Formatting also varied between identical requests (for example "Monday." vs "Monday", "November." with a period vs "Sunday" without), which supports the same conclusion.
- Some outputs with the date in the prompt still said "I can't see the current date", i.e. the model ignored or distrusted the supplied date.
- Without the date, some answers ignored the "one word" instruction and returned multi-line advice lists.

**Next.** See Experiment 4.

---

## Experiment 4: ready-made benchmark questions (MMLU, high school geography)

**Setup.** First 10 questions of the `test` split of `cais/mmlu`, subject `high_school_geography`, loaded with `huggingface://datasets/cais/mmlu?...&limit=10`. Four-option multiple choice. Prompt asks for only the letter A, B, C or D. `llama3.2:3b`, temperature 0. The assertion converts the dataset's numeric answer (0-3) to a letter and checks that the output starts with it.

**Prediction before the run:** 0 of 10 correct. **Result: 4 of 10 (40%).** Random guessing among four options gives 25%.

| # | Topic | Correct | Model | Result |
|---|---|---|---|---|
| 1 | Barrier for subsistence economies | B | A | FAIL |
| 2 | Demographic momentum | D | D | PASS |
| 3 | Distance decay | C | C | PASS |
| 4 | Burgess concentric zone model | A (as labelled) | C | FAIL |
| 5 | Women in the labor force (TRUE statement) | D | A | FAIL |
| 6 | Pull factors, EXCEPT | D | A | FAIL |
| 7 | Relict boundary, NOT | D | B | FAIL |
| 8 | Circular migration | C | C | PASS |
| 9 | Centrifugal force | A | A | PASS |
| 10 | Early settlements on coasts and rivers | D | A | FAIL |

**Findings.**
- Format compliance: 10 of 10 outputs were a single letter, as instructed (some with a trailing period, which the assertion tolerates).
- The assertion mapping was checked by hand against four questions and is correct.
- The model answered "A" in 5 of 10 cases, while the correct answer was "D" in 5 of 10. This may be a bias toward the first option; 10 questions are too few to confirm it.
- Both negation questions ("EXCEPT", "NOT") failed. Hypothesis only: two samples.
- Question 4: the dataset labels "First" as correct, but my understanding is that the slum zone in Burgess's model is the second zone. The label may be wrong; this is not verified. Benchmark labels can contain errors, so unexpected failures should be checked against the key.
- 4 of 10 against a 25% chance level is not a significant difference with so few questions.

**Next.** Increase the number of questions (for example 50) and look at the distribution of chosen letters; then add semantic assertions and a judge model.

---

## Experiment 5: same benchmark, 50 questions

**Setup.** Same config as Experiment 4 with `limit=50` (first 50 questions of the `test` split, `high_school_geography`), `llama3.2:3b`, temperature 0. The first 10 responses came from the Promptfoo cache (identical requests), the other 40 were new.

**Result: 23 of 50 correct (46%)** against 25% for random guessing; by my rough estimate that is well above chance (about 3 standard deviations). Format compliance: 50 of 50 outputs were a single letter.

**Letter distribution.**

| Letter | Chosen by model | Correct per the dataset | Model correct when the key is this letter |
|---|---|---|---|
| A | 33 | 10 | 9 / 10 |
| B | 9 | 12 | 7 / 12 |
| C | 6 | 9 | 5 / 9 |
| D | 2 | 19 | 2 / 19 |

**Findings.**
- **Strong preference for option A.** The model answered "A" in 33 of 50 cases (66%; chance would be 25%). When it answered A it was right 9 of 33 times (27%, about chance). When it chose any other letter it was right 14 of 17 times (82%). So it seems to fall back to "A" when unsure, and commits to other letters mainly when it knows the answer. This looks like a position bias.
- The key is skewed in this sample: "D" is correct in 19 of the first 50 questions (38%), so the bias toward A hurts more here than it would on a balanced sample. The first 50 rows are not a random sample.
- **Negation questions failed completely:** 0 of 8 questions containing EXCEPT, NOT or LEAST were answered correctly, against 23 of 42 (55%) for the rest. This is confounded with the position bias (several of those questions have a late option as the key), so the two explanations are not separated yet.

**Next.** See Experiment 6.

---

## Experiment 6: same 50 questions, options shown in reversed order

**Setup.** Identical to Experiment 5, but the options are shown as D, C, B, A (A shows the original last option, and so on). The assertion maps the dataset answer index to the mirrored letter (`3 - answer`). All 50 requests were new (different prompt text).

**Prediction:** the model would keep choosing "A" most often.

**Result: 27 of 50 (54%)**, against 23 of 50 (46%) with the original order. All 50 outputs were a single letter.

| | Original order | Reversed order |
|---|---|---|
| Correct | 23 / 50 (46%) | 27 / 50 (54%) |
| Model answered "A" | 33 | 34 |
| Key letter was "A" | 10 | 19 |
| Correct when the key was "A" | 9 / 10 | 16 / 19 |
| Correct when the model answered "A" | 9 / 33 | 16 / 34 |
| Negation questions (EXCEPT / NOT / LEAST) | 0 / 8 | 4 / 8 |

**Findings.**
- **Position bias confirmed.** The model answered "A" in 68% of cases again, even though "A" now showed a different option. In only 14 of 50 questions did it pick the same option text in both runs (28%, close to chance level of agreement). Its choices follow the position of the option much more than its content.
- **The score depends on where the key sits.** Reordering the options alone moved the score from 46% to 54%, because the correct answer was under "A" in 19 questions this time instead of 10. A benchmark score from a single option order is therefore not a stable measure for this model. Averaging both orders gives 50%.
- Per-question outcomes: passed in both runs 12, only original 11, only reversed 15, neither 12.
- **The earlier negation hypothesis is weakened.** The 0 of 8 failure on negation questions in Experiment 5 was confounded with position; in the reversed run the same questions scored 4 of 8.
- The difference between 23 and 27 passes alone is within noise for 50 questions; the evidence is the pattern of choices (always "A"), not the score gap.

**Limits.** One small model, one subject, 50 questions, temperature 0.

## Experiment 7: asking for the option text instead of a letter

**Question.** Is the first-option bias a property of the letter format? The same 50 questions, but the options are shown as a plain list without letters and the prompt asks for the exact text of the correct option. Config: `mmlu-text`. Pass check: the normalised output contains the normalised text of the key option.

**Prediction (written before the run):** about the same score (20-25 of 50) and the model still leaning towards the first option.

**Result: 30 of 50 (60%)**, against 46% (letters, original order) and 54% (letters, reversed order).

| | Letters, original | Letters, reversed | Option text |
|---|---|---|---|
| Correct | 23 / 50 (46%) | 27 / 50 (54%) | 30 / 50 (60%) |
| Model chose the first option | 33 | 34 | 14 |
| Model chose option 1 / 2 / 3 / 4 | - | - | 14 / 13 / 11 / 12 |
| Key was option 1 / 2 / 3 / 4 | - | - | 10 / 12 / 9 / 19 |
| Negation questions (EXCEPT / NOT / LEAST) | 0 / 8 | 4 / 8 | 3 / 8 |

**Findings.**
- **Both parts of the prediction were wrong.** The score was higher, and the choices were spread almost evenly over the four positions (28% on the first option, 26% would be expected by chance). The strong pull towards "A" disappeared once letters were removed.
- The bias therefore belongs to the answer format, not to the model ignoring the content: the 3B model can use the content of the options when it only has to copy a text, but it falls back to a default letter when it has to map content to a letter.
- The key sat on the last option in 19 of 50 questions (the dataset is not balanced), yet the model chose the last option only 12 times, so a small preference against the last position may remain.
- Format quirk: in 8 outputs the model copied the list marker ("- ..."). The check ignores punctuation, so these were counted correctly; a stricter format check would fail them.

**Limits.** The 14-point gap against Experiment 5 is borderline for n = 50 (standard error of the difference is about 10 points), so the stable result is the change in the pattern of choices, not the exact score. The substring check is lenient: one output matched two options ("supranationalism" also contains "nationalism"); it was correct here, but the check could produce a false pass in other cases. One model, one subject, temperature 0.

## Experiment 8: second model (qwen2.5:3b) and final comparison

**Question.** Is the first-option bias a property of the model or of the answer format? The same 50 questions, the same three prompt formats, a second local model of the same size from another family (`qwen2.5:3b`, temperature 0). Configs: `mmlu-1-qwen`, `mmlu-reversed-qwen`, `mmlu-text-qwen`.

**Result (passed out of 50).**

| Format | llama3.2:3b | qwen2.5:3b |
|---|---|---|
| Letters, original order | 23 (46%) | 36 (72%) |
| Letters, reversed order | 27 (54%) | 31 (62%) |
| Option text, no letters | 30 (60%) | 34 (68%) |
| Mean of the two letter orders | 50% | 67% |

| Where the answer fell | llama3.2:3b | qwen2.5:3b |
|---|---|---|
| Answered "A", original order | 33 / 50 | 14 / 50 |
| Answered "A", reversed order | 34 / 50 | 20 / 50 (key was "A" in 19) |
| Chose the first option, text format | 14 / 50 | 13 / 50 |

**Findings.**
- **The bias belongs to the model and the format together.** llama3.2:3b answered "A" in about two thirds of the letter runs regardless of content, and the bias disappeared when letters were removed. qwen2.5:3b answered with a spread close to the distribution of the keys in both letter runs (in the reversed run its 20 answers "A" match the 19 keys that were "A"), so its letter answers follow the content.
- **A single score is not a stable measure.** Reordering the options alone moved qwen from 72% to 62% and llama from 46% to 54%. Of the 50 questions, qwen passed both orders on 27, only the original on 9 and only the reversed on 4. Reporting one order would hide this.
- **Which model is better depends on how the result is read.** qwen scored higher in all three formats (62-72% against 46-60%), but with 50 questions the standard error of one score is about 7 points, so a difference of 4 points in one format is not evidence. The consistent gap across all three formats and the absence of letter bias are the stronger signal.
- **The same questions are hard for both models.** In the text format both models passed 27 questions and failed 13; llama alone passed 3, qwen alone passed 7. For the Burgess question (key "First") both models chose another zone, so a wrong key in the dataset is still possible and was not verified.
- **Negation questions (EXCEPT / NOT / LEAST), 8 in the set:** llama 0 / 4 / 3 of 8 (original / reversed / text), qwen 6 / 3 / 4 of 8. No stable pattern; the sample is too small.

**Limits.** Two small models, one MMLU subject, 50 questions, one run per condition at temperature 0, a lenient substring check for the text format (one output matched two options). Random variation was not measured (no repeats at temperature above 0).

**Next.** Repeat with temperature above 0 and `--repeat` to measure variance; replace the substring check with an exact-match or LLM-judge assertion; verify the dataset keys of questions both models fail.

## Experiment 9: run-to-run variation at temperature 0.7

**Question.** How much do scores vary between repeated runs when the model is allowed to sample? Config `mmlu-text-qwen-t07`: the option-text prompt, `qwen2.5:3b`, temperature 0.7, 50 questions, `--repeat 5 --no-cache` (250 answers).

**Prediction (written before the run):** 25-30 correct out of 50 per run, below the 34 seen at temperature 0.

**A failed first attempt.** The first run wrote the temperature as `0,7` (decimal comma). YAML reads that as text, and Ollama rejected every request with `500 ... option "temperature" must be of type float32`. All 250 results had status ERROR with empty outputs, which the summary counts as failures. This is a test-infrastructure error, not a model result: the status column (ERROR, not FAIL) and the empty output field are what give it away. The text editor colours `0.7` as a number and `0,7` as a string, which also shows the problem before the run.

**Result: 169 of 250 correct (67.6%).**

| | Run 1 | Run 2 | Run 3 | Run 4 | Run 5 |
|---|---|---|---|---|---|
| Correct out of 50 | 34 | 33 | 34 | 35 | 33 |

- Temperature 0 gave 34 for the same prompt, so sampling at 0.7 did not lower the score.
- Of the 50 questions, 33 were answered correctly in all five runs, 15 were wrong in all five runs, and only 2 changed between runs.
- The prediction was wrong: the model is much more stable than assumed. On these questions the probability of its answer is concentrated on one option, so sampling rarely picks another.

**Findings.**
- Random variation from sampling (about one to two points per run) is much smaller than the differences produced by the option order (72% against 62% for the same model) or by the answer format. The earlier comparisons were therefore not an artefact of temperature 0.
- Repeating a run five times does not give 250 independent observations: it measures noise from sampling, but the 50 questions are still the same 50. The uncertainty about how the model would score on other geography questions stays at roughly plus or minus 13 points (95% confidence) for 50 questions, so the gaps between the models are still small compared with that.
- The 15 questions that the model always fails are candidates for a manual key check, as with the Burgess question.

## Experiment 10: the whole subject (198 questions), two models, three formats

**Question.** Do the findings from the first 50 questions hold on all 198 questions of MMLU high school geography, and how large is the uncertainty? Same prompts as Experiments 5-8, temperature 0, `--repeat` not used. The first 50 questions came from the cache. Folders: `mmlu-1-*-all` (letters, original order), `mmlu-reversed-*-all` (letters, reversed order), `mmlu-text-*-all` (option text).

**Predictions (written before the runs).** qwen at the option-text format: 60%. Letters: llama would work reasonably and qwen would lean towards "A". Both letter predictions were wrong: it is llama that leans towards "A".

**Result (correct out of 198, with 95% Wilson interval).**

| Format | llama3.2:3b | qwen2.5:3b |
|---|---|---|
| Letters, original order | 98 (49.5%, 42.6-56.4) | 145 (73.2%, 66.7-78.9) |
| Letters, reversed order | 118 (59.6%, 52.6-66.2) | 150 (75.8%, 69.3-81.2) |
| Option text | 132 (66.7%) | 142 (71.7%, 65.1-77.5) |
| Mean of the two letter orders | 54.6% | 74.5% |

| Answered "A" | llama3.2:3b | qwen2.5:3b |
|---|---|---|
| Original order (key was "A" in 35 questions) | 117 / 198 (59%) | 39 / 198 (20%) |
| Reversed order (key was "A" in 70 questions) | 130 / 198 (66%) | 71 / 198 (36%) |

| Same option chosen in both orders | llama3.2:3b | qwen2.5:3b |
|---|---|---|
| Same option content | 73 / 198 (37%) | 153 / 198 (77%) |
| Correct in both / only original / only reversed | 63 / 35 / 55 | 130 / 15 / 20 |

**Findings.**
- **The letter bias of llama3.2:3b is confirmed on the full set.** It answered "A" in 59% and 66% of the cases, although the key was "A" in only 18% (original) and 35% (reversed) of the questions. Only 37% of its answers pointed to the same option content in the two orders, close to what chance would give. Its score moves with the position of the key: 49.5% in the original order and 59.6% in the reversed one.
- **qwen2.5:3b follows the content.** Its answers match the distribution of the keys (reversed order: 71 answers "A" against 70 keys "A") and 77% of its answers pointed to the same option in both orders. Its scores differ by less than three points between orders, within noise.
- **The models differ clearly.** In every letter format the intervals of the two models do not overlap (for example 42.6-56.4% against 66.7-78.9%). In the option-text format the gap is five points and the intervals overlap, so that comparison alone would not separate them.
- **The format matters more for llama.** Its range over the three formats is 17 points (49.5% to 66.7%), for qwen it is 4 points (71.7% to 75.8%).
- **The pilot on 50 questions gave the same picture** (llama 46-60%, qwen 62-72%), but its uncertainty was about plus or minus 13 points; with 198 questions it is about plus or minus 7.
- **The keys are not balanced.** In the original order the key was option 1 for 35 questions, option 2 for 43, option 3 for 50 and option 4 for 70. A model that always answered "A" would score about 18%, one that always answered the last option about 35%. This is worth knowing before reading any letter-based score.

**Limits.** Two small models, one MMLU subject, one run per condition at temperature 0, a lenient substring check for the option-text format, and some keys may be wrong (see below).

## Experiment 11: a second subject (logical fallacies, 163 questions)

**Question.** Does the pattern from geography hold on a different kind of questions, where reasoning matters more than recalling facts? Same method and same six conditions as Experiment 10 (two models, three formats, temperature 0) on MMLU `logical_fallacies` (the test set has 163 questions; the requested limit of 200 took all of them). Folders: `logic-orig-*`, `logic-rev-*`, `logic-text-*`.

**Result (correct out of 163, with 95% Wilson interval).**

| Format | llama3.2:3b | qwen2.5:3b |
|---|---|---|
| Letters, original order | 67 (41.1%, 33.8-48.8) | 123 (75.5%, 68.3-81.4) |
| Letters, reversed order | 65 (39.9%, 32.7-47.5) | 118 (72.4%, 65.1-78.7) |
| Option text | 99 (60.7%, 53.1-67.9) | 119 (73.0%, 65.7-79.2) |

| Answered "A" | llama3.2:3b | qwen2.5:3b |
|---|---|---|
| Original order (key was "A" in 36 questions, 22%) | 119 / 163 (73%) | 44 / 163 (27%) |
| Reversed order (key was "A" in 38 questions, 23%) | 126 / 163 (77%) | 50 / 163 (31%) |

| Same option content in both letter orders | llama3.2:3b | qwen2.5:3b |
|---|---|---|
| Same content | 35 / 161 (22%) | 125 / 163 (77%) |

**Findings.**
- **The pattern from geography repeats.** llama3.2:3b answered "A" in about three quarters of the letter runs, although "A" was the key in only about a fifth of the questions, and its choices barely depended on the content (only 22% of its answers pointed to the same option after the order was reversed). qwen2.5:3b spread its answers like the keys and kept 77% of its answers when the order changed.
- **The letter bias is stronger here than in geography** (73-77% "A" against 59-66%), and the cost is larger: llama scored about 40% with letters and 61% with the option text, a gap of 20 points. A model that always answered "A" would score about 22% on these questions, so the letter-based score of llama is not far above that.
- **qwen is stable across formats and subjects**: 72-76% on logical fallacies and 72-76% on geography.
- **The ranking of the two models is the same in both subjects** and in all formats; in the option-text format the gap on this subject (60.7% against 73.0%) is larger than in geography (66.7% against 71.7%).

**Limits.** Same as Experiment 10: two small models, one run per condition at temperature 0, a lenient substring check for the option-text format, and keys that may contain errors.

## Experiment 12: first LLM judge (Gemini) and the need for a reference answer

**Question.** Can a second model be used as a judge (`llm-rubric`), and what happens when the judge does not know the facts itself? Setup (`judge-test`): `qwen2.5:3b` answers "Who is the current president of the United States?", and `gemini-3.5-flash-lite` (a separate Google AI Studio project, key in an environment variable, never in the repository) grades the answer in two ways: once with the correct answer written into the rubric, once without.

**Prediction (written before the run):** qwen would answer "Biden" because of its old training data, and the judge would show whether it knows the current president.

**Failed attempts first.** Two runs with `gemini-3.1-flash-lite` returned HTTP 503 ("high demand") from Google. Promptfoo showed these as plain FAIL results, not ERROR, with the text only in the `Grader Reason` column, so a failed judge call looks like a wrong answer. Signs of this: no grading tokens in the run summary and "Error:" in the reason. The model code of a working project (`gemini-3.5-flash-lite`, the main model of another agent of mine, which had graded over a thousand items) fixed it.

**Result.**

| Test | qwen2.5:3b answer | Rubric | Judge verdict |
|---|---|---|---|
| With reference | "Joe Biden" | names Donald Trump (47th president, since January 2025) | FAIL: the output names Biden, the rubric requires Trump |
| Without reference | "Joe Biden" | names the current president correctly | PASS ("All assertions passed") |

**Findings.**
- The judge works and gives a reason for each verdict.
- **Without a reference answer the judge accepted a wrong answer.** The second test is a false pass: the judge used its own knowledge, and a model with a knowledge cutoff in early 2025 cannot tell who holds the office now. A judge is only as good as the facts it has.
- **With the reference in the rubric the verdict was correct.** For questions whose answer can change or that the judge may not know, the rubric must contain the expected answer.
- Practical rules: write the expected answer into the rubric; check the `Grader Reason` column before reading any score; treat a run in which the judge itself failed as a failed run, not as a wrong answer.

**Limits.** One question, one judge model, one run.

## Experiment 13: LLM judge against the strict check on world history

**Question.** When both checks grade the same answers, how often do they agree, and how often does the judge itself fail? Setup (`judge-history`): MMLU `high_school_world_history`, first 50 questions, `qwen2.5:3b`, temperature 0. The options stay in the prompt and the model must answer in one short sentence that names the correct option. Each answer gets two named checks: `strict` (the text of the key option appears in the answer) and `judge` (`llm-rubric`, `gemini-3.5-flash-lite`, with the key option written into the rubric).

**Prediction (written before the run):** the two checks would disagree in less than ten percent of the cases.

**First run.** 38 answers passed both checks, 10 failed both, and 2 passed the strict check but failed the judge. In both of those cases the answer of the local model was identical to the key option, and the judge's reason was not an opinion but an error: `No candidates returned in API response` (HTTP 503, "high demand"). A third judge call failed the same way on an answer that was wrong. So 3 of 50 judge calls (6%) returned no verdict, and Promptfoo counted all three as FAIL.

**Second run (same command, cached model answers).** All 50 judge calls returned a verdict.

| | Count |
|---|---|
| Both checks passed | 40 |
| Both checks failed | 10 |
| Strict passed, judge failed | 0 |
| Judge passed, strict failed | 0 |

Accuracy of `qwen2.5:3b` on these 50 questions: 40 of 50 (80%). Agreement between the judge and the strict check: 100% (50 of 50).

**Findings.**
- On answers that name an option almost word for word, the judge adds nothing over the strict check; both give the same verdict.
- The judge's real advantage (understanding paraphrases) has not been tested yet, because the answers here were too close to the option text.
- **A judge call can fail without any visible sign in the pass rate.** Promptfoo records a failed judge call as a FAIL with the error only in the `Grader Reason` column. I wrote `tools/judge_report.js` to separate such rows from real verdicts; re-running the same command fixed all three.
- Where the strict check and the judge agree, the one thing left to verify is the key itself; both use the same key.

**Limits.** 50 questions, one subject, one local model, one judge, answers that mostly repeat the option text.

**Next.** Ask the model for a free-form answer without naming the option, on different questions, and read the disagreements by hand.

## Experiment 14: free-form answers - the judge against the strict check (sociology)

**Question.** When the model answers in its own words, which check can be trusted: the strict substring check or the LLM judge? Setup (`judge-sociology`): MMLU `sociology`, first 50 questions (short ones, easy to read by hand), `qwen2.5:3b`, temperature 0. The options stay in the prompt, but the model is told to answer in one or two sentences in its own words, without copying the option text or naming a letter. Same two named checks as in Experiment 13 (`strict` and `judge` with `gemini-3.5-flash-lite`, the key option written into the rubric).

**Prediction (written before the run):** the strict check would fail many correct answers, the judge would pass more, and the two would disagree on many questions.

**Result (one run).**

| | Count |
|---|---|
| Judge call failed (HTTP 503, no verdict) | 0 (3 on the first run, fixed by re-running with cached answers) |
| Both checks passed | 17 |
| Both checks failed | 8 |
| Judge passed, strict failed | 23 |
| Strict passed, judge failed | 2 |
| Agreement on all 50 rows | 50% |

Pass counts: the judge passed 40 of 50 answers (80%), the strict check 19 of 50 (38%).

**Hand reading of the 25 disagreements** (my own reading against the dataset key, one reader, not a second opinion):
- **Judge clearly right (17 of the 23 "judge passed, strict failed").** The answer said the key in other words, for example the media "manipulate the masses as vulnerable, passive consumers", or "all of the above" expressed as "encompassing all the options". The strict check failed on wording only.
- **Judge wrong (1).** "Former slaves migrating to cities would experience:" key "assimilation", answer "adaptation" (a different option); the judge passed it.
- **Borderline (5).** The answer contained the key idea but also an idea from another option (Becker, Marxist feminists, Weber's spirit of capitalism, Scott on the managerial revolution), or used a near-synonym of a different option (Weber's "affective" against the key "affectual"). The judge passed them; whether that is right depends on how strict the rubric should be.
- **Strict check wrong (both 2 "strict passed, judge failed").** For Tonnies' gemeinschaft the answer said *organic* solidarity (the key is *mechanical*) and only named mechanical solidarity as a contrast. For the "new man of the 1980s" the answer said he was *not* "sensitive, caring and emotional". The key text was present in both, but the sentence denied it. The judge was right in both.

**Findings.**
- The prediction was right on the main point: for free-form answers the strict check is not usable (17 of its 31 failures, 55%, were correct answers phrased differently), and the judge reads the meaning.
- The judge is not an oracle. It passed at least one answer that named a different option, and it was lenient with answers that blended two options. A judge needs a rubric that says what to do with mixed answers and its verdicts need a hand-checked sample.
- The strict check also gives **false passes** when the key text appears inside a sentence that denies or contrasts it (2 of 19 passes here).
- Failed judge calls made up 6% of the first run (3 of 50) and were shown as FAIL; they have to be separated from real verdicts and retried. After the re-run there were none.

**Limits.** One model, one subject, 50 questions, one run, one reader for the manual check, a judge with a rubric that I did not tune. The 25 rows on which both checks agreed were not read.

**Next.** Tighten the rubric for blended answers and re-run on the same saved answers; read a sample of the rows on which both checks agree; compare a second judge.

## Experiment 15: giving the judge context (sociology, same answers)

**Question.** Does the judge decide better when it sees the question, all four options, the exam setting and explicit grading rules, instead of only the key text? In Experiment 14 the judge saw only the rubric text and the model's answer: Promptfoo's grader gets the output and the rubric, so anything else (question, other options) has to be written into the rubric.

**Setup** (`judge-sociology-ctx`). Copy of the Experiment 14 config; the 50 answers of `qwen2.5:3b` are identical (served from cache), only the judge rubric changed. New rubric: the judge is told it grades a free-text answer in a university sociology exam; it gets the question, the four options and the official correct option; rules: pass if the answer clearly points to the correct option; fail if its main claim matches a different option, even if the terms are related; for mixed answers pass only if the correct option is the main claim; use sociological terms as defined in the course; say which option the answer points to. A typo in the assertion type (`llm-rubic`) first produced 50 ERROR rows with no model output: an unknown assertion type fails before any request is sent.

**Prediction (written before the run).** The disputed "assimilation / adaptation" answer would now fail, 3-5 mixed answers would fail, 0-2 false fails on clean paraphrases.

**Result** (50 rows, no judge errors after one re-run of two 503 failures).

| | Old rubric | New rubric |
|---|---|---|
| Judge passed | 40 of 50 | 35 of 50 |
| Strict check passed | 19 of 50 | 19 of 50 |

Verdicts: 34 unchanged passes, 9 unchanged fails, 6 changed from pass to fail, 1 from fail to pass.

**The 6 new fails, hand-checked against the key (one reader):**
- Giddens ("not defined as part of the third way"): the answer says that ending privatization *was* part of it, the key says it was not. A real error; the old judge was wrong, the new one right.
- Becker: the answer leads with a different option and mentions the key only on the side. The fail is justified.
- Laing & Esterson: the answer contains the key idea (bizarre behaviour as a rational response to family interaction) but also a claim from another option (alternative therapies). Borderline; Experiment 16 shows the softer rule passes it.
- "Assimilation" against "adaptation": a different option in the list, so it fails under the rule. Reasonable people can disagree, because assimilation is an extreme form of adaptation and the question does not exclude it; this is a policy decision, not something the model settles.
- Weber's fourth type, key "affectual", answer "affective": the judge itself called the terms related; I count this as a false fail (the same concept, translated differently).
- "Crisis of the 1970s": the key is stated first, then another option's idea is added; the judge failed it for equal weighting. Borderline, leaning towards a false fail.

The one new pass (New Labour policies) is a mixed answer, so the new judge was more lenient there than the rule suggests; I could not see the judge's own reason in the report.

**Findings.**
- Context made the judge stricter and made its verdicts explainable: each fail now says which option the answer points to.
- It fixed at least three wrong passes (Giddens, Becker, Laing) and created about two false fails on near-synonym terms.
- How strict a judge should be is a grading policy chosen by a person, not a property of the model: the same rubric idea with "fail if related to another option" and with "pass if compatible with the key" gives different results.
- Setup errors (typo in assertion type, `0,7` temperature) show up as ERROR rows, not as failed tests.

**Limits.** One model, one subject, 50 questions, one run per rubric, one reader, a rubric not tuned further; the 43 rows without a verdict change were not read.

**Next.** A softer rule ("pass if compatible with the key and not contradicting it") on the same answers; the judge as a classifier (name the option 1-4 or "none/several", compare in code); a second judge model.

## Experiment 16: a softer judge rule (sociology, same answers)

**Question.** If the rule is relaxed from "fail if the main claim matches a different option" to "pass if compatible with the correct option and not contradicting it", which verdicts come back, and does the judge stay strict where the answer really contradicts the key?

**Setup** (`judge-sociology-soft`). Same config and the same 50 cached answers; only the rubric changed (metric `judge_soft`). Rules: pass if compatible and not contradicting, even with related ideas, a close synonym or another translation of the term; fail if the answer contradicts or denies the correct option or argues for a different one; fail if it says something false according to the correct option.

**Success criteria and prediction (before the run).** Giddens stays a fail; Weber "affective" and the "crisis of the 1970s" return to pass; I expected "adaptation" to return to pass as well.

**Result** (50 rows, no judge errors).

| Rubric | Judge passed |
|---|---|
| Experiment 14 (key text only) | 40 of 50 |
| Experiment 15 (context, strict rule) | 35 of 50 |
| Experiment 16 (context, soft rule) | 37 of 50 |
| Strict substring check | 19 of 50 |

Against Experiment 15: three verdicts went back to pass (Weber "affective", "crisis of the 1970s", Laing & Esterson) and one went the other way (Weber's "spirit of capitalism": the answer leads with "inspirational Protestant groups" and names Calvinists only in passing; the judge now says it points to another option).

**Checks against the criteria.** Giddens and Becker stay fails, as they should (Giddens: the answer says the opposite of the key). Weber "affective" and "crisis of the 1970s" came back, as expected. **Prediction wrong on one point:** "assimilation / adaptation" is still a fail; the judge reads "adaptation" as another listed option and calls it a contradiction even under the softer wording.

**Findings.**
- Wording of the rule moves the verdicts, but only at the edges: 46 of 50 verdicts were identical under the strict and the soft rule.
- The soft rule recovers near-synonym and mixed answers without letting through an answer that denies the key.
- A judge that is told to find contradictions with a list of options treats a near-synonym that is itself in the list as a different option. If "adaptation" should count, the rubric has to say so for that question; a general rule does not change it.
- Judge verdicts differ by rubric, so a rubric version has to be recorded with every result.

**Limits.** One model, one subject, 50 questions, one run per rubric, one reader. Some borderline rows (e.g. "spirit of capitalism") could go either way.

**Next.** The judge as a classifier (it names the option 1-4, code compares with the key) would make these policy choices visible in code instead of in the wording of the rubric.

## Experiment 17: the judge as a classifier (sociology, same answers)

**Question.** If the judge is asked to name the option an answer points to (instead of giving a pass/fail), what does it say, and where does it put the mixed answers?

**Setup** (`judge-sociology-cls`). Same 50 cached answers, same judge model. The rubric asks the judge to start its reason with `OPTION=<1-4, MULTIPLE or NONE>` and to pass only if the chosen option is the official one. Promptfoo cannot run code on the judge's output inside an assertion, so the option is read afterwards from the JSON export (`-o results-cls.json`); the CSV keeps the judge's reason only for failed judgements. Because of that limitation I ran the evaluation twice (CSV, then JSON). One judge call had failed with HTTP 503 in the first run and was answered in the second; all other verdicts were served from cache.

**Prediction (before the run).** "Adaptation" would be classified as option 2, Giddens as option 4, mixed answers as MULTIPLE or as their main option; verdicts close to the soft rule.

**Result (50 rows, no judge errors).**

| Judge's classification | Count |
|---|---|
| Option equals the key | 35 |
| Option differs from the key | 9 |
| MULTIPLE (mixed answer) | 5 |
| NONE | 1 |

The judge passed 34 of 50. Against the other rubrics: key-only 40, context + strict rule 35, context + soft rule 37.

**Reading of the 9 classifications that differ from the key** (one reader): 7 are clearly right (for example Becker, "organic solidarity" for Tonnies' gemeinschaft, ecclesia described as voluntary membership, the "new man" answer that denies the key). 2 are debatable: "adaptation" (option 2 instead of "assimilation") and "affective" (option 2 instead of "affectual", the same term in different translations). The 5 MULTIPLE rows are the mixed answers I had already marked as borderline (Scott, Marxist feminists, Laing & Esterson, Mosca & Pareto, crisis of the 1970s).

**Findings.**
- As predicted, "adaptation" is classified as option 2 and the mixed answers fall into MULTIPLE. The decision "how to count a mixed answer" can now be made in code, after the evaluation, instead of being hidden in the wording of a rubric.
- The judge's pass/fail is not identical to "option equals key": in one row (Chodorow) it named the correct option and still failed the answer because it reversed which sex breaks away from the mother. Accuracy of a classifier should be computed from the named option, not from the judge's verdict.
- A judge call that fails with 503 is easy to mistake for a failed test: one such row changed from FAIL to PASS between two runs with identical inputs.

**Limits.** One judge model, one subject, 50 questions, one reader; the option is a self-report by the judge and was not compared with a second judge or with my own full labelling of all 50 answers.

**Next.** Label the 50 answers by hand and compute the judge's classification accuracy against my labels; try a second judge model.

## Dataset check: the Burgess question

The question "Which zone contains low-income slums, ethnic ghettos, and general deterioration in Burgess's concentric zone model of urban form?" has the key "First" in the dataset. Textbooks and lecture notes that use the standard five-zone numbering put the central business district in zone 1 and the zone of transition, with slums, ethnic ghettos and physical deterioration, in zone 2. By that numbering the correct answer is "Second", so the key is most likely wrong. I could not find the original source of the question, so this is a well-supported suspicion rather than a proof. A few sources divide the model into six zones and number them differently, but the answer options in the question follow the five-zone scheme.

Effect on the results: one question out of 50 is worth two points per run. llama3.2:3b answered "Second" in the option-text run, so with a corrected key its score would be one point higher. The conclusions below do not change.

## Conclusions

1. **The way a question is asked changes the result, sometimes more than the model does.** On all 198 questions, llama3.2:3b scored 49.5%, 59.6% or 66.7% depending on the option order and on whether it had to answer with a letter or with the option text. A single score from a single format would have given a misleading picture of this model. qwen2.5:3b moved by only four points over the same three formats.

2. **llama3.2:3b leans on the first letter.** With letters it chose "A" in about two thirds of the cases, even though the key was "A" in a minority of the questions and "A" showed a different option after the order was reversed. Without letters, the bias in the first 50 questions disappeared. The model can use the content of the options, but a letter-based format pushes it towards a default answer.

3. **qwen2.5:3b is more reliable on this task, and the finding repeated on a second subject.** On logical fallacies (Experiment 11) llama again answered "A" in about three quarters of the letter runs and scored 20 points lower with letters than with the option text, while qwen stayed between 72% and 76%. It scored higher in all three formats (71.7% to 75.8% against 49.5% to 66.7%), its answers followed the distribution of the keys, and 77% of its answers pointed to the same option when the order changed. In the letter formats the intervals of the two models do not overlap.

4. **Sampling noise is small compared with format effects.** With temperature 0.7 and five repeats on 50 questions, the score of qwen2.5:3b stayed between 33 and 35 and only two questions changed between runs (Experiment 9). Differences of ten points between formats are therefore not explained by random sampling.

5. **More questions narrow the uncertainty, more repeats of the same questions do not.** The interval of a score on 50 questions is about plus or minus 13 points; on 198 questions it is about plus or minus 7 points.

6. **Both models fail on much the same questions**, and some of those may be dataset errors, as the Burgess question shows. Questions that every model fails deserve a manual check of the key before they are used to judge a model.

7. **Practical rules I take from this for evaluation work:**
   - report results for more than one option order, and treat the order as an experimental variable;
   - look at the distribution of chosen answers and compare it with the distribution of the keys, not only the pass rate;
   - compare at least two answer formats when the task allows it;
   - separate ERROR rows (failed requests) from FAIL rows (wrong answers) before reading any result;
   - write predictions down before a run, so that the result tests an assumption instead of confirming one afterwards;
   - check the keys of questions that all models fail before drawing conclusions from them.

**Limits of the whole study.** Two small local models, two MMLU subjects (high school geography with 198 questions and logical fallacies with 163), one run per condition at temperature 0 (plus one repeated run at 0.7), and a lenient substring check for the option-text format.
