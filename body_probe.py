"""Standalone local preview. Run with .venv/Scripts/python.exe body_probe.py --camera 1"""
import argparse
import time
import cv2
import numpy as np
from detection.person import load_model, detect

TITLE = "Peeker | Body test"


d