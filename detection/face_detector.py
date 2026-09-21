import cv2
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision
import config
from detection.head_pose import from_matrix, HeadPose
from detection.risk_engine import Face


class FaceDetector:
    def __init__(self):
        options = vision.FaceLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=str(config.MODEL_PATH),
                                            delegate=python.BaseOptions.Delegate.CPU),
            running_mode=vision.RunningMode.VIDEO,
            num_faces=config.MAX_FACES,
            min_face_detection_confidence=config.MIN_DETECTION_CONFIDENCE,
            min_face_presence_confidence=config.MIN_PRESENCE_CONFIDENCE,
            min_tracking_confidence=config.MIN_TRACKING_CONFIDENCE,
            output_facial_transformation_matrixes=True,
            output_face_blendshapes=False,
        )
        self.model = vision.FaceLandmarker.create_from_options(options)
        self.last_timestamp = -1

    def detect(self, frame, now):
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        timestamp = max(self.last_timestamp + 1, int(now * 1000))
        self.last_timestamp = timestamp
        result = self.model.detect_for_video(image, timestamp)
        faces = []
        for i, landmarks in enumerate(result.face_landmarks):
            xs = [p.x for p in landmarks]
            ys = [p.y for p in landmarks]
            bbox = (max(0., min(xs)), max(0., min(ys)), min(1., max(xs)), min(1., max(ys)))
            pose = (from_matrix(result.facial_transformation_matrixes[i])
                    if i < len(result.facial_transformation_matrixes) else HeadPose(float('inf'), float('inf'), 0))
            faces.append(Face(bbox, pose))
        return faces

    def close(self):
        self.model.close()
