"""Storage. The same SQL runs on PostgreSQL (DATABASE_URL, for the published app) and on SQLite (tests, own computer).

Every request does its work in one transaction. A change to a team first takes that team's row (`lock`), so two people
acting in the same second are handled one after the other and no price or place is ever counted twice.
"""

from __future__ import annotations

import json
import logging
import sqlite3
import threading
from contextlib import contextmanager

log = logging.getLogger("teamprice.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, recovery_hash TEXT UNIQUE, name TEXT NOT NULL, lang TEXT NOT NULL,
  place TEXT, created_at BIGINT NOT NULL, seen_at BIGINT NOT NULL, came INTEGER NOT NULL DEFAULT 0,
  missed INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'ok');
CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL UNIQUE, name TEXT NOT NULL, about TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
  kinds TEXT NOT NULL, place TEXT NOT NULL, cc TEXT NOT NULL, currency TEXT NOT NULL, lat DOUBLE PRECISION NOT NULL,
  lon DOUBLE PRECISION NOT NULL, reach_km INTEGER NOT NULL, created_at BIGINT NOT NULL, status TEXT NOT NULL DEFAULT 'ok');
CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, item_code TEXT, title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL, kind TEXT NOT NULL, unit TEXT NOT NULL, size TEXT NOT NULL, currency TEXT NOT NULL, cc TEXT NOT NULL, place TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL, lon DOUBLE PRECISION NOT NULL, reach_km INTEGER NOT NULL, goal INTEGER NOT NULL,
  private INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'open', why TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL, ends_at BIGINT NOT NULL, decide_until BIGINT, winner TEXT, extended INTEGER NOT NULL DEFAULT 0,
  told_soon INTEGER NOT NULL DEFAULT 0, told_goal INTEGER NOT NULL DEFAULT 0, booked_at BIGINT, done_at BIGINT,
  copied_from TEXT, version INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS teams_near ON teams (state, cc, lat, lon);
CREATE INDEX IF NOT EXISTS teams_due ON teams (state, ends_at);
CREATE TABLE IF NOT EXISTS members (
  team_id TEXT NOT NULL, person_id TEXT NOT NULL, qty INTEGER NOT NULL, alone_minor BIGINT, joined_at BIGINT NOT NULL,
  state TEXT NOT NULL DEFAULT 'in', want_minor BIGINT, want_told INTEGER NOT NULL DEFAULT 0, vote TEXT, slot TEXT, answer TEXT NOT NULL DEFAULT '', answered_at BIGINT, most_minor BIGINT,
  contact TEXT NOT NULL DEFAULT '', code TEXT, pay_minor BIGINT, normal_minor BIGINT, served_at BIGINT, missed_at BIGINT,
  stars INTEGER, as_agreed INTEGER, words TEXT, reviewed_at BIGINT, PRIMARY KEY (team_id, person_id));
CREATE INDEX IF NOT EXISTS members_person ON members (person_id);
CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY, team_id TEXT NOT NULL, shop_id TEXT NOT NULL, tiers TEXT NOT NULL, fees TEXT NOT NULL,
  includes TEXT NOT NULL DEFAULT '', slots TEXT NOT NULL, pay_when TEXT NOT NULL, min_qty INTEGER NOT NULL, max_qty INTEGER,
  max_cut BIGINT NOT NULL DEFAULT 0, cut BIGINT NOT NULL DEFAULT 0, first_minor BIGINT NOT NULL, state TEXT NOT NULL DEFAULT 'open', auto INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, UNIQUE (team_id, shop_id));
CREATE INDEX IF NOT EXISTS offers_shop ON offers (shop_id);
CREATE TABLE IF NOT EXISTS moves (
  id TEXT PRIMARY KEY, team_id TEXT NOT NULL, offer_id TEXT, at BIGINT NOT NULL, what TEXT NOT NULL, qty INTEGER NOT NULL,
  people INTEGER NOT NULL, unit_minor BIGINT, total_minor BIGINT);
CREATE INDEX IF NOT EXISTS moves_team ON moves (team_id, at);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY, team_id TEXT NOT NULL, person_id TEXT NOT NULL, as_shop TEXT, body TEXT NOT NULL, at BIGINT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS messages_team ON messages (team_id, at);
CREATE TABLE IF NOT EXISTS news (
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, team_id TEXT, kind TEXT NOT NULL, data TEXT NOT NULL, at BIGINT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS news_person ON news (person_id, at);
CREATE TABLE IF NOT EXISTS asked (
  team_id TEXT NOT NULL, shop_key TEXT NOT NULL, name TEXT NOT NULL, person_id TEXT NOT NULL, how TEXT NOT NULL,
  at BIGINT NOT NULL, PRIMARY KEY (team_id, shop_key));
CREATE TABLE IF NOT EXISTS watches (
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, item_code TEXT, title TEXT NOT NULL, theme TEXT NOT NULL, cc TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL, lon DOUBLE PRECISION NOT NULL, reach_km INTEGER NOT NULL, at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS standing (
  id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, item_code TEXT NOT NULL, title TEXT NOT NULL, offer TEXT NOT NULL,
  live INTEGER NOT NULL DEFAULT 1, at BIGINT NOT NULL, UNIQUE (shop_id, item_code));
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, target_kind TEXT NOT NULL, target_id TEXT NOT NULL, why TEXT NOT NULL,
  at BIGINT NOT NULL, UNIQUE (person_id, target_kind, target_id));
CREATE TABLE IF NOT EXISTS blocks (person_id TEXT NOT NULL, blocked TEXT NOT NULL, PRIMARY KEY (person_id, blocked));
CREATE TABLE IF NOT EXISTS push (endpoint TEXT PRIMARY KEY, person_id TEXT NOT NULL, keys TEXT NOT NULL, at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS repeats (
  person_id TEXT NOT NULL, team_id TEXT NOT NULL, every_days INTEGER NOT NULL, next_at BIGINT NOT NULL, PRIMARY KEY (person_id, team_id));
CREATE TABLE IF NOT EXISTS kept (name TEXT PRIMARY KEY, value TEXT NOT NULL, until BIGINT NOT NULL);
"""
# Columns that came after the first version: a database that is in use already gets them at the next start.
LATER = (("offers", "firm", "INTEGER NOT NULL DEFAULT 0"),)  # 1: the shop cannot take this price back as a typing mistake any more


class Tx:
    """One transaction. Rows come back as dicts. SQL is written with ? for values."""

    def __init__(self, raw, postgres: bool):
        self._raw, self.postgres = raw, postgres
        self.after: list = []  # what to do once everything is saved, for example messages to phones

    def _go(self, sql: str, args):
        cur = self._raw.cursor()
        cur.execute(sql.replace("?", "%s") if self.postgres else sql, args)
        return cur

    def run(self, sql: str, *args) -> int:
        """Change something; returns how many rows changed."""
        return self._go(sql, args).rowcount

    def all(self, sql: str, *args) -> list[dict]:
        cur = self._go(sql, args)
        names = [c[0] for c in cur.description]
        return [dict(zip(names, row)) for row in cur.fetchall()]

    def one(self, sql: str, *args) -> dict | None:
        rows = self.all(sql, *args)
        return rows[0] if rows else None

    def add(self, table: str, **values) -> None:
        self.run(f"INSERT INTO {table} ({', '.join(values)}) VALUES ({', '.join('?' * len(values))})", *values.values())

    def put(self, table: str, key: dict, **values) -> int:
        return self.run(f"UPDATE {table} SET {', '.join(f'{k} = ?' for k in values)} WHERE {' AND '.join(f'{k} = ?' for k in key)}",
                        *values.values(), *key.values())

    def lock(self, table: str, row_id: str) -> dict | None:
        """The row, held for this transaction: nobody else can change it until we are done."""
        return self.one(f"SELECT * FROM {table} WHERE id = ?" + (" FOR UPDATE" if self.postgres else ""), row_id)


class DB:
    def __init__(self, url: str = ""):
        self.uses, self._counting = 0, threading.Lock()  # how often people's requests came here, see Service.wanted
        self._ready, self._first = False, threading.Lock()
        self.postgres = url.startswith(("postgres://", "postgresql://"))
        if self.postgres:
            from psycopg_pool import ConnectionPool
            # min_size 0: a free database may go to sleep when nobody uses the app; check: a connection it dropped is replaced;
            # prepare_threshold None: a doorkeeper that shares connections (PgBouncer) would mix prepared statements up.
            self.pool = ConnectionPool(url, min_size=0, max_size=8, max_idle=240, timeout=12, open=True, kwargs={"prepare_threshold": None},
                                       check=ConnectionPool.check_connection)
        else:
            self._lock = threading.RLock()
            self._raw = sqlite3.connect(url or ":memory:", check_same_thread=False, isolation_level=None)
            self._raw.execute("PRAGMA foreign_keys = ON")
            if url:
                self._raw.execute("PRAGMA journal_mode = WAL")

    def _tables(self) -> None:
        """Before the first use, not at the start: the server must also start while the database cannot be reached."""
        with self._first:
            if self._ready:
                return
            with self._tx() as t:
                for statement in SCHEMA.split(";\n"):
                    if statement.strip():
                        t.run(statement)
                for table, column, kind in LATER:
                    if self.postgres:
                        t.run(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {kind}")
                    elif not any(c["name"] == column for c in t.all(f"PRAGMA table_info({table})")):
                        t.run(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")
            self._ready = True

    @contextmanager
    def tx(self, count: bool = True):
        if not self._ready:
            self._tables()
        try:
            with self._tx() as t:
                yield t
            for do in t.after:  # only when everything is saved
                do()
        finally:  # after the end, so that whoever sees the new number also sees what was saved
            if count:
                with self._counting:
                    self.uses += 1

    @contextmanager
    def _tx(self):
        if self.postgres:
            with self.pool.connection() as raw:  # commits at the end, rolls back on an error
                yield Tx(raw, True)
            return
        with self._lock:
            self._raw.execute("BEGIN IMMEDIATE")
            try:
                yield Tx(self._raw, False)
                self._raw.execute("COMMIT")
            except BaseException:
                self._raw.execute("ROLLBACK")
                raise

    def close(self) -> None:
        self.pool.close() if self.postgres else self._raw.close()

    # ---- small things kept for a while: answers of other services, keys the server makes for itself
    def recall(self, name: str, now: int):
        with self.tx() as t:
            row = t.one("SELECT value FROM kept WHERE name = ? AND until > ?", name, now)
        return json.loads(row["value"]) if row else None

    def keep_first(self, name: str, value, until: int):
        """Keep it unless there is one already; returns the one that counts, also when two ask at once."""
        with self.tx() as t:
            t.run("INSERT INTO kept (name, value, until) VALUES (?, ?, ?) ON CONFLICT (name) DO NOTHING", name, json.dumps(value, ensure_ascii=False), until)
            return json.loads(t.one("SELECT value FROM kept WHERE name = ?", name)["value"])

    def keep(self, name: str, value, until: int) -> None:
        with self.tx() as t:
            t.run("INSERT INTO kept (name, value, until) VALUES (?, ?, ?) "
                  "ON CONFLICT (name) DO UPDATE SET value = excluded.value, until = excluded.until",
                  name, json.dumps(value, ensure_ascii=False), until)
