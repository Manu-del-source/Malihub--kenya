from unittest.mock import patch

from app.core.config import Settings
from app.core.monitoring import configure_monitoring, sanitize_event


def test_monitoring_is_production_only():
    with patch("app.core.monitoring.sentry_sdk.init") as init:
        configure_monitoring(Settings(environment="test", sentry_dsn="https://abc@app.glitchtip.com/1"))
        configure_monitoring(Settings(environment="production", sentry_dsn="https://abc@evil.example/1"))
        init.assert_not_called()
        configure_monitoring(Settings(environment="production", sentry_dsn="https://abc@app.glitchtip.com/1"))
        init.assert_called_once()
        assert init.call_args.kwargs["traces_sample_rate"] == 0


def test_event_uses_only_allowed_data():
    event = sanitize_event(
        {
            "request": {"headers": {"Authorization": "secret"}},
            "user": {"email": "secret"},
            "breadcrumbs": {"values": [{"message": "secret"}]},
            "exception": {
                "values": [
                    {
                        "type": "ValueError",
                        "value": "secret",
                        "stacktrace": {
                            "frames": [
                                {
                                    "filename": "/opt/render/app/main.py",
                                    "lineno": 34,
                                    "vars": {"key": "secret"},
                                }
                            ]
                        },
                    }
                ]
            },
        },
        {},
    )
    assert event is not None
    assert "secret" not in str(event)
    assert event["tags"] == {"service": "fastapi"}
    assert event["exception"]["values"][0]["stacktrace"]["frames"][0]["filename"] == "app/main.py"
    assert sanitize_event({"message": "secret"}, {}) is None
