"""«همکاری با ما / استخدام» (migration 0092): public form validation, abuse limits, admin auth, status update.

Isolated synthetic SQLite DB per test (tests/base.py); every name/number below is a labelled test fixture."""
from unittest.mock import patch

from app.services import careers_service
from tests.base import AppTestCase

URL = "/api/v1/careers/applications"
ADMIN_URL = "/api/v1/admin/careers/applications"
JOB = {"kind": "job", "category": "marketer", "full_name": "متقاضی آزمایشی", "mobile": "۰۹۱۲۰۰۰۰۰۰۱",
       "city": "تهران", "province": "تهران", "message": "پیام آزمایشی", "privacy_consent": True}
PARTNER = {"kind": "partner", "category": "supplier", "full_name": "تأمین‌کنندهٔ آزمایشی", "mobile": "09120000002",
           "company_name": "شرکت آزمایشی", "privacy_consent": True}


class CareersPublicTests(AppTestCase):
    def count(self) -> int:
        with self.db.read_transaction() as conn:
            return conn.execute("SELECT COUNT(*) FROM careers_applications").fetchone()[0]

    def test_meta_lists_kinds_and_categories(self):
        r = self.client.get("/api/v1/careers/meta")
        self.assertEqual(r.status_code, 200)
        body = r.get_json()
        self.assertEqual({k["code"] for k in body["kinds"]}, {"job", "partner"})
        self.assertIn("marketer", {c["code"] for c in body["categories"]["job"]})
        self.assertIn("supplier", {c["code"] for c in body["categories"]["partner"]})

    def test_job_application_is_stored_normalized(self):
        r = self.client.post(URL, json={**JOB, "link_url": "https://example.com/cv", "email": "a@example.com"})
        self.assertEqual(r.status_code, 201, r.get_json())
        self.assertEqual(r.get_json(), {"received": True})
        with self.db.read_transaction() as conn:
            row = conn.execute("SELECT * FROM careers_applications").fetchone()
        self.assertEqual(row["mobile"], "09120000001")  # Persian digits normalized
        self.assertEqual(row["status"], "new")
        self.assertEqual(row["link_url"], "https://example.com/cv")
        self.assertIsNotNone(row["consented_at"])

    def test_email_runs_after_commit_and_ignores_honeypot(self):
        def check_stored(application_id):
            with self.db.read_transaction() as conn:
                row = conn.execute("SELECT id FROM careers_applications WHERE id = ?", (application_id,)).fetchone()
            self.assertIsNotNone(row)

        with patch("app.services.careers_mail.notify_team", side_effect=check_stored) as notify:
            self.assertEqual(self.client.post(URL, json=JOB).status_code, 201)
            notify.assert_called_once()
            self.assertEqual(self.client.post(URL, json={**JOB, "website": "spam"}).status_code, 201)
            notify.assert_called_once()

    @patch.dict("os.environ", {"CAREERS_EMAIL_TO": "team@example.com",
                               "CAREERS_EMAIL_FROM": "sender@example.com",
                               "CAREERS_SMTP_HOST": "smtp.example.com"})
    @patch("app.services.careers_mail.smtplib.SMTP_SSL", side_effect=TimeoutError)
    def test_failed_email_preserves_application(self, smtp):
        with self.assertLogs("app.services.careers_mail", level="WARNING"):
            self.assertEqual(self.client.post(URL, json=JOB).status_code, 201)
        smtp.assert_called_once()
        self.assertEqual(self.count(), 1)

    def test_partner_requires_company_name(self):
        bad = {k: v for k, v in PARTNER.items() if k != "company_name"}
        self.assertEqual(self.client.post(URL, json=bad).status_code, 422)
        self.assertEqual(self.client.post(URL, json=PARTNER).status_code, 201)

    def test_validation_rejects_bad_input(self):
        cases = [
            {**JOB, "privacy_consent": False},
            {**JOB, "kind": "investor"},
            {**JOB, "category": "supplier"},          # partner category on a job application
            {**PARTNER, "category": "marketer"},      # job category on a partner request
            {**JOB, "mobile": "02112345678"},          # landline, not an Iranian mobile
            {**JOB, "mobile": "0912123"},
            {**JOB, "full_name": "x"},
            {**JOB, "full_name": "ا" * 121},
            {**JOB, "email": "not-an-email"},
            {**JOB, "message": "م" * (careers_service.MESSAGE_MAX + 1)},
            {**JOB, "link_url": "javascript:alert(1)"},
            {**JOB, "link_url": "ftp://example.com/cv.pdf"},
            {**JOB, "link_url": "https://" + "a" * 600 + ".com"},
            {**JOB, "city": 123},
        ]
        for body in cases:
            r = self.client.post(URL, json=body)
            self.assertEqual(r.status_code, 422, (body, r.get_json()))
        self.assertEqual(self.client.post(URL, json=[1, 2]).status_code, 422)
        self.assertEqual(self.count(), 0)

    def test_non_json_is_refused(self):
        r = self.client.post(URL, data="kind=job", content_type="application/x-www-form-urlencoded")
        self.assertEqual(r.status_code, 415)

    def test_honeypot_accepts_silently_and_stores_nothing(self):
        r = self.client.post(URL, json={**JOB, "website": "http://spam.example"})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(self.count(), 0)

    def test_rate_limit_per_mobile(self):
        for _ in range(careers_service.PER_MOBILE_DAY):
            self.assertEqual(self.client.post(URL, json=JOB).status_code, 201)
        r = self.client.post(URL, json=JOB)
        self.assertEqual(r.status_code, 429)
        self.assertEqual(r.get_json()["error"]["code"], "careers_rate_limited")
        self.assertEqual(self.count(), careers_service.PER_MOBILE_DAY)

    def test_rate_limit_per_ip(self):
        for i in range(careers_service.PER_IP_DAY):
            r = self.client.post(URL, json={**JOB, "mobile": f"0912000{i:04d}"})
            self.assertEqual(r.status_code, 201, r.get_json())
        self.assertEqual(self.client.post(URL, json={**JOB, "mobile": "09129999999"}).status_code, 429)

    def test_no_personal_data_in_audit_log(self):
        self.client.post(URL, json={**JOB, "email": "a@example.com"})
        with self.db.read_transaction() as conn:
            meta = [r["metadata_json"] or "" for r in conn.execute(
                "SELECT metadata_json FROM audit_logs WHERE action = 'careers_application.created'")]
        self.assertEqual(len(meta), 1)
        for leak in ("09120000001", "متقاضی", "a@example.com"):
            self.assertNotIn(leak, meta[0])


class CareersAdminTests(AppTestCase):
    def setUp(self):
        super().setUp()
        self.client.post(URL, json=JOB)
        self.client.post(URL, json=PARTNER)
        self.admin = self.admin_headers()

    def staff(self, role: str) -> dict:
        email, password, _ = self.register()
        with self.db.write_transaction() as conn:
            uid = conn.execute("SELECT id FROM users WHERE email_normalized = ?", (email,)).fetchone()["id"]
            conn.execute("INSERT INTO staff_role_assignments (user_id, role, reason) VALUES (?,?, 'synthetic test')", (uid, role))
        return {"Authorization": f"Bearer {self.login(email, password)}"}

    def test_auth_required(self):
        self.assertEqual(self.client.get(ADMIN_URL).status_code, 401)
        _, customer = self.new_customer()
        self.assertEqual(self.client.get(ADMIN_URL, headers=customer).status_code, 403)
        self.assertEqual(self.client.post(f"{ADMIN_URL}/1/status", headers=customer, json={"status": "reviewing"}).status_code, 403)
        # A staff role outside 'support' gets nothing.
        self.assertEqual(self.client.get(ADMIN_URL, headers=self.staff("finance")).status_code, 403)

    def test_support_staff_can_list(self):
        r = self.client.get(ADMIN_URL, headers=self.staff("support"))
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(r.get_json()["total"], 2)

    def test_list_filters_pagination_and_no_ip(self):
        body = self.client.get(ADMIN_URL, headers=self.admin).get_json()
        self.assertEqual(body["total"], 2)
        self.assertEqual(body["page"], 1)
        self.assertNotIn("ip_address", body["items"][0])
        self.assertEqual(body["counts"]["new"], 2)
        jobs = self.client.get(ADMIN_URL + "?kind=job", headers=self.admin).get_json()["items"]
        self.assertEqual([i["category"] for i in jobs], ["marketer"])
        self.assertEqual(jobs[0]["category_fa"], "بازاریاب (پورسانتی)")
        self.assertEqual(self.client.get(ADMIN_URL + "?category=supplier", headers=self.admin).get_json()["total"], 1)
        self.assertEqual(self.client.get(ADMIN_URL + "?status=accepted", headers=self.admin).get_json()["total"], 0)
        self.assertEqual(self.client.get(ADMIN_URL + "?page=2", headers=self.admin).get_json()["items"], [])
        self.assertEqual(self.client.get(ADMIN_URL + "?status=bogus", headers=self.admin).status_code, 422)
        self.assertEqual(self.client.get(ADMIN_URL + "?kind=job&category=supplier", headers=self.admin).status_code, 422)

    def test_status_update_and_note(self):
        app_id = self.client.get(ADMIN_URL + "?kind=job", headers=self.admin).get_json()["items"][0]["id"]
        r = self.client.post(f"{ADMIN_URL}/{app_id}/status", headers=self.admin, json={"status": "contacted", "note": "تماس گرفته شد"})
        self.assertEqual(r.status_code, 200, r.get_json())
        a = r.get_json()["application"]
        self.assertEqual((a["status"], a["admin_note"]), ("contacted", "تماس گرفته شد"))
        self.assertIsNotNone(a["reviewed_by_user_id"])
        # Note kept when only status changes.
        a = self.client.post(f"{ADMIN_URL}/{app_id}/status", headers=self.admin, json={"status": "accepted"}).get_json()["application"]
        self.assertEqual((a["status"], a["admin_note"]), ("accepted", "تماس گرفته شد"))
        self.assertEqual(self.client.post(f"{ADMIN_URL}/{app_id}/status", headers=self.admin, json={"status": "done"}).status_code, 422)
        self.assertEqual(self.client.post(f"{ADMIN_URL}/{app_id}/status", headers=self.admin,
                                          json={"status": "rejected", "note": "x" * 1001}).status_code, 422)
        self.assertEqual(self.client.post(f"{ADMIN_URL}/99999/status", headers=self.admin, json={"status": "rejected"}).status_code, 404)
        with self.db.read_transaction() as conn:
            n = conn.execute("SELECT COUNT(*) FROM audit_logs WHERE action='careers_application.status'").fetchone()[0]
        self.assertEqual(n, 2)

    def test_support_staff_can_update_status(self):
        app_id = self.client.get(ADMIN_URL, headers=self.admin).get_json()["items"][0]["id"]
        r = self.client.post(f"{ADMIN_URL}/{app_id}/status", headers=self.staff("support"), json={"status": "reviewing"})
        self.assertEqual(r.status_code, 200, r.get_json())


if __name__ == "__main__":
    import unittest
    unittest.main()
