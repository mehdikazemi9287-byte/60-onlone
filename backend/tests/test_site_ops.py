"""Stitch wave 3 — timed campaigns, error log and alerts, own fleet with delivery proof, product questions / certificates / 360."""
import tempfile
from datetime import timedelta
from unittest.mock import patch

from app.services import fulfillment_service as fs
from app.services import site_ops_service as ops
from app.services.fleet_service import delivery_code
from tests.test_phase5c_logistics import ShipmentFlowTest as _Flow
from tests.test_review_extras import png


class SiteOpsTests(_Flow):
    test_label_tracking_delivery_and_idempotency = test_return_shipment_and_sla_business_days = None

    def setUp(self):
        super().setUp()
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        env = patch.dict("os.environ", {"MEDIA_ROOT": folder.name})
        env.start()
        self.addCleanup(env.stop)

    def call(self, http, path, h=None, **body):
        r = getattr(self.client, http)("/api/v1" + path, headers=h or {}, **({"json": body} if http != "get" else {}))
        return r.status_code, r.get_json()

    def test_campaign_shows_only_while_live_and_an_edit_takes_it_down(self):
        a = self.admin_headers()
        pic = self.call("post", "/admin/media", a, image_base64=png("red"), data_base64=png("red"), name="b.png", alt_text="بنر یلدا", source_reference="طرح خودمان")
        with self.db.write_transaction() as c:
            c.execute("UPDATE media_assets SET status='public'")
            row = c.execute("SELECT id FROM media_assets").fetchone()
        self.assertIsNotNone(row, pic)
        t = ops.now()
        body = {"title": "یلدا", "body": "", "button_label": "ببینید", "link": "/category/nuts", "image_url": f"/api/v1/media/{row['id']}", "starts_at": ops.iso(t - timedelta(hours=1)), "ends_at": ops.iso(t + timedelta(hours=1))}
        self.assertEqual(self.call("post", "/admin/site-campaigns", a, **{**body, "link": "https://evil.example"})[0], 422)
        s, d = self.call("post", "/admin/site-campaigns", a, **body)
        self.assertEqual((s, d["items"][0]["state"]), (200, "off"))
        live = lambda: len(self.call("get", "/site-campaigns")[1]["items"])
        cid = d["items"][0]["id"]
        self.assertEqual(live(), 0)
        self.assertEqual(self.call("put", f"/admin/site-campaigns/{cid}/live", a, live=True)[1]["items"][0]["state"], "live")
        self.assertEqual(live(), 1)
        self.call("put", f"/admin/site-campaigns/{cid}", a, **body)
        self.assertEqual(live(), 0)
        self.call("put", f"/admin/site-campaigns/{cid}", a, **{**body, "ends_at": ops.iso(t - timedelta(minutes=5))})
        self.call("put", f"/admin/site-campaigns/{cid}/live", a, live=True)
        self.assertEqual(live(), 0)

    def test_errors_are_grouped_without_their_text_and_alert_once(self):
        a = self.admin_headers()
        self.app.config["PROPAGATE_EXCEPTIONS"] = False
        with patch("app.services.site_ops_service.live_campaigns", side_effect=RuntimeError("09121234567")):
            for _ in range(5):
                self.assertEqual(self.call("get", "/site-campaigns")[0], 500)
        d = self.call("get", "/admin/technical", a)[1]
        self.assertEqual([(e["hits"], e["kind"]) for e in d["errors"]], [(5, "RuntimeError")])
        self.assertNotIn("0912", str(d))
        self.assertTrue(all(set(s) == {"code", "label", "ok", "detail"} for s in d["services"]))
        with self.db.write_transaction() as c:
            self.assertEqual((ops.check_alerts(c), ops.check_alerts(c)), (1, 0))
        self.assertIn("system_alert", [n["kind"] for n in self.call("get", "/me/notifications", a)[1]["items"]])
        self.assertEqual(self.call("post", f"/admin/technical/errors/{d['errors'][0]['id']}/resolve", a, note="اصلاح شد")[1]["errors"], [])
        self.assertEqual(self.call("put", "/admin/technical/rules/server_errors", a, threshold=0, window_minutes=15, is_on=True)[0], 422)

    def test_driver_sees_only_own_parcels_and_needs_a_real_proof(self):
        sup, fo, order, buyer, _ = self._fo()
        sid = self.client.post("/api/v1/supplier/shipments", json={"fulfillment_order_id": fo}, headers=sup["headers"]).get_json()["shipment"]["id"]
        _, driver = self.new_customer()
        me = self.call("get", "/me", driver)[1]
        a = self.admin_headers()
        with self.db.read_transaction() as c:
            uid = c.execute("SELECT MAX(id) i FROM users").fetchone()["i"]
            login = c.execute("SELECT email FROM users WHERE role='customer' ORDER BY id DESC LIMIT 1").fetchone()["email"]
        self.assertTrue(uid and me is not None)
        s, d = self.call("post", "/admin/logistics/fleet/vehicles", a, title="وانت ۱", plate="۱۲ب۳۴۵", capacity_kg=800, driver_login=login)
        self.assertEqual(s, 200, d)
        self.assertEqual(self.call("get", "/me/deliveries", driver)[1], {"is_driver": True, "items": []})
        track = lambda: self.call("get", f"/me/orders/{order}/tracking", buyer)[1]["shipments"][0]["delivery_code"]
        self.assertIsNone(track())
        self.assertEqual(self.call("put", f"/admin/logistics/fleet/shipments/{sid}", a, vehicle_id=d["vehicles"][0]["id"])[0], 200)
        code = track()
        self.assertEqual(code, delivery_code(self.app.extensions["settings"].secret_key, sid))
        self.assertNotIn(code, str(self.call("get", "/me/deliveries", driver)[1]["items"][0]))
        go = lambda **b: self.call("post", f"/me/deliveries/{sid}/deliver", driver, receiver_name="علی رضایی", **b)
        self.assertEqual(go(method="code", code=code)[0], 409)  # the seller has not marked it ready
        with self.db.write_transaction() as c:
            fs.supplier_start_preparing(c, fulfillment_order_id=fo, supplier_id=sup["supplier_id"])
            fs.supplier_mark_ready(c, fulfillment_order_id=fo, supplier_id=sup["supplier_id"])
        self.assertEqual(self.call("post", f"/me/deliveries/{sid}/deliver", buyer, receiver_name="علی رضایی", method="code", code=code)[0], 404)
        self.assertEqual(self.call("post", f"/me/deliveries/{sid}/status", driver, status="out_for_delivery")[0], 200)
        wrong = "00000" if code != "00000" else "11111"
        self.assertEqual([go(method="code", code=wrong)[1]["error"]["code"] for _ in range(6)], ["wrong_code"] * 5 + ["code_locked"])
        self.assertEqual(go(method="code", code=code)[0], 409)
        self.assertEqual(go(method="signature")[0], 422)
        s, d = go(method="signature", image_base64=png("black"))
        self.assertEqual((s, d["items"]), (200, []))
        self.assertEqual(self.call("get", f"/admin/logistics/shipments/{sid}/proof", a)[1]["method"], "signature")
        with self.db.read_transaction() as c:
            self.assertEqual(c.execute("SELECT status FROM fulfillment_orders WHERE id=?", (fo,)).fetchone()["status"], "delivered")
        self.assertEqual(go(method="signature", image_base64=png("black"))[0], 409)

    def test_questions_certificates_and_spin(self):
        _, _, _, buyer, prod = self._fo()
        a = self.admin_headers()
        with self.db.read_transaction() as c:
            slug = c.execute("SELECT slug FROM products WHERE id=?", (prod["product_id"],)).fetchone()["slug"]
        info = lambda: self.call("get", f"/products/{slug}/info")[1]
        self.assertEqual(self.call("post", f"/products/{slug}/questions", buyer, body="شماره‌ام ۰۹۱۲۱۲۳۴۵۶۷ است تماس بگیرید")[0], 422)
        self.assertEqual(self.call("post", f"/products/{slug}/questions", buyer, body="آیا این کالا ضمانت دارد؟")[0], 201)
        self.assertEqual(info()["questions"], [])
        q = self.call("get", "/admin/product-questions", a)[1]["items"][0]
        self.assertEqual(self.call("post", f"/admin/product-questions/{q['id']}", a, action="answer", answer="بله، ۱۸ ماه")[0], 200)
        self.assertEqual(info()["questions"][0]["answer"], "بله، ۱۸ ماه")
        self.assertNotIn("user_id", info()["questions"][0])
        url = f"/admin/product-info/{prod['product_id']}"
        s, d = self.call("post", url + "/certificates", a, title="نشان استاندارد", issuer="سازمان ملی استاندارد", number="123", image_base64=png("green"))
        self.assertEqual(s, 200, d)
        self.assertEqual(self.client.get(info()["certificates"][0]["image"]).status_code, 200)
        self.call("put", f"{url}/certificates/{d['certificates'][0]['id']}", a, is_shown=False)
        self.assertEqual(info()["certificates"], [])
        self.assertEqual(self.call("put", url + "/frames/3", a, image_base64=png("red"))[0], 422)
        for n in range(1, 9):
            self.assertEqual(info()["spin"], [])
            self.assertEqual(self.call("put", f"{url}/frames/{n}", a, image_base64=png((n * 9, 0, 0)))[0], 200)
        self.assertEqual(len(info()["spin"]), 8)
