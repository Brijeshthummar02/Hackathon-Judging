# Security Policy

## Reporting a vulnerability

Please do not open a public issue for security problems.

Report vulnerabilities privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Include steps to reproduce and the impact you expect. You will get a response as soon as possible, and a fix will be released before details are made public.

## Deployment checklist

- Set a long, random `SECRET_KEY`. The backend refuses to start without one.
- Set `ADMIN_PASSWORD`, or copy the generated password from the first startup log, and change it after first login.
- Restrict `CORS_ORIGINS` to your own frontend domains.
- Keep `.env` files and participant data (Excel imports, exports) out of version control.
