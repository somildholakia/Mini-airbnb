(() => {
    "use strict";

    if (typeof window.io !== "function") return;

    const socket = window.io({
        path: "/socket.io",
        autoConnect: false,
        transports: ["websocket"],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 30000,
        timeout: 15000
    });

    const HEARTBEAT_INTERVAL_MS = 4 * 60 * 1000;
    let heartbeatTimer = null;

    function sendHeartbeat() {
        if (active() && socket.connected) {
            socket.emit("site:keepalive");
        }
    }

    function startHeartbeat() {
        if (heartbeatTimer !== null) return;
        heartbeatTimer = window.setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);
    }

    function stopHeartbeat() {
        if (heartbeatTimer !== null) {
            window.clearInterval(heartbeatTimer);
            heartbeatTimer = null;
        }
        socket.disconnect();
    }

    function active() { return navigator.onLine && document.visibilityState === "visible"; }

    function ensureConnected() {
        if (active() && !socket.connected) {
            socket.connect();
        }
    }

    function sync() {
        if (!active()) return stopHeartbeat();
        startHeartbeat();
        ensureConnected();
    }

    socket.on("connect", sendHeartbeat);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    window.addEventListener("pageshow", sync);
    window.addEventListener("pagehide", stopHeartbeat);
    document.addEventListener("visibilitychange", sync);
    sync();
})();
