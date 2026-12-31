"""Checks that a running CardioVanta really does what it advertises, and fails when it does not.

Used three times: on a new version before visitors get it, on the public address afterwards (verify.yml), and on the
Docker images (docker-backend.yml, workspace-containers.yml). Every check is a real request with a known right answer.

    CARDIO_VANTA_AUDIT_URL    address to check (default: the public site)
    CARDIO_VANTA_AUDIT_PART   "api" checks a server without the website; default "all"
    VERCEL_AUTOMATION_BYPASS_SECRET   only for a version that Vercel shows to nobody but the project's owner

TLS is always verified (CV-10). Certificates are checked against certifi's public CA bundle, which is what a
Vercel deployment presents. To trust a private CA (for example a staging proxy), point
CARDIOVANTA_AUDIT_CA_BUNDLE at a PEM file containing that CA; it is used instead of the public bundle and must
exist and contain a certificate. There is no setting that turns verification off, and REQUESTS_CA_BUNDLE /
CURL_CA_BUNDLE from the environment are ignored because every request passes its bundle explicitly.
"""
import math
import os
import sys
from pathlib import Path

import certifi
import requests

CA_BUNDLE_ENV = "CARDIOVANTA_AUDIT_CA_BUNDLE"
TIMEOUT_SECONDS = 30
canonical_payload = {"age": 60.0, "sex": 1, "cp": 2, "trestbps": 130.0, "chol": 250.0, "fbs": 0, "restecg": 1, "thalach": 150.0,
                     "exang": 0, "oldpeak": 1.5, "slope": 1, "ca": 0, "thal": 2}


def ca_bundle() -> str:
    """The CA bundle every request verifies against. Never False."""
    custom = os.environ.get(CA_BUNDLE_ENV)
    if custom is None:
        return certifi.where()
    path = Path(custom.strip())
    if not custom.strip() or not path.is_file():
        raise SystemExit(f"{CA_BUNDLE_ENV} must name an existing PEM CA bundle; TLS verification cannot be disabled.")
    if b"-----BEGIN CERTIFICATE-----" not in path.read_bytes():
        raise SystemExit(f"{CA_BUNDLE_ENV} does not contain a PEM certificate.")
    return str(path)


def request(method: str, url: str, **kwargs) -> requests.Response:
    """One HTTP request with certificate and hostname verification against ca_bundle()."""
    if "verify" in kwargs:
        raise ValueError("verify is fixed by ca_bundle()")
    return requests.request(method, url, verify=ca_bundle(), timeout=TIMEOUT_SECONDS, **kwargs)


BEFORE_SCANS = ("age", "sex", "cp", "trestbps", "fbs", "restecg", "thalach", "exang", "oldpeak")
CANONICAL_PROBABILITY = 0.15214663614437252  # cardiovanta-lr13 1.1.1 for canonical_payload
PAGES = {
    "/": "CardioVanta", "/assessment": "Assessment", "/case": "Case Studio", "/explorer": "Heart Explorer", "/chat": "Maya",
    "/knowledge": "Knowledge", "/research": "Research", "/about": "CardioVanta",
}
FILES = ("/models/explorer/heart-anatomy-v3.glb", "/models/ecg/1.0.0/model.onnx", "/ecg/inferior.bin")
HEADERS = ("Content-Security-Policy", "Permissions-Policy", "X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy")


def pulse_payload(beats_a_minute: float) -> dict:
    """20 seconds of a forehead whose colour follows a heartbeat."""
    times = [i / 30 for i in range(600)]
    wave = [math.sin(2 * math.pi * beats_a_minute / 60 * t) for t in times]
    return {"times": times, "colours": [[120 + 0.4 * w, 90 + 0.8 * w, 80 + 0.2 * w] for w in wave]}


def website_checks(call):
    for page, text in PAGES.items():
        yield f"page {page}", lambda page=page, text=text: (r := call("GET", page)).status_code == 200 and text in r.text
    for file in FILES:
        yield f"file {file}", lambda file=file: (r := call("GET", file)).status_code == 200 and len(r.content) > 1000
    yield "security headers", lambda: all(h in call("GET", "/").headers for h in HEADERS)


def api_checks(call):
    def predict(change=None, drop=(), path="/api/v1/predict"):
        body = {k: v for k, v in {**canonical_payload, **(change or {})}.items() if k not in drop}
        return call("POST", path, json=body)

    def pulse():
        r = call("POST", "/api/v1/pulse", json=pulse_payload(72))
        return r.status_code == 200 and abs(r.json()["bpm"] - 72) < 3

    def before_scans():
        r = predict(drop=set(canonical_payload) - set(BEFORE_SCANS), path="/api/v1/predict/before-scans")
        return r.status_code == 200 and 0 < r.json()["probability"] < 1

    yield "health", lambda: call("GET", "/api/v1/health").json() == {"status": "ok", "service": "CardioVanta"}
    yield "estimate is the known one", lambda: abs(predict().json()["prediction"]["probability"] - CANONICAL_PROBABILITY) < 1e-9
    yield "estimate before scans", before_scans
    yield "pulse of 72 is found", pulse
    yield "unusual value only warns", lambda: (r := predict({"chol": 900})).status_code == 200 and r.json()["development_range_warning"]["features"] == ["chol"]
    yield "impossible value is refused", lambda: predict({"age": 150}).status_code == 422
    yield "unknown code is refused", lambda: predict({"sex": 3}).status_code == 422
    yield "missing value is refused", lambda: predict(drop=("age",)).status_code == 422
    yield "extra field is refused", lambda: predict({"extra_field": "bad"}).status_code == 422
    yield "broken JSON is refused", lambda: call("POST", "/api/v1/predict", data="not json", headers={"Content-Type": "application/json"}).status_code == 422
    yield "oversized request is refused", lambda: call("POST", "/api/v1/predict", data="x" * 10_000).status_code == 413
    yield "other websites get no access", lambda: "Access-Control-Allow-Origin" not in call(
        "OPTIONS", "/api/v1/predict", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"}).headers
    yield "no public API console", lambda: all(call("GET", p).status_code == 404 for p in ("/docs", "/redoc", "/api/v1/docs"))


def on_the_run_page(address: str, message: str) -> None:
    """GitHub shows such a line on the run's page, which can be read without signing in."""
    if os.environ.get("GITHUB_ACTIONS") == "true":
        print(f"::error title=Release check::{address}: {message}")


def main() -> int:
    base_url = (os.environ.get("CARDIO_VANTA_AUDIT_URL") or "https://cardio-vanta-prod.vercel.app").rstrip("/")
    secret = os.environ.get("VERCEL_AUTOMATION_BYPASS_SECRET")
    bypass = {"x-vercel-protection-bypass": secret} if secret else {}

    def call(method, path, headers=None, **kwargs):
        return request(method, base_url + path, headers={**bypass, **(headers or {})}, **kwargs)

    print(f"Checking {base_url}")
    first = call("GET", "/api/v1/health")
    if first.status_code in (401, 403) and not secret:
        print("FAIL  this version is behind Vercel's Deployment Protection. Add the project's automation bypass secret as the "
              "GitHub secret VERCEL_AUTOMATION_BYPASS_SECRET (docs/deployment.md), so that it can be checked.")
        on_the_run_page(base_url, f"behind Vercel's Deployment Protection (status {first.status_code}); needs VERCEL_AUTOMATION_BYPASS_SECRET")
        return 1
    checks = list(api_checks(call))
    if os.environ.get("CARDIO_VANTA_AUDIT_PART", "all") != "api":
        checks += website_checks(call)
    failed = 0
    wrong = []
    for name, check in checks:
        try:
            right, why = bool(check()), "wrong answer"
        except (requests.RequestException, KeyError, ValueError, TypeError) as error:
            right, why = False, type(error).__name__
        failed += not right
        wrong += [] if right else [f"{name} ({why})"]
        print("ok   " if right else "FAIL ", name, "" if right else f"({why})")
    print(f"{len(checks) - failed} of {len(checks)} checks passed.")
    if failed:
        on_the_run_page(base_url, f"{failed} failed, first answer {first.status_code}: " + ", ".join(wrong))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
