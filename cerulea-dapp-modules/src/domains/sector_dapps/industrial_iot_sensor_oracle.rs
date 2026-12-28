use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "industrial-iot-oracle",
    title: "Industrial IoT Sensor Oracle",
    raw_category: "Supply Chain",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Configurable sensor data anchor for industrial equipment with threshold alerting and calibration certificate anchoring.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["SensorReading", "CalibrationCert"];

pub const ACTIONS: &[&str] = &[
    "register_sensor",
    "record_calibration",
    "ingest_reading",
    "alerts_for",
    "anchor_record",
];

/// Represents one verifiable record anchored by industrial-iot-sensor-oracle.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for industrial-iot-sensor-oracle.
pub fn anchor_record(
    record_id: &str,
    actor: &str,
    status: &str,
    content_hash: &str,
) -> Result<ModuleRecord, ModuleError> {
    require_non_empty(record_id, "record_id")?;
    require_non_empty(actor, "actor")?;
    require_non_empty(status, "status")?;
    require_non_empty(content_hash, "content_hash")?;
    Ok(ModuleRecord {
        record_id: record_id.to_string(),
        actor: actor.to_string(),
        status: status.to_string(),
        content_hash: content_hash.to_string(),
    })
}

/// Builds the Blueprint fragment contributed by industrial-iot-sensor-oracle.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SensorConfig {
    pub sensor_id: String,
    pub metric: String,
    pub min_threshold: i64,
    pub max_threshold: i64,
    pub calibration_cert_hash: Option<String>,
    pub calibration_expires_at: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SensorReading {
    pub sensor_id: String,
    pub value: i64,
    pub alert_triggered: bool,
    pub recorded_at: u64,
}

/// Stateful industrial IoT sensor oracle enforcing calibration checks and threshold alerts.
#[derive(Debug, Default)]
pub struct IndustrialIotOracleEngine {
    sensors: BTreeMap<String, SensorConfig>,
    readings: Vec<SensorReading>,
}

impl IndustrialIotOracleEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register_sensor(
        &mut self,
        sensor_id: &str,
        metric: &str,
        min_threshold: i64,
        max_threshold: i64,
    ) -> Result<(), ModuleError> {
        require_non_empty(sensor_id, "sensor_id")?;
        require_non_empty(metric, "metric")?;
        if min_threshold > max_threshold {
            return Err(ModuleError::InvalidInput("min_threshold must be <= max_threshold.".into()));
        }
        self.sensors.insert(
            sensor_id.to_string(),
            SensorConfig {
                sensor_id: sensor_id.to_string(),
                metric: metric.to_string(),
                min_threshold,
                max_threshold,
                calibration_cert_hash: None,
                calibration_expires_at: None,
            },
        );
        Ok(())
    }

    pub fn record_calibration(
        &mut self,
        sensor_id: &str,
        cert_doc: &[u8],
        expires_at: u64,
    ) -> Result<String, ModuleError> {
        if cert_doc.is_empty() {
            return Err(ModuleError::InvalidInput("Calibration certificate bytes are required.".into()));
        }
        let s = self
            .sensors
            .get_mut(sensor_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Sensor '{sensor_id}' not found.")))?;
        let hash = sha256_hex(cert_doc);
        s.calibration_cert_hash = Some(hash.clone());
        s.calibration_expires_at = Some(expires_at);
        Ok(hash)
    }

    pub fn ingest_reading(
        &mut self,
        sensor_id: &str,
        value: i64,
        now: u64,
    ) -> Result<SensorReading, ModuleError> {
        let s = self
            .sensors
            .get(sensor_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Sensor '{sensor_id}' not found.")))?;
        if let Some(exp) = s.calibration_expires_at {
            if now > exp {
                return Err(ModuleError::InvalidInput("Sensor calibration certificate expired.".into()));
            }
        }
        let alert = value < s.min_threshold || value > s.max_threshold;
        let reading = SensorReading {
            sensor_id: sensor_id.to_string(),
            value,
            alert_triggered: alert,
            recorded_at: now,
        };
        self.readings.push(reading.clone());
        Ok(reading)
    }

    pub fn alerts_for(&self, sensor_id: &str) -> Vec<&SensorReading> {
        self.readings
            .iter()
            .filter(|r| r.sensor_id == sensor_id && r.alert_triggered)
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment_and_anchors_record() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(frag.action_names.len() >= 2);

        let rec = anchor_record("rec_1", "actor_1", "active", "0xabc123").unwrap();
        assert_eq!(rec.record_id, "rec_1");
        assert!(anchor_record("", "actor_1", "active", "0xabc123").is_err());
    }

    #[test]
    fn engine_enforces_calibration_and_threshold_alerts() {
        let mut engine = IndustrialIotOracleEngine::new();
        engine.register_sensor("s-temp-1", "celsius", 2, 8).unwrap();
        engine.record_calibration("s-temp-1", b"iso-cert-pdf", 500).unwrap();
        assert!(!engine.ingest_reading("s-temp-1", 5, 100).unwrap().alert_triggered);
        assert!(engine.ingest_reading("s-temp-1", 12, 101).unwrap().alert_triggered);
        assert_eq!(engine.alerts_for("s-temp-1").len(), 1);
        assert!(engine.ingest_reading("s-temp-1", 5, 501).is_err());
    }
}
