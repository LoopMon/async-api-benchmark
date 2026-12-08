from contextlib import asynccontextmanager
from datetime import datetime
from typing import AsyncIterator, Literal

import asyncpg
from fastapi import FastAPI, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.settings import Settings


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: Literal["python-api"]


class OrderSummaryResponse(BaseModel):
    customer_id: int
    order_count: int
    item_count: int
    total_amount: str
    average_order_amount: str


class MandelbrotResponse(BaseModel):
    size: int
    max_iterations: int
    interior_points: int
    iteration_sum: int


class RequestError(ValueError):
    pass


settings = Settings.from_environment()
summary_query = settings.summary_query_path.read_text(encoding="utf-8")


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    pool = await asyncpg.create_pool(
        dsn=settings.database_url,
        min_size=1,
        max_size=settings.db_pool_size,
        command_timeout=30,
    )
    if pool is None:
        raise RuntimeError("Could not create the PostgreSQL connection pool")

    application.state.db_pool = pool
    try:
        yield
    finally:
        await pool.close()


app = FastAPI(
    title="TCC Python API",
    version="0.2.0",
    docs_url=None,
    redoc_url=None,
    lifespan=lifespan,
)


@app.exception_handler(RequestError)
async def request_error_handler(_: Request, exception: RequestError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"error": str(exception)})


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(status="ok", service="python-api")


@app.get(
    "/api/v1/customers/{customer_id}/order-summary",
    response_model=OrderSummaryResponse,
)
async def customer_order_summary(
    request: Request,
    customer_id: str,
    start: str = Query(...),
    end: str = Query(...),
) -> OrderSummaryResponse:
    if not customer_id.isdecimal() or int(customer_id) < 1:
        raise RequestError("customerId must be a positive integer")
    parsed_customer_id = int(customer_id)

    try:
        parsed_start = datetime.fromisoformat(start.replace("Z", "+00:00"))
        parsed_end = datetime.fromisoformat(end.replace("Z", "+00:00"))
    except ValueError as error:
        raise RequestError("start and end must be valid timestamps") from error

    if parsed_start.tzinfo is None or parsed_end.tzinfo is None:
        raise RequestError("start and end must include a timezone")
    if parsed_start >= parsed_end:
        raise RequestError("start must be earlier than end")

    pool: asyncpg.Pool = request.app.state.db_pool
    row = await pool.fetchrow(summary_query, parsed_customer_id, parsed_start, parsed_end)
    if row is None:
        raise RuntimeError("summary query returned no row")

    return OrderSummaryResponse(
        customer_id=row["customer_id"],
        order_count=row["order_count"],
        item_count=row["item_count"],
        total_amount=row["total_amount"],
        average_order_amount=row["average_order_amount"],
    )


@app.get("/api/v1/benchmarks/mandelbrot", response_model=MandelbrotResponse)
async def mandelbrot(
    size: str = Query("256"),
    max_iterations: str = Query("500", alias="maxIterations"),
) -> MandelbrotResponse:
    if not size.isdecimal() or not 32 <= int(size) <= 512:
        raise RequestError("size must be an integer between 32 and 512")
    if not max_iterations.isdecimal() or not 50 <= int(max_iterations) <= 2000:
        raise RequestError("maxIterations must be an integer between 50 and 2000")

    image_size = int(size)
    iteration_limit = int(max_iterations)
    x_min, x_max = -2.0, 1.0
    y_min, y_max = -1.5, 1.5
    interior_points = 0
    iteration_sum = 0

    for pixel_y in range(image_size):
        cy = y_min + pixel_y / (image_size - 1) * (y_max - y_min)
        for pixel_x in range(image_size):
            cx = x_min + pixel_x / (image_size - 1) * (x_max - x_min)
            zx = 0.0
            zy = 0.0
            iterations = 0
            while zx * zx + zy * zy <= 4.0 and iterations < iteration_limit:
                next_zx = zx * zx - zy * zy + cx
                zy = 2.0 * zx * zy + cy
                zx = next_zx
                iterations += 1

            if iterations == iteration_limit:
                interior_points += 1
            iteration_sum += iterations

    return MandelbrotResponse(
        size=image_size,
        max_iterations=iteration_limit,
        interior_points=interior_points,
        iteration_sum=iteration_sum,
    )


