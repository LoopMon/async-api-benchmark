import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    database_url: str
    db_pool_size: int
    summary_query_path: Path

    @classmethod
    def from_environment(cls) -> "Settings":
        pool_size = int(os.getenv("DB_POOL_SIZE", "10"))
        if pool_size < 1:
            raise ValueError("DB_POOL_SIZE must be greater than zero")

        return cls(
            database_url=os.getenv(
                "DATABASE_URL",
                "postgresql://benchmark:benchmark@postgres:5432/benchmark",
            ),
            db_pool_size=pool_size,
            summary_query_path=Path(
                os.getenv("SUMMARY_QUERY_PATH", "/app/sql/customer_order_summary.sql")
            ),
        )

