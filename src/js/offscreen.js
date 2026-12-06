chrome.runtime.onMessage.addListener((message) => {
    if (message && message.target === "offscreen" && message.action === "copy-to-clipboard") {
        const textEl = document.getElementById("clipboard-area");
        textEl.value = message.data;
        textEl.select();
        document.execCommand("copy");
    }
});
