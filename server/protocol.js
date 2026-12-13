"use strict";

const crypto = require("node:crypto");

const ALLOWED_KEYS = new Set([
    "enter",
    "backspace",
    "space",
    "tab",
    "esc",
    "up",
    "down",
    "left",
    "right"
]);

function isValidToken(token) {
    return (
        typeof token === "string" &&
        Buffer.byteLength(token, "utf8") >= 32 &&
        Buffer.byteLength(token, "utf8") <= 256 &&
        !/[\r\n]/.test(token)
    );
}

function tokensMatch(candidate, expected) {
    if (!isValidToken(candidate) || !isValidToken(expected)) {
        return false;
    }

    const candidateBytes = Buffer.from(candidate, "utf8");
    const expectedBytes = Buffer.from(expected, "utf8");

    return (
        candidateBytes.length === expectedBytes.length &&
        crypto.timingSafeEqual(candidateBytes, expectedBytes)
    );
}

function normalizeCommand(message) {
    if (!message || message.type !== "command") {
        return null;
    }

    if (message.action === "move") {
        if (
            !Number.isInteger(message.x) ||
            !Number.isInteger(message.y) ||
            Math.abs(message.x) > 100 ||
            Math.abs(message.y) > 100
        ) {
            return null;
        }

        return {
            type: "command",
            action: "move",
            x: message.x,
            y: message.y
        };
    }

    if (
        message.action === "scroll" &&
        Number.isInteger(message.amount) &&
        Math.abs(message.amount) <= 10
    ) {
        return {
            type: "command",
            action: "scroll",
            amount: message.amount
        };
    }

    if (message.action === "key" && ALLOWED_KEYS.has(message.key)) {
        return {
            type: "command",
            action: "key",
            key: message.key
        };
    }

    if (
        message.action === "click" ||
        message.action === "right_click"
    ) {
        return {
            type: "command",
            action: message.action
        };
    }

    return null;
}

module.exports = { isValidToken, tokensMatch, normalizeCommand };
