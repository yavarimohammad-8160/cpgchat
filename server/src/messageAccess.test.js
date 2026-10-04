import test from "node:test";
import assert from "node:assert/strict";
import { mutationDecision, senderMutationAllowed } from "./messageAccess.js";

test("DM unseen allows edit/delete even if sender read their own message", () => {
  const r = senderMutationAllowed({
    conversationType: "dm",
    memberIds: [1, 2],
    senderId: 1,
    messageId: 10,
    reads: [
      { user_id: 1, last_read_message_id: 10 },
      { user_id: 2, last_read_message_id: 9 }
    ]
  });
  assert.equal(r.ok, true);
});

test("DM rejects once the recipient read cursor reaches the message", () => {
  const r = mutationDecision({
    actorId: 1,
    senderId: 1,
    conversationType: "dm",
    memberIds: [1, 2],
    messageId: 10,
    reads: [{ user_id: 2, last_read_message_id: 10 }]
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, "already_seen");
});

test("group is seen when any other member has read it", () => {
  const r = senderMutationAllowed({
    conversationType: "group",
    memberIds: [1, 2, 3],
    senderId: 1,
    messageId: 5,
    reads: [
      { user_id: 2, last_read_message_id: 1 },
      { user_id: 3, last_read_message_id: 5 }
    ]
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, "already_seen");
});

test("group stays editable when nobody else has reached it", () => {
  const r = senderMutationAllowed({
    conversationType: "group",
    memberIds: [1, 2, 3],
    senderId: 1,
    messageId: 5,
    reads: [{ user_id: 2, last_read_message_id: 4 }]
  });
  assert.equal(r.ok, true);
});

test("saved messages and solo chats always allow", () => {
  assert.equal(senderMutationAllowed({
    conversationType: "saved",
    memberIds: [1],
    senderId: 1,
    messageId: 3,
    reads: [{ user_id: 1, last_read_message_id: 99 }]
  }).ok, true);
  assert.equal(senderMutationAllowed({
    conversationType: "dm",
    memberIds: [1],
    senderId: 1,
    messageId: 8,
    reads: [{ user_id: 1, last_read_message_id: 8 }]
  }).ok, true);
});

test("the other person cannot mutate", () => {
  const r = mutationDecision({
    actorId: 2,
    senderId: 1,
    conversationType: "dm",
    memberIds: [1, 2],
    messageId: 4,
    reads: []
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, "forbidden");
});
