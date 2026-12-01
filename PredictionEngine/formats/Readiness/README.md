# FitTwin Readiness

## Readiness formula

![Readiness score with sleep, training load and soreness adjustments, followed by the 72-hour weighted load formula. A text version follows.](readiness-formula.png)

<details>
<summary>Formula in plain text</summary>

```text
R_raw = R_avg
      - 0.35 * max(0, S_avg - S - 1.5)
      - 0.02706219432737536 * (L - L_avg) / 100
      - 0.012782949056260842 * max(0, 3 - P)

R = round(min(10, max(0, R_raw)), 2)

L = sum(m_i * RPE_i * 0.5^(h_i / 24) for i in W_72)
```

</details>

| Symbol | Meaning |
| --- | --- |
| `R` | Estimated morning readiness, from 0 to 10. |
| `R_avg` | The user's historical average of self-reported morning readiness. |
| `S`, `S_avg` | Last night's sleep and the user's usual sleep, in hours. |
| `L`, `L_avg` | The current 72-hour weighted training load and its historical average. |
| `P` | The previous day's soreness status. It ranges from 1 to 5, with higher values meaning less soreness. |
| `W_72` | The completed sessions in the 72 hours up to the assessment. |
| `m_i`, `RPE_i`, `h_i` | Session duration in minutes, rating of perceived exertion from 0 to 10, and hours from the end of the session to the assessment. |

The API returns the research estimate as `research.estimate.standard_score`. [Python implementation](service/recovery.py)

## Run the demo locally

Use Python 3.13. Run the commands for your operating system from the root of the research repository.

### macOS

Check `python3 --version` first. If it points to a different version, use `python3.13` in the virtual environment command.

```sh
cd PredictionEngine/formats/Readiness/service
test -x .venv/bin/python || python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8001
```

### Windows (PowerShell)

```powershell
Set-Location PredictionEngine/formats/Readiness/service
if (-not (Test-Path .\.venv\Scripts\python.exe)) { py -3.13 -m venv .venv }
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8001
```

If your Python installation uses `python` instead of `py`, check `python --version` and use `python -m venv .venv` in the second line.

### Open the page

Leave the terminal running and open [Morning readiness](http://127.0.0.1:8001/) on the same machine. Use [API docs](http://127.0.0.1:8001/docs) to try the endpoints.

To open the page from a second terminal, run `open http://127.0.0.1:8001/` on macOS or `Start-Process 'http://127.0.0.1:8001/'` in PowerShell.

Choose a sample and click **Calculate only** to see the score. Click **Explain with DeepSeek** to see what shaped it, then **Ask about this assessment** to ask a follow-up question.

### DeepSeek access

I (Ethan) have already configured my DeepSeek API key for my local demo. To enable DeepSeek on your machine, set `DEEPSEEK_API_KEY` in the service environment or copy [.env.example](service/.env.example) to `service/.env` and fill in your key.

If the demo runs out of DeepSeek credits, please let me know. The page will show a notice when you request an explanation or ask a question. **Calculate only** still works.

## Use it in FitTwin

Keep the web prototype's existing pages and connect its backend to the Readiness service. The [integration guide](INTEGRATION.md) covers the three API calls and offers design suggestions from the demo. [Readiness questions](QA.md) explains how the service handles different questions and follow-ups.
