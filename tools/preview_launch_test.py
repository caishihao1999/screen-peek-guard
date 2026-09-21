"""Regression: tray preview must appear even with Windows hidden startup flags."""
import os
os.environ["QT_QPA_PLATFORM"] = "windows"
import subprocess
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def child():
    import ctypes
    from unittest.mock import patch
    from PySide6.QtCore import QTimer
    from PySide6.QtWidgets import QApplication
    from main import Controller
    from smoke_test import FakeCamera, FakeDetector
    app = QApplication([])
    app.setQuitOnLastWindowClosed(False)
    result = [1]
    with patch("detection.camera_worker.cv2.VideoCapture", FakeCamera), patch("detection.camera_worker.FaceDetector", FakeDetector):
        controller = Controller(app)
        def check_restored():
            hwnd = ctypes.c_void_p(int(controller.preview.winId()))
            result[0] = 0 if ctypes.windll.user32.IsWindowVisible(hwnd) and not controller.preview.isMinimized() else 3
            controller.shutdown()
        def check_unhidden():
            hwnd = ctypes.c_void_p(int(controller.preview.winId()))
            if not ctypes.windll.user32.IsWindowVisible(hwnd):
                result[0] = 2
                controller.shutdown()
                return
            controller.preview.showMinimized()
            controller.tray.preview_action.trigger()
            QTimer.singleShot(100, check_restored)
        def check_visible():
            hwnd = ctypes.c_void_p(int(controller.preview.winId()))
            if not ctypes.windll.user32.IsWindowVisible(hwnd):
                result[0] = 2
                controller.shutdown()
                return
            # Reproduce Qt-visible / native-hidden state seen in the EXE.
            ctypes.windll.user32.ShowWindow(hwnd, 0)
            controller.tray.preview_action.trigger()
            QTimer.singleShot(100, check_unhidden)
        def open_preview():
            controller.tray.preview_action.trigger()
            QTimer.singleShot(100, check_visible)
        QTimer.singleShot(100, open_preview)
        app.exec()
    return result[0]


if __name__ == "__main__":
    if "--child" in sys.argv:
        sys.exit(child())
    startup = subprocess.STARTUPINFO()
    startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    startup.wShowWindow = subprocess.SW_HIDE
    process = subprocess.run([str(Path(sys.executable).with_name("pythonw.exe")), __file__, "--child"],
                             startupinfo=startup, timeout=30)
    print(f"Hidden-start preview test exit code: {process.returncode} (0=pass, 2=hidden, 3=minimized)")
    sys.exit(process.returncode)
