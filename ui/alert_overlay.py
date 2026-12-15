import ctypes
import sys
from PySide6.QtCore import Qt, Signal, QPropertyAnimation, QSequentialAnimationGroup, QEasingCurve
from PySide6.QtGui import QPainter, QPainterPath, QRegion
from PySide6.QtSvg import QSvgRenderer
from PySide6.QtWidgets import QWidget
import config


class AlertOverlay(QWidget):
    clicked = Signal()

    def __init__(self):
        super().__init__(None, Qt.WindowType.Tool | Qt.WindowType.FramelessWindowHint |
                         Qt.WindowType.WindowStaysOnTopHint | Qt.WindowType.WindowDoesNotAcceptFocus)
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating)
        self.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        self.setFixedSize(config.ALERT_SIZE, config.ALERT_SIZE)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        svg = config.resource_path("assets/alert_eye.svg").read_bytes()
        self.renderers = {level: QSvgRenderer(svg.replace(b"#edf2f7", color), self)
                          for level, color in ((1, b"#ffcc00"), (2, b"#ff3434"))}
        self.renderer = self.renderers[1]
        # Small almond-shaped window region: transparent corners pass clicks through.
        path = QPainterPath()
        s = config.ALERT_SIZE / 64
        path.moveTo(3*s, 32*s)
        path.cubicTo(18*s, 8*s, 46*s, 8*s, 61*s, 32*s)
        path.cubicTo(46*s, 56*s, 18*s, 56*s, 3*s, 32*s)
        self.setMask(QRegion(path.toFillPolygon().toPolygon()))
        self.fade = QPropertyAnimation(self, b"windowOpacity", self)
        self.fade.setDuration(config.ALERT_FADE_DURATION)
        self.fade.setEasingCurve(QEasingCurve.Type.InOutSine)
        self.fade.finished.connect(self.fade_finished)
        self.breath = QSequentialAnimationGroup(self)
        for a, b in ((config.ALERT_MAX_OPACITY, config.ALERT_MIN_OPACITY),
                     (config.ALERT_MIN_OPACITY, config.ALERT_MAX_OPACITY)):
            animation = QPropertyAnimation(self, b"windowOpacity")
            animation.setStartValue(a)
            animation.setEndValue(b)
            animation.setDuration(config.ALERT_ANIMATION_DURATION)
            animation.setEasingCurve(QEasingCurve.Type.InOutSine)
            self.breath.addAnimation(animation)
        self.breath.setLoopCount(-1)
        self.wanted = False

    def reposition(self):
        screen = self.screen() if self.windowHandle() is None else None
        from PySide6.QtGui import QGuiApplication
        screen = QGuiApplication.primaryScreen() or screen
        if screen:
            rect = screen.geometry()
            self.move(rect.x() + (rect.width() - self.width()) // 2, rect.y() + config.ALERT_TOP_MARGIN)

    def show_alert(self, level=2):
        if self.renderer != self.renderers[level]:
            self.renderer = self.renderers[level]
            self.update()
        if self.wanted:
            return
        self.wanted = True
        self.fade.stop()
        self.breath.stop()
        self.reposition()
        self.setWindowOpacity(0)
        self.show()
        if sys.platform == "win32":
            # SWP_NOACTIVATE, including when another application owns foreground.
            user32 = ctypes.windll.user32
            user32.SetWindowPos(ctypes.c_void_p(int(self.winId())), ctypes.c_void_p(-1),
                                0, 0, 0, 0, 0x0010 | 0x0001 | 0x0002)
        self.fade.setStartValue(0.)
        self.fade.setEndValue(config.ALERT_MAX_OPACITY)
        self.fade.start()

    def hide_alert(self, immediate=False):
        self.wanted = False
        self.breath.stop()
        self.fade.stop()
        if immediate:
            self.hide()
        elif self.isVisible():
            self.fade.setStartValue(self.windowOpacity())
            self.fade.setEndValue(0.)
            self.fade.start()

    def fade_finished(self):
        if self.wanted:
            self.breath.start()
        else:
            self.hide()

    def paintEvent(self, event):
        painter = QPainter(self)
        self.renderer.render(painter)

    def mousePressEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton and self.wanted:
            self.hide_alert()
            self.clicked.emit()
            event.accept()

    def nativeEvent(self, event_type, message):
        if sys.platform == "win32":
            from ctypes.wintypes import MSG
            msg = MSG.from_address(int(message))
            if msg.message == 0x0021:  # WM_MOUSEACTIVATE: MA_NOACTIVATE, keep click.
                return True, 3
        return super().nativeEvent(event_type, message)
