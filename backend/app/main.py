"""
NivaranIQ FastAPI Reference Server (for Supabase PostgreSQL + Python Deployment)
Note: The live AI Studio preview runs via Express + SQLite in server.ts on port 3000.
"""
import os
from typing import Optional
import jwt
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from sqlalchemy import create_engine, text

DATABASE_URL = os.getenv("DATABASE_URL", "")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")
ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv("CORS_ALLOWED_ORIGINS", "http://localhost:3000").split(",")
    if o.strip()
]

limiter = Limiter(key_func=get_remote_address)
app = FastAPI(title="NivaranIQ API", version="1.0.0")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

bearer_scheme = HTTPBearer()
engine = create_engine(DATABASE_URL, pool_pre_ping=True) if DATABASE_URL else None


class AuthContext(BaseModel):
    user_id: str
    email: str
    role: str
    department_id: Optional[int] = None


def verify_supabase_jwt(
    creds: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> AuthContext:
    if not SUPABASE_JWT_SECRET:
        raise HTTPException(status_code=500, detail="SUPABASE_JWT_SECRET is not configured.")
    try:
        payload = jwt.decode(
            creds.credentials,
            SUPABASE_JWT_SECRET,
            algorithms=["HS256"],
            audience="authenticated",
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Supabase JWT.",
        )

    user_id = payload.get("sub")
    if not user_id or not engine:
        raise HTTPException(status_code=401, detail="Invalid token context.")

    with engine.connect() as conn:
        row = conn.execute(
            text("SELECT id::text, email, role, department_id FROM public.profiles WHERE id = :uid"),
            {"uid": user_id},
        ).mappings().first()

    if not row:
        raise HTTPException(status_code=403, detail="User profile not found.")

    return AuthContext(
        user_id=row["id"],
        email=row["email"],
        role=row["role"],
        department_id=row["department_id"],
    )


class ComplaintCreate(BaseModel):
    category: str = Field(..., min_length=3, max_length=60)
    title: str = Field(..., min_length=5, max_length=140)
    description: str = Field(..., min_length=10, max_length=1200)
    ward_id: int = Field(..., gt=0)
    location_detail: str = Field(..., min_length=4, max_length=200)
    priority: str = Field(default="medium", pattern="^(low|medium|high|critical)$")


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "NivaranIQ FastAPI"}


@app.get("/api/complaints")
@limiter.limit("60/minute")
def list_complaints(request: Request, user: AuthContext = Depends(verify_supabase_jwt)):
    if not engine:
        raise HTTPException(status_code=503, detail="DATABASE_URL not configured.")

    with engine.connect() as conn:
        if user.role == "citizen":
            rows = conn.execute(
                text("SELECT * FROM public.complaints WHERE citizen_id = :uid ORDER BY created_at DESC LIMIT 100"),
                {"uid": user.user_id},
            ).mappings().all()
        elif user.role == "engineer" and user.department_id:
            rows = conn.execute(
                text("SELECT * FROM public.complaints WHERE department_id = :did ORDER BY created_at DESC LIMIT 100"),
                {"did": user.department_id},
            ).mappings().all()
        else:
            rows = conn.execute(
                text("SELECT * FROM public.complaints ORDER BY created_at DESC LIMIT 100")
            ).mappings().all()

    return {"complaints": [dict(r) for r in rows]}
