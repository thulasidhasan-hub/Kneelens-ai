import base64
import hashlib
import hmac
import json
import time
from typing import List
from fastapi import Depends, HTTPException, Header
from sqlalchemy.orm import Session

import models
from database import get_db

SECRET_KEY = "kneelens-stage1-local-secret-change-in-prod"
TOKEN_EXPIRE_SECONDS = 60 * 60 * 12  # 12 hours

def hash_password(password: str) -> str:
    salt = b"kneelens_salt_v1"
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 100_000)
    return dk.hex()

def verify_password(password: str, stored_hash: str) -> bool:
    return hmac.compare_digest(hash_password(password), stored_hash)

def create_token(user: models.User) -> str:
    payload = {
        "sub": user.username,
        "role": user.role,
        "name": user.full_name,
        "exp": int(time.time()) + TOKEN_EXPIRE_SECONDS,
    }
    raw = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode()
    sig = hmac.new(SECRET_KEY.encode(), raw.encode(), hashlib.sha256).hexdigest()
    return f"{raw}.{sig}"

def decode_token(token: str) -> dict:
    try:
        raw, sig = token.split(".")
        expected = hmac.new(SECRET_KEY.encode(), raw.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            raise ValueError("Invalid signature")
        payload = json.loads(base64.urlsafe_b64decode(raw.encode()).decode())
        if payload.get("exp", 0) < int(time.time()):
            raise ValueError("Token expired")
        return payload
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired session token")

def get_current_user(
    authorization: str = Header(default=""),
    db: Session = Depends(get_db),
) -> models.User:
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = authorization.replace("Bearer ", "", 1).strip()
    payload = decode_token(token)
    user = db.query(models.User).filter(models.User.username == payload["sub"]).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not active")
    return user

def require_roles(allowed_roles: List[str]):
    def checker(user: models.User = Depends(get_current_user)):
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail=f"Access denied for role '{user.role}'. Required: {', '.join(allowed_roles)}",
            )
        return user
    return checker

def log_audit(db: Session, user: models.User, action: str, resource: str, details: str = ""):
    entry = models.AuditLog(
        username=user.username,
        role=user.role,
        action=action,
        resource=resource,
        details=details,
    )
    db.add(entry)
    db.commit()

def seed_default_users(db: Session):
    defaults = [
        ("admin", "System Admin", "Super Admin", "admin123"),
        ("doctor", "Dr. Karthik (Ortho)", "Orthopaedic Doctor", "doctor123"),
        ("radiologist", "Dr. Priya (Radiology)", "Radiologist", "radio123"),
        ("technician", "Arun (MRI Tech)", "Technician", "tech123"),
        ("researcher", "Meena (OA Research)", "Researcher", "research123"),
    ]
    for username, full_name, role, pwd in defaults:
        if not db.query(models.User).filter(models.User.username == username).first():
            db.add(
                models.User(
                    username=username,
                    full_name=full_name,
                    role=role,
                    password_hash=hash_password(pwd),
                )
            )
    db.commit()