"use strict";

const { spawn } = require("node:child_process");
const path = require("node:path");
const WebSocket = require("ws");
const { isValidToken, normalizeCommand } = require("./protocol");

const MAX_MESSAGE_BYTES = 4096;
const MAX_RECONNECT_DELAY_MS = 30000;

function readConfig(environment = process.env) {
    if (!environment.RENDER_URL) {
        throw new Error("Set RENDER_URL to your Render service URL.");
    }

    if (!isValidToken(environment.AGENT_TOKEN)) {
        throw new Error("AGENT_TOKEN must contain at least 32 characters.");
    }

    let relayUrl;

    try {
        relayUrl = new URL(environment.RENDER_URL);
    } catch {
        throw new Error("RENDER_URL must be a valid HTTPS URL.");
    }

    const localHttp =
        relayUrl.protocol === "http:" &&
        ["localhost", "127.0.0.1", "::1"].includes(relayUrl.hostname);

    if (relayUrl.protocol !== "https:" && !localHttp) {
        throw new Error("Use HTTPS for the Render service URL.");
    }

    if (relayUrl.username || relayUrl.password || relayUrl.search || relayUrl.hash) {
        throw new Error("RENDER_URL must not contain credentials or query values.");
    }

    const socketUrl = new URL("/ws/agent", relayUrl);
    socketUrl.protocol = relayUrl.protocol === "https:" ? "wss:" : "ws:";

    return {
        agentToken: environment.AGENT_TOKEN,
        socketUrl,
        pythonCommand:
            environment.PYTHON ||
            (process.platform === "win32" ? "py" : "python3")
    };
}

function startAgent(config = readConfig()) {
    const controllerPath = path.join(__dirname, "../python/controller.py");
    const python = spawn(
        config.pythonCommand,
        ["-u", controllerPath],
        {
            stdio: ["pipe", "ignore", "pipe"],
            windowsHide: true
        }
    );

    let stopping = false;
    let reconnectDelay = 1000;
    let reconnectTimer = null;
    let socket = null;

    function stop(exitCode = 0) {
        if (stopping) {
            return;
        }

        stopping = true;
        process.exitCode = exitCode;

        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
        }

        if (socket && socket.readyState < WebSocket.CLOSING) {
            socket.close(1000, "Agent stopping");
        }

        if (python.exitCode === null) {
            python.kill();
        }
    }

    python.on("error", (error) => {
        console.error("Could not start the Python controller:", error.message);
        stop(1);
    });

    python.stderr.on("data", (chunk) => {
        process.stderr.write(chunk);
    });

    python.stdin.on("error", (error) => {
        console.error("Python controller input error:", error.message);
        stop(1);
    });

    python.on("exit", (code) => {
        if (!stopping) {
            console.error(`Python controller exited with code ${code}.`);
            stop(code || 1);
        }
    });

    function connect() {
        if (stopping) {
            return;
        }

        socket = new WebSocket(config.socketUrl, {
            maxPayload: MAX_MESSAGE_BYTES
        });

        socket.on("open", () => {
            socket.send(
                JSON.stringify({
                    type: "authenticate",
                    token: config.agentToken
                })
            );
        });

        socket.on("message", (rawMessage) => {
            let message;

            try {
                message = JSON.parse(rawMessage.toString());
            } catch {
                console.error("Received an invalid message from the relay.");
                socket.close(1008, "Invalid relay message");
                return;
            }

            if (
                message.type === "authenticated" &&
                message.role === "computer"
            ) {
                reconnectDelay = 1000;
                console.log("Computer connected to the relay.");
                return;
            }

            if (message.type === "auth_error") {
                console.error("The relay rejected AGENT_TOKEN.");
                stop(1);
                return;
            }

            const command = normalizeCommand(message);

            if (!command) {
                console.error("The relay sent a disallowed command.");
                socket.close(1008, "Disallowed command");
                return;
            }

            if (!python.stdin.writable) {
                console.error("Python controller is not accepting commands.");
                return;
            }

            python.stdin.write(`${JSON.stringify(command)}\n`);
        });

        socket.on("error", (error) => {
            console.error("Relay connection error:", error.message);
        });

        socket.on("close", (code) => {
            if (stopping) {
                return;
            }

            if (code === 4001) {
                console.error("The relay rejected AGENT_TOKEN.");
                stop(1);
                return;
            }

            reconnectTimer = setTimeout(connect, reconnectDelay);
            reconnectDelay = Math.min(
                reconnectDelay * 2,
                MAX_RECONNECT_DELAY_MS
            );
        });
    }

    process.once("SIGINT", () => stop());
    process.once("SIGTERM", () => stop());
    connect();

    return { stop };
}

if (require.main === module) {
    try {
        startAgent();
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}

module.exports = { readConfig, startAgent };
