"""CV-10: the deployment smoke checks verify TLS, and nothing in the repository turns verification off.

Deterministic and offline: a throwaway CA and certificates are generated in memory (``cryptography``, installed
with Authlib), and HTTPS servers run on 127.0.0.1 for the duration of the module.
"""
from __future__ import annotations

import datetime as dt
import importlib.util
import ipaddress
import os
import re
import ssl
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import certifi
import pytest
import requests
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import audit_tests  # noqa: E402

NOW = dt.datetime.now(dt.timezone.utc)


def _key():
    return ec.generate_private_key(ec.SECP256R1())


def _ca(name: str):
    key = _key()
    subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, name)])
    cert = (x509.CertificateBuilder().subject_name(subject).issuer_name(subject).public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(NOW - dt.timedelta(days=1)).not_valid_after(NOW + dt.timedelta(days=30))
            .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
            .add_extension(x509.KeyUsage(digital_signature=True, key_cert_sign=True, crl_sign=True, content_commitment=False,
                                         key_encipherment=False, data_encipherment=False, key_agreement=False,
                                         encipher_only=False, decipher_only=False), critical=True)
            .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
            .sign(key, hashes.SHA256()))
    return key, cert


def _leaf(ca_key, ca_cert, *, hostnames: list[str], ip: str | None, not_before, not_after):
    key = _key()
    names: list[x509.GeneralName] = [x509.DNSName(h) for h in hostnames]
    if ip:
        names.append(x509.IPAddress(ipaddress.ip_address(ip)))
    cert = (x509.CertificateBuilder()
            .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, hostnames[0])]))
            .issuer_name(ca_cert.subject).public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(not_before).not_valid_after(not_after)
            .add_extension(x509.SubjectAlternativeName(names), critical=False)
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.ExtendedKeyUsage([x509.oid.ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), critical=False)
            .sign(ca_key, hashes.SHA256()))
    return key, cert


def _pem(cert) -> bytes:
    return cert.public_bytes(serialization.Encoding.PEM)


class _Ok(BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"status":"ok"}')

    def log_message(self, *args):
        pass


@pytest.fixture(scope="module")
def tls(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("tls")
    ca_key, ca_cert = _ca("CardioVanta Test CA")
    rogue_key, rogue_cert = _ca("Untrusted Rogue CA")
    trusted = tmp / "trusted-ca.pem"
    trusted.write_bytes(_pem(ca_cert))

    leaves = {
        "valid": _leaf(ca_key, ca_cert, hostnames=["localhost"], ip="127.0.0.1",
                       not_before=NOW - dt.timedelta(days=1), not_after=NOW + dt.timedelta(days=10)),
        "untrusted": _leaf(rogue_key, rogue_cert, hostnames=["localhost"], ip="127.0.0.1",
                           not_before=NOW - dt.timedelta(days=1), not_after=NOW + dt.timedelta(days=10)),
        "expired": _leaf(ca_key, ca_cert, hostnames=["localhost"], ip="127.0.0.1",
                         not_before=NOW - dt.timedelta(days=20), not_after=NOW - dt.timedelta(days=2)),
        "mismatched": _leaf(ca_key, ca_cert, hostnames=["elsewhere.example.test"], ip=None,
                            not_before=NOW - dt.timedelta(days=1), not_after=NOW + dt.timedelta(days=10)),
    }
    servers, urls = [], {}
    for name, (key, cert) in leaves.items():
        cert_file, key_file = tmp / f"{name}.crt", tmp / f"{name}.key"
        cert_file.write_bytes(_pem(cert))
        key_file.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                               serialization.NoEncryption()))
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(cert_file, key_file)
        server = ThreadingHTTPServer(("127.0.0.1", 0), _Ok)
        server.socket = context.wrap_socket(server.socket, server_side=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        servers.append(server)
        urls[name] = f"https://localhost:{server.server_address[1]}/api/v1/health"
    yield {"ca": trusted, "urls": urls, "tmp": tmp}
    for server in servers:
        server.shutdown()
        server.server_close()


@pytest.fixture
def trust_test_ca(tls, monkeypatch):
    monkeypatch.setenv(audit_tests.CA_BUNDLE_ENV, str(tls["ca"]))
    return tls


def test_valid_certificate_succeeds(trust_test_ca):
    response = audit_tests.request("GET", trust_test_ca["urls"]["valid"])
    assert response.status_code == 200 and response.json() == {"status": "ok"}


@pytest.mark.parametrize("kind", ["untrusted", "expired", "mismatched"])
def test_bad_certificates_are_rejected(trust_test_ca, kind):
    with pytest.raises(requests.exceptions.SSLError):
        audit_tests.request("GET", trust_test_ca["urls"][kind])


def test_default_trust_is_the_public_bundle_so_a_private_ca_is_rejected(tls, monkeypatch):
    monkeypatch.delenv(audit_tests.CA_BUNDLE_ENV, raising=False)
    assert audit_tests.ca_bundle() == certifi.where()
    with pytest.raises(requests.exceptions.SSLError):
        audit_tests.request("GET", tls["urls"]["valid"])


@pytest.mark.parametrize("variable", ["REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE"])
@pytest.mark.parametrize("value", ["", "0"])
def test_environment_cannot_switch_verification_off(tls, monkeypatch, variable, value):
    monkeypatch.delenv(audit_tests.CA_BUNDLE_ENV, raising=False)
    monkeypatch.setenv(variable, value)
    with pytest.raises(requests.exceptions.SSLError):
        audit_tests.request("GET", tls["urls"]["untrusted"])


@pytest.mark.parametrize("value", ["", "false", "0", "no", "does-not-exist.pem"])
def test_custom_ca_setting_must_be_a_real_bundle(monkeypatch, value):
    monkeypatch.setenv(audit_tests.CA_BUNDLE_ENV, value)
    with pytest.raises(SystemExit):
        audit_tests.ca_bundle()


def test_custom_ca_file_must_contain_a_certificate(tls, monkeypatch):
    junk = tls["tmp"] / "not-a-bundle.pem"
    junk.write_text("verify=False\n", encoding="utf-8")
    monkeypatch.setenv(audit_tests.CA_BUNDLE_ENV, str(junk))
    with pytest.raises(SystemExit):
        audit_tests.ca_bundle()


def test_callers_cannot_override_verify(trust_test_ca):
    with pytest.raises(ValueError):
        audit_tests.request("GET", trust_test_ca["urls"]["valid"], verify=False)


# --- repository scan -------------------------------------------------------------------------------------------

BYPASSES = [
    (r"verify\s*=\s*False", "requests/httpx verification disabled"),
    (r"NODE_TLS_REJECT_UNAUTHORIZED", "Node TLS verification disabled"),
    (r"rejectUnauthorized\s*:\s*false", "Node TLS verification disabled"),
    (r"CERT_NONE", "ssl verification disabled"),
    (r"_create_unverified_context", "ssl verification disabled"),
    (r"check_hostname\s*=\s*False", "hostname check disabled"),
    (r"disable_warnings\s*\(", "insecure-request warnings silenced"),
    (r"strict-ssl\s*=?\s*false", "npm TLS verification disabled"),
    (r"(?:curl|wget)[^\n]*\s(?:-k|--insecure|--no-check-certificate)\b", "command-line TLS verification disabled"),
]
SCANNED = {".py", ".ts", ".tsx", ".js", ".mjs", ".cjs", ".yml", ".yaml", ".sh", ".ps1", ".toml", ".json", ".cfg", ".ini"}
SCANNED_NAMES = {"Dockerfile", ".npmrc", "docker-compose.yml"}
THIS_FILE = Path(__file__).resolve()


def test_no_tls_verification_bypass_in_tracked_files():
    spec = importlib.util.spec_from_file_location("dq_policy", ROOT / "scripts/ci/data_quarantine.py")
    quarantine = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(quarantine)
    tracked = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout.decode().split("\0")
    problems = []
    for rel in filter(None, tracked):
        path = ROOT / rel
        if path.resolve() == THIS_FILE or not (path.suffix in SCANNED or path.name in SCANNED_NAMES):
            continue
        if rel.startswith((".agents/", "node_modules/")) or not path.is_file():
            continue
        if quarantine.read_denial(rel.lower() if os.name == "nt" else rel):
            continue  # research data, never source code: CI does not check these files out, so never open them here either
        text = path.read_text(encoding="utf-8", errors="ignore")
        problems += [f"{rel}: {why}" for pattern, why in BYPASSES if re.search(pattern, text, re.IGNORECASE)]
    assert not problems, problems
