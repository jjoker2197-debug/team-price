"""The price maths. Pure functions, whole numbers only, no database, no clock.

Money is always an integer count of the currency's smallest unit (paise, cents, yen), so nothing is ever rounded
by a floating point number. The rules every function here keeps, checked with random cases in tests/test_deal.py:

  1. What the members pay adds up to exactly what the shop gets.
  2. An offer only ever gets cheaper: `cut` never goes down and never passes what the shop allowed.
  3. The cheapest offer counts every fee, not only the headline price.
  4. Nobody is booked at more than the most they agreed to pay.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace

# Digits after the point per currency (ISO 4217). Everything not listed has two.
_EXPONENT = {**dict.fromkeys("BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF".split(), 0),
             **dict.fromkeys("BHD IQD JOD KWD LYD OMR TND".split(), 3)}
FEE_PER = ("unit", "person", "team")
MOST_MONEY = 10**13  # per amount, far above any real price, and safe in every database and in JavaScript


def exponent(currency: str) -> int:
    return _EXPONENT.get(currency, 2)


@dataclass(frozen=True)
class Offer:
    """tiers: ((from this many, price for one), ...), starting at 1, prices never rising with the number."""
    id: str
    tiers: tuple[tuple[int, int], ...]
    fees: tuple[tuple[str, int, str], ...] = ()  # (what for, amount, per unit | person | team)
    min_qty: int = 1
    max_qty: int | None = None
    max_cut: int = 0   # private: how much lower per unit the app may go for the shop, to stay the cheapest
    cut: int = 0       # how much lower it went already
    since: int = 0     # when the offer came in: the earlier one wins a tie


@dataclass(frozen=True)
class Part:
    """One member's share of an order."""
    who: str
    qty: int
    most: int | None = None  # the most this member agreed to pay in all


@dataclass(frozen=True)
class Quote:
    qty: int
    people: int
    unit: int                 # price for one, after the cut, without fees
    total: int                # everything the whole team pays
    each: dict[str, int] = field(default_factory=dict)  # what each member pays, all fees in


def problem(offer: Offer) -> str | None:
    """Why this offer cannot be taken, as a short code, or None when it is sound."""
    t = offer.tiers
    if not 1 <= len(t) <= 8 or t[0][0] != 1:
        return "tiers_start"
    if any(b[0] <= a[0] for a, b in zip(t, t[1:])):
        return "tiers_order"
    if any(b[1] > a[1] for a, b in zip(t, t[1:])):
        return "tiers_rise"
    if any(not 0 < price <= MOST_MONEY for _, price in t):
        return "price"
    if len(offer.fees) > 6 or any(per not in FEE_PER or not 0 <= amount <= MOST_MONEY for _, amount, per in offer.fees):
        return "fees"
    if not 0 <= offer.cut <= offer.max_cut < t[-1][1]:
        return "cut"
    if offer.min_qty < 1 or (offer.max_qty is not None and offer.max_qty < offer.min_qty):
        return "qty"
    return None


def fits(offer: Offer, qty: int) -> bool:
    """Can this shop serve the whole team?"""
    return offer.min_qty <= qty and (offer.max_qty is None or qty <= offer.max_qty)


def room(offer: Offer, qty: int) -> int:
    """How many of these can be ordered from this shop."""
    return qty if offer.max_qty is None else min(qty, offer.max_qty)


def unit_price(offer: Offer, qty: int, cut: int | None = None) -> int:
    """Price for one when this many are ordered. A shop that takes ten never has to give its price for twenty."""
    price, qty = offer.tiers[0][1], room(offer, qty)
    for from_qty, tier_price in offer.tiers:
        if qty >= from_qty:
            price = tier_price
    return price - (offer.cut if cut is None else cut)


def total(offer: Offer, qty: int, people: int, cut: int | None = None) -> int:
    """What a team pays in all, every fee included."""
    if qty <= 0 or people <= 0:
        return 0
    amount = unit_price(offer, qty, cut) * qty
    for _, fee, per in offer.fees:
        amount += fee * {"unit": qty, "person": people, "team": 1}[per]
    return amount


def split(amount: int, weights: list[int]) -> list[int]:
    """Share an amount by weight so the shares add up to it exactly (largest remainder; ties go to the earlier one)."""
    whole = sum(weights)
    if whole <= 0:
        raise ValueError("nothing to share by")
    shares = [amount * w // whole for w in weights]
    left = amount - sum(shares)
    order = sorted(range(len(weights)), key=lambda i: (-(amount * weights[i] % whole), i))
    for i in order[:left]:
        shares[i] += 1
    return shares


def quote(offer: Offer, parts: list[Part]) -> Quote:
    """What everybody pays if exactly these members buy."""
    if not parts:
        return Quote(0, 0, unit_price(offer, 1), 0)
    qty = sum(p.qty for p in parts)
    unit = unit_price(offer, qty)
    per_unit = unit + sum(f for _, f, per in offer.fees if per == "unit")
    per_person = sum(f for _, f, per in offer.fees if per == "person")
    shared = split(sum(f for _, f, per in offer.fees if per == "team"), [p.qty for p in parts])
    each = {p.who: per_unit * p.qty + per_person + s for p, s in zip(parts, shared)}
    return Quote(qty, len(parts), unit, sum(each.values()), each)


def at_most(offer: Offer, mine: int, qty: int) -> int:
    """The most somebody who wants `mine` can pay as long as at least `qty` are ordered in all.

    A share of a cost for the whole team is rounded up here: who pays the odd coin depends on who else buys."""
    qty = max(mine, room(offer, qty))
    fee = {per: sum(f for _, f, p in offer.fees if p == per) for per in FEE_PER}
    return (unit_price(offer, qty) + fee["unit"]) * mine + fee["person"] - (-fee["team"] * mine // qty)


def alone(offer: Offer, qty: int) -> int:
    """What this shop asks from one person buying without the team: its first price, before any cut, all fees in."""
    return (offer.tiers[0][1] * qty + sum(f * {"unit": qty, "person": 1, "team": 1}[per] for _, f, per in offer.fees))


def _step(unit: int, currency: str) -> int:
    """The smallest sensible price drop: one whole coin for bigger prices, not one paisa."""
    one = 10 ** exponent(currency)
    return one * 10 if unit >= 1000 * one else one if unit >= 10 * one else max(1, one // 20)


def compete(offers: list[Offer], qty: int, people: int, currency: str, firm: set[str] | None = None) -> dict[str, int]:
    """Lower the prices for every shop that allowed it, like bidding for them. Returns {offer id: new cut} for changes.

    The shop that can go lowest ends just under the best the others can do, or stays where it is if it is already there.
    The others end at their own lowest price. No shop ever goes lower than it allowed, and no price goes back up.

    firm: the offers that stand for good. Any other one may still be a typing mistake: it goes lower against the firm ones
    as they are, but nobody else goes lower because of it.
    """
    if firm is not None and any(o.id not in firm for o in offers):
        sure = [o for o in offers if o.id in firm]
        cuts = compete(sure, qty, people, currency)
        fixed = [replace(o, cut=cuts.get(o.id, o.cut), max_cut=cuts.get(o.id, o.cut)) for o in sure]
        for o in offers:
            if o.id not in firm and fixed:
                cuts |= compete([*fixed, o], qty, people, currency)
        return cuts
    if qty <= 0 or people <= 0 or len(offers) < 2:
        return {}
    lowest = {o.id: total(o, qty, people, o.max_cut) for o in offers}
    ranked = sorted(offers, key=lambda o: (lowest[o.id], o.since, o.id))
    best, rivals = ranked[0], ranked[1:]
    new = {o.id: o.max_cut for o in rivals}
    target = min(lowest[o.id] for o in rivals)  # the best the others can do
    now = total(best, qty, people)
    if now >= target:
        need = -(-(now - target + 1) // qty)  # rounded up
        step = _step(unit_price(best, qty), currency)
        new[best.id] = min(best.max_cut, best.cut + -(-need // step) * step)
    before = {o.id: o.cut for o in offers}
    return {i: c for i, c in new.items() if c != before[i]}


def rank(offers: list[Offer], qty: int, people: int) -> list[Offer]:
    """Best first: offers that can take the whole team, then the lowest price with every fee in, then the earliest."""
    def key(o: Offer):
        return (not fits(o, qty), total(o, max(qty, 1), max(people, 1)), o.since, o.id)
    return sorted(offers, key=key)


def winner(offers: list[Offer], qty: int, people: int, votes: dict[str, int]) -> Offer | None:
    """The offer the team decides on. The lowest price wins, unless more than half of all members want another one."""
    able = [o for o in offers if o.min_qty <= qty]
    if not able:
        return None
    for o in able:
        if votes.get(o.id, 0) * 2 > people:
            return o
    return rank(able, qty, people)[0]


def settle(offer: Offer, yes: list[Part]) -> tuple[list[Part], Quote]:
    """Who is booked, and what each pays, once everybody has answered.

    Fewer buyers can mean a higher price. Whoever would then pay more than they agreed to is left out, and the price is
    worked out again, until everybody left is fine with it. Returns nobody when too few are left for the shop.
    """
    parts = list(yes)
    while parts:
        q = quote(offer, parts)
        stay = [p for p in parts if p.most is None or q.each[p.who] <= p.most]
        if len(stay) == len(parts):
            break
        parts = stay
    if not parts or sum(p.qty for p in parts) < offer.min_qty:
        return [], Quote(0, 0, unit_price(offer, 1), 0)
    return parts, quote(offer, parts)


def with_cut(offer: Offer, cut: int) -> Offer:
    return replace(offer, cut=max(offer.cut, min(cut, offer.max_cut)))
