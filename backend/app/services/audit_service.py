"""Audit log query service. Immutable — no mutations."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.schemas.audit import (
    AuditActorKind,
    AuditActorOut,
    AuditEventType,
    AuditPageOut,
    AuditQuery,
    AuditRecordOut,
    AuditResult,
)
from app.schemas.common import DataSource, Paginated


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _safe_event_type(raw: str) -> AuditEventType:
    try:
        return AuditEventType(raw)
    except ValueError:
        return AuditEventType.user_action


def _safe_result(raw: str) -> AuditResult:
    try:
        return AuditResult(raw)
    except ValueError:
        return AuditResult.pending


def _safe_actor_kind(raw: str) -> AuditActorKind:
    try:
        return AuditActorKind(raw)
    except ValueError:
        return AuditActorKind.system


def _build_record(log: AuditLog) -> AuditRecordOut:
    try:
        ds = DataSource(log.data_source)
    except ValueError:
        ds = DataSource.demo
    # Flatten metadata to str/int/float/bool/None values.
    meta: dict = {}
    for k, v in (log.metadata_ or {}).items():
        if isinstance(v, (str, int, float, bool)) or v is None:
            meta[k] = v
        else:
            meta[k] = str(v)
    return AuditRecordOut(
        id=log.id,
        timestamp=_ensure_utc(log.occurred_at),
        actor=AuditActorOut(
            kind=_safe_actor_kind(log.actor_kind),
            id=log.actor_id,
            display_name=log.actor_name,
        ),
        event_type=_safe_event_type(log.event_type),
        case_id=log.case_id,
        transaction_id=log.transaction_id,
        action_id=log.action_id,
        result=_safe_result(log.result),
        summary=log.summary,
        metadata=meta,
        duration_ms=log.duration_ms,
        data_source=ds,
    )


def _parse_dt_naive(s: str) -> datetime | None:
    if not s:
        return None
    try:
        return datetime.fromisoformat(s).replace(tzinfo=None)
    except ValueError:
        return None


def list_audit_logs(db: Session, merchant_id: str, q: AuditQuery) -> AuditPageOut:
    query = db.query(AuditLog).filter(AuditLog.merchant_id == merchant_id)
    if q.event_type:
        query = query.filter(AuditLog.event_type == q.event_type.value)
    if q.result:
        query = query.filter(AuditLog.result == q.result.value)
    if q.actor_kind:
        query = query.filter(AuditLog.actor_kind == q.actor_kind.value)
    from_dt = _parse_dt_naive(q.date_from)
    to_dt = _parse_dt_naive(q.date_to)
    if from_dt:
        query = query.filter(AuditLog.occurred_at >= from_dt)
    if to_dt:
        query = query.filter(AuditLog.occurred_at <= to_dt)
    if q.search:
        term = f"%{q.search}%"
        query = query.filter(
            or_(
                AuditLog.summary.ilike(term),
                AuditLog.actor_name.ilike(term),
                AuditLog.case_id.ilike(term),
            )
        )
    sort_map = {"timestamp": AuditLog.occurred_at, "eventType": AuditLog.event_type}
    col = sort_map.get(q.sort_by, AuditLog.occurred_at)
    query = query.order_by(col.desc() if q.sort_dir == "desc" else col.asc())
    total = query.count()
    rows = query.offset((q.page - 1) * q.page_size).limit(q.page_size).all()
    items = [_build_record(log) for log in rows]
    return Paginated.build(items=items, total=total, page=q.page, page_size=q.page_size)
