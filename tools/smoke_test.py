"""Real model + synthetic frames; Qt integration with a fake camera only."""
import os
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import time
from unittest.mock import patch
import numpy as np
from PySide6.QtCore import QThread, Qt
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication, QSystemTrayIcon
from detection.face_detector import FaceDetector
from detection.risk_engine import Face
from detection.head_pose import HeadPose
from main import Controller
import config


def wait_until(predicate, timeout=5000):
    until = time.monotonic() + timeout / 1000
    while time.monotonic() < until:
        QApplication.processEvents()
        if predicate():
            return
        QTest.qWait(10)
    raise AssertionError("Timed out waiting for condition")


class FakeCamera:
    instances = []
    available = True
    def __init__(self, *args):
        self.released = False
        self.instances.append(self)
        assert QThread.currentThread() != QApplication.instance().thread()
    def isOpened(self):
        return self.available
    def set(self, *args):
        return True
    def read(self):
        return True, np.zeros((360, 640, 3), dtype=np.uint8)
    def release(self):
        self.released = True


class FakeDetector:
    instance = None
    faces = [Face((.3, .2, .7, .9), HeadPose(0, 0, 0)),
             Face((.72, .2, .94, .65), HeadPose(0, 0, 0))]
    def __init__(self):
        self.closed = False
        self.calls = 0
        FakeDetector.instance = self
    def detect(self, frame, now):
        assert QThread.currentThread() != QApplication.instance().thread()
        self.calls += 1
        return list(self.faces)
    def close(self):
        self.closed = True


def main():
    model = FaceDetector()
    try:
        assert model.detect(np.zeros((360, 640, 3), dtype=np.uint8), time.monotonic()) == []
        assert model.detect(np.zeros((360, 640, 3), dtype=np.uint8), time.monotonic()) == []
    finally:
        model.close()
    print("PASS: actual CPU Face Landmarker initializes, infers and closes")
    app = QApplication([])
    app.setQuitOnLastWindowClosed(False)
    with patch("detection.camera_worker.cv2.VideoCapture", FakeCamera), patch("detection.camera_worker.FaceDetector", FakeDetector):
        controller = Controller(app)
        try:
            controller.tray.activated.emit(QSystemTrayIcon.ActivationReason.Trigger)
            assert controller.tray.menu.isVisible()
            controller.tray.menu.hide()
            assert not controller.preview.isVisible()
            controller.tray.preview_action.trigger()
            wait_until(lambda: not controller.preview.image.isNull())
            assert controller.preview.boxes == tuple(face.bbox for face in FakeDetector.faces)
            assert len(FakeCamera.instances) == 1
            controller.preview.close()
            wait_until(lambda: not controller.worker.preview_enabled)
            assert controller.preview.image.isNull()
            assert controller.worker.take_preview() is None
            controller.tray.preview_action.trigger()
            wait_until(lambda: not controller.preview.image.isNull())
            wait_until(lambda: controller.overlay.wanted)
            if app.platformName() == "windows":
                import ctypes
                user32 = ctypes.windll.user32
                window = ctypes.c_void_p(int(controller.overlay.winId()))
                assert user32.SendMessageW(window, 0x0021, 0, 0) == 3
                assert user32.GetWindowLongW(window, -20) & 0x80  # WS_EX_TOOLWINDOW
                screen = app.primaryScreen().geometry()
                assert controller.overlay.x() == screen.x() + (screen.width() - config.ALERT_SIZE) // 2
                assert controller.overlay.y() == screen.y() + config.ALERT_TOP_MARGIN
            QTest.mouseClick(controller.overlay, Qt.MouseButton.LeftButton)
            wait_until(lambda: not controller.overlay.isVisible())
            QTest.qWait(800)
            assert not controller.overlay.wanted
            controller.set_monitoring(False)
            wait_until(lambda: all(c.released for c in FakeCamera.instances))
            calls = FakeDetector.instance.calls
            QTest.qWait(200)
            assert FakeDetector.instance.calls == calls
            assert not controller.overlay.isVisible()
            assert controller.preview.image.isNull()
            controller.set_monitoring(True)
            wait_until(lambda: not controller.preview.image.isNull())
            wait_until(lambda: controller.overlay.wanted)
            assert len(FakeCamera.instances) == 2
            controller.set_monitoring(False)
            wait_until(lambda: all(c.released for c in FakeCamera.instances))
            FakeCamera.available = False
            config.CAMERA_RETRY_SECONDS = .1
            controller.set_monitoring(True)
            wait_until(lambda: controller.tray.status_action.text() == "Camera unavailable")
            assert not controller.overlay.isVisible()
            assert controller.preview.image.isNull()
            FakeCamera.available = True
            wait_until(lambda: controller.tray.status_action.text() == "camera started")
            wait_until(lambda: controller.overlay.wanted)
            wait_until(lambda: not controller.preview.image.isNull())
        finally:
            controller.shutdown()
            wait_until(lambda: not controller.thread.isRunning())
        assert all(c.released for c in FakeCamera.instances)
        assert FakeDetector.instance.closed
    print("PASS: worker affinity, risk signal, click/fade, Off/On, camera failure/retry, camera release, model close, thread exit")
    print("PASS: tray preview, synchronized face boxes, shared camera, close/reopen, Off/error clears image")


if __name__ == "__main__":
    main()
