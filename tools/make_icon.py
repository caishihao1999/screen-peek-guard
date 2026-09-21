from pathlib import Path
from PySide6.QtWidgets import QApplication
from PySide6.QtGui import QIcon

if __name__ == "__main__":
    app = QApplication([])
    assets = Path(__file__).resolve().parents[1] / "assets"
    if not QIcon(str(assets / "tray_eye.svg")).pixmap(64, 64).save(str(assets / "peeker.ico"), "ICO"):
        raise RuntimeError("Could not create application icon")
