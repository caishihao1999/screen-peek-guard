import hashlib
from pathlib import Path
import sys

import cv2
import numpy as np

TOOLS = Path(__file__).resolve().parents[1] / ".tools"
SHA = "5c1693d60aa16efe327e134301005fb3f01d8aea2e45e00fe34ba347df691d4c"
SIZE = 416


def load_model():
    sys.path.insert(0, str(TOOLS / "probe"))
    import onnxruntime as ort
    for name in ("person.onnx", "yolo11n_416.onnx"):
        path = TOOLS / name
        if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == SHA:
            break
    else:
        raise ValueError("YOLO11n 416 missing or SHA-256 mismatch")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    return ort.InferenceSession(str(path), opts, providers=["CPUExecutionProvider"])


def decode(pred, w, h, scale, left, top, threshold):
    if pred.shape[:2] != (1, 84):
        raise ValueError(f"Unexpected YOLO output {pred.shape}")
    rows = pred[0].T
    boxes, scores = [], []
    for row in rows[rows[:, 4] >= threshold]:
        if row[4:].argmax() != 0:  # COCO person
            continue
        x, y, bw, bh = row[:4]
        x1 = max(0, round((x - bw / 2 - left) / scale))
        y1 = max(0, round((y - bh / 2 - top) / scale))
        x2 = min(w, round((x + bw / 2 - left) / scale))
        y2 = min(h, round((y + bh / 2 - top) / scale))
        if x2 > x1 and y2 > y1:
            boxes.append([x1, y1, x2-x1, y2-y1])
            scores.append(float(row[4]))
    return [(boxes[i], scores[i]) for i in cv2.dnn.NMSBoxes(boxes, scores, 0., .5)]


def detect(session, frame, threshold):
    h, w = frame.shape[:2]
    scale = SIZE / max(w, h)
    rw, rh = round(w * scale), round(h * scale)
    left, top = (SIZE-rw)//2, (SIZE-rh)//2
    image = np.full((SIZE, SIZE, 3), 114, np.uint8)
    image[top:top+rh, left:left+rw] = cv2.resize(frame, (rw, rh))
    blob = cv2.dnn.blobFromImage(image, 1/255., swapRB=True)
    pred = session.run(None, {session.get_inputs()[0].name: blob})[0]
    return decode(pred, w, h, scale, left, top, threshold)
