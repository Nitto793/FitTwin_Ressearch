from dataclasses import dataclass
from fractions import Fraction

STRAIN_WINDOW = 7
TOLERANCE_WINDOW = 28
ESTIMATED_BASELINE_START_DAY = 8
ESTIMATED_BASELINE_MIN_TRAINING_DAYS = 3
WEEKLY_COMPARISON_START_DAY = 14
PRELIMINARY_MIN_TRAINING_DAYS = 4
FULL_CLASSIFICATION_MIN_TRAINING_DAYS = 8
MAX_RATIO = TOLERANCE_WINDOW // STRAIN_WINDOW


def number(value):
    """Convert decimal input to an exact finite number."""
    try:
        return Fraction(str(value))
    except (ValueError, ZeroDivisionError) as exc:
        raise ValueError("Enter a finite number.") from exc


@dataclass(frozen=True)
class Thresholds:
    reduced: float = 0.8
    increased: float = 1.3
    marked: float = 1.5
    low: float = 20.0

    def __post_init__(self):
        a, b, c, low = map(number, (self.reduced, self.increased, self.marked, self.low))
        if not (0 <= a < b < c <= MAX_RATIO and low > 0):
            raise ValueError(f"Use 0 ≤ reduced < increased < marked ≤ {MAX_RATIO} and a positive baseline.")


DEFAULTS = Thresholds()
