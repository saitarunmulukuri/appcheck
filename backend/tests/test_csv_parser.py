from datetime import date

import pytest

from app.services.statement_parsers.csv_parser import StatementParseError, parse_statement

UPI_CSV = """Date,Time,To,Amount,UPI Ref No,Status
01/12/2026,10:15:00,Swiggy,"₹1,234.50",123456789012,SUCCESS
02/12/2026,11:00:00,Ramesh Kumar,₹50.00,987654321098,SUCCESS
"""

BANK_CSV = """Date,Narration,Debit,Credit
01-12-2026,UPI/Shop,250.00,
02-12-2026,Salary,,5000.00
"""


def test_parses_upi_export() -> None:
    result = parse_statement(UPI_CSV)

    assert len(result.transactions) == 2
    first = result.transactions[0]
    assert first.occurred_date == date(2026, 12, 1)
    assert first.occurred_time is not None
    assert first.amount_minor == 123450
    assert first.counterparty == "Swiggy"
    assert first.upi_reference == "123456789012"
    assert first.parse_confidence == "High"


def test_bank_statement_debit_and_credit_columns() -> None:
    result = parse_statement(BANK_CSV)

    assert [(t.direction, t.amount_minor) for t in result.transactions] == [
        ("debit", 25000),
        ("credit", 500000),
    ]


def test_negative_amount_is_a_debit() -> None:
    csv_text = "Date,To,Amount\n01/12/2026,Shop,-99.50\n"

    result = parse_statement(csv_text)

    assert result.transactions[0].direction == "debit"
    assert result.transactions[0].amount_minor == 9950


def test_day_first_dates_and_month_first_fallback() -> None:
    csv_text = "Date,To,Amount\n05/12/2026,A,10\n12/25/2026,B,20\n"

    result = parse_statement(csv_text)

    assert result.transactions[0].occurred_date == date(2026, 12, 5)
    assert result.transactions[1].occurred_date == date(2026, 12, 25)


def test_bad_rows_are_skipped_and_counted() -> None:
    csv_text = "Date,To,Amount\nnot-a-date,A,10\n01/12/2026,B,20\n"

    result = parse_statement(csv_text)

    assert len(result.transactions) == 1
    assert result.skipped_rows == 1


def test_missing_amount_column_raises() -> None:
    with pytest.raises(StatementParseError, match="date and amount"):
        parse_statement("Date,To\n01/12/2026,A\n")


def test_empty_statement_raises() -> None:
    with pytest.raises(StatementParseError):
        parse_statement("")


def test_semicolon_delimiter_and_source_detection() -> None:
    csv_text = "Date;To;Amount;App\n01/12/2026;A;10;PhonePe\n"

    result = parse_statement(csv_text)

    assert len(result.transactions) == 1
    assert result.transactions[0].source_app == "PhonePe"


def test_medium_confidence_without_reference() -> None:
    result = parse_statement("Date,To,Amount\n01/12/2026,A,10\n")

    assert result.transactions[0].parse_confidence == "Medium"
