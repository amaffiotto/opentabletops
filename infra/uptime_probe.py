"""Scheduled HTTPS uptime probe publishing CloudWatch metrics for opentabletops.com."""

import os
import time
import urllib.error
import urllib.request

import boto3

METRIC_NAMESPACE = "OpenTableTops/Uptime"
REQUEST_TIMEOUT_SEC = 8


def check_site(url: str) -> tuple[int, float]:
    """Fetches `url` and returns `(1, latency_ms)` on healthy 200 HTML, else `(0, latency_ms)`."""
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "OpenTableTops-UptimeProbe/1.0"},
        method="GET",
    )
    start = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SEC) as response:
            body = response.read(65536).decode("utf-8", errors="ignore")
            elapsed_ms = (time.monotonic() - start) * 1000.0
            is_healthy = response.status == 200 and "opentabletops" in body.lower()
            return (1 if is_healthy else 0, elapsed_ms)
    except (urllib.error.URLError, TimeoutError, OSError):
        elapsed_ms = (time.monotonic() - start) * 1000.0
        return (0, elapsed_ms)


def publish_metrics(site_up: int, latency_ms: float) -> None:
    """Publishes `SiteUp` and `ResponseTimeMs` custom metrics to CloudWatch."""
    client = boto3.client("cloudwatch")
    client.put_metric_data(
        Namespace=METRIC_NAMESPACE,
        MetricData=[
            {
                "MetricName": "SiteUp",
                "Value": float(site_up),
                "Unit": "Count",
            },
            {
                "MetricName": "ResponseTimeMs",
                "Value": round(latency_ms, 1),
                "Unit": "Milliseconds",
            },
        ],
    )


def handler(_event, _context) -> dict[str, float | int]:
    """Lambda entrypoint invoked every 5 minutes by EventBridge."""
    target_url = os.environ["TARGET_URL"]
    site_up, latency_ms = check_site(target_url)
    publish_metrics(site_up, latency_ms)
    return {
        "site_up": site_up,
        "latency_ms": round(latency_ms, 1),
    }
