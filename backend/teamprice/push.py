"""Messages to a phone that has the app closed (Web Push). Free, no account anywhere: the server makes its own key pair once.

What travels is only the kind of news, the team's code and title and an amount, encrypted for that one browser. The phone
turns it into a sentence in its own language (web/sw.js).
"""

from __future__ import annotations

import base64
import json
import logging
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from functools import cached_property

log = logging.getLogger("teamprice.push")
WAKE = {"goal", "offer", "want", "decide", "answer_soon", "booked", "failed", "left_out", "rate", "again", "watch", "you_lead", "message", "cancelled",
        "shop_new_team", "outbid", "shop_chosen", "shop_won", "customer_cancelled"}
KEY = "push-key"


class Push:
    def __init__(self, db):
        import py_vapid  # noqa: F401 - without it there are no phone messages, and the server says so at the start
        self.db, self.pool, self._one_key = db, ThreadPoolExecutor(max_workers=4, thread_name_prefix="push"), threading.Lock()

    @cached_property
    def key(self):
        """Read when it is first needed, so the server also starts while the database is away."""
        from py_vapid import Vapid02
        with self._one_key:
            kept = self.db.recall(KEY, 0)
            if not kept:
                new = Vapid02()
                new.generate_keys()
                raw = new.private_key.private_numbers().private_value.to_bytes(32, "big")
                kept = self.db.keep_first(KEY, base64.urlsafe_b64encode(raw).rstrip(b"=").decode(), 2**62)
            return Vapid02.from_raw(kept.encode())

    @cached_property
    def public(self) -> str:
        from cryptography.hazmat.primitives import serialization as ser
        point = self.key.public_key.public_bytes(ser.Encoding.X962, ser.PublicFormat.UncompressedPoint)
        return base64.urlsafe_b64encode(point).rstrip(b"=").decode()

    @staticmethod
    def wanted(kind: str) -> bool:
        return kind in WAKE

    def send(self, subs: list[dict], data: dict) -> None:
        for s in subs:
            self.pool.submit(self._one, s["endpoint"], json.loads(s["keys"]), json.dumps(data, ensure_ascii=False))

    def _one(self, endpoint: str, keys: dict, data: str) -> None:
        from pywebpush import WebPushException, webpush
        try:
            webpush({"endpoint": endpoint, "keys": keys}, data, vapid_private_key=self.key, vapid_claims={"sub": os.environ.get("RENDER_EXTERNAL_URL") or "https://localhost"}, ttl=86400, timeout=10)
        except WebPushException as e:
            if e.response is not None and e.response.status_code in (404, 410):  # the browser took its permission back
                with self.db.tx() as t:
                    t.run("DELETE FROM push WHERE endpoint = ?", endpoint)
            else:
                log.warning("push failed: %s", getattr(e.response, "status_code", type(e).__name__))
        except Exception as e:  # never let one phone stop the others
            log.warning("push failed: %s", type(e).__name__)
