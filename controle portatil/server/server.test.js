"use strict";

const assert = require("node:assert/strict");
const { once } = require("node:events");
const test = require("node:test");
const WebSocket = require("ws");
const { readConfig } = require("./agent");
const { createRelayServer } = require("./server");

const AGENT_TOKEN = "a".repeat(64);
const PHONE_TOKEN = "b".repeat(64);

async function startRelay() {
    const server = createRelayServer({ agentToken: AGENT_TOKEN, phoneToken: PHONE_TOKEN });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");

    return {
        server,
        url: `ws://127.0.0.1:${server.address().port}`,
        async close() {
            server.stopHeartbeat();
            for (const socket of server.webSocketServer.clients) {
                socket.terminate();
            }
            await new Promise((resolve) => server.close(resolve));
        }
    };
}

async function authenticate(url, role, token) {
    const socket = new WebSocket(`${url}/ws/${role}`);
    await once(socket, "open");
    const responsePromise = once(socket, "message");
    const closePromise = once(socket, "close");
    socket.send(JSON.stringify({ type: "authenticate", token }));
    const [rawResponse] = await responsePromise;
    return {
        socket,
        response: JSON.parse(rawResponse.toString()),
        closePromise
    };
}

test("requires distinct, long agent and phone tokens", () => {
    assert.throws(
        () => createRelayServer({ agentToken: "short", phoneToken: PHONE_TOKEN }),
        /at least 32 characters/
    );
    assert.throws(
        () => createRelayServer({ agentToken: AGENT_TOKEN, phoneToken: AGENT_TOKEN }),
        /must be different/
    );
});

test("requires HTTPS for public relay URLs and builds the agent WebSocket URL", () => {
    const config = readConfig({
        RENDER_URL: "https://my-control.onrender.com",
        AGENT_TOKEN
    });

    assert.equal(config.socketUrl.href, "wss://my-control.onrender.com/ws/agent");
    assert.throws(
        () =>
            readConfig({
                RENDER_URL: "http://my-control.onrender.com",
                AGENT_TOKEN
            }),
        /Use HTTPS/
    );
});

test("authenticates each role with its own token and relays validated commands", async (t) => {
    const relay = await startRelay();
    t.after(() => relay.close());

    const httpUrl = relay.url.replace(/^ws:/, "http:");
    const pageResponse = await fetch(`${httpUrl}/`);
    assert.equal(pageResponse.status, 200);
    assert.match(await pageResponse.text(), /PHONE_TOKEN/);

    const styleResponse = await fetch(`${httpUrl}/styles.css`);
    assert.equal(styleResponse.status, 200);
    assert.match(styleResponse.headers.get("content-type"), /text\/css/);

    const initialHealth = await fetch(`${httpUrl}/healthz`);
    assert.deepEqual(await initialHealth.json(), {
        status: "ok",
        computerConnected: false
    });

    const wrongAgent = await authenticate(relay.url, "agent", PHONE_TOKEN);
    assert.equal(wrongAgent.response.type, "auth_error");
    const [agentCloseCode] = await wrongAgent.closePromise;
    assert.equal(agentCloseCode, 4001);

    const wrongPhone = await authenticate(relay.url, "client", AGENT_TOKEN);
    assert.equal(wrongPhone.response.type, "auth_error");
    const [phoneCloseCode] = await wrongPhone.closePromise;
    assert.equal(phoneCloseCode, 4001);

    const phone = await authenticate(relay.url, "client", PHONE_TOKEN);
    assert.deepEqual(phone.response, {
        type: "authenticated",
        role: "phone",
        agentConnected: false
    });

    const offlineErrorPromise = once(phone.socket, "message");
    phone.socket.send(JSON.stringify({
        type: "command",
        action: "click"
    }));
    const [rawOfflineError] = await offlineErrorPromise;
    assert.equal(JSON.parse(rawOfflineError.toString()).code, "computer_offline");

    const onlineStatusPromise = once(phone.socket, "message");
    const agent = await authenticate(relay.url, "agent", AGENT_TOKEN);
    assert.deepEqual(agent.response, {
        type: "authenticated",
        role: "computer"
    });
    const [rawOnlineStatus] = await onlineStatusPromise;
    assert.deepEqual(JSON.parse(rawOnlineStatus.toString()), {
        type: "status",
        agentConnected: true
    });

    const connectedHealth = await fetch(`${httpUrl}/healthz`);
    assert.deepEqual(await connectedHealth.json(), {
        status: "ok",
        computerConnected: true
    });

    const commandPromise = once(agent.socket, "message");
    phone.socket.send(JSON.stringify({
        type: "command",
        action: "move",
        x: 20,
        y: -10,
        ignored: true
    }));

    const [rawCommand] = await commandPromise;
    assert.deepEqual(JSON.parse(rawCommand.toString()), {
        type: "command",
        action: "move",
        x: 20,
        y: -10
    });

    const errorPromise = once(phone.socket, "message");
    phone.socket.send(JSON.stringify({
        type: "command",
        action: "key",
        key: "a"
    }));
    const [rawError] = await errorPromise;
    assert.deepEqual(JSON.parse(rawError.toString()), {
        type: "error",
        code: "invalid_command",
        message: "Comando não permitido."
    });
});
