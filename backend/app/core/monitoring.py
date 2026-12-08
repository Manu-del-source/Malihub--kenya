"""Production-only, privacy-minimized GlitchTip reporting."""

from __future__ import annotations

import re
from typing import Any

import sentry_sdk

from app.core.config import Settings

_ERROR_TYPES = {
    "ValueError",
    "TypeError",
    "RuntimeError",
    "KeyError",
    "AttributeError",
    "TimeoutError",
    "ConnectionError",
    "OSError",
}


def sanitize_event(event: dict[str, Any], _hint: dict[str, Any]) -> dict[str, Any] | None:
    values = event.get("exception", {}).get("values", [])
    if not values:
        return None
    exceptions = []
    for value in values:
        frames = []
        for frame in value.get("stacktrace", {}).get("frames", []):
            path = frame.get("filename") or ""
            match = re.search(r"(?:^|/)(app/[\w/.-]+\.py)$", path)
            if match:
                frames.append({"filename": match[1], "lineno": frame.get("lineno"), "in_app": True})
        exceptions.append(
            {
                "type": value.get("type") if value.get("type") in _ERROR_TYPES else "Exception",
                "value": "[exception details removed]",
                "stacktrace": {"frames": frames},
            }
        )
    return {
        "event_id": event.get("event_id"),
        "timestamp": event.get("timestamp"),
        "platform": "python",
        "level": "error",
        "environment": "production",
        "tags": {"service": "fastapi"},
        "exception": {"values": exceptions},
    }


def configure_monitoring(settings: Settings) -> None:
    dsn = settings.sentry_dsn.get_secret_value() if settings.sentry_dsn else ""
    if settings.environment != "production" or not re.fullmatch(
        r"https://[a-f0-9]+@app\.glitchtip\.com/\d+", dsn
    ):
        return
    sentry_sdk.init(
        dsn=dsn,
        environment="production",
        send_default_pii=False,
        traces_sample_rate=0,
        trace_propagation_targets=[],
        auto_session_tracking=False,
        send_client_reports=False,
        include_local_variables=False,
        before_send=sanitize_event,
    )
