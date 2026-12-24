use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "maps-geo",
    title: "Maps & Geolocation",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Map rendering and reverse geocoding helpers.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by maps-geo.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct GeoPoint { pub lat: f64, pub lon: f64 }

impl GeoPoint {
    pub fn new(lat: f64, lon: f64) -> Result<Self, ModuleError> {
        if !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) {
            return Err(ModuleError::InvalidInput("Coordinates out of WGS-84 bounds.".into()));
        }
        Ok(Self { lat, lon })
    }
}

/// Computes great-circle distance in kilometers using the Haversine formula.
pub fn haversine_km(a: GeoPoint, b: GeoPoint) -> f64 {
    let r = 6371.0_f64;
    let d_lat = (b.lat - a.lat).to_radians();
    let d_lon = (b.lon - a.lon).to_radians();
    let lat1 = a.lat.to_radians();
    let lat2 = b.lat.to_radians();
    let h = (d_lat / 2.0).sin().powi(2) + lat1.cos() * lat2.cos() * (d_lon / 2.0).sin().powi(2);
    2.0 * r * h.sqrt().asin()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::AdaptersDevex);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn validates_coords_and_computes_distance() {
        assert!(GeoPoint::new(91.0, 0.0).is_err());
        let hyd = GeoPoint::new(17.385, 78.4867).unwrap();
        let blr = GeoPoint::new(12.9716, 77.5946).unwrap();
        let km = haversine_km(hyd, blr);
        assert!(km > 490.0 && km < 510.0);
    }
}
