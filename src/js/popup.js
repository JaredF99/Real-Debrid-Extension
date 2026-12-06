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

var URL_USER = "https://api.real-debrid.com/rest/1.0/user";
var URL_TORRENT_HOSTERS = "https://api.real-debrid.com/rest/1.0/torrents/availableHosts";
var pageIdentifier = "popup";
var activeTab = "download";
var settingsOpen = false;
var saveDebounceTimer = null;

function openSettings() {
    settingsOpen = true;
    $("#popupHeader").addClass("settings-open");
    $("#tabsBar").hide();
    $("#search").hide();
    $("#backBtn").show();
    $("#options").addClass("is-active");
    $(".tab-panel").removeClass("is-active");
    $("#settings").addClass("is-active");
    loadSettings();
}

function closeSettings() {
    settingsOpen = false;
    $("#popupHeader").removeClass("settings-open");
    $("#tabsBar").show();
    $("#backBtn").hide();
    $("#options").removeClass("is-active");
    $(".tab-panel").removeClass("is-active");
    $("#" + activeTab).addClass("is-active");
    if (activeTab === "recent") {
        $("#search").show();
    }
}

$("#options").click(function() {
    if (settingsOpen) {
        closeSettings();
    } else {
        openSettings();
    }
});

$("#backBtn").click(closeSettings);

$(".tab-btn").click(function() {
    activeTab = $(this).data("tab");
    $(".tab-btn").removeClass("is-active").attr("aria-selected", "false");
    $(this).addClass("is-active").attr("aria-selected", "true");
    $(".tab-panel").removeClass("is-active");
    $("#" + activeTab).addClass("is-active");

    if (activeTab === "recent") {
        $("#search").show();
    } else {
        $("#search").hide();
    }
});

$("#search").click(function() {
    $(".search").toggle();
    if ($(".search").is(":visible")) {
        $("#searchBox").focus();
    }
});

$(".downloadPage").click(function() {
    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
        if (tabs && tabs[0]) {
            chrome.runtime.sendMessage({
                url: tabs[0].url
            });
        }
        window.close();
    });
});

$(".unrestrictUrl").click(function() {
    var unrestrictUrl = $("input#unrestrictUrl").val();
    var regex = new RegExp(/((([A-Za-z]{3,9}:(?:\/\/)?)(?:[-;:&=\+\$,\w]+@)?[A-Za-z0-9.-]+|(?:www.|[-;:&=\+\$,\w]+@)[A-Za-z0-9.-]+)((?:\/[\+~%\/.\w-_]*)?\??(?:[-\+=&;%@.\w_]*)#?(?:[\w]*))?)/);
    if (unrestrictUrl.match(regex)) {
        $('#unrestrictUrl').closest('.field-group').removeClass("is-invalid");
        chrome.runtime.sendMessage({
            url: unrestrictUrl
        });
        window.close();
    } else {
        $('#unrestrictUrl').closest('.field-group').addClass("is-invalid");
    }
});

$("input#unrestrictUrl").on("input", function() {
    $(this).closest('.field-group').removeClass("is-invalid");
}).on("keydown", function(e) {
    if (e.key === "Enter") {
        $(".unrestrictUrl").click();
    }
});

function loadSettings() {
    chrome.storage.sync.get({
        'apiKey': '',
        'warningPercentage': 75,
        'warningDays': 7,
        'bypassNativeDl': false,
        'splittingSize': 50,
        'torrentHost': '1fichier.com'
    }, function(result) {
        $("input#apiKey").val(result.apiKey);
        $("input#warningPercentage").val(result.warningPercentage);
        $("input#warningDays").val(result.warningDays);
        $("#bypassNativeDl").prop("checked", Boolean(result.bypassNativeDl));
        $("input#splittingSize").val(result.splittingSize);

        getTorrentHosters(function() {
            var $label = $('label.hoster-option[hoster="' + result.torrentHost + '"]');
            if (!$label.length) {
                $label = $('#torrentHosters label.hoster-option').first();
            }
            if ($label.length) {
                $label.addClass("is-checked").find('input[type="radio"]').prop("checked", true);
            }
        });
    });

    getAccount();
}

function saveSettings(refreshApi) {
    var payload = {
        'apiKey': $("input#apiKey").val(),
        'bypassNativeDl': $("input#bypassNativeDl").is(":checked"),
        'splittingSize': $("input#splittingSize").val()
    };

    var warningPercentage = $("input#warningPercentage").val();
    var warningDays = $("input#warningDays").val();
    if (warningPercentage !== "") {
        payload.warningPercentage = warningPercentage;
    }
    if (warningDays !== "") {
        payload.warningDays = warningDays;
    }

    var torrentHost = $("input.torrentHost:checked").closest("label.hoster-option").attr("hoster");
    if (torrentHost) {
        payload.torrentHost = torrentHost;
    }

    chrome.storage.sync.set(payload, function() {
        showToast('Saved', 'success');
        if (refreshApi) {
            $("section.login-required").children().show();
            $("section.login-required .api-error-banner").remove();
            getDownloads();
            getAccount();
            loadSettings();
        }
    });
}

function scheduleSave(refreshApi) {
    if (saveDebounceTimer) {
        clearTimeout(saveDebounceTimer);
    }
    saveDebounceTimer = setTimeout(function() {
        saveSettings(refreshApi);
    }, 350);
}

function getAccount(callback) {
    api(URL_USER, function(data) {
        var expirationDate = moment(data.expiration).format('D MMM YYYY') + " (" + moment(data.expiration, "YYYYMMDD").fromNow() + ")";
        $("#avatar").html('<img src="' + data.avatar + '" alt="Avatar">');
        $("#username").text(data.username);
        $("#email").text(data.email);
        $("#points").text(data.points);
        $("#expiration").text(expirationDate);
        if (callback) callback();
    });
}

function getTorrentHosters(callback) {
    api(URL_TORRENT_HOSTERS, function(data) {
        var html = "",
            hoster;
        for (var i = 0; i < data.length; i++) {
            hoster = data[i].host.substring(0, data[i].host.indexOf('.'));
            html +=
                '<label class="hoster-option" for="popup_' + hoster + '" hoster="' + data[i].host + '">' +
                    '<input type="radio" class="torrentHost" name="hoster" id="popup_' + hoster + '">' +
                    '<span>' + data[i].host + '</span>' +
                '</label>';
        }
        $("#torrentHosters").html(html);
        if (callback) callback();
    });
}

$(function() {
    $("#apiKey").on("input", function() {
        scheduleSave(true);
    });
    $("#splittingSize, #warningPercentage, #warningDays").on("input", function() {
        scheduleSave(false);
    });
    $("#bypassNativeDl").on("change", function() {
        saveSettings(false);
    });
    $(document).on("change", "input.torrentHost", function() {
        $("label.hoster-option").removeClass("is-checked");
        $(this).closest("label.hoster-option").addClass("is-checked");
        saveSettings(false);
    });
});

var load = function() {
    getDownloads();
};

$(document).ready(load);
