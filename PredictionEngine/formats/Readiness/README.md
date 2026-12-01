# FitTwin Readiness

Morning readiness estimation service and local demo for FitTwin.

## Readiness formula

```math
\begin{aligned}
R_{\text{raw}} &= R_{\text{avg}}
  - 0.35 \cdot \max\!\left(0,\, S_{\text{avg}} - S - 1.5\right) \\
  &\quad - 0.02706219432737536 \cdot \frac{L - L_{\text{avg}}}{100} \\
  &\quad - 0.012782949056260842 \cdot \max(0,\, 3 - P) \\[6pt]
R &= \mathrm{round}\!\left(\min\!\left(10,\, \max(0,\, R_{\text{raw}})\right),\, 2\right) \\[6pt]
L &= \sum_{i \in W_{72}} m_i \cdot \text{RPE}_i \cdot 0.5^{\,h_i / 24}
\end{aligned}
```

| Symbol | Meaning |
| --- | --- |
| $R$ | Estimated morning readiness, from 0 to 10. |
| $R_{\text{avg}}$ | Historical average of self-reported morning readiness. |
| $S$, $S_{\text{avg}}$ | Last night's sleep and usual sleep, in hours. |
| $L$, $L_{\text{avg}}$ | Current 72-hour weighted training load and its historical average. |
| $P$ | Previous day's soreness status, from 1 to 5 (higher means less soreness). |
| $W_{72}$ | Completed sessions in the 72 hours up to the assessment. |
| $m_i$, $\text{RPE}_i$, $h_i$ | Session duration in minutes, rating of perceived exertion (0 to 10), and hours since the session ended. |

The API returns the research estimate as `research.estimate.standard_score`. See the [Python implementation](service/recovery.py).

## Run the demo locally

Requires Python 3.13. In your terminal, first change to the `FitTwin_Ressearch` repository folder on your machine. Run `git rev-parse --show-toplevel` and check that the path it prints ends in `FitTwin_Ressearch`. Then run the block for your operating system.

### Start the service on macOS

Check `python3 --version` first. If it points to another version, use `python3.13` in the command that creates `.venv`.

```sh
cd PredictionEngine/formats/Readiness/service &&
(test -x .venv/bin/python || python3 -m venv .venv) &&
.venv/bin/python -m pip install -r requirements.txt &&
.venv/bin/python -m uvicorn app:app --host 127.0.0.1 --port 8001
```

### Start the service on Windows (PowerShell)

If your machine uses `python` instead of `py`, check `python --version` and use `python -m venv .venv` to create the environment.

```powershell
& {
    Set-Location PredictionEngine/formats/Readiness/service -ErrorAction Stop
    if (-not (Test-Path .\.venv\Scripts\python.exe)) {
        py -3.13 -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the virtual environment.' }
    }
    .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the dependencies.' }
    .\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8001
}
```

### Open the demo

Leave the server terminal running and open [Morning readiness](http://127.0.0.1:8001/) or [API docs](http://127.0.0.1:8001/docs) in your browser.

Open from a second terminal on macOS:

```sh
open http://127.0.0.1:8001/
```

Open from a second terminal on Windows (PowerShell):

```powershell
Start-Process 'http://127.0.0.1:8001/'
```

In the demo page, choose a sample and click **Calculate only** to compute the score. Click **Explain with DeepSeek** to see what shaped it, then **Ask about this assessment** to ask a follow-up question.

### DeepSeek access

I (Ethan) will share my DeepSeek API key in the project group chat. Use that key when you run the demo or connect Readiness to FitTwin.

On the machine running the Readiness service, open `PredictionEngine/formats/Readiness/service/.env`. If the file is missing, run the command for your operating system from the repository root to copy the [template](service/.env.example).

macOS:

```sh
cp PredictionEngine/formats/Readiness/service/.env.example PredictionEngine/formats/Readiness/service/.env
```

Windows (PowerShell):

```powershell
Copy-Item PredictionEngine/formats/Readiness/service/.env.example PredictionEngine/formats/Readiness/service/.env
```

In `.env`, replace `PASTE_KEY_FROM_GROUP_CHAT_HERE` with the key from the group chat and save the file.

```dotenv
DEEPSEEK_API_KEY=PASTE_KEY_FROM_GROUP_CHAT_HERE
DEEPSEEK_MODEL=deepseek-flash
```

With the service running, open [its status page](http://127.0.0.1:8001/health). When `deepseek_configured` is `true`, the service has loaded a key. Click **Explain with DeepSeek** in the demo to check that the key works.

If the demo runs out of DeepSeek credits, please let me know. The page shows a notice when you request an explanation or ask a question, and **Calculate only** still works.

## Use it in FitTwin

Keep the web prototype's existing pages and connect its backend to the Readiness service:

- [Integration guide](INTEGRATION.md) covers the three API calls and UI design notes from the demo.
- [Readiness questions](QA.md) explains how the service handles assessment questions and follow-ups.
