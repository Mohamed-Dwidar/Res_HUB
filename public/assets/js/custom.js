// Sidebar defaults to open; the toggle button switches it and the choice is
// remembered. Must load before themes/dagger.js, which reads "compactMenu" on init.
if (localStorage.getItem("compactMenu") === null) {
    localStorage.setItem("compactMenu", "false");
}

// Disable dagger.js hover-to-expand so a collapsed sidebar stays collapsed.
window.addEventListener("mouseover", function (e) {
    if (e.target.closest && e.target.closest(".side-menu")) {
        e.stopPropagation();
    }
}, true);

// dagger.js forces the compact menu on resize below 1600px; keep only the
// mobile-menu reset so the user's choice is respected.
document.addEventListener("DOMContentLoaded", function () {
    window.onresize = function () {
        $(".side-menu").first().removeClass("side-menu--mobile-menu-open");
        $(".close-mobile-menu").first().removeClass("close-mobile-menu--mobile-menu-open");
    };
});

// Forms with data-confirm="message" open a confirm modal before submitting (approve, reject, delete, save, ...).
// Optional: data-confirm-title, data-confirm-button (confirm button text),
// data-confirm-variant = success | warning | danger (button color + icon, default danger).
// Forms with data-ajax are sent by ajax (ajaxSubmit), the others normally.
function confirmForm(form, onConfirm) {
    var variants = {
        success: { color: "--color-success", icon: "question" },
        warning: { color: "--color-pending", icon: "warning" },
        danger: { color: "--color-danger", icon: "warning" },
    };
    var variant = variants[form.dataset.confirmVariant] || variants.danger;
    var color = getComputedStyle(document.documentElement).getPropertyValue(variant.color).trim();

    if (!window.Swal) {
        if (window.confirm(form.dataset.confirm)) onConfirm();
        return;
    }
    Swal.fire({
        title: form.dataset.confirmTitle || "Are you sure?",
        text: form.dataset.confirm,
        icon: variant.icon,
        showCancelButton: true,
        confirmButtonText: form.dataset.confirmButton || "Yes",
        cancelButtonText: "Cancel",
        confirmButtonColor: color ? "rgb(" + color + ")" : undefined,
        reverseButtons: true,
        focusCancel: true,
    }).then(function (result) {
        if (result.isConfirmed) onConfirm();
    });
}

document.addEventListener("submit", function (e) {
    var form = e.target;
    if (!form.dataset || form.dataset.confirmed || (!form.dataset.confirm && form.dataset.ajax === undefined)) {
        return;
    }
    e.preventDefault();
    // the browser checks (required, email, ...) before asking
    if (!form.reportValidity()) {
        return;
    }

    var send = function () {
        if (form.dataset.ajax !== undefined) {
            ajaxSubmit(form);
        } else {
            form.dataset.confirmed = "1";
            form.submit();
        }
    };
    form.dataset.confirm ? confirmForm(form, send) : send();
});

// Messages: small notification at the top (also after a redirect, kept in sessionStorage)
function toast(message, icon) {
    if (!message) return;
    if (!window.Swal) {
        alert(message);
        return;
    }
    Swal.fire({ toast: true, position: "top-end", icon: icon || "success", title: message, showConfirmButton: false, timer: 3000, timerProgressBar: true });
}

function toastAfterRedirect(message) {
    try {
        sessionStorage.setItem("toast", message || "");
    } catch (e) {}
}

window.addEventListener("load", function () {
    try {
        var message = sessionStorage.getItem("toast");
        sessionStorage.removeItem("toast");
        if (message) toast(message);
    } catch (e) {}
});

// The popup (#app-modal): <a href="..." data-modal> loads the page by ajax (it renders with layoutmodule::modal).
// Links inside the popup with data-modal replace its content (view -> edit).
// The popup keeps a back history (2026-10-21): a page opened from INSIDE the popup (a[data-modal] in it: the reservation
// view → Edit / Cash In / a cash in → its Edit ...) remembers the page it came from; a Cancel button
// ([data-tw-dismiss="modal"] in the content, not the × of the header) goes back to it instead of closing.
// nav: "push" (opened from the popup) | "back" (Cancel) | "saved" (json.modal after a save: the history is cut back to that
// page when it is in it) | none (opened from the page: a new history). The × / backdrop close it as before.
var appModal = {
    stack: [],
    current: null,
    el: function () {
        return document.getElementById("app-modal");
    },
    isOpen: function () {
        var modal = this.el();
        return !!(modal && modal.classList.contains("show"));
    },
    remember: function (url, nav) {
        url = new URL(url, window.location.href).href;
        if (nav === "push" && this.current && this.current !== url) {
            this.stack.push(this.current);
        } else if (nav === "saved") {
            var index = this.stack.indexOf(url);
            if (index !== -1) this.stack = this.stack.slice(0, index);
        } else if (nav !== "back") {
            this.stack = [];
        }
        this.current = url;
    },
    back: function () {
        if (!this.stack.length) return false;
        this.open(this.stack.pop(), "back");
        return true;
    },
    open: function (url, nav) {
        var self = this;
        var modal = this.el();
        var body = modal.querySelector(".app-modal__body");
        return fetch(url, { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "text/html" } })
            .then(function (response) {
                // the session ended (redirected to the login page): reload, the user logs in again
                // 401 = logged out after the role's idle minutes (EmployeeIdleTimeout): the same, the login page says why
                if (response.status === 401 || (response.redirected && /\/(login|admin)\/?$/.test(new URL(response.url).pathname))) {
                    window.location.reload();
                    throw null;
                }
                if (!response.ok) throw response;
                return response.text();
            })
            .then(function (html) {
                // viewers (gallery) of the previous content were moved to <body> by the template
                document.querySelectorAll("body > .gallery-modal:not(.show)").forEach(function (old) { old.remove(); });
                body.innerHTML = html;
                self.remember(url, nav);
                var content = body.firstElementChild;
                var size = content && content.dataset.modalSize ? content.dataset.modalSize : "md";
                modal.querySelector(".app-modal__dialog").dataset.size = size;
                createIcons({ icons: icons, "stroke-width": 1.5, nameAttr: "data-lucide" });
                // a Back button ([data-modal-back], e.g. a Cash In / Cash Out view): only when there is a page to go back to
                body.querySelectorAll("[data-modal-back]").forEach(function (button) { button.hidden = !self.stack.length; });
                initForms(body);
                tailwind.Modal.getOrCreateInstance(modal).show();
                setTimeout(function () {
                    var focus = body.querySelector("[autofocus]");
                    if (focus) focus.focus();
                }, 450);
            })
            .catch(function (error) {
                if (error === null) return;
                // say why (server error code / script error), the details are in the browser console
                console.error("Popup " + url, error);
                var reason = error instanceof Response
                    ? (error.status === 404 ? "it was not found, it may have been deleted" : error.status === 403 ? "you can not open it" : "server error " + error.status)
                    : "script error: " + (error && error.message ? error.message : error);
                toast("Could not open the page (" + reason + ").", "error");
            });
    },
    close: function () {
        var modal = this.el();
        if (modal && modal.classList.contains("show")) {
            tailwind.Modal.getOrCreateInstance(modal).hide();
        }
    },
};

document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("a[data-modal]");
    // ctrl / cmd / middle click: open the full page in a new tab as usual
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) {
        return;
    }
    e.preventDefault();
    // from inside the open popup: its Cancel comes back here; data-modal-replace = replaces it (a new history: its save acts
    // as if opened from the page, e.g. Payroll Line Details → Pay reloads the list)
    appModal.open(link.href, link.closest("#app-modal") && appModal.isOpen() && !link.hasAttribute("data-modal-replace") ? "push" : null);
});

// Cancel inside the popup content (not the × of the header): back to the previous popup page when there is one
document.addEventListener("click", function (e) {
    var cancel = e.target.closest && e.target.closest('#app-modal [data-tw-dismiss="modal"]:not(.app-modal__close)');
    if (!cancel || !appModal.stack.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    appModal.back();
}, true);

// Ajax forms (data-ajax). The server answers JSON:
//   { message, row: {...} }  -> update the row of the list (null = remove it, e.g. deleted)
//   { message, reload: true } -> reload the lists of the page (added)
//   { message, redirect }     -> where to go when the row / list is not on this page (full page forms)
//   { counts: { name: n } }   -> new numbers for [data-counter="name"] (tabs, titles, sidebar badges with data-hide-zero)
//   { modal: url }            -> a form in the popup: the popup shows this page after saving (e.g. back to the reservation view)
//   { logout: true }          -> log out now (the employee's shift popups: closed / still working at logout)
// The X-Shift-Reminder header (PaymentModule ShiftReminder middleware) -> the "close your shift" popup after the action.
// data-row="{id}" = the list row of the record (row-{id}), its list filters are sent as list[...].
// 422 -> the errors are shown under the fields ([data-field="name"]) or at the top of the form.
function clearFormErrors(form) {
    form.querySelectorAll("[data-ajax-error]").forEach(function (el) { el.remove(); });
    form.querySelectorAll(".ts-wrapper.is-invalid").forEach(function (el) { el.classList.remove("is-invalid"); });
    form.querySelectorAll("[data-error-marked]").forEach(function (el) {
        el.classList.replace("border-danger", el.dataset.errorMarked);
        delete el.dataset.errorMarked;
    });
}

function showFormErrors(form, errors) {
    var template = document.getElementById("field-error-template");
    var summary = [];
    Object.keys(errors).forEach(function (key) {
        var name = key.split(".")[0];
        var wrapper = form.querySelector('[data-field="' + name + '"]');
        var messages = [].concat(errors[key]);
        if (!wrapper) {
            // "html_" errors are built (escaped) by the server with links, shown as HTML; the others as text
            messages.forEach(function (message) { summary.push({ text: message, html: key.indexOf("html_") === 0 }); });
            return;
        }
        wrapper.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, button[data-tw-toggle]").forEach(function (input) {
            ["border-slate-200", "border-slate-300/80"].forEach(function (border) {
                if (input.classList.contains(border)) {
                    input.classList.replace(border, "border-danger");
                    input.dataset.errorMarked = border;
                }
            });
        });
        wrapper.querySelectorAll(".ts-wrapper").forEach(function (box) { box.classList.add("is-invalid"); });
        messages.forEach(function (message) {
            var error = template.content.firstElementChild.cloneNode(true);
            error.textContent = message;
            wrapper.appendChild(error);
        });
    });
    if (summary.length) {
        var box = document.createElement("div");
        box.setAttribute("role", "alert");
        box.dataset.ajaxError = "";
        box.className = "alert relative border rounded-md px-5 py-4 bg-danger border-danger bg-opacity-20 border-opacity-5 text-danger mb-5";
        summary.forEach(function (item) {
            var line = document.createElement("div");
            item.html ? (line.innerHTML = item.text) : (line.textContent = item.text);
            box.appendChild(line);
        });
        form.prepend(box);
    }
    var first = form.querySelector("[data-ajax-error]");
    if (first) first.scrollIntoView({ block: "center", behavior: "smooth" });
}

function ajaxConfirmAgain(form, json) {
    var setField = function (name, value) {
        var input = form.querySelector('input[type="hidden"][name="' + name + '"]');
        if (!input) {
            input = document.createElement("input");
            input.type = "hidden";
            input.name = name;
            form.appendChild(input);
        }
        input.value = value;
    };
    Swal.fire({
        title: "Please confirm",
        text: json.confirm,
        icon: "warning",
        input: json.reason ? "textarea" : undefined,
        inputPlaceholder: json.reason ? "Reason (required)" : undefined,
        inputValidator: json.reason ? function (value) { return value.trim() ? null : "Write the reason."; } : undefined,
        showCancelButton: true,
        confirmButtonText: "Yes, save",
    }).then(function (answer) {
        if (!answer.isConfirmed) return;
        if (json.reason) {
            var reason = form.querySelector('[name="' + json.reason + '"]:not([type="hidden"])');
            reason ? (reason.value = answer.value) : setField(json.reason, answer.value);
        }
        setField(json.field, "1");
        ajaxSubmit(form);
    });
}

function ajaxSubmit(form) {
    // rich-text editors (contract templates, TinyMCE) write their HTML back into their textareas first
    if (window.tinymce) window.tinymce.triggerSave();
    var data = new FormData(form);
    var rowId = form.dataset.row;
    if (rowId && window.dataTables) {
        var filters = window.dataTables.filters(rowId);
        Object.keys(filters).forEach(function (name) { data.append("list[" + name + "]", filters[name]); });
    }

    // the buttons (and the switch of a row toggle) are locked while sending, FormData is already taken
    var buttons = form.querySelectorAll("button[type=submit], [data-toggle-form] input[type=checkbox]");
    buttons.forEach(function (button) { button.disabled = true; });
    form.classList.add("is-sending");
    clearFormErrors(form);
    // a row toggle that fails goes back to its previous position
    var toggle = form.matches("[data-toggle-form]") ? form.querySelector("input[type=checkbox]") : null;
    var failed = function () {
        if (toggle) toggle.checked = !toggle.checked;
    };

    // the attribute, not form.action: a field named "action" (the shift reminder / logout popups) hides that property
    fetch(form.getAttribute("action") || window.location.href, {
        method: "POST",   // PUT / PATCH / DELETE go as _method (Laravel)
        body: data,
        headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" },
    })
        .then(function (response) {
            return response.json().catch(function () { return {}; }).then(function (json) {
                return { status: response.status, json: json, reminder: response.headers.get("X-Shift-Reminder") };
            });
        })
        .then(function (result) {
            var json = result.json;
            // logged out after the role's idle minutes (EmployeeIdleTimeout): to the login page
            if (result.status === 401) {
                window.location.reload();
                return;
            }
            // the server asks to confirm first (an owner date change moving a row into / out of a closed shift, 2026-11-08):
            // {confirm, field, reason} → confirm (+ the reason when still empty), then the same form again with field = 1
            if (result.status === 409 && json.confirm && json.field) {
                failed();
                ajaxConfirmAgain(form, json);
                return;
            }
            if (result.status >= 400) {
                failed();
            }
            if (result.status === 422) {
                if (json.errors) {
                    showFormErrors(form, json.errors);
                } else {
                    toast(json.message || "Please check the data.", "error");
                }
                return;
            }
            if (result.status === 404) {
                toast("This record was not found, it may have been deleted.", "error");
                return;
            }
            if (result.status >= 400) {
                toast(json.message && result.status < 500 ? json.message : "Something went wrong, please try again.", "error");
                return;
            }

            Object.keys(json.counts || {}).forEach(function (name) {
                document.querySelectorAll('[data-counter="' + name + '"]').forEach(function (el) {
                    el.textContent = json.counts[name];
                    if (el.hasAttribute("data-hide-zero")) el.hidden = !Number(json.counts[name]);
                });
            });

            // the shift was closed (My Shift / the Schedule strip): logging out from this page no longer asks to close it
            if (json.shift_closed) {
                document.querySelectorAll("form[data-logout-prompt]").forEach(function (el) { el.removeAttribute("data-logout-prompt"); });
            }

            if (json.logout) {
                toastAfterRedirect(json.message);
                logoutNow();
                return;
            }

            // json.go: open the redirect page at once (no list reload / Schedule refresh first), e.g. Cash In / Cash Out from the Schedule
            if (json.go && json.redirect) {
                toastAfterRedirect(json.message);
                window.location.href = json.redirect;
                return;
            }

            var inModal = form.closest("#app-modal");
            var tables = window.dataTables;
            var done = false;
            if ("row" in json && rowId && tables && tables.has(rowId)) {
                done = tables.update(rowId, json.row, data.get("_method") === "DELETE");
            } else if (json.reload && tables) {
                done = tables.reload();
            }

            // the Schedule page: its sections are loaded again (no list rows there, no redirect away)
            if (!done && window.todayPage && window.todayPage.active()) {
                window.todayPage.refresh();
                done = true;
            }

            // a form opened from another popup page (the back history): saved → back to that page (loaded again), not a
            // redirect / close; a delete keeps its own answer (the page it came from may be the deleted record)
            var backAfter = inModal && !json.modal && appModal.stack.length > 0 && data.get("_method") !== "DELETE";

            if (!done && json.redirect && !backAfter) {
                toastAfterRedirect(json.message);
                window.location.href = json.redirect;
                return;
            }
            toast(json.message);
            if (inModal && json.modal) {
                appModal.open(json.modal, "saved");
            } else if (!inModal && json.open_modal) {
                // a form on the page whose save goes on in a popup (Mark left → the WhatsApp message, MessagingModule)
                appModal.open(json.open_modal);
            } else if (result.reminder) {
                appModal.open(result.reminder);
            } else if (backAfter) {
                appModal.back();
            } else if (inModal) {
                appModal.close();
            }
        })
        .catch(function () {
            failed();
            toast("Could not connect to the server, please try again.", "error");
        })
        .finally(function () {
            buttons.forEach(function (button) { button.disabled = false; });
            form.classList.remove("is-sending");
        });
}

// Employee shift (PaymentModule, docs/payments-plan.md §2b): never a block, popups only.
// - logout form with data-logout-prompt (payments not closed): the popup "Close my shift and log out" / "Log out, I'm still working"
// - [data-shift-reminder] on the page (the shift is open too long): the "close your shift" popup when the page opens
function logoutNow() {
    var form = document.querySelector("form[data-logout-prompt]") || document.querySelector('form[action$="/logout"]');
    if (form) {
        form.submit();   // submit() skips the submit listeners (no prompt again)
    } else {
        window.location.reload();
    }
}

document.addEventListener("submit", function (e) {
    var form = e.target;
    if (form.dataset && form.dataset.logoutPrompt) {
        e.preventDefault();
        appModal.open(form.dataset.logoutPrompt);
    }
});

document.addEventListener("DOMContentLoaded", function () {
    var reminder = document.querySelector("[data-shift-reminder]");
    if (reminder) appModal.open(reminder.dataset.shiftReminder);
});

// ONE date field synced with the list tabs (layoutmodule::partials.date-range-filter + partials.filter-tabs; reservations,
// packages, payments lists). flatpickr range mode (MIT): one day clicked = that day, two = the range; × clears it.
// - a tab click: no dates sent (the tab has its own rule), the field shows the tab's days (data-date-select "Y-m-d[,Y-m-d]")
//   or its text (data-date-label, e.g. "From 14-10-2026"); All = empty
// - days picked: the tab with exactly those days is clicked (today → Today, this month → This Month, cleared → All);
//   other days = the All tab with date_from / date_to, no tab highlighted
// - data-date-default (a list without tabs: the employees' payments): starts on that day, × / Clear go back to it, never empty
// Capture phase: runs before datatables.js reads the filters and reloads the list.
function dateRangeYmd(date) {
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}
function dateRangeTabs(form) {
    return Array.prototype.slice.call(form.querySelectorAll('[data-filter-tab][data-name="tab"]'));
}
// a list without tabs: back to the default day (sent as date_from / date_to)
function dateRangeShowDefault(box) {
    var day = box.dataset.dateDefault;
    box.querySelector('[name="date_from"]').value = day;
    box.querySelector('[name="date_to"]').value = day;
    box._picker.setDate(day, false, "Y-m-d");
    // × only when another day is shown
    box.querySelector("[data-date-range-clear]").hidden = true;
}
// a list without tabs that starts on a range (data-date-initial "from,to", the Income report): back to it (Clear / page load)
function dateRangeShowInitial(box) {
    var days = box.dataset.dateInitial.split(",");
    box.querySelector('[name="date_from"]').value = days[0];
    box.querySelector('[name="date_to"]').value = days[1] || days[0];
    box._picker.setDate(days, false, "Y-m-d");
    box.querySelector("[data-date-range-clear]").hidden = false;
}
// data-date-presets (reports): quick buttons inside the calendar — a preset's days, or All (no dates)
function dateRangePresets(box) {
    var presets = JSON.parse(box.dataset.datePresets);
    var bar = document.createElement("div");
    bar.className = "date-presets";
    presets.forEach(function (preset) {
        var button = document.createElement("button");
        button.type = "button";
        button.textContent = preset.label;
        button.addEventListener("click", function () {
            if (preset.from) box._picker.setDate([preset.from, preset.to], false, "Y-m-d");
            else box._picker.clear(false);
            box._picker.close();
            dateRangeApply(box, box._picker.selectedDates);
        });
        bar.appendChild(button);
    });
    box._picker.calendarContainer.appendChild(bar);
}
// the field shows a tab (its days / its text), sends no dates
function dateRangeShowTab(box, tab) {
    if (box.dataset.dateDefault) return dateRangeShowDefault(box);
    if (!tab && box.dataset.dateInitial) return dateRangeShowInitial(box);
    var input = box.querySelector("[data-date-range-input]");
    box.querySelector('[name="date_from"]').value = "";
    box.querySelector('[name="date_to"]').value = "";
    var days = tab ? tab.dataset.dateSelect : "";
    box._picker.setDate(days ? days.split(",") : [], false, "Y-m-d");
    if (!days) input.value = tab ? tab.dataset.dateLabel || "" : "";
    box.querySelector("[data-date-range-clear]").hidden = !input.value;
}
// days picked in the calendar (or cleared by ×)
function dateRangeApply(box, dates) {
    var form = box.closest("form");
    if (!dates.length && box.dataset.dateDefault) {
        box._picker.setDate(box.dataset.dateDefault, false, "Y-m-d");
        dates = box._picker.selectedDates;
    }
    var from = dates.length ? dateRangeYmd(dates[0]) : "";
    var to = dates.length > 1 ? dateRangeYmd(dates[1]) : from;
    var key = from ? from + (to !== from ? "," + to : "") : "";
    var tab = dateRangeTabs(form).find(function (tab) {
        return key ? tab.dataset.dateSelect === key : tab.dataset.tab === "all";
    });
    if (tab) {
        tab.click();
        return;
    }
    // other days: the All tab with the range, no tab highlighted
    var all = dateRangeTabs(form).find(function (tab) { return tab.dataset.tab === "all"; });
    var tabInput = form.querySelector('input[name="tab"]');
    if (tabInput) tabInput.value = all ? all.dataset.value : "all";
    dateRangeTabs(form).forEach(function (tab) { tab.classList.remove("active"); });
    box.querySelector('[name="date_from"]').value = from;
    box.querySelector('[name="date_to"]').value = to;
    box.querySelector("[data-date-range-clear]").hidden = from === box.dataset.dateDefault;
    // datatables.js reloads the list on a change in the form
    box.querySelector('[name="date_from"]').dispatchEvent(new Event("change", { bubbles: true }));
}
document.addEventListener("DOMContentLoaded", function () {
    if (!window.flatpickr) return;
    var arabic = document.documentElement.lang === "ar" && flatpickr.l10ns.ar;
    document.querySelectorAll("[data-date-range]").forEach(function (box) {
        var changed = false;
        box._picker = flatpickr(box.querySelector("[data-date-range-input]"), {
            // data-date-single: one day only (the employees' payments list)
            mode: box.hasAttribute("data-date-single") ? "single" : "range",
            dateFormat: "d-m-Y",
            locale: Object.assign({}, arabic || {}, { rangeSeparator: " → " }),
            onChange: function () { changed = true; },
            onClose: function (dates) {
                if (changed) dateRangeApply(box, dates);
                changed = false;
            },
        });
        var form = box.closest("form");
        if (box.dataset.datePresets) dateRangePresets(box);
        // flatpickr's own change of the shown text: not a filter change (datatables.js reloads only on dateRangeApply())
        box.querySelector("[data-date-range-input]").addEventListener("change", function (e) { e.stopPropagation(); });
        dateRangeShowTab(box, form.querySelector('[data-filter-tab][data-name="tab"].active'));
        box.querySelector("[data-date-range-clear]").addEventListener("click", function () {
            box._picker.clear(false);
            dateRangeApply(box, []);
        });
        // the Clear button: back to the default tab / day (datatables.js empties the hidden inputs after the browser reset,
        // then reloads; the server uses the same default day for an empty one)
        form.addEventListener("reset", function () {
            setTimeout(function () {
                dateRangeShowTab(box, form.querySelector('[data-filter-tab][data-name="tab"][data-value=""]'));
                // a starting range (data-date-initial): datatables.js already reloaded with the emptied dates → reload with it
                if (box.dataset.dateInitial) box.querySelector('[name="date_from"]').dispatchEvent(new Event("change", { bubbles: true }));
                // datatables.js: recount the Clear button
                form.dispatchEvent(new Event("input"));
            });
        });
    });
});
document.addEventListener("click", function (e) {
    var tab = e.target.closest && e.target.closest('[data-filter-tab][data-name="tab"]');
    var box = tab && tab.form && tab.form.querySelector("[data-date-range]");
    if (box && box._picker) dateRangeShowTab(box, tab);
}, true);

// Row toggles (layoutmodule::partials.row-toggle): save as soon as the switch is clicked
document.addEventListener("change", function (e) {
    var form = e.target.closest && e.target.closest("form[data-toggle-form]");
    if (form && e.target.type === "checkbox") {
        form.requestSubmit();
    }
});

// Repeated rows (e.g. employee attachments): [data-repeat] > [data-repeat-list] + <template data-repeat-template> (__INDEX__)
// + [data-repeat-add] button; [data-repeat-remove] inside a row removes it.
document.addEventListener("click", function (e) {
    if (!e.target.closest) return;
    var add = e.target.closest("[data-repeat-add]");
    if (add) {
        var box = add.closest("[data-repeat]");
        var template = box.querySelector("template[data-repeat-template]");
        box.dataset.next = Number(box.dataset.next || box.querySelectorAll("[data-repeat-list] [data-repeat-row]").length) + 1;
        var list = box.querySelector("[data-repeat-list]");
        list.insertAdjacentHTML("beforeend", template.innerHTML.replace(/__INDEX__/g, box.dataset.next));
        createIcons({ icons: icons, "stroke-width": 1.5, nameAttr: "data-lucide" });
        // the new row: its date fields (dd/mm/yyyy) and its show-if fields (e.g. the staff documents rows, 2026-11-04)
        dateFields(list.lastElementChild);
        if (box.closest("form")) applyConditions(box.closest("form"));
        return;
    }
    var remove = e.target.closest("[data-repeat-remove]");
    if (remove) {
        remove.closest("[data-repeat-row]").remove();
    }
});

// ------------------------------------------------------------------
// Dynamic forms (run on page load and when the popup content is loaded: initForms(root))
//  - [data-show-if="checkbox name"]: shown only while the checkbox is checked ("!checkbox name" = while it is not)
//    [data-show-if="field=value other"]: shown only while the field (a select) has one of the values ("field=" = empty)
//  - [data-disable-if="checkbox name"]: disabled (and emptied) while the checkbox is checked,
//    data-default-from="field": its value when enabled again and empty
//  - select[data-options-url][data-parent="field"]: its options are loaded by ajax (?field=value) when the parent changes;
//    select[data-place][data-parent="field"] (the reservation form): the same from the form's [data-place-tree], no request
//    (data-also="other_field ...": their values are sent too),
//    with a loading spinner; it is disabled while the parent is empty; the json is [{id, name, ...}], the other keys become data-*;
//    data-auto-single: a list with only one option selects it (also on page / popup load: reservationAutoSingle())
//  - Reservation form ([data-reservation-form]): package -> member (locked), plan -> amount, discount % / discount value / net, unit capacity -> people, subscription type -> repeat options
//  - Package price ([data-package-price]): discount % <-> after discount (from the amount)
//  - Payment form ([data-payment-form]): "for" (reservation / package) -> the member's list is loaded again
// ------------------------------------------------------------------
function formField(form, name) {
    return form.querySelector('[name="' + name + '"]:not([type=hidden])') || form.querySelector('[name="' + name + '"]');
}

function applyConditions(form) {
    form.querySelectorAll("[data-show-if]").forEach(function (el) {
        var rule = el.dataset.showIf.split("=");
        // "!checkbox" = shown while it is NOT checked (2026-11-16, the package invoice warning)
        var not = rule.length === 1 && rule[0].charAt(0) === "!";
        var field = formField(form, not ? rule[0].slice(1) : rule[0]);
        el.hidden = rule.length > 1
            ? !(field && rule[1].split(" ").indexOf(field.value) >= 0)
            : not ? !(field && !field.checked) : !(field && field.checked);
    });
    form.querySelectorAll("[data-disable-if]").forEach(function (el) {
        var checkbox = formField(form, el.dataset.disableIf);
        var off = !!(checkbox && checkbox.checked);
        el.disabled = off;
        if (off) {
            el.value = "";
        } else if (!el.value && el.dataset.defaultFrom) {
            var from = formField(form, el.dataset.defaultFrom);
            el.value = from ? from.value : "";
        }
    });
}

function loadOptions(select) {
    var form = select.form;
    var parent = formField(form, select.dataset.parent);
    var wrapper = select.closest("[data-field]") || select.parentNode;
    var placeholder = "- Select -";
    var token = (select._request = (select._request || 0) + 1);
    // a searchable select (Tom Select) is rebuilt after its options change
    var searchable = !!select.tomselect;
    if (searchable) select.tomselect.destroy();
    var done = function () {
        if (searchable) initSearchable(select.parentNode);
        // the next drop menus in the chain follow
        select.dispatchEvent(new Event("change", { bubbles: true }));
    };

    select.innerHTML = "";
    if (!parent || !parent.value) {
        select.add(new Option(placeholder, ""));
        select.disabled = true;
        done();
        return;
    }

    // data-place (the reservation form): the options are in the form already ([data-place-tree]), no request
    if (select.dataset.place) {
        placeFill(select, placeItems(select));
        done();
        return;
    }

    select.add(new Option("Loading...", ""));
    select.disabled = true;
    wrapper.classList.add("is-loading");

    var url = select.dataset.optionsUrl + (select.dataset.optionsUrl.indexOf("?") < 0 ? "?" : "&") + encodeURIComponent(select.dataset.parent) + "=" + encodeURIComponent(parent.value);
    // data-also="field another_field": their values are sent too (e.g. the units of the space AND the subscription type)
    (select.dataset.also || "").split(" ").filter(Boolean).forEach(function (name) {
        var field = formField(form, name);
        url += "&" + encodeURIComponent(name) + "=" + encodeURIComponent(field ? field.value : "");
    });
    fetch(url, { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
        .then(function (response) {
            if (!response.ok) throw response;
            return response.json();
        })
        .then(function (items) {
            if (token !== select._request) return;
            placeFill(select, items);
        })
        .catch(function () {
            if (token !== select._request) return;
            select.innerHTML = "";
            select.add(new Option("Could not load, change the selection again", ""));
            toast("Could not load the list, please try again.", "error");
        })
        .finally(function () {
            if (token !== select._request) return;
            wrapper.classList.remove("is-loading");
            done();
        });
}

// a dependent drop menu's new options [{id, name, ...}] (the other keys become data-*); data-auto-single: the only option is
// selected (the change sent after it fills the next list of the chain)
function placeFill(select, items) {
    select.innerHTML = "";
    select.add(new Option(items.length ? "- Select -" : select.dataset.none || "Nothing to select", ""));
    items.forEach(function (item) {
        var option = new Option(item.name, item.id);
        Object.keys(item).forEach(function (key) {
            if (key !== "id" && key !== "name") option.dataset[key] = item[key];
        });
        select.add(option);
    });
    select.disabled = items.length === 0;
    if (items.length === 1 && select.hasAttribute("data-auto-single")) select.value = String(items[0].id);
}

// the reservation form's place chain from [data-place-tree] (ReservationService::placeTree()): spaces of the type, units of
// "type-space", plans of the unit
function placeItems(select) {
    var form = select.form;
    if (!form._placeTree) {
        var script = form.querySelector("script[data-place-tree]");
        try {
            form._placeTree = script ? JSON.parse(script.textContent) : {};
        } catch (e) {
            form._placeTree = {};
        }
    }
    var tree = form._placeTree;
    var value = function (name) {
        var field = formField(form, name);
        return field ? field.value : "";
    };
    // data-place-key="field other": the tree key = those fields' values joined by "-" (the standalone draft contract, 2026-12-03:
    // types of the template, spaces of "template-type", units of "template-type-space"); else the reservation form's keys
    if (select.dataset.placeKey) {
        var key = select.dataset.placeKey.split(" ").filter(Boolean).map(value).join("-");
        return (tree[select.dataset.place] || {})[key] || [];
    }
    if (select.dataset.place === "spaces") return (tree.spaces || {})[value("subscription_type_id")] || [];
    if (select.dataset.place === "units") return (tree.units || {})[value("subscription_type_id") + "-" + value("space_id")] || [];
    return (tree.plans || {})[value("unit_id")] || [];
}

function round2(number) {
    return Math.round((Number(number) || 0) * 100) / 100;
}

// the discount (2026-11-17, user): Discount Type = percentage | fixed, only its input counts: [amount, the discount]
// (Reservation::calculate() + ReservationService::discountAmounts())
function reservationDiscount(form) {
    var amountEl = formField(form, "amount");
    var typeEl = formField(form, "discount_type");
    var amount = Math.max(0, Number(amountEl && amountEl.value) || 0);
    var number = function (name) {
        var field = formField(form, name);
        return Math.max(0, Number(field && field.value) || 0);
    };
    var off = typeEl && typeEl.value === "fixed" ? Math.min(number("discount_fixed"), amount) : round2(amount * Math.min(number("discount_percentage"), 100) / 100);
    return [amount, off];
}

// $source = the field changed: "net" = the discount is worked out from the net typed (in its type: the % or the fixed amount;
// net_typed = 1 tells the server to keep that exact net), else the net follows the amount and the discount (user 2026-11-17)
function reservationCalculate(form, source) {
    var netEl = form.querySelector("[data-net]");
    if (!netEl) return;
    var typedEl = formField(form, "net_typed");
    if (source === "net") {
        var parts = reservationDiscount(form);
        var amount = parts[0];
        var off = amount - Math.min(Math.max(0, Number(netEl.value) || 0), amount);
        var typeEl = formField(form, "discount_type");
        if (typeEl && typeEl.value === "fixed") {
            formField(form, "discount_fixed").value = round2(off);
        } else {
            formField(form, "discount_percentage").value = round2(amount > 0 ? off / amount * 100 : 0);
        }
        if (typedEl) typedEl.value = 1;
        return;
    }
    if (typedEl) typedEl.value = 0;
    var result = reservationDiscount(form);
    netEl.value = round2(Math.max(0, result[0] - result[1]));
}

// ------------------------------------------------------------------
// Taxes (docs/payments-plan.md §1): the same split as PaymentModule TaxCalculator — whole cents, each tax half up, VAT on
// net + table tax, discount before tax; an inclusive price is worked back to the nearest net (± 2 cents) that adds up, else the
// rounding option (vat | net | extra_discount). Display only: the server recalculates on save.
// rule = {vat: hundredths of a percent (1400 = 14%; 0 = exempt), table: (100 = 1%; 0 = none), inclusive: bool, rounding}
// ------------------------------------------------------------------
function taxPercent(cents, basisPoints) {
    var value = Math.floor((Math.abs(cents) * basisPoints + 5000) / 10000);
    return cents < 0 ? -value : value;
}

function taxPair(net, rule) {
    var table = taxPercent(net, rule.table);
    return [table, taxPercent(net + table, rule.vat)];
}

// [net, table tax, VAT, extra discount, adjusted] of an inclusive total (cents)
function taxSplit(total, rule) {
    var sign = total < 0 ? -1 : 1;
    total = Math.abs(total);
    if (!rule.table && !rule.vat) return [sign * total, 0, 0, 0, false];
    var den = BigInt((10000 + rule.table) * (10000 + rule.vat));
    var guess = Number((BigInt(2) * BigInt(total) * BigInt(100000000) + den) / (BigInt(2) * den));
    var steps = [0, -1, 1, -2, 2];
    for (var i = 0; i < steps.length; i++) {
        var pair = taxPair(guess + steps[i], rule);
        if (guess + steps[i] + pair[0] + pair[1] === total) return [sign * (guess + steps[i]), sign * pair[0], sign * pair[1], 0, false];
    }
    var taxes = taxPair(guess, rule), net = guess;
    if (rule.rounding === "net") {
        net = total - taxes[0] - taxes[1];
    } else if (rule.rounding === "extra_discount") {
        net = guess - 3;
        do {
            taxes = taxPair(++net, rule);
        } while (net + taxes[0] + taxes[1] < total);
        return [sign * net, sign * taxes[0], sign * taxes[1], sign * (net + taxes[0] + taxes[1] - total), true];
    } else if (!rule.vat) {
        taxes[0] = total - net;
    } else {
        taxes[1] = total - net - taxes[0];
    }
    return [sign * net, sign * taxes[0], sign * taxes[1], 0, true];
}

// {net, table, vat, extra, total} in cents of a price and its discount (cents)
function taxCalculate(price, discount, rule) {
    var after = price - discount, parts;
    if (rule.inclusive) {
        parts = taxSplit(after, rule);
    } else {
        var pair = taxPair(after, rule);
        parts = [after, pair[0], pair[1], 0, false];
    }
    return { net: parts[0], table: parts[1], vat: parts[2], extra: parts[3], total: parts[0] + parts[1] + parts[2] - parts[3] };
}

function moneyText(cents) {
    return (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// the reservation form's taxes ([data-tax-box]): "Invoice requested" (a new form: ticked by the plan's "Invoice by default"
// when the plan changes), the breakdown line, and on a saved one with payments the "will owe X more / less" warning when the
// checkbox changed. The type: the stored one while the plan is the saved plan, else the plan's flags + the account's rates.
function reservationTax(form, planChanged) {
    var box = form.querySelector("[data-tax-box]");
    if (!box) return;
    var check = box.querySelector('input[type="checkbox"][name="invoice_requested"]');
    var out = box.querySelector("[data-tax-breakdown]");
    var warn = box.querySelector("[data-tax-warning]");
    var planEl = formField(form, "plan_id");
    var option = planEl && planEl.selectedOptions && planEl.selectedOptions[0];
    if (planChanged && check && box.dataset.keep !== "1" && option && option.dataset.invoiceDefault !== undefined) {
        check.checked = option.dataset.invoiceDefault === "1";
    }

    var rate = function (percent) { return Math.round((parseFloat(percent) || 0) * 100); };
    var rule = null;
    if (box.dataset.stored && planEl && planEl.value === box.dataset.storedPlan) {
        rule = JSON.parse(box.dataset.stored);
    } else if (option && option.dataset.inclusive !== undefined) {
        rule = {
            vat: option.dataset.vatExempt === "1" ? 0 : rate(box.dataset.vatRate),
            table: option.dataset.tableTax === "1" ? rate(box.dataset.tableRate) : 0,
            inclusive: option.dataset.inclusive === "1",
            rounding: box.dataset.rounding,
        };
    }
    var cents = function (name) {
        var field = formField(form, name);
        return Math.round((Number(field && field.value) || 0) * 100);
    };
    var price = Math.max(0, cents("amount"));
    var discount = Math.min(Math.round(reservationDiscount(form)[1] * 100), price);
    var bookFor = formField(form, "book_for");
    var inPackage = box.dataset.inPackage === "1" || (bookFor && bookFor.value === "package");
    var invoice = !!(check && check.checked);
    var owed = price - discount;

    out.innerHTML = "";
    var line = function (label, value, total) {
        var span = document.createElement("span");
        span.textContent = label + " ";
        var b = document.createElement("b");
        b.textContent = value;
        if (total) b.className = "tax-breakdown__total";
        span.appendChild(b);
        out.appendChild(span);
        out.appendChild(document.createTextNode("  ·  "));
    };
    if (inPackage) {
        out.textContent = "In a package: the invoice and its taxes follow the package.";
    } else if (!invoice) {
        out.textContent = "No invoice: no taxes, the customer pays " + moneyText(owed) + ".";
    } else if (!rule) {
        out.textContent = "Choose the plan to see the taxes.";
    } else {
        var result = taxCalculate(price, discount, rule);
        owed = result.total;
        line("Net", moneyText(result.net));
        if (rule.table) line("Table tax " + rule.table / 100 + "%", moneyText(result.table));
        line(rule.vat ? "VAT " + rule.vat / 100 + "%" : "VAT", rule.vat ? moneyText(result.vat) : "exempt");
        if (result.extra) line("Extra discount", moneyText(result.extra));
        line("Total", moneyText(result.total), true);
        out.lastChild.remove();
        out.appendChild(document.createTextNode(rule.inclusive ? " (price includes tax)" : " (taxes added to the price)"));
    }

    // a saved reservation with payments whose checkbox changed: what it changes for the customer — the booking + its extras
    // (data-extras = their amounts before tax, ExtraService::amountsOf(); taxed with the booking's rule while invoiced, like
    // ExtraService::applyTax(); data-due = Reservation::totalDue())
    var extras = JSON.parse(box.dataset.extras || "[]").reduce(function (sum, amount) {
        var line = Math.round(Number(amount) * 100);
        return sum + (invoice && rule && !inPackage ? taxCalculate(line, 0, rule).total : line);
    }, 0);
    var diff = owed + extras - Math.round((Number(box.dataset.due) || 0) * 100);
    var changed = box.dataset.was !== undefined && (invoice ? "1" : "0") !== box.dataset.was;
    var show = !inPackage && changed && (Number(box.dataset.paid) || 0) > 0 && Math.abs(diff) >= 1;
    warn.hidden = !show;
    warn.textContent = show ? (diff > 0 ? "The customer will owe " + moneyText(diff) + " more (taxes)."
        : "The customer will owe " + moneyText(-diff) + " less (no taxes): what was paid above it becomes credit.") : "";

    reservationManualVat(form, box, invoice && !inPackage);
}

// the double-tax guard ([data-tax-vat], 2026-10-28): while "Invoice requested" is ticked, the member's VAT (manual) cash ins
// dated in the period ± 7 days ({area}.reservations.manual-vat); newest answer only, the same query is not asked twice
function reservationManualVat(form, box, active) {
    var out = box.querySelector("[data-tax-vat]");
    if (!out) return;
    var value = function (name) {
        var field = formField(form, name);
        return field ? field.value : "";
    };
    var query = active && value("member_id") && value("start_at") && value("end_at")
        ? "member_id=" + encodeURIComponent(value("member_id")) + "&start_at=" + encodeURIComponent(value("start_at")) + "&end_at=" + encodeURIComponent(value("end_at"))
        : "";
    if (!query) {
        out._query = "";
        out.hidden = true;
        return;
    }
    if (query === out._query) return;
    out._query = query;
    fetch(out.dataset.url + "?" + query, { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
        .then(function (response) { return response.ok ? response.json() : null; })
        .then(function (json) {
            if (out._query !== query) return;
            var payments = (json && json.payments) || [];
            out.hidden = payments.length === 0;
            out.textContent = payments.length ? "VAT was already paid manually — check before adding taxes: "
                + payments.map(function (p) { return "#" + p.no + " · " + p.date + " · " + p.amount; }).join(";  ") : "";
        })
        .catch(function () {});
}

// Settings › General, Tax Start Date ([data-tax-count-url]): a new date → the save confirmation says how many reservations
// were created since then (they can have an invoice; a past date = back-dated, the owner's only)
function taxStartConfirm(input) {
    var form = input.form;
    if (form.dataset.confirmBase === undefined) form.dataset.confirmBase = form.dataset.confirm || "";
    if (!input.value || input.value === (input._initialValue !== undefined ? input._initialValue : input.defaultValue)) {
        form.dataset.confirm = form.dataset.confirmBase;
        return;
    }
    var token = (input._count = (input._count || 0) + 1);
    fetch(input.dataset.taxCountUrl + "?date=" + encodeURIComponent(input.value), { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
        .then(function (response) { return response.ok ? response.json() : null; })
        .then(function (json) {
            if (token !== input._count) return;
            form.dataset.confirm = json && json.message ? json.message + " " + form.dataset.confirmBase : form.dataset.confirmBase;
        })
        .catch(function () {});
}

document.addEventListener("change", function (e) {
    if (e.target.matches && e.target.matches("[data-tax-count-url]")) taxStartConfirm(e.target);
});

// the package member is used and can not be changed
function reservationLockMember(form) {
    var packageEl = formField(form, "package_id");
    var memberEl = formField(form, "member_id");
    // the Renew form: both are fixed hidden inputs
    if (!packageEl || !memberEl || !packageEl.selectedOptions) return;
    var option = packageEl.selectedOptions[0];
    var memberId = option && option.dataset.memberId;
    var searchable = memberEl.tomselect;
    // "Book For" = Package: the package's member as text under the list (2026-10-22)
    var memberText = form.querySelector("[data-package-member]");
    if (memberText) {
        memberText.hidden = !memberId;
        memberText.querySelector("[data-package-member-name]").textContent = memberId ? (option.dataset.memberText || "#" + memberId) : "";
        // the package's member commitment: beside the Package box (like the Member field), moved there once
        var commitmentBox = form._packageCommitment || memberText.querySelector("[data-member-commitment]");
        if (commitmentBox) {
            if (!form._packageCommitment) {
                form._packageCommitment = commitmentBox;
                var control = packageEl.tomselect ? packageEl.tomselect.wrapper : packageEl;
                var line = document.createElement("div");
                line.className = "member-select-line";
                control.parentNode.insertBefore(line, control);
                line.append(control, commitmentBox);
            }
            memberCommitmentShow(commitmentBox, memberId || "");
        }
    }
    if (memberId) {
        if (searchable) {
            // the Member field searches the server: the package's member is added as its option first (data-member-text)
            if (!searchable.options[memberId]) searchable.addOption({ value: String(memberId), text: option.dataset.memberText || ("#" + memberId) });
            searchable.setValue(String(memberId), true);
        } else {
            if (!memberEl.querySelector('option[value="' + memberId + '"]')) memberEl.add(new Option(option.dataset.memberText || "#" + memberId, memberId));
            memberEl.value = memberId;
        }
    }
    if (searchable) {
        memberId ? searchable.disable() : searchable.enable();
    } else {
        memberEl.disabled = !!memberId;
    }
    // with a package: no "+ New member" (the member is the package's); an open quick add box is closed
    var field = memberEl.closest("[data-field]");
    var linkRow = field && field.nextElementSibling;
    if (linkRow && linkRow.matches(".member-quick-link-row")) {
        linkRow.hidden = !!memberId;
        var box = memberQuickBox(memberEl);
        if (memberId && box && !box.hidden) memberQuickClose(box);
    }
}

// the end date can not be before the start date: it follows the start when needed
function reservationEndAfterStart(form) {
    var start = formField(form, "start_at");
    var end = formField(form, "end_at");
    if (start && end && !end.disabled && start.value && end.value && end.value < start.value) {
        end.value = start.value;
    }
}

// the end follows the plan's lease period from the start (one period): hour = start + 1 hour; day = the same day; week = +6 days;
// month / year = the same day of the next month / year − 1 day (31-01 → 27-02 / 28-02: the short month's last day − 1).
// Runs when the plan or the start changes; an end typed by hand is kept (data-end-touched) until the plan changes again.
function reservationEndFromPlan(form, planChanged) {
    var planEl = formField(form, "plan_id");
    var startEl = formField(form, "start_at");
    var endEl = formField(form, "end_at");
    var option = planEl && planEl.selectedOptions[0];
    var period = option && option.dataset.leasePeriod;
    if (planChanged) delete form.dataset.endTouched;
    if (!period || !startEl || !startEl.value || !endEl || form.dataset.endTouched) return;

    var parts = startEl.value.split("-").map(Number);
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var ymd = function (d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
    var end = new Date(parts[0], parts[1] - 1, parts[2]);
    var months = { month: 1, year: 12 }[period];
    if (period === "hour") {
        var startTime = formField(form, "start_time");
        var endTime = formField(form, "end_time");
        if (!startTime || !startTime.value || !endTime) return;
        var hm = startTime.value.split(":").map(Number);
        end.setHours(hm[0] + 1, hm[1]);
        endTime.value = pad(end.getHours()) + ":" + pad(end.getMinutes());
    } else if (months) {
        // a month plan: the anchor day (the account's "Billing day" field, or the Renew / edit form's data-anchor; new = the start
        // day), clamped to the month's last day (Reservation::anchoredEnd(), 2026-10-23); a year plan: the same date next year
        var dayEl = formField(form, "subscription_day");
        var anchor = months === 1 ? (parseInt(dayEl && dayEl.value, 10) || parseInt(endEl.dataset.anchor, 10) || end.getDate()) : end.getDate();
        var target = new Date(end.getFullYear(), end.getMonth() + months, 1);
        target.setDate(Math.min(anchor, new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()));
        end = target;
        end.setDate(end.getDate() - 1);
    } else if (period === "week") {
        end.setDate(end.getDate() + 6);
    }
    endEl.value = ymd(end);
}

// Hourly types (2026-11-01): when the start (date or time) or the plan changes, the end keeps the CURRENT duration (end − start
// before the change) and moves with the start; only a fresh new form whose end was never changed takes the plan's default
// (reservationEndFromPlan(): start + 1 hour). A duration exists on edit / Renew / a Schedule slot (the end field's
// data-keep-duration) or once the end was changed (data-duration-set). form._span = the start / end after the last change, as
// UTC wall clock times (no daylight saving jump; midnight crossing = the end date moves too). Period / full day types: unchanged.
function reservationHourly(form) {
    var typeEl = formField(form, "subscription_type_id");
    var type = typeEl && (typeEl.selectedOptions ? typeEl.selectedOptions[0] : typeEl);
    var planEl = formField(form, "plan_id");
    var plan = planEl && planEl.selectedOptions && planEl.selectedOptions[0];
    return !!(type && type.dataset.bookingMode === "hourly" && plan && plan.dataset.timeBased === "1");
}

function reservationMoment(form, date, time) {
    var d = formField(form, date), t = formField(form, time);
    if (!d || !d.value || !t || !t.value) return null;
    var p = d.value.split("-").map(Number), hm = t.value.split(":").map(Number);
    return Date.UTC(p[0], p[1] - 1, p[2], hm[0], hm[1]);
}

function reservationSpanSave(form) {
    form._span = { start: reservationMoment(form, "start_at", "start_time"), end: reservationMoment(form, "end_at", "end_time") };
}

// true = the duration rule handled the change (the end moved, or stays: a plan change / an end not after the start — the save
// shows "The end must be after the start."); false = no duration yet → the plan's default
function reservationKeepDuration(form, name) {
    var endEl = formField(form, "end_at");
    var endTime = formField(form, "end_time");
    if (!endEl || !endTime || !(form.dataset.durationSet || endEl.hasAttribute("data-keep-duration"))) return false;
    var span = form._span;
    var start = reservationMoment(form, "start_at", "start_time");
    if (name === "plan_id" || start === null || !span || span.start === null || span.end === null || span.end <= span.start) return true;
    var end = new Date(start + (span.end - span.start));
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    endEl.value = end.getUTCFullYear() + "-" + pad(end.getUTCMonth() + 1) + "-" + pad(end.getUTCDate());
    endTime.value = pad(end.getUTCHours()) + ":" + pad(end.getUTCMinutes());
    return true;
}

// the repeat section is shown only when the subscription type allows it
// ([data-type-allows="can-repeat"] + the option data-can-repeat); hidden = unchecked
function reservationTypeOptions(form) {
    var typeEl = formField(form, "subscription_type_id");
    if (!typeEl) return;
    // a fixed type (the Schedule page: a hidden input) carries the flags itself
    var option = typeEl.selectedOptions ? typeEl.selectedOptions[0] : typeEl;
    form.querySelectorAll("[data-type-allows]").forEach(function (box) {
        var key = box.dataset.typeAllows.replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); });
        var allowed = !!(option && option.dataset[key] === "1");
        box.hidden = !allowed;
        if (!allowed) {
            box.querySelectorAll("input[type=checkbox]").forEach(function (checkbox) { checkbox.checked = false; });
        }
    });
    applyConditions(form);
}

// the amount of the selected plan; a time based plan: the plan amount x the periods from the start to the end
// (data-period-hours: the hours of one lease period, e.g. 2.5 hours x 50 = 125; the same calculation as Plan::amountBetween)
function reservationPlanAmount(form) {
    var planEl = formField(form, "plan_id");
    var amountEl = formField(form, "amount");
    var option = planEl && planEl.selectedOptions[0];
    if (!option || option.dataset.amount === undefined || !amountEl) return;

    var amount = Number(option.dataset.amount) || 0;
    if (option.dataset.timeBased === "1") {
        var at = function (date, time) {
            var d = formField(form, date), t = formField(form, time);
            return d && d.value && t && t.value ? new Date(d.value + "T" + t.value) : null;
        };
        var start = at("start_at", "start_time");
        var end = at("end_at", "end_time");
        if (start && end) {
            var hours = Math.max(0, (end - start) / 3600000);
            amount = amount * round2(hours / (Number(option.dataset.periodHours) || 1));
        }
    }
    // a renewal with an increase (2026-11-12): the renewal price, while its plan is kept (always when an employee renews: locked)
    if (amountEl.dataset.renewalPrice !== undefined && (amountEl.hasAttribute("data-renewal-locked") || planEl.value === amountEl.dataset.renewalPlan)) {
        amount = Number(amountEl.dataset.renewalPrice) || 0;
    }
    amountEl.value = round2(amount);
    reservationCalculate(form, "amount");
}

// the renewal increase fields (the owner's form, 2026-11-12) follow the chosen plan's default (option data-increase-type / -value)
// on a new reservation, until they are changed by hand (data-increase-keep; edit / Renew have it from the start)
function reservationIncreaseDefault(form) {
    var typeEl = formField(form, "renewal_increase_type");
    var valueEl = formField(form, "renewal_increase_value");
    var planEl = formField(form, "plan_id");
    var option = planEl && planEl.selectedOptions[0];
    if (!typeEl || !valueEl || typeEl.hasAttribute("data-increase-keep") || !option || option.dataset.increaseType === undefined) return;
    typeEl.value = option.dataset.increaseType || "none";
    valueEl.value = Number(option.dataset.increaseValue) > 0 ? option.dataset.increaseValue : "";
    applyConditions(form);
}

// a time based plan (option data-time-based="1"): the start / end time inputs are shown ([data-time-fields])
function reservationTimeBased(form) {
    var planEl = formField(form, "plan_id");
    if (!planEl) return;
    var option = planEl.selectedOptions[0];
    var timeBased = !!(option && option.dataset.timeBased === "1");
    form.querySelectorAll("[data-time-fields]").forEach(function (box) {
        box.hidden = !timeBased;
    });
    // a new reservation at night (before the business day's cutoff): a time based one is for now (data-real-date), a full day
    // one for the business date (the day before) — only the dates the user did not change
    form.querySelectorAll("input[data-business-date][data-real-date]").forEach(function (input) {
        if (input.value === input.dataset.businessDate || input.value === input.dataset.realDate) {
            input.value = timeBased ? input.dataset.realDate : input.dataset.businessDate;
        }
    });
}

// the live availability line under the dates ([data-availability], {area}.reservations.availability): asked 400 ms after the
// unit / plan / dates / times change, once the unit, plan and dates (+ the times of a time based plan) are all set; an older
// answer is ignored. Exclusive unit: "Unit busy: <member> <period>" (3 at most + "and N more"); shared (concurrent usage > 1):
// "<used> of <limit> in use at that time"; free: "Available". Saving checks it again on the server.
function reservationAvailability(form) {
    var line = form.querySelector("[data-availability]");
    if (!line) return;
    clearTimeout(line._timer);
    line._timer = setTimeout(function () {
        var value = function (name) {
            var field = formField(form, name);
            return field ? field.value : "";
        };
        var plan = formField(form, "plan_id");
        var option = plan && plan.selectedOptions ? plan.selectedOptions[0] : null;
        var timeBased = !!(option && option.dataset.timeBased === "1");
        var token = (line._token = (line._token || 0) + 1);
        if (!value("unit_id") || !value("plan_id") || !value("start_at") || !value("end_at") || (timeBased && (!value("start_time") || !value("end_time")))) {
            line.hidden = true;
            return;
        }
        var params = new URLSearchParams({ unit_id: value("unit_id"), plan_id: value("plan_id"), start_at: value("start_at"), end_at: value("end_at"),
            start_time: timeBased ? value("start_time") : "", end_time: timeBased ? value("end_time") : "", ignore: line.dataset.ignore || "" });
        fetch(line.dataset.url + "?" + params.toString(), { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
            .then(function (response) {
                if (!response.ok) throw response;
                return response.json();
            })
            .then(function (json) {
                if (token !== line._token) return;
                line.className = "availability-line";
                line.textContent = "";
                if (!json.state) {
                    line.hidden = true;
                    return;
                }
                var list = (json.items || []).map(function (item) { return item.member + " " + item.period; }).join(", ")
                    + (json.more ? " and " + json.more + " more" : "");
                if (json.state === "free") {
                    line.classList.add("availability-line--free");
                    line.textContent = "Available";
                } else if (json.limit > 1) {
                    line.classList.add(json.full ? "availability-line--busy" : "availability-line--shared");
                    line.textContent = json.used + " of " + json.limit + " in use at that time" + (json.full ? " — full: " + list : "");
                } else {
                    line.classList.add("availability-line--busy");
                    line.textContent = "Unit busy: " + list;
                }
                line.hidden = false;
            })
            .catch(function () {
                if (token === line._token) line.hidden = true;
            });
    }, 400);
}

// the first empty list of the chain (space, unit, plan) with only one option selects it on load (a new reservation: e.g. the
// Schedule page fixed the type and it has one space); its change loads the next list, which selects its only option too
function reservationAutoSingle(form) {
    // subscription_type_id: a data-place list only on the standalone draft contract (the first after the template)
    var names = ["subscription_type_id", "space_id", "unit_id", "plan_id"];
    for (var i = 0; i < names.length; i++) {
        var select = form.querySelector('select[name="' + names[i] + '"][data-auto-single]');
        if (!select || select.disabled) continue;
        if (select.value) continue;
        var options = Array.prototype.filter.call(select.options, function (option) { return option.value !== ""; });
        if (options.length !== 1) return;
        if (select.tomselect) {
            select.tomselect.setValue(options[0].value); // sends the change (bubbles)
        } else {
            select.value = options[0].value;
            select.dispatchEvent(new Event("change", { bubbles: true }));
        }
        return;
    }
}

// the number of people follows the unit capacity: max = capacity; a unit for 1 person (capacity 1, or 0 = not set) = 1 person,
// the field is hidden
function reservationCapacity(form) {
    var unitEl = formField(form, "unit_id");
    var peopleEl = formField(form, "number_of_peoples");
    if (!unitEl || !peopleEl) return;
    var option = unitEl.selectedOptions[0];
    var capacity = option && option.dataset.capacity ? Number(option.dataset.capacity) : 0;
    // the Renew form: a fixed hidden value
    if (peopleEl.type === "hidden") return;

    var single = !!(option && option.value) && capacity <= 1;
    peopleEl.max = capacity > 1 ? capacity : 100000;
    if (single) peopleEl.value = 1;
    peopleEl.closest("[data-field]").hidden = single;
    // the hint under the field (the div after the input, not an error)
    var hint = peopleEl.closest("[data-field]").querySelector("input ~ div:not([data-ajax-error])");
    if (hint) hint.textContent = capacity > 1 ? "Up to " + capacity + " persons." : "Not more than the unit capacity.";
}

// the package discount (2026-11-17, user): Discount Type = percentage | fixed, only its input counts; the discount and the net
// change each other (Package::calculate() + PackageService::packageData())
function packageCalculate(box, source) {
    var field = function (calc) { return box.querySelector('[data-calc="' + calc + '"]'); };
    var value = function (calc) { return field(calc) ? field(calc).value : ""; };
    var resultEl = field("result");
    var amount = Math.max(0, Number(value("amount")) || 0);
    // the net typed: the discount is worked out in its type (net-typed = 1: the server keeps the net), user 2026-11-17
    if (source === "result") {
        var off = amount - Math.min(Math.max(0, Number(resultEl.value) || 0), amount);
        if (value("type") === "fixed") field("fixed").value = round2(off);
        else field("discount").value = round2(amount > 0 ? off / amount * 100 : 0);
        if (field("net-typed")) field("net-typed").value = 1;
        return;
    }
    if (field("net-typed")) field("net-typed").value = 0;
    var off2 = value("type") === "fixed"
        ? Math.min(Math.max(0, Number(value("fixed")) || 0), amount)
        : round2(amount * Math.min(Math.max(0, Number(value("discount")) || 0), 100) / 100);
    resultEl.value = round2(Math.max(0, amount - off2));
}

// select[data-searchable]: type to search the options; select[data-member-select]: the options come from the server (memberSelect)
function initSearchable(root) {
    if (!window.TomSelect) return;
    root.querySelectorAll("select[data-searchable]").forEach(function (select) {
        if (select.tomselect) return;
        if (select.hasAttribute("data-member-select")) {
            memberSelect(select);
            memberCommitment(select);
            return;
        }
        var searchable = new TomSelect(select, {
            plugins: { dropdown_input: {} },
            maxOptions: null,
            allowEmptyOption: true,
            // an option's data-search = more words to find it by (the reservation form's packages: the member's name / phone)
            searchField: ["text", "search"],
            placeholder: select.options[0] ? select.options[0].text : "",
            render: {
                no_results: function () {
                    return '<div class="no-results">Nothing found</div>';
                },
            },
        });
        // the search box in the open menu
        if (searchable.control_input) searchable.control_input.placeholder = "Search...";
    });
}

// ------------------------------------------------------------------
// Member select (membermodule::partials.member-select, 2026-10-18): the reservation / package / cash in / withholding forms.
//  - Tom Select over {area}.members.search?q= (2+ characters, 250 ms after the last key, 20 at most); the options are the last
//    answer only (no client filtering: a phone typed as +20… still shows "name 01…"); an older answer is ignored.
//  - "Searching…" while a request runs; '+ Add "<typed>" as a new member' only after an EMPTY answer for that text; a failed
//    request = "Search failed — retry" (click = search again), never "No member found".
//  - Quick add: the inline box under the field ([data-member-quick], opened by the + Add option or "+ New member"): Name, Mobile,
//    Company; the mobile is looked up first ({area}.members.lookup, phone_key) → "This mobile belongs to …" + Use this member;
//    Save = POST {area}.members.store?quick=1 (MemberRequest) → the new member is added and selected (its change event follows).
// ------------------------------------------------------------------
function memberSelect(select) {
    var state = { token: 0, empty: null, failed: false };
    // no empty option in the menu (it would hide "Search failed — retry"); an optional field (cash in, withholding) gets ×
    var plugins = { dropdown_input: {} };
    if (select.hasAttribute("data-member-optional")) plugins.clear_button = { title: "Clear" };
    var ts = new TomSelect(select, {
        plugins: plugins,
        maxOptions: null,
        allowEmptyOption: false,
        placeholder: select.options[0] ? select.options[0].text : "",
        loadThrottle: 250,
        // the server already matched name / phone: show every option of its answer
        score: function () { return function () { return 1; }; },
        shouldLoad: function (query) { return query.trim().length >= 2; },
        load: function (query, callback) {
            var self = this;
            var token = ++state.token;
            state.empty = null;
            state.failed = false;
            fetch(select.dataset.searchUrl + "?q=" + encodeURIComponent(query), { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
                .then(function (response) {
                    if (!response.ok) throw response;
                    return response.json();
                })
                .then(function (items) {
                    if (token !== state.token) return callback();
                    self.clearOptions();
                    if (!items.length) state.empty = query;
                    callback(items.map(function (item) { return { value: String(item.id), text: item.text }; }));
                })
                .catch(function () {
                    if (token !== state.token) return callback();
                    self.clearOptions();
                    state.failed = true;
                    callback();
                })
                .finally(function () {
                    // the same text can be searched again (Tom Select remembers the searched texts)
                    self.loadedSearches = {};
                });
        },
        // "+ Add …" only once the answer for exactly this text came back empty
        create: function (input, callback) {
            callback();
            this.close();
            memberQuickOpen(select, input);
        },
        // no "+ Add" when the role can't add members (data-member-no-add, docs/roles-plan.md)
        createFilter: function (input) { return !select.hasAttribute("data-member-no-add") && !state.failed && state.empty !== null && state.empty === input; },
        render: {
            loading: function () { return '<div class="no-results">Searching…</div>'; },
            option_create: function (data, escape) {
                return '<div class="create">+ Add <strong>"' + escape(data.input) + '"</strong> as a new member</div>';
            },
            no_results: function (data) {
                if (state.failed) return '<div class="no-results" data-member-retry>Search failed — <u>retry</u></div>';
                return data.input.trim().length < 2 ? '<div class="no-results">Type 2 letters or digits</div>' : '<div class="no-results">Searching…</div>';
            },
        },
    });
    if (ts.control_input) ts.control_input.placeholder = "Search by name or mobile...";
    // "Search failed — retry": search the same text again
    ts.dropdown.addEventListener("mousedown", function (e) {
        if (!e.target.closest("[data-member-retry]")) return;
        e.preventDefault();
        state.failed = false;
        ts.loadedSearches = {};
        ts.load(ts.control_input.value);
    });
}

// the reservation form: the chosen member's commitment badge (member-select 'commitment' => true, 2026-11-11):
// {area}.members.commitment?member_id= → "92% 27 reservations · 2 cancelled" (green ≥ 90, yellow 70–89,
// red < 70 — the Members report colors); none yet = "No reservations yet"; no member = hidden; the newest answer only.
// Shown BESIDE the input (user): the box is moved next to the Tom Select box, both in .member-select-line
function memberCommitment(select) {
    var box = select._commitmentBox;
    if (!box) {
        var row = select.closest("[data-field]") && select.closest("[data-field]").nextElementSibling;
        box = row && row.querySelector("[data-member-commitment]");
        if (!box) return;
        select._commitmentBox = box;
        var control = select.tomselect ? select.tomselect.wrapper : select;
        var line = document.createElement("div");
        line.className = "member-select-line";
        control.parentNode.insertBefore(line, control);
        line.append(control, box);
    }
    memberCommitmentShow(box, select.value);
}

// one badge box ([data-member-commitment] + data-url): the Member field, the package's member line (Book For = Package),
// the fixed member of the Renew form (data-member-id, filled by initForms)
function memberCommitmentShow(box, memberId) {
    var token = (box._token || 0) + 1;
    box._token = token;
    if (!memberId) {
        box.hidden = true;
        return;
    }
    fetch(box.dataset.url + "?member_id=" + encodeURIComponent(memberId), { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
        .then(function (response) {
            if (!response.ok) throw response;
            return response.json();
        })
        .then(function (data) {
            if (token !== box._token) return;
            box.textContent = "";
            if (data.commitment === null) {
                box.textContent = "No reservations yet";
            } else {
                var badge = document.createElement("span");
                badge.className = "badge " + (data.commitment >= 90 ? "badge-status-success" : data.commitment >= 70 ? "badge-status-warning" : "badge-status-danger");
                badge.textContent = data.commitment + "%";
                                // the member statement's wording: "N reservations · M cancelled"
                var text = data.total + (data.total === 1 ? " reservation" : " reservations") + " · " + (data.total - data.counted) + " cancelled";
                badge.title = text;
                box.append(badge, " " + text);
            }
            box.hidden = false;
        })
        .catch(function () {
            if (token === box._token) box.hidden = true;
        });
}

document.addEventListener("change", function (e) {
    if (e.target.matches && e.target.matches("select[data-member-select]")) memberCommitment(e.target);
});

function memberQuickBox(select) {
    var field = select.closest("[data-field]");
    var box = field;
    while (box && !box.matches("[data-member-quick]")) box = box.nextElementSibling;
    return box;
}

function memberQuickError(box, name, message) {
    var el = box.querySelector('[data-quick-error="' + name + '"]');
    if (!el) return;
    el.textContent = message || "";
    el.hidden = !message;
}

function memberQuickReset(box) {
    ["name", "phone", "company_id"].forEach(function (name) { memberQuickError(box, name, ""); });
    box.querySelector("[data-quick-duplicate]").hidden = true;
    box._duplicate = null;
}

// open the box under the Member field; typed digits (+, spaces allowed) → Mobile, other text → Name
function memberQuickOpen(select, text) {
    var box = memberQuickBox(select);
    if (!box) return;
    box._select = select;
    memberQuickReset(box);
    // a new member: the Member field is emptied (its change event: the form's own chains follow, e.g. the cash in items)
    if (select.tomselect) {
        select.tomselect.clear();
    } else if (select.value) {
        select.value = "";
        select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    var nameEl = box.querySelector('[data-quick-field="name"]');
    var phoneEl = box.querySelector('[data-quick-field="phone"]');
    text = (text || "").trim();
    var isPhone = text !== "" && /^\+?[\d\s()-]+$/.test(text);
    nameEl.value = isPhone ? "" : text;
    phoneEl.value = isPhone ? text : "";
    box.querySelector('[data-quick-field="company_id"]').value = "";
    box.hidden = false;
    (isPhone ? nameEl : (text ? phoneEl : nameEl)).focus();
    if (isPhone) memberQuickLookup(box);
}

function memberQuickClose(box) {
    box.hidden = true;
    memberQuickReset(box);
}

// the mobile already a member's? (same account, phone_key) → the "belongs to" line; resolves to that member or null
function memberQuickLookup(box) {
    var phone = box.querySelector('[data-quick-field="phone"]').value.trim();
    var token = (box._lookup = (box._lookup || 0) + 1);
    if (phone.replace(/\D/g, "").length < 8) {
        box.querySelector("[data-quick-duplicate]").hidden = true;
        box._duplicate = null;
        return Promise.resolve(null);
    }
    return fetch(box.dataset.lookupUrl + "?phone=" + encodeURIComponent(phone), { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
        .then(function (response) {
            if (!response.ok) throw response;
            return response.json();
        })
        .then(function (json) {
            if (token !== box._lookup) return box._duplicate;
            box._duplicate = json.member;
            box.querySelector("[data-quick-duplicate-name]").textContent = json.member ? json.member.text : "";
            box.querySelector("[data-quick-duplicate]").hidden = !json.member;
            return json.member;
        })
        .catch(function () { return null; });
}

// choose a member in the Member field (its change event: the form's own chains follow) and close the box
function memberQuickChoose(box, member) {
    var ts = box._select && box._select.tomselect;
    if (ts) {
        ts.addOption({ value: String(member.id), text: member.text });
        ts.setValue(String(member.id));
    }
    memberQuickClose(box);
}

function memberQuickSave(box, button) {
    memberQuickReset(box);
    var value = function (name) { return box.querySelector('[data-quick-field="' + name + '"]').value.trim(); };
    button.disabled = true;
    memberQuickLookup(box).then(function (existing) {
        if (existing) {
            button.disabled = false;
            return;
        }
        var data = new FormData();
        data.append("_token", document.querySelector('meta[name="csrf-token"]').content);
        data.append("name", value("name"));
        data.append("phone", value("phone"));
        data.append("company_id", value("company_id"));
        return fetch(box.dataset.storeUrl, { method: "POST", body: data, headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
            .then(function (response) {
                return response.json().then(function (json) { return { ok: response.ok, status: response.status, json: json }; });
            })
            .then(function (result) {
                button.disabled = false;
                if (result.ok) {
                    toast(result.json.message || "The member has been added.", "success");
                    memberQuickChoose(box, result.json.member);
                } else if (result.status === 422) {
                    var errors = result.json.errors || {};
                    Object.keys(errors).forEach(function (name) { memberQuickError(box, name, errors[name][0]); });
                } else {
                    toast("Could not add the member, please try again.", "error");
                }
            });
    }).catch(function () {
        button.disabled = false;
        toast("Could not add the member, please try again.", "error");
    });
}

document.addEventListener("click", function (e) {
    var open = e.target.closest && e.target.closest("[data-member-quick-open]");
    if (open) {
        var row = open.closest(".member-quick-link-row");
        var field = row && row.previousElementSibling;
        var select = field && field.querySelector("select[data-member-select]");
        if (select) memberQuickOpen(select, "");
        return;
    }
    var box = e.target.closest && e.target.closest("[data-member-quick]");
    if (!box) return;
    if (e.target.closest("[data-quick-cancel]")) memberQuickClose(box);
    if (e.target.closest("[data-quick-use]") && box._duplicate) memberQuickChoose(box, box._duplicate);
    if (e.target.closest("[data-quick-save]")) memberQuickSave(box, e.target.closest("[data-quick-save]"));
});

// the mobile typed: look it up (500 ms after the last key)
document.addEventListener("input", function (e) {
    var input = e.target.closest && e.target.closest('[data-member-quick] [data-quick-field="phone"]');
    if (!input) return;
    var box = input.closest("[data-member-quick]");
    clearTimeout(box._lookupTimer);
    box._lookupTimer = setTimeout(function () { memberQuickLookup(box); }, 500);
});

// Enter in the box saves the member, not the whole form
document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" || !e.target.closest || !e.target.closest("[data-member-quick] [data-quick-field]")) return;
    e.preventDefault();
    var box = e.target.closest("[data-member-quick]");
    memberQuickSave(box, box.querySelector("[data-quick-save]"));
});

// A hidden box opened in place (the reservation view's Add Cash In: "Pay" / "+ Cash In" → [data-reveal="#cash-in-form"]):
// shown, scrolled to, its first field focused; [data-reveal-close] inside hides it again
document.addEventListener("click", function (e) {
    var opener = e.target.closest && e.target.closest("[data-reveal]");
    var closer = !opener && e.target.closest && e.target.closest("[data-reveal-close]");
    if (closer) {
        var open = closer.closest("form, [data-reveal-box]");
        if (open) open.hidden = true;
        return;
    }
    if (!opener) return;
    var box = (opener.closest("#app-modal") || document).querySelector(opener.dataset.reveal);
    if (!box) return;
    e.preventDefault();
    box.hidden = false;
    box.scrollIntoView({ behavior: "smooth", block: "center" });
    var field = box.querySelector("input:not([type=hidden]), select, textarea");
    if (field) field.focus({ preventScroll: true });
});

// (and the "Contract" filter, 2026-11-25) the reservations list "Renewal" filter: its dates are renewal dates (this month when none) — choosing it moves to the All
// tab (no Today / Upcoming rule; the date field emptied); capture phase: before datatables.js reloads the list once
document.addEventListener("change", function (e) {
    var form = e.target.form;
    if (!form || (e.target.name !== "renewal" && !(e.target.name === "contract" && form.id === "reservations-filters")) || !e.target.value) return;
    var all = dateRangeTabs(form).find(function (tab) { return tab.dataset.tab === "all"; });
    var tabInput = form.querySelector('input[name="tab"]');
    if (!all || !tabInput || tabInput.value === all.dataset.value || form.querySelector('[name="date_from"]')?.value) return;
    tabInput.value = all.dataset.value;
    dateRangeTabs(form).forEach(function (tab) { tab.classList.toggle("active", tab === all); });
    var box = form.querySelector("[data-date-range]");
    if (box && box._picker) dateRangeShowTab(box, all);
}, true);

// ------------------------------------------------------------------
// Chained list filters (the reservations list: type -> space -> unit, 2026-10-22)
//  - select[data-filter-parents="a b"]: only its options whose data-match ("a:1 b:5" tokens) has every chosen parent value;
//    a value no longer offered goes back to "" (All)
//  - [data-filter-requires="a"]: hidden until a has a value
//  - an option with data-match="*" is offered for every parent value (the staff form: job titles with no department)
//  - select[data-filter-reset]: emptied whenever a parent changes (the staff form: Department → Job Title, 2026-11-05)
//  - also on forms opened in the popup (initForms)
// Runs in the capture phase, before datatables.js reads the filters (one reload per change), after a Clear and on page load.
// ------------------------------------------------------------------
function filterChain(form) {
    form.querySelectorAll("select[data-filter-parents]").forEach(function (select) {
        if (!select._allOptions) select._allOptions = Array.prototype.slice.call(select.options);
        var parents = select.dataset.filterParents.split(" ").map(function (name) {
            var parent = form.querySelector('[name="' + name + '"]');
            return parent && parent.value ? name + ":" + parent.value : null;
        }).filter(Boolean);
        var value = select.value;
        select.replaceChildren.apply(select, select._allOptions.filter(function (option) {
            if (!option.value || option.dataset.match === "*") return true;
            var match = (option.dataset.match || "").split(" ");
            return parents.every(function (token) { return match.indexOf(token) >= 0; });
        }));
        select.value = Array.prototype.some.call(select.options, function (option) { return option.value === value; }) ? value : "";
        var requires = select.dataset.filterRequires && form.querySelector('[name="' + select.dataset.filterRequires + '"]');
        if (requires) {
            select.hidden = !requires.value;
            if (!requires.value) select.value = "";
        }
    });
}

document.addEventListener("change", function (e) {
    var form = e.target.form;
    if (!form || !e.target.name) return;
    var children = form.querySelectorAll('select[data-filter-parents~="' + e.target.name + '"]');
    if (!children.length) return;
    children.forEach(function (child) { if (child.hasAttribute("data-filter-reset")) child.value = ""; });
    filterChain(form);
}, true);

document.addEventListener("reset", function (e) {
    var form = e.target;
    if (form.querySelector && form.querySelector("select[data-filter-parents]")) setTimeout(function () { filterChain(form); });
}, true);

// after datatables.js set the [data-initial] values (e.g. ?subscription_type_id= from the Schedule page)
window.addEventListener("load", function () {
    document.querySelectorAll("form").forEach(function (form) {
        if (form.querySelector("select[data-filter-parents]")) filterChain(form);
    });
});

// Date fields (2026-11-01, user): every <input type="date"> shows dd/mm/yyyy (e.g. 01/11/2026) on every browser — flatpickr
// altInput (a text field shown, the date field becomes hidden and keeps Y-m-d: sent to the server, read by the code). Setting its
// value from the code (the end from the plan, the business date swap, the contract term end, a form reset) updates the shown text;
// flatpickr sends "change" + "input" on the date field after a pick. Read only fields: shown, no calendar.
function dateFields(root) {
    if (!window.flatpickr) return;
    var arabic = document.documentElement.lang === "ar" && flatpickr.l10ns.ar;
    var native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    root.querySelectorAll('input[type="date"]').forEach(function (input) {
        if (input._flatpickr) return;
        var readOnly = input.readOnly;
        // the page's value (a hidden field's defaultValue follows its value: taxStartConfirm() compares with this one)
        input._initialValue = input.value;
        var picker = flatpickr(input, {
            dateFormat: "Y-m-d",
            altInput: true,
            altFormat: "d/m/Y",
            allowInput: !readOnly,
            clickOpens: !readOnly,
            minDate: input.min || null,
            maxDate: input.max || null,
            disableMobile: true,
            locale: arabic || "default",
        });
        var alt = picker.altInput;
        alt.readOnly = readOnly;
        alt.placeholder = input.placeholder || "dd/mm/yyyy";
        var syncing = false;
        Object.defineProperty(input, "value", {
            configurable: true,
            get: function () { return native.get.call(input); },
            set: function (value) {
                native.set.call(input, value);
                if (syncing) return;
                syncing = true;
                if (value) picker.setDate(value, false, "Y-m-d"); else picker.clear(false);
                syncing = false;
            },
        });
        // disabled / min / max changed by the code (data-disable-if, the availability rules)
        new MutationObserver(function () {
            alt.disabled = input.disabled;
            picker.set("minDate", input.min || null);
            picker.set("maxDate", input.max || null);
        }).observe(input, { attributes: true, attributeFilter: ["disabled", "min", "max"] });
    });
}

function initForms(root) {
    dateFields(root);
    initSearchable(root);
    (root.tagName === "FORM" ? [root] : root.querySelectorAll("form")).forEach(function (form) {
        applyConditions(form);
        if (form.querySelector("select[data-filter-parents]")) filterChain(form);
        if (form.matches("[data-reservation-form]")) {
            // the Renew form's fixed member: its commitment badge
            form.querySelectorAll("[data-member-commitment][data-member-id]").forEach(function (box) { memberCommitmentShow(box, box.dataset.memberId); });
            reservationLockMember(form);
            reservationCapacity(form);
            reservationTypeOptions(form);
            reservationTimeBased(form);
            reservationAutoSingle(form);
            reservationAvailability(form);
            reservationTax(form, false);
            reservationSpanSave(form);
        }
        if (form.matches("[data-message-template-form]")) {
            // a message: the live preview, the units by space ("Start from" fills it only when chosen)
            messagePreview(form);
            messageUnits(form);
        }
        if (form.matches("[data-advance-form]")) advanceWarn(form);
        if (form.matches("[data-leave-form]")) leaveDates(form, null);
        if (form.matches("[data-contract-template-form]")) {
            // a contract template: the rich-text editors, the units by space
            contractEditors(form);
            contractUnits(form);
            contractLive(form);
        }
    });
}

document.addEventListener("DOMContentLoaded", function () {
    initForms(document);
});

document.addEventListener("change", function (e) {
    var form = e.target.form;
    if (!form || !e.target.name) return;
    var name = e.target.name;

    if (form.querySelector('[data-show-if="' + name + '"], [data-show-if="!' + name + '"], [data-show-if^="' + name + '="], [data-disable-if="' + name + '"]')) {
        applyConditions(form);
    }
    form.querySelectorAll('select[data-options-url][data-parent="' + name + '"], select[data-place][data-parent="' + name + '"]').forEach(loadOptions);

    // the member's reservations / packages follow "for" too (the member is the data-parent)
    if (form.matches("[data-payment-form]") && name === "payable") {
        form.querySelectorAll('select[data-options-url][data-also~="payable"]').forEach(loadOptions);
    }

    if (form.matches("[data-reservation-form]")) {
        if (name === "package_id") reservationLockMember(form);
        // "Book For" = Member: no package (the Member field is free again)
        if (name === "book_for" && e.target.value === "member") {
            var packageEl = formField(form, "package_id");
            if (packageEl && packageEl.value) {
                packageEl.tomselect ? packageEl.tomselect.clear(true) : (packageEl.value = "");
                reservationLockMember(form);
            }
        }
        if (name === "unit_id") reservationCapacity(form);
        if (name === "subscription_type_id") reservationTypeOptions(form);
        if (name === "start_at") reservationEndAfterStart(form);
        if (name === "plan_id") reservationTimeBased(form);
        if (name === "plan_id") reservationIncreaseDefault(form);
        if (name === "renewal_increase_type" || name === "renewal_increase_value") {
            var increaseType = formField(form, "renewal_increase_type");
            if (increaseType) increaseType.setAttribute("data-increase-keep", "");
        }
        // the end follows the plan's lease period (an end typed by hand is kept until the plan changes); an hourly type keeps
        // its current duration instead, once it has one (reservationKeepDuration())
        if (name === "end_at" || name === "end_time") form.dataset.endTouched = form.dataset.durationSet = "1";
        if (["plan_id", "start_at", "start_time"].indexOf(name) >= 0 && !(reservationHourly(form) && reservationKeepDuration(form, name))) {
            reservationEndFromPlan(form, name === "plan_id");
        }
        // the amount follows the plan (and the start / end of a time based plan)
        if (["plan_id", "start_at", "start_time", "end_at", "end_time"].indexOf(name) >= 0) reservationPlanAmount(form);
        // the live availability line (after the end was set from the plan above)
        if (["unit_id", "plan_id", "start_at", "start_time", "end_at", "end_time"].indexOf(name) >= 0) reservationAvailability(form);
        // the taxes follow the price, the plan's tax type / "Invoice by default", the checkbox, Book For
        if (["plan_id", "start_at", "start_time", "end_at", "end_time", "invoice_requested", "book_for", "package_id", "member_id"].indexOf(name) >= 0) {
            reservationTax(form, name === "plan_id");
        }
        // the start / end as they are now: the duration of the next start change
        reservationSpanSave(form);
    }
});

// Add Package (2026-10-22): the chosen member fills the name with the server's suggestion "<member> - <m-Y>[ - N]",
// unless the name was typed by hand ([data-name-suggest] gets data-touched); newest answer only
function packageNameSuggest(form) {
    var input = form.querySelector("[data-name-suggest]");
    var member = formField(form, "member_id");
    if (!input || input.dataset.touched || !member || !member.value) return;
    var token = (input._suggest = (input._suggest || 0) + 1);
    fetch(input.dataset.nameSuggest + "?member_id=" + encodeURIComponent(member.value), { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
        .then(function (response) { return response.ok ? response.json() : null; })
        .then(function (json) {
            if (json && json.name && token === input._suggest && !input.dataset.touched) input.value = json.name;
        })
        .catch(function () {});
}

document.addEventListener("change", function (e) {
    if (e.target.name === "member_id" && e.target.form && e.target.form.querySelector("[data-name-suggest]")) packageNameSuggest(e.target.form);
});

/* ---------- Extras (2026-11-08): choosing an extra item fills the Unit Price with its default price (option data-price)
   and an empty Item (or one still holding the previous item's name) with its name; both stay editable ---------- */
document.addEventListener("change", function (e) {
    var select = e.target;
    if (!select.matches || !select.matches("select[data-extra-item]") || !select.form) return;
    var form = select.form;
    var option = select.options[select.selectedIndex];
    var item = formField(form, "item");
    var price = formField(form, "unit_price");
    var name = option && option.value ? option.textContent.trim() : "";
    if (item && name && (!item.value || item.value === select._extraName)) item.value = name;
    select._extraName = name;
    if (price && option && option.dataset.price) price.value = option.dataset.price;
});

document.addEventListener("input", function (e) {
    var form = e.target.form;
    if (!form) return;
    // a package name typed by hand: the member no longer changes it
    if (e.target.matches("[data-name-suggest]")) e.target.dataset.touched = e.target.value ? "1" : "";
    if (form.matches("[data-reservation-form]")) {
        if (["amount", "discount_type", "discount_percentage", "discount_fixed", "net_amount"].indexOf(e.target.name) >= 0) {
            reservationCalculate(form, e.target.name === "net_amount" ? "net" : "amount");
            reservationTax(form, false);
        }
        if (e.target.name === "start_at") reservationEndAfterStart(form);
        if (["start_at", "start_time", "end_at", "end_time"].indexOf(e.target.name) >= 0) reservationAvailability(form);
    }
    var box = e.target.closest("[data-package-price]");
    if (box && e.target.dataset.calc) packageCalculate(box, e.target.dataset.calc);
});

// Reservation status menu (reservationmodule::Reservation.partials.status-menu): the chosen status is saved by ajax,
// the badge is locked with a spinner until the answer, then it gets the new name + color (and the list row is updated)
document.addEventListener("click", function (e) {
    var option = e.target.closest && e.target.closest("[data-status-option]");
    if (!option) return;
    reservationStatusSend(option, "");
});

// cancelling a reservation with payments (errors.cancel_paid, 2026-10-27): the owner (data-can-force) may confirm it with a
// reason (sent again as force_reason); employees only see the message
function reservationStatusForce(option, message) {
    if (!window.Swal) return toast(message, "error");
    if (!("canForce" in option.dataset)) {
        Swal.fire({ icon: "error", title: "Can't change the status", text: message });
        return;
    }
    Swal.fire({
        icon: "warning",
        title: "It has payments",
        text: message + " Or cancel it anyway (the payments stay; the reason is added to its notes):",
        input: "textarea",
        inputPlaceholder: "Reason",
        inputAttributes: { maxlength: 255 },
        showCancelButton: true,
        confirmButtonText: "Cancel Anyway",
        cancelButtonText: "Back",
        confirmButtonColor: "#dc2626",
        inputValidator: function (value) {
            if (!value || value.trim().length < 3) return "Write why it is cancelled with its payments.";
        },
    }).then(function (answer) {
        if (answer.isConfirmed) reservationStatusSend(option, answer.value.trim());
    });
}

function reservationStatusSend(option, forceReason) {
    var toggle = document.getElementById(option.dataset.toggle);
    if (!toggle || toggle.classList.contains("is-sending")) return;

    var data = new FormData();
    data.append("_method", "PATCH");
    data.append("_token", document.querySelector('meta[name="csrf-token"]').content);
    data.append("reservation_status_id", option.dataset.statusId);
    if (forceReason) data.append("force_reason", forceReason);
    // the list filters: the row leaves the list when it does not match them any more
    if (window.dataTables) {
        var filters = window.dataTables.filters(option.dataset.row);
        Object.keys(filters).forEach(function (name) { data.append("list[" + name + "]", filters[name]); });
    }

    toggle.classList.add("is-sending");
    toggle.disabled = true;
    fetch(option.dataset.url, { method: "POST", body: data, headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
        .then(function (response) {
            return response.json().catch(function () { return {}; }).then(function (json) { return { ok: response.ok, json: json }; });
        })
        .then(function (result) {
            var json = result.json;
            if (!result.ok || !json.status) {
                if (json.errors && json.errors.cancel_paid) {
                    var paidMessage = [].concat(json.errors.cancel_paid)[0];
                    // a refused reason (too short / not the owner) is shown as is
                    if (forceReason) toast(paidMessage, "error");
                    else reservationStatusForce(option, paidMessage);
                    return;
                }
                // "html_" errors (built and escaped by the server, with links: e.g. the slot is taken) stay open until closed
                if (json.errors && Object.keys(json.errors)[0].indexOf("html_") === 0 && window.Swal) {
                    Swal.fire({ icon: "error", title: "Can't change the status", html: [].concat(Object.values(json.errors)[0])[0] });
                    return;
                }
                var errors = json.errors ? Object.values(json.errors)[0] : null;
                toast((errors && errors[0]) || json.message || "Could not change the status, please try again.", "error");
                return;
            }
            // the new badge
            toggle.className = json.status.class + " status-menu__toggle";
            toggle.querySelector("[data-status-name]").textContent = json.status.name;
            // the check mark on the chosen status
            document.querySelectorAll('[data-status-option][data-toggle="' + option.dataset.toggle + '"]').forEach(function (item) {
                var check = item.querySelector("[data-lucide='check'], svg.lucide-check");
                if (check) check.remove();
                if (item.dataset.statusId === String(json.status.id)) {
                    item.insertAdjacentHTML("beforeend", '<i data-lucide="check" class="ml-auto h-4 w-4 text-slate-500"></i>');
                }
            });
            createIcons({ icons: icons, "stroke-width": 1.5, nameAttr: "data-lucide" });
            if (window.dataTables && "row" in json) window.dataTables.update(option.dataset.row, json.row);
            if (window.todayPage && window.todayPage.active()) window.todayPage.refresh();
            toast(json.message);
        })
        .catch(function () {
            toast("Could not connect to the server, please try again.", "error");
        })
        .finally(function () {
            toggle.classList.remove("is-sending");
            toggle.disabled = false;
        });
}

// Colors drop menu (unitmodule::partials.color-select): pick the clicked color and show it + its name on the button.
function pickColorOption(option) {
    // the open menu is moved to <body> by the template, so find the button by id, not by parents
    var radio = option.querySelector(".color-select__radio");
    radio.checked = true;
    var current = document.getElementById(option.dataset.current);
    current.innerHTML = option.querySelector(".color-swatch").outerHTML + " " + option.querySelector("span").textContent;
}

document.addEventListener("click", function (e) {
    var option = e.target.closest && e.target.closest(".color-select__option");
    if (option) {
        pickColorOption(option);
    }
});

document.addEventListener("change", function (e) {
    if (e.target.matches(".color-select__radio")) {
        pickColorOption(e.target.closest(".color-select__option"));
    }
});

// Images gallery (layoutmodule::partials.gallery): open the viewer on a thumbnail and navigate between the images.
function galleryShow(modal, index) {
    var items = modal.querySelectorAll(".gallery-modal__strip-item");
    index = (index + items.length) % items.length;
    modal.dataset.index = index;
    modal.querySelector(".gallery-modal__image").src = items[index].dataset.src;
    modal.querySelector(".gallery-modal__counter").textContent = (index + 1) + " / " + items.length;
    items.forEach(function (item, i) {
        item.classList.toggle("active", i === index);
    });
    items[index].scrollIntoView({ block: "nearest", inline: "center" });
    modal.querySelectorAll(".gallery-modal__nav").forEach(function (nav) {
        nav.hidden = items.length < 2;
    });
}

document.addEventListener("click", function (e) {
    if (!e.target.closest) {
        return;
    }
    var thumb = e.target.closest("[data-gallery-open]");
    if (thumb) {
        var modal = document.getElementById(thumb.dataset.galleryOpen);
        galleryShow(modal, Number(thumb.dataset.index));
        tailwind.Modal.getOrCreateInstance(modal).show();
        return;
    }
    var step = e.target.closest("[data-gallery-step]");
    if (step) {
        var stepModal = step.closest(".gallery-modal");
        galleryShow(stepModal, Number(stepModal.dataset.index) + Number(step.dataset.galleryStep));
        return;
    }
    var go = e.target.closest("[data-gallery-go]");
    if (go) {
        galleryShow(go.closest(".gallery-modal"), Number(go.dataset.galleryGo));
    }
});

document.addEventListener("keydown", function (e) {
    var modal = document.querySelector(".gallery-modal.show");
    if (!modal || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) {
        return;
    }
    galleryShow(modal, Number(modal.dataset.index) + (e.key === "ArrowRight" ? 1 : -1));
});


// Schedule page ([data-today], ReservationModule Schedule/*): todayPage.refresh() loads its sections again (data-url) after every save
// in a popup (ajaxSubmit, status menu); Timeline | List per type ([data-today-toggle], remembered in localStorage, optional);
// the now line of today's timelines (.tl[data-tl-start] = the first hour, unix seconds; 15 minute slots, custom.css .tl-from-N)
window.todayPage = (function () {
    function root() {
        return document.querySelector("[data-today]");
    }
    function remembered(type) {
        try {
            return localStorage.getItem("todayView." + type);
        } catch (e) {
            return null;
        }
    }
    function remember(type, view) {
        try {
            localStorage.setItem("todayView." + type, view);
        } catch (e) { /* private mode: not remembered */ }
    }
    function showView(toggle, view) {
        var section = toggle.closest(".today-section");
        toggle.querySelectorAll("[data-view]").forEach(function (button) {
            button.classList.toggle("active", button.dataset.view === view);
        });
        section.querySelectorAll("[data-today-view]").forEach(function (box) {
            box.hidden = box.dataset.todayView !== view;
        });
    }
    function applyViews(box) {
        box.querySelectorAll("[data-today-toggle]").forEach(function (toggle) {
            var view = remembered(toggle.dataset.todayToggle);
            showView(toggle, view === "list" ? "list" : "timeline");
        });
    }
    function nowLines(box) {
        box.querySelectorAll(".tl[data-tl-start]").forEach(function (timeline) {
            var slots = Number(timeline.dataset.tlSlots);
            var slot = Math.floor((Date.now() / 1000 - Number(timeline.dataset.tlStart)) / 900) + 1;
            timeline.querySelectorAll("[data-tl-now]").forEach(function (line) {
                line.className = line.className.replace(/\btl-from-\d+\b/g, "").trim();
                line.hidden = slot < 1 || slot > slots;
                if (!line.hidden) line.classList.add("tl-from-" + slot);
            });
        });
    }
    function init(box) {
        applyViews(box);
        nowLines(box);
    }

    document.addEventListener("click", function (e) {
        var button = e.target.closest && e.target.closest("[data-today-toggle] [data-view]");
        if (!button) return;
        var toggle = button.closest("[data-today-toggle]");
        remember(toggle.dataset.todayToggle, button.dataset.view);
        showView(toggle, button.dataset.view);
    });

    // the date field next to ‹ › ([data-today-date], flatpickr): opens the page of the picked day
    function datePicker() {
        var input = document.querySelector("[data-today-date]");
        if (!input || !window.flatpickr) return;
        var arabic = document.documentElement.lang === "ar" && flatpickr.l10ns.ar;
        flatpickr(input, {
            dateFormat: "D d-m-Y",
            defaultDate: flatpickr.parseDate(input.dataset.date, "Y-m-d"),
            locale: arabic || "default",
            onChange: function (dates) {
                if (!dates.length) return;
                var day = flatpickr.formatDate(dates[0], "Y-m-d");
                if (day !== input.dataset.date) window.location.href = input.dataset.url + "?date=" + day;
            },
        });
    }

    document.addEventListener("DOMContentLoaded", function () {
        datePicker();
        var box = root();
        if (!box) return;
        init(box);
        setInterval(function () { nowLines(box); }, 60000);
    });

    return {
        active: function () {
            return !!root();
        },
        refresh: function () {
            var box = root();
            if (!box) return;
            // a page built on a "Live report" form ([data-today-form], the Upcoming renewals page, 2026-12-14): reload it with its filters
            if (box.dataset.todayForm) {
                var form = document.querySelector(box.dataset.todayForm);
                if (form) form.dispatchEvent(new Event("submit", { cancelable: true }));
                return;
            }
            fetch(box.dataset.url, { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "text/html" } })
                .then(function (response) {
                    if (!response.ok) throw response;
                    return response.text();
                })
                .then(function (html) {
                    box.innerHTML = html;
                    createIcons({ icons: icons, "stroke-width": 1.5, nameAttr: "data-lucide" });
                    init(box);
                })
                .catch(function () {
                    toast("Could not refresh the page, please reload it.", "error");
                });
        },
    };
})();


// Drag and drop rows (a DataTables table with data-reorder-url, e.g. the units of a space): drag a row by its [data-drag-handle]
// and drop it on another row (upper half = before it, lower half = after it); sends {id, target_id, position} (ids from the
// rows' "row-{id}") as PATCH, then the list is drawn again. Native HTML drag and drop, no library.
(function () {
    var dragged = null;
    function rowId(tr) {
        return tr && tr.id ? tr.id.replace(/^row-/, "") : null;
    }
    function clearMarks(table) {
        table.querySelectorAll("tr.drop-before, tr.drop-after").forEach(function (tr) { tr.classList.remove("drop-before", "drop-after"); });
    }
    function reorderTable(el) {
        var table = el.closest && el.closest("table[data-reorder-url]");
        return table && el.closest("tbody") ? table : null;
    }

    // only the handle starts a drag (text in the other cells stays selectable)
    document.addEventListener("mousedown", function (e) {
        var handle = e.target.closest && e.target.closest("[data-drag-handle]");
        var tr = handle && handle.closest("tr");
        if (tr && reorderTable(tr)) tr.draggable = true;
    });
    document.addEventListener("dragstart", function (e) {
        var tr = e.target.closest && e.target.closest("tr[draggable=true]");
        if (!tr || !reorderTable(tr)) return;
        dragged = tr;
        tr.classList.add("is-dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", rowId(tr));
    });
    document.addEventListener("dragover", function (e) {
        var tr = dragged && e.target.closest && e.target.closest("tr");
        var table = tr && reorderTable(tr);
        if (!table || tr === dragged || !rowId(tr)) return;
        e.preventDefault();
        var box = tr.getBoundingClientRect();
        var after = e.clientY > box.top + box.height / 2;
        clearMarks(table);
        tr.classList.add(after ? "drop-after" : "drop-before");
    });
    document.addEventListener("drop", function (e) {
        var tr = dragged && e.target.closest && e.target.closest("tr");
        var table = tr && reorderTable(tr);
        if (!table || tr === dragged || !rowId(tr)) return;
        e.preventDefault();
        var position = tr.classList.contains("drop-after") ? "after" : "before";
        clearMarks(table);
        // moved at once on the page, saved, then the list is drawn again from the server
        tr.parentNode.insertBefore(dragged, position === "after" ? tr.nextSibling : tr);
        var data = new FormData();
        data.append("_method", "PATCH");
        data.append("id", rowId(dragged));
        data.append("target_id", rowId(tr));
        data.append("position", position);
        fetch(table.dataset.reorderUrl, {
            method: "POST",
            body: data,
            headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json", "X-CSRF-TOKEN": document.querySelector('meta[name="csrf-token"]').content },
        })
            .then(function (response) {
                if (!response.ok) throw response;
            })
            .catch(function () {
                toast("The order could not be saved, please try again.", "error");
            })
            .finally(function () {
                if (window.dataTables) window.dataTables.reload();
            });
    });
    document.addEventListener("dragend", function () {
        if (!dragged) return;
        dragged.classList.remove("is-dragging");
        dragged.draggable = false;
        var table = reorderTable(dragged);
        if (table) clearMarks(table);
        dragged = null;
    });
})();

// Schedule period section (2026-10-29): a "Not paid by space:" chip ([data-space-filter]) shows only that space's rows of its
// section's table (rows [data-space], member totals [data-spaces]); the same chip again = every row
document.addEventListener("click", function (event) {
    var chip = event.target.closest("[data-space-filter]");
    if (!chip) return;
    var scope = chip.closest("[data-space-filter-scope]");
    if (!scope) return;
    var active = !chip.classList.contains("is-active");
    var space = chip.getAttribute("data-space-filter");
    scope.querySelectorAll("[data-space-filter]").forEach(function (item) {
        item.classList.toggle("is-active", active && item === chip);
    });
    scope.querySelectorAll("tr[data-space]").forEach(function (row) {
        row.classList.toggle("is-filtered-out", active && row.getAttribute("data-space") !== space);
    });
    scope.querySelectorAll("tr[data-spaces]").forEach(function (row) {
        row.classList.toggle("is-filtered-out", active && row.getAttribute("data-spaces").split(" ").indexOf(space) === -1);
    });
});


// WhatsApp messages (MessagingModule, 2026-10-29) ------------------------------------------------------------------------
// The popup (Message/show): AR | EN ([data-message-lang-set]) switches every Send link to that language's text; a Send
// (a[data-message-send], a wa.me link with target=_blank) opens WhatsApp by itself (the browser follows the link: no popup
// blocker) while its log is posted beside it; the answer shows the popup again (Last sent + history) and refreshes the page
// behind (Schedule sections / list rows: the icon turns green).
document.addEventListener("click", function (e) {
    var langButton = e.target.closest && e.target.closest("[data-message-lang-set]");
    if (langButton) {
        var box = langButton.closest("[data-message-lang]");
        var lang = langButton.getAttribute("data-message-lang-set");
        box.setAttribute("data-message-lang", lang);
        box.querySelectorAll("[data-message-lang-set]").forEach(function (button) {
            button.classList.toggle("is-active", button === langButton);
        });
        document.querySelectorAll("#app-modal a[data-message-send]").forEach(function (link) {
            link.href = link.getAttribute(lang === "en" ? "data-href-en" : "data-href-ar");
        });
        return;
    }

    var send = e.target.closest && e.target.closest("a[data-message-send]");
    if (!send) return;
    var langBox = document.querySelector("#app-modal [data-message-lang]");
    var data = new FormData();
    data.append("_token", document.querySelector('meta[name="csrf-token"]').content);
    data.append("message", send.dataset.message);
    data.append("language", langBox ? langBox.getAttribute("data-message-lang") : "ar");
    if (send.dataset.context) data.append("context", send.dataset.context);
    if (send.dataset.suggested) data.append("suggested", send.dataset.suggested);
    fetch(send.dataset.messageSend, {
        method: "POST",
        body: data,
        keepalive: true,
        headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" },
    })
        .then(function (response) {
            return response.json().then(function (json) {
                return { ok: response.ok, json: json };
            });
        })
        .then(function (result) {
            if (!result.ok) {
                var errors = result.json.errors ? Object.values(result.json.errors)[0] : null;
                toast((errors && errors[0]) || result.json.message || "The message was not logged, please try again.", "error");
                return;
            }
            toast(result.json.message);
            if (result.json.sent) messageMarkSent(result.json.sent);
            if (result.json.modal) appModal.open(result.json.modal, "saved");
            if (window.todayPage && window.todayPage.active()) {
                window.todayPage.refresh();
            } else if (window.dataTables) {
                window.dataTables.reload();
            }
        })
        .catch(function () {
            toast("The message was not logged, please try again.", "error");
        });
});

// after a Send: every icon / row menu item of that reservation on the page gets the ✓ and the "Last sent" tooltip at once
// (the Schedule / list refresh that follows draws the same from the log)
function messageMarkSent(sent) {
    document.querySelectorAll('[data-wa-reservation="' + sent.reservation + '"]').forEach(function (icon) {
        icon.classList.add(icon.classList.contains("wa-menu-item") ? "wa-menu-item--sent" : "wa-btn--sent");
        icon.title = sent.title;
        var check = icon.querySelector(".wa-btn__check");
        if (check) check.hidden = false;
        var sub = icon.querySelector("[data-wa-sub]");
        if (sub) sub.textContent = sent.title.replace(/^Last sent: /, "Sent: ");
    });
}

// a popup page's Back button ([data-modal-back], 2026-11-12: the Cash In / Cash Out views): the previous popup page
document.addEventListener("click", function (e) {
    var back = e.target.closest && e.target.closest("#app-modal [data-modal-back]");
    if (!back) return;
    e.preventDefault();
    appModal.back();
});

// the popup's Back ([data-message-back], a link to the reservation view): the previous popup page when there is one (capture,
// before the [data-modal] link handler), else the link opens the reservation view
document.addEventListener("click", function (e) {
    var back = e.target.closest && e.target.closest("#app-modal [data-message-back]");
    if (!back || !appModal.stack.length || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    appModal.back();
}, true);

// Settings › WhatsApp Messages, a text's popup ([data-message-template-form]): the live preview of both texts with the account's
// newest subscription ([data-message-sample]; MessagingService::render() = the same rule: an unknown {name} stays), "Start
// from" ([data-message-start] + [data-message-starts] {key: {name, suggest_when, ar, en}}) fills both texts (+ the name when
// empty / still the previous ready text's, "Suggest when" when Never), a placeholder chip inserts {name} at the cursor of the text
// last used; the units (2026-10-31): a space's checkbox ticks / unticks all its units (checked = all, a dash = some), counts, and
// the units that already have another message with the chosen "Suggest when" ([data-message-taken] {unit id: {suggest_when:
// name}}) are marked (the save refuses them)
function messageJson(form, attribute) {
    var el = form.querySelector("[" + attribute + "]");
    try {
        return el ? JSON.parse(el.textContent) : {};
    } catch (e) {
        return {};
    }
}

function messagePreview(form) {
    var sample = messageJson(form, "data-message-sample");
    form.querySelectorAll("[data-message-body]").forEach(function (textarea) {
        var preview = form.querySelector('[data-message-preview="' + textarea.getAttribute("data-message-body") + '"]');
        if (!preview) return;
        var text = textarea.value;
        if (!text.trim() && textarea.getAttribute("data-message-body") === "en") {
            preview.textContent = "(empty: the Arabic text is sent)";
            preview.classList.add("is-empty");
            return;
        }
        preview.classList.remove("is-empty");
        preview.textContent = text.replace(/\{(\w+)\}/g, function (match, name) {
            return Object.prototype.hasOwnProperty.call(sample, name) ? sample[name] : match;
        });
    });
}

function messageStartFill(form) {
    var start = form.querySelector("[data-message-start]");
    if (!start || !start.value) return;
    var chosen = messageJson(form, "data-message-starts")[start.value];
    if (!chosen) return;
    ["ar", "en"].forEach(function (lang) {
        var textarea = form.querySelector('[data-message-body="' + lang + '"]');
        if (textarea) textarea.value = chosen[lang] || "";
    });
    var name = formField(form, "name");
    if (name && (!name.value.trim() || name.value === form.dataset.messageStartName)) name.value = chosen.name || "";
    form.dataset.messageStartName = chosen.name || "";
    var when = formField(form, "suggest_when");
    if (when && !when.value && chosen.suggest_when) {
        when.value = chosen.suggest_when;
        if (when.tomselect) when.tomselect.setValue(chosen.suggest_when, true);
    }
    messagePreview(form);
    messageUnits(form);
}

function messageUnits(form) {
    var box = form.querySelector("[data-message-units]");
    if (!box) return;
    var taken = messageJson(form, "data-message-taken");
    var when = formField(form, "suggest_when");
    var total = 0;
    box.querySelectorAll(".message-unit-space").forEach(function (space) {
        var units = space.querySelectorAll('input[name="units[]"]');
        var ticked = space.querySelectorAll('input[name="units[]"]:checked').length;
        var all = space.querySelector("[data-message-space]");
        all.checked = units.length > 0 && ticked === units.length;
        all.indeterminate = ticked > 0 && ticked < units.length;
        space.querySelector("[data-message-space-count]").textContent = ticked + " of " + units.length;
        total += ticked;
    });
    box.querySelectorAll("[data-message-unit]").forEach(function (unit) {
        var other = when && when.value && taken[unit.getAttribute("data-message-unit")] ? taken[unit.getAttribute("data-message-unit")][when.value] : null;
        var note = unit.querySelector("[data-message-taken-note]");
        unit.classList.toggle("is-taken", !!other);
        note.hidden = !other;
        note.textContent = other ? "· has \u201c" + other + "\u201d" : "";
    });
    var count = form.querySelector("[data-message-units-count]");
    if (count) count.textContent = total ? total + " chosen" : "none chosen: not sent yet";
}

document.addEventListener("input", function (e) {
    if (e.target.matches && e.target.matches("[data-message-body]") && e.target.form) messagePreview(e.target.form);
});

document.addEventListener("change", function (e) {
    var form = e.target.form;
    if (!form || !form.matches("[data-message-template-form]")) return;
    if (e.target.matches("[data-message-start]")) messageStartFill(form);
    if (e.target.matches("[data-message-space]")) {
        e.target.closest(".message-unit-space").querySelectorAll('input[name="units[]"]').forEach(function (unit) {
            unit.checked = e.target.checked;
        });
    }
    if (e.target.name === "suggest_when" || e.target.name === "units[]" || e.target.matches("[data-message-space]")) messageUnits(form);
});

document.addEventListener("focusin", function (e) {
    if (e.target.matches && e.target.matches("[data-message-body]") && e.target.form) e.target.form.dataset.messageLast = e.target.getAttribute("data-message-body");
});

document.addEventListener("click", function (e) {
    var chip = e.target.closest && e.target.closest("[data-message-placeholder]");
    if (!chip || !chip.form) return;
    var form = chip.form;
    var textarea = form.querySelector('[data-message-body="' + (form.dataset.messageLast || "ar") + '"]');
    if (!textarea) return;
    var insert = "{" + chip.getAttribute("data-message-placeholder") + "}";
    var from = textarea.selectionStart != null ? textarea.selectionStart : textarea.value.length;
    var to = textarea.selectionEnd != null ? textarea.selectionEnd : from;
    textarea.value = textarea.value.slice(0, from) + insert + textarea.value.slice(to);
    textarea.focus();
    textarea.setSelectionRange(from + insert.length, from + insert.length);
    messagePreview(form);
});

// Contract templates (ContractModule, 2026-10-31, docs/contracts-plan.md) --------------------------------------------------------
// Settings › Contracts, a template's page ([data-contract-template-form]): each textarea[data-contract-editor] becomes a TinyMCE
// 4.7.13 editor (local copy, public/assets/vendor/tinymce) limited to the tags / styles the server keeps
// (ContractService::ALLOWED_HTML / ALLOWED_CSS: what you see is what is saved); the page looks like the PDF (content_css =
// pdf.css, body class contract-body). A placeholder chip inserts {name} in the editor used last; "Preview with sample data"
// shows the text with the account's newest subscription ([data-contract-sample] {ar: {...}, en: {...}}; values escaped, an
// unknown {name} marked); the owner writes every text (no ready-made wording); the units: a space's checkbox ticks / unticks all its units, counts, the units of other templates
// ([data-contract-taken] {unit id: name}) marked (one template per unit: the save refuses them).
// 2026-12-03 (owner-defined layout): + h1, div, class (the server keeps only ContractLayout::CLASSES), img (only our uploads), the
// page break (<!-- pagebreak -->, pagebreak plugin)
var CONTRACT_ELEMENTS = "p[style|dir|class],br,strong/b,em/i,u,ol[style|dir],ul[style|dir],li[style|dir],h1[style|dir|class],h2[style|dir|class],h3[style|dir|class],h4[style|dir|class],"
    + "div[style|dir|class],table[style|dir|class],thead,tbody,tr[class],td[style|dir|class|colspan|rowspan],th[style|dir|class|colspan|rowspan],span[style|dir|class],"
    + "img[src|alt|width|height|class]";

function contractJson(form, attribute) {
    var el = form.querySelector("[" + attribute + "]");
    try {
        return el ? JSON.parse(el.textContent) : {};
    } catch (e) {
        return {};
    }
}

function contractEditors(form) {
    if (!window.tinymce) return;
    var config = form.querySelector("[data-contract-editor-base]");
    // the template page only: "Insert variable" / "Insert block" menus + image upload ([data-contract-menus], data-contract-image-url)
    var menus = form.querySelector("[data-contract-menus]") ? contractJson(form, "data-contract-menus") : null;
    var imageUrl = config && config.getAttribute("data-contract-image-url");
    var token = document.querySelector('meta[name="csrf-token"]');
    form.querySelectorAll("textarea[data-contract-editor]").forEach(function (textarea) {
        if (window.tinymce.get(textarea.id)) return;
        var rtl = textarea.getAttribute("dir") === "rtl";
        var lang = textarea.getAttribute("data-contract-editor") === "en" ? "en" : "ar";
        var small = textarea.hasAttribute("data-contract-editor-small");
        // the contract draft page (2026-12-04): {placeholders} shown as locked chips with this contract's values (contractChips())
        var live = textarea.hasAttribute("data-contract-live-editor");
        var blocks = menus ? ((menus.blocks || {})[lang] || {}) : {};
        window.tinymce.init({
            selector: "#" + textarea.id,
            base_url: config ? config.getAttribute("data-contract-editor-base") : undefined,
            suffix: ".min",
            theme: "modern",
            skin: "lightgray",
            menubar: false,
            branding: false,
            height: small ? 140 : 480,
            plugins: "advlist lists table directionality paste code searchreplace visualblocks fullscreen wordcount pagebreak" + (imageUrl ? " image" : ""),
            toolbar: (menus ? "contractvariable " + (Object.keys(blocks).length ? "contractblock " : "") + "| " : "")
                + "undo redo | formatselect | bold italic underline | alignright aligncenter alignleft alignjustify | bullist numlist | table"
                + (small ? "" : " pagebreak") + (imageUrl ? " image" : "") + " | rtl ltr | removeformat | searchreplace visualblocks code fullscreen",
            block_formats: "Paragraph=p;Title=h1;Clause title=h3;Heading=h2;Small heading=h4",
            directionality: rtl ? "rtl" : "ltr",
            forced_root_block: "p",
            entity_encoding: "raw",
            valid_elements: live ? CONTRACT_ELEMENTS.replace("span[style|dir|class]", "span[style|dir|class|data-var|contenteditable]") : CONTRACT_ELEMENTS,
            valid_styles: { "*": "text-align,direction" },
            // underline as <u> (the default is a span with text-decoration, a style the server removes)
            formats: { underline: { inline: "u", exact: true } },
            // pasted <div> blocks without a contract class become paragraphs (the server does the same)
            paste_preprocess: function (plugin, args) {
                if (/class="contract-/.test(args.content)) return;
                args.content = args.content.replace(/<div\b[^>]*>/gi, "<p>").replace(/<\/div\s*>/gi, "</p>");
            },
            pagebreak_separator: "<!-- pagebreak -->",
            pagebreak_split_block: true,
            // images: uploaded to our server, kept as "uploads/contract-images/…" (relative to the site, document_base_url)
            document_base_url: config ? config.getAttribute("data-contract-editor-root") : undefined,
            relative_urls: true,
            image_dimensions: true,
            image_description: true,
            automatic_uploads: true,
            images_upload_handler: imageUrl ? function (blobInfo, success, failure) {
                var data = new FormData();
                data.append("file", blobInfo.blob(), blobInfo.filename());
                fetch(imageUrl, { method: "POST", body: data, credentials: "same-origin",
                    headers: { "X-CSRF-TOKEN": token ? token.getAttribute("content") : "", Accept: "application/json" } })
                    .then(function (response) { return response.json().then(function (json) { return { ok: response.ok, json: json }; }); })
                    .then(function (answer) { answer.ok && answer.json.location ? success(answer.json.location) : failure((answer.json && answer.json.message) || "Upload failed"); })
                    .catch(function () { failure("Upload failed"); });
            } : undefined,
            table_advtab: false,
            table_cell_advtab: false,
            table_row_advtab: false,
            table_appearance_options: false,
            table_default_attributes: {},
            table_default_styles: {},
            content_css: config ? config.getAttribute("data-contract-editor-css") : undefined,
            // the editor looks like the PDF page (pdf.css contract-pdf; the blocks carry their own classes)
            body_class: "contract-pdf" + (rtl ? " contract-pdf--rtl" : ""),
            setup: function (editor) {
                if (menus) {
                    editor.addButton("contractvariable", {
                        type: "menubutton",
                        text: rtl ? "إدراج متغير" : "Insert variable",
                        menu: Object.keys(menus.placeholders || {}).map(function (group) {
                            return {
                                text: group,
                                menu: Object.keys(menus.placeholders[group]).map(function (name) {
                                    return { text: "{" + name + "} · " + menus.placeholders[group][name], onclick: function () {
                                        // never inside a chip: after it
                                        var chip = editor.dom.getParent(editor.selection.getNode(), "span[data-var]");
                                        if (chip) {
                                            editor.selection.select(chip);
                                            editor.selection.collapse(false);
                                        }
                                        editor.insertContent("{" + name + "}");
                                    } };
                                }),
                            };
                        }),
                    });
                    editor.addButton("contractblock", {
                        type: "menubutton",
                        text: rtl ? "إدراج قالب جاهز" : "Insert block",
                        menu: Object.keys(blocks).filter(function (key) { return !small || ["page_break", "clauses", "signatures", "annex_signatures"].indexOf(key) < 0; }).map(function (key) {
                            return { text: blocks[key][0], onclick: function () { editor.insertContent(blocks[key][1]); } };
                        }),
                    });
                }
                editor.on("focus", function () {
                    form.dataset.contractLast = textarea.id;
                });
                if (live) {
                    // shown: chips with values; saved (textarea, getContent): {placeholders} again
                    editor.on("BeforeSetContent", function (e) {
                        if (e.content) e.content = contractChips(form, lang, e.content);
                    });
                    editor.on("GetContent", function (e) {
                        if (e.content) e.content = contractUnchip(e.content);
                    });
                }
                editor.on("change keyup undo redo SetContent", function () {
                    editor.save();
                    contractPreview(form, textarea.name);
                });
            },
        });
    });
}

// Preview PDF (the template page, 2026-12-03): the form's current texts / logo settings (not saved) POSTed to a new tab, filled
// with the chosen contract's values or the sample ([data-contract-preview-pdf] = the route)
document.addEventListener("click", function (e) {
    var button = e.target.closest && e.target.closest("[data-contract-preview-pdf-lang]");
    if (!button) return;
    var box = button.closest("[data-contract-preview-pdf]");
    var form = button.form || button.closest("form");
    if (!box || !form) return;
    if (window.tinymce) window.tinymce.triggerSave();
    var post = document.createElement("form");
    post.method = "POST";
    post.action = box.getAttribute("data-contract-preview-pdf");
    post.target = "_blank";
    post.hidden = true;
    var add = function (name, value) {
        var input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value == null ? "" : value;
        post.appendChild(input);
    };
    var token = form.querySelector('input[name="_token"]');
    add("_token", token ? token.value : "");
    add("template_id", box.getAttribute("data-template-id") || "");
    add("lang", button.getAttribute("data-contract-preview-pdf-lang"));
    var contract = form.querySelector('[name="preview_contract_id"]');
    add("contract_id", contract ? contract.value : "");
    ["title_ar", "title_en", "body_ar", "body_en", "header_ar", "header_en", "footer_ar", "footer_en", "logo_mode", "logo_position", "logo_pages"].forEach(function (name) {
        var field = form.querySelector('[name="' + name + '"]');
        if (field) add(name, field.value);
    });
    document.body.appendChild(post);
    post.submit();
    post.remove();
});

// Contract draft page: the text's {placeholders} as locked chips holding this contract's values ([data-contract-sample] {ar, en},
// kept up to date by contractLive()); an empty value / unknown name = the {name} in grey
function contractChips(form, lang, html) {
    var values = contractJson(form, "data-contract-sample")[lang] || {};
    return html.replace(/\{(\w+)\}/g, function (match, name) {
        var known = Object.prototype.hasOwnProperty.call(values, name);
        var value = known ? String(values[name] == null ? "" : values[name]) : "";
        var state = !known ? " contract-var--unknown" : (value.trim() === "" ? " contract-var--empty" : "");
        return '<span class="contract-var' + state + '" contenteditable="false" data-var="' + name + '">' + (state ? match : contractEscape(value)) + "</span>";
    });
}

// a chip = its first text (the value) → {name}; anything else inside (e.g. typed into it) is kept after it
function contractUnchip(html) {
    if (html.indexOf("data-var") < 0) return html;
    var box = document.createElement("template");
    box.innerHTML = html;
    var chip;
    while ((chip = box.content.querySelector("span[data-var]"))) {
        var piece = document.createDocumentFragment();
        piece.appendChild(document.createTextNode("{" + chip.getAttribute("data-var") + "}"));
        Array.prototype.slice.call(chip.childNodes, chip.firstChild && chip.firstChild.nodeType === 3 ? 1 : 0).forEach(function (node) {
            piece.appendChild(node);
        });
        chip.parentNode.replaceChild(piece, chip);
    }
    return box.innerHTML;
}

// the chips of the open editors take the new values (no new undo step, the cursor stays)
function contractChipsRefresh(form) {
    if (!window.tinymce) return;
    var values = contractJson(form, "data-contract-sample");
    form.querySelectorAll("textarea[data-contract-live-editor]").forEach(function (textarea) {
        var editor = window.tinymce.get(textarea.id);
        if (!editor || !editor.initialized) return;
        var own = values[textarea.getAttribute("data-contract-editor")] || {};
        editor.dom.select("span[data-var]").forEach(function (span) {
            var name = span.getAttribute("data-var");
            var known = Object.prototype.hasOwnProperty.call(own, name);
            var value = known ? String(own[name] == null ? "" : own[name]) : "";
            var empty = !known || value.trim() === "";
            span.textContent = empty ? "{" + name + "}" : value;
            span.className = "contract-var" + (!known ? " contract-var--unknown" : (empty ? " contract-var--empty" : ""));
        });
    });
}

// Contract draft page ([data-contract-live] = {area}.contracts.values): every change of a field (debounced) sends the page's inputs
// (not saved) → ContractService::liveValues() → the chips' values; the standalone New page: a template picked = its text loaded
// into the editors (unless the text was already changed there); {error} = shown above the editors, the values kept
function contractLive(form) {
    var config = form.querySelector("[data-contract-live]");
    if (!config || form.dataset.contractLiveOn) return;
    form.dataset.contractLiveOn = "1";
    var url = config.getAttribute("data-contract-live");
    var errorBox = form.querySelector("[data-contract-live-error]");
    var token = document.querySelector('meta[name="csrf-token"]');
    var loaded = {};
    var timer = null;
    var seq = 0;
    var send = function (withTexts) {
        var data = new FormData(form);
        ["_method", "body_ar", "body_en"].forEach(function (name) { data.delete(name); });
        if (config.getAttribute("data-contract-id")) data.set("contract_id", config.getAttribute("data-contract-id"));
        if (withTexts) data.set("with_texts", "1");
        var mine = ++seq;
        fetch(url, { method: "POST", body: data, credentials: "same-origin",
            headers: { Accept: "application/json", "X-CSRF-TOKEN": token ? token.getAttribute("content") : "" } })
            .then(function (response) { return response.json(); })
            .then(function (json) {
                if (mine !== seq) return;
                if (errorBox) {
                    errorBox.textContent = json.error || "";
                    errorBox.hidden = !json.error;
                }
                if (!json.values) return;
                var sample = form.querySelector("[data-contract-sample]");
                if (sample) sample.textContent = JSON.stringify(json.values);
                if (json.texts) delete form.dataset.contractNeedTexts;
                if (json.texts && window.tinymce) {
                    form.querySelectorAll("textarea[data-contract-live-editor]").forEach(function (textarea) {
                        var lang = textarea.getAttribute("data-contract-editor");
                        var editor = window.tinymce.get(textarea.id);
                        if (!editor) return;
                        // replaced only while the text is empty or still the template's loaded before
                        var now = editor.getContent();
                        if (now.trim() !== "" && now !== loaded[lang]) return;
                        editor.setContent(json.texts[lang] || "");
                        loaded[lang] = editor.getContent();
                        editor.save();
                    });
                }
                contractChipsRefresh(form);
            })
            .catch(function () {});
    };
    var schedule = function (e) {
        var target = e.target;
        if (!target || !target.name || target.matches("textarea[data-contract-editor]")) return;
        var withTexts = target.name === "contract_template_id";
        if (withTexts) {
            var name = form.querySelector("[data-contract-template-name]");
            if (name && target.selectedIndex >= 0) name.textContent = target.value ? target.options[target.selectedIndex].text : "";
        }
        clearTimeout(timer);
        timer = setTimeout(function () { send(withTexts || form.dataset.contractNeedTexts === "1"); }, withTexts ? 50 : 450);
        if (withTexts) form.dataset.contractNeedTexts = "1";
    };
    form.addEventListener("input", schedule);
    form.addEventListener("change", schedule);
    // the New page of a standalone draft: no text yet → loaded once a template + place are chosen
    var template = form.querySelector('[name="contract_template_id"]');
    var empty = !form.querySelector("textarea[data-contract-live-editor]") || !form.querySelector("textarea[data-contract-live-editor]").value.trim();
    if (template && empty) form.dataset.contractNeedTexts = "1";
}

function contractEscape(text) {
    var el = document.createElement("div");
    el.textContent = text == null ? "" : String(text);
    return el.innerHTML;
}

// the preview of one text ([data-contract-preview="<field>"], when open): the editor's HTML with the sample values
function contractPreview(form, field) {
    var box = form.querySelector('[data-contract-preview="' + field + '"]');
    if (!box || box.hidden) return;
    var editor = window.tinymce ? window.tinymce.get("field-" + field) : null;
    var html = editor ? editor.getContent() : (formField(form, field) || {}).value || "";
    if (!html.trim()) {
        box.innerHTML = '<p class="contract-preview__empty">(empty)</p>';
        return;
    }
    var sample = contractJson(form, "data-contract-sample")[field.slice(-2)] || {};
    box.innerHTML = html.replace(/\{(\w+)\}/g, function (match, name) {
        if (!Object.prototype.hasOwnProperty.call(sample, name)) return '<span class="contract-unknown" title="Unknown placeholder or no sample value">' + match + "</span>";
        return sample[name] === "" ? '<span class="contract-blank" title="Empty for this sample">' + match + "</span>" : contractEscape(sample[name]);
    });
}

function contractUnits(form) {
    var box = form.querySelector("[data-contract-units]");
    if (!box) return;
    // {contract: {...}, renewal: {...}}: the units of the other templates of the chosen type
    var takenAll = contractJson(form, "data-contract-taken");
    var kindEl = form.querySelector("[data-contract-kind]");
    var taken = takenAll[(kindEl && kindEl.value) || "contract"] || {};
    var total = 0;
    box.querySelectorAll(".message-unit-space").forEach(function (space) {
        var units = space.querySelectorAll('input[name="units[]"]');
        var ticked = space.querySelectorAll('input[name="units[]"]:checked').length;
        var all = space.querySelector("[data-contract-space]");
        all.checked = units.length > 0 && ticked === units.length;
        all.indeterminate = ticked > 0 && ticked < units.length;
        space.querySelector("[data-contract-space-count]").textContent = ticked + " of " + units.length;
        total += ticked;
    });
    box.querySelectorAll("[data-contract-unit]").forEach(function (unit) {
        var other = taken[unit.getAttribute("data-contract-unit")] || null;
        var note = unit.querySelector("[data-contract-taken-note]");
        unit.classList.toggle("is-taken", !!other);
        note.hidden = !other;
        note.textContent = other ? "· has “" + other + "”" : "";
    });
    var count = form.querySelector("[data-contract-units-count]");
    if (count) count.textContent = total ? total + " chosen" : "none chosen: not used yet";
}

document.addEventListener("change", function (e) {
    var form = e.target.form;
    if (!form || !form.matches("[data-contract-template-form]")) return;
    if (e.target.matches("[data-contract-space]")) {
        e.target.closest(".message-unit-space").querySelectorAll('input[name="units[]"]').forEach(function (unit) {
            unit.checked = e.target.checked;
        });
    }
    if (e.target.name === "units[]" || e.target.matches("[data-contract-space], [data-contract-kind]")) contractUnits(form);
});

document.addEventListener("click", function (e) {
    var chip = e.target.closest && e.target.closest("[data-contract-placeholder]");
    if (chip && chip.form && window.tinymce) {
        var form = chip.form;
        var first = form.querySelector("textarea[data-contract-editor]");
        var editor = window.tinymce.get(form.dataset.contractLast || (first && first.id));
        if (editor) {
            editor.focus();
            editor.insertContent("{" + chip.getAttribute("data-contract-placeholder") + "}");
        }
        return;
    }
    var toggle = e.target.closest && e.target.closest("[data-contract-preview-toggle]");
    if (toggle && toggle.form) {
        var field = toggle.getAttribute("data-contract-preview-toggle");
        var box = toggle.form.querySelector('[data-contract-preview="' + field + '"]');
        box.hidden = !box.hidden;
        toggle.classList.toggle("is-open", !box.hidden);
        contractPreview(toggle.form, field);
    }
});

// A contract draft ([data-contract-form], ContractModule Phase 2): the end follows the start + term (start + N months − 1 day,
// the server's ContractService::termEnd(); no term = the reservation's last day [data-reservation-end]); it can still be typed
function contractTermEnd(form) {
    var start = form.querySelector("[data-contract-term-start]");
    var months = form.querySelector("[data-contract-term-months]");
    var end = form.querySelector("[data-contract-term-end]");
    if (!start || !end || !/^\d{4}-\d{2}-\d{2}$/.test(start.value)) return;
    var count = parseInt(months && months.value, 10);
    contractTermDefaults(form, count);
    // no term, or the subscription's own term from its own start = its last day
    if (!count || (String(count) === end.getAttribute("data-reservation-months") && start.value === end.getAttribute("data-reservation-start"))) {
        end.value = end.getAttribute("data-reservation-end") || end.value;
        return;
    }
    var parts = start.value.split("-").map(Number);
    // months added without overflow (31-01 + 1 month = 28/29-02), then one day back
    var target = new Date(Date.UTC(parts[0], parts[1] - 1 + count, 1));
    var lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(parts[2], lastDay));
    target.setUTCDate(target.getUTCDate() - 1);
    end.value = target.toISOString().slice(0, 10);
}

// the duration in words + the contract value follow the term while not typed in (ContractService::term() / termAmount(): the
// reservation's price ÷ its own months × the term)
function contractTermDefaults(form, count) {
    var duration = form.querySelector("[data-contract-duration]");
    if (duration && !duration.dataset.touched) {
        // the same words as ContractService::term(); no term = the reservation's own (from its plan)
        var years = count && count % 12 === 0 ? count / 12 : 0;
        duration.value = !count ? (duration.dataset.reservationDuration || duration.value)
            : years === 1 ? "سنة ميلادية" : years === 2 ? "سنتان ميلاديتان" : years ? years + (years <= 10 ? " سنوات ميلادية" : " سنة ميلادية")
            : count === 1 ? "شهر" : count === 2 ? "شهران" : count <= 10 ? count + " أشهر" : count + " شهرًا";
    }
    var value = form.querySelector("[data-contract-value]");
    if (value && !value.dataset.touched) {
        var price = parseFloat(value.getAttribute("data-price")) || 0;
        var own = parseInt(value.getAttribute("data-reservation-months"), 10);
        var amount = count && own ? price * count / own : price;
        value.value = (Math.round(amount * 100) / 100).toFixed(2);
    }
}

document.addEventListener("change", function (e) {
    var form = e.target.form;
    if (!form || !form.matches("[data-contract-form]")) return;
    if (e.target.matches("[data-contract-term-start], [data-contract-term-months]")) contractTermEnd(form);
});

document.addEventListener("input", function (e) {
    if (e.target.matches && e.target.matches("[data-contract-duration], [data-contract-value]")) e.target.dataset.touched = "1";
});

// the standalone draft contract (user 2026-12-03): بداية / نهاية العقد = the reservation's Start / End Date, "مدة العقد" = the plan's lease
// period in Arabic (ContractService::durationText()), "قيمة العقد" = the Net Amount (before tax) — while not typed in; after every change
// of the reservation fields (a tick later: reservationCalculate() has set the net)
function contractDurationText(form) {
    var plan = formField(form, "plan_id");
    var option = plan && plan.selectedOptions[0];
    var lease = option ? option.dataset.leasePeriod : "";
    var startEl = formField(form, "start_at");
    var endEl = formField(form, "end_at");
    if (!lease || !startEl || !endEl || !/^\d{4}-\d{2}-\d{2}$/.test(startEl.value) || !/^\d{4}-\d{2}-\d{2}$/.test(endEl.value)) return "";
    var days = Math.round((Date.parse(endEl.value) - Date.parse(startEl.value)) / 86400000) + 1;
    if (days < 1) return "";
    var words = function (count, w) {
        return count === 1 ? w[0] : count === 2 ? w[1] : count <= 10 ? count + " " + w[2] : count + " " + w[3];
    };
    if (lease === "month" || lease === "year") {
        var months = lease === "year" ? Math.max(1, Math.round(days / 365)) * 12 : Math.max(1, Math.round(days / 30.4));
        var years = months % 12 === 0 ? months / 12 : 0;
        return years === 1 ? "سنة ميلادية" : years === 2 ? "سنتان ميلاديتان" : years ? years + (years <= 10 ? " سنوات ميلادية" : " سنة ميلادية")
            : words(months, ["شهر", "شهران", "أشهر", "شهرًا"]);
    }
    if (lease === "day") return words(days, ["يوم", "يومان", "أيام", "يومًا"]);
    var time = function (name) {
        var field = formField(form, name);
        return field && /^\d{2}:\d{2}/.test(field.value) ? field.value.slice(0, 5) : "00:00";
    };
    var hours = (Date.parse(endEl.value + "T" + time("end_time") + "Z") - Date.parse(startEl.value + "T" + time("start_time") + "Z")) / 3600000;
    var count = Math.max(1, Math.round(hours / (lease === "week" ? 168 : 1)));
    return lease === "week" ? words(count, ["أسبوع", "أسبوعان", "أسابيع", "أسبوعًا"]) : words(count, ["ساعة", "ساعتان", "ساعات", "ساعة"]);
}

function contractStandaloneTerm(form) {
    if (!form.querySelector("[data-contract-standalone-term]")) return;
    var shown = function (name) {
        var field = formField(form, name);
        return field && /^\d{4}-\d{2}-\d{2}$/.test(field.value) ? field.value.split("-").reverse().join("-") : "-";
    };
    form.querySelector("[data-contract-start-view]").textContent = shown("start_at");
    form.querySelector("[data-contract-end-view]").textContent = shown("end_at");
    var duration = form.querySelector("[data-contract-duration]");
    var text = contractDurationText(form);
    if (duration && !duration.dataset.touched && text) duration.value = text;
    var value = form.querySelector("[data-contract-value]");
    var net = form.querySelector("[data-net]");
    if (value && !value.dataset.touched && net && net.value !== "") value.value = (Math.round((Number(net.value) || 0) * 100) / 100).toFixed(2);
}

["input", "change"].forEach(function (type) {
    document.addEventListener(type, function (e) {
        var form = e.target.form;
        if (!form || !form.matches("[data-contract-form]") || e.target.matches("[data-contract-duration], [data-contract-value]")) return;
        setTimeout(function () { contractStandaloneTerm(form); }, 0);
    });
});

// ------------------------------------------------------------------
// HR (HrModule, docs/hr-plan.md H1): the Staff list notice "Documents: 2 expired · 1 expire soon · 4 missing" — a click picks
// that value in the list's Documents filter (the list reloads by its own change handler)
// ------------------------------------------------------------------
document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("[data-staff-alert]");
    if (!link) return;
    var select = document.querySelector('#staff-filters [name="documents"]');
    if (!select) return;
    select.value = link.dataset.staffAlert;
    select.dispatchEvent(new Event("change", { bubbles: true }));
});

// ------------------------------------------------------------------
// Give Advance popup (HR H4): a yellow warning (never a block) while this advance's installments + the person's open advances
// go above the Payroll Settings % of the salary in a month — the same rule as AdvanceService::overLimit() (installment = amount ÷
// months rounded UP to the cent, the last month takes the rest). form[data-advance-form]: data-salary, data-warn-percent,
// data-month-totals ({"Y-m-01": installments}); [data-advance-warning] = the box.
function advanceWarn(form) {
    var box = form.querySelector("[data-advance-warning]");
    if (!box) return;
    var amount = parseFloat((form.querySelector('[name="amount"]') || {}).value) || 0;
    var count = parseInt((form.querySelector('[name="installments"]') || {}).value, 10) || 0;
    var first = (form.querySelector('[name="first_period"]') || {}).value || "";
    var salary = parseFloat(form.dataset.salary) || 0;
    var percent = parseFloat(form.dataset.warnPercent) || 50;
    var totals = {};
    try { totals = JSON.parse(form.dataset.monthTotals || "{}") || {}; } catch (err) { totals = {}; }
    var lines = [];
    if (amount > 0 && count > 0 && /^\d{4}-\d{2}-01$/.test(first)) {
        var installment = Math.ceil(Math.round(amount * 100) / count) / 100;
        var left = amount, year = +first.slice(0, 4), month = +first.slice(5, 7) - 1;
        var plan = {};
        for (var i = 0; left > 0.004 && i < 60; i++) {
            var planned = Math.min(installment, left);
            left = Math.round((left - planned) * 100) / 100;
            var d = new Date(Date.UTC(year, month + i, 1));
            plan[d.toISOString().slice(0, 10)] = planned;
        }
        Object.keys(totals).forEach(function (key) { if (!(key in plan)) plan[key] = 0; });
        var money = function (n) { return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
        var label = function (key) { return new Date(key + "T00:00:00Z").toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }); };
        if (!salary) {
            lines.push("No salary to compare the installments with.");
        } else {
            Object.keys(plan).sort().forEach(function (key) {
                var total = Math.round(((totals[key] || 0) + plan[key]) * 100) / 100;
                var share = total / salary * 100;
                if (plan[key] > 0 && share > percent + 0.001) {
                    var shown = Math.round(share) > percent ? String(Math.round(share)) : share.toFixed(1);
                    lines.push(label(key) + ": installments " + money(total) + " = " + shown + "% of the salary " + money(salary) + " (warn above " + percent + "%).");
                }
            });
        }
    }
    box.innerHTML = "";
    lines.slice(0, 6).forEach(function (line) {
        var div = document.createElement("div");
        div.textContent = line;
        box.appendChild(div);
    });
    if (lines.length > 6) {
        var more = document.createElement("div");
        more.textContent = "… and " + (lines.length - 6) + " more month(s).";
        box.appendChild(more);
    }
    box.hidden = !lines.length;
}

document.addEventListener("input", function (e) {
    var form = e.target.form;
    if (form && form.matches("[data-advance-form]")) advanceWarn(form);
});

document.addEventListener("change", function (e) {
    var form = e.target.form;
    if (!form || !form.matches("[data-advance-form]")) return;
    if (e.target.name === "first_period") form.dataset.firstTouched = "1";
    if (e.target.name === "given_on") advanceFirstPeriod(form);
    advanceWarn(form);
});

// Give / Edit Advance: the First Deduction Month follows Date Given = its month, the next one when that month's payroll is locked
// (data-locked-months, the same rule as AdvanceService::defaultFirstPeriod()). Give: until the month is picked by hand; Edit: only
// when the month would fall before the month given. [data-first-period-note] says why a locked month was skipped.
function advanceFirstPeriod(form) {
    var given = (form.querySelector('[name="given_on"]') || {}).value || "";
    var select = form.querySelector('[name="first_period"]');
    var note = form.querySelector("[data-first-period-note]");
    if (!select || !/^\d{4}-\d{2}-\d{2}$/.test(given)) return;
    var start = given.slice(0, 8) + "01";
    var edit = form.matches("[data-advance-edit]");
    if (edit ? select.value >= start : form.dataset.firstTouched) return;
    var locked = [];
    try { locked = JSON.parse(form.dataset.lockedMonths || "[]") || []; } catch (err) { locked = []; }
    var label = function (key) { return new Date(key + "T00:00:00Z").toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }); };
    var month = start;
    for (var i = 0; locked.indexOf(month) !== -1 && i < 120; i++) {
        var d = new Date(month + "T00:00:00Z");
        d.setUTCMonth(d.getUTCMonth() + 1);
        month = d.toISOString().slice(0, 10);
    }
    if (!select.querySelector('option[value="' + month + '"]')) {
        var option = new Option(label(month), month);
        var after = Array.prototype.find.call(select.options, function (o) { return o.value > month; });
        select.insertBefore(option, after || null);
    }
    select.value = month;
    if (note) {
        note.textContent = month !== start ? "The payroll of " + label(start) + " is already locked, so the first deduction is " + label(month) + "." : "";
        note.hidden = month === start;
    }
}

// ------------------------------------------------------------------
// Add Leave popup (HR H3): From / To / Days follow each other — From changed → To = From + the days (kept); To changed → Days =
// the calendar days From → To (To before From → From = To); Days changed → To = From + the days (1.5 = 2 calendar days).
// The server checks the same rule (LeaveService::create(): days ≤ the calendar days, half-day steps).
function leaveDates(form, changed) {
    var from = form.querySelector('[name="from_date"]'), to = form.querySelector('[name="to_date"]'), days = form.querySelector('[name="days"]');
    if (!from || !to || !days || !/^\d{4}-\d{2}-\d{2}$/.test(from.value)) return;
    var parse = function (value) { return new Date(value + "T00:00:00Z"); };
    var iso = function (date) { return date.toISOString().slice(0, 10); };
    var addDays = function (value, n) { var d = parse(value); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
    var span = function () { return Math.round((parse(to.value) - parse(from.value)) / 86400000) + 1; };
    var count = parseFloat(days.value);
    if (changed === "to_date" && /^\d{4}-\d{2}-\d{2}$/.test(to.value)) {
        if (to.value < from.value) from.value = to.value;
        days.value = span();
    } else if ((changed === "from_date" || changed === "days") && count > 0) {
        to.value = addDays(from.value, Math.ceil(count) - 1);
    } else if (!to.value || to.value < from.value) {
        to.value = from.value;
        days.value = span();
    }
}

document.addEventListener("change", function (e) {
    var form = e.target.form;
    if (form && form.matches("[data-leave-form]") && ["from_date", "to_date", "days"].indexOf(e.target.name) >= 0) leaveDates(form, e.target.name);
});

document.addEventListener("input", function (e) {
    var form = e.target.form;
    if (form && form.matches("[data-leave-form]") && e.target.name === "days") leaveDates(form, "days");
});

// ------------------------------------------------------------------
// Report exports (ReportModule, 2026-11-06): a[data-export="#filters-form"] opens its href with the form's current filters
// (named fields; a checkbox only while ticked; the search box as "search")
// ------------------------------------------------------------------
document.addEventListener("click", function (e) {
    var link = e.target.closest("a[data-export]");
    if (!link) return;
    var form = document.querySelector(link.dataset.export);
    if (!form) return;
    e.preventDefault();
    var params = new URLSearchParams();
    Array.prototype.forEach.call(form.elements, function (el) {
        if (!el.name || ["submit", "reset", "button"].indexOf(el.type) >= 0) return;
        if (el.type === "checkbox" && !el.checked) return;
        if (el.value.trim() !== "") params.append(el.name, el.value.trim());
    });
    var url = link.getAttribute("href");
    url += (url.indexOf("?") >= 0 ? "&" : "?") + params.toString();
    // data-export-blank: a new tab (a PDF)
    if (link.hasAttribute("data-export-blank")) window.open(url, "_blank", "noopener");
    else window.location.href = url;
});

// ------------------------------------------------------------------
// Member statement (ReportModule report 2, 2026-11-06): form[data-member-statement] — on every change the statement html comes
// from data-url (json html) into [data-statement-body]; the PDF / Excel links show once a member is chosen; Clear empties all
// (no DataTables here: the Clear button is enabled while something is chosen)
// ------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", function () {
    var form = document.querySelector("form[data-member-statement]");
    if (!form) return;
    var body = document.querySelector("[data-statement-body]");
    var clear = form.querySelector("[data-clear-button]");
    var member = form.querySelector('[name="member_id"]');
    var token = 0;
    function params() {
        var values = new URLSearchParams();
        Array.prototype.forEach.call(form.elements, function (el) {
            if (!el.name || ["submit", "reset", "button"].indexOf(el.type) >= 0) return;
            if (el.type === "checkbox" && !el.checked) return;
            if (el.value.trim() !== "") values.append(el.name, el.value.trim());
        });
        return values;
    }
    function load() {
        var values = params();
        var chosen = !!member.value;
        document.querySelectorAll("[data-statement-export]").forEach(function (link) { link.hidden = !chosen; });
        if (clear) clear.disabled = values.toString() === "";
        var mine = ++token;
        body.classList.add("is-loading");
        fetch(form.dataset.url + "?" + values.toString(), { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
            .then(function (response) {
                if (!response.ok) throw response;
                return response.json();
            })
            .then(function (json) {
                if (mine !== token) return;
                body.innerHTML = json.html;
                createIcons({ icons: window.icons, "stroke-width": 1.5, nameAttr: "data-lucide" });
            })
            .catch(function () {
                if (mine === token) body.innerHTML = '<div class="box p-5 text-danger">Could not load the statement, please try again.</div>';
            })
            .finally(function () {
                if (mine === token) body.classList.remove("is-loading");
            });
    }
    form.addEventListener("change", load);
    form.addEventListener("submit", function (e) { e.preventDefault(); load(); });
    form.addEventListener("reset", function () {
        setTimeout(function () {
            form.querySelectorAll("input[type=hidden]").forEach(function (input) { input.value = ""; });
            if (member.tomselect) member.tomselect.clear(true);
            load();
        });
    });
    if (member.value) load();
    else if (clear) clear.disabled = true;
});

// ------------------------------------------------------------------
// Report view buttons (ReportModule, 2026-11-07, Expenses: By Category | Details): [data-report-view="x"] shows
// [data-report-panel="x"] and hides the others (client side: every panel's table follows the same filters)
// ------------------------------------------------------------------
document.addEventListener("click", function (e) {
    var button = e.target.closest && e.target.closest("[data-report-view]");
    if (!button) return;
    var group = button.parentElement;
    group.querySelectorAll("[data-report-view]").forEach(function (other) { other.classList.toggle("active", other === button); });
    document.querySelectorAll("[data-report-panel]").forEach(function (panel) {
        panel.hidden = panel.dataset.reportPanel !== button.dataset.reportView;
    });
    // fields of one tab only (Members › Inactive): [data-tab-only="<data-report-tab>"]
    if (button.dataset.reportTab) document.querySelectorAll("[data-tab-only]").forEach(function (field) {
        field.hidden = field.dataset.tabOnly !== button.dataset.reportTab;
    });
    // DataTables sizes its columns again on a resize (a table drawn while hidden)
    window.dispatchEvent(new Event("resize"));
});

// ------------------------------------------------------------------
// Report drill-down (ReportModule, 2026-11-07)
//  - tr.report-click: a click anywhere on the row (not on a link / button) = its a[data-modal] (keeps the popup back history), else
//    its data-open-url in the popup (Expenses › Details → the Cash Out, Income rows → their payments), or its data-open-page in
//    a new tab (Members → the member statement)
//  - tr[data-drill-category] (Expenses › By Category): Details of that block + category with the same dates / filters, and a
//    "← Back to categories" link [data-report-back] that puts the previous category / kind back
// ------------------------------------------------------------------
document.addEventListener("click", function (e) {
    var row = e.target.closest && e.target.closest("tr.report-click");
    if (!row || e.target.closest("a, button, input, select, label")) return;
    if (row.hasAttribute("data-drill-category")) return reportDrill(row);
    var link = row.querySelector("a[data-modal]");
    if (link) link.click();
    else if (row.dataset.openUrl) appModal.open(row.dataset.openUrl);
    // a full page in a new tab (Members report → the member statement)
    else if (row.dataset.openPage) window.open(row.dataset.openPage, "_blank", "noopener");
});
function reportShowView(name) {
    var button = document.querySelector('[data-report-view="' + name + '"]');
    if (button) button.click();
}
function reportDrill(row) {
    var form = document.querySelector(row.closest("table").dataset.filters);
    if (!form) return;
    var category = form.querySelector('[name="category_id"]');
    var kind = form.querySelector('[name="kind"]');
    var back = document.querySelector("[data-report-back]");
    // the first drill remembers what was chosen before (Back restores it)
    if (back.hidden) back._previous = { category: category.value, kind: kind.value };
    category.value = row.dataset.drillCategory;
    kind.value = row.dataset.drillKind;
    back.querySelector("[data-report-back-label]").textContent = row.dataset.drillLabel;
    back.hidden = false;
    form.dispatchEvent(new Event("change", { bubbles: true }));
    reportShowView("details");
}
document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("[data-report-back] a");
    if (!link) return;
    e.preventDefault();
    var back = link.closest("[data-report-back]");
    var form = document.querySelector(back.dataset.reportBack);
    var previous = back._previous || { category: "", kind: "" };
    form.querySelector('[name="category_id"]').value = previous.category;
    form.querySelector('[name="kind"]').value = previous.kind;
    back.hidden = true;
    form.dispatchEvent(new Event("change", { bubbles: true }));
    reportShowView("categories");
});
// Clear / the By Category button: no drill-down any more
document.addEventListener("reset", function (e) {
    var back = document.querySelector("[data-report-back]");
    if (back && e.target.matches(back.dataset.reportBack)) back.hidden = true;
}, true);

// ------------------------------------------------------------------
// Period picker (ReportModule Report.partials.period-picker, 2026-11-12): a value from the URL (data-initial, a link from the
// Financial Dashboard) on the live report forms (datatables.js does it on the list pages); its show-if fields follow it, also after
// Clear. Registered before "Live report" so its first load reads these values.
// ------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("form[data-report-live] [data-period-picker]").forEach(function (picker) {
        picker.querySelectorAll("[data-initial]").forEach(function (el) { el.value = el.dataset.initial; });
        applyConditions(picker.closest("form"));
    });
});
document.addEventListener("reset", function (e) {
    var form = e.target;
    if (form.querySelector && form.querySelector("[data-period-picker]")) setTimeout(function () { applyConditions(form); });
});

// ------------------------------------------------------------------
// Live report (ReportModule, 2026-11-07, Occupancy): form[data-report-live] — on every change (and on page load) its data-url
// (json html) goes into data-target; Clear empties the filters (the date field goes back to its starting range) and reloads
// ------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("form[data-report-live]").forEach(function (form) {
        var body = document.querySelector(form.dataset.target);
        var clear = form.querySelector("[data-clear-button]");
        var token = 0;
        function params() {
            var values = new URLSearchParams();
            Array.prototype.forEach.call(form.elements, function (el) {
                if (!el.name || ["submit", "reset", "button"].indexOf(el.type) >= 0) return;
                if (el.type === "checkbox" && !el.checked) return;
                if (el.value.trim() !== "") values.append(el.name, el.value.trim());
            });
            return values;
        }
        function chosen() {
            // a filter other than the starting dates
            var box = form.querySelector("[data-date-range]");
            var values = params();
            var dates = (values.get("date_from") || "") + "," + (values.get("date_to") || "");
            values.delete("date_from");
            values.delete("date_to");
            // a view choice (data-filter-keep) is not a filter
            form.querySelectorAll("[data-filter-keep]").forEach(function (el) { values.delete(el.name); });
            return values.toString() !== "" || (box && box.dataset.dateInitial && dates !== "," && dates !== box.dataset.dateInitial);
        }
        function load() {
            if (clear) clear.disabled = !chosen();
            var mine = ++token;
            body.classList.add("is-loading");
            fetch(form.dataset.url + "?" + params().toString(), { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" } })
                .then(function (response) {
                    if (!response.ok) throw response;
                    return response.json();
                })
                .then(function (json) {
                    if (mine !== token) return;
                    body.innerHTML = json.html;
                    createIcons({ icons: window.icons, "stroke-width": 1.5, nameAttr: "data-lucide" });
                    // the new content is in (the Financial Dashboard draws its charts)
                    body.dispatchEvent(new CustomEvent("report:loaded", { bubbles: true }));
                })
                .catch(function () {
                    if (mine === token) body.innerHTML = '<div class="box p-5 text-danger">Could not load the report, please try again.</div>';
                })
                .finally(function () {
                    if (mine === token) body.classList.remove("is-loading");
                });
        }
        // the list page (input[data-live-page-input], the Upcoming renewals page, 2026-12-14): a filter change goes back to page 1,
        // the Prev / Next buttons in the content ([data-live-page]) load that page
        var pageInput = form.querySelector("[data-live-page-input]");
        form.addEventListener("change", function () {
            if (pageInput) pageInput.value = "";
            load();
        });
        if (pageInput) {
            body.addEventListener("click", function (e) {
                var button = e.target.closest && e.target.closest("[data-live-page]");
                if (!button || button.disabled) return;
                pageInput.value = button.dataset.livePage;
                load();
                body.scrollIntoView({ behavior: "smooth", block: "start" });
            });
        }
        form.addEventListener("submit", function (e) { e.preventDefault(); load(); });
        form.addEventListener("reset", function () {
            if (pageInput) pageInput.value = "";
            // after custom.js puts the starting dates back (date field reset handler, also a timeout)
            setTimeout(function () { setTimeout(load); });
        });
        // a value from the URL (data-initial, e.g. ?subscription_type_id= from the Schedule's "View all"): set before the first
        // load; Clear empties it (2026-12-14)
        form.querySelectorAll("[data-initial]").forEach(function (el) { el.value = el.dataset.initial; });
        if (form.querySelector("select[data-filter-parents]")) filterChain(form);
        load();
    });
});

// ------------------------------------------------------------------
// Financial Dashboard (ReportModule, 2026-11-12): after each "Live report" load, the charts from [data-dash-data] on
// canvas[data-dash-chart] — Chart.js 4.5.1 (the template's local vendors/chartjs.js, pushed by the page only).
// Colours: the categorical order of the validated palette (blue, orange, aqua, yellow, magenta, green, violet, red), "Other" /
// the comparison = grey; one y axis per chart.
// ------------------------------------------------------------------
var dashCharts = [];
var DASH_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"];
var DASH_GREY = "#a3a3a3";
function dashMoney(value) {
    return Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function dashCanvas(root, key) {
    return root.querySelector('canvas[data-dash-chart="' + key + '"]');
}
function dashDraw(root) {
    var holder = root.querySelector("[data-dash-data]");
    dashCharts.forEach(function (chart) { chart.destroy(); });
    dashCharts = [];
    if (!holder || !window.Chart) return;
    var data = JSON.parse(holder.textContent);
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.color = "#64748b";
    var grid = { color: "rgba(100, 116, 139, 0.12)" };
    // tooltip: "label: 1,234.00" (axis = the value axis: y for upright bars / lines, x for side bars)
    var moneyTip = function (axis) {
        return { callbacks: { label: function (c) { return " " + c.dataset.label + ": " + dashMoney(c.parsed[axis]); } } };
    };
    var add = function (key, config) {
        var canvas = dashCanvas(root, key);
        if (canvas) dashCharts.push(new Chart(canvas, config));
    };

    // income / expenses bars + the net profit line per sub-period
    add("trend", {
        data: {
            labels: data.trend.labels,
            datasets: [
                { type: "line", label: "Net profit", data: data.trend.net, borderColor: "#334155", backgroundColor: "#334155", borderWidth: 2, pointRadius: 3, pointHoverRadius: 5, tension: 0.25, order: 0 },
                { type: "bar", label: "Income", data: data.trend.income, backgroundColor: DASH_COLORS[0], borderRadius: 4, order: 1 },
                { type: "bar", label: "Expenses", data: data.trend.expenses, backgroundColor: DASH_COLORS[1], borderRadius: 4, order: 1 },
            ],
        },
        options: {
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: { legend: { position: "top", align: "end", labels: { boxWidth: 12 } }, tooltip: moneyTip("y") },
            scales: { x: { grid: { display: false } }, y: { grid: grid, ticks: { callback: function (v) { return Number(v).toLocaleString("en-US"); } } } },
        },
    });

    // donuts: income by subscription type, expenses by category ("Other" grey)
    ["income", "expenses"].forEach(function (key) {
        var slices = data[key] || [];
        add(key, {
            type: "doughnut",
            data: {
                labels: slices.map(function (s) { return s.label; }),
                datasets: [{
                    data: slices.map(function (s) { return s.value; }),
                    backgroundColor: slices.map(function (s, i) { return /^Other \(/.test(s.label) ? DASH_GREY : DASH_COLORS[i % DASH_COLORS.length]; }),
                    borderColor: "#fff", borderWidth: 2,
                }],
            },
            options: {
                maintainAspectRatio: false, cutout: "62%",
                plugins: {
                    legend: { position: "right", labels: { boxWidth: 12 } },
                    tooltip: { callbacks: { label: function (c) {
                        var total = c.dataset.data.reduce(function (a, b) { return a + b; }, 0);
                        return " " + c.label + ": " + dashMoney(c.parsed) + " (" + (total ? Math.round(c.parsed / total * 1000) / 10 : 0) + "%)";
                    } } },
                },
            },
        });
    });

    // top 10 members by paid (one series: no legend)
    add("members", {
        type: "bar",
        data: { labels: (data.members || []).map(function (m) { return m.label; }), datasets: [{ label: "Paid", data: (data.members || []).map(function (m) { return m.value; }), backgroundColor: DASH_COLORS[0], borderRadius: 4 }] },
        options: { indexAxis: "y", maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: moneyTip("x") },
            scales: { x: { grid: grid, ticks: { maxRotation: 0, callback: function (v) { return Number(v).toLocaleString("en-US", { notation: "compact" }); } } }, y: { grid: { display: false } } } },
    });

    // occupancy % per space [+ the comparison in grey]
    var occ = data.occupancy || {};
    var occSets = [{ label: data.range, data: occ.values, backgroundColor: DASH_COLORS[0], borderRadius: 4 }];
    if (occ.compare) occSets.push({ label: data.cmpRange, data: occ.compare, backgroundColor: DASH_GREY, borderRadius: 4 });
    add("occupancy", {
        type: "bar",
        data: { labels: occ.labels || [], datasets: occSets },
        options: {
            indexAxis: "y", maintainAspectRatio: false,
            plugins: { legend: { display: !!occ.compare, position: "top", align: "end", labels: { boxWidth: 12 } },
                tooltip: { callbacks: { label: function (c) { return " " + c.dataset.label + ": " + (c.parsed.x === null ? "-" : c.parsed.x + "%"); } } } },
            scales: { x: { min: 0, suggestedMax: 100, grid: grid, ticks: { callback: function (v) { return v + "%"; } } }, y: { grid: { display: false } } },
        },
    });
}
document.addEventListener("report:loaded", function (e) {
    if (e.target.matches("[data-dashboard-body]")) dashDraw(e.target);
    if (e.target.matches("[data-occupancy-body]")) perfDraw(e.target);
});

// ------------------------------------------------------------------
// Live report view buttons (Performance: By unit | Over time, 2026-11-18): [data-live-view="x"] sets the form's hidden "view"
// (data-filter-keep: Clear keeps it), its show-if fields follow, then the report reloads
// ------------------------------------------------------------------
document.addEventListener("click", function (e) {
    var button = e.target.closest && e.target.closest("[data-live-view]");
    if (!button) return;
    var form = button.closest("form");
    button.parentElement.querySelectorAll("[data-live-view]").forEach(function (other) { other.classList.toggle("active", other === button); });
    form.querySelector('[name="view"]').value = button.dataset.liveView;
    applyConditions(form);
    form.dispatchEvent(new Event("change", { bubbles: true }));
});

// Performance › Over time: two small line charts from [data-perf-data] (Occupancy %, Revenue — one axis each, never a dual axis);
// this year = blue, the same days last year = grey dashed
var perfCharts = [];
function perfDraw(root) {
    perfCharts.forEach(function (chart) { chart.destroy(); });
    perfCharts = [];
    var holder = root.querySelector("[data-perf-data]");
    if (!holder || !window.Chart) return;
    var data = JSON.parse(holder.textContent);
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.color = "#64748b";
    var grid = { color: "rgba(100, 116, 139, 0.12)" };
    var chart = function (key, current, previous, format, yScale) {
        var canvas = root.querySelector('canvas[data-perf-chart="' + key + '"]');
        if (!canvas) return;
        perfCharts.push(new Chart(canvas, {
            type: "line",
            data: {
                labels: data.labels,
                datasets: [
                    { label: "This period", data: current, borderColor: DASH_COLORS[0], backgroundColor: DASH_COLORS[0], borderWidth: 2, pointRadius: 4, pointHoverRadius: 6, tension: 0.25, spanGaps: true },
                    { label: "Last year", data: previous, borderColor: DASH_GREY, backgroundColor: DASH_GREY, borderWidth: 2, borderDash: [4, 4], pointRadius: 4, pointHoverRadius: 6, tension: 0.25, spanGaps: true },
                ],
            },
            options: {
                maintainAspectRatio: false,
                interaction: { mode: "index", intersect: false },
                plugins: {
                    legend: { position: "top", align: "end", labels: { boxWidth: 12 } },
                    tooltip: { callbacks: { label: function (c) { return " " + c.dataset.label + ": " + (c.parsed.y === null ? "-" : format(c.parsed.y)); } } },
                },
                scales: { x: { grid: { display: false } }, y: Object.assign({ grid: grid, ticks: { callback: function (v) { return format(v, true); } } }, yScale) },
            },
        }));
    };
    chart("percent", data.percent, data.cmpPercent, function (v) { return v + "%"; }, { min: 0, suggestedMax: 100 });
    chart("revenue", data.revenue, data.cmpRevenue, function (v, tick) {
        return tick ? Number(v).toLocaleString("en-US", { notation: "compact" }) : dashMoney(v);
    }, { beginAtZero: true });
}

/* ===== Note tips (2026-12-03): <x-note-tip> buttons ([data-note]) anywhere, also rows drawn later (delegated). One floating
   box on <body>, position fixed next to the (i) (flips / clamps inside the window), so table wrappers never clip it.
   Computer: hover / focus shows, leaving hides (the box itself keeps it open, to scroll a long note). Phone: tap toggles,
   a tap elsewhere / Esc / scroll of the page closes. Text set with textContent (escaped), line breaks kept by CSS. ===== */
(function () {
    var pop = null, owner = null, hideTimer = null, pinned = false;

    function box() {
        if (pop) return pop;
        pop = document.createElement("div");
        pop.className = "note-pop";
        pop.setAttribute("role", "tooltip");
        pop.hidden = true;
        pop.addEventListener("mouseenter", function () { clearTimeout(hideTimer); });
        pop.addEventListener("mouseleave", function () { if (!pinned) hideSoon(); });
        document.body.appendChild(pop);
        return pop;
    }

    function place(button) {
        var r = button.getBoundingClientRect(), gap = 6, margin = 8;
        var w = pop.offsetWidth, h = pop.offsetHeight;
        var left = r.right + gap, top = r.top + r.height / 2 - h / 2;
        if (left + w > window.innerWidth - margin) {
            // no room on the right: below the icon, else above it
            left = Math.min(Math.max(margin, r.left + r.width / 2 - w / 2), window.innerWidth - w - margin);
            top = r.bottom + gap;
            if (top + h > window.innerHeight - margin) top = r.top - gap - h;
        }
        top = Math.min(Math.max(margin, top), window.innerHeight - h - margin);
        pop.style.left = Math.round(left) + "px";
        pop.style.top = Math.round(top) + "px";
    }

    function show(button, pin) {
        clearTimeout(hideTimer);
        box();
        pop.textContent = "";
        var label = button.getAttribute("data-note-label");
        if (label) {
            var head = document.createElement("span");
            head.className = "note-pop__label";
            head.textContent = label;
            pop.appendChild(head);
        }
        pop.appendChild(document.createTextNode(button.getAttribute("data-note") || ""));
        pop.scrollTop = 0;
        pop.hidden = false;
        owner = button;
        pinned = !!pin;
        place(button);
    }

    function hide() {
        clearTimeout(hideTimer);
        if (pop) pop.hidden = true;
        owner = null;
        pinned = false;
    }

    function hideSoon() {
        clearTimeout(hideTimer);
        hideTimer = setTimeout(hide, 150);
    }

    var hoverable = window.matchMedia && window.matchMedia("(hover: hover)").matches;

    document.addEventListener("mouseover", function (e) {
        if (!hoverable || pinned) return;
        var button = e.target.closest && e.target.closest(".note-tip[data-note]");
        if (button && button !== owner) show(button, false);
        else if (button) clearTimeout(hideTimer);
    });
    document.addEventListener("mouseout", function (e) {
        if (!hoverable || pinned || !owner) return;
        var button = e.target.closest && e.target.closest(".note-tip[data-note]");
        if (button === owner && !(e.relatedTarget && (owner.contains(e.relatedTarget) || (pop && pop.contains(e.relatedTarget))))) hideSoon();
    });
    document.addEventListener("focusin", function (e) {
        var button = e.target.closest && e.target.closest(".note-tip[data-note]");
        if (button && button !== owner) show(button, false);
    });
    document.addEventListener("focusout", function (e) {
        if (owner && e.target === owner && !pinned) hideSoon();
    });
    // a click / tap: toggles a pinned box (phones; a click on a computer pins it too); never opens the row (data-modal / report rows)
    document.addEventListener("click", function (e) {
        var button = e.target.closest && e.target.closest(".note-tip[data-note]");
        if (button) {
            e.preventDefault();
            e.stopPropagation();
            if (owner === button && pinned) hide();
            else show(button, true);
            return;
        }
        if (pop && !pop.hidden && !pop.contains(e.target)) hide();
    }, true);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && pop && !pop.hidden) hide(); });
    window.addEventListener("scroll", function (e) { if (pop && !pop.hidden && !pop.contains(e.target)) hide(); }, true);
    window.addEventListener("resize", hide);
})();
