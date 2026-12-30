"""ساختگی — «فرصت نمایندگی» (migration 0121): drafts stay hidden, own applications only, no map without a contract."""

from tests.base import AppTestCase

A, P = "/api/v1/admin/agency", "/api/v1/agency"


class Agency(AppTestCase):
    def setUp(self):
        super().setUp()
        self.admin = self.admin_headers()
        self.person = self.new_customer()[1]
        self.body = {"kind": "pickup_store", "title": "فرصت ساختگی یزد", "province": "yazd", "cities": "یزد، میبد",
                     "needs": {"space": "۲۰ متر"}, "offers": ["training", "no_stock"]}

    def send(self, path, body, headers=None, method="post"):
        return getattr(self.client, method)(path, headers=headers or self.admin, json=body)

    def opportunity(self, publish=True, **extra):
        r = self.send(A + "/opportunities", {**self.body, **extra})
        assert r.status_code == 201, r.get_json()
        oid = r.get_json()["opportunity"]["id"]
        if publish:
            assert self.send(f"{A}/opportunities/{oid}/status", {"status": "published"}).status_code == 200
        return oid

    def apply(self, oid, headers=None, **extra):
        return self.send(P + "/applications", {"opportunity_id": oid, "full_name": "نام ساختگی", "mobile": "09121234567", "company_name": "فروشگاه ساختگی",
                                               "province": "yazd", "city": "یزد", "privacy_consent": True, **extra}, headers or self.person)

    def news(self, headers):
        return [n["title"] for n in self.client.get("/api/v1/me/notifications", headers=headers).get_json()["items"] if n["kind"] == "agency"]

    def test_draft_is_hidden_and_blank_numbers_stay_blank(self):
        oid = self.opportunity(publish=False)
        assert self.client.get(f"{P}/opportunities/{oid}").status_code == 404
        assert self.apply(oid).status_code == 404
        assert self.client.get(P + "/opportunities").get_json()["items"] == []
        assert self.send(P + "/waiting", {"province": "yazd"}, self.person).status_code == 200
        assert self.send(P + "/waiting", {"province": "yazd"}, self.person).status_code == 200
        self.send(f"{A}/opportunities/{oid}/status", {"status": "published"})
        assert self.news(self.person) == ["فرصت نمایندگی تازه در استان یزد"]
        seen = self.client.get(P + "/opportunities?province=yazd").get_json()["items"][0]
        assert seen["commission"] is None and not seen["exclusive"]
        assert {n["code"]: n["value"] for n in seen["needs"]}["capital"] is None
        assert self.client.get(P + "/opportunities?province=tehran").get_json()["items"] == []

    def test_only_an_admin_publishes_and_a_person_sees_only_their_own(self):
        assert self.send(A + "/opportunities", self.body, self.person).status_code == 403
        oid = self.opportunity()
        assert self.client.post(P + "/applications", json={}).status_code == 401
        assert self.apply(oid, privacy_consent=False).status_code == 422
        assert self.apply(oid).status_code == 201
        assert self.apply(oid).status_code == 409
        other = self.new_customer()[1]
        assert self.client.get(P + "/applications", headers=other).get_json()["items"] == []
        mine = self.client.get(P + "/applications", headers=self.person).get_json()["items"]
        assert [m["status"] for m in mine] == ["submitted"] and "mobile" not in mine[0]
        assert self.client.get(A + "/applications", headers=other).status_code == 403

    def test_store_reaches_the_map_only_with_a_contract(self):
        aid = self.apply(self.opportunity()).get_json()["application"]["id"]
        step = lambda status, **x: self.send(f"{A}/applications/{aid}/status", {"status": status, **x}).status_code
        join = lambda **x: self.send(f"{A}/applications/{aid}/network", {"slug": "sakhtegi-store", **x})
        branches = lambda: self.client.get("/api/v1/network/provinces/yazd").get_json()["branches"]
        assert step("contract") == 409 and join(contract_reference="C-1").status_code == 409
        assert step("rejected") == 422  # a refusal needs its reason
        assert [step(s) for s in ("reviewing", "talking", "contract")] == [200] * 3
        assert step("active") == 409 and join().status_code == 422 and branches() == []
        done = join(contract_reference="C-1")
        assert done.status_code == 200, done.get_json()
        assert done.get_json()["application"]["status"] == "active" and len(branches()) == 1
        assert len(self.news(self.person)) == 4

    def test_support_follows_but_never_publishes(self):
        from app.core.staff_access import roles_for_endpoint as roles
        assert "support" in roles(A + "/applications/<int:app_id>/status", "POST") and "support" in roles(A + "/opportunities", "GET")
        for rule in ("/opportunities", "/opportunities/<int:opp_id>/status", "/applications/<int:app_id>/network"):
            assert not roles(A + rule, "POST"), rule
