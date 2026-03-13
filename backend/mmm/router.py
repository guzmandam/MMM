from __future__ import annotations

from fastapi import APIRouter

from backend.mmm.config_phase.router import router as config_router
from backend.mmm.ingest.router import router as ingest_router
from backend.mmm.mapping.router import router as mapping_router
from backend.mmm.report.router import router as report_router
from backend.mmm.train.router import router as train_router


router = APIRouter(prefix="/projects")
router.include_router(ingest_router)
router.include_router(mapping_router)
router.include_router(config_router)
router.include_router(train_router)
router.include_router(report_router)
