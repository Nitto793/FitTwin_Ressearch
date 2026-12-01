# Connect the web prototype to Readiness

Keep the FitTwin prototype's existing pages and components. Add score calculation, DeepSeek explanations and assessment questions through the three API endpoints below. Use the standalone demo to try the features and see one possible layout.

The browser calls the FitTwin backend, which sends the user's assessment to the Readiness service. Configure the key Ethan shares in the project group chat on the machine running Readiness. The service classifies questions and returns replies, and the frontend displays the results and keeps the recent chat turns. [DeepSeek setup](README.md#deepseek-access)

## Start the service

Follow [Run the demo locally](README.md#run-the-demo-locally) to start the service. Open [the API reference](http://127.0.0.1:8001/docs) to try the endpoints. [The health endpoint](http://127.0.0.1:8001/health) shows whether the service has loaded a key.

## Try the sample

On macOS, run this in a second terminal from `PredictionEngine/formats/Readiness`.

```sh
curl --fail-with-body http://127.0.0.1:8001/api/recovery/estimate \
  -H 'Content-Type: application/json' \
  --data-binary @readiness.request.v1.json
```

The [sample request](readiness.request.v1.json) gives a score of **6.95** at `research.estimate.standard_score`. The user averages 7.00 and has a weighted training load of 345 against a usual 220. With DeepSeek configured, change `estimate` to `analyze` in the URL to request an explanation. The [sample response](readiness.analyze.v1.json) shows the response shape. The wording of a live explanation can vary.

You can also use [API docs](http://127.0.0.1:8001/docs) on either operating system. Open `POST /api/recovery/estimate`, click **Try it out**, paste the sample request and click **Execute**.

## Build the assessment from FitTwin records

Build the assessment from the signed-in user's records available at the assessment time. Use the same snapshot for the score, the explanation and all questions about it. Build a new snapshot when the user updates a reading or chooses another assessment date.

| Field | What to send |
| --- | --- |
| `sleep_hours` | Hours from the last completed main sleep. |
| `prior_day_soreness_pmdata` | Previous local day's soreness status as an integer. Use 1 for the worst soreness status and 5 for the best. |
| `personal_baseline` | The number of earlier days (`days`, at least 2) and the user's historical averages for `readiness`, `sleep_hours`, `weighted_load_72h` and, when available, `soreness_pmdata`. Use self-reported readiness for the historical readiness average. |
| `training_history` | Assessment time (`as_of`) and completed `sessions`. Each session has `ended_at`, `duration_minutes` and `session_rpe` (0 to 10). Include a UTC offset in each timestamp. Set `complete: true` when the full preceding 72 hours are accounted for. |

Use earlier days for the personal averages. For `weighted_load_72h`, apply the [same load formula](README.md#readiness-formula) to each historical assessment and average the results from complete windows. A confirmed rest window counts as zero.

Send JSON numbers for numeric fields. Leave unknown readings out or use `null`. Send one row per completed session, with a unique end timestamp at or before `as_of`. Set `complete: false` if the workout record is incomplete. An empty `sessions` array with `complete: true` means confirmed rest.

## Add the calls to the existing page

Keep the browser calls on the FitTwin origin so they use the app's existing session. For local development on one machine, point the FitTwin backend at `http://127.0.0.1:8001`. If the service runs on a different host or container, configure its internal address in the backend and bind the service to an interface the backend can reach. Use the signed-in user's assessment snapshot when forwarding the request. Return the HTTP status and JSON response to the browser.

| When | Call | What to display |
| --- | --- | --- |
| Open the page or update a record | `POST /api/recovery/estimate` with the assessment | Show `research.estimate.standard_score` as a research estimate. |
| Click **Explain** | `POST /api/recovery/analyze` with the assessment | Use `calculation` for the score and render `explanation.narrative` when available. |
| Submit a question | `POST /api/recovery/ask` with `question`, `assessment` and `history` | Show the returned `answer`. Keep only `answered` and `partial` turns in the history sent to the service. |

The service returns `research.estimate: null` when historical readiness is missing or at least two factors are incomplete. Use `research.missing_inputs` and `research.missing_averages` to explain the gap. A single incomplete factor can yield a provisional score. Show which value the service substituted in `imputed_inputs` or which factor it skipped in `omitted_inputs`.

HTTP `422` identifies an invalid request. The response lists the fields to fix in `error.fields`. When DeepSeek fails, the service can still return HTTP `200`. Keep the score visible and check `explanation.error` or the question response's `error`. For `DEEPSEEK_BALANCE`, show the credit notice and ask the user to let Ethan know. Offer a retry for a timeout or temporary connection failure.

### Optional design for the factor bars

Show one horizontal bar each for sleep, recent training load and prior-day soreness. Use green for a factor that raises the estimate, amber through red for increasingly negative effects, and a neutral marker for zero. Use the same point scale across all three bars and label each with its signed adjustment so the direction and size are readable without color.

Read the point adjustments from `research.estimate.adjustments.sleep`, `training_load` and `prior_day_soreness` in the estimate response. For an explanation response, start at `calculation.research.estimate`. In the sample, sleep changes the score by **0**, recent training by **-0.034**, and soreness by **-0.013** points before the total is capped and rounded. An adjustment of `null` means the formula left that factor out. Use `imputed_inputs` to label any substituted value.

The demo's **Poor** to **Strong** bands use 0–100 factor status ratings. Its point adjustments appear in the breakdown below the bars. Use the point adjustments for any bar labeled **Effect on readiness**. [Demo chart code](service/demo/recovery_assets/charts.js#L298)

### Copyable browser helper

The browser can use this JavaScript helper. Wait for each chat reply before submitting another question. Create a new client when the assessment changes or when the user clears the chat, and ignore any replies still in flight from the previous client.

```js
function createReadinessClient(assessment) {
  let history = [];

  async function post(action, payload) {
    const response = await fetch("/api/recovery/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.error?.message ?? "Readiness request failed.");
    }

    return response.json();
  }

  return {
    estimate: () => post("estimate", assessment),
    explain: () => post("analyze", assessment),
    async ask(question) {
      const reply = await post("ask", { question, assessment, history });
      if (reply.status === "answered" || reply.status === "partial") {
        history = [...history, { question, answer: reply.answer }].slice(-4);
      }
      return reply;
    },
  };
}
```

Create the client with `const client = createReadinessClient(assessment)`. Try `await client.ask("What was my usual readiness score?")` with the sample assessment, which has a historical average of 7.00. See [Readiness questions](QA.md) for the answer rules and four-turn history.
