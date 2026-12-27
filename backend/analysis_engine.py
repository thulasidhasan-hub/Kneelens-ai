import io
import json
import os
import numpy as np
import pydicom
from PIL import Image

try:
    import onnxruntime as ort
except ImportError:
    ort = None

# Research Reference Implant Catalogue (Stage 1 Prototype — Clinician Review Required)
IMPLANT_CATALOGUE = [
    {"family": "KneeLens-Ref TKA", "size": "Size 1 (XS)", "femur_mm": 28.0, "tibia_mm": 30.0},
    {"family": "KneeLens-Ref TKA", "size": "Size 2 (S)",  "femur_mm": 32.0, "tibia_mm": 34.0},
    {"family": "KneeLens-Ref TKA", "size": "Size 3 (M)",  "femur_mm": 35.0, "tibia_mm": 37.5},
    {"family": "KneeLens-Ref TKA", "size": "Size 4 (L)",  "femur_mm": 39.0, "tibia_mm": 41.5},
    {"family": "KneeLens-Ref TKA", "size": "Size 5 (XL)", "femur_mm": 43.0, "tibia_mm": 46.0},
]

ONNX_MODEL_PATH = os.path.join("weights", "kneelens_unet.onnx")
_ORT_SESSION = None


def _get_ort_session():
    global _ORT_SESSION
    if _ORT_SESSION is None and ort is not None and os.path.exists(ONNX_MODEL_PATH):
        _ORT_SESSION = ort.InferenceSession(ONNX_MODEL_PATH, providers=["CPUExecutionProvider"])
    return _ORT_SESSION


def _segment_masks(arr: np.ndarray):
    """
    Uses trained MONAI U-Net (ONNX) if weights/kneelens_unet.onnx exists;
    otherwise falls back to Stage 1 baseline segmentation.
    """
    h, w = arr.shape
    mid_x = w // 2
    session = _get_ort_session()

    if session is not None:
        arr_min, arr_max = arr.min(), arr.max()
        norm = ((arr - arr_min) / (arr_max - arr_min)) if arr_max > arr_min else arr
        resized = (
            np.array(
                Image.fromarray((norm * 255).astype(np.uint8)).resize((256, 256)),
                dtype=np.float32,
            )
            / 255.0
        )
        inp = resized[None, None, :, :]
        logits = session.run(None, {"input_mri": inp})[0][0]
        pred = np.argmax(logits, axis=0).astype(np.uint8)
        pred_full = np.array(Image.fromarray(pred).resize((w, h), resample=Image.NEAREST))

        femur_mask = pred_full == 1
        tibia_mask = pred_full == 2
        meniscus_mask = pred_full == 3

        medial_mask = meniscus_mask.copy()
        lateral_mask = meniscus_mask.copy()
        medial_mask[:, mid_x:] = False
        lateral_mask[:, :mid_x] = False
        return femur_mask, tibia_mask, medial_mask, lateral_mask

    # Fallback: Stage 1 baseline
    mid_y = h // 2
    bone_mask = arr > (arr.max() * 0.65)
    femur_mask = np.zeros_like(bone_mask)
    tibia_mask = np.zeros_like(bone_mask)
    femur_mask[:mid_y, :] = bone_mask[:mid_y, :]
    tibia_mask[mid_y:, :] = bone_mask[mid_y:, :]

    joint_band = np.zeros_like(bone_mask)
    joint_band[mid_y - 25 : mid_y + 25, :] = True
    meniscus_mask = joint_band & (arr > 50) & (arr < (arr.max() * 0.20))

    medial_mask = np.zeros_like(meniscus_mask)
    lateral_mask = np.zeros_like(meniscus_mask)
    medial_mask[:, :mid_x] = meniscus_mask[:, :mid_x]
    lateral_mask[:, mid_x:] = meniscus_mask[:, mid_x:]
    return femur_mask, tibia_mask, medial_mask, lateral_mask


def _span_mm(mask: np.ndarray, axis: int, spacing_mm: float) -> float:
    coords = np.where(mask)
    if len(coords[axis]) == 0:
        return 0.0
    pixels = int(coords[axis].max() - coords[axis].min() + 1)
    return round(pixels * spacing_mm, 2)


def run_knee_analysis(file_path: str):
    ds = pydicom.dcmread(file_path)
    if not hasattr(ds, "PixelSpacing") or len(ds.PixelSpacing) < 2:
        raise ValueError("Missing PixelSpacing metadata. Millimetre calculation blocked for safety.")

    ps_y = float(ds.PixelSpacing[0])
    ps_x = float(ds.PixelSpacing[1])
    arr = ds.pixel_array.astype(float)

    femur_mask, tibia_mask, medial_mask, lateral_mask = _segment_masks(arr)

    femur_width_mm = _span_mm(femur_mask, axis=1, spacing_mm=ps_x)
    tibia_width_mm = _span_mm(tibia_mask, axis=1, spacing_mm=ps_x)
    medial_meniscus_mm = _span_mm(medial_mask, axis=0, spacing_mm=ps_y)
    lateral_meniscus_mm = _span_mm(lateral_mask, axis=0, spacing_mm=ps_y)

    scored = []
    for item in IMPLANT_CATALOGUE:
        femur_diff = round(item["femur_mm"] - femur_width_mm, 2)
        tibia_diff = round(item["tibia_mm"] - tibia_width_mm, 2)
        total_err = round(abs(femur_diff) + abs(tibia_diff), 2)
        scored.append({
            "family": item["family"],
            "size": item["size"],
            "catalog_femur_mm": item["femur_mm"],
            "catalog_tibia_mm": item["tibia_mm"],
            "femur_delta_mm": femur_diff,
            "tibia_delta_mm": tibia_diff,
            "total_delta_mm": total_err,
        })
    scored.sort(key=lambda x: x["total_delta_mm"])
    top_candidates = scored[:3]

    engine_tag = "MONAI U-Net (ONNX)" if _get_ort_session() is not None else "Stage 1 Baseline"

    return {
        "medial_meniscus_mm": medial_meniscus_mm,
        "lateral_meniscus_mm": lateral_meniscus_mm,
        "femur_width_mm": femur_width_mm,
        "tibia_width_mm": tibia_width_mm,
        "implant_candidates": top_candidates,
        "implant_candidates_json": json.dumps(top_candidates),
        "quality_note": f"Engine: {engine_tag}. Geometry calibrated via DICOM PixelSpacing — requires clinician review.",
    }


def generate_overlay_png(file_path: str) -> bytes:
    ds = pydicom.dcmread(file_path)
    arr = ds.pixel_array.astype(float)
    arr_min, arr_max = arr.min(), arr.max()
    norm = ((arr - arr_min) / (arr_max - arr_min) * 255.0) if arr_max > arr_min else arr
    rgb = np.stack([norm, norm, norm], axis=-1).astype(np.uint8)

    femur_mask, tibia_mask, medial_mask, lateral_mask = _segment_masks(arr)

    rgb[femur_mask] = (rgb[femur_mask] * 0.55 + np.array([56, 189, 248]) * 0.45).astype(np.uint8)
    rgb[tibia_mask] = (rgb[tibia_mask] * 0.55 + np.array([52, 211, 153]) * 0.45).astype(np.uint8)
    rgb[medial_mask | lateral_mask] = np.array([251, 191, 36], dtype=np.uint8)

    img = Image.fromarray(rgb)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()