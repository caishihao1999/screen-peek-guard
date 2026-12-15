"""At most one in-flight frame. Drop new submissions while busy."""
from concurrent.futures import ThreadPoolExecutor
import logging
import config
from detection.person import load_model, detect


class BodyWorker:
    def __init__(self):
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="body")
        self.session = None
        self.pending = None
        self.failed = False
        self.reset()

    def reset(self):
        if self.pending is not None:
            self.pending.cancel()
        self.pending = None
        self.next_due = 0
        self.boxes = ()
        self.stamp = 0

    def infer(self, frame):
        if self.session is None:
            self.session = load_model()
        h, w = frame.shape[:2]
        return tuple((x/w, y/h, (x+bw)/w, (y+bh)/h)
                     for (x,y,bw,bh), _ in detect(self.session, frame, config.BODY_THRESHOLD))

    def poll(self, frame, faces, now, engine):
        if self.failed:
            return
        if self.pending is not None and self.pending.done():
            try:
                boxes = self.pending.result()
            except Exception as exc:
                logging.getLogger("peeker").error("body unavailable: %s", type(exc).__name__)
                self.failed = True
                self.reset()
                return
            self.pending = None
            if now-self.submitted <= .8:
                self.boxes, self.stamp = boxes, self.submitted
                engine.bodies(self.faces, boxes, self.stamp)
        if now-self.stamp > .8:
            self.boxes = ()
        if self.pending is None and now >= self.next_due:
            self.faces = faces
            self.submitted = now
            self.next_due = now + 1/config.BODY_FPS
            self.pending = self.pool.submit(self.infer, frame)

    def close(self):
        self.pool.shutdown(wait=True, cancel_futures=True)
        self.session = None
