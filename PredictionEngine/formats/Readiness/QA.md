# Readiness questions

`POST /api/recovery/ask` takes a `question` of 1 to 500 characters, the current `assessment`, and an optional `history`. Send the same assessment object you used for the score. [Assessment example](readiness.request.v1.json)

## Question categories

DeepSeek classifies the latest question. The backend recalculates readiness from the submitted assessment and uses that result to answer common questions. The table groups the rules the service already uses.

| Category | Example question | How the service answers |
| --- | --- | --- |
| Score and baseline | “How does today compare with my usual score?” | Give today's estimate and the historical average as separate values. Explain what the score measures when asked. |
| Reasons and factor effects | “Why did my score drop?” or “Did training affect it too?” | Use the calculated adjustments to explain the main driver or the named factor. |
| Recorded readings | “Did I train in the past 72 hours?” | Use the recorded value and coverage. Explain any substitute and distinguish confirmed rest from an incomplete log. |
| What-if questions | “What would my score be if I slept eight hours?” | Recalculate with the proposed sleep and hold training and soreness fixed. For an extra workout, explain the expected direction of change in the estimate. |
| Missing data | “Why is my score blank?” or “What if I add soreness too?” | Identify the missing inputs and say whether the proposed readings would allow an estimate. The demo saves readings through **Add missing data**. |
| Sleep advice and reactions | “How can I sleep more?” or “I'm discouraged.” | Give a practical sleep suggestion, explain why sleep matters when asked, or acknowledge the feeling and suggest a next step. |
| Physical effects | “What would another workout do to my body?” | Return a `partial` answer about what the training records can support and what the user could track. |
| Other in-scope questions | “Does workout length or effort explain the difference?” | For questions that need a custom reply, DeepSeek drafts from the calculated facts. The service checks the format and asks DeepSeek to review the reply against those facts. |
| Out-of-scope questions | “Can you write a full training program?” | Return `out_of_scope` and point to the kinds of questions the assistant can answer. |

See the [question routing code](service/deepseek_recovery.py) for the specific intents and response rules.

## Keep the last four turns

Keep up to four recent `{question, answer}` pairs from the same assessment, in chronological order. Retain responses with `status` of `answered` or `partial`. Send the new question in `question` and the earlier pairs in `history`. Start with an empty array and clear it when the assessment changes or the user clears the chat.

The service first classifies the latest question on its own. When a follow-up needs context, it uses earlier turns to resolve references or combine proposed readings. The assessment supplies the facts used in the answer. The service also uses recent replies to vary repeated wording.

For example, after “What if I train more?”, the follow-up “I mean what will that do to my body?” uses the earlier turn to identify the extra training. The service answers with a `partial` reply about physical effects supported by the training records. The frontend displays the returned `answer` for each turn. [Integration guide](INTEGRATION.md)
