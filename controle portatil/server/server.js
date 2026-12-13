
const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const { spawn } = require("child_process");
const path = require("path");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = 3000;

const TOKEN = crypto.randomBytes(24).toString("hex");

// Inicia o Python
const python = spawn(
    "py",
    [path.join(__dirname, "../python/controller.py")]
);

// Confirma que o Python iniciou
python.on("spawn", () => {
    console.log("Controlador Python iniciado!");
});

// Captura erros do Python
python.stderr.on("data", (data) => {
    console.error("Erro Python:", data.toString());
});

// Captura falhas ao iniciar o Python
python.on("error", (error) => {
    console.error("Falha ao iniciar Python:", error.message);
});

// Detecta quando o Python encerra
python.on("exit", (code) => {
    console.log("Python encerrou. Código:", code);
});

// Disponibiliza a interface web
app.use(express.static(path.join(__dirname, "../client")));

wss.on("connection", (socket, request) => {
    let authenticated = false;

    const clientAddress =
        request.socket.remoteAddress || "desconhecido";

    console.log(
        `[${new Date().toISOString()}] Tentativa de conexão de ${clientAddress}`
    );

    socket.on("message", (message) => {
        try {
            const data = JSON.parse(message.toString());

            // Verifica o token de acesso
            if (!authenticated) {
                if (data.token === TOKEN) {
                    authenticated = true;

                    console.log(
                        `[${new Date().toISOString()}] Cliente autenticado: ${clientAddress}`
                    );

                    socket.send(JSON.stringify({
                        status: "connected"
                    }));

                } else {
                    console.warn(
                        `[${new Date().toISOString()}] Token inválido de ${clientAddress}; conexão recusada`
                    );

                    socket.close();
                }

                return;
            }

            // Ações permitidas
            const allowedActions = [
                "move",
                "click",
                "right_click",
                "key"
            ];

            if (!allowedActions.includes(data.action)) return;

            // Envia os comandos para o Python
            if (python.stdin.writable) {
                python.stdin.write(JSON.stringify(data) + "\n");
            }

        } catch (error) {
            console.error(
                `Mensagem inválida de ${clientAddress}: ${error.message}`
            );
        }
    });

    socket.on("close", () => {
        if (authenticated) {
            console.log(
                `[${new Date().toISOString()}] Cliente desconectado: ${clientAddress}`
            );
        }
    });
});

// Inicia o servidor
server.listen(PORT, "0.0.0.0", () => {
    console.log("Servidor iniciado!");
    console.log("Porta:", PORT);
    console.log("Token de acesso:", TOKEN);
});
