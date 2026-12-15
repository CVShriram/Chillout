"""Email helper for one-time codes.

Supports HTTPS email APIs (recommended on hosts that block SMTP ports) and SMTP.
Configure one of:
- BREVO_API_KEY (+ optional EMAIL_FROM / SMTP_FROM / SMTP_USERNAME as sender)
- RESEND_API_KEY (+ optional EMAIL_FROM / SMTP_FROM)
- SMTP_HOST / SMTP_FROM / SMTP_USERNAME / SMTP_PASSWORD / SMTP_PORT

When no provider is configured, send functions return False and local development
may expose a one-time dev_code instead.
"""

import json
import os
import smtplib
import urllib.error
import urllib.request
from email.message import EmailMessage


def _from_address() -> str:
    return os.getenv("EMAIL_FROM", "").strip() or os.getenv("SMTP_FROM", "").strip()


def _from_name() -> str:
    return os.getenv("EMAIL_FROM_NAME", "Chillout").strip() or "Chillout"


def email_is_configured() -> bool:
    if os.getenv("BREVO_API_KEY", "").strip():
        return bool(_from_address())
    if os.getenv("RESEND_API_KEY", "").strip():
        return bool(_from_address())
    return bool(os.getenv("SMTP_HOST", "").strip() and os.getenv("SMTP_FROM", "").strip())


def _post_json(url: str, payload: dict, headers: dict) -> None:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            if 200 <= resp.status < 300:
                return
            detail = resp.read().decode("utf-8", errors="ignore")[:300]
            raise RuntimeError(f"Email API failed ({resp.status}): {detail}")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")[:300]
        raise RuntimeError(f"Email API failed ({exc.code}): {detail}") from exc


def _send_via_brevo(to_email: str, code: str, subject: str, intro: str) -> bool:
    api_key = os.getenv("BREVO_API_KEY", "").strip()
    sender = _from_address()
    if not api_key or not sender:
        return False
    body = (
        f"{intro}\n\n"
        f"    {code}\n\n"
        "It expires in 15 minutes. If you did not request this, ignore this email."
    )
    payload = {
        "sender": {"name": _from_name(), "email": sender},
        "to": [{"email": to_email}],
        "subject": subject,
        "textContent": body,
    }
    _post_json(
        "https://api.brevo.com/v3/smtp/email",
        payload,
        {
            "api-key": api_key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    return True


def _send_via_resend(to_email: str, code: str, subject: str, intro: str) -> bool:
    api_key = os.getenv("RESEND_API_KEY", "").strip()
    sender = _from_address()
    if not api_key or not sender:
        return False

    body = (
        f"{intro}\n\n"
        f"    {code}\n\n"
        "It expires in 15 minutes. If you did not request this, ignore this email."
    )
    payload = {
        "from": f"{_from_name()} <{sender}>",
        "to": [to_email],
        "subject": subject,
        "text": body,
    }
    _post_json(
        "https://api.resend.com/emails",
        payload,
        {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    return True


def _send_via_smtp(to_email: str, code: str, subject: str, intro: str) -> bool:
    """Deliver a six-digit code using the configured SMTP server."""

    host = os.getenv("SMTP_HOST", "").strip()
    sender = os.getenv("SMTP_FROM", "").strip()

    if not host or not sender:
        return False

    port = int(os.getenv("SMTP_PORT", "587"))
    username = os.getenv("SMTP_USERNAME", "").strip()
    password = os.getenv("SMTP_PASSWORD", "")
    use_ssl = os.getenv("SMTP_USE_SSL", "false").strip().lower() in (
        "1",
        "true",
        "yes",
    )

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = sender
    message["To"] = to_email
    message.set_content(
        f"{intro}\n\n"
        f"    {code}\n\n"
        "It expires in 15 minutes. If you did not request this, ignore this email."
    )

    attempts = [(host, port, use_ssl)]
    # Gmail: port 587/STARTTLS can be blocked on some hosts; 465/SSL is a good fallback.
    if not use_ssl and port == 587:
        attempts.append((host, 465, True))

    last_error = None
    for attempt_host, attempt_port, attempt_ssl in attempts:
        smtp = None
        try:
            if attempt_ssl:
                smtp = smtplib.SMTP_SSL(attempt_host, attempt_port, timeout=15)
            else:
                smtp = smtplib.SMTP(attempt_host, attempt_port, timeout=15)
                smtp.starttls()

            if username:
                smtp.login(username, password)

            smtp.send_message(message)
            return True
        except OSError as exc:
            last_error = exc
        finally:
            if smtp is not None:
                try:
                    smtp.quit()
                except Exception:
                    pass

    if last_error is not None:
        raise last_error
    return True


def _send_code_email(to_email: str, code: str, subject: str, intro: str) -> bool:
    # Prefer HTTPS providers (works on Render free where SMTP ports may be blocked).
    if os.getenv("BREVO_API_KEY", "").strip():
        return _send_via_brevo(to_email, code, subject, intro)
    if os.getenv("RESEND_API_KEY", "").strip():
        return _send_via_resend(to_email, code, subject, intro)
    return _send_via_smtp(to_email, code, subject, intro)


def send_password_reset_email(to_email: str, code: str) -> bool:
    """Send a short-lived password reset code. Returns False when unconfigured."""

    return _send_code_email(
        to_email,
        code,
        "Your Chillout password reset code",
        "Use this code to reset your Chillout password:",
    )


def send_login_code_email(to_email: str, code: str) -> bool:
    """Send a short-lived passwordless sign-in code."""

    return _send_code_email(
        to_email,
        code,
        "Your Chillout sign-in code",
        "Use this code to sign in to Chillout:",
    )
