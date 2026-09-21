"""Pure state machine. Retains only short-lived bounding boxes, never images."""
from dataclasses import dataclass
from enum import Enum, auto
import math
import config
from detection.head_pose import HeadPose


class State(Enum):
    SAFE = auto()
    PENDING_RISK = auto()
    RISK_ALERT = auto()
    RISK_DISMISSED = auto()
    PENDING_SAFE = auto()


@dataclass(frozen=True)
class Face:
    bbox: tuple[float, float, float, float]
    pose: HeadPose

    @property
    def area(self):
        x1, y1, x2, y2 = self.bbox
        return max(0, x2 - x1) * max(0, y2 - y1)


def owner_index(faces):
    largest = max(face.area for face in faces) or 1
    def score(face):
        x1, y1, x2, y2 = face.bbox
        distance = math.hypot((x1 + x2) / 2 - .5, (y1 + y2) / 2 - .5) / math.sqrt(.5)
        return config.OWNER_AREA_WEIGHT * face.area / largest + config.OWNER_CENTER_WEIGHT * (1 - distance)
    return max(range(len(faces)), key=lambda i: score(faces[i]))


def iou(a, b):
    intersection = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
    area = lambda box: max(0, box[2] - box[0]) * max(0, box[3] - box[1])
    return intersection / max(1e-9, area(a) + area(b) - intersection)


class RiskEngine:
    def __init__(self):
        self.reset()

    def reset(self):
        self.state = State.SAFE
        self.dismissed = False
        self.safe_since = None
        self.last_sample = None
        self.candidates = []

    @property
    def alert_visible(self):
        return self.state in (State.RISK_ALERT, State.PENDING_SAFE) and not self.dismissed

    def dismiss(self):
        if self.state in (State.RISK_ALERT, State.PENDING_SAFE):
            self.dismissed = True
            if self.state == State.RISK_ALERT:
                self.state = State.RISK_DISMISSED

    def interrupt(self):
        """Missing camera data is NOT evidence that an episode ended."""
        self.candidates = []
        self.safe_since = None
        self.last_sample = None
        if self.state == State.PENDING_RISK:
            self.state = State.SAFE
        elif self.state == State.PENDING_SAFE:
            self.state = State.RISK_DISMISSED if self.dismissed else State.RISK_ALERT

    def update(self, faces: list[Face], now: float) -> State:
        if self.last_sample is not None and now - self.last_sample > config.MAX_SAMPLE_GAP:
            self.interrupt()
        self.last_sample = now
        active = self.state in (State.RISK_ALERT, State.RISK_DISMISSED, State.PENDING_SAFE)
        if active:
            if len(faces) <= 1:
                if self.state != State.PENDING_SAFE:
                    self.safe_since = now
                    self.state = State.PENDING_SAFE
                elif now - self.safe_since >= config.SAFE_RESET_TIME:
                    self.reset()
            else:
                self.safe_since = None
                self.state = State.RISK_DISMISSED if self.dismissed else State.RISK_ALERT
            return self.state

        owner = owner_index(faces) if faces else None
        observers = [f for i, f in enumerate(faces) if i != owner and
                     f.area >= config.MIN_OBSERVER_FACE_RATIO and f.pose.looking_at_screen]
        # Spatial continuity prevents different passers-by accumulating one timer.
        previous = list(self.candidates)
        current = []
        for face in observers:
            match = max(range(len(previous)), key=lambda i: iou(face.bbox, previous[i][0]), default=None)
            if match is not None and iou(face.bbox, previous[match][0]) >= config.OBSERVER_MATCH_IOU:
                _, since = previous.pop(match)
            else:
                since = now
            current.append((face.bbox, since))
        self.candidates = current
        if not current:
            self.state = State.SAFE
        elif any(now - since >= config.RISK_CONFIRM_TIME for _, since in current):
            self.state = State.RISK_ALERT
            self.candidates = []
        else:
            self.state = State.PENDING_RISK
        return self.state
