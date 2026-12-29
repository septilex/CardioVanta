"""The pulse from the forehead's colour, worked out by webcam-pulse-detector's code. Nothing is logged or saved."""
from typing import Annotated

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field

from backend.app.services.webcam_pulse_detector import findFaceGetPulse

router = APIRouter()
Level = Annotated[float, Field(ge=0, le=255, allow_inf_nan=False)]
Seconds = Annotated[float, Field(ge=0, le=600, allow_inf_nan=False)]


class PulseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    times: list[Seconds] = Field(min_length=200, max_length=1500)  # 20 seconds at 12 to 75 pictures a second
    colours: list[tuple[Level, Level, Level]] = Field(min_length=200, max_length=1500)


class PulseResponse(BaseModel):
    bpm: float


@router.post("/pulse", response_model=PulseResponse)
def read_pulse(payload: PulseRequest, response: Response):
    response.headers["Cache-Control"] = "no-store"
    if len(payload.times) != len(payload.colours):
        raise HTTPException(status_code=422, detail="Every colour needs its time.")
    if any(b <= a for a, b in zip(payload.times, payload.times[1:])):
        raise HTTPException(status_code=422, detail="The times must go up.")
    processor = findFaceGetPulse(buffer_size=len(payload.times))
    for colours, time in zip(payload.colours, payload.times):
        processor.run(colours, time)
    if not processor.bpm:
        raise HTTPException(status_code=422, detail="No pulse could be worked out.")
    return PulseResponse(bpm=float(processor.bpm))
