import unittest
from detection.dual import DualRisk, NEAR, LOOKING, CLEAR
from detection.risk_engine import Face
from detection.head_pose import HeadPose

ME = Face((.4,.3,.6,.55), HeadPose(0,0,0))
OTHER = Face((.05,.1,.19,.25), HeadPose(0,0,0))
BODY = (.25,.28,.75,1.)
LEFT = (0.,0.,.3,.88)
RIGHT = (.75,0.,1.,.88)


class DualTests(unittest.TestCase):
    def setUp(self):
        self.engine = DualRisk()

    def feed(self, start, stop, faces=(ME,), bodies=(BODY,LEFT)):
        for i in range(start,stop):
            if i % 4 == 0:
                self.engine.bodies(faces, bodies, i/10)
            level = self.engine.update(faces, i/10)
        return level

    def test_early_warning_then_red_even_after_click(self):
        self.assertEqual(self.feed(0,16), CLEAR)
        self.assertEqual(self.feed(16,20), NEAR)
        self.engine.dismiss()
        self.assertEqual(self.feed(20,25), CLEAR)
        self.assertEqual(self.feed(25,35,(ME,OTHER)), LOOKING)

    def test_turn_then_leave(self):
        self.assertEqual(self.feed(0,10,(ME,OTHER)), LOOKING)
        self.assertEqual(self.feed(10,23), NEAR)
        self.assertEqual(self.feed(23,36,bodies=(BODY,)), CLEAR)

    def test_alternating_people_and_gap(self):
        self.assertEqual(self.feed(0,12), CLEAR)
        self.assertEqual(self.feed(12,24,bodies=(BODY,RIGHT)), CLEAR)
        self.assertEqual(self.feed(42,52,bodies=(BODY,RIGHT)), CLEAR)

    def test_dismiss_and_rearm(self):
        self.feed(0,15,(ME,OTHER))
        self.engine.dismiss()
        self.assertEqual(self.feed(15,32,(ME,OTHER)), CLEAR)
        self.feed(32,48,bodies=(BODY,))
        self.assertEqual(self.feed(48,60,(ME,OTHER)), LOOKING)

    def test_solo_and_small_boxes(self):
        self.assertEqual(self.feed(0,40,bodies=(BODY,(0,0,.08,.1))), CLEAR)

    def test_no_body_model(self):
        self.assertEqual(self.feed(0,12,(ME,OTHER),()), LOOKING)
