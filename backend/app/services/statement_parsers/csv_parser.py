import csv
import io
import json
import re
from dataclasses import dataclass, field
from datetime import date, datetime, time
from decimal import Decimal, InvalidOperation

MAX_ROWS = 100_000

# Column aliases seen in common UPI/bank exports. Extended when real formats arrive.
HEADER_ALIASES: dict[str, tuple[str, ...]] = {
    "date": ("date", "txn date", "transaction date", "value date", "timestamp"),
    "time": ("time", "txn time", "transaction time"),
    "counterparty": (
        "to",
        "from",
        "name",
        "payee",
        "payer",
        "counterparty",
        "merchant",
        "description",
        "narration",
        "particulars",
        "remarks",
    ),
    "amount": ("amount", "transaction amount", "amt", "value"),
    "direction": ("type", "transaction type", "dr/cr", "debit/credit"),
    "debit": ("debit", "withdrawal", "withdrawal amt", "dr"),
    "credit": ("credit", "deposit", "deposit amt", "cr"),
    "reference": (
        "upi ref no",
        "upi reference",
        "reference",
        "ref no",
        "txn id",
        "transaction id",
        "rrn",
        "utr",
    ),
    "status": ("status", "transaction status"),
    "source_app": ("app", "source", "payment app"),
}

# Day-first is the Indian default; MM/DD is only used when the day cannot be valid.
DATE_FORMATS_DAY_FIRST = ("%d/%m/%Y", "%d-%m-%Y", "%d/%m/%y", "%Y-%m-%d", "%Y/%m/%d")
DATE_FORMATS_MONTH_FIRST = ("%m/%d/%Y", "%m-%d-%Y")
TIME_FORMATS = ("%H:%M:%S", "%H:%M", "%I:%M %p", "%I:%M:%S %p")

DIRECTION_WORDS = {
    "debit": ("debit", "dr", "paid", "sent", "withdrawal", "spent"),
    "credit": ("credit", "cr", "received", "deposit", "refund"),
}

AMOUNT_CLEANUP = re.compile(r"[₹$,\s]")
SOURCE_HINTS = {
    "phonepe": "PhonePe",
    "google pay": "Google Pay",
    "gpay": "Google Pay",
    "paytm": "Paytm",
}


class StatementParseError(Exception):
    """The statement could not be parsed."""

    def __init__(self, detail: str) -> None:
        super().__init__(detail)
        self.detail = detail


@dataclass(frozen=True)
class ParsedTransaction:
    occurred_date: date
    occurred_time: time | None
    source_app: str
    counterparty: str
    direction: str
    amount_minor: int
    upi_reference: str | None
    status_text: str | None
    row_number: int
    raw_row: str
    parse_confidence: str


@dataclass
class ParseResult:
    transactions: list[ParsedTransaction] = field(default_factory=list)
    skipped_rows: int = 0
    detected_source: str = "unknown"


def _normalise_header(value: str) -> str:
    return " ".join(value.strip().lower().split())


def _column_index(headers: list[str], key: str) -> int | None:
    for alias in HEADER_ALIASES[key]:
        if alias in headers:
            return headers.index(alias)
    return None


def _parse_date(value: str) -> date | None:
    text = value.strip()
    if not text:
        return None
    for fmt in DATE_FORMATS_DAY_FIRST:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    for fmt in DATE_FORMATS_MONTH_FIRST:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def _parse_time(value: str) -> time | None:
    text = value.strip()
    if not text:
        return None
    for fmt in TIME_FORMATS:
        try:
            return datetime.strptime(text, fmt).time()
        except ValueError:
            continue
    return None


def _parse_amount(value: str) -> int | None:
    """Convert an amount string to paise; never uses floats."""
    text = AMOUNT_CLEANUP.sub("", value)
    if not text:
        return None
    negative = text.startswith("(") and text.endswith(")")
    text = text.strip("()")
    suffix_negative = text.lower().endswith("dr")
    text = text.rstrip("dDrRcC")
    try:
        amount = Decimal(text)
    except InvalidOperation:
        return None
    if negative or suffix_negative:
        amount = -amount
    return int((amount * 100).to_integral_value())


def _direction(value: str) -> str | None:
    text = value.strip().lower()
    for direction, words in DIRECTION_WORDS.items():
        if any(word in text for word in words):
            return direction
    return None


def _detect_source(header_text: str, rows: list[list[str]]) -> str:
    haystack = header_text.lower()
    for hint, name in SOURCE_HINTS.items():
        if hint in haystack:
            return name
    joined = " ".join(" ".join(row).lower() for row in rows[:5])
    for hint, name in SOURCE_HINTS.items():
        if hint in joined:
            return name
    return "unknown"


def _confidence(
    *,
    has_date: bool,
    has_amount: bool,
    has_counterparty: bool,
    has_reference: bool,
) -> str:
    if has_date and has_amount and has_counterparty and has_reference:
        return "High"
    if has_date and has_amount and (has_counterparty or has_reference):
        return "Medium"
    return "Low"


def parse_statement(text: str) -> ParseResult:
    """Parse a CSV statement into normalised transactions."""
    try:
        text = text.lstrip("\ufeff")
        sample = text[:4096]
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel

    reader = csv.reader(io.StringIO(text), dialect)
    rows = [row for row in reader if any(cell.strip() for cell in row)]
    if len(rows) < 2:
        raise StatementParseError("The statement has no data rows")
    if len(rows) - 1 > MAX_ROWS:
        raise StatementParseError(f"The statement has more than {MAX_ROWS} rows")

    headers = [_normalise_header(cell) for cell in rows[0]]
    data_rows = rows[1:]

    index_date = _column_index(headers, "date")
    index_amount = _column_index(headers, "amount")
    index_debit = _column_index(headers, "debit")
    index_credit = _column_index(headers, "credit")
    if index_date is None or (
        index_amount is None and index_debit is None and index_credit is None
    ):
        raise StatementParseError(
            "Could not find date and amount columns; supply a supported statement format"
        )

    index_time = _column_index(headers, "time")
    index_counterparty = _column_index(headers, "counterparty")
    index_direction = _column_index(headers, "direction")
    index_reference = _column_index(headers, "reference")
    index_status = _column_index(headers, "status")
    index_source = _column_index(headers, "source_app")

    result = ParseResult(detected_source=_detect_source(" ".join(headers), data_rows))

    def cell(row: list[str], index: int | None) -> str:
        if index is None or index >= len(row):
            return ""
        return row[index].strip()

    for offset, row in enumerate(data_rows, start=2):
        occurred = _parse_date(cell(row, index_date))
        if occurred is None:
            result.skipped_rows += 1
            continue

        amount: int | None = None
        direction: str | None = None
        if index_amount is not None:
            amount = _parse_amount(cell(row, index_amount))
        if index_debit is not None and cell(row, index_debit):
            amount = _parse_amount(cell(row, index_debit))
            direction = "debit"
        elif index_credit is not None and cell(row, index_credit):
            amount = _parse_amount(cell(row, index_credit))
            direction = "credit"

        if amount is None:
            result.skipped_rows += 1
            continue
        if direction is None:
            direction = _direction(cell(row, index_direction)) or (
                "debit" if amount < 0 else "credit"
            )
        amount = abs(amount)
        if amount == 0:
            result.skipped_rows += 1
            continue

        counterparty = cell(row, index_counterparty)
        reference = cell(row, index_reference) or None
        source = cell(row, index_source) or result.detected_source
        status_value = cell(row, index_status)

        result.transactions.append(
            ParsedTransaction(
                occurred_date=occurred,
                occurred_time=_parse_time(cell(row, index_time)),
                source_app=source or "unknown",
                counterparty=counterparty[:255],
                direction=direction,
                amount_minor=amount,
                upi_reference=reference[:64] if reference else None,
                status_text=status_value[:32] if status_value else None,
                row_number=offset,
                raw_row=json.dumps(row),
                parse_confidence=_confidence(
                    has_date=True,
                    has_amount=True,
                    has_counterparty=bool(counterparty),
                    has_reference=bool(reference),
                ),
            )
        )

    if not result.transactions:
        raise StatementParseError("No valid transaction rows were found")
    return result
