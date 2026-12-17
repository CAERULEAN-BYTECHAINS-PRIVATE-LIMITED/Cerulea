# Cerulea Incident Response & Breach Notification Procedure (GOV-007)

## 1. Detection & Triage
- **Telemetry & Audit Triggers:** `TelemetryService` critical alerts (`health_check_failed`), repeated `privacy.purpose_denied` / `403` refusals, unexpected `operator` actions, and custody/key-rotation anomalies raise an automated incident ticket.
- **Triage SLA:** On-call operator acknowledges within **15 minutes** and assigns severity (`SEV-1` personal data or consensus safety impact, `SEV-2` service degradation, `SEV-3` minor fault).

## 2. Assessment & Containment
- **Assessment Window:** Within **2 hours** of detection, determine affected deployment IDs, residency jurisdiction, collections, and whether personal data or audit commitments were exposed.
- **Containment:** Isolate affected deployment (`POST /api/operator/deployments/:id/suspend`), rotate deployment sponsor/role keys, and preserve immutable audit logs (`privacy.subject_erasure` / `audit_events` commitments).

## 3. Notification Timelines
- **CERT-In / National Cyber Authority:** Initial report within **6 hours** of noticing a qualifying cyber incident.
- **Data Protection Board & Affected Data Principals:** Formal breach notification within **72 hours** of confirmation, detailing scope, impacted fields, containment steps, and remediation guidance.
- **Customer Deployment Owners:** Direct notification within **4 hours** via the registered operator contact channel.

## 4. Drill Schedule
- **Quarterly Tabletop & Live Containment Drills:** Executed every **90 days** (Q1, Q2, Q3, Q4).
- **Drill Scope:** Simulated purpose-bypass detection, key revocation, air-gapped node isolation, and 6-hour/72-hour notification packet generation.
- **Drill Record:** Each drill records execution date, participants, measured time-to-contain, and corrective actions in the operator audit log.
