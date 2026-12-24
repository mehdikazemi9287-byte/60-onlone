"""Notify the careers team after an application has been committed."""

import logging
import os
import smtplib
import ssl
from email.message import EmailMessage

logger = logging.getLogger(__name__)


def notify_team(application_id: int) -> None:
    recipients = [value.strip() for value in os.getenv("CAREERS_EMAIL_TO", "").split(",") if value.strip()]
    if not recipients:
        return
    try:
        message = EmailMessage()
        message["From"] = os.environ["CAREERS_EMAIL_FROM"]
        message["To"] = ", ".join(recipients)
        message["Subject"] = f"درخواست جدید همکاری / استخدام شماره {application_id}"
        message.set_content(
            f"درخواست شماره {application_id} در پنل ثبت شد.\n"
            "https://60online.ir/admin/careers"
        )
        with smtplib.SMTP_SSL(
            os.environ["CAREERS_SMTP_HOST"],
            int(os.getenv("CAREERS_SMTP_PORT", "465")),
            timeout=3,
            context=ssl.create_default_context(),
        ) as smtp:
            if username := os.getenv("CAREERS_SMTP_USER"):
                smtp.login(username, os.environ["CAREERS_SMTP_PASSWORD"])
            refused = smtp.send_message(message)
            if refused:
                logger.warning("Careers email partly refused for application %s", application_id)
    except (OSError, ValueError, KeyError, smtplib.SMTPException) as exc:
        logger.warning("Careers email failed for application %s (%s)", application_id, type(exc).__name__)
