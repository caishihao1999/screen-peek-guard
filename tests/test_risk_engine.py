import unittest
from detection.risk_engine import Face, RiskEngine, State, owner_index
from detection.head_pose import HeadPose, from_matrix
import numpy as np

OWNER = Face((.3, .2, .7, .9), HeadPose(0, 0, 0))
WATCHER = Face((.72, .2, .94, .65), HeadPose(0, 0, 0))
AWAY = Face(WATCHER.bbox, HeadPose(50, 0, 0))


class Episodes(unittest.TestCase):
    def setUp(self):
        self.engine = RiskEngine()

    def feed(self, faces, start, count):
        for i in range(count):
            self.engine.update(faces, start + i * .1)

    def trigger(self):
        self.feed([OWNER, WATCHER], -1.1, 12)
        self.assertEqual(self.engine.state, State.RISK_ALERT)

    def test_requires_one_second(self):
        self.feed([OWNER, WATCHER], 0, 10)
        self.assertEqual(self.engine.state, State.PENDING_RISK)
        self.engine.update([OWNER, WATCHER], 1.0)
        self.assertEqual(self.engine.state, State.RISK_ALERT)

    def test_owner_and_away(self):
        self.assertEqual(owner_index([WATCHER, OWNER]), 1)
        self.feed([OWNER], 0, 10)
        self.assertEqual(self.engine.state, State.SAFE)
        self.feed([OWNER, AWAY], 1, 20)
        self.assertFalse(self.engine.alert_visible)

    def test_confirm_and_dismiss_for_30_seconds(self):
        self.trigger()
        self.engine.dismiss()
        self.feed([OWNER, WATCHER], .7, 301)
        self.assertEqual(self.engine.state, State.RISK_DISMISSED)
        self.assertFalse(self.engine.alert_visible)

    def test_new_episode(self):
        self.trigger()
        self.engine.dismiss()
        self.feed([OWNER], .7, 7)
        self.assertEqual(self.engine.state, State.SAFE)
        self.feed([OWNER, WATCHER], 1.4, 12)
        self.assertEqual(self.engine.state, State.RISK_ALERT)

    def test_unacknowledged_alert_clears_after_stable_safe(self):
        self.trigger()
        self.engine.update([], .7)
        self.assertTrue(self.engine.alert_visible)
        self.feed([], .8, 6)
        self.assertEqual(self.engine.state, State.SAFE)
        self.assertFalse(self.engine.alert_visible)

    def test_fast_passer(self):
        self.feed([OWNER, WATCHER], 0, 4)
        self.engine.update([OWNER], .4)
        self.assertEqual(self.engine.state, State.SAFE)

    def test_dropout_does_not_reset_dismissal(self):
        self.trigger()
        self.engine.dismiss()
        self.feed([OWNER], .7, 2)
        self.feed([OWNER, WATCHER], .9, 20)
        self.assertEqual(self.engine.state, State.RISK_DISMISSED)

    def test_pending_safe_keeps_alert_and_accepts_click(self):
        self.trigger()
        self.engine.update([OWNER], .7)
        self.assertEqual(self.engine.state, State.PENDING_SAFE)
        self.assertTrue(self.engine.alert_visible)
        self.engine.dismiss()
        self.engine.update([OWNER, WATCHER], .8)
        self.assertEqual(self.engine.state, State.RISK_DISMISSED)

    def test_looking_away_does_not_end_episode(self):
        self.trigger()
        self.engine.dismiss()
        self.feed([OWNER, AWAY], .7, 30)
        self.feed([OWNER, WATCHER], 3.7, 30)
        self.assertFalse(self.engine.alert_visible)

    def test_tiny_and_pose_threshold(self):
        for face in (Face((.8, .2, .84, .24), HeadPose(0, 0, 0)),
                     Face(WATCHER.bbox, HeadPose(35, 0, 0)),
                     Face(WATCHER.bbox, HeadPose(0, 25, 0))):
            self.engine.reset()
            self.feed([OWNER, face], 0, 12)
            self.assertEqual(self.engine.state, State.SAFE)

    def test_different_people_cannot_share_timer(self):
        other = Face((.03, .2, .25, .65), HeadPose(0, 0, 0))
        self.feed([OWNER, WATCHER], 0, 4)
        self.feed([OWNER, other], .4, 4)
        self.assertEqual(self.engine.state, State.PENDING_RISK)

    def test_camera_gap_is_not_safe_evidence(self):
        self.trigger()
        self.engine.dismiss()
        self.engine.update([OWNER], .7)
        self.engine.interrupt()
        self.engine.update([OWNER], 20)
        self.assertEqual(self.engine.state, State.PENDING_SAFE)
        self.engine.update([OWNER, WATCHER], 20.1)
        self.assertEqual(self.engine.state, State.RISK_DISMISSED)

    def test_long_sampling_gap_cannot_confirm_risk(self):
        self.engine.update([OWNER, WATCHER], 0)
        self.engine.update([OWNER, WATCHER], 2)
        self.assertEqual(self.engine.state, State.PENDING_RISK)

    def test_multiple_observers_and_order_swap(self):
        other = Face((.03, .2, .25, .65), HeadPose(0, 0, 0))
        for i in range(12):
            faces = [OWNER, WATCHER, other] if i % 2 else [other, OWNER, WATCHER]
            self.engine.update(faces, i * .1)
        self.assertEqual(self.engine.state, State.RISK_ALERT)

    def test_monitoring_reset(self):
        self.trigger()
        self.engine.dismiss()
        self.engine.reset()
        self.trigger()


class Pose(unittest.TestCase):
    def test_rotations(self):
        for pitch, yaw, roll in ((0, 0, 0), (20, 30, 10), (-20, -40, -10)):
            x, y, z = np.radians([pitch, yaw, roll])
            rx = np.array([[1, 0, 0], [0, np.cos(x), -np.sin(x)], [0, np.sin(x), np.cos(x)]])
            ry = np.array([[np.cos(y), 0, np.sin(y)], [0, 1, 0], [-np.sin(y), 0, np.cos(y)]])
            rz = np.array([[np.cos(z), -np.sin(z), 0], [np.sin(z), np.cos(z), 0], [0, 0, 1]])
            matrix = np.eye(4)
            matrix[:3, :3] = (rz @ ry @ rx) * 1.2
            result = from_matrix(matrix)
            self.assertAlmostEqual(result.yaw, yaw)
            self.assertAlmostEqual(result.pitch, pitch)
            self.assertAlmostEqual(result.roll, roll)


if __name__ == "__main__":
    unittest.main()
