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
var pageIdentifier = "options";
var saveDebounceTimer = null;

var load = function() {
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

    var version = chrome.runtime.getManifest().version;
    $("#version").text(version);

    $("section.login-required").children().show();
    $("section.login-required .api-error-banner").remove();

    getDownloads();
    getAccount();
};

function saveOptions(refreshApi) {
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
            load();
        }
    });
}

function scheduleSave(refreshApi) {
    if (saveDebounceTimer) {
        clearTimeout(saveDebounceTimer);
    }
    saveDebounceTimer = setTimeout(function() {
        saveOptions(refreshApi);
    }, 350);
}

$(document).ready(load);

$(function() {
    $(".nav-link").click(function() {
        $(".nav-link").removeClass("is-active");
        $(this).addClass("is-active");
        var targetEl = document.getElementById(this.id + "Card");
        if (targetEl) {
            var topbarHeight = $(".topbar").outerHeight() || 68;
            var top = targetEl.getBoundingClientRect().top + window.scrollY - topbarHeight - 16;
            window.scrollTo({ top: top, behavior: "smooth" });
        }
    });

    $("#apiKey").on("input", function() {
        scheduleSave(true);
    });

    $("#splittingSize, #warningPercentage, #warningDays").on("input", function() {
        scheduleSave(false);
    });

    $("#bypassNativeDl").on("change", function() {
        saveOptions(false);
    });

    $(document).on("change", "input.torrentHost", function() {
        $("label.hoster-option").removeClass("is-checked");
        $(this).closest("label.hoster-option").addClass("is-checked");
        saveOptions(false);
    });
});

function getAccount(callback) {
    api(URL_USER, function(data) {
        var expirationDate = moment(data.expiration).format('D MMMM YYYY, H:mm') + " (" + moment(data.expiration, "YYYYMMDD").fromNow() + ")";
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
                '<label class="hoster-option" for="' + hoster + '" hoster="' + data[i].host + '">' +
                    '<input type="radio" class="torrentHost" name="hoster" id="' + hoster + '">' +
                    '<span>' + data[i].host + '</span>' +
                '</label>';
        }
        $("#torrentHosters").html(html);
        if (callback) callback();
    });
}
