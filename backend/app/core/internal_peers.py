"""Trusted internal callers that the global per-IP rate limit must not throttle.

Why: the Next.js server renders every public page (and /sitemap.xml) by calling this API directly over the
container network. All of that traffic arrives from ONE peer address, so a per-IP budget meant for a single
visitor (RATE_LIMIT_PER_MINUTE) was shared by every visitor's page render: one busy minute — or one crawler —
made server-side rendering fail for everybody (a global lock-out, see LESSONS «محدودسازی»).

RATE_LIMIT_EXEMPT_HOSTS lists the internal renderer explicitly, by compose service name, IP or CIDR
(e.g. ``frontend`` or ``frontend,10.0.0.5``). Matching uses only the direct TCP peer (request.remote_addr),
never X-Forwarded-For, so a public client cannot claim to be the renderer. Empty (the default) exempts nobody.
Names are resolved with a short cache; a lookup failure exempts nobody (fail closed). Endpoint-specific
limits (OTP, login lockout, support, feeds) are separate and still apply.
"""
from __future__ import annotations

import ipaddress
import os
import socket
import threading
import time

_CACHE_SECONDS = 60.0
_lock = threading.Lock()
_cache: dict[str, tuple[float, tuple]] = {}


def _parse(spec: str):
    nets, names = [], []
    for raw in spec.split(","):
        item = raw.strip()
        if not item:
            continue
        try:
            nets.append(ipaddress.ip_network(item, strict=False))
        except ValueError:
            names.append(item)
    return nets, names


def _resolve(name: str, now: float) -> tuple:
    with _lock:
        hit = _cache.get(name)
        if hit and now - hit[0] < _CACHE_SECONDS:
            return hit[1]
    try:
        infos = socket.getaddrinfo(name, None, proto=socket.IPPROTO_TCP)
        addrs = tuple({ipaddress.ip_address(info[4][0].split("%", 1)[0]) for info in infos})
    except (OSError, ValueError):
        addrs = ()
    with _lock:
        _cache[name] = (now, addrs)
    return addrs


def is_exempt_peer(remote_addr: str | None, spec: str | None = None, *, now: float | None = None) -> bool:
    """True when the direct TCP peer is a configured internal renderer."""
    spec = os.environ.get("RATE_LIMIT_EXEMPT_HOSTS", "") if spec is None else spec
    if not spec.strip() or not remote_addr:
        return False
    try:
        peer = ipaddress.ip_address(remote_addr.split("%", 1)[0])
    except ValueError:
        return False
    if isinstance(peer, ipaddress.IPv6Address) and peer.ipv4_mapped:
        peer = peer.ipv4_mapped
    nets, names = _parse(spec)
    if any(peer.version == net.version and peer in net for net in nets):
        return True
    stamp = time.monotonic() if now is None else now
    return any(peer in _resolve(name, stamp) for name in names)


def _reset_cache_for_tests() -> None:
    with _lock:
        _cache.clear()
