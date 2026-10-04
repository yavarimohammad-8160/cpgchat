/**
 * Whether the sender may still edit or delete a message.
 * Seen = any other member's read cursor is at or past this message.
 * Saved Messages (type saved, or the sender is the only member) stay editable.
 */
export function senderMutationAllowed({ conversationType, memberIds, senderId, messageId, reads }) {
  const sender = Number(senderId);
  const members = (memberIds || []).map(Number).filter((id) => id > 0);
  const others = members.filter((id) => id !== sender);
  if (conversationType === "saved" || others.length === 0) {
    return { ok: true, saved: true };
  }
  const mid = Number(messageId);
  const seen = (reads || []).some((r) => (
    Number(r.user_id) !== sender && Number(r.last_read_message_id) >= mid
  ));
  if (seen) return { ok: false, error: "already_seen" };
  return { ok: true, saved: false };
}

/** Actor must be the sender, and the message must still be unseen (saved chats excepted). */
export function mutationDecision({ actorId, senderId, conversationType, memberIds, messageId, reads }) {
  if (Number(actorId) !== Number(senderId)) return { ok: false, error: "forbidden" };
  return senderMutationAllowed({ conversationType, memberIds, senderId, messageId, reads });
}
