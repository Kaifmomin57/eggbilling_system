from sqlalchemy import text
from app.core.database import SessionLocal, engine, SCHEMA_NAME
from app.core.config import settings
from app.core.security import hash_pin, is_hashed_pin
from app.models.models import User, EggType, CustomerRate, StockEntry, BillItem


def _ensure_pin_column_width():
    """Ensure users.pin can hold 60+ char bcrypt hashes even on existing DBs."""
    if settings.DATABASE_URL.startswith("sqlite"):
        return
    try:
        with engine.connect() as conn:
            conn.execute(
                text(f"ALTER TABLE {SCHEMA_NAME}.users ALTER COLUMN pin TYPE VARCHAR(255)")
            )
            conn.commit()
    except Exception:
        pass


def init_db():
    _ensure_pin_column_width()
    db = SessionLocal()
    try:
        # 1. Base Egg Variety configuration (rates per 100 eggs, empty stock)
        if db.query(EggType).count() == 0:
            egg_types = [
                EggType(id="egg-white", name="White Table Egg", category="LOW", eggs_per_tray=30, default_rate=600, cost_price=500, current_stock_trays=0),
                EggType(id="egg-brown", name="Brown Country Egg", category="HIGH", eggs_per_tray=30, default_rate=800, cost_price=700, current_stock_trays=0),
                EggType(id="egg-desi", name="Pure Desi Egg", category="HIGH", eggs_per_tray=30, default_rate=1200, cost_price=1000, current_stock_trays=0),
                EggType(id="egg-double", name="Double Yolk Jumbo", category="HIGH", eggs_per_tray=30, default_rate=900, cost_price=800, current_stock_trays=0),
            ]
            db.add_all(egg_types)
            db.commit()

        # Migrate legacy per-egg rates (< 100) to per-100-eggs integer rates
        rate_migrated = False
        for et in db.query(EggType).all():
            if et.default_rate is not None and 0 < et.default_rate < 100:
                et.default_rate = round(et.default_rate * 100)
                rate_migrated = True
            if et.cost_price is not None and 0 < et.cost_price < 100:
                et.cost_price = round(et.cost_price * 100)
                rate_migrated = True
        for cr in db.query(CustomerRate).all():
            if cr.rate is not None and 0 < cr.rate < 100:
                cr.rate = round(cr.rate * 100)
                rate_migrated = True
        for se in db.query(StockEntry).all():
            if se.purchase_rate_per_egg is not None and 0 < se.purchase_rate_per_egg < 100:
                se.purchase_rate_per_egg = round(se.purchase_rate_per_egg * 100)
                rate_migrated = True
        for bi in db.query(BillItem).all():
            if bi.rate is not None and 0 < bi.rate < 100:
                bi.rate = round(bi.rate * 100)
                rate_migrated = True
        if rate_migrated:
            db.commit()

        # 2. Only single Admin account (hashed PIN)
        admin = db.query(User).filter(User.role == "ADMIN").first()
        if not admin:
            admin = User(
                id="admin-01",
                name="Shop Admin",
                phone="9999999999",
                pin=hash_pin("admin123"),
                role="ADMIN",
                is_active=True,
            )
            db.add(admin)
            db.commit()

        # 3. Migrate any legacy plaintext PINs in users table to bcrypt hashes
        users = db.query(User).all()
        migrated = False
        for u in users:
            if u.pin and not is_hashed_pin(u.pin):
                u.pin = hash_pin(u.pin)
                migrated = True
        if migrated:
            db.commit()

    finally:
        db.close()
