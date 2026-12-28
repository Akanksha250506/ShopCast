import os
import unittest

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SECRET_KEY"] = "shopcast-unit-test-key"

import main
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import delete, select, text


class AuthAndStockTests(unittest.TestCase):
    def setUp(self):
        self.db = main.SessionLocal()

    def tearDown(self):
        self.db.execute(delete(main.Sale))
        self.db.execute(delete(main.Product))
        self.db.execute(delete(main.User))
        self.db.execute(delete(main.Shop))
        self.db.commit()
        self.db.close()

    def register(self, email="owner@example.com"):
        return main.register(
            main.AuthInput(email=email, password="valid-password", shop_name="Test shop"),
            self.db,
        )

    def test_signup_logs_in_and_checks_for_duplicate_email(self):
        response = self.register()
        self.assertTrue(response["token"])
        self.assertEqual(response["user"]["email"], "owner@example.com")
        user = self.db.scalar(select(main.User).where(main.User.email == "owner@example.com"))
        self.assertNotEqual(user.password_hash, "valid-password")
        self.assertTrue(main.password_matches("valid-password", user.password_hash))

        credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials=response["token"],
        )
        self.assertEqual(main.current_user(credentials, self.db).id, user.id)

        with self.assertRaises(HTTPException) as duplicate_error:
            self.register()
        self.assertEqual(duplicate_error.exception.status_code, 409)

    def test_login_rejects_wrong_password_and_unknown_email(self):
        self.register()
        for invalid_login in (
            main.AuthInput(email="owner@example.com", password="wrong-password"),
            main.AuthInput(email="never-signed-up@example.com", password="valid-password"),
        ):
            with self.assertRaises(HTTPException) as login_error:
                main.login(invalid_login, self.db)
            self.assertEqual(login_error.exception.status_code, 401)

    def test_legacy_unverified_account_can_log_in_without_dropping_data(self):
        response = self.register()
        self.db.execute(text(
            "ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE"
        ))
        self.db.commit()
        stored_flag = self.db.execute(text(
            "SELECT email_verified FROM users WHERE email = 'owner@example.com'"
        )).scalar_one()
        self.assertFalse(stored_flag)

        login_response = main.login(
            main.AuthInput(email="owner@example.com", password="valid-password"),
            self.db,
        )
        self.assertTrue(login_response["token"])
        self.assertEqual(login_response["user"], response["user"])

    def test_unknown_stock_is_not_a_reorder_alert_but_explicit_zero_is(self):
        shop = main.Shop(name="Inventory test")
        self.db.add(shop)
        self.db.flush()
        unknown = main.Product(shop_id=shop.id, name="Uncounted", stock=0, stock_entered=False)
        zero = main.Product(shop_id=shop.id, name="Counted zero", stock=0, stock_entered=True)
        self.db.add_all([unknown, zero])
        self.db.commit()

        dashboard, _, _ = main._forecast_items(self.db, shop.id)
        products = {product["item"]: product for product in dashboard["products"]}
        self.assertFalse(products["Uncounted"]["reorder_alert"])
        self.assertIsNone(products["Uncounted"]["days_until_stockout"])
        self.assertEqual(products["Counted zero"]["alert_message"], "Out of stock")
        self.assertTrue(products["Counted zero"]["reorder_alert"])


if __name__ == "__main__":
    unittest.main()
