const status = document.getElementById("status");
const form = document.getElementById("connectionForm");
const tokenInput = document.getElementById("token");
const connectButton = document.getElementById("connect");
const touchpad = document.getElementById("touchpad");
const leftClick = document.getElementById("leftClick");
const rightClick = document.getElementById("rightClick");

let socket = null;
let authenticated = false;
let computerConnected = false;
let disconnectMessage = "Desconectado";

function showStatus(message, color) {
    status.textContent = message;
    status.style.color = color;
}

function updateControls() {
    const enabled = authenticated && computerConnected;
    leftClick.disabled = !enabled;
    rightClick.disabled = !enabled;
    touchpad.classList.toggle("is-disabled", !enabled);
}

function showConnectionStatus() {
    if (!authenticated) {
        return;
    }

    if (computerConnected) {
        showStatus("Celular e computador conectados", "#00ff88");
    } else {
        showStatus("Celular conectado; aguardando computador", "#ffcc66");
    }
}

form.addEventListener("submit", (event) => {
    event.preventDefault();

    if (socket && socket.readyState <= WebSocket.OPEN) {
        return;
    }

    const token = tokenInput.value.trim();

    if (!token) {
        showStatus("Informe o token do celular.", "#ff5555");
        return;
    }

    const protocol =
        window.location.protocol === "https:" ? "wss:" : "ws:";
    const clientSocket = new WebSocket(
        `${protocol}//${window.location.host}/ws/client`
    );

    socket = clientSocket;
    authenticated = false;
    computerConnected = false;
    disconnectMessage = "Desconectado";
    connectButton.disabled = true;
    updateControls();
    showStatus("Conectando ao servidor...", "#ffcc66");

    clientSocket.addEventListener("open", () => {
        clientSocket.send(JSON.stringify({
            type: "authenticate",
            token
        }));
        tokenInput.value = "";
    });

    clientSocket.addEventListener("message", (event) => {
        let response;

        try {
            response = JSON.parse(event.data);
        } catch {
            disconnectMessage = "Resposta inválida do servidor.";
            clientSocket.close();
            return;
        }

        if (response.type === "authenticated" && response.role === "phone") {
            authenticated = true;
            computerConnected = response.agentConnected === true;
            connectButton.disabled = false;
            showConnectionStatus();
            updateControls();
            return;
        }

        if (response.type === "status") {
            computerConnected = response.agentConnected === true;
            showConnectionStatus();
            updateControls();
            return;
        }

        if (response.type === "auth_error") {
            disconnectMessage = response.message || "Token inválido.";
            showStatus(disconnectMessage, "#ff5555");
            clientSocket.close();
            return;
        }

        if (response.type === "error") {
            if (response.code === "computer_offline") {
                computerConnected = false;
                updateControls();
            }

            disconnectMessage =
                response.message || "Não foi possível concluir a operação.";
            showStatus(disconnectMessage, "#ff5555");
        }
    });

    clientSocket.addEventListener("error", () => {
        disconnectMessage =
            "Falha ao conectar. Confira a URL e o serviço Render.";
        showStatus(disconnectMessage, "#ff5555");
    });

    clientSocket.addEventListener("close", () => {
        if (socket !== clientSocket) {
            return;
        }

        socket = null;
        authenticated = false;
        computerConnected = false;
        connectButton.disabled = false;
        updateControls();
        showStatus(disconnectMessage, "#ff5555");
    });
});

function sendCommand(command) {
    if (
        authenticated &&
        computerConnected &&
        socket &&
        socket.readyState === WebSocket.OPEN
    ) {
        socket.send(JSON.stringify({
            type: "command",
            ...command
        }));
    }
}

let lastX = 0;
let lastY = 0;
let pointerActive = false;

touchpad.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" || !computerConnected) {
        return;
    }

    pointerActive = true;
    lastX = event.clientX;
    lastY = event.clientY;
    touchpad.setPointerCapture(event.pointerId);
});

touchpad.addEventListener("pointermove", (event) => {
    if (!pointerActive || event.pointerType === "touch") {
        return;
    }

    const deltaX = event.clientX - lastX;
    const deltaY = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;

    sendCommand({
        action: "move",
        x: Math.max(-100, Math.min(100, Math.round(deltaX * 1.5))),
        y: Math.max(-100, Math.min(100, Math.round(deltaY * 1.5)))
    });
});

touchpad.addEventListener("pointerup", (event) => {
    if (event.pointerType !== "touch") {
        pointerActive = false;
    }
});

touchpad.addEventListener("pointercancel", () => {
    pointerActive = false;
});

let lastTouchX = 0;
let lastTouchY = 0;
let lastScrollY = 0;
let scrollAccumulator = 0;

touchpad.addEventListener("touchstart", (event) => {
    event.preventDefault();

    if (event.touches.length === 1) {
        lastTouchX = event.touches[0].clientX;
        lastTouchY = event.touches[0].clientY;
    }

    if (event.touches.length === 2) {
        lastScrollY =
            (event.touches[0].clientY + event.touches[1].clientY) / 2;
        scrollAccumulator = 0;
    }
}, { passive: false });

touchpad.addEventListener("touchmove", (event) => {
    event.preventDefault();

    if (!computerConnected) {
        return;
    }

    if (event.touches.length === 1) {
        const touch = event.touches[0];
        const deltaX = touch.clientX - lastTouchX;
        const deltaY = touch.clientY - lastTouchY;
        lastTouchX = touch.clientX;
        lastTouchY = touch.clientY;

        sendCommand({
            action: "move",
            x: Math.max(-100, Math.min(100, Math.round(deltaX * 1.5))),
            y: Math.max(-100, Math.min(100, Math.round(deltaY * 1.5)))
        });
    } else if (event.touches.length === 2) {
        const currentY =
            (event.touches[0].clientY + event.touches[1].clientY) / 2;
        const deltaY = currentY - lastScrollY;
        lastScrollY = currentY;
        scrollAccumulator -= deltaY;

        const amount = Math.trunc(scrollAccumulator / 25);

        if (amount !== 0) {
            sendCommand({
                action: "scroll",
                amount: Math.max(-10, Math.min(10, amount))
            });
            scrollAccumulator -= amount * 25;
        }
    }
}, { passive: false });

touchpad.addEventListener("touchend", (event) => {
    if (event.touches.length === 1) {
        lastTouchX = event.touches[0].clientX;
        lastTouchY = event.touches[0].clientY;
    }
});

touchpad.addEventListener("wheel", (event) => {
    event.preventDefault();

    const multiplier =
        event.deltaMode === 1
            ? 16
            : event.deltaMode === 2
                ? touchpad.clientHeight
                : 1;
    const amount = Math.max(
        -10,
        Math.min(10, Math.round((-event.deltaY * multiplier) / 50))
    );

    if (amount !== 0) {
        sendCommand({ action: "scroll", amount });
    }
}, { passive: false });

leftClick.addEventListener("click", () => {
    sendCommand({ action: "click" });
});

rightClick.addEventListener("click", () => {
    sendCommand({ action: "right_click" });
});

updateControls();
