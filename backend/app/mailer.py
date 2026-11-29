"""Small SMTP helper for one-time codes sent by email.

Only the Python standard library is used so deployments do not need another
dependency. Configure SMTP_HOST / SMTP_FROM (and usually SMTP_USERNAME,
SMTP_PASSWORD, SMTP_PORT) in the backend environment. When SMTP_HOST is unset,
the send functions return False and the development API can expose a one-time
code in its response instead.
"""

import os
import smtplib
from email.message import EmailMessage


def email_is_configured() -> bool:
    return bool(os.getenv("SMTP_HOST", "").strip() and os.getenv("SMTP_FROM", "").strip())


def _send_code_email(to_email: str, code: str, subject: str, intro: str) -> bool:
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

    smtp = None

    try:
        if use_ssl:
            smtp = smtplib.SMTP_SSL(host, port, timeout=10)
        else:
            smtp = smtplib.SMTP(host, port, timeout=10)
            smtp.starttls()

        if username:
            smtp.login(username, password)

        smtp.send_message(message)
    finally:
        if smtp is not None:
            try:
                smtp.quit()
            except Exception:
                pass

    return True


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
