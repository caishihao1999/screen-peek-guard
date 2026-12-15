from PySide6.QtCore import Signal
from PySide6.QtGui import QIcon, QCursor
from PySide6.QtWidgets import QSystemTrayIcon, QMenu
import config


class Tray(QSystemTrayIcon):
    monitoring_requested = Signal(bool)
    exit_requested = Signal()
    preview_requested = Signal()

    def __init__(self, parent=None):
        super().__init__(parent)
        self.normal_icon = QIcon(str(config.resource_path("assets/tray_eye.svg")))
        self.disabled_icon = QIcon(str(config.resource_path("assets/tray_eye_disabled.svg")))
        self.setIcon(self.normal_icon)
        self.setToolTip("peeker\nMonitoring On")
        self.menu = QMenu()
        self.toggle = self.menu.addAction("Monitoring: On")
        self.toggle.setCheckable(True)
        self.toggle.setChecked(True)
        self.toggle.toggled.connect(self.on_toggle)
        self.status_action = self.menu.addAction("Camera starting")
        self.status_action.setEnabled(False)
        self.menu.addSeparator()
        self.preview_action = self.menu.addAction("Camera Preview", self.preview_requested.emit)
        self.menu.addAction("Exit", self.exit_requested.emit)
        self.setContextMenu(self.menu)
        self.activated.connect(self.on_activated)

    def on_activated(self, reason):
        if reason == QSystemTrayIcon.ActivationReason.Trigger:
            self.menu.popup(QCursor.pos())

    def on_toggle(self, enabled):
        self.toggle.setText("Monitoring: On" if enabled else "Monitoring: Off")
        self.monitoring_requested.emit(enabled)

    def set_status(self, text):
        healthy = text == "camera started" or text.startswith("Face only")
        self.setIcon(self.normal_icon if healthy else self.disabled_icon)
        self.setToolTip(f"peeker\n{text}")
        self.status_action.setText(text)
