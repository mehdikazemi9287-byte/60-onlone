"""Sample accounts created by scripts/seed.py for local development and tests.

Their e-mail/password pairs are visible in this repository, so outside development/test they must never open
a session, even if a database was seeded in the past. Only SHA-256 digests of "email|password" are kept here;
tests/test_security_hardening_2026_12.py checks that this list matches scripts/seed.py.
"""
from __future__ import annotations

import hashlib

_DIGESTS = frozenset({
    "0c895ed31fdebec9f773bcc06aa0cb737a2027a61648aaf7afb3c7c426784073",
    "136d57d7489cad9f24d7abed8b08f65898d569f943dcd42a6cbe09bff52020fa",
    "7ad23711a2dc2a51cc83d75ba877948ab0388c8f95d9df209b34073c0963ae02",
    "8dd74760288e4d0c48d1e268e8d6ae5ab2ab6c2a49e92a1f165b70460cddd7c4",
    "b8efc12b7769feffd92c430cc1792d39e15443ccec153bed4cd7376b868ee287",
    "e7739f68ae4e9fc768cf2f8cacc6ee32eb225b78aa6e75646ec77ae615e55c36",
    "f6d5e4f7dd8ad2eef63009319993f1d636f76df7dca8008c282791906444bfd8",
    "f7709dffcbb81d04e46c56b63254ba853c72115291e6efeb995050670f5b21d5",
})

LOCAL_ONLY_ENVIRONMENTS = ("development", "test")


def is_sample_credential(email: str, password: str) -> bool:
    if not isinstance(email, str) or not isinstance(password, str):
        return False
    digest = hashlib.sha256(f"{email.strip().lower()}|{password}".encode("utf-8")).hexdigest()
    return digest in _DIGESTS
