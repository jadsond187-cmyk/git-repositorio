"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
    isValidToken,
    tokensMatch,
    normalizeCommand
} = require("./protocol");

const VALID_TOKEN = "a".repeat(64);

test("accepts long tokens and compares them without accepting invalid values", () => {
    assert.equal(isValidToken(VALID_TOKEN), true);
    assert.equal(isValidToken("short"), false);
    assert.equal(isValidToken(`${VALID_TOKEN}\n`), false);
    assert.equal(tokensMatch(VALID_TOKEN, VALID_TOKEN), true);
    assert.equal(tokensMatch(VALID_TOKEN, "b".repeat(64)), false);
    assert.equal(tokensMatch(null, VALID_TOKEN), false);
});

test("normalizes only supported commands within their bounds", () => {
    assert.deepEqual(
        normalizeCommand({
            type: "command",
            action: "move",
            x: 100,
            y: -100,
            extra: "discarded"
        }),
        { type: "command", action: "move", x: 100, y: -100 }
    );
    assert.deepEqual(
        normalizeCommand({
            type: "command",
            action: "key",
            key: "left"
        }),
        { type: "command", action: "key", key: "left" }
    );
    assert.deepEqual(
        normalizeCommand({
            type: "command",
            action: "scroll",
            amount: 10
        }),
        { type: "command", action: "scroll", amount: 10 }
    );
    assert.equal(
        normalizeCommand({
            type: "command",
            action: "move",
            x: 101,
            y: 0
        }),
        null
    );
    assert.equal(
        normalizeCommand({
            type: "command",
            action: "key",
            key: "a"
        }),
        null
    );
    assert.equal(
        normalizeCommand({
            type: "command",
            action: "exec",
            command: "anything"
        }),
        null
    );
});
