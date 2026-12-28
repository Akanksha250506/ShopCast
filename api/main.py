import base64
import csv
import hashlib
import hmac
import io
import json
import math
import os
import secrets
import time
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Annotated

import numpy as np
import pandas as pd
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, Numeric, String, UniqueConstraint, create_engine, func, inspect, select, text, update
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from model import MIN_DAYS, forecast
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

MAX_BYTES = 2_000_000
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7
SECRET_KEY = os.getenv("SECRET_KEY")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./shopcast.db")
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg://", 1)
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg://", 1)

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Shop(Base):
    __tablename__ = "shops"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))


class User(Base):
    __tablename__ = "users"
    __table_args__ = (UniqueConstraint("email", name="uq_users_email"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    email: Mapped[str] = mapped_column(String(320))
    password_hash: Mapped[str] = mapped_column(String(256))


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (UniqueConstraint("shop_id", "name", name="uq_products_shop_name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    stock: Mapped[float] = mapped_column(Float, default=0)
    stock_entered: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    lead_days: Mapped[int] = mapped_column(Integer, default=3)


class Sale(Base):
    __tablename__ = "sales"
    __table_args__ = (UniqueConstraint("product_id", "date", name="uq_sales_product_date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    date: Mapped[date] = mapped_column(Date)
    units: Mapped[float] = mapped_column(Float)


class Bill(Base):
    __tablename__ = "bills"
    __table_args__ = (UniqueConstraint("bill_number", name="uq_bills_bill_number"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    bill_number: Mapped[str] = mapped_column(String(40))
    bill_date: Mapped[date] = mapped_column(Date, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(16))
    subtotal: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    discount_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    discount_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    taxable_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    tax_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    tax_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    total: Mapped[Decimal] = mapped_column(Numeric(14, 2))


class BillLine(Base):
    __tablename__ = "bill_lines"

    id: Mapped[int] = mapped_column(primary_key=True)
    bill_id: Mapped[int] = mapped_column(ForeignKey("bills.id"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    item_name: Mapped[str] = mapped_column(String(160))
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    line_subtotal: Mapped[Decimal] = mapped_column(Numeric(14, 2))


Base.metadata.create_all(engine)


def migrate_schema():
    additions = {
        "products": {
            "stock_entered": "BOOLEAN NOT NULL DEFAULT FALSE",
            "price": "NUMERIC(12, 2)",
        },
    }
    with engine.begin() as connection:
        for table_name, columns in additions.items():
            if not inspect(connection).has_table(table_name):
                continue
            present = {column["name"] for column in inspect(connection).get_columns(table_name)}
            for column_name, declaration in columns.items():
                if column_name not in present:
                    connection.execute(text(
                        f"ALTER TABLE {table_name} ADD COLUMN {column_name} {declaration}"
                    ))
                    if table_name == "products" and column_name == "stock_entered":
                        connection.execute(text(
                            "UPDATE products SET stock_entered = TRUE WHERE stock > 0"
                        ))


migrate_schema()

app = FastAPI(title="ShopCast API")
origins = [
    origin.strip()
    for origin in os.getenv(
        "WEB_ORIGIN", "http://localhost:3000,http://127.0.0.1:3000"
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

bearer = HTTPBearer(auto_error=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def encode_token(payload: dict) -> str:
    if not SECRET_KEY:
        raise RuntimeError("Set SECRET_KEY in the API environment before using authentication.")
    header = base64.urlsafe_b64encode(b'{"alg":"HS256","typ":"JWT"}').rstrip(b"=").decode()
    body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).rstrip(b"=").decode()
    unsigned = f"{header}.{body}"
    signature = hmac.new(SECRET_KEY.encode(), unsigned.encode(), hashlib.sha256).digest()
    return f"{unsigned}.{base64.urlsafe_b64encode(signature).rstrip(b'=').decode()}"


def decode_token(token: str) -> dict:
    if not SECRET_KEY:
        raise RuntimeError("Set SECRET_KEY in the API environment before using authentication.")
    try:
        header, body, signature = token.split(".")
        unsigned = f"{header}.{body}"
        expected = hmac.new(SECRET_KEY.encode(), unsigned.encode(), hashlib.sha256).digest()
        supplied = base64.urlsafe_b64decode(signature + "=" * (-len(signature) % 4))
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        if not hmac.compare_digest(expected, supplied) or payload["exp"] < time.time():
            raise ValueError("Invalid or expired token")
        return payload
    except (ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired session. Please sign in again.") from exc


def password_digest(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"{base64.urlsafe_b64encode(salt).decode()}:{base64.urlsafe_b64encode(digest).decode()}"


def password_matches(password: str, stored: str) -> bool:
    salt_text, digest_text = stored.split(":", 1)
    salt = base64.urlsafe_b64decode(salt_text)
    expected = base64.urlsafe_b64decode(digest_text)
    actual = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return hmac.compare_digest(expected, actual)


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Sign in to access your shop.")
    payload = decode_token(credentials.credentials)
    user = db.get(User, int(payload["sub"]))
    if user is None or user.shop_id != int(payload["shop"]):
        raise HTTPException(status_code=401, detail="This session is no longer valid.")
    return user


class AuthInput(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=256)
    shop_name: str | None = Field(default=None, min_length=1, max_length=120)


class SaleInput(BaseModel):
    item: str = Field(min_length=1, max_length=160)
    date: date
    units: float = Field(gt=0)


class BillLineInput(BaseModel):
    product_id: int = Field(gt=0)
    quantity: Decimal = Field(gt=0, max_digits=12, decimal_places=3)
    unit_price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)


class BillCreateInput(BaseModel):
    lines: list[BillLineInput] = Field(min_length=1, max_length=100)
    discount_percent: Decimal = Field(default=Decimal("0"), ge=0, le=100, max_digits=5, decimal_places=2)
    tax_percent: Decimal = Field(default=Decimal("0"), ge=0, max_digits=5, decimal_places=2)


class ProductUpdate(BaseModel):
    stock: float = Field(ge=0)
    lead_days: int = Field(ge=0, le=365)
    price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)


class Connections:
    def __init__(self):
        self.by_shop: dict[int, set[WebSocket]] = defaultdict(set)

    async def connect(self, shop_id: int, websocket: WebSocket):
        await websocket.accept()
        self.by_shop[shop_id].add(websocket)

    def disconnect(self, shop_id: int, websocket: WebSocket):
        self.by_shop[shop_id].discard(websocket)
        if not self.by_shop[shop_id]:
            self.by_shop.pop(shop_id, None)

    async def broadcast(self, shop_id: int, message: dict):
        failed = []
        for connection in tuple(self.by_shop.get(shop_id, ())):
            try:
                await connection.send_json(message)
            except (RuntimeError, WebSocketDisconnect):
                failed.append(connection)
        for connection in failed:
            self.disconnect(shop_id, connection)


connections = Connections()


def auth_response(user: User, shop: Shop) -> dict:
    token = encode_token({"sub": user.id, "shop": shop.id, "exp": time.time() + TOKEN_TTL_SECONDS})
    return {"token": token, "user": {"email": user.email, "shop_name": shop.name}}


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/auth/register")
def register(body: AuthInput, db: Session = Depends(get_db)):
    if not SECRET_KEY:
        raise HTTPException(503, "Authentication is not configured. Set SECRET_KEY in the API environment.")
    email = body.email.strip().lower()
    if "@" not in email:
        raise HTTPException(400, "Enter a valid email address.")
    if not body.shop_name or not body.shop_name.strip():
        raise HTTPException(400, "Enter a shop name.")
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists.")
    shop = Shop(name=body.shop_name.strip())
    db.add(shop)
    db.flush()
    user = User(
        shop_id=shop.id,
        email=email,
        password_hash=password_digest(body.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return auth_response(user, shop)


@app.post("/auth/login")
def login(body: AuthInput, db: Session = Depends(get_db)):
    if not SECRET_KEY:
        raise HTTPException(503, "Authentication is not configured. Set SECRET_KEY in the API environment.")
    user = db.scalar(select(User).where(User.email == body.email.strip().lower()))
    if user is None or not password_matches(body.password, user.password_hash):
        raise HTTPException(401, "Email or password is incorrect.")
    shop = db.get(Shop, user.shop_id)
    return auth_response(user, shop)


@app.get("/auth/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    shop = db.get(Shop, user.shop_id)
    return {"email": user.email, "shop_name": shop.name}


def _forecast_items(db: Session, shop_id: int) -> tuple[dict, list[Product], list[Sale]]:
    products = list(db.scalars(select(Product).where(Product.shop_id == shop_id).order_by(Product.name)))
    sales = list(db.scalars(select(Sale).where(Sale.shop_id == shop_id).order_by(Sale.date)))
    billed_sales = list(db.execute(
        select(Bill.bill_date, BillLine.product_id, BillLine.quantity)
        .join(Bill, Bill.id == BillLine.bill_id)
        .where(Bill.shop_id == shop_id, Bill.status == "active")
    ))
    item_names = {product.id: product.name for product in products}
    rows = [
        {"date": sale.date, "item": item_names[sale.product_id], "units": sale.units}
        for sale in sales
    ]
    rows.extend(
        {"date": bill_date, "item": item_names[product_id], "units": float(quantity)}
        for bill_date, product_id, quantity in billed_sales
    )
    forecast_result = {"items": [], "accuracy": {"weeks_evaluated": 0, "model_error_pct": None, "baseline_error_pct": None, "by_item": {}}}
    if rows:
        frame = pd.DataFrame(rows)
        spans = frame.groupby("item")["date"].agg(["min", "max"])
        spans["min"] = pd.to_datetime(spans["min"])
        spans["max"] = pd.to_datetime(spans["max"])
        enough_history = spans.index[(spans["max"] - spans["min"]).dt.days >= MIN_DAYS - 1]
        if len(enough_history):
            forecast_result = forecast(frame[frame["item"].isin(enough_history)].copy())
    predicted = {row["item"]: row for row in forecast_result["items"]}
    daily_actual = defaultdict(float)
    for sale in sales:
        daily_actual[sale.date.isoformat()] += sale.units
    for bill_date, _, quantity in billed_sales:
        daily_actual[bill_date.isoformat()] += float(quantity)
    end_date = max(
        [sale.date for sale in sales] + [bill_date for bill_date, _, _ in billed_sales],
        default=None,
    )
    sales_chart = []
    if end_date:
        for offset in range(29, -1, -1):
            day = end_date - timedelta(days=offset)
            sales_chart.append({"date": day.isoformat(), "units": round(daily_actual[day.isoformat()], 1)})

    products_response = []
    forecast_chart = []
    for product in products:
        prediction = predicted.get(product.name)
        daily = prediction["daily"] if prediction else []
        weekly_demand = prediction["next_week"] if prediction else None
        days_until_stockout = None
        projected_demand = sum(day["units"] for day in daily)
        if product.stock_entered and daily and projected_demand > 0 and product.stock <= 0:
            days_until_stockout = 0
        elif product.stock_entered and daily and projected_demand > 0:
            remaining = product.stock
            for index, day in enumerate(daily, start=1):
                remaining -= day["units"]
                if remaining <= 0:
                    days_until_stockout = index
                    break
            if days_until_stockout is None:
                average_daily = sum(day["units"] for day in daily) / len(daily)
                if average_daily > 0:
                    days_until_stockout = 7 + max(1, math.ceil((product.stock - projected_demand) / average_daily))
        alert = product.stock_entered and (
            product.stock <= 0
            or (days_until_stockout is not None and days_until_stockout <= product.lead_days)
        )
        products_response.append({
            "id": product.id,
            "item": product.name,
            "stock": product.stock,
            "stock_entered": product.stock_entered,
            "price": money_text(product.price) if product.price is not None else None,
            "lead_days": product.lead_days,
            "next_week": weekly_demand,
            "daily": daily,
            "days_until_stockout": days_until_stockout,
            "reorder_alert": alert,
            "alert_message": (
                "Out of stock"
                if product.stock_entered and product.stock <= 0
                else f"Will run out in {days_until_stockout} days" if alert else None
            ),
            "model_error_pct": forecast_result["accuracy"]["by_item"].get(product.name, {}).get("model_error_pct"),
            "baseline_error_pct": forecast_result["accuracy"]["by_item"].get(product.name, {}).get("baseline_error_pct"),
        })
        if prediction:
            for day in daily:
                forecast_chart.append(day)
    forecast_by_day = defaultdict(float)
    for day in forecast_chart:
        forecast_by_day[day["date"]] += day["units"]
    forecast_series = [{"date": day, "units": round(units, 1)} for day, units in sorted(forecast_by_day.items())]
    return {
        "shop_name": db.get(Shop, shop_id).name,
        "products": products_response,
        "sales": sales_chart,
        "forecast": forecast_series,
        "accuracy": forecast_result["accuracy"],
    }, products, sales


@app.get("/dashboard")
def dashboard(user: User = Depends(current_user), db: Session = Depends(get_db)):
    result, _, _ = _forecast_items(db, user.shop_id)
    return result


def money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def money_text(value: Decimal) -> str:
    return f"{value:.2f}"


def quantity_text(value: Decimal) -> str:
    return f"{value:.3f}".rstrip("0").rstrip(".") or "0"


def bill_payload(db: Session, bill: Bill) -> dict:
    lines = list(db.scalars(
        select(BillLine).where(BillLine.bill_id == bill.id).order_by(BillLine.id)
    ))
    return {
        "id": bill.id,
        "bill_number": bill.bill_number,
        "bill_date": bill.bill_date.isoformat(),
        "created_at": bill.created_at.isoformat(),
        "status": bill.status,
        "subtotal": money_text(bill.subtotal),
        "discount_percent": money_text(bill.discount_percent),
        "discount_amount": money_text(bill.discount_amount),
        "taxable_amount": money_text(bill.taxable_amount),
        "tax_percent": money_text(bill.tax_percent),
        "tax_amount": money_text(bill.tax_amount),
        "total": money_text(bill.total),
        "lines": [
            {
                "product_id": line.product_id,
                "item": line.item_name,
                "quantity": quantity_text(line.quantity),
                "unit_price": money_text(line.unit_price),
                "line_subtotal": money_text(line.line_subtotal),
            }
            for line in lines
        ],
    }


def pdf_response(title: str, details: list[str], headers: list[str], rows: list[list[str]], summary: list[tuple[str, str]], filename: str) -> Response:
    from xml.sax.saxutils import escape

    output = io.BytesIO()
    document = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
    )
    styles = getSampleStyleSheet()
    story = [Paragraph(escape(title), styles["Title"]), Spacer(1, 5 * mm)]
    story.extend(Paragraph(escape(detail), styles["BodyText"]) for detail in details)
    story.append(Spacer(1, 5 * mm))
    table_data = [[Paragraph(escape(value), styles["BodyText"]) for value in headers]]
    table_data.extend([
        [Paragraph(escape(str(value)), styles["BodyText"]) for value in row]
        for row in rows
    ])
    table = Table(table_data, repeatRows=1, hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#12372A")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#d6ded7")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f5f7f3")]),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(table)
    if summary:
        story.append(Spacer(1, 6 * mm))
        summary_table = Table([
            [Paragraph(escape(label), styles["BodyText"]), Paragraph(escape(value), styles["BodyText"])]
            for label, value in summary
        ], colWidths=[90 * mm, 55 * mm], hAlign="RIGHT")
        summary_table.setStyle(TableStyle([
            ("ALIGN", (1, 0), (1, -1), "RIGHT"),
            ("LINEABOVE", (0, 0), (-1, 0), 0.6, colors.HexColor("#12372A")),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        story.append(summary_table)
    document.build(story)
    return Response(
        output.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/bills")
async def create_bill(
    body: BillCreateInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    product_ids = [line.product_id for line in body.lines]
    if len(set(product_ids)) != len(product_ids):
        raise HTTPException(400, "A product can appear only once on a bill.")
    products = list(db.scalars(
        select(Product)
        .where(Product.shop_id == user.shop_id, Product.id.in_(product_ids))
        .order_by(Product.id)
        .with_for_update()
    ))
    by_id = {product.id: product for product in products}
    if len(by_id) != len(product_ids):
        raise HTTPException(404, "One or more products were not found in this shop.")

    calculated_lines = []
    for line in body.lines:
        product = by_id[line.product_id]
        if not product.stock_entered:
            raise HTTPException(409, f"Enter stock for {product.name} before billing it.")
        if line.quantity > Decimal(str(product.stock)):
            raise HTTPException(409, f"Quantity exceeds available stock for {product.name}.")
        calculated_lines.append((
            product,
            line,
            money(line.quantity * line.unit_price),
        ))

    subtotal = money(sum((line_total for _, _, line_total in calculated_lines), Decimal("0")))
    discount_amount = money(subtotal * body.discount_percent / Decimal("100"))
    taxable_amount = money(subtotal - discount_amount)
    tax_amount = money(taxable_amount * body.tax_percent / Decimal("100"))
    total = money(taxable_amount + tax_amount)
    created_at = datetime.now(timezone.utc)
    bill = Bill(
        shop_id=user.shop_id,
        bill_number=f"pending-{secrets.token_hex(16)}",
        bill_date=created_at.date(),
        created_at=created_at,
        status="active",
        subtotal=subtotal,
        discount_percent=body.discount_percent,
        discount_amount=discount_amount,
        taxable_amount=taxable_amount,
        tax_percent=body.tax_percent,
        tax_amount=tax_amount,
        total=total,
    )
    db.add(bill)
    db.flush()
    bill.bill_number = f"SC-{created_at:%Y%m%d}-{bill.id:08d}"
    for product, line, line_total in calculated_lines:
        db.add(BillLine(
            bill_id=bill.id,
            product_id=product.id,
            item_name=product.name,
            quantity=line.quantity,
            unit_price=line.unit_price,
            line_subtotal=line_total,
        ))
        updated = db.execute(
            update(Product)
            .where(
                Product.id == product.id,
                Product.shop_id == user.shop_id,
                Product.stock_entered.is_(True),
                Product.stock >= float(line.quantity),
            )
            .values(stock=Product.stock - float(line.quantity))
        )
        if updated.rowcount != 1:
            db.rollback()
            raise HTTPException(409, f"Quantity exceeds available stock for {product.name}.")
    db.commit()
    db.refresh(bill)
    await connections.broadcast(user.shop_id, {"type": "inventory_updated"})
    return bill_payload(db, bill)


@app.get("/bills")
def list_bills(user: User = Depends(current_user), db: Session = Depends(get_db)):
    bills = list(db.scalars(
        select(Bill).where(Bill.shop_id == user.shop_id).order_by(Bill.created_at.desc())
    ))
    return [bill_payload(db, bill) for bill in bills]


@app.get("/bills/{bill_id}")
def get_bill(bill_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    bill = db.scalar(select(Bill).where(Bill.id == bill_id, Bill.shop_id == user.shop_id))
    if bill is None:
        raise HTTPException(404, "Bill not found in this shop.")
    return bill_payload(db, bill)


@app.post("/bills/{bill_id}/cancel")
async def cancel_bill(
    bill_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    bill = db.scalar(
        select(Bill)
        .where(Bill.id == bill_id, Bill.shop_id == user.shop_id)
        .with_for_update()
    )
    if bill is None:
        raise HTTPException(404, "Bill not found in this shop.")
    if bill.status != "active":
        raise HTTPException(409, "This bill has already been cancelled.")
    lines = list(db.scalars(
        select(BillLine).where(BillLine.bill_id == bill.id).order_by(BillLine.product_id)
    ))
    for line in lines:
        updated = db.execute(
            update(Product)
            .where(
                Product.id == line.product_id,
                Product.shop_id == user.shop_id,
                Product.stock_entered.is_(True),
            )
            .values(stock=Product.stock + float(line.quantity))
        )
        if updated.rowcount != 1:
            db.rollback()
            raise HTTPException(409, "Could not restore stock for this bill.")
    bill.status = "cancelled"
    db.commit()
    db.refresh(bill)
    await connections.broadcast(user.shop_id, {"type": "inventory_updated"})
    return bill_payload(db, bill)


@app.get("/bills/{bill_id}/pdf")
def bill_pdf(bill_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    bill = db.scalar(select(Bill).where(Bill.id == bill_id, Bill.shop_id == user.shop_id))
    if bill is None:
        raise HTTPException(404, "Bill not found in this shop.")
    payload = bill_payload(db, bill)
    rows = [
        [line["item"], line["quantity"], line["unit_price"], line["line_subtotal"]]
        for line in payload["lines"]
    ]
    return pdf_response(
        "ShopCast bill",
        [f"Bill: {bill.bill_number}", f"Date: {bill.bill_date.isoformat()}", f"Status: {bill.status}"],
        ["Product", "Qty", "Unit price", "Line total"],
        rows,
        [
            ("Subtotal", payload["subtotal"]),
            (f"Discount ({payload['discount_percent']}%)", payload["discount_amount"]),
            ("Taxable amount", payload["taxable_amount"]),
            (f"Tax ({payload['tax_percent']}%)", payload["tax_amount"]),
            ("Total", payload["total"]),
        ],
        f"{bill.bill_number}.pdf",
    )


def report_payload(db: Session, shop_id: int, start_date: date | None, end_date: date | None) -> dict:
    end_date = end_date or date.today()
    start_date = start_date or end_date - timedelta(days=29)
    if start_date > end_date:
        raise HTTPException(400, "Start date must be on or before end date.")
    bills = list(db.scalars(
        select(Bill).where(
            Bill.shop_id == shop_id,
            Bill.status == "active",
            Bill.bill_date >= start_date,
            Bill.bill_date <= end_date,
        )
    ))
    sales_rows = list(db.execute(
        select(Sale, Product.name)
        .join(Product, Product.id == Sale.product_id)
        .where(
            Sale.shop_id == shop_id,
            Sale.date >= start_date,
            Sale.date <= end_date,
        )
    ))
    billed_rows = list(db.execute(
        select(BillLine, Bill.bill_date)
        .join(Bill, Bill.id == BillLine.bill_id)
        .where(
            Bill.shop_id == shop_id,
            Bill.status == "active",
            Bill.bill_date >= start_date,
            Bill.bill_date <= end_date,
        )
    ))
    units_by_product: dict[str, Decimal] = defaultdict(Decimal)
    for sale, item_name in sales_rows:
        units_by_product[item_name] += Decimal(str(sale.units))
    for line, _ in billed_rows:
        units_by_product[line.item_name] += line.quantity
    units_sold = sum(units_by_product.values(), Decimal("0"))
    low_stock_data, _, _ = _forecast_items(db, shop_id)
    low_stock = [
        {
            "item": product["item"],
            "stock": product["stock"],
            "message": product["alert_message"],
        }
        for product in low_stock_data["products"]
        if product["reorder_alert"]
    ]
    return {
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "sales_total": money_text(sum((bill.total for bill in bills), Decimal("0"))),
        "bill_count": len(bills),
        "units_sold": quantity_text(units_sold),
        "top_products": [
            {"item": name, "units": quantity_text(units)}
            for name, units in sorted(units_by_product.items(), key=lambda entry: (-entry[1], entry[0]))[:10]
        ],
        "low_stock": low_stock,
        "revenue_note": "Revenue includes active bills only; imported sales without prices are excluded.",
    }


@app.get("/reports")
def get_reports(
    start_date: date | None = None,
    end_date: date | None = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    return report_payload(db, user.shop_id, start_date, end_date)


@app.get("/reports.csv")
def reports_csv(
    start_date: date | None = None,
    end_date: date | None = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    report = report_payload(db, user.shop_id, start_date, end_date)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["ShopCast report", f"{report['start_date']} to {report['end_date']}"])
    writer.writerow(["Sales total (billed revenue only)", report["sales_total"]])
    writer.writerow(["Number of bills", report["bill_count"]])
    writer.writerow(["Units sold", report["units_sold"]])
    writer.writerow([])
    writer.writerow(["Top products", "Units sold"])
    writer.writerows([[row["item"], row["units"]] for row in report["top_products"]])
    writer.writerow([])
    writer.writerow(["Current low stock", "Stock", "Status"])
    writer.writerows([
        [row["item"], row["stock"], row["message"] or ""]
        for row in report["low_stock"]
    ])
    writer.writerow([])
    writer.writerow([report["revenue_note"]])
    return Response(
        output.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition":
                f'attachment; filename="shopcast-report-{report["start_date"]}-{report["end_date"]}.csv"'
        },
    )


@app.get("/reports.pdf")
def reports_pdf(
    start_date: date | None = None,
    end_date: date | None = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    report = report_payload(db, user.shop_id, start_date, end_date)
    rows = [
        [row["item"], row["units"]]
        for row in report["top_products"]
    ]
    rows.extend([
        [f"Low stock: {row['item']}", row["message"] or f"Stock {row['stock']}"]
        for row in report["low_stock"]
    ])
    return pdf_response(
        "ShopCast sales report",
        [
            f"Period: {report['start_date']} to {report['end_date']}",
            report["revenue_note"],
        ],
        ["Product / item", "Units or status"],
        rows,
        [
            ("Sales total (billed revenue)", report["sales_total"]),
            ("Number of bills", str(report["bill_count"])),
            ("Units sold", report["units_sold"]),
        ],
        f"shopcast-report-{report['start_date']}-{report['end_date']}.pdf",
    )


def import_csv(raw: bytes, db: Session, shop_id: int):
    try:
        frame = pd.read_csv(io.BytesIO(raw))
    except (UnicodeDecodeError, pd.errors.ParserError, pd.errors.EmptyDataError) as exc:
        raise HTTPException(400, "Could not read this CSV. Check the file encoding and comma-separated columns.") from exc
    if not {"date", "item", "units"}.issubset(frame.columns):
        raise HTTPException(400, "CSV must have columns named date, item, units.")
    frame = frame[["date", "item", "units"]].copy()
    frame["date"] = pd.to_datetime(frame["date"], errors="coerce", format="%Y-%m-%d")
    frame["item"] = frame["item"].astype("string").str.strip()
    frame["units"] = pd.to_numeric(frame["units"], errors="coerce")
    invalid = frame["date"].isna() | frame["item"].isna() | frame["item"].eq("") | frame["units"].isna() | ~np.isfinite(frame["units"]) | (frame["units"] < 0)
    if frame.empty or invalid.any():
        raise HTTPException(400, "CSV contains no valid rows or has invalid dates, product names, or non-negative unit values.")
    frame["date"] = frame["date"].dt.date
    frame = frame.groupby(["date", "item"], as_index=False)["units"].sum()
    for row in frame.itertuples(index=False):
        product = db.scalar(select(Product).where(Product.shop_id == shop_id, Product.name == row.item))
        if product is None:
            product = Product(shop_id=shop_id, name=row.item, stock=0, lead_days=3)
            db.add(product)
            db.flush()
        existing = db.scalar(select(Sale).where(Sale.shop_id == shop_id, Sale.product_id == product.id, Sale.date == row.date))
        if existing:
            existing.units = float(row.units)
        else:
            db.add(Sale(shop_id=shop_id, product_id=product.id, date=row.date, units=float(row.units)))
    db.commit()


@app.post("/sales/import")
@app.post("/forecast")
async def upload_sales(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    file: UploadFile = File(...),
):
    raw = await file.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "File is larger than 2 MB.")
    import_csv(raw, db, user.shop_id)
    result, _, _ = _forecast_items(db, user.shop_id)
    await connections.broadcast(user.shop_id, {"type": "inventory_updated"})
    return result


@app.post("/sales")
async def record_sale(
    body: SaleInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    item = body.item.strip()
    product = db.scalar(select(Product).where(Product.shop_id == user.shop_id, Product.name == item))
    if product is None:
        raise HTTPException(404, "Product not found in this shop.")
    existing = db.scalar(select(Sale).where(Sale.shop_id == user.shop_id, Sale.product_id == product.id, Sale.date == body.date))
    if existing:
        existing.units += body.units
    else:
        db.add(Sale(shop_id=user.shop_id, product_id=product.id, date=body.date, units=body.units))
    if product.stock_entered:
        product.stock = max(0, product.stock - body.units)
    db.commit()
    await connections.broadcast(user.shop_id, {"type": "inventory_updated"})
    return {"ok": True}


@app.patch("/products/{product_id}")
async def update_product(
    product_id: int,
    body: ProductUpdate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    product = db.scalar(select(Product).where(Product.id == product_id, Product.shop_id == user.shop_id))
    if product is None:
        raise HTTPException(404, "Product not found in this shop.")
    product.stock = body.stock
    product.stock_entered = True
    product.lead_days = body.lead_days
    if "price" in body.model_fields_set:
        product.price = body.price
    db.commit()
    await connections.broadcast(user.shop_id, {"type": "inventory_updated"})
    return {"ok": True}


@app.websocket("/ws")
async def live_updates(websocket: WebSocket, token: str):
    try:
        payload = decode_token(token)
        user_id = int(payload["sub"])
        shop_id = int(payload["shop"])
    except (HTTPException, RuntimeError, KeyError, TypeError, ValueError):
        await websocket.close(code=1008, reason="Sign in again to receive live updates.")
        return
    with SessionLocal() as db:
        user = db.get(User, user_id)
        if user is None or user.shop_id != shop_id:
            await websocket.close(code=1008, reason="Sign in again to receive live updates.")
            return
    await connections.connect(shop_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        connections.disconnect(shop_id, websocket)
