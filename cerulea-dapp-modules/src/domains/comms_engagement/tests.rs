use std::collections::BTreeSet;

use super::handlers::NotificationInbox;
use super::MODULES;

#[test]
fn comms_engagement_registry_and_notifications_work() {
    let ids: BTreeSet<&str> = MODULES.iter().map(|m| m.id).collect();
    assert_eq!(ids.len(), MODULES.len());

    let mut inbox = NotificationInbox::default();
    let idx = inbox.send("alice", "Welcome").unwrap();
    assert_eq!(inbox.unread_count("alice"), 1);
    inbox.mark_read(idx).unwrap();
    assert_eq!(inbox.unread_count("alice"), 0);
}
