"""Windows single-file entry point, including a camera-free packaging check."""
import logging
import sys
import time
import main


def self_test():
    import numpy as np
    from detection.face_detector import FaceDetector
    from ui.alert_overlay import AlertOverlay
    from ui.tray import Tray

    app = main.QApplication([])
    overlay = AlertOverlay()
    tray = Tray()
    if tray.icon().isNull() or not all(r.isValid() for r in overlay.renderers.values()):
        raise RuntimeError("Missing tray or alert assets")
    frame = np.zeros((360, 640, 3), dtype=np.uint8)
    detector = FaceDetector()
    try:
        detector.detect(frame, time.monotonic())
        if main.config.BODY_ENABLED:
            from detection.person import load_model, detect
            detect(load_model(), frame, .4)
    finally:
        detector.close()
    app.processEvents()


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        main.setup_logging()
        log = logging.getLogger("peeker")
        try:
            self_test()
        except Exception:
            log.exception("Portable self-test failed")
            sys.exit(1)
        log.info("Portable self-test passed: Qt, MediaPipe; body=%s", main.config.BODY_ENABLED)
    else:
        sys.exit(main.main())
