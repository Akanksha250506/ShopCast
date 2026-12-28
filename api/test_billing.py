import asyncio
import os
import unittest
from datetime import date
from decimal import Decimal

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SECRET_KEY"] = "shopcast-billing-test-key"

import main
from fastapi import HTTPException
from sqlalchemy import delete, select, text


class BillingTests(unittest.TestCase):
    def setUp(self):
        self.db = main.SessionLocal()
        self.shop = main.Shop(name="Billing test shop")
        self.db.add(self.shop)
        self.db.flush()
        self.user = main.User(
            shop_id=self.shop.id,
            email="billing@example.com",
            password_hash=main.password_digest("valid-password"),
        )
        self.db.add(self.user)
        self.product = main.Product(
            shop_id=self.shop.id,
            name="Notebook",
            stock=10,
            stock_entered=True,
            price=Decimal("10.00"),
        )
        self.db.add(self.product)
        self.db.commit()

    def tearDown(self):
        self.db.rollback()
        self.db.execute(delete(main.BillLine))
        self.db.execute(delete(main.Bill))
        self.db.execute(delete(main.Sale))
        self.db.execute(delete(main.Product))
        self.db.execute(delete(main.User))
        self.db.execute(delete(main.Shop))
        self.db.commit()
        self.db.close()

    def create_bill(self, quantity="2"):
        body = main.BillCreateInput(
            lines=[
                main.BillLineInput(
                    product_id=self.product.id,
                    quantity=Decimal(quantity),
                    unit_price=Decimal("10.00"),
                )
            ],
            discount_percent=Decimal("10"),
            tax_percent=Decimal("5"),
        )
        return asyncio.run(main.create_bill(body, self.user, self.db))

    def test_bill_total_stock_forecast_and_cancellation(self):
        created = self.create_bill()
        self.assertRegex(created["bill_number"], r"^SC-\d{8}-\d{8,}$")
        self.assertEqual(created["subtotal"], "20.00")
        self.assertEqual(created["discount_amount"], "2.00")
        self.assertEqual(created["taxable_amount"], "18.00")
        self.assertEqual(created["tax_amount"], "0.90")
        self.assertEqual(created["total"], "18.90")
        self.db.refresh(self.product)
        self.assertEqual(self.product.stock, 8)

        forecast, _, _ = main._forecast_items(self.db, self.shop.id)
        self.assertEqual(sum(point["units"] for point in forecast["sales"]), 2)
        pdf = main.bill_pdf(created["id"], self.user, self.db)
        self.assertTrue(pdf.body.startswith(b"%PDF"))

        cancelled = asyncio.run(main.cancel_bill(created["id"], self.user, self.db))
        self.assertEqual(cancelled["status"], "cancelled")
        self.db.refresh(self.product)
        self.assertEqual(self.product.stock, 10)
        report = main.report_payload(
            self.db,
            self.shop.id,
            date.today(),
            date.today(),
        )
        self.assertEqual(report["bill_count"], 0)
        self.assertEqual(report["sales_total"], "0.00")
        self.assertEqual(report["units_sold"], "0")
        forecast_after_cancel, _, _ = main._forecast_items(self.db, self.shop.id)
        self.assertEqual(forecast_after_cancel["sales"], [])

    def test_overselling_is_rejected_without_partial_bill_or_stock_change(self):
        with self.assertRaises(HTTPException) as error:
            self.create_bill("10.001")
        self.assertEqual(error.exception.status_code, 409)
        self.db.refresh(self.product)
        self.assertEqual(self.product.stock, 10)
        self.assertEqual(self.db.scalar(select(main.Bill.id)), None)

        empty_product = main.Product(
            shop_id=self.shop.id,
            name="Empty shelf",
            stock=0,
            stock_entered=True,
            price=Decimal("3.00"),
        )
        self.db.add(empty_product)
        self.db.commit()
        multi_line_body = main.BillCreateInput(
            lines=[
                main.BillLineInput(
                    product_id=self.product.id,
                    quantity=Decimal("1"),
                    unit_price=Decimal("10.00"),
                ),
                main.BillLineInput(
                    product_id=empty_product.id,
                    quantity=Decimal("1"),
                    unit_price=Decimal("3.00"),
                ),
            ],
        )
        with self.assertRaises(HTTPException):
            asyncio.run(main.create_bill(multi_line_body, self.user, self.db))
        self.db.refresh(self.product)
        self.db.refresh(empty_product)
        self.assertEqual((self.product.stock, empty_product.stock), (10, 0))
        self.assertEqual(self.db.scalar(select(main.Bill.id)), None)

    def test_low_stock_and_price_less_imports_do_not_create_revenue(self):
        main.import_csv(
            f"date,item,units\n{date.today().isoformat()},Unpriced item,5\n".encode(),
            self.db,
            self.shop.id,
        )
        unpriced = self.db.scalar(select(main.Product).where(
            main.Product.shop_id == self.shop.id,
            main.Product.name == "Unpriced item",
        ))
        self.assertIsNone(unpriced.price)
        out_of_stock = main.Product(
            shop_id=self.shop.id,
            name="Empty shelf",
            stock=0,
            stock_entered=True,
            price=None,
        )
        self.db.add(out_of_stock)
        self.db.commit()

        report = main.report_payload(self.db, self.shop.id, date.today(), date.today())
        self.assertEqual(report["sales_total"], "0.00")
        self.assertEqual(report["bill_count"], 0)
        self.assertEqual(report["units_sold"], "5")
        self.assertIn("Empty shelf", [row["item"] for row in report["low_stock"]])
        self.assertNotIn("Unpriced item", [row["item"] for row in report["low_stock"]])

        csv_response = main.reports_csv(date.today(), date.today(), self.user, self.db)
        pdf_response = main.reports_pdf(date.today(), date.today(), self.user, self.db)
        self.assertIn(b"Revenue includes active bills only", csv_response.body)
        self.assertTrue(pdf_response.body.startswith(b"%PDF"))

    def test_bills_and_details_are_scoped_to_the_shop(self):
        created = self.create_bill()
        other_shop = main.Shop(name="Other shop")
        self.db.add(other_shop)
        self.db.flush()
        other_user = main.User(
            shop_id=other_shop.id,
            email="other@example.com",
            password_hash=main.password_digest("other-password"),
        )
        self.db.add(other_user)
        self.db.commit()

        self.assertEqual([bill["id"] for bill in main.list_bills(self.user, self.db)], [created["id"]])
        self.assertEqual(main.list_bills(other_user, self.db), [])
        with self.assertRaises(HTTPException) as error:
            main.get_bill(created["id"], other_user, self.db)
        self.assertEqual(error.exception.status_code, 404)

    def test_legacy_product_migration_preserves_rows_and_leaves_price_unknown(self):
        legacy_engine = main.create_engine("sqlite://")
        with legacy_engine.begin() as connection:
            connection.execute(text(
                "CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, stock FLOAT NOT NULL)"
            ))
            connection.execute(text(
                "INSERT INTO products (id, name, stock) VALUES (1, 'Known stock', 4), (2, 'Unknown stock', 0)"
            ))

        original_engine = main.engine
        main.engine = legacy_engine
        try:
            main.migrate_schema()
        finally:
            main.engine = original_engine

        with legacy_engine.connect() as connection:
            rows = list(connection.execute(text(
                "SELECT id, name, stock, stock_entered, price FROM products ORDER BY id"
            )))
        self.assertEqual(
            [(row.id, row.name, row.stock, row.stock_entered, row.price) for row in rows],
            [(1, "Known stock", 4.0, 1, None), (2, "Unknown stock", 0.0, 0, None)],
        )
        legacy_engine.dispose()


if __name__ == "__main__":
    unittest.main()
