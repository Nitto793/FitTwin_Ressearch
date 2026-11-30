"""Exact calendar-day load metrics, independent of Streamlit."""
from dataclasses import dataclass
from datetime import date, timedelta
from fractions import Fraction
from typing import NamedTuple

from config import (
    DEFAULTS, ESTIMATED_BASELINE_MIN_TRAINING_DAYS, ESTIMATED_BASELINE_START_DAY,
    FULL_CLASSIFICATION_MIN_TRAINING_DAYS, PRELIMINARY_MIN_TRAINING_DAYS,
    STRAIN_WINDOW, TOLERANCE_WINDOW, WEEKLY_COMPARISON_START_DAY, Thresholds, number,
)

TYPES = ("Strength", "Cardio")
DAY = timedelta(days=1)


@dataclass(frozen=True)
class RecordedSession:
    """An imported record. Missing or invalid inputs give an unknown load."""

    day: date
    kind: str | None = None
    duration: int | None = None
    srpe: int | None = None

    def __post_init__(self):
        if type(self.day) is not date:
            raise ValueError("Enter a valid session date.")

    @property
    def load(self):
        try:
            duration, srpe = number(self.duration), number(self.srpe)
        except ValueError:
            return None
        if duration.denominator != 1 or srpe.denominator != 1 or duration <= 0 or not 1 <= srpe <= 10:
            return None
        return duration * srpe


@dataclass(frozen=True)
class Session(RecordedSession):
    """A new validated record. The optional legacy kind has no effect on load."""

    def __post_init__(self):
        super().__post_init__()
        if self.load is None or (self.kind is not None and self.kind not in TYPES):
            raise ValueError("Enter whole minutes greater than zero and a whole sRPE from 1 to 10.")


@dataclass(frozen=True)
class DayLoad:
    day: date
    load: Fraction | None
    state: str


@dataclass(frozen=True)
class Comparison:
    previous: Fraction | None
    recent: Fraction | None

    @property
    def difference(self):
        if self.previous is not None and self.recent is not None:
            return self.recent - self.previous
        return None

    @property
    def percent(self):
        return self.difference * 100 / self.previous if self.previous and self.difference is not None else None

    @property
    def feedback(self):
        difference = self.difference
        if difference is None:
            return "N/A"
        return "Increased" if difference > 0 else "Decreased" if difference < 0 else "Unchanged"


def level(ratio, thresholds=DEFAULTS):
    ratio = number(ratio)
    if ratio < number(thresholds.reduced):
        return "Reduced Load"
    if ratio < number(thresholds.increased):
        return "Stable Load"
    if ratio <= number(thresholds.marked):
        return "Increased Load"
    return "Marked Load Increase"


class Decision(NamedTuple):
    status: str
    rule: str
    secondary: str | None = None
    load_category: str | None = None
    classification_level: str | None = None


def decide(history_days, training_days, tolerance, ratio, thresholds=DEFAULTS):
    if history_days < TOLERANCE_WINDOW:
        phase = "Building Baseline" if history_days < WEEKLY_COMPARISON_START_DAY else "Preliminary Analysis"
        return Decision(phase, f"History is under {TOLERANCE_WINDOW} days.")
    if tolerance is None or (tolerance > 0 and ratio is None):
        return Decision("Incomplete Data", "A record in the last 28 days has an invalid or missing load.")
    if tolerance == 0:
        return Decision("No Baseline", "Tolerance is zero.")
    if training_days < PRELIMINARY_MIN_TRAINING_DAYS:
        return Decision("Sparse Training History", f"Fewer than {PRELIMINARY_MIN_TRAINING_DAYS} training days in the last {TOLERANCE_WINDOW} days.")
    category = level(ratio, thresholds)
    if number(tolerance) < number(thresholds.low):
        return Decision("Low Baseline", "Tolerance is below the baseline threshold.", secondary=category)
    if training_days < FULL_CLASSIFICATION_MIN_TRAINING_DAYS:
        return Decision("Preliminary Classification", "Limited training history. This result is preliminary.",
                        load_category=category, classification_level="Preliminary")
    return Decision(category, "All baseline checks passed. The ratio sets the status.",
                    load_category=category, classification_level="Full")


@dataclass(frozen=True)
class Result:
    days: list[DayLoad]
    training_days: int
    total: Fraction | None
    strain: Fraction | None
    estimated: Fraction | None
    weekly: Comparison | None
    tolerance: Fraction | None
    ratio: Fraction | None
    decision: Decision
    missing: int
    incomplete: int

    @property
    def status(self):
        return self.decision.status

    @property
    def rule(self):
        return self.decision.rule

    @property
    def secondary(self):
        return self.decision.secondary

    @property
    def load_category(self):
        return self.decision.load_category

    @property
    def classification_level(self):
        return self.decision.classification_level

    @property
    def eligible(self):
        return self.classification_level == "Full"


def total_load(days):
    """Sum complete daily loads. Unknown load propagates through its window."""
    loads = [d.load for d in days]
    return None if None in loads else sum(loads, Fraction(0))


def analyze(start: date, as_of: date, sessions, confirmed_rest, thresholds: Thresholds = DEFAULTS):
    history = (as_of - start).days + 1
    if history <= 0:
        raise ValueError("Analysis date must be on or after registration.")
    totals = {}
    training_dates = set()
    for session in sessions:
        if start <= session.day <= as_of:
            load = session.load
            if load is not None:
                training_dates.add(session.day)
            previous = totals.get(session.day, Fraction(0))
            totals[session.day] = None if previous is None or load is None else previous + load

    days = []
    for offset in range(history):
        day = start + offset * DAY
        if day in totals:
            load = totals[day]
            days.append(DayLoad(day, load, "Incomplete Record" if load is None else "Training Day"))
        else:
            state = "Confirmed Rest" if day in confirmed_rest else "Assumed Rest"
            days.append(DayLoad(day, Fraction(0), state))

    window = days[-TOLERANCE_WINDOW:]
    training = sum(d.day in training_dates for d in window)
    total = total_load(days)
    recent = total_load(days[-STRAIN_WINDOW:])
    strain = recent / STRAIN_WINDOW if history >= STRAIN_WINDOW and recent is not None else None
    estimated = None
    if (ESTIMATED_BASELINE_START_DAY <= history < TOLERANCE_WINDOW
            and training >= ESTIMATED_BASELINE_MIN_TRAINING_DAYS and total is not None):
        estimated = total / history
    weekly = None
    if history >= WEEKLY_COMPARISON_START_DAY:
        weekly = Comparison(total_load(days[-2 * STRAIN_WINDOW:-STRAIN_WINDOW]), recent)
    window_load = total_load(window)
    tolerance = window_load / TOLERANCE_WINDOW if history >= TOLERANCE_WINDOW and window_load is not None else None
    ratio = strain / tolerance if tolerance and strain is not None else None
    decision = decide(history, training, tolerance, ratio, thresholds)
    return Result(days, training, total, strain, estimated, weekly, tolerance, ratio, decision,
                  sum(d.state == "Assumed Rest" for d in days),
                  sum(d.state == "Incomplete Record" for d in days))
