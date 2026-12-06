/*
Copyright 2014 Jonas Devlieghere
Modified 2026 Jared Fleischer

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

const URL_MAGNET = "https://api.real-debrid.com/rest/1.0/torrents/addMagnet";
const URL_UNRESTRICT = "https://api.real-debrid.com/rest/1.0/unrestrict/link";
const URL_UNRESTRICT_FOLDER = "https://api.real-debrid.com/rest/1.0/unrestrict/folder";
const URL_USER = "https://api.real-debrid.com/rest/1.0/user";

const NORMAL_NOTIFICATION_PREFIX = "id_";
const PROGRESS_NOTIFICATION_PREFIX = "prog_";
const CONTEXT_MENU_ID = "download-with-real-debrid";
const OFFSCREEN_DOCUMENT_PATH = "html/offscreen.html";

const DEFAULT_OPTIONS = {
    apiKey: "",
    warningPercentage: 75,
    warningDays: 7,
    bypassNativeDl: false,
    splittingSize: 50,
    torrentHost: "real-debrid.com"
};

/* Helpers */
async function getOptions() {
    return chrome.storage.sync.get(DEFAULT_OPTIONS);
}

async function getSessionState() {
    return chrome.storage.session.get({
        notificationId: 0,
        progressNotificationId: 0,
        callbacks: {},
        urls: [],
        activeDownloads: []
    });
}

async function copyToClipboard(text) {
    if (!text) return;

    const existingContexts = await chrome.runtime.getContexts({
        contextTypes: ["OFFSCREEN_DOCUMENT"],
        documentUrls: [chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH)]
    });

    if (existingContexts.length === 0) {
        await chrome.offscreen.createDocument({
            url: OFFSCREEN_DOCUMENT_PATH,
            reasons: ["CLIPBOARD"],
            justification: "Copy unrestricted download URL to clipboard"
        });
    }

    chrome.runtime.sendMessage({
        target: "offscreen",
        action: "copy-to-clipboard",
        data: text
    });
}

/* Notifier */
const nf = {
    async basic(title, text, actionName) {
        const state = await getSessionState();
        const id = state.notificationId + 1;
        const notificationId = NORMAL_NOTIFICATION_PREFIX + id;
        const callbacks = state.callbacks;

        if (actionName) {
            callbacks[notificationId] = actionName;
        }

        await chrome.storage.session.set({
            notificationId: id,
            callbacks: callbacks
        });

        chrome.notifications.create(notificationId, {
            iconUrl: "/icons/RDIcon-128.png",
            type: "basic",
            title: title,
            message: text,
            priority: 1
        });
    },

    async nextProgressId() {
        const state = await getSessionState();
        const id = state.progressNotificationId + 1;
        await chrome.storage.session.set({ progressNotificationId: id });
        return id;
    },

    async progress(id, title, text, progress, folderSize = 0) {
        const notificationId = PROGRESS_NOTIFICATION_PREFIX + id;
        const options = {
            iconUrl: "/icons/RDIcon-128.png",
            type: "progress",
            title: title,
            message: text,
            priority: 1,
            progress: progress
        };

        if (progress === 100) {
            options.buttons = [{
                title: "Copy URL To Clipboard",
                iconUrl: "/icons/copy_18dp_2x.png"
            }];
        }

        if (progress > 0) {
            chrome.notifications.update(notificationId, options, async () => {
                if (progress === 100 && folderSize <= 1) {
                    const state = await getSessionState();
                    const urls = state.urls;
                    const existing = urls.find((obj) => obj.id === notificationId);
                    if (existing && existing.url) {
                        // Folder URLs already accumulated
                    } else if (existing) {
                        existing.url = text;
                    } else {
                        urls.push({ id: notificationId, url: text });
                    }
                    await chrome.storage.session.set({ urls: urls });
                }
            });
        } else {
            chrome.notifications.create(notificationId, options);
            const state = await getSessionState();
            const urls = state.urls;
            urls.push({ id: notificationId, url: "" });
            await chrome.storage.session.set({ urls: urls });
        }
    },

    async appendFolderUrl(id, url, isLast) {
        const notificationId = PROGRESS_NOTIFICATION_PREFIX + id;
        const state = await getSessionState();
        const urls = state.urls;
        const existing = urls.find((obj) => obj.id === notificationId);
        if (existing) {
            existing.url += isLast ? url : url + "\n";
        } else {
            urls.push({ id: notificationId, url: isLast ? url : url + "\n" });
        }
        await chrome.storage.session.set({ urls: urls });
    },

    async error(text, actionName, progressId) {
        await nf.basic("Error", text, actionName);
        if (progressId !== undefined) {
            chrome.notifications.clear(PROGRESS_NOTIFICATION_PREFIX + progressId);
        } else {
            const state = await getSessionState();
            if (state.progressNotificationId > 0) {
                chrome.notifications.clear(PROGRESS_NOTIFICATION_PREFIX + state.progressNotificationId);
            }
        }
    },

    async info(text, actionName) {
        await nf.basic("Real-Debrid", text, actionName);
    },

    async clickHandler(notificationId) {
        const state = await getSessionState();
        const actionName = state.callbacks[notificationId];
        if (actionName) {
            delete state.callbacks[notificationId];
            await chrome.storage.session.set({ callbacks: state.callbacks });

            if (actionName === "openOptions") {
                nf.openOptions();
            }
        }
    },

    async buttonClickHandler(notificationId) {
        const state = await getSessionState();
        const clicked = state.urls.find((obj) => obj.id === notificationId);
        if (clicked && clicked.url) {
            await copyToClipboard(clicked.url);
        }
    },

    openOptions() {
        const optionsUrl = chrome.runtime.getURL("html/options.html");
        chrome.tabs.query({ url: optionsUrl }, (tabs) => {
            if (tabs && tabs.length) {
                chrome.tabs.update(tabs[0].id, { active: true });
            } else {
                chrome.tabs.create({ url: optionsUrl });
            }
        });
    }
};

/* Download Manager */
const dm = {
    async download(url, progressId, folderState) {
        const options = await getOptions();
        if (!options.bypassNativeDl) {
            chrome.downloads.download({ url: url }, async (downloadId) => {
                if (downloadId !== undefined) {
                    await dm.addToActive(downloadId);
                }
            });
        } else {
            chrome.tabs.create({ url: url, active: false });
        }

        if (!folderState || folderState.remaining <= 0) {
            await nf.progress(progressId, "Success!", url, 100, 0);
        } else if (folderState.remaining === 1) {
            folderState.remaining = 0;
            await nf.appendFolderUrl(progressId, url, true);
            await nf.progress(progressId, "Success!", "All folder files successfully added to download queue", 100, 1);
        } else {
            folderState.remaining--;
            await nf.appendFolderUrl(progressId, url, false);
        }
    },

    async addToActive(id) {
        const state = await getSessionState();
        const active = state.activeDownloads;
        active.push(id);
        await chrome.storage.session.set({ activeDownloads: active });
    },

    async removeFromActive(id) {
        const state = await getSessionState();
        const active = state.activeDownloads;
        const index = active.indexOf(id);
        if (index > -1) {
            active.splice(index, 1);
            await chrome.storage.session.set({ activeDownloads: active });
        }
        return active.length;
    },

    async changeHandler(downloadItemDelta) {
        if (!downloadItemDelta.state) return;
        const state = await getSessionState();
        if (state.activeDownloads.indexOf(downloadItemDelta.id) > -1) {
            if (downloadItemDelta.state.current === "complete") {
                const remaining = await dm.removeFromActive(downloadItemDelta.id);
                if (remaining === 0) {
                    await nf.info("All downloads complete", "openOptions");
                }
            } else if (downloadItemDelta.state.current === "interrupted") {
                await dm.removeFromActive(downloadItemDelta.id);
            }
            await rd.checkAccount();
        }
    }
};

/* RealDebrid */
const rd = {
    async selectionHandler(selection) {
        const urls = selection.split(" ");
        const regex = /((([A-Za-z]{3,9}:(?:\/\/)?)(?:[-;:&=\+\$,\w]+@)?[A-Za-z0-9.-]+|(?:www.|[-;:&=\+\$,\w]+@)[A-Za-z0-9.-]+)((?:\/[\+~%\/.\w-_]*)?\??(?:[-\+=&;%@.\w_]*)#?(?:[\w]*))?)/;
        let invalid = false;

        for (const url of urls) {
            if (url.match(regex)) {
                rd.urlHandler(url);
            } else {
                invalid = true;
            }
        }

        if (invalid) {
            await nf.error("Selected text doesn't seem to contain valid download URL(s)");
        }
    },

    async urlHandler(url) {
        const progressId = await nf.nextProgressId();
        await nf.progress(progressId, "Downloading...", "Getting URL", 0);

        const folderRegex = /(\/folder\/)/ig;
        if (url.lastIndexOf("magnet:", 0) === 0) {
            const result = await rd.handleMagnet(url, progressId);
            if (!result) return;
            if (result.uri) {
                chrome.tabs.create({ url: "https://real-debrid.com/torrents" });
            } else {
                await nf.error("Error adding magnet", null, progressId);
            }
        } else if (url.match(folderRegex)) {
            const result = await rd.unrestrictFolder(url, progressId);
            if (!result) return;
            await nf.progress(progressId, "Downloading...", url, 25);
            const folderState = { remaining: result.length };
            for (let item of result) {
                const quoteIdx = item.indexOf('"');
                if (quoteIdx !== -1) {
                    item = item.substring(0, quoteIdx); // RD API seems to return some extra incorrectly formatted information
                }
                await rd.urlHandlerExtension(item, progressId, folderState);
            }
        } else {
            await rd.urlHandlerExtension(url, progressId, null);
        }
    },

    async urlHandlerExtension(url, progressId, folderState) {
        await nf.progress(progressId, "Downloading...", url, 50);
        const result = await rd.unrestrict(url, progressId);
        if (!result) return;
        if (result.download) {
            await dm.download(result.download, progressId, folderState);
        } else {
            await nf.error("Error adding download", null, progressId);
        }
    },

    async post(url, data, progressId) {
        const options = await getOptions();
        const body = new URLSearchParams();
        for (const [key, value] of Object.entries(data)) {
            if (value !== undefined && value !== null) {
                body.append(key, String(value));
            }
        }

        try {
            const response = await fetch(url + "?auth_token=" + encodeURIComponent(options.apiKey), {
                method: "POST",
                credentials: "include",
                body: body
            });
            const text = await response.text();
            if (!response.ok) {
                await rd.handleError(text, progressId);
                return null;
            }
            return text ? JSON.parse(text) : {};
        } catch (err) {
            await nf.error("Network error communicating with Real-Debrid", null, progressId);
            return null;
        }
    },

    async get(url, progressId) {
        const options = await getOptions();
        try {
            const response = await fetch(url + "?auth_token=" + encodeURIComponent(options.apiKey), {
                method: "GET",
                credentials: "include"
            });
            const text = await response.text();
            if (!response.ok) {
                await rd.handleError(text, progressId);
                return null;
            }
            return text ? JSON.parse(text) : {};
        } catch (err) {
            await nf.error("Network error communicating with Real-Debrid", null, progressId);
            return null;
        }
    },

    async handleError(result, progressId) {
        let parsed;
        try {
            parsed = JSON.parse(result);
        } catch (e) {
            await nf.error("Uh Oh. Real-Debrid API responded with an unexpected error.", null, progressId);
            return;
        }

        switch (parsed.error_code) {
            case -1:
                await nf.error("Real-Debrid internal error", null, progressId);
                break;
            case 8:
            case 9:
                await nf.error("Unable to authenticate with Real-Debrid. Please click here to set-up your API key.", "openOptions", progressId);
                break;
            case 14:
                await nf.error("Account locked", null, progressId);
                break;
            case 15:
                await nf.error("Account not activated", null, progressId);
                break;
            case 16:
                await nf.error("Unsupported hoster", null, progressId);
                break;
            case 17:
                await nf.error("Hoster in maintenance", null, progressId);
                break;
            case 18:
                await nf.error("Hoster limit reached", null, progressId);
                break;
            case 19:
                await nf.error("Hoster temporarily unavailable", null, progressId);
                break;
            case 20:
                await nf.error("Hoster not available for free users", null, progressId);
                break;
            case 21:
                await nf.error("Too many active downloads", null, progressId);
                break;
            default:
                await nf.error("Uh Oh. Real-Debrid API responded with an unknown error. Code #: " + parsed.error_code, null, progressId);
        }
    },

    async unrestrict(url, progressId) {
        return rd.post(URL_UNRESTRICT, { link: url }, progressId);
    },

    async unrestrictFolder(url, progressId) {
        return rd.post(URL_UNRESTRICT_FOLDER, { link: url }, progressId);
    },

    async account() {
        return rd.get(URL_USER);
    },

    async handleMagnet(magnetLink, progressId) {
        const options = await getOptions();
        return rd.post(URL_MAGNET, {
            magnet: magnetLink,
            split: options.splittingSize,
            host: options.torrentHost
        }, progressId);
    },

    async checkPremium(data) {
        if (!data || !data.expiration) return;
        const options = await getOptions();
        const local = await chrome.storage.local.get({ warnings: [] });
        const warnings = local.warnings;

        const today = new Date();
        const expiration = new Date(data.expiration);
        const daysLeft = Math.round(Math.abs((expiration.getTime() - today.getTime()) / (24 * 60 * 60 * 1000)));

        const key = "premium-left";
        const index = warnings.indexOf(key);

        if (daysLeft <= options.warningDays && index === -1) {
            await nf.info("You have only " + daysLeft + " days left of premium. Click here to change warnings preferences.", "openOptions");
            warnings.push(key);
            await chrome.storage.local.set({ warnings: warnings });
        } else if (daysLeft > options.warningDays && index !== -1) {
            warnings.splice(index, 1);
            await chrome.storage.local.set({ warnings: warnings });
        }
    },

    async checkAccount() {
        const options = await getOptions();
        if (!options.apiKey) return;
        const result = await rd.account();
        if (result) {
            await rd.checkPremium(result);
        }
    }
};

/* Installer */
const installer = {
    onInstall() {
        chrome.tabs.create({ url: chrome.runtime.getURL("html/options.html") }, () => {
            nf.info("Extension installed");
        });
    },

    onUpdate(prevVersion, currVersion) {
        const prevVersionDigits = (prevVersion || "").split(".");
        const currVersionDigits = (currVersion || "").split(".");
        if (prevVersionDigits.length >= 2 &&
            currVersionDigits.length >= 2 &&
            prevVersionDigits[0] === currVersionDigits[0] &&
            prevVersionDigits[1] === currVersionDigits[1]) {
            console.log("Extension updated (bugfix) to version " + currVersion);
        } else {
            const message = "Extension updated to version " + currVersion + ".";
            nf.info(message);
        }
    },

    installHandler(details) {
        chrome.contextMenus.removeAll(() => {
            chrome.contextMenus.create({
                id: CONTEXT_MENU_ID,
                title: "Download with Real-Debrid",
                contexts: ["link", "selection"]
            });
        });

        const currVersion = chrome.runtime.getManifest().version;
        if (details.reason === "install") {
            installer.onInstall();
        } else if (details.reason === "update") {
            installer.onUpdate(details.previousVersion, currVersion);
        }
    }
};

/* Register Top-Level Chrome Event Listeners */
chrome.runtime.onInstalled.addListener(installer.installHandler);

chrome.runtime.onStartup.addListener(() => {
    rd.checkAccount();
});

chrome.runtime.onMessage.addListener((request) => {
    if (request && request.url) {
        rd.urlHandler(request.url);
    }
});

chrome.contextMenus.onClicked.addListener((info) => {
    if (info.menuItemId !== CONTEXT_MENU_ID) return;
    if (typeof info.selectionText !== "undefined") {
        rd.selectionHandler(info.selectionText);
    } else if (typeof info.linkUrl !== "undefined") {
        rd.urlHandler(info.linkUrl);
    }
});

chrome.notifications.onClicked.addListener(nf.clickHandler);
chrome.notifications.onButtonClicked.addListener(nf.buttonClickHandler);
chrome.downloads.onChanged.addListener(dm.changeHandler);
