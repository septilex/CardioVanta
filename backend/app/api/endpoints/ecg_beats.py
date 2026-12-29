"""The heartbeats of an ECG, found by HeartPy's code. Nothing is logged or saved."""
import warnings
from typing import Annotated, Literal

import numpy as np
from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field

from backend.app.services.heartpy_beats import read_ecg

router = APIRouter()
Lead = Annotated[list[Annotated[int, Field(ge=-32768, le=32767)]], Field(min_length=1000, max_length=1000)]


class EcgBeatsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    hz: Literal[100]
    leads: list[Lead] = Field(min_length=12, max_length=12)


class EcgBeatsResponse(BaseModel):
    """Both empty when the leads do not agree."""
    rate: float | None
    at: list[float]


@router.post("/ecg/beats", response_model=EcgBeatsResponse)
def ecg_beats(payload: EcgBeatsRequest, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with np.errstate(all="ignore"), warnings.catch_warnings():
        warnings.simplefilter("ignore")
        found = read_ecg(payload.leads, payload.hz)
    return EcgBeatsResponse(rate=found[0], at=found[1]) if found else EcgBeatsResponse(rate=None, at=[])
