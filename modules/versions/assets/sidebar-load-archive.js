// v14–v19 menu fragments load their own navigation.js when jQuery inserts them.
(function () {
    const parts = window.location.pathname.split("/");
    const version = parts[2];
    const section = parts[3];
    const menu = `/versions/${version}/${section}/sidebar-${section}/`;
    const scrollOffset = ["v14", "v15", "v16", "v17"].includes(version) ? 60 : 100;

    function normalizeLink(href) {
        return href.endsWith("/") || href.includes("changelog.html") ? href : href + "/";
    }

    $("#sidebars").load(menu, function () {
        const href = window.location.href;
        const current = normalizeLink(href.includes("tour") ? href.split("?")[0] : href);
        document.querySelectorAll(".sidenav-head > a").forEach(function (link) {
            link.href = normalizeLink(link.href);
            if (link.href === current) {
                $(link.parentNode).addClass("active");
            }
        });

        const mobile = window.matchMedia("(max-width: 74.938rem)");
        function toggleSidebar(query) {
            $("#sidebar-collapse").collapse(query.matches ? "hide" : "show");
        }

        mobile.addEventListener("change", toggleSidebar);
        $(document).ready(function () {
            toggleSidebar(mobile);
            const active = $(".sidenav .active");
            if (active.length) {
                // Wait for Bootstrap to expand the active technique's ancestors.
                setTimeout(function () {
                    const top = active[0].offsetTop;
                    const offset = top > 0 ? top : active[active.length - 1].offsetTop;
                    $(".sidenav-list")[0].scrollTop = offset - scrollOffset;
                });
            }
        });
    });
})();
