use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NotificationRecord {
    pub recipient: String,
    pub title: String,
    pub read: bool,
}

#[derive(Debug, Default)]
pub struct NotificationInbox {
    items: Vec<NotificationRecord>,
}

impl NotificationInbox {
    pub fn send(&mut self, recipient: &str, title: &str) -> Result<usize, ModuleError> {
        require_non_empty(recipient, "recipient")?;
        require_non_empty(title, "title")?;
        let idx = self.items.len();
        self.items.push(NotificationRecord {
            recipient: recipient.to_string(),
            title: title.to_string(),
            read: false,
        });
        Ok(idx)
    }

    pub fn mark_read(&mut self, index: usize) -> Result<(), ModuleError> {
        let item = self
            .items
            .get_mut(index)
            .ok_or_else(|| ModuleError::NotFound("Notification not found".into()))?;
        item.read = true;
        Ok(())
    }

    pub fn unread_count(&self, recipient: &str) -> usize {
        self.items
            .iter()
            .filter(|i| i.recipient == recipient && !i.read)
            .count()
    }
}
