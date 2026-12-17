//! Schema version migration for Blueprint artefacts (`BLP-003`).
//!
//! Defines forward and rollback transitions across the supported Blueprint
//! schema versions (`1.0.0`, `1.1.0`, `1.2.0`) so stored artefacts remain
//! valid, lossless on rollback, and deterministically reversible.

use alloc::{format, string::ToString};
use crate::{Blueprint, Diagnostic, DiagnosticCode, Location, SchemaVersion, BLUEPRINT_SCHEMA_VERSION};

/// Schema version `1.0.0` (initial 12-section Blueprint + blocks + interface).
pub const SCHEMA_VERSION_1_0: SchemaVersion = SchemaVersion {
    major: 1,
    minor: 0,
    patch: 0,
};

/// Schema version `1.1.0` (adds `composition`, `integrations.providers`, and `economics.commercial`).
pub const SCHEMA_VERSION_1_1: SchemaVersion = SchemaVersion {
    major: 1,
    minor: 1,
    patch: 0,
};

/// Schema version `1.2.0` (adds `encrypted_fields`).
pub const SCHEMA_VERSION_1_2: SchemaVersion = BLUEPRINT_SCHEMA_VERSION;

/// All Blueprint schema versions supported by this crate for migration.
pub const SUPPORTED_SCHEMA_VERSIONS: [SchemaVersion; 3] = [
    SCHEMA_VERSION_1_0,
    SCHEMA_VERSION_1_1,
    SCHEMA_VERSION_1_2,
];

/// Direction of a schema version migration.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SchemaMigrationDirection {
    /// Target schema version is newer than the source schema version.
    Forward,
    /// Target schema version is older than the source schema version.
    Rollback,
    /// Source and target schema versions match.
    Unchanged,
}

/// Output of migrating a [`Blueprint`] between supported schema versions.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SchemaMigrationResult {
    /// The migrated Blueprint document.
    pub blueprint: Blueprint,
    /// The schema version before migration.
    pub from: SchemaVersion,
    /// The schema version after migration.
    pub to: SchemaVersion,
    /// Direction of the transition.
    pub direction: SchemaMigrationDirection,
}

/// Return whether `version` is a supported Blueprint schema version.
pub fn is_supported_schema_version(version: &SchemaVersion) -> bool {
    version.major == BLUEPRINT_SCHEMA_VERSION.major
        && version.minor <= BLUEPRINT_SCHEMA_VERSION.minor
}

impl Blueprint {
    /// Migrate this Blueprint forward or in rollback to `target` (`BLP-003`).
    ///
    /// Rollbacks refuse with [`DiagnosticCode::SchemaVersionMismatch`] if the
    /// Blueprint still carries declarations introduced in a newer schema version,
    /// preventing silent data loss. The migrated Blueprint is validated before
    /// being returned.
    pub fn migrate_schema(&self, target: SchemaVersion) -> Result<SchemaMigrationResult, Diagnostic> {
        let from = self.meta.version.schema;
        if !is_supported_schema_version(&from) {
            return Err(Diagnostic::at(
                DiagnosticCode::SchemaVersionMismatch,
                Location("meta.version.schema".to_string()),
                format!("Source schema version {from} is not supported for migration."),
                "Provide a Blueprint targeting schema 1.0.x, 1.1.x, or 1.2.x.".to_string(),
            ));
        }
        if !is_supported_schema_version(&target) {
            return Err(Diagnostic::at(
                DiagnosticCode::SchemaVersionMismatch,
                Location("meta.version.schema".to_string()),
                format!("Target schema version {target} is not supported."),
                "Migrate to one of the supported schema versions: 1.0.0, 1.1.0, or 1.2.0."
                    .to_string(),
            ));
        }

        let direction = if target.minor > from.minor
            || (target.minor == from.minor && target.patch > from.patch)
        {
            SchemaMigrationDirection::Forward
        } else if target.minor < from.minor
            || (target.minor == from.minor && target.patch < from.patch)
        {
            SchemaMigrationDirection::Rollback
        } else {
            SchemaMigrationDirection::Unchanged
        };

        if target.minor < 2 && !self.encrypted_fields.is_empty() {
            return Err(Diagnostic::at(
                DiagnosticCode::SchemaVersionMismatch,
                Location("encrypted_fields".to_string()),
                "Schema 1.1 and 1.0 cannot carry client-sealed encrypted_fields declarations."
                    .to_string(),
                "Remove encrypted_fields declarations explicitly before rolling back.".to_string(),
            ));
        }
        if target.minor < 1 {
            if !self.composition.is_empty() {
                return Err(Diagnostic::at(
                    DiagnosticCode::SchemaVersionMismatch,
                    Location("composition".to_string()),
                    "Schema 1.0 cannot carry composition selections (outcomes, modules, or links)."
                        .to_string(),
                    "Remove composition selections explicitly before rolling back to schema 1.0."
                        .to_string(),
                ));
            }
            if !self.integrations.providers.is_empty() {
                return Err(Diagnostic::at(
                    DiagnosticCode::SchemaVersionMismatch,
                    Location("integrations.providers".to_string()),
                    "Schema 1.0 cannot carry integration provider selections.".to_string(),
                    "Remove integration provider selections before rolling back to schema 1.0."
                        .to_string(),
                ));
            }
            if self
                .economics
                .as_ref()
                .is_some_and(|econ| econ.commercial.is_some())
            {
                return Err(Diagnostic::at(
                    DiagnosticCode::SchemaVersionMismatch,
                    Location("economics.commercial".to_string()),
                    "Schema 1.0 cannot carry commercial terms.".to_string(),
                    "Remove commercial terms before rolling back to schema 1.0.".to_string(),
                ));
            }
        }

        let mut migrated = self.clone();
        migrated.meta.version.schema = target;
        migrated.validate().map_err(|report| {
            report.diagnostics.first().cloned().unwrap_or_else(|| {
                Diagnostic::at(
                    DiagnosticCode::SchemaVersionMismatch,
                    Location("meta.version.schema".to_string()),
                    "The migrated Blueprint failed validation.".to_string(),
                    "Correct the Blueprint fields required by the target schema version."
                        .to_string(),
                )
            })
        })?;

        Ok(SchemaMigrationResult {
            blueprint: migrated,
            from,
            to: target,
            direction,
        })
    }

    /// Decode canonical SCALE bytes, migrate the Blueprint to `target`, and return the result.
    pub fn migrate_schema_bytes(
        bytes: &[u8],
        target: SchemaVersion,
    ) -> Result<SchemaMigrationResult, Diagnostic> {
        let decoded = Blueprint::decode_bounded(bytes)?;
        decoded.migrate_schema(target)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        collections::PrivacyClass,
        test_fixture,
        types::{CollectionId, FieldDef, FieldName, FieldPath, RecordDef, RoleId, TypeDef, TypeExpr, TypeId},
        EncryptedField, SelectedModule,
    };
    use codec::Encode;

    fn valid_v1_0_blueprint() -> Blueprint {
        let mut bp = test_fixture::land_registry();
        bp.encrypted_fields.clear();
        bp.composition = Default::default();
        bp.integrations.providers.clear();
        if let Some(econ) = bp.economics.as_mut() {
            econ.commercial = None;
        }
        bp.meta.version.schema = SCHEMA_VERSION_1_0;
        bp
    }

    #[test]
    fn forward_and_rollback_between_1_0_and_1_1_round_trips() {
        let original = valid_v1_0_blueprint();
        assert_eq!(original.validate(), Ok(()));

        let fwd = original
            .migrate_schema(SCHEMA_VERSION_1_1)
            .expect("1.0.0 -> 1.1.0 succeeds");
        assert_eq!(fwd.direction, SchemaMigrationDirection::Forward);
        assert_eq!(fwd.from, SCHEMA_VERSION_1_0);
        assert_eq!(fwd.to, SCHEMA_VERSION_1_1);
        assert_eq!(fwd.blueprint.validate(), Ok(()));

        let fwd_bytes = fwd.blueprint.encode();
        assert_eq!(
            Blueprint::decode_bounded(&fwd_bytes).expect("1.1.0 decodes"),
            fwd.blueprint
        );

        let back = Blueprint::migrate_schema_bytes(&fwd_bytes, SCHEMA_VERSION_1_0)
            .expect("1.1.0 -> 1.0.0 rollback succeeds");
        assert_eq!(back.direction, SchemaMigrationDirection::Rollback);
        assert_eq!(back.blueprint, original);
        assert_eq!(back.blueprint.validate(), Ok(()));
    }

    #[test]
    fn forward_and_rollback_between_1_1_and_1_2_enforces_lossless_rollback() {
        let mut v1_1 = valid_v1_0_blueprint()
            .migrate_schema(SCHEMA_VERSION_1_1)
            .expect("1.0 -> 1.1")
            .blueprint;
        for col in v1_1.collections.iter_mut() {
            col.privacy = PrivacyClass::Open;
        }
        v1_1.types.push(TypeDef::Record(RecordDef {
            id: TypeId::new("audit_note_record"),
            fields: alloc::vec![
                FieldDef {
                    name: FieldName::new("id"),
                    ty: TypeExpr::Text,
                    summary: "Record identifier.".into(),
                },
                FieldDef {
                    name: FieldName::new("secret_note"),
                    ty: TypeExpr::Optional(alloc::boxed::Box::new(TypeExpr::Text)),
                    summary: "Encrypted note placeholder.".into(),
                },
            ],
            summary: "Audit note record.".into(),
        }));
        let mut audit_col = v1_1.collections[0].clone();
        audit_col.id = CollectionId::new("audit_notes");
        audit_col.record_type = TypeId::new("audit_note_record");
        audit_col.primary_key = FieldPath::parse("id");
        audit_col.indexes.clear();
        audit_col.privacy = PrivacyClass::Open;
        v1_1.collections.push(audit_col);

        let mut v1_2 = v1_1
            .migrate_schema(SCHEMA_VERSION_1_2)
            .expect("1.1 -> 1.2")
            .blueprint;
        v1_2.encrypted_fields.push(EncryptedField {
            collection: CollectionId::new("audit_notes"),
            field: FieldName::new("secret_note"),
            key_holders: alloc::vec![RoleId::new("registrar")],
        });
        assert_eq!(v1_2.validate(), Ok(()));

        // Rollback refuses while 1.2-only encrypted_fields are present.
        let blocked = v1_2
            .migrate_schema(SCHEMA_VERSION_1_1)
            .expect_err("lossy rollback must be refused");
        assert_eq!(blocked.code, DiagnosticCode::SchemaVersionMismatch);
        assert_eq!(blocked.location.0, "encrypted_fields");

        // After explicitly clearing encrypted_fields, rollback succeeds cleanly.
        v1_2.encrypted_fields.clear();
        let back = v1_2
            .migrate_schema(SCHEMA_VERSION_1_1)
            .expect("1.2 -> 1.1 rollback succeeds once 1.2 fields are removed");
        assert_eq!(back.direction, SchemaMigrationDirection::Rollback);
        assert_eq!(back.blueprint, v1_1);
    }

    #[test]
    fn rollback_from_1_1_to_1_0_refuses_composition_and_succeeds_after_clearing() {
        let mut v1_1 = valid_v1_0_blueprint()
            .migrate_schema(SCHEMA_VERSION_1_1)
            .expect("1.0 -> 1.1")
            .blueprint;
        v1_1.composition.modules.push(SelectedModule {
            id: "registry".into(),
            name: None,
            params: alloc::collections::BTreeMap::new(),
        });

        let blocked = v1_1
            .migrate_schema(SCHEMA_VERSION_1_0)
            .expect_err("lossy rollback with composition must be refused");
        assert_eq!(blocked.code, DiagnosticCode::SchemaVersionMismatch);
        assert_eq!(blocked.location.0, "composition");

        v1_1.composition.modules.clear();
        let back = v1_1
            .migrate_schema(SCHEMA_VERSION_1_0)
            .expect("1.1 -> 1.0 rollback succeeds once composition is cleared");
        assert_eq!(back.direction, SchemaMigrationDirection::Rollback);
        assert_eq!(back.blueprint.meta.version.schema, SCHEMA_VERSION_1_0);
        assert_eq!(back.blueprint.validate(), Ok(()));
    }

    #[test]
    fn unsupported_schema_version_is_refused() {
        let bp = valid_v1_0_blueprint();
        let bad_target = bp
            .migrate_schema(SchemaVersion {
                major: 2,
                minor: 0,
                patch: 0,
            })
            .expect_err("2.0.0 must be rejected");
        assert_eq!(bad_target.code, DiagnosticCode::SchemaVersionMismatch);
        assert_eq!(bad_target.location.0, "meta.version.schema");

        let mut bad_source_bp = bp;
        bad_source_bp.meta.version.schema = SchemaVersion {
            major: 1,
            minor: 9,
            patch: 0,
        };
        let bad_source = bad_source_bp
            .migrate_schema(SCHEMA_VERSION_1_2)
            .expect_err("1.9.0 source must be rejected");
        assert_eq!(bad_source.code, DiagnosticCode::SchemaVersionMismatch);
    }
}
