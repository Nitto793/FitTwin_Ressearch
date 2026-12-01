"""HTTP endpoints for the FitTwin readiness research prototype."""

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import Field

import deepseek_recovery
from recovery import (
    ExerciseBout,
    LiftComparison,
    PersonalBaseline,
    PreviousRating,
    Record,
    TrainingHistory,
    bout_card,
    lift_card,
    recovery_signals,
    research_preview,
)

DIRECTORY = Path(__file__).resolve().parent
DEMO_DIRECTORY = DIRECTORY / "demo"


class RecoveryInput(Record):
    sleep_hours: float | None = Field(default=None, ge=0, le=24)
    prior_day_soreness_pmdata: int | None = Field(
        default=None, ge=1, le=5, description="Previous day's soreness status. Higher means less sore."
    )
    personal_baseline: PersonalBaseline | None = None
    training_history: TrainingHistory | None = None
    lift: LiftComparison | None = None
    last_bout: ExerciseBout | None = None
    previous_rating: PreviousRating | None = None
    soreness_pmdata: int | None = Field(default=None, ge=1, le=5)
    stress_pmdata: int | None = Field(default=None, ge=1, le=5)
    training_load_last_24h: float | None = Field(default=None, ge=0, le=14400)
    hours_since_last_training: float | None = Field(default=None, ge=0)


class RecoveryTurn(Record):
    question: str = Field(min_length=1, max_length=500)
    answer: str = Field(min_length=1, max_length=600)


class RecoveryQuestion(Record):
    question: str = Field(min_length=1, max_length=500)
    assessment: RecoveryInput
    history: list[RecoveryTurn] = Field(default_factory=list, max_length=4)


class RecoveryAnswer(Record):
    status: Literal["answered", "partial", "out_of_scope", "withheld", "unavailable"]
    answer: str
    error: str | None


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with httpx.AsyncClient(timeout=httpx.Timeout(25.0, connect=8.0)) as client:
        app.state.deepseek_client = client
        yield


app = FastAPI(
    title="FitTwin Readiness",
    version="1.0.0",
    description="Calculate a morning readiness estimate and ask DeepSeek about the assessment.",
    lifespan=lifespan,
)
app.mount("/recovery-assets", StaticFiles(directory=DEMO_DIRECTORY / "recovery_assets"), name="recovery-assets")


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, error: RequestValidationError):
    fields = [
        {"field": ".".join(str(part) for part in issue["loc"]), "message": issue["msg"]}
        for issue in error.errors()
    ]
    return JSONResponse(
        status_code=422,
        content={
            "error": {"code": "INVALID_INPUT", "message": "Check the input fields, scales, and units.", "fields": fields}
        },
    )


@app.get("/health")
def health():
    key, _ = deepseek_recovery.configuration(DIRECTORY)
    return {"status": "ok", "deepseek_configured": bool(key)}


def render_demo(filename: str) -> str:
    sample = (DEMO_DIRECTORY / "sample-records.json").read_text(encoding="utf-8")
    page = (DEMO_DIRECTORY / filename).read_text(encoding="utf-8")
    return page.replace("__SAMPLE_RECORDS__", sample.replace("<", "\\u003c"))


@app.get("/", include_in_schema=False)
def home():
    return RedirectResponse("/recovery/demo")


@app.get("/recovery/demo", response_class=HTMLResponse, include_in_schema=False)
def recovery_demo():
    return render_demo("recovery-demo.html")


@app.get("/recovery/ask", response_class=HTMLResponse, include_in_schema=False)
def recovery_ask():
    return render_demo("recovery-ask.html")


@app.get("/recovery", response_class=HTMLResponse, include_in_schema=False)
def recovery_training_log():
    return render_demo("recovery.html")


@app.post("/api/recovery/estimate", summary="Calculate a morning readiness estimate")
async def estimate_recovery(data: RecoveryInput):
    signals = recovery_signals(data.sleep_hours, data.personal_baseline, data.training_history)
    return {
        "recovery_signals": signals,
        "subjective_readiness": {
            "estimate": None,
            "scale": [0, 10],
            "method": "insufficient_validation",
            "detail": "The recovery view shows sleep and training load relative to your own records.",
        },
        "exercise_performance": lift_card(data.lift),
        "recent_exercise": bout_card(data.last_bout),
        "research": research_preview(
            data.sleep_hours, data.personal_baseline, signals["training_load"], data.prior_day_soreness_pmdata
        ),
        "recorded_context": {
            "training_load_last_24h": data.training_load_last_24h,
            "hours_since_last_training": data.hours_since_last_training,
        },
    }


@app.post("/api/recovery/analyze", summary="Calculate readiness and explain it with DeepSeek")
async def analyze_recovery(data: RecoveryInput, request: Request):
    calculation = await estimate_recovery(data)
    key, model = deepseek_recovery.configuration(DIRECTORY)
    facts = deepseek_recovery.explanation_facts(data, calculation)
    explanation = await deepseek_recovery.explain(request.app.state.deepseek_client, key, model, facts)
    return {"calculation": calculation, "explanation": explanation}


@app.post("/api/recovery/ask", response_model=RecoveryAnswer, summary="Ask about a readiness assessment")
async def ask_recovery(data: RecoveryQuestion, request: Request):
    calculation = await estimate_recovery(data.assessment)
    key, model = deepseek_recovery.configuration(DIRECTORY)
    try:
        return await asyncio.wait_for(
            deepseek_recovery.ask(
                request.app.state.deepseek_client,
                key,
                model,
                data.question,
                data.assessment,
                calculation,
                history=[turn.model_dump() for turn in data.history],
            ),
            timeout=35,
        )
    except asyncio.TimeoutError:
        return {
            "status": "unavailable",
            "answer": deepseek_recovery.QUESTION_UNAVAILABLE_REPLY,
            "error": "DEEPSEEK_TIMEOUT",
        }
