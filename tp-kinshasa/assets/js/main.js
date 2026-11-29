document.addEventListener("DOMContentLoaded", () => {
  const yearSlots = document.querySelectorAll("[data-year]");
  const currentYear = new Date().getFullYear();
  yearSlots.forEach((slot) => {
    slot.textContent = currentYear;
  });

  const topBtn = document.getElementById("backToTop");
  if (topBtn) {
    const toggleTop = () => {
      topBtn.classList.toggle("show", window.scrollY > 420);
    };
    window.addEventListener("scroll", toggleTop, { passive: true });
    toggleTop();
    topBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  const revealItems = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && revealItems.length) {
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealItems.forEach((item) => revealObserver.observe(item));
  } else {
    revealItems.forEach((item) => item.classList.add("visible"));
  }

  const counters = document.querySelectorAll("[data-count]");
  if (counters.length) {
    const runCounter = (el) => {
      const target = parseFloat(el.dataset.count);
      const decimals = parseInt(el.dataset.decimals || "0", 10);
      const suffix = el.dataset.suffix || "";
      const duration = 1600;
      const start = performance.now();
      const step = (now) => {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const value = target * eased;
        el.textContent =
          value.toLocaleString("fr-FR", {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          }) + suffix;
        if (progress < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    if ("IntersectionObserver" in window) {
      const counterObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              runCounter(entry.target);
              counterObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.4 }
      );
      counters.forEach((c) => counterObserver.observe(c));
    } else {
      counters.forEach(runCounter);
    }
  }

  const filterButtons = document.querySelectorAll(".filter-btn");
  const siteItems = document.querySelectorAll(".site-item");
  const filterCount = document.getElementById("filterCount");
  if (filterButtons.length && siteItems.length) {
    filterButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        filterButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const cat = btn.dataset.filter;
        let shown = 0;
        siteItems.forEach((item) => {
          const match = cat === "all" || item.dataset.category === cat;
          item.classList.toggle("hide", !match);
          if (match) shown += 1;
        });
        if (filterCount) filterCount.textContent = shown;
      });
    });
  }

  const contactForm = document.getElementById("contactForm");
  if (contactForm) {
    const alertBox = document.getElementById("formAlert");
    contactForm.addEventListener("submit", (event) => {
      event.preventDefault();
      event.stopPropagation();
      contactForm.classList.add("was-validated");
      if (contactForm.checkValidity()) {
        if (alertBox) {
          alertBox.classList.remove("d-none");
          alertBox.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        contactForm.reset();
        contactForm.classList.remove("was-validated");
      }
    });
  }

  const navLinks = document.querySelectorAll(".kin-navbar .nav-link");
  const page = window.location.pathname.split("/").pop() || "index.html";
  navLinks.forEach((link) => {
    const href = link.getAttribute("href");
    if (href === page) {
      link.classList.add("active");
      link.setAttribute("aria-current", "page");
    }
  });
});
