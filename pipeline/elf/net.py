"""Mandagus HTTP klientas: aiškus User-Agent, pauzė tarp užklausų, nedaug pakartojimų."""
from __future__ import annotations

import time

import requests

from .settings import REQUEST_PAUSE_SEC, USER_AGENT

_session = requests.Session()
_session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json, text/html;q=0.9"})
_last = 0.0


class SourceError(RuntimeError):
    pass


class RateLimited(SourceError):
    pass


def get(url: str, params: dict | None = None, *, timeout: int = 30, retries: int = 2,
        accept_json: bool = True, pause: float | None = None):
    """GET su pauze ir ribotais pakartojimais. Grąžina JSON arba tekstą."""
    global _last
    err: Exception | None = None
    for attempt in range(retries + 1):
        wait = (REQUEST_PAUSE_SEC if pause is None else pause) - (time.monotonic() - _last)
        if wait > 0:
            time.sleep(wait)
        _last = time.monotonic()
        try:
            r = _session.get(url, params=params, timeout=timeout)
            if r.status_code == 429:
                ra = r.headers.get("Retry-After", "")
                delay = min(int(ra), 120) if ra.isdigit() else 45
                if attempt < retries:
                    time.sleep(delay)
                    continue
                raise RateLimited(f"HTTP 429 {url}")
            if r.status_code >= 500:
                raise SourceError(f"HTTP {r.status_code} {url}")
            if r.status_code != 200:
                # 4xx (išskyrus 429) kartoti neverta.
                raise SourceError(f"HTTP {r.status_code} {url}")
            return r.json() if accept_json else r.text
        except (requests.RequestException, ValueError, SourceError) as e:
            err = e
            if isinstance(e, RateLimited) or (isinstance(e, SourceError) and "HTTP 4" in str(e)):
                break
            time.sleep(2 * (attempt + 1))
    raise SourceError(str(err))


def post(url: str, data: dict, *, headers: dict | None = None, timeout: int = 30, pause: float | None = None):
    """POST (formos duomenys) su ta pačia pauze; be pakartojimų – patikra nėra kritinė."""
    global _last
    wait = (REQUEST_PAUSE_SEC if pause is None else pause) - (time.monotonic() - _last)
    if wait > 0:
        time.sleep(wait)
    _last = time.monotonic()
    try:
        r = _session.post(url, data=data, headers=headers or {}, timeout=timeout)
    except requests.RequestException as e:
        raise SourceError(str(e)) from e
    if r.status_code == 429:
        raise RateLimited(f"HTTP 429 {url}")
    if r.status_code != 200:
        raise SourceError(f"HTTP {r.status_code} {url}")
    try:
        return r.json()
    except ValueError as e:
        raise SourceError(f"ne JSON: {url}") from e
