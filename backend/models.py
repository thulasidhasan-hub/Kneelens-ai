from sqlalchemy import Column, Integer, String, DateTime, Boolean, Float, ForeignKey, Text
from datetime import datetime, timezone
from database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    full_name = Column(String, nullable=False)
    role = Column(String, nullable=False)
    password_hash = Column(String, nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, nullable=False)
    role = Column(String, nullable=False)
    action = Column(String, nullable=False)
    resource = Column(String, nullable=False)
    details = Column(String, default="")
    timestamp = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class Patient(Base):
    __tablename__ = "patients"

    id = Column(Integer, primary_key=True, index=True)
    kneelens_id = Column(String, unique=True, index=True, nullable=False)
    hospital_ref_id = Column(String, index=True, nullable=True)
    age = Column(Integer, nullable=False)
    sex = Column(String, nullable=False)
    clinical_notes = Column(String, nullable=True)
    consent_given = Column(Boolean, default=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class ImagingStudy(Base):
    __tablename__ = "imaging_studies"

    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=False)
    filename = Column(String, nullable=False)
    file_path = Column(String, nullable=False)
    modality = Column(String, default="UNKNOWN")
    rows = Column(Integer, nullable=True)
    columns = Column(Integer, nullable=True)
    pixel_spacing_x = Column(Float, nullable=True)
    pixel_spacing_y = Column(Float, nullable=True)
    slice_thickness = Column(Float, nullable=True)
    calibration_valid = Column(Boolean, default=False)
    validation_note = Column(String, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class AnalysisResult(Base):
    __tablename__ = "analysis_results"

    id = Column(Integer, primary_key=True, index=True)
    study_id = Column(Integer, ForeignKey("imaging_studies.id"), nullable=False)
    model_version = Column(String, default="KneeLens-SegMeasure-v0.1-Prototype")
    medial_meniscus_mm = Column(Float, nullable=False)
    lateral_meniscus_mm = Column(Float, nullable=False)
    femur_width_mm = Column(Float, nullable=False)
    tibia_width_mm = Column(Float, nullable=False)
    implant_candidates_json = Column(Text, nullable=False)
    quality_note = Column(String, nullable=False)
    review_status = Column(String, default="Waiting for Doctor")
    reviewer_comments = Column(String, default="")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))