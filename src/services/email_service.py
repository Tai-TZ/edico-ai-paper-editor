from __future__ import annotations

import html
import logging
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage

from src.config import Settings, get_settings

logger = logging.getLogger(__name__)


def _log_safe(value: str) -> str:
    """User-supplied text (an invited address, a subject) on one log line: no forged entries."""
    return str(value).replace("\r", " ").replace("\n", " ")[:300]


def _smtp_settings() -> Settings:
    """Read SMTP settings on each send so .env edits apply without restarting the server."""
    return Settings()


@dataclass(frozen=True)
class EmailDeliveryResult:
    ok: bool
    error: str | None = None
    delivered_via_smtp: bool = False
    dev_echo: bool = False


def _dev_email_echo_allowed() -> bool:
    return get_settings().app_env in ("development", "test")


def smtp_configured() -> bool:
    settings = _smtp_settings()
    return bool(settings.smtp_host.strip() and settings.smtp_from.strip())


def _smtp_auth_error_message(exc: OSError) -> str:
    detail = str(exc)
    if "535" in detail or "BadCredentials" in detail:
        return (
            "Gmail rejected SMTP login (535). Regenerate an App Password at "
            "https://myaccount.google.com/apppasswords, update SMTP_PASSWORD in .env, "
            "then restart uvicorn if the error persists."
        )
    return "Could not send email. Try again later."


def _dispatch_smtp(*, subject: str, to_email: str, plain_body: str, html_body: str) -> EmailDeliveryResult:
    settings = _smtp_settings()
    if not smtp_configured():
        return EmailDeliveryResult(ok=False, error="Email delivery is not configured.")

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.smtp_from.strip()
    msg["To"] = to_email
    msg.set_content(plain_body)
    msg.add_alternative(html_body, subtype="html")

    try:
        host = settings.smtp_host.strip()
        port = settings.smtp_port
        user = settings.smtp_user.strip()
        password = settings.smtp_password.replace(" ", "")

        # Verify the server certificate: without a context smtplib does not, and the login and
        # every verification code would be readable by anyone on the path.
        tls = ssl.create_default_context()
        if settings.smtp_use_ssl:
            with smtplib.SMTP_SSL(host, port, timeout=15, context=tls) as server:
                if user and password:
                    server.login(user, password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=15) as server:
                if settings.smtp_use_tls:
                    server.starttls(context=tls)
                if user and password:
                    server.login(user, password)
                server.send_message(msg)
        logger.info("SMTP email sent to %s (subject: %s)", _log_safe(to_email), _log_safe(subject))
        return EmailDeliveryResult(ok=True, delivered_via_smtp=True)
    except OSError as exc:
        logger.exception("Failed to send email to %s", _log_safe(to_email))
        return EmailDeliveryResult(ok=False, error=_smtp_auth_error_message(exc))


def _deliver_auth_email(
    *,
    to_email: str,
    subject: str,
    plain_body: str,
    html_body: str,
    dev_log_label: str,
    dev_log_value: str,
) -> EmailDeliveryResult:
    """Send via SMTP when configured; otherwise echo to logs in dev/test only."""
    if smtp_configured():
        return _dispatch_smtp(
            subject=subject,
            to_email=to_email,
            plain_body=plain_body,
            html_body=html_body,
        )

    if _dev_email_echo_allowed():
        logger.info("[auth] Dev %s for %s: %s", dev_log_label, _log_safe(to_email), _log_safe(dev_log_value))
        return EmailDeliveryResult(ok=True, dev_echo=True)

    return EmailDeliveryResult(ok=False, error="Email delivery is not configured.")


def _verification_html(*, code: str, expire_minutes: int) -> str:
    return f"""<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:#f6f3ee;font-family:Georgia,'Times New Roman',serif;color:#1a1a1a;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
    <tr><td align="center" style="padding:32px 16px;">
      <table width="100%" style="max-width:480px;background:#fff;border:1px solid #d4cfc6;" cellpadding="0" cellspacing="0">
        <tr><td style="padding:28px 32px 8px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:#8b0000;">Edico</p>
          <h1 style="margin:12px 0 0;font-size:22px;font-weight:600;">Verify your email</h1>
        </td></tr>
        <tr><td style="padding:8px 32px 24px;font-size:15px;line-height:1.6;color:#333;">
          <p style="margin:0 0 16px;">Enter this code to finish creating your account:</p>
          <p style="margin:0 0 20px;font-size:28px;letter-spacing:0.35em;font-weight:700;font-family:ui-monospace,monospace;">{code}</p>
          <p style="margin:0;color:#666;font-size:13px;">This code expires in {expire_minutes} minutes. If you did not request this, you can ignore this email.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>"""


def _password_reset_html(*, reset_url: str, expire_minutes: int) -> str:
    return f"""<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:#f6f3ee;font-family:Georgia,'Times New Roman',serif;color:#1a1a1a;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
    <tr><td align="center" style="padding:32px 16px;">
      <table width="100%" style="max-width:480px;background:#fff;border:1px solid #d4cfc6;" cellpadding="0" cellspacing="0">
        <tr><td style="padding:28px 32px 8px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:#8b0000;">Edico</p>
          <h1 style="margin:12px 0 0;font-size:22px;font-weight:600;">Reset your password</h1>
        </td></tr>
        <tr><td style="padding:8px 32px 24px;font-size:15px;line-height:1.6;color:#333;">
          <p style="margin:0 0 20px;">We received a request to reset your password. Click the button below — the link works once and expires in {expire_minutes} minutes.</p>
          <p style="margin:0 0 20px;"><a href="{reset_url}" style="display:inline-block;padding:12px 24px;background:#1a1a1a;color:#fff;text-decoration:none;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;">Set new password</a></p>
          <p style="margin:0;color:#666;font-size:13px;">If you did not request this, you can ignore this email.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>"""


def send_signup_verification_email(*, to_email: str, code: str) -> EmailDeliveryResult:
    """Send a 6-digit signup verification code."""
    settings = get_settings()
    expire = settings.auth_signup_code_expire_minutes
    subject = "Your Edico verification code"
    plain_body = (
        f"Your verification code is: {code}\n\n"
        f"This code expires in {expire} minutes.\n\n"
        "If you did not request this, you can ignore this email."
    )
    html_body = _verification_html(code=code, expire_minutes=expire)
    return _deliver_auth_email(
        to_email=to_email,
        subject=subject,
        plain_body=plain_body,
        html_body=html_body,
        dev_log_label="signup verification code",
        dev_log_value=code,
    )


def send_password_reset_email(*, to_email: str, reset_url: str) -> EmailDeliveryResult:
    """Send a one-time password reset link."""
    settings = get_settings()
    expire = settings.auth_reset_expire_minutes
    subject = "Reset your Edico password"
    plain_body = (
        "We received a request to reset your Edico password.\n\n"
        f"Open this link to set a new password (expires in {expire} minutes):\n"
        f"{reset_url}\n\n"
        "If you did not request this, you can ignore this email."
    )
    html_body = _password_reset_html(reset_url=reset_url, expire_minutes=expire)
    return _deliver_auth_email(
        to_email=to_email,
        subject=subject,
        plain_body=plain_body,
        html_body=html_body,
        dev_log_label="password reset link",
        dev_log_value=reset_url,
    )


ROLE_LABELS = {"EDITOR": "edit", "COMMENTER": "comment on", "VIEWER": "view"}


def _collaboration_invite_html(*, inviter: str, paper_title: str, role_label: str, invite_url: str, days: int) -> str:
    # Names and titles are user input: escaped, never interpreted as markup.
    inviter_html = html.escape(inviter)
    title_html = html.escape(paper_title)
    url_html = html.escape(invite_url, quote=True)
    return f"""<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:#f6f3ee;font-family:Georgia,'Times New Roman',serif;color:#1a1a1a;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
    <tr><td align="center" style="padding:32px 16px;">
      <table width="100%" style="max-width:480px;background:#fff;border:1px solid #d4cfc6;" cellpadding="0" cellspacing="0">
        <tr><td style="padding:28px 32px 8px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:#8b0000;">Edico</p>
          <h1 style="margin:12px 0 0;font-size:22px;font-weight:600;">You are invited to a paper</h1>
        </td></tr>
        <tr><td style="padding:8px 32px 24px;font-size:15px;line-height:1.6;color:#333;">
          <p style="margin:0 0 16px;">{inviter_html} invited you to {role_label} <strong>{title_html}</strong> on Edico.</p>
          <p style="margin:0 0 20px;"><a href="{url_html}" style="display:inline-block;padding:12px 24px;background:#1a1a1a;color:#fff;text-decoration:none;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;">Open the invitation</a></p>
          <p style="margin:0;color:#666;font-size:13px;">Sign in with this e-mail address to accept. The link expires in {days} days. If you did not expect it, you can ignore this email.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>"""


def send_collaboration_invite_email(
    *, to_email: str, inviter: str, paper_title: str, role: str, invite_url: str, days: int
) -> EmailDeliveryResult:
    """Invite someone to collaborate on a paper (they accept by signing in with ``to_email``)."""
    role_label = ROLE_LABELS.get(role, "view")
    inviter = " ".join(inviter.split())[:120]  # one line: it goes into a header
    paper_title = " ".join(paper_title.split())[:300]
    subject = f"{inviter} invited you to a paper on Edico"
    plain_body = (
        f"{inviter} invited you to {role_label} “{paper_title}” on Edico.\n\n"
        f"Open this link and sign in with this e-mail address to accept (expires in {days} days):\n"
        f"{invite_url}\n\n"
        "If you did not expect this, you can ignore this email."
    )
    html_body = _collaboration_invite_html(
        inviter=inviter, paper_title=paper_title, role_label=role_label, invite_url=invite_url, days=days
    )
    return _deliver_auth_email(
        to_email=to_email,
        subject=subject,
        plain_body=plain_body,
        html_body=html_body,
        dev_log_label="collaboration invite link",
        dev_log_value=invite_url,
    )


def _comment_mention_html(*, author: str, paper_title: str, excerpt: str, quote: str, url: str) -> str:
    # Everything but the link text comes from users: escaped, never interpreted as markup.
    author_html = html.escape(author)
    title_html = html.escape(paper_title)
    excerpt_html = html.escape(excerpt)
    quote_html = (
        f'<p style="margin:0 0 12px;padding-left:10px;border-left:3px solid #d97706;color:#555;'
        f'font-family:monospace;font-size:13px;">{html.escape(quote)}</p>'
        if quote
        else ""
    )
    url_html = html.escape(url, quote=True)
    return f"""<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:#f6f3ee;font-family:Georgia,'Times New Roman',serif;color:#1a1a1a;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
    <tr><td align="center" style="padding:32px 16px;">
      <table width="100%" style="max-width:480px;background:#fff;border:1px solid #d4cfc6;" cellpadding="0" cellspacing="0">
        <tr><td style="padding:28px 32px 8px;">
          <p style="margin:0;font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:#8b0000;">Edico</p>
          <h1 style="margin:12px 0 0;font-size:20px;font-weight:600;">{author_html} mentioned you</h1>
        </td></tr>
        <tr><td style="padding:8px 32px 24px;font-size:15px;line-height:1.6;color:#333;">
          <p style="margin:0 0 12px;">In a comment on <strong>{title_html}</strong>:</p>
          {quote_html}
          <p style="margin:0 0 20px;white-space:pre-wrap;">{excerpt_html}</p>
          <p style="margin:0 0 20px;"><a href="{url_html}" style="display:inline-block;padding:12px 24px;background:#1a1a1a;color:#fff;text-decoration:none;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;">Open the paper</a></p>
          <p style="margin:0;color:#666;font-size:13px;">You can turn off these e-mails in your Edico profile.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>"""


def send_comment_mention_email(
    *, to_email: str, author: str, paper_title: str, excerpt: str, quote: str, url: str
) -> EmailDeliveryResult:
    """Tell someone a collaborator mentioned them in a comment on a paper they share."""
    author = " ".join(author.split())[:120]  # one line: it goes into a header
    paper_title = " ".join(paper_title.split())[:300]
    excerpt = excerpt.strip()[:600]
    quote = " ".join(quote.split())[:300]
    subject = f"{author} mentioned you in “{paper_title}”"
    plain_body = (
        f"{author} mentioned you in a comment on “{paper_title}” on Edico.\n\n"
        + (f"> {quote}\n\n" if quote else "")
        + f"{excerpt}\n\nOpen the paper: {url}\n\n"
        "You can turn off these e-mails in your Edico profile."
    )
    html_body = _comment_mention_html(author=author, paper_title=paper_title, excerpt=excerpt, quote=quote, url=url)
    return _deliver_auth_email(
        to_email=to_email,
        subject=subject,
        plain_body=plain_body,
        html_body=html_body,
        dev_log_label="comment mention",
        dev_log_value=url,
    )
