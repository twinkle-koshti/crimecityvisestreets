"""Act 4 ML/analytics tests are retired for the Shadow Hunter replacement phase.

The stealth game intentionally ships without ML or data-science features. The
active persistence/API test suite lives in test_backend.py.
"""

import unittest


class LegacyAct4SuiteRetired(unittest.TestCase):
    def test_legacy_suite_retired(self):
        self.assertTrue(True)


if __name__ == "__main__":
    unittest.main()
