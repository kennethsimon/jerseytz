# Commerce pricing

At quote and confirmation, the commerce service reads variant overrides, product prices and the current personalization configuration from PostgreSQL. It normalizes printing and uses the server's current fee. The checkout total is quantity-weighted merchandise and printing plus the selected delivery amount, all integer TZS. The client sends intent and cannot set any amount. Historical order lines store unit merchandise and printing prices separately.

Promotions and taxable quote breakdowns are future work. The pending-order mode should remain disabled for commercial transactions until the applicable tax and payment handling is configured.
