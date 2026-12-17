function showPage(pageId) {

    // Находим все страницы приложения
    const pages = document.querySelectorAll(".page");

    // Скрываем все страницы
    pages.forEach(function(page) {
        page.hidden = true;
    });

    // Показываем нужную страницу
    document.getElementById(pageId).hidden = false;

    // Находим кнопки нижней панели
    const navButtons = document.querySelectorAll(".nav-button");

    // Убираем подсветку со всех кнопок
    navButtons.forEach(function(button) {
        button.classList.remove("active");
    });

    // Страницы раздела "Документы"
    const documentPages = [
        "documents-page",
        "meeting-2027-page",
        "meeting-2026-page",
        "estimate-page"
    ];

    // Страницы раздела "Информация"
    const informationPages = [
        "information-page",
        "board-page",
        "organizations-page",
        "services-page",
        "septic-page",
        "land-page",
        "offers-page",
        "products-page",
        "garden-products-page"
    ];

    // Подсвечиваем соответствующую кнопку
    if (documentPages.includes(pageId)) {
        document.getElementById("nav-documents")
            .classList.add("active");
    }
    else if (informationPages.includes(pageId)) {
        document.getElementById("nav-information")
            .classList.add("active");
    }
    else {
        document.getElementById("nav-home")
            .classList.add("active");
    }

    // Прокручиваем страницу к началу
    window.scrollTo(0, 0);
}
