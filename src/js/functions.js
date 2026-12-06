/*
 * Copyright 2014 Jonas Devlieghere
 * Modified 2026 Jared Fleischer
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

var SVG_ERROR =
    '<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="12" r="10"></circle>' +
        '<line x1="12" y1="8" x2="12" y2="12"></line>' +
        '<line x1="12" y1="16" x2="12.01" y2="16"></line>' +
    '</svg>';

var SVG_LINK =
    '<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" title="Original URL">' +
        '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>' +
        '<path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>' +
    '</svg>';

var SVG_CLOUD_DOWNLOAD =
    '<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" title="Unrestricted Download">' +
        '<path d="M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.8A7 7 0 1 0 4 14.9"></path>' +
        '<polyline points="8 17 12 21 16 17"></polyline>' +
        '<line x1="12" y1="12" x2="12" y2="21"></line>' +
    '</svg>';

function bytesToSize(bytes) { // from http://scratch99.com/web-development/javascript/convert-bytes-to-mb-kb/
    var sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    if (bytes === 0) return 'n/a';
    var i = parseInt(Math.floor(Math.log(bytes) / Math.log(1024)));
    if (i === 0) return bytes + ' ' + sizes[i];
    return (bytes / Math.pow(1024, i)).toFixed(1) + ' ' + sizes[i];
}

function loginRequired() {
    $("section.login-required").children().hide();
    $("section.login-required .api-error-banner").remove();
    $("section.login-required").append(
        '<div class="api-error-banner">' + SVG_ERROR + '<span>Could not reach Real-Debrid API.</span></div>'
    );
}

var toastTimer = null;

function showToast(message, type) {
    var toast = document.getElementById("toast");
    if (!toast) return;
    toast.querySelector(".toast-text").textContent = message;
    toast.classList.remove("toast-success", "toast-error", "is-visible");
    if (type) {
        toast.classList.add("toast-" + type);
    }
    void toast.offsetWidth;
    toast.classList.add("is-visible");
    if (toastTimer) {
        clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(function() {
        toast.classList.remove("is-visible");
    }, 2200);
}

function getApiKey(callback) {
    chrome.storage.sync.get({
        'apiKey': ''
    }, function(result) {
        callback(result.apiKey);
    });
}

function api(url, callback) {
    getApiKey(function(key) {
        $.ajax({
            type: "GET",
            url: url + "?auth_token=" + key,
            dataType: "json",
            data: {},
            crossDomain: true,
            xhrFields: {
                withCredentials: true
            },
            success: callback,
            error: function() {
                loginRequired();
            }
        });
    });
}

function getDownloads(callback) {
    var url = "https://api.real-debrid.com/rest/1.0/downloads";
    api(url, function(data) {
        var html = '',
            createdDate,
            prettySize,
            mime,
            hoster,
            originalUrl,
            unrestrictedUrl;
        if (pageIdentifier == "options") {
            originalUrl = "Original";
            unrestrictedUrl = "Download";
        } else if (pageIdentifier == "popup") {
            originalUrl = SVG_LINK;
            unrestrictedUrl = SVG_CLOUD_DOWNLOAD;
        }
        for (var i = 0; i < data.length; i++) {
            createdDate = moment(data[i].generated).format('D MMM YYYY, H:mm');
            prettySize = bytesToSize(data[i].filesize);
            if (data[i].host == "upload.af") {
                hoster = "uploadaf";
            } else {
                hoster = data[i].host.replace(/(\.)|(\-)|[^.]*$/g, "");
            }

            if (pageIdentifier == "options") {
                if (!data[i].mimeType) {
                    data[i].mimeType = "";
                }
                switch (data[i].mimeType) {
                    case (data[i].mimeType.match(/mp4|matroska|wmv|avi|flv/) || {}).input:
                        mime = "video";
                        break;
                    case (data[i].mimeType.match(/audio|mp3|flac|wav|ogg|aac/) || {}).input:
                        mime = "audio";
                        break;
                    case (data[i].mimeType.match(/jpg|png|gif/) || {}).input:
                        mime = "pic";
                        break;
                    case (data[i].mimeType.match(/zip|rar/) || {}).input:
                        mime = "zip";
                        break;
                    case (data[i].mimeType.match(/pdf/) || {}).input:
                        mime = "pdf";
                        break;
                    default:
                        mime = "default";
                        break;
                }
            }
            html += '<div class="recentCards">';
            if (pageIdentifier == "options") {
                html += '<div class="mime-icon"><img src="/icons/mime/' + mime + '.png" title="' + data[i].mimeType + '" alt=""></div>';
            }
            html +=
                '<div class="download-info">' +
                    '<div class="filename"><a href="' + data[i].download + '" target="_blank">' + data[i].filename + '</a> <small>(' + prettySize + ')</small></div>' +
                    '<div class="download-meta">' +
                        '<span>' + createdDate + '</span>' +
                        '<a class="hoster-badge" href="http://www.' + data[i].host + '" target="_blank">' +
                            '<img src="https://cdn.real-debrid.com/images/hosters/' + hoster + '.png" title="' + data[i].host + '" alt="' + data[i].host + '">' +
                        '</a>' +
                    '</div>' +
                '</div>' +
                '<div class="download-actions">' +
                    '<a href="' + data[i].link + '" class="btn btn-ghost" title="Original URL" target="_blank">' + originalUrl + '</a>' +
                    '<a href="' + data[i].download + '" class="btn btn-secondary" title="Unrestricted Download" target="_blank">' + unrestrictedUrl + '</a>' +
                '</div>' +
            '</div>';
        }
        $("#recentDownloadsList").html(html);
        var searchBox = document.getElementById("searchBox");
        if (searchBox) {
            searchBox.removeEventListener("input", search);
            searchBox.addEventListener("input", search);
        }
        if (callback) callback();
    });
}

function search() {
    var keywords, recentCards, title, missCounter = 0;
    var query = document.getElementById('searchBox').value.trim();
    keywords = query ? query.toUpperCase().split(/\s+/) : [];
    recentCards = document.getElementsByClassName("recentCards");
    var searchEl = document.querySelector(".search");
    if (searchEl) {
        searchEl.classList.remove("is-invalid");
    }
    for (var card of recentCards) {
        title = card.querySelector(".filename a").textContent.toUpperCase();
        if (keywords.length === 0 || keywords.every(function(keyword) { return title.includes(keyword); })) {
            card.style.display = "";
        } else {
            card.style.display = "none";
            missCounter++;
        }
    }
    if (recentCards.length > 0 && recentCards.length === missCounter && searchEl) {
        searchEl.classList.add("is-invalid");
    }
}

function getSystemTheme() {
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyTheme(theme) {
    var resolved = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", resolved);
    var toggleBtn = document.getElementById("themeToggle");
    if (toggleBtn) {
        var label = resolved === "dark" ? "Switch to light mode" : "Switch to dark mode";
        toggleBtn.setAttribute("title", label);
        toggleBtn.setAttribute("aria-label", label);
    }
    var logoSrc = resolved === "light" ? "/icons/RDlogoLight.png" : "/icons/RDlogo.png";
    document.querySelectorAll(".popup-brand img, .sidebar-brand img").forEach(function(img) {
        img.setAttribute("src", logoSrc);
    });
}

function initTheme() {
    applyTheme(getSystemTheme());

    chrome.storage.sync.get({ "theme": null }, function(result) {
        if (result.theme === "light" || result.theme === "dark") {
            applyTheme(result.theme);
        } else {
            applyTheme(getSystemTheme());
        }
    });

    if (window.matchMedia) {
        var mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
        var onSystemChange = function(e) {
            chrome.storage.sync.get({ "theme": null }, function(result) {
                if (result.theme !== "light" && result.theme !== "dark") {
                    applyTheme(e.matches ? "dark" : "light");
                }
            });
        };
        if (mediaQuery.addEventListener) {
            mediaQuery.addEventListener("change", onSystemChange);
        }
    }

    if (chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener(function(changes, areaName) {
            if (areaName === "sync" && changes.theme && changes.theme.newValue) {
                applyTheme(changes.theme.newValue);
            }
        });
    }

    var toggleBtn = document.getElementById("themeToggle");
    if (toggleBtn) {
        toggleBtn.addEventListener("click", function() {
            var current = document.documentElement.getAttribute("data-theme") || getSystemTheme();
            var next = current === "dark" ? "light" : "dark";
            applyTheme(next);
            chrome.storage.sync.set({ "theme": next });
        });
    }
}

initTheme();
