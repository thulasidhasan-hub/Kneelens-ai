# KneeLens AI — Orthopedic Imaging & Surgical Planning Platform

**KneeLens AI** is a Stage 1 research prototype for knee MRI DICOM analysis, automated anatomical segmentation, calibrated millimetre measurement, reference implant sizing, interactive 3D visualization, and OA cohort analytics.

> **Clinical & Regulatory Disclaimer:** Stage 1 Research Prototype. Not cleared for autonomous clinical diagnosis or surgical execution. All AI-generated measurements and implant candidates require qualified clinician review and sign-off.

---

## Core Modules

1. **Role-Based Access Control (RBAC) & Audit Trail:** 5 clinical roles (`Super Admin`, `Orthopaedic Doctor`, `Radiologist`, `Technician`, `Researcher`) with full action logging.
2. **Pseudonymous Patient Management:** Generates pseudonymous `KL-XXXXXXXX` IDs; hides hospital reference IDs from research roles.
3. **DICOM Ingestion & Geometry Validation:** Parses `.dcm` files via `pydicom` and enforces `PixelSpacing` verification before enabling millimetre calculations.
4. **AI Segmentation & Measurement Engine:** Runs a MONAI U-Net model exported to ONNX (`weights/kneelens_unet.onnx`) via lightweight `onnxruntime` CPU inference to segment Femur, Tibia, and Meniscus.
5. **Implant Sizing & Clinician Review:** Matches calibrated femur/tibia widths against a reference TKA catalogue, supports Approve/Reject workflows, and exports structured PDF clinical reports (`ReportLab`).
6. **Interactive 3D Knee Workspace:** Real-time 360° `Three.js` viewer scaled to patient DICOM measurements with Femur, Tibia, Meniscus, and Implant Overlay toggles.
7. **OA Research Analytics Dashboard:** Cohort-level KPIs, mean anatomical measurements, age/sex/implant distributions, and pseudonymous CSV export.

---

## Tech Stack

- **Frontend:** Next.js (App Router, TypeScript), Tailwind CSS, Three.js
- **Backend:** FastAPI, SQLAlchemy, SQLite (local) / PostgreSQL (Docker), pydicom, ReportLab
- **AI Pipeline:** PyTorch + MONAI (trained on Google Colab T4 GPU) → ONNX Runtime (local CPU)
- **Production Infrastructure:** Docker Compose (PostgreSQL, Redis, MinIO)

---

## Local Development Setup

### 1. Backend (FastAPI)
```bash
cd backend
python -m venv venv
.\venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload