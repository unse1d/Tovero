// PDF.js загружается только после первого нажатия «Посмотреть PDF».
import { getDocument, GlobalWorkerOptions } from "./vendor/pdfjs/pdf.min.mjs";

const assets = new URL("./vendor/pdfjs/", import.meta.url);
GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", assets).href;

export function openPdf(container, url, title) {
    // Предыдущая версия script.js передавала весь диалог. Заменяем только область страницы.
    const dialog = container.closest(".pdf-viewer");
    const scroll = dialog.querySelector(".pdf-scroll");
    const loader = getDocument({
        url,
        withCredentials: false,
        isEvalSupported: false,
        cMapUrl: new URL("cmaps/", assets).href,
        cMapPacked: true,
        standardFontDataUrl: new URL("standard_fonts/", assets).href,
        wasmUrl: new URL("wasm/", assets).href,
        iccUrl: new URL("iccs/", assets).href,
    });
    const info = dialog.querySelector(".pdf-info");
    const back = dialog.querySelector(".pdf-prev");
    const next = dialog.querySelector(".pdf-next");
    const smaller = dialog.querySelector(".pdf-out");
    const bigger = dialog.querySelector(".pdf-in");
    const fit = dialog.querySelector(".pdf-fit");
    let pdf, rendering, resizeTimer;
    let number = 1, zoom = 1, renderedPage = 0, lastWidth = 0, revision = 0;
    back.onclick = () => { number--; draw(); };
    next.onclick = () => { number++; draw(); };
    smaller.onclick = () => { zoom -= 0.25; draw(); };
    bigger.onclick = () => { zoom += 0.25; draw(); };
    fit.onclick = () => { zoom = 1; draw(); };

    function failed() {
        if (!dialog.open) return;
        observer.disconnect();
        clearTimeout(resizeTimer);
        scroll.replaceChildren();
        const error = document.createElement("p");
        error.setAttribute("role", "alert");
        error.textContent = "Не удалось открыть PDF. Попробуйте открыть его в браузере или скачать оригинал.";
        scroll.append(error);
    }

    async function draw() {
        if (!dialog.open || !pdf || !scroll.clientWidth) return;
        clearTimeout(resizeTimer);
        const current = ++revision;
        rendering?.cancel();
        lastWidth = scroll.clientWidth;
        for (const key of [back, next, smaller, bigger, fit]) key.disabled = true;
        try {
            const page = await pdf.getPage(number);
            if (!dialog.open || current !== revision) return;
            const size = page.getViewport({ scale: 1 });
            const width = lastWidth * zoom;
            const height = width * size.height / size.width;
            const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(6000000 / (width * height)));
            const view = page.getViewport({scale: width / size.width * ratio});
            const canvas = document.createElement("canvas");
            canvas.setAttribute("aria-label", title + ", страница " + number);
            canvas.width = Math.ceil(view.width);
            canvas.height = Math.ceil(view.height);
            canvas.style.width = width + "px";
            canvas.style.height = height + "px";
            rendering = page.render({ canvasContext: canvas.getContext("2d"), viewport: view });
            await rendering.promise;
            if (!dialog.open || current !== revision) return;
            rendering = null;
            // Сохраняем место чтения при изменении масштаба или ширины окна.
            const previous = scroll.querySelector("canvas");
            const samePage = previous && renderedPage === number;
            const scale = samePage ? width / previous.clientWidth : 1;
            const left = samePage ? (scroll.scrollLeft + scroll.clientWidth / 2) * scale - scroll.clientWidth / 2 : 0;
            const top = samePage ? scroll.scrollTop * scale : 0;
            scroll.replaceChildren(canvas);
            scroll.scrollTo(left, top);
            renderedPage = number;
            info.textContent = number + " из " + pdf.numPages;
            fit.textContent = Math.round(zoom * 100) + "%";
            fit.setAttribute("aria-label", "Масштаб " + fit.textContent + ". По ширине окна");
            fit.disabled = zoom === 1;
            back.disabled = number <= 1;
            next.disabled = number >= pdf.numPages;
            smaller.disabled = zoom <= 0.25;
            bigger.disabled = zoom >= 4;
            page.cleanup();
        } catch {
            if (current === revision) failed();
        }
    }

    const observer = new ResizeObserver(() => {
        clearTimeout(resizeTimer);
        if (scroll.clientWidth !== lastWidth) resizeTimer = setTimeout(draw, 100);
    });
    observer.observe(scroll);
    loader.promise.then(doc => { pdf = doc; return draw(); }).catch(failed);
    return () => {
        observer.disconnect();
        clearTimeout(resizeTimer);
        rendering?.cancel();
        loader.destroy().catch(() => {});
    };
}
