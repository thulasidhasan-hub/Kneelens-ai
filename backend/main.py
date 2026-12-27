from fastapi import FastAPI, Depends, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import List, Optional
import uuid
import os
import io
import json
import pydicom
import numpy as np
from PIL import Image
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

import models
from database import engine, get_db, SessionLocal
from analysis_engine import run_knee_analysis, generate_overlay_png
from auth import (
    verify_password,
    create_token,
    get_current_user,
    require_roles,
    log_audit,
    seed_default_users,
)

models.Base.metadata.create_all(bind=engine)

# Seed default RBAC users on startup
with SessionLocal() as _db:
    seed_default_users(_db)

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

app = FastAPI(
    title="KneeLens AI Backend",
    description="AI-Powered Knee Imaging & Surgical Planning Support Platform (Stage 1)",
    version="0.5.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://thulasidhasan-hub.github.io",
        "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Schemas ---
class LoginRequest(BaseModel):
    username: str
    password: str

class PatientCreate(BaseModel):
    hospital_ref_id: Optional[str] = None
    age: int
    sex: str
    clinical_notes: Optional[str] = ""
    consent_given: bool = True

class PatientResponse(PatientCreate):
    id: int
    kneelens_id: str

    class Config:
        from_attributes = True

class StudyResponse(BaseModel):
    id: int
    patient_id: int
    filename: str
    modality: str
    rows: Optional[int]
    columns: Optional[int]
    pixel_spacing_x: Optional[float]
    pixel_spacing_y: Optional[float]
    slice_thickness: Optional[float]
    calibration_valid: bool
    validation_note: Optional[str]

    class Config:
        from_attributes = True

class ReviewRequest(BaseModel):
    review_status: str
    reviewer_comments: Optional[str] = ""

class AnalysisResponse(BaseModel):
    id: int
    study_id: int
    model_version: str
    medial_meniscus_mm: float
    lateral_meniscus_mm: float
    femur_width_mm: float
    tibia_width_mm: float
    implant_candidates: list
    quality_note: str
    review_status: str
    reviewer_comments: str

# --- Health & Auth ---
@app.get("/")
def health_check():
    return {"status": "running", "platform": "KneeLens AI", "stage": "Stage 1 + RBAC + Analytics"}

@app.post("/api/auth/login")
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.username == body.username).first()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    token = create_token(user)
    log_audit(db, user, "LOGIN", "Auth", f"{user.full_name} signed in")
    return {
        "access_token": token,
        "user": {
            "username": user.username,
            "full_name": user.full_name,
            "role": user.role,
        },
    }

@app.get("/api/audit-logs")
def get_audit_logs(
    user: models.User = Depends(require_roles(["Super Admin", "Orthopaedic Doctor"])),
    db: Session = Depends(get_db),
):
    logs = db.query(models.AuditLog).order_by(models.AuditLog.id.desc()).limit(50).all()
    return [
        {
            "id": l.id,
            "username": l.username,
            "role": l.role,
            "action": l.action,
            "resource": l.resource,
            "details": l.details,
            "timestamp": l.timestamp.isoformat(),
        }
        for l in logs
    ]

# --- Patients ---
@app.post("/api/patients", response_model=PatientResponse)
def create_patient(
    patient: PatientCreate,
    user: models.User = Depends(require_roles(["Super Admin", "Technician", "Orthopaedic Doctor"])),
    db: Session = Depends(get_db),
):
    generated_id = f"KL-{uuid.uuid4().hex[:8].upper()}"
    db_patient = models.Patient(
        kneelens_id=generated_id,
        hospital_ref_id=patient.hospital_ref_id,
        age=patient.age,
        sex=patient.sex,
        clinical_notes=patient.clinical_notes,
        consent_given=patient.consent_given,
    )
    db.add(db_patient)
    db.commit()
    db.refresh(db_patient)
    log_audit(db, user, "CREATE_PATIENT", generated_id, f"Age {patient.age}, {patient.sex}")
    return db_patient

@app.get("/api/patients", response_model=List[PatientResponse])
def list_patients(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    patients = db.query(models.Patient).order_by(models.Patient.id.desc()).all()
    if user.role == "Researcher":
        for p in patients:
            p.hospital_ref_id = None
    return patients

# --- Imaging ---
@app.post("/api/patients/{patient_id}/upload-dicom", response_model=StudyResponse)
async def upload_dicom(
    patient_id: int,
    file: UploadFile = File(...),
    user: models.User = Depends(require_roles(["Super Admin", "Technician", "Radiologist", "Orthopaedic Doctor"])),
    db: Session = Depends(get_db),
):
    patient = db.query(models.Patient).filter(models.Patient.id == patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    if not file.filename.lower().endswith(".dcm"):
        raise HTTPException(status_code=400, detail="Only .dcm (DICOM) files are supported.")

    saved_name = f"{uuid.uuid4().hex}_{file.filename}"
    file_path = os.path.join(UPLOAD_DIR, saved_name)
    content = await file.read()
    with open(file_path, "wb") as f:
        f.write(content)

    try:
        ds = pydicom.dcmread(file_path)
    except Exception:
        os.remove(file_path)
        raise HTTPException(status_code=400, detail="Invalid or corrupted DICOM file.")

    modality = str(getattr(ds, "Modality", "UNKNOWN"))
    rows = int(getattr(ds, "Rows", 0)) or None
    cols = int(getattr(ds, "Columns", 0)) or None

    ps_x, ps_y = None, None
    calibration_valid = False
    note = "Missing PixelSpacing: millimetre measurements disabled."
    if hasattr(ds, "PixelSpacing") and len(ds.PixelSpacing) >= 2:
        ps_x = float(ds.PixelSpacing[0])
        ps_y = float(ds.PixelSpacing[1])
        calibration_valid = True
        note = "Valid DICOM geometry & pixel spacing verified."

    slice_thickness = None
    if hasattr(ds, "SliceThickness"):
        try:
            slice_thickness = float(ds.SliceThickness)
        except Exception:
            slice_thickness = None

    study = models.ImagingStudy(
        patient_id=patient_id,
        filename=file.filename,
        file_path=file_path,
        modality=modality,
        rows=rows,
        columns=cols,
        pixel_spacing_x=ps_x,
        pixel_spacing_y=ps_y,
        slice_thickness=slice_thickness,
        calibration_valid=calibration_valid,
        validation_note=note,
    )
    db.add(study)
    db.commit()
    db.refresh(study)
    log_audit(db, user, "UPLOAD_DICOM", patient.kneelens_id, f"File: {file.filename} ({modality})")
    return study

@app.get("/api/patients/{patient_id}/studies", response_model=List[StudyResponse])
def list_studies(
    patient_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(models.ImagingStudy)
        .filter(models.ImagingStudy.patient_id == patient_id)
        .order_by(models.ImagingStudy.id.desc())
        .all()
    )

@app.get("/api/studies/{study_id}/preview")
def get_study_preview(study_id: int, db: Session = Depends(get_db)):
    study = db.query(models.ImagingStudy).filter(models.ImagingStudy.id == study_id).first()
    if not study or not os.path.exists(study.file_path):
        raise HTTPException(status_code=404, detail="Study file not found")

    ds = pydicom.dcmread(study.file_path)
    arr = ds.pixel_array.astype(float)
    arr_min, arr_max = arr.min(), arr.max()
    if arr_max > arr_min:
        arr = (arr - arr_min) / (arr_max - arr_min) * 255.0
    img = Image.fromarray(arr.astype(np.uint8))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png")

@app.get("/api/studies/{study_id}/overlay")
def get_study_overlay(study_id: int, db: Session = Depends(get_db)):
    study = db.query(models.ImagingStudy).filter(models.ImagingStudy.id == study_id).first()
    if not study or not os.path.exists(study.file_path):
        raise HTTPException(status_code=404, detail="Study file not found")
    return Response(content=generate_overlay_png(study.file_path), media_type="image/png")

# --- AI Analysis & Review ---
def _serialize_analysis(a: models.AnalysisResult) -> AnalysisResponse:
    return AnalysisResponse(
        id=a.id,
        study_id=a.study_id,
        model_version=a.model_version,
        medial_meniscus_mm=a.medial_meniscus_mm,
        lateral_meniscus_mm=a.lateral_meniscus_mm,
        femur_width_mm=a.femur_width_mm,
        tibia_width_mm=a.tibia_width_mm,
        implant_candidates=json.loads(a.implant_candidates_json),
        quality_note=a.quality_note,
        review_status=a.review_status,
        reviewer_comments=a.reviewer_comments or "",
    )

@app.post("/api/studies/{study_id}/analyze", response_model=AnalysisResponse)
def analyze_study(
    study_id: int,
    user: models.User = Depends(require_roles(["Super Admin", "Orthopaedic Doctor", "Radiologist"])),
    db: Session = Depends(get_db),
):
    study = db.query(models.ImagingStudy).filter(models.ImagingStudy.id == study_id).first()
    if not study:
        raise HTTPException(status_code=404, detail="Study not found")
    if not study.calibration_valid:
        raise HTTPException(status_code=400, detail="Cannot measure mm: DICOM PixelSpacing is missing.")

    result = run_knee_analysis(study.file_path)
    record = models.AnalysisResult(
        study_id=study_id,
        medial_meniscus_mm=result["medial_meniscus_mm"],
        lateral_meniscus_mm=result["lateral_meniscus_mm"],
        femur_width_mm=result["femur_width_mm"],
        tibia_width_mm=result["tibia_width_mm"],
        implant_candidates_json=result["implant_candidates_json"],
        quality_note=result["quality_note"],
        review_status="Waiting for Doctor",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    log_audit(db, user, "RUN_AI_ANALYSIS", f"Study #{study_id}", f"Femur {record.femur_width_mm}mm, Tibia {record.tibia_width_mm}mm")
    return _serialize_analysis(record)

@app.get("/api/studies/{study_id}/analysis", response_model=Optional[AnalysisResponse])
def get_latest_analysis(
    study_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    record = (
        db.query(models.AnalysisResult)
        .filter(models.AnalysisResult.study_id == study_id)
        .order_by(models.AnalysisResult.id.desc())
        .first()
    )
    return _serialize_analysis(record) if record else None

@app.post("/api/analyses/{analysis_id}/review", response_model=AnalysisResponse)
def review_analysis(
    analysis_id: int,
    body: ReviewRequest,
    user: models.User = Depends(require_roles(["Super Admin", "Orthopaedic Doctor"])),
    db: Session = Depends(get_db),
):
    record = db.query(models.AnalysisResult).filter(models.AnalysisResult.id == analysis_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Analysis not found")
    record.review_status = body.review_status
    record.reviewer_comments = body.reviewer_comments or ""
    db.commit()
    db.refresh(record)
    log_audit(db, user, f"CLINICIAN_{body.review_status.upper()}", f"Analysis #{analysis_id}", body.reviewer_comments or "")
    return _serialize_analysis(record)

@app.get("/api/analyses/{analysis_id}/report.pdf")
def download_pdf_report(analysis_id: int, db: Session = Depends(get_db)):
    record = db.query(models.AnalysisResult).filter(models.AnalysisResult.id == analysis_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Analysis not found")
    study = db.query(models.ImagingStudy).filter(models.ImagingStudy.id == record.study_id).first()
    patient = db.query(models.Patient).filter(models.Patient.id == study.patient_id).first()

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    w, h = A4
    y = h - 50

    c.setFont("Helvetica-Bold", 16)
    c.drawString(50, y, "KneeLens AI - Anatomical & Implant Planning Report")
    y -= 20
    c.setFont("Helvetica", 9)
    c.drawString(50, y, "Stage 1 Research Prototype | Not for Autonomous Clinical Diagnosis")
    y -= 25

    c.setFont("Helvetica-Bold", 11)
    c.drawString(50, y, f"Report ID: KL-RPT-{record.id}    |    Patient ID: {patient.kneelens_id}")
    y -= 16
    c.setFont("Helvetica", 10)
    c.drawString(50, y, f"Age: {patient.age}   |   Sex: {patient.sex}   |   Study: {study.filename} ({study.modality})")
    y -= 16
    c.drawString(50, y, f"Model Version: {record.model_version}")
    y -= 25

    c.setFont("Helvetica-Bold", 12)
    c.drawString(50, y, "1. AI Anatomical Measurements (Calibrated via DICOM PixelSpacing)")
    y -= 18
    c.setFont("Helvetica", 10)
    c.drawString(60, y, f"- Medial Meniscus Thickness:  {record.medial_meniscus_mm} mm")
    y -= 15
    c.drawString(60, y, f"- Lateral Meniscus Thickness: {record.lateral_meniscus_mm} mm")
    y -= 15
    c.drawString(60, y, f"- Femoral Condyle Width:      {record.femur_width_mm} mm")
    y -= 15
    c.drawString(60, y, f"- Tibial Plateau Width:       {record.tibia_width_mm} mm")
    y -= 25

    c.setFont("Helvetica-Bold", 12)
    c.drawString(50, y, "2. Candidate Implant Sizing Comparison (Reference Catalogue)")
    y -= 18
    c.setFont("Helvetica", 10)
    for idx, cand in enumerate(json.loads(record.implant_candidates_json), start=1):
        c.drawString(
            60,
            y,
            f"#{idx} {cand['family']} - {cand['size']} | Femur Diff: {cand['femur_delta_mm']} mm | Tibia Diff: {cand['tibia_delta_mm']} mm",
        )
        y -= 15

    y -= 15
    c.setFont("Helvetica-Bold", 12)
    c.drawString(50, y, "3. Clinician Review & Governance")
    y -= 18
    c.setFont("Helvetica", 10)
    c.drawString(60, y, f"Review Status: {record.review_status}")
    y -= 15
    c.drawString(60, y, f"Reviewer Comments: {record.reviewer_comments or 'None'}")
    y -= 20
    c.setFont("Helvetica-Oblique", 9)
    c.drawString(50, y, f"Quality Note: {record.quality_note}")

    c.showPage()
    c.save()
    return Response(
        content=buf.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=KneeLens_Report_{patient.kneelens_id}.pdf"},
    )

# --- OA Research Analytics ---
@app.get("/api/analytics/summary")
def get_analytics_summary(
    user: models.User = Depends(
        require_roles(["Super Admin", "Orthopaedic Doctor", "Radiologist", "Researcher"])
    ),
    db: Session = Depends(get_db),
):
    patients = db.query(models.Patient).all()
    studies = db.query(models.ImagingStudy).all()
    analyses = db.query(models.AnalysisResult).all()

    total_patients = len(patients)
    total_studies = len(studies)
    total_analyses = len(analyses)
    approved_count = sum(1 for a in analyses if a.review_status == "Approved")

    sex_dist = {"Male": 0, "Female": 0, "Other": 0}
    age_dist = {"<30": 0, "30-45": 0, "46-60": 0, "60+": 0}
    for p in patients:
        sex_dist[p.sex] = sex_dist.get(p.sex, 0) + 1
        if p.age < 30:
            age_dist["<30"] += 1
        elif p.age <= 45:
            age_dist["30-45"] += 1
        elif p.age <= 60:
            age_dist["46-60"] += 1
        else:
            age_dist["60+"] += 1

    avg_medial = round(sum(a.medial_meniscus_mm for a in analyses) / total_analyses, 2) if total_analyses else 0.0
    avg_lateral = round(sum(a.lateral_meniscus_mm for a in analyses) / total_analyses, 2) if total_analyses else 0.0
    avg_femur = round(sum(a.femur_width_mm for a in analyses) / total_analyses, 2) if total_analyses else 0.0
    avg_tibia = round(sum(a.tibia_width_mm for a in analyses) / total_analyses, 2) if total_analyses else 0.0

    implant_dist = {}
    cohort_rows = []
    study_map = {s.id: s for s in studies}
    patient_map = {p.id: p for p in patients}

    for a in analyses:
        cands = json.loads(a.implant_candidates_json)
        top_size = cands[0]["size"] if cands else "N/A"
        implant_dist[top_size] = implant_dist.get(top_size, 0) + 1

        st = study_map.get(a.study_id)
        pt = patient_map.get(st.patient_id) if st else None
        cohort_rows.append({
            "kneelens_id": pt.kneelens_id if pt else "Unknown",
            "age": pt.age if pt else 0,
            "sex": pt.sex if pt else "Unknown",
            "medial_meniscus_mm": a.medial_meniscus_mm,
            "lateral_meniscus_mm": a.lateral_meniscus_mm,
            "femur_width_mm": a.femur_width_mm,
            "tibia_width_mm": a.tibia_width_mm,
            "recommended_implant": top_size,
            "review_status": a.review_status,
        })

    return {
        "totals": {
            "patients": total_patients,
            "studies": total_studies,
            "analyses": total_analyses,
            "approved": approved_count,
        },
        "averages": {
            "medial_meniscus_mm": avg_medial,
            "lateral_meniscus_mm": avg_lateral,
            "femur_width_mm": avg_femur,
            "tibia_width_mm": avg_tibia,
        },
        "sex_distribution": sex_dist,
        "age_distribution": age_dist,
        "implant_distribution": implant_dist,
        "cohort_rows": cohort_rows,
    }