// The cards are static. Read their rendered text together before filtering
// hides any cards, so each keypress can update visibility without forcing layout.
let presentationCards;

function filterPresentations(query) {
    const menu = document.getElementById("filterMenu");
    if (!presentationCards) {
        presentationCards = Array.from(document.querySelectorAll(".card-presentation"), card => ({
            card,
            text: card.innerText,
            year: menu ? card.querySelector(".date").innerText.split(" ")[1] : null
        }));
    }

    let materials, earliestYear;
    if (menu) {
        const checked = menu.querySelectorAll('input[type="checkbox"]:checked');
        materials = Array.from(checked, input => input.id.replaceAll("-", " "));
        const year = new Date().getFullYear();
        if (document.getElementById("Last-1-year").checked) earliestYear = year - 1;
        if (document.getElementById("Last-3-years").checked) earliestYear = year - 3;
    }

    let count = 0;
    for (const { card, text, year } of presentationCards) {
        // ATT&CKcon searches previously hidden cards directly, where innerText
        // returns the unrendered text. The archive resets visibility first.
        const searchText = !menu && card.style.display === "none" ? card.textContent : text;
        const visible = (!earliestYear || year >= earliestYear)
            && (!materials || materials.some(value => text.includes(value)))
            && searchText.toUpperCase().includes(query);
        card.style.display = visible ? "" : "none";
        if (visible) count++;
    }
    updatePresentationCount(count, presentationCards.length);
}

function searchPresentation() {
    filterPresentations(document.getElementById("searchPresentation").value.toUpperCase());
}

function filterMenu() {
    filterPresentations("");
}

function updatePresentationCount(count, total) {
    const label = document.querySelector(".presentation-count");
    if (label) label.textContent = `${count} of ${total} Presentations`;
}

$(document).ready(function() {
    const count = document.querySelectorAll(".card-presentation").length;
    updatePresentationCount(count, count);
});
