"""Independent persistence timers for body presence and face orientation."""
import config
from detection.risk_engine import iou, owner_index

CLEAR, NEAR, LOOKING = range(3)


def match_bodies(faces, boxes):
    """Associate the owner face to a body, falling back to size and centrality."""
    if len(boxes) < 2:
        return []
    owner = faces[owner_index(faces)].bbox if faces else None

    def score(box):
        x, y, r, b = box
        cx = (x+r)/2
        size = (r-x)*(b-y)
        if owner:
            fx, fy = (owner[0]+owner[2])/2, (owner[1]+owner[3])/2
            if x <= fx <= r and y <= fy <= b:
                return (1, size - abs(fx-cx))
        return (0, size - .3*abs(.5-cx))

    primary = max(boxes, key=score)
    return [box for box in boxes if box != primary and
            (box[2]-box[0])*(box[3]-box[1]) >= config.MIN_BODY_AREA]


class Tracks:
    def __init__(self):
        self.items = []
        self.last = None

    def update(self, boxes, now, gap):
        old = self.items if self.last is not None and now-self.last <= gap else []
        self.last = now
        self.items = []
        for box in boxes:
            best = max(old, key=lambda item: iou(box, item[0]), default=None)
            since = now
            if best and iou(box, best[0]) >= config.OBSERVER_MATCH_IOU:
                since = best[1]
                old.remove(best)
            self.items.append((box, since))
        return max((now-t for _, t in self.items), default=0)


class DualRisk:
    def __init__(self):
        self.reset()

    def reset(self):
        self.interrupt()
        self.level = self.ignored = CLEAR

    def interrupt(self):
        self.body = Tracks()
        self.gaze = Tracks()
        self.near = False
        self.last_red = self.last_seen = None

    def dismiss(self):
        self.ignored = max(self.ignored, self.level)

    def bodies(self, faces, boxes, stamp):
        extra = match_bodies(faces, boxes)
        self.near = self.body.update(extra, stamp, .8) >= config.BODY_CONFIRM
        if extra:
            self.last_seen = max(stamp, self.last_seen or stamp)

    def update(self, faces, now):
        owner = owner_index(faces) if faces else None
        looking = [f.bbox for i, f in enumerate(faces) if i != owner
                   and f.area >= config.MIN_OBSERVER_FACE_RATIO and f.pose.looking_at_screen]
        duration = self.gaze.update(looking, now, config.MAX_SAMPLE_GAP)
        if len(faces) > 1:
            self.last_seen = now
        if duration >= config.GAZE_CONFIRM:
            self.level = LOOKING
        if self.level == LOOKING and looking:
            self.last_red = now
        fresh = self.body.last is not None and now-self.body.last <= .8
        if self.last_seen is None or now-self.last_seen >= config.CLEAR_DELAY:
            self.level = self.ignored = CLEAR
        elif self.level == LOOKING:
            if self.last_red is None or now-self.last_red >= config.CLEAR_DELAY:
                self.level = NEAR if fresh else CLEAR
        elif fresh and self.near:
            self.level = NEAR
        return self.level if self.level > self.ignored else CLEAR
