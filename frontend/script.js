"use strict";

const api = new URL(window.TOVERO_API || location.origin);
const byId = id => document.getElementById(id);
const home = byId("home-page");
const welcome = home.querySelector(".welcome");
const welcomeClose = welcome.querySelector(".welcome-close");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const page = byId("section-page");
const statusArea = byId("status");
let catalog;
let sections = new Map();
let current = null;
let loading = false;
let lastUpdate = 0;
let activeViewer = null;
let welcomeDismissed = false;

function showWelcome(org) {
    if (welcomeDismissed) return;
    byId("welcome-title").textContent = org.welcome;
    welcome.querySelector("p").textContent = org.introduction;
    if (!welcome.hidden) return;
    welcome.hidden = false;
    if (!reducedMotion.matches && welcome.animate) {
        welcome.animate([
            { opacity: 0, transform: "translateY(-12px)" },
            { opacity: 1, transform: "translateY(0)" },
        ], { duration: 300, easing: "ease-out" });
    }
}

welcomeClose.addEventListener("click", async () => {
    welcomeDismissed = true;
    if (document.activeElement === welcomeClose) {
        byId("root-menu").querySelector("button")?.focus({ preventScroll: true });
    }
    if (!reducedMotion.matches && welcome.animate) {
        const animation = welcome.animate([
            { height: welcome.offsetHeight + "px" },
            { height: "0px", paddingBlock: "0px", marginBottom: "0px", opacity: 0 },
        ], { duration: 240, easing: "ease-in-out" });
        await animation.finished.catch(() => {});
    }
    welcome.hidden = true;
}, { once: true });

function element(tag, className = "", text = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function button(label, handler, className = "text-link") {
    const node = element("button", className, label);
    node.type = "button";
    node.addEventListener("click", handler);
    return node;
}

function addParagraphs(container, text) {
    let list;
    for (const value of text.split(/\r?\n/)) {
        const line = value.trim();
        if (line.startsWith("- ")) {
            if (!list) {
                list = element("ul");
                container.append(list);
            }
            list.append(element("li", "", line.slice(2)));
        } else if (line) {
            list = null;
            container.append(element("p", "", line));
        }
    }
}

function schedule(title) {
    const node = element("section", "schedule");
    node.append(element("h2", "", title));
    addParagraphs(node, catalog.association.schedule);
    return node;
}

function rootOf(section) {
    while (section && section.parent_id) section = sections.get(section.parent_id);
    return section?.root;
}

function renderMenu(container, parentId) {
    container.replaceChildren();
    for (const section of sections.values()) {
        if (section.parent_id !== parentId) continue;
        const item = button("", () => show(section.id), "");
        item.append(element("span", "menu-icon", section.icon),
                    element("span", "menu-title", section.title));
        if (section.caption) item.append(element("span", "menu-description", section.caption));
        container.append(item);
    }
    container.hidden = !container.childElementCount;
}

function addLink(card, item) {
    if (sections.has(item.link_id)) {
        card.append(button(item.link_text || "Подробнее →", () => show(item.link_id)));
    }
}

function renderMaterial(item) {
    const faq = item.kind === "faq";
    const card = element(faq ? "details" : "div", faq ? "faq-card" : "info-card");
    card.append(element(faq ? "summary" : "h3", "", item.title));
    addParagraphs(card, item.text);
    if (item.show_schedule) {
        const hours = catalog.association.schedule;
        // В раскрывающемся ответе расписание оформлено отдельными предложениями.
        addParagraphs(card, faq ? hours.replace(/(\d)[ \t]*$/gm, "$1.") : hours);
    }
    addLink(card, item);
    page.append(card);
}

function renderAnnouncement(item) {
    const card = element("article", "info-card" + (item.important ? " news-important" : ""));
    card.append(element("div", "news-label",
        item.important ? "📌 Важная информация" : "📢 Информация правления"));
    card.append(element("h3", "", item.title));
    if (item.date_text) card.append(element("div", "news-date", item.date_text));
    addParagraphs(card, item.text);
    if (item.show_schedule) addParagraphs(card, catalog.association.schedule);
    if (item.amount_text) card.append(element("div", "news-amount", item.amount_text));
    if (item.note) card.append(element("p", "news-date", item.note));
    addLink(card, item);
    page.append(card);
}

function apiUrl(path) {
    const url = new URL(path, api);
    if (url.protocol !== "https:" || url.origin !== api.origin || !url.pathname.startsWith("/api/v1/")) {
        throw new Error("Недопустимый адрес API");
    }
    return url.href;
}

function insideMax() {
    return Boolean(window.WebApp?.initData) ||
        new URLSearchParams(location.hash.slice(1)).has("WebAppData");
}

async function downloadFile(doc, message) {
    message.textContent = "";
    try {
        const url = apiUrl(doc.download);
        const app = window.WebApp;
        if (insideMax()) {
            if (typeof app?.downloadFile !== "function") {
                message.textContent = "Скачивание пока недоступно. Проверьте подключение и версию MAX.";
                return;
            }
            // Вызов выполняется прямо в обработчике клика, без промежуточного запроса.
            const result = await app.downloadFile(url, doc.filename);
            message.textContent = result.status === "cancelled" ? "Скачивание отменено." : "Скачивание началось.";
        } else {
            // В обычном браузере проверяем ответ, затем сохраняем исходные байты.
            const response = await fetch(url, { credentials: "omit", cache: "no-store" });
            if (!response.ok) throw new Error("Файл недоступен");
            const href = URL.createObjectURL(await response.blob());
            const anchor = element("a");
            anchor.href = href;
            anchor.download = doc.filename;
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(href), 60000);
        }
    } catch {
        message.textContent = "Не удалось скачать документ. Обновите список и повторите попытку.";
    }
}

function fileActions(doc, actions, message) {
    if (doc.pdf) {
        const link = element("a", "text-link", "Открыть в браузере");
        link.href = apiUrl(doc.pdf);
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.addEventListener("click", async event => {
            if (!insideMax() || typeof window.WebApp?.openLink !== "function") return;
            event.preventDefault();
            message.textContent = "";
            try {
                await window.WebApp.openLink(link.href);
            } catch {
                message.textContent = "Не удалось открыть браузер. Можно скачать оригинал.";
            }
        });
        actions.append(link);
    }
    actions.append(button("Скачать оригинал", () => downloadFile(doc, message)));
}

async function showPdf(doc) {
    const dialog = byId("pdf-template").content.firstElementChild.cloneNode(true);
    dialog.querySelector("#pdf-name").textContent = doc.filename;
    dialog.querySelector(".pdf-close").onclick = () => dialog.close();
    fileActions(doc, dialog.querySelector(".file-actions"), dialog.querySelector(".file-message"));
    let dispose;
    dialog.onclose = () => {
        dispose?.();
        dialog.remove();
        if (activeViewer === dialog) activeViewer = null;
    };
    document.body.append(dialog);
    activeViewer = dialog;
    dialog.showModal();
    try {
        const { openPdf } = await import("./viewer.js?v=4");
        if (dialog.open) dispose = openPdf(dialog.querySelector(".pdf-scroll"), apiUrl(doc.pdf), doc.title);
    } catch {
        dialog.querySelector(".pdf-scroll").textContent = "Просмотр недоступен. Можно скачать оригинал.";
    }
}

function renderDocument(doc) {
    const card = element("article", "info-card");
    card.append(element("h3", "", doc.title));
    if (doc.description) card.append(element("p", "", doc.description));
    card.append(element("div", "file-meta", doc.filename));
    const actions = element("div", "file-actions");
    const message = element("div", "file-message");
    message.setAttribute("role", "status");
    if (doc.pdf) actions.append(button("Посмотреть PDF", () => showPdf(doc)));
    fileActions(doc, actions, message);
    card.append(actions, message);
    page.append(card);
}

function renderSection(section) {
    const parent = sections.get(section.parent_id);
    page.replaceChildren(button("← " + (parent?.title || "На главную"),
        () => show(section.parent_id), "back-button"));
    page.append(element("h2", "", section.heading || section.title));
    if (section.description) page.append(element("p", "", section.description));
    const menu = element("nav", "menu");
    renderMenu(menu, section.id);
    if (!menu.hidden) page.append(menu);
    const belongs = entry => entry.section_id === section.id;
    const length = page.childElementCount;
    if (section.show_schedule && catalog.association.schedule?.trim()) {
        page.append(schedule("График приёма председателя"));
    }
    catalog.materials.filter(belongs).forEach(renderMaterial);
    if (section.show_contacts) {
        const card = element("div", "info-card");
        card.append(element("h3", "", "Контактная информация"));
        addParagraphs(card, catalog.association.public_contacts || "Контактные данные пока не добавлены.");
        page.append(card);
    }
    catalog.announcements.filter(belongs).forEach(renderAnnouncement);
    let year;
    for (const doc of catalog.documents.filter(belongs)) {
        if (doc.year !== year && (doc.year || year)) {
            page.append(element("h3", "section-title", doc.year ? doc.year + " год" : "Без указания года"));
        }
        year = doc.year;
        renderDocument(doc);
    }
    if (menu.hidden && length === page.childElementCount) {
        const card = element("div", "info-card");
        card.append(element("p", "", section.empty_text || "Материалы пока не опубликованы."));
        page.append(card);
    }
}

function show(id, refresh = true) {
    activeViewer?.close();
    page.replaceChildren();
    const section = sections.get(id);
    current = section?.id || null;
    const root = rootOf(section);
    const active = ["documents", "information", "news"].includes(root) ? root : "home";
    for (const nav of document.querySelectorAll(".nav-button")) {
        nav.classList.toggle("active", active === nav.dataset.root);
    }
    home.hidden = Boolean(section);
    page.hidden = !section;
    if (section) renderSection(section);
    window.scrollTo(0, 0);
    if (refresh && Date.now() - lastUpdate > 30000) loadCatalog();
}

async function loadCatalog() {
    if (loading) return;
    loading = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
        const response = await fetch(apiUrl("/api/v1/catalog/"), {
            signal: controller.signal, credentials: "omit", cache: "no-store",
        });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const result = await response.json();
        if (!result.association || !Array.isArray(result.sections)) throw new Error("Недоступно");
        statusArea.replaceChildren();
        lastUpdate = Date.now();
        if (catalog && JSON.stringify(catalog) === JSON.stringify(result)) return;
        catalog = result;
        sections = new Map(catalog.sections.map(section => [section.id, section]));
        const org = catalog.association;
        document.title = document.querySelector("header h1").textContent = org.name;
        const subtitle = document.querySelector("header p");
        subtitle.textContent = org.subtitle?.trim() || "";
        subtitle.hidden = !subtitle.textContent;
        showWelcome(org);
        renderMenu(byId("root-menu"), null);
        for (const nav of document.querySelectorAll(".nav-button")) {
            if (nav.dataset.root === "home") continue;
            const target = result.sections.find(item => item.root === nav.dataset.root);
            nav.hidden = !target;
            if (target) nav.querySelector("span").textContent = target.title;
        }
        show(current, false);
    } catch {
        statusArea.replaceChildren(document.createTextNode(
            catalog ? "Не удалось обновить справочник." : "Не удалось загрузить справочник."),
            button("Повторить", loadCatalog));
    } finally {
        clearTimeout(timeout);
        loading = false;
    }
}

for (const nav of document.querySelectorAll(".nav-button")) {
    nav.addEventListener("click", () => {
        const section = Array.from(sections.values()).find(item => item.root === nav.dataset.root);
        show(section?.id);
    });
}
document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - lastUpdate > 30000) loadCatalog();
});
loadCatalog();
