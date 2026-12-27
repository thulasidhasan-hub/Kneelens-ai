from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

# Local-la SQLite; production-la PostgreSQL URL inga change pannikalam
DATABASE_URL = "sqlite:///./kneelens.db"

engine = create_engine(
    DATABASE_URL, connect_args={"check_same_thread": False}
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()