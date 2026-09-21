"""Euler angles from MediaPipe canonical-face -> camera transformation."""
from dataclasses import dataclass
import math
import numpy as np
import config


@dataclass(frozen=True)
class HeadPose:
    yaw: float
    pitch: float
    roll: float

    @property
    def looking_at_screen(self) -> bool:
        return abs(self.yaw) < config.MAX_YAW and abs(self.pitch) < config.MAX_PITCH


def from_matrix(matrix) -> HeadPose:
    rotation = np.asarray(matrix, dtype=float)[:3, :3]
    if rotation.shape != (3, 3) or not np.isfinite(rotation).all():
        return HeadPose(float("inf"), float("inf"), 0)
    # Strip scale / numerical shear before Rz(roll) Ry(yaw) Rx(pitch).
    u, _, vt = np.linalg.svd(rotation)
    r = u @ vt
    if np.linalg.det(r) < 0:
        u[:, -1] *= -1
        r = u @ vt
    horizontal = math.hypot(r[0, 0], r[1, 0])
    yaw = math.atan2(-r[2, 0], horizontal)
    pitch = math.atan2(r[2, 1], r[2, 2])
    roll = math.atan2(r[1, 0], r[0, 0])
    return HeadPose(*map(math.degrees, (yaw, pitch, roll)))
