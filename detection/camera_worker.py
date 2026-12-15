"""All camera/model operations live on this QObject's QThread."""
import logging
import time
from threading import Lock
import cv2
from PySide6.QtCore import QObject, QTimer, Signal, Slot
from PySide6.QtGui import QImage
import config
from detection.face_detector import FaceDetector
from detection.dual import DualRisk
from detection.body_worker import BodyWorker

log = logging.getLogger("peeker")


class CameraWorker(QObject):
    alert_changed = Signal(int, int, int)  # severity, monitoring generation, episode
    status_changed = Signal(str, int)
    monitoring_error = Signal(str)
    finished = Signal()

    def __init__(self):
        super().__init__()
        self.timer = None
        self.camera = None
        self.detector = None
        self.engine = DualRisk()
        self.body = BodyWorker() if config.BODY_ENABLED else None
        self.level = 0
        self.enabled = False
        self.generation = 0
        self.episode = 0
        self.next_inference = 0
        self.next_retry = 0
        self.last_status = None
        self.preview_enabled = False
        self.preview_lock = Lock()
        self.preview_frame = None

    @Slot(bool)
    def set_preview(self, enabled):
        self.preview_enabled = enabled
        self.clear_preview()

    def clear_preview(self):
        with self.preview_lock:
            self.preview_frame = None

    def take_preview(self):
        """Thread-safe latest-frame mailbox: no queued image backlog."""
        with self.preview_lock:
            frame, self.preview_frame = self.preview_frame, None
        return frame

    @Slot()
    def initialize(self):
        cv2.setNumThreads(1)
        self.timer = QTimer(self)
        self.timer.setSingleShot(True)
        self.timer.timeout.connect(self.tick)

    def status(self, value):
        if value != self.last_status:
            self.last_status = value
            self.status_changed.emit(value, self.generation)
            log.info(value)

    @Slot(bool, int)
    def set_monitoring(self, enabled, generation):
        self.generation = generation
        self.enabled = enabled
        self.engine.reset()
        self.level = 0
        if self.body:
            self.body.reset()
        self.clear_preview()
        self.last_status = None
        self.alert_changed.emit(0, self.generation, self.episode)
        self.timer.stop()
        if enabled:
            self.next_retry = self.next_inference = 0
            self.status("monitoring enabled")
            self.timer.start(0)
        else:
            self.release_camera()
            self.status("monitoring disabled")

    @Slot(int, int)
    def dismiss(self, generation, episode):
        if generation == self.generation and episode == self.episode:
            self.engine.dismiss()
            log.info("risk dismissed")
            self.alert_changed.emit(0, self.generation, self.episode)

    def release_camera(self):
        if self.camera is not None:
            self.camera.release()
            self.camera = None

    def unavailable(self, message):
        self.clear_preview()
        self.release_camera()
        self.engine.reset()
        self.level = 0
        if self.body:
            self.body.reset()
        self.alert_changed.emit(0, self.generation, self.episode)
        self.status(message)
        self.monitoring_error.emit(message)
        self.next_retry = time.monotonic() + config.CAMERA_RETRY_SECONDS

    @Slot()
    def tick(self):
        if not self.enabled:
            return
        start = time.monotonic()
        frame = None
        try:
            if start < self.next_retry:
                return
            if self.detector is None:
                if not config.MODEL_PATH.is_file():
                    self.unavailable("Model unavailable")
                    return
                self.detector = FaceDetector()
            if self.camera is None:
                self.camera = cv2.VideoCapture(config.CAMERA_INDEX, cv2.CAP_DSHOW)
                if not self.camera.isOpened():
                    self.unavailable("Camera unavailable")
                    return
                self.camera.set(cv2.CAP_PROP_FRAME_WIDTH, config.FRAME_WIDTH)
                self.camera.set(cv2.CAP_PROP_FRAME_HEIGHT, config.FRAME_HEIGHT)
                self.camera.set(cv2.CAP_PROP_FPS, config.CAMERA_FPS)
                self.status("camera started")
            ok, frame = self.camera.read()
            if not ok or frame is None:
                self.unavailable("Camera unavailable")
                return
            now = time.monotonic()
            if now >= self.next_inference:
                # Some drivers ignore capture dimensions. Bound inference cost
                # without distorting the face's aspect ratio.
                height, width = frame.shape[:2]
                scale = min(1., config.FRAME_WIDTH / width, config.FRAME_HEIGHT / height)
                if scale < 1:
                    frame = cv2.resize(frame, (round(width * scale), round(height * scale)),
                                       interpolation=cv2.INTER_AREA)
                faces = self.detector.detect(frame, now)
                if self.body:
                    self.body.poll(frame, faces, now, self.engine)
                    if self.body.failed:
                        self.status("Face only - body unavailable")
                if self.preview_enabled:
                    height, width = frame.shape[:2]
                    # Own the bytes before OpenCV's frame leaves this iteration.
                    image = QImage(frame.data, width, height, frame.strides[0],
                                   QImage.Format.Format_BGR888).copy()
                    with self.preview_lock:
                        self.preview_frame = (image, tuple(face.bbox for face in faces), self.body.boxes if self.body and not self.body.failed else None, self.generation)
                visible = self.engine.update(faces, now)
                if self.level != self.engine.level:
                    self.level = self.engine.level
                    self.episode += 1
                    log.info("risk level %s", self.level)
                self.alert_changed.emit(visible, self.generation, self.episode)
                self.next_inference = now + 1 / config.INFERENCE_FPS
        except Exception as error:
            # Do not log exception payloads, frames or landmark data.
            log.error("camera/detection failure (%s)", type(error).__name__)
            self.unavailable("Camera / detection unavailable")
        finally:
            frame = None
            if self.enabled:
                delay = max(1, round((1 / config.CAMERA_FPS - (time.monotonic() - start)) * 1000))
                if self.next_retry > time.monotonic():
                    delay = max(1, round((self.next_retry - time.monotonic()) * 1000))
                self.timer.start(delay)

    @Slot()
    def shutdown(self):
        self.enabled = False
        self.clear_preview()
        if self.timer:
            self.timer.stop()
        try:
            self.release_camera()
        finally:
            try:
                if self.body:
                    self.body.close()
                if self.detector is not None:
                    self.detector.close()
                    self.detector = None
            finally:
                self.finished.emit()
