"""Data fetchers for quotes, macro indicators, auxiliary flows, and news."""

from __future__ import annotations

import curl_cffi.requests as curl_requests


def create_http_session() -> curl_requests.Session:
    """Create a single shared curl_cffi Chrome-impersonated HTTP session."""
    return curl_requests.Session(impersonate="chrome")
