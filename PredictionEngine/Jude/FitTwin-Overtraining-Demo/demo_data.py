"""Independent simulated users with a fixed four-week observation period."""
from datetime import date
from dataclasses import dataclass

from algorithm import DAY, Session
from config import TOLERANCE_WINDOW

START = date(2026, 11, 2)
END = START + (TOLERANCE_WINDOW - 1) * DAY
NAMES = ("Reduced Load", "Stable Load", "Increased Load", "Marked Load Increase",
         "Low Baseline", "Sparse Training History", "No Baseline", "Missing Records",
         "Preliminary Classification")


@dataclass
class History:
    sessions: list
    rest: set

    def add(self, session):
        self.sessions.append(session)
        self.rest.discard(session.day)


def make_history(name):
    records = []

    def add(day, minutes, effort):
        records.append(Session(START + (day - 1) * DAY, duration=minutes, srpe=effort))

    if name in ("Stable Load", "Missing Records"):
        for day, minutes in [(1, 40), (3, 60), (5, 40), (8, 60), (10, 80), (12, 60),
                             (15, 50), (17, 60), (19, 50), (22, 60), (24, 80)]:
            add(day, minutes, 5)
        add(27, 45, 6)
        add(27, 20, 4)
        if name == "Stable Load":
            add(27, 10, 5)
    elif name == "Sparse Training History":
        for day in (1, 8, 22):
            add(day, 50, 6)
    elif name == "Preliminary Classification":
        for day, minutes, effort in [(3, 30, 5), (10, 30, 5), (17, 30, 6), (20, 33, 5), (26, 71, 5)]:
            add(day, minutes, effort)
    elif name != "No Baseline":
        early, recent, effort = {
            "Reduced Load": (60, 30, 5), "Increased Load": (52, 84, 5),
            "Marked Load Increase": (40, 88, 5), "Low Baseline": (14, 42, 2),
        }[name]
        for week in range(4):
            for offset in (1, 3, 6):
                add(week * 7 + offset, recent if week == 3 else early, effort)
    rest = {START + i * DAY for i in range(TOLERANCE_WINDOW)} - {s.day for s in records}
    if name == "Missing Records":
        rest -= {START + i * DAY for i in (22, 25)}
    return History(records, rest)
