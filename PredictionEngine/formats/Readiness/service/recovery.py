"""Recovery signals from sleep, session logs and within-lifter performance."""
from datetime import timedelta
from math import isfinite
from statistics import median
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator


SLEEP_SHORTFALL_HOURS = 1.5
LOAD_WINDOW_HOURS = 72
LOAD_HALF_LIFE_HOURS = 24


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False, str_strip_whitespace=True)


class PersonalBaseline(Record):
    """Personal averages from earlier observations by this user."""
    days: int = Field(ge=2)
    sleep_hours: float | None = Field(default=None, ge=0, le=24)
    weighted_load_72h: float | None = Field(default=None, ge=0)
    readiness: float | None = Field(default=None, ge=0, le=10)
    soreness_pmdata: float | None = Field(default=None, ge=1, le=5)
    stress_pmdata: float | None = Field(default=None, ge=1, le=5)


class PreviousRating(Record):
    """Most recent earlier day's actual self-report, excluding today's rating."""
    score: float = Field(ge=0, le=10)
    hours_ago: float = Field(gt=0)


Timestamp = Annotated[AwareDatetime, Field(strict=False)]


class TrainingSession(Record):
    ended_at: Timestamp
    duration_minutes: float | None = Field(default=None, gt=0, le=1440)
    session_rpe: float | None = Field(default=None, ge=0, le=10)


class TrainingHistory(Record):
    as_of: Timestamp
    sessions: list[TrainingSession]
    complete: bool = Field(default=False, description="True if all sessions in the trailing 72 hours are accounted for.")

    @model_validator(mode="after")
    def check_sessions(self):
        if any(session.ended_at > self.as_of for session in self.sessions):
            raise ValueError("Session end times must be on or before the assessment.")
        dates = {session.ended_at for session in self.sessions}
        if len(dates) != len(self.sessions):
            raise ValueError("Supply one record per completed session end time.")
        return self


class LoggedSet(Record):
    """First recorded set at this load in one session of the selected exercise."""
    recorded_at: Timestamp
    load_kg: float = Field(gt=0)
    reps: int = Field(ge=1)
    rir: int | None = Field(default=None, ge=0)


class LiftComparison(Record):
    exercise: str = Field(min_length=1, max_length=120)
    as_of: Timestamp
    target_load_kg: float = Field(gt=0)
    target_rir: int | None = Field(default=None, ge=0)
    observed_reps: int | None = Field(default=None, ge=0, description="Optional first-set result today, kept out of the reference.")
    history: list[LoggedSet]

    @model_validator(mode="after")
    def check_history(self):
        keys = {(s.recorded_at, s.load_kg) for s in self.history}
        if len(keys) != len(self.history):
            raise ValueError("Supply one first set per session timestamp and weight.")
        if any(s.recorded_at >= self.as_of for s in self.history):
            raise ValueError("Historical sets must precede the assessment.")
        return self


def recovery_signals(sleep_hours, baseline, history):
    usual_sleep = baseline.sleep_hours if baseline else None
    sleep_delta = (
        round(sleep_hours - usual_sleep, 2)
        if sleep_hours is not None and usual_sleep is not None else None
    )
    return {
        "sleep": {"hours": sleep_hours, "typical_hours": usual_sleep, "difference_hours": sleep_delta},
        "training_load": training_load_signal(history, baseline),
    }


def training_load_signal(history, baseline):
    if history is None:
        return None
    cutoff = history.as_of - timedelta(hours=LOAD_WINDOW_HOURS)
    recent = sorted((session for session in history.sessions if session.ended_at >= cutoff),
                    key=lambda session: session.ended_at, reverse=True)
    contributions = []
    for session in recent:
        hours = (history.as_of - session.ended_at).total_seconds() / 3600
        weighted = None
        if session.duration_minutes is not None and session.session_rpe is not None:
            weighted = session.duration_minutes * session.session_rpe * 0.5 ** (hours / LOAD_HALF_LIFE_HOURS)
        contributions.append({"hours_ago": hours, "duration_minutes": session.duration_minutes,
                              "session_rpe": session.session_rpe, "weighted_load": weighted})
    scored = [entry["weighted_load"] for entry in contributions if entry["weighted_load"] is not None]
    complete = history.complete and len(scored) == len(recent)
    total = sum(scored)
    usual_load = baseline.weighted_load_72h if baseline else None
    return {
        "window_hours": LOAD_WINDOW_HOURS,
        "observed_weighted_load": round(total, 1) if scored or complete else None,
        "typical_weighted_load": usual_load,
        "difference": round(total - usual_load, 1) if complete and usual_load is not None else None,
        "complete": complete,
        "sessions": len(recent),
        "sessions_with_load": len(scored),
        "contributions": contributions,
    }


def research_preview(sleep_hours, baseline, load, prior_day_soreness):
    usual_sleep = baseline.sleep_hours if baseline else None
    usual_load = baseline.weighted_load_72h if baseline else None
    recorded_load = sum(entry["weighted_load"] for entry in load["contributions"]
                        if entry["weighted_load"] is not None) if load is not None else 0
    total = recorded_load if load is not None and load["complete"] else None
    load_threshold = max(3 * usual_load, usual_load + 300) if usual_load is not None else None
    extra_sleep = -0.50 * max(0, 4 - sleep_hours) if sleep_hours is not None else None
    extra_load = -0.10 * max(0, (total - load_threshold) / 100) if total is not None and load_threshold is not None else None
    ratio = total / usual_load if total is not None and usual_load else None
    inputs = {"sleep": sleep_hours, "training_load": total, "prior_day_soreness": prior_day_soreness}
    averages = {
        "readiness": baseline.readiness if baseline else None,
        "sleep": usual_sleep,
        "training_load": usual_load,
        "prior_day_soreness": baseline.soreness_pmdata if baseline else None,
    }
    missing_inputs = [field for field, value in inputs.items() if value is None]
    missing_averages = [field for field in ("readiness", "sleep", "training_load") if averages[field] is None]
    if prior_day_soreness is None and averages["prior_day_soreness"] is None:
        missing_averages.append("prior_day_soreness")
    result = {
        "very_short_sleep": extra_sleep is not None and extra_sleep < 0,
        "very_high_load": extra_load is not None and extra_load < 0,
        "load_ratio": ratio if ratio is not None and isfinite(ratio) else None,
        "missing_inputs": missing_inputs,
        "missing_averages": missing_averages,
        "estimate": None,
    }
    incomplete = set(missing_inputs) | (set(missing_averages) - {"readiness"})
    if averages["readiness"] is None or len(incomplete) > 1:
        return result
    omitted = [field for field in inputs if field in missing_averages]
    imputed = {}
    for field in missing_inputs:
        value = averages[field]
        if value is None:
            continue
        source = "personal_average"
        if field == "training_load" and recorded_load > value:
            value = recorded_load
            source = "recorded_lower_bound"
        inputs[field] = value
        imputed[field] = {"value": value, "source": source}
    adjustments = {
        "sleep": None if "sleep" in omitted else -0.35 * max(0, usual_sleep - inputs["sleep"] - SLEEP_SHORTFALL_HOURS),
        "training_load": None if "training_load" in omitted else -0.02706219432737536 * (inputs["training_load"] - usual_load) / 100,
        "prior_day_soreness": None if "prior_day_soreness" in omitted else -0.012782949056260842 * max(0, 3 - inputs["prior_day_soreness"]),
        "extra_sleep": extra_sleep,
        "extra_load": extra_load,
    }
    score = baseline.readiness + sum(adjustments[key] or 0 for key in ("sleep", "training_load", "prior_day_soreness"))
    result["estimate"] = {
        "baseline": baseline.readiness,
        "standard_score": round(min(10, max(0, score)), 2),
        "stress_test_score": None if incomplete else round(min(10, max(0, score + extra_sleep + extra_load)), 2),
        "adjustments": adjustments,
        "imputed_inputs": imputed,
        "omitted_inputs": omitted,
    }
    return result


def lift_card(lift):
    if lift is None:
        return None
    cutoff = lift.as_of - timedelta(days=90)
    matches = sorted((s for s in lift.history if s.recorded_at >= cutoff and s.load_kg == lift.target_load_kg
                      and (lift.target_rir is None or s.rir == lift.target_rir)),
                     key=lambda s: s.recorded_at, reverse=True)[:5]
    card = {"exercise": lift.exercise, "load_kg": lift.target_load_kg, "target_rir": lift.target_rir, "reference_sets": len(matches),
            "typical_reps": None, "observed_range_reps": None, "observed_reps": lift.observed_reps,
            "status": "insufficient_history", "effort_matched": lift.target_rir is not None}
    if len(matches) < 3:
        card["detail"] = "Fewer than three comparable sessions in the past 90 days."
        return card
    reps = [s.reps for s in matches]
    low, high = min(reps), max(reps)
    card.update(typical_reps=median(reps), observed_range_reps=[low, high], status="reference_only")
    detail = f"At {lift.target_load_kg:g} kg your first sets ranged from {low} to {high} reps across {len(matches)} comparable sessions."
    if lift.observed_reps is not None:
        status = "below" if lift.observed_reps < low else "above" if lift.observed_reps > high else "within"
        card["status"] = status + "_recent_range"
        detail += f" Today's {lift.observed_reps} reps fall {status} your recent range."
    if lift.target_rir is None:
        detail += " Effort may have varied between sessions."
    card["detail"] = detail
    return card

class ExerciseBout(Record):
    exercise: Literal["barbell_bench_press", "back_squat", "other"]
    hours_since_end: float = Field(ge=0)
    work_set_rir: list[Annotated[int, Field(ge=0)] | None] = Field(min_length=1)


def bout_card(bout):
    if bout is None:
        return None
    known = [value for value in bout.work_set_rir if value is not None]
    hard = sum(value <= 1 for value in known)
    applies = bout.exercise != "other" and bout.hours_since_end <= 24 and hard >= 2
    detail = f"{hard} sets ended with at most one rep in reserve. Effort was logged for {len(known)} of {len(bout.work_set_rir)} sets."
    if applies:
        detail += " Performance on this lift may still be below usual. Compare a familiar set with your own recent sessions."
    elif not known:
        detail = "Set effort was missing in this session."
    return {"exercise": bout.exercise, "hours_since_end": bout.hours_since_end, "near_failure_sets": hard if known else None,
            "sets_with_rir": len(known), "total_sets": len(bout.work_set_rir),
            "status": "possible_residual_fatigue" if applies else "exposure_only", "detail": detail}
