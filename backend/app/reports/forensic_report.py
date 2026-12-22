from html import escape
from typing import Any

from app.schemas.evidence import EvidenceResponse, TransactionResponse
from app.services.evidence_analysis import DISCLAIMER


def _amount(minor: int) -> str:
    return f"INR {minor / 100:,.2f}"


def _rows_totals(totals: dict[str, int], heading: str) -> str:
    rows = "".join(
        f"<tr><td>{escape(key)}</td><td class='num'>{_amount(value)}</td></tr>"
        for key, value in totals.items()
    )
    return f"<h3>{escape(heading)}</h3><table><tbody>{rows}</tbody></table>"


def render_evidence_report(
    report: dict[str, Any],
    transactions: list[TransactionResponse],
    evidence: EvidenceResponse,
) -> str:
    """Render the forensic report as a self-contained print-friendly page."""
    meta = report["report"]
    indicators = report["indicators"]

    custody_rows = "".join(
        f"<tr><td>{escape(event['at'])}</td><td>{escape(event['action'])}</td>"
        f"<td>{escape(event['actor'])}</td><td>{escape(event['detail'] or '')}</td></tr>"
        for event in report["custody"]
    )

    transaction_rows = "".join(
        f"<tr><td>{escape(str(item.occurred_date))}</td>"
        f"<td>{escape(item.counterparty or 'unknown')}</td>"
        f"<td>{escape(item.direction)}</td>"
        f"<td class='num'>{_amount(item.amount_minor)}</td>"
        f"<td>{escape(item.upi_reference or '-')}</td>"
        f"<td>{escape(item.parse_confidence)}</td></tr>"
        for item in transactions
    )

    flag_items = (
        "".join(
            f"<li><strong>{escape(flag['rule_title'])}</strong> "
            f"({escape(flag['confidence'])} confidence, indicator for review)<br/>"
            f"Evidence: {escape(flag['evidence'] or '-')}<br/>"
            f"<em>What to do:</em> {escape(flag['recommendation'])}</li>"
            for flag in report["flags"]
        )
        or "<li>No indicators raised.</li>"
    )

    duplicate_items = (
        "".join(
            f"<li>Reference {escape(item['reference'])} appears {item['count']} times "
            f"(transactions {escape(', '.join(str(i) for i in item['transaction_ids']))})</li>"
            for item in indicators["duplicate_references"]
        )
        or "<li>No duplicate references.</li>"
    )

    repeated_items = (
        "".join(
            f"<li>{_amount(item['amount_minor'])} to {escape(item['counterparty'])} on "
            f"{escape(', '.join(item['dates']))} ({item['count']} rows)</li>"
            for item in indicators["repeated_payments"]
        )
        or "<li>No repeated payments.</li>"
    )

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>PayShield forensic report - {escape(evidence.original_filename)}</title>
<style>
  body {{ font-family: system-ui, sans-serif; color: #111; margin: 2rem; }}
  h1 {{ font-size: 1.4rem; }} h2 {{ margin-top: 1.6rem; font-size: 1.1rem; }}
  h3 {{ margin-top: 1rem; font-size: 1rem; }}
  table {{ border-collapse: collapse; width: 100%; font-size: 0.85rem; margin: 0.5rem 0; }}
  th, td {{ border: 1px solid #ccc; padding: 0.3rem 0.45rem; text-align: left;
           vertical-align: top; }}
  .num {{ text-align: right; white-space: nowrap; }}
  .meta {{ color: #555; font-size: 0.85rem; }}
  .mono {{ font-family: monospace; word-break: break-all; }}
  .disclaimer {{ border: 1px solid #999; padding: 0.6rem; margin-top: 1.5rem; font-weight: 600; }}
  ul {{ padding-left: 1.2rem; }}
  @media print {{ body {{ margin: 0.6cm; }} }}
</style>
</head>
<body>
<h1>PayShield forensic evidence report</h1>
<p class="meta">Generated {escape(meta['generated_at'])} - {escape(meta['label'])}</p>

<h2>Evidence</h2>
<table><tbody>
<tr><th>Evidence ID</th><td>{escape(evidence.id)}</td></tr>
<tr><th>Source file</th><td>{escape(evidence.original_filename)}</td></tr>
<tr><th>SHA-256</th><td class="mono">{escape(evidence.sha256)}</td></tr>
<tr><th>Size</th><td>{evidence.size_bytes} bytes</td></tr>
<tr><th>Status</th><td>{escape(evidence.status)}</td></tr>
<tr><th>Imported / updated</th>
<td>{escape(str(evidence.created_at))} / {escape(str(evidence.updated_at))}</td></tr>
</tbody></table>

<h2>Chain of custody</h2>
<table><thead><tr><th>When</th><th>Action</th><th>Actor</th><th>Detail</th></tr></thead>
<tbody>{custody_rows}</tbody></table>

<h2>Transactions ({report['transactions']['count']})</h2>
<table><thead><tr><th>Date</th><th>Counterparty</th><th>Direction</th>
<th>Amount</th><th>Reference</th><th>Confidence</th></tr></thead>
<tbody>{transaction_rows}</tbody></table>
{_rows_totals(report['transactions']['totals_by_counterparty'], 'Totals by counterparty')}
{_rows_totals(report['transactions']['totals_by_period'], 'Totals by period')}

<h2>Indicators</h2>
<h3>Duplicate references</h3><ul>{duplicate_items}</ul>
<h3>Repeated payments</h3><ul>{repeated_items}</ul>

<h2>Fraud indicators (for review)</h2>
<ul>{flag_items}</ul>

<h2>Limitations</h2>
<ul>
<li>Static file analysis only; the entries were not verified with the bank.</li>
<li>Indicators are heuristics for a human to review, never accusations.</li>
<li>Parsing depends on the statement format; rows carry a confidence level.</li>
<li>This report {escape(DISCLAIMER)}</li>
</ul>

<p class="disclaimer">Indicative results. {escape(DISCLAIMER)}</p>
</body>
</html>"""
