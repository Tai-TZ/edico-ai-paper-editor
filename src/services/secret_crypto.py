from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken, MultiFernet

from src.config import get_settings


def _derive(secret: str, purpose: bytes) -> Fernet:
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(purpose + secret.encode("utf-8")).digest()))


def _fernet() -> MultiFernet:
    """Encrypt with the dedicated secrets key when one is set; decrypt with it or, for values saved
    before it was set, with the legacy key derived from the JWT secret."""
    settings = get_settings()
    legacy = _derive(settings.auth_secret_key, b"")
    dedicated = settings.secrets_encryption_key.strip()
    if not dedicated:
        return MultiFernet([legacy])
    return MultiFernet([_derive(dedicated, b"edico-secrets:"), legacy])


def encrypt_secret(plaintext: str) -> str:
    return _fernet().encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_secret(ciphertext: str) -> str:
    try:
        return _fernet().decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError(
            "Could not decrypt stored secret (SECRETS_ENCRYPTION_KEY or AUTH_SECRET_KEY may have changed)."
        ) from exc


def key_hint(api_key: str) -> str:
    key = api_key.strip()
    if len(key) <= 8:
        return "****"
    return f"{key[:4]}…{key[-4:]}"
