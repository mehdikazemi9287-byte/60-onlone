"""ساختگی — booth catalogue and gallery: private until approved, type checked from the bytes (migration 0120)."""
import io

from tests.base import AppTestCase

MINE, ADMIN = "/api/v1/supplier/shop/documents", "/api/v1/admin/shop-applications/files"
PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


def photo():
    from PIL import Image
    im, out = Image.new("RGB", (40, 30), "navy"), io.BytesIO()
    exif = Image.Exif()
    exif[0x010F] = "SECRETPHONE"
    im.save(out, "JPEG", exif=exif)
    return out.getvalue()


class ShopFiles(AppTestCase):
    def setUp(self):
        super().setUp()
        self.sup = self.create_test_supplier()
        with self.db.write_transaction() as c:
            c.execute("UPDATE suppliers SET shop_slug='ghorfe-f', shop_title='غرفهٔ ساختگی', onboarding_stage='approved' WHERE id=?", (self.sup["supplier_id"],))
        self.admin = self.admin_headers()

    def send(self, data, kind="catalog", name="x.pdf", headers=None):
        return self.client.post(MINE, headers=headers or self.sup["headers"], content_type="multipart/form-data",
                                data={"kind": kind, "title": "فایل ساختگی", "file": (io.BytesIO(data), name)})

    def status(self, url, headers=None):
        r = self.client.get(url, headers=headers or {})
        r.close()
        return r.status_code

    def test_file_opens_for_the_public_only_after_approval(self):
        r = self.send(PDF)
        assert r.status_code == 201, r.get_json()
        fid = r.get_json()["items"][0]["id"]
        public, booth = f"/api/v1/shops/ghorfe-f/files/{fid}", "/api/v1/shops/ghorfe-f/booth"
        assert self.status(public) == 404 and self.client.get(booth).get_json()["files"] == []
        other = self.create_test_supplier()["headers"]
        assert self.status(f"{MINE}/{fid}", other) == 404 and self.status(f"{ADMIN}/{fid}", other) == 403
        assert self.status(f"{MINE}/{fid}", self.sup["headers"]) == 200 and self.status(f"{ADMIN}/{fid}", self.admin) == 200
        assert self.client.post(f"{ADMIN}/{fid}/decide", headers=self.sup["headers"], json={"decision": "approve"}).status_code == 403
        assert self.client.post(f"{ADMIN}/{fid}/decide", headers=self.admin, json={"decision": "reject"}).status_code == 422
        assert self.client.post(f"{ADMIN}/{fid}/decide", headers=self.admin, json={"decision": "approve"}).get_json()["items"] == []
        seen = self.client.get(public)
        assert seen.data == PDF and "attachment" in seen.headers["Content-Disposition"] and seen.headers["X-Content-Type-Options"] == "nosniff"
        seen.close()
        shown = self.client.get(booth).get_json()["files"]
        assert [set(f) for f in shown] == [{"id", "kind", "title", "content_type", "size_bytes"}]
        assert self.status(f"/api/v1/shops/other/files/{fid}") == 404
        assert self.client.post(f"{MINE}/{fid}/withdraw", headers=self.sup["headers"], json={}).status_code == 200
        assert self.status(public) == 404

    def test_type_and_size_come_from_the_server(self):
        assert self.send(b"<html>").status_code == 422
        assert self.send(photo()).status_code == 422  # a photo is not a catalogue
        assert self.send(PDF, "gallery", "x.jpg").status_code == 422
        assert self.send(b"%PDF-" + b"0" * (5 * 1024 * 1024) + b"%%EOF").status_code == 422
        assert self.send(PDF, headers=self.new_customer()[1]).status_code == 403
        r = self.send(photo(), "gallery", "x.jpg")
        assert r.status_code == 201, r.get_json()
        f = r.get_json()["items"][0]
        got = self.client.get(f"{MINE}/{f['id']}", headers=self.sup["headers"])
        assert f["content_type"] == "image/webp" and got.data[8:12] == b"WEBP" and b"SECRETPHONE" not in got.data
        got.close()
