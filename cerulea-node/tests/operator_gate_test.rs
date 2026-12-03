use cerulea_runtime::{Runtime, RuntimeOrigin};
use frame_support::traits::ConstU32;
use frame_support::BoundedVec;
use pallet_cerulea_operator::{OperatorRequest, Outcome, Pallet as Operator};
use pallet_cerulea_schema::primitives::{BoundedName, DeploymentId};
use sp_runtime::AccountId32;

fn account(byte: u8) -> AccountId32 {
    AccountId32::from([byte; 32])
}

fn reason(text: &str) -> BoundedVec<u8, ConstU32<256>> {
    BoundedVec::truncate_from(text.as_bytes().to_vec())
}

#[test]
fn runtime_operator_permission_gate_permits_platform_duties_and_denies_customer_records() {
    sp_io::TestExternalities::default().execute_with(|| {
        let deployment: DeploymentId = [7u8; 32];
        let operator = account(2);

        Operator::<Runtime>::appoint_operator(RuntimeOrigin::root(), deployment, operator.clone())
            .expect("appoint operator");

        let in_scope = [
            OperatorRequest::UpgradePlatform { version: 2 },
            OperatorRequest::DowngradePlatform { version: 1 },
            OperatorRequest::PushUpdate {
                version: 2,
                digest: [3u8; 32],
            },
        ];

        for req in in_scope {
            let before = Operator::<Runtime>::request_count(&deployment);
            Operator::<Runtime>::request(
                RuntimeOrigin::signed(operator.clone()),
                deployment,
                req,
                reason("Routine platform maintenance."),
            )
            .expect("in-scope operator request succeeds");
            let held = Operator::<Runtime>::request_record(&deployment, before)
                .expect("request record stored");
            assert_eq!(
                held.outcome,
                Outcome::Carried,
                "Legitimate platform duty must resolve to Outcome::Carried"
            );
        }

        let customer_collection: BoundedName = BoundedVec::truncate_from(b"citizens".to_vec());
        let before = Operator::<Runtime>::request_count(&deployment);
        Operator::<Runtime>::request(
            RuntimeOrigin::signed(operator),
            deployment,
            OperatorRequest::ReadRecords {
                collection: customer_collection,
            },
            reason("Attempted customer read."),
        )
        .expect("out-of-scope request records refusal cleanly");
        let held = Operator::<Runtime>::request_record(&deployment, before)
            .expect("refusal record stored");
        assert_ne!(
            held.outcome,
            Outcome::Carried,
            "Customer record read must never be carried by operator"
        );
    });
}
