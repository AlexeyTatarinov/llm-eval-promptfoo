# Does a small language model read the answer options, or just pick a letter?

A small study with two local models, done with [Promptfoo](https://www.promptfoo.dev/).
Full lab notes with every experiment are in [NOTES.md](../NOTES.md). This page is the short version.

## The question

On a multiple-choice test, a model can answer in two ways:

- it reads the options and picks the one that fits the question, or
- it leans on a shortcut, for example "when in doubt, answer A".

I wanted to find out which of the two a model really does, and how much it matters for testing.

## What I did

- **Test:** multiple-choice questions from MMLU, a public benchmark: "high school geography" (198 questions) and, as a repeat check, "logical fallacies" (163 questions).
- **Two models**, both small and run locally with Ollama on a laptop without a graphics card:
  - `llama3.2:3b` (Meta)
  - `qwen2.5:3b` (Alibaba)
- **Three ways of asking the same questions:**
  1. Options labelled A, B, C, D in the original order. The model answers with a letter.
  2. The same options in **reversed order** (the old A is now D, and so on). The model answers with a letter.
  3. Options as a plain list without letters. The model answers with the text of the option.
- Temperature 0, so the answers are repeatable. Each of the 6 runs (2 models x 3 ways) used the same 198 questions.

The idea: if a model really understands the content, shuffling the options or removing the letters should not change its answers much.

## Results

Correct answers out of 198:

| Way of asking | llama3.2:3b | qwen2.5:3b |
|---|---|---|
| Letters, original order | 49.5% | 73.2% |
| Letters, reversed order | 59.6% | 75.8% |
| Option text, no letters | 66.7% | 71.7% |

How often each model answered "A" (the key was "A" in 35 questions in the original order and in 70 questions in the reversed order):

| | llama3.2:3b | qwen2.5:3b |
|---|---|---|
| Original order | 117 of 198 (59%) | 39 of 198 (20%) |
| Reversed order | 130 of 198 (66%) | 71 of 198 (36%) |

How often the model chose the **same option content** when only the order changed:

| llama3.2:3b | qwen2.5:3b |
|---|---|
| 37% | 77% |

## Does it repeat on a different subject?

I repeated everything on "logical fallacies", where the questions are about reasoning and not about facts.

| Way of asking | llama3.2:3b | qwen2.5:3b |
|---|---|---|
| Letters, original order | 41.1% | 75.5% |
| Letters, reversed order | 39.9% | 72.4% |
| Option text, no letters | 60.7% | 73.0% |

llama answered "A" in about three quarters of the letter runs (the right answer was "A" in about one fifth of the questions). qwen again stayed between 72% and 76%. The pattern from geography repeats, and the cost of the letter format for llama is even larger here: 20 points.

## What this means, in plain words

- **qwen2.5:3b looks at the content.** When I shuffled the options, it mostly kept choosing the same answer. Its score barely changed, and the number of "A" answers followed the number of questions where "A" was really correct.
- **llama3.2:3b mostly picks a letter.** It answered "A" in about two thirds of the cases, no matter what "A" said. When I shuffled the options, it chose a different answer most of the time. Its score depended on where the correct answer happened to sit, from 49.5% to 66.7%.
- **Why this matters for testing:** if I had tested llama with only one format, I would have reported a score that depends on luck, not on what the model knows. A good evaluation checks the same questions in more than one way.

## Other things I found along the way

- **Random sampling is not the cause.** With temperature 0.7 and five repeats, qwen's score stayed within 33-35 out of 50, and only 2 of 50 questions changed between runs.
- **More questions help, more repeats do not.** With 50 questions the uncertainty of a score is about plus or minus 13 percentage points; with 198 it is about plus or minus 7.
- **Test data can be wrong.** One question in the benchmark (about Burgess's urban model) appears to have a wrong answer key. I checked it against textbooks.
- **A failed run is not a failed answer.** One run showed 250 failures because I typed `0,7` instead of `0.7` in the config. The status was ERROR, not FAIL: the test never ran. I now check for this first.

## Limits

Two small models, two subjects (198 and 163 questions), one run per condition. The results show a pattern for these two models; they are not a ranking of all models.

## How to repeat it

1. Install Node.js, Promptfoo and Ollama, and pull `llama3.2:3b` and `qwen2.5:3b`.
2. Create a `promptfooconfig.yaml` like this one (letters, original order):

```yaml
prompts:
  - |
    Question: {{question}}

    A) {{choices[0]}}
    B) {{choices[1]}}
    C) {{choices[2]}}
    D) {{choices[3]}}

    Answer with only the letter A, B, C or D.
providers:
  - id: ollama:chat:qwen2.5:3b
    config:
      temperature: 0
defaultTest:
  assert:
    - type: javascript
      value: "String(output).trim().toUpperCase().startsWith('ABCD'[context.vars.answer])"
tests:
  - huggingface://datasets/cais/mmlu?split=test&subset=high_school_geography&config=high_school_geography&limit=200
```

3. Run `promptfoo eval -j 1 -o results.csv`.
4. For the reversed order, list the options as `choices[3]`, `choices[2]`, `choices[1]`, `choices[0]` and change the check to `'ABCD'[3 - context.vars.answer]`.
5. For the option-text version, list the options without letters and ask for the exact text of the correct option.
