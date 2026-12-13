"use strict";

const express = require("express");
const http = require("node:http");
const path = require("node:path");
const { WebSocket, WebSocketServer } = require("ws");
const {
    isValidToken,
    tokensMatch,
    normalizeCommand
} = require("./protocol");

const MAX_MESSAGE_BYTES = 4096;

function createRelayServer({ agentToken, phoneToken }) {
    if (!isValidToken(agentToken) || !isValidToken(phoneToken)) {
        throw new Error(
            "AGENT_TOKEN and PHONE_TOKEN must each contain at least 32 characters."
        );
    }

    if (tokensMatch(agentToken, phoneToken)) {
        throw new Error("AGENT_TOKEN and PHONE_TOKEN must be different.");
    }

    const app = express();
    app.disable("x-powered-by");

    let agentSocket = null;
    let phoneSocket = null;

    const isAgentConnected = () =>
        agentSocket !== null &&
        agentSocket.readyState === WebSocket.OPEN &&
        agentSocket.authenticated === true;

    function send(socket, message) {
        if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(message));
        }
    }

    function sendPhoneStatus() {
        send(phoneSocket, {
            type: "status",
            agentConnected: isAgentConnected()
        });
    }

    app.get("/healthz", (_request, response) => {
        response.json({
            status: "ok",
            computerConnected: isAgentConnected()
        });
    });

    app.use(express.static(path.join(__dirname, "../client")));

    const server = http.createServer(app);
    const webSocketServer = new WebSocketServer({
        noServer: true,
        maxPayload: MAX_MESSAGE_BYTES
    });

    server.on("upgrade", (request, socket, head) => {
        let pathname;

        try {
            pathname = new URL(request.url, "http://localhost").pathname;
        } catch {
            socket.destroy();
            return;
        }

        const roleByPath = {
            "/ws/agent": "agent",
            "/ws/client": "phone"
        };
        const role = roleByPath[pathname];

        if (!role) {
            socket.write(
                "HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n"
            );
            socket.destroy();
            return;
        }

        webSocketServer.handleUpgrade(request, socket, head, (client) => {
            webSocketServer.emit("connection", client, role);
        });
    });

    webSocketServer.on("connection", (socket, role) => {
        socket.authenticated = false;
        socket.isAlive = true;
        socket.on("pong", () => {
            socket.isAlive = true;
        });

        socket.on("message", (rawMessage) => {
            let message;

            try {
                message = JSON.parse(rawMessage.toString());
            } catch {
                send(socket, {
                    type: "error",
                    code: "invalid_message",
                    message: "Mensagem inválida."
                });
                socket.close(1008, "Invalid message");
                return;
            }

            if (!socket.authenticated) {
                const expectedToken =
                    role === "agent" ? agentToken : phoneToken;
                const validAuthentication =
                    message &&
                    message.type === "authenticate" &&
                    tokensMatch(message.token, expectedToken);

                if (!validAuthentication) {
                    send(socket, {
                        type: "auth_error",
                        message: "Token inválido."
                    });
                    socket.close(4001, "Unauthorized");
                    return;
                }

                socket.authenticated = true;

                if (role === "agent") {
                    if (
                        agentSocket &&
                        agentSocket !== socket &&
                        agentSocket.readyState === WebSocket.OPEN
                    ) {
                        agentSocket.close(4002, "Replaced by a new agent");
                    }

                    agentSocket = socket;
                    send(socket, {
                        type: "authenticated",
                        role: "computer"
                    });
                    sendPhoneStatus();
                    return;
                }

                if (
                    phoneSocket &&
                    phoneSocket !== socket &&
                    phoneSocket.readyState === WebSocket.OPEN
                ) {
                    phoneSocket.close(4002, "Replaced by a new phone");
                }

                phoneSocket = socket;
                send(socket, {
                    type: "authenticated",
                    role: "phone",
                    agentConnected: isAgentConnected()
                });
                return;
            }

            if (role !== "phone") {
                socket.close(1008, "Unexpected agent message");
                return;
            }

            const command = normalizeCommand(message);

            if (!command) {
                send(socket, {
                    type: "error",
                    code: "invalid_command",
                    message: "Comando não permitido."
                });
                return;
            }

            if (!isAgentConnected()) {
                send(socket, {
                    type: "error",
                    code: "computer_offline",
                    message: "O agente do computador está desconectado."
                });
                sendPhoneStatus();
                return;
            }

            agentSocket.send(JSON.stringify(command), (error) => {
                if (error) {
                    send(socket, {
                        type: "error",
                        code: "command_delivery_failed",
                        message: "Não foi possível enviar o comando ao computador."
                    });
                }
            });
        });

        socket.on("close", () => {
            if (agentSocket === socket) {
                agentSocket = null;
                sendPhoneStatus();
            }

            if (phoneSocket === socket) {
                phoneSocket = null;
            }
        });

        socket.on("error", (error) => {
            console.error("WebSocket connection error:", error.message);
        });
    });

    const heartbeat = setInterval(() => {
        for (const socket of webSocketServer.clients) {
            if (socket.isAlive === false) {
                socket.terminate();
                continue;
            }

            socket.isAlive = false;
            socket.ping();
        }
    }, 30000);
    heartbeat.unref();

    server.webSocketServer = webSocketServer;
    server.stopHeartbeat = () => clearInterval(heartbeat);

    return server;
}

function startServer() {
    const port = Number(process.env.PORT || 3000);

    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error("PORT must be a valid TCP port.");
    }

    const server = createRelayServer({
        agentToken: process.env.AGENT_TOKEN,
        phoneToken: process.env.PHONE_TOKEN
    });

    server.on("error", (error) => {
        console.error("Server error:", error.message);
        process.exitCode = 1;
    });

    server.listen(port, "0.0.0.0", () => {
        console.log(`Relay server listening on port ${port}.`);
    });

    process.once("SIGTERM", () => {
        server.stopHeartbeat();
        for (const socket of server.webSocketServer.clients) {
            socket.close(1001, "Server shutting down");
        }
        server.close();
    });

    return server;
}

if (require.main === module) {
    try {
        startServer();
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}

module.exports = { createRelayServer, startServer };
