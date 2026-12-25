import datetime
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from update_prices import build, read_series

CATALOG = {"items": [{"id": "gas", "code": "74714"}, {"id": "milk", "code": "709112"}]}


CSV = """observation_date,APUS23A74714,APU0100709112
2024-05-01,3.0,4.0
2025-02-01,3.1,
2026-02-01,3.5,
2026-03-01,.,
"""


class PricesTest(unittest.TestCase):
    def test_keeps_newest_real_month_and_drops_dead_series(self):
        result = build(CATALOG, read_series(CSV), datetime.date(2026, 4, 1))
        self.assertEqual(result["items"], {"gas": {"S23A": {"price": 3.5, "month": "2026-02", "yearAgo": 3.1}}})

    def test_keeps_a_price_that_was_not_fetched_until_it_is_old(self):
        previous = {"items": {"milk": {"0000": {"price": 4, "month": "2026-01"}, "0100": {"price": 4, "month": "2025-01"}}}}
        result = build(CATALOG, {}, datetime.date(2026, 4, 1), previous)
        self.assertEqual(result["items"], {"milk": {"0000": {"price": 4, "month": "2026-01"}}})


if __name__ == "__main__":
    unittest.main()
