"""peeker: local-only camera monitoring with a quiet system-tray UI."""
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import sys
from PySide6.QtCore import QObject, QThread, QTimer, Signal, Slot, Qt
from PySide6.QtWidgets import QApplication
import config
from detection.camera_worker import CameraWorker
from ui.alert_overlay import AlertOverlay
from ui.tray import Tray
from ui.camera_preview import CameraPreview


def setup_logging():
    folder = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "peeker" / "logs"
    try:
        folder.mkdir(parents=True, exist_ok=True)
        handler = RotatingFileHandler(folder / "peeker.log", maxBytes=config.LOG_MAX_BYTES,
                                      backupCount=config.LOG_BACKUP_COUNT, encoding="utf-8")
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    except OSError:
        handler = logging.NullHandler()
    log = logging.getLogger("peeker")
    log.setLevel(logging.INFO)
    log.addHandler(handler)


class Controller(QObject):
    monitoring = Signal(bool, int)
    dismissal = Signal(int, int)
    stopping = Signal()
    preview_requested = Signal(bool)

    def __init__(self, app):
        super().__init__(app)
        self.app = app
        self.enabled = True
        self.closing = False
        self.generation = 1
        self.episode = 0
        self.dismissed_key = None
        self.overlay = AlertOverlay()
        self.tray = Tray(self)
        self.preview = CameraPreview()
        self.preview_timer = QTimer(self)
        self.preview_timer.setInterval(config.PREVIEW_REFRESH_MS)
        self.preview_timer.timeout.connect(self.refresh_preview)
        self.preview.closed.connect(self.close_preview)
        self.thread = QThread(self)
        self.worker = CameraWorker()
        self.worker.moveToThread(self.thread)
        self.thread.started.connect(self.worker.initialize)
        self.monitoring.connect(self.worker.set_monitoring)
        self.dismissal.connect(self.worker.dismiss)
        self.stopping.connect(self.worker.shutdown)
        self.preview_requested.connect(self.worker.set_preview)
        self.worker.alert_changed.connect(self.on_alert)
        self.worker.status_changed.connect(self.on_status)
        self.worker.finished.connect(self.worker.deleteLater)
        self.worker.finished.connect(self.thread.quit, Qt.ConnectionType.DirectConnection)
        self.thread.finished.connect(self.on_stopped)
        self.tray.monitoring_requested.connect(self.set_monitoring)
        self.tray.exit_requested.connect(self.shutdown)
        self.tray.preview_requested.connect(self.open_preview)
        self.overlay.clicked.connect(self.dismiss)
        app.primaryScreenChanged.connect(self.overlay.reposition)
        if app.primaryScreen():
            app.primaryScreen().geometryChanged.connect(self.overlay.reposition)
        app.aboutToQuit.connect(self.finish_shutdown)
        self.thread.start()
        self.tray.show()
        self.monitoring.emit(True, self.generation)

    @Slot()
    def open_preview(self):
        if self.closing:
            return
        if not self.preview.isVisible():
            self.preview.clear_frame("Starting camera…" if self.enabled else "Monitoring is off")
            self.preview_requested.emit(True)
            self.preview_timer.start()
        self.preview.showNormal()
        if sys.platform == "win32":
            import ctypes
            # A hidden Windows launch can override Qt's initial ShowWindow.
            # This is an explicit user request, so restore and foreground it.
            hwnd = ctypes.c_void_p(int(self.preview.winId()))
            ctypes.windll.user32.ShowWindow(hwnd, 9)  # SW_RESTORE
            ctypes.windll.user32.SetForegroundWindow(hwnd)
        self.preview.raise_()
        self.preview.activateWindow()

    @Slot()
    def close_preview(self):
        self.preview_timer.stop()
        self.preview_requested.emit(False)
        self.worker.take_preview()

    @Slot()
    def refresh_preview(self):
        frame = self.worker.take_preview()
        if frame is not None and self.enabled and self.preview.isVisible():
            image, boxes, bodies, generation = frame
            if generation == self.generation:
                self.preview.set_frame(image, boxes, bodies)

    @Slot(bool)
    def set_monitoring(self, enabled):
        if self.closing:
            return
        self.enabled = enabled
        self.generation += 1
        self.dismissed_key = None
        self.overlay.hide_alert(immediate=True)
        self.preview.clear_frame("Starting camera…" if enabled else "Monitoring is off")
        self.monitoring.emit(enabled, self.generation)

    @Slot(int, int, int)
    def on_alert(self, visible, generation, episode):
        if self.closing or generation != self.generation or not self.enabled:
            return
        self.episode = episode
        if visible and self.dismissed_key != (generation, episode):
            self.overlay.show_alert(visible)
        elif self.overlay.wanted:
            self.overlay.hide_alert()

    @Slot(str, int)
    def on_status(self, text, generation):
        if not self.closing and generation == self.generation:
            self.tray.set_status(text)
            if text != "camera started":
                message = "Monitoring is off" if not self.enabled else (
                    text if "unavailable" in text else "Starting camera…")
                self.preview.clear_frame(message)

    @Slot()
    def dismiss(self):
        self.dismissed_key = (self.generation, self.episode)
        self.dismissal.emit(self.generation, self.episode)

    @Slot()
    def shutdown(self):
        if self.closing:
            return
        self.closing = True
        self.preview.close()
        self.overlay.hide_alert(immediate=True)
        self.tray.hide()
        self.stopping.emit()

    @Slot()
    def on_stopped(self):
        self.app.quit()

    @Slot()
    def finish_shutdown(self):
        self.shutdown()
        # Quit is signalled directly from worker after camera/model cleanup.
        # Never terminate a thread while native inference owns its resources.
        self.thread.wait()


def main():
    setup_logging()
    app = QApplication(sys.argv)
    app.setApplicationName("peeker")
    app.setQuitOnLastWindowClosed(False)
    controller = Controller(app)
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
