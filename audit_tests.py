"""Post-deployment smoke checks against a deployed CardioVanta URL (verify-production job).

TLS is always verified (CV-10). Certificates are checked against certifi's public CA bundle, which is what a
Vercel deployment presents. To trust a private CA (for example a staging proxy), point
CARDIOVANTA_AUDIT_CA_BUNDLE at a PEM file containing that CA; it is used instead of the public bundle and must
exist and contain a certificate. There is no setting that turns verification off, and REQUESTS_CA_BUNDLE /
CURL_CA_BUNDLE from the environment are ignored because every request passes its bundle explicitly.
"""
import os
import time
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


def print_header(title):
    print("\n==================================================\n" + title + "\n==================================================")


def main() -> None:
    base_url = os.environ.get("CARDIO_VANTA_AUDIT_URL", "https://cardio-vanta-prod.vercel.app").rstrip("/")

    print_header("1. FRONTEND CHECKS")
    for route in ["/", "/assessment"]:
        start = time.time()
        resp = request("GET", f"{base_url}{route}")
        print(f"GET {route} -> {resp.status_code} ({((time.time() - start)*1000):.1f}ms)")

    print_header("2. BACKEND API CHECKS")
    resp = request("GET", f"{base_url}/api/v1/health")
    print(f"GET /api/v1/health -> {resp.status_code} | Body: {resp.text}")

    predict_resp = request("POST", f"{base_url}/api/v1/predict", json=canonical_payload)
    print(f"POST /api/v1/predict (Warm) -> {predict_resp.status_code} | Body: {predict_resp.text}")

    resp = request("POST", f"{base_url}/api/v1/predict", data="not json", headers={"Content-Type": "application/json"})
    print(f"Malformed JSON -> {resp.status_code} | Body: {resp.text}")

    p2 = canonical_payload.copy()
    del p2["age"]
    resp = request("POST", f"{base_url}/api/v1/predict", json=p2)
    print(f"Missing field -> {resp.status_code} | Body: {resp.text}")

    p3 = canonical_payload.copy()
    p3["extra_field"] = "bad"
    resp = request("POST", f"{base_url}/api/v1/predict", json=p3)
    print(f"Extra field -> {resp.status_code} | Body: {resp.text}")

    p4 = canonical_payload.copy()
    p4["sex"] = 3
    resp = request("POST", f"{base_url}/api/v1/predict", json=p4)
    print(f"Invalid categorical -> {resp.status_code} | Body: {resp.text}")

    p5 = canonical_payload.copy()
    p5["age"] = 150.0
    resp = request("POST", f"{base_url}/api/v1/predict", json=p5)
    try:
        warning = resp.json().get("development_range_warning")
    except ValueError:
        warning = None
    print(f"Out of range -> {resp.status_code} | Warning: {warning}")

    print_header("3. SECURITY CHECKS")
    resp = request("OPTIONS", f"{base_url}/api/v1/predict", headers={"Origin": "https://evil.com", "Access-Control-Request-Method": "POST"})
    print(f"CORS evil.com -> {resp.status_code} | Allow-Origin: {resp.headers.get('Access-Control-Allow-Origin')}")

    for docs in ["/docs", "/redoc", "/api/v1/docs"]:
        resp = request("GET", f"{base_url}{docs}")
        print(f"GET {docs} -> {resp.status_code}")


if __name__ == "__main__":
    main()
