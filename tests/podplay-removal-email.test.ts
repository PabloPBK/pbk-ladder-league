import assert from "node:assert/strict";
import { test } from "node:test";
import { notifyPodPlayRemoval } from "../lib/server/podplay-removal-email";

test("PodPlay removal email goes to the operations inbox and links to removal confirmation", async () => {
  const email = await notifyPodPlayRemoval("test-task", "Example\nPlayer", async (message) => {
    assert.equal(message.to, "pablo@pickleballkingdomlynnwood.com");
    assert.match(message.text, /Example Player/);
    assert.match(message.text, /https:\/\/leagues\.zz2pickleball\.com\/admin\/club-rating\/overdue/);
    assert.match(message.text, /Confirm PodPlay Removal/);
    assert.match(message.text, /test-task/);
    return "fake-provider-id";
  });
  assert.equal(email, "sent");
});

test("PodPlay removal email failure returns an unconfirmed result", async (context) => {
  const log = context.mock.method(console, "error", () => {});
  const email = await notifyPodPlayRemoval("test-task", "Example Player", async () => {
    throw new Error("Simulated Gmail failure");
  });
  assert.equal(email, "unconfirmed");
  assert.equal(log.mock.callCount(), 1);
});
