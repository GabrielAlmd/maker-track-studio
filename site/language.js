const storedLanguageKey = "maker-track-studio.language";
const controls = document.querySelectorAll("[data-language]");
const translatedText = [...document.querySelectorAll("[data-en]")].map((element) => ({
  element,
  portuguese: element.textContent,
}));
const translatedAttributes = [
  ["aria-label", "data-label-en"],
  ["alt", "data-alt-en"],
  ["content", "data-content-en"],
].flatMap(([attribute, translation]) =>
  [...document.querySelectorAll(`[${translation}]`)].map((element) => ({
    element, attribute, translation, portuguese: element.getAttribute(attribute),
  })),
);

function readLanguage() {
  try {
    const saved = localStorage.getItem(storedLanguageKey);
    if (saved === "pt" || saved === "en") return saved;
  } catch {
    // Switching still works if browser storage is unavailable.
  }
  return /^pt(?:-|$)/i.test(navigator.languages?.[0] || navigator.language || "") ? "pt" : "en";
}

const guide = document.querySelector(".guide-content");
const headings = { pt: guide?.querySelector("h2#português"), en: guide?.querySelector("h2#english") };
const bilingualGuide = Boolean(headings.pt && headings.en);
const languageSections = [];
if (bilingualGuide) {
  for (const [language, heading] of Object.entries(headings)) {
    const nodes = [];
    for (let node = heading.nextElementSibling; node && node.tagName !== "H2"; node = node.nextElementSibling) {
      nodes.push(node);
    }
    const sectionIds = new Set([heading, ...nodes].map((node) => node.id).filter(Boolean));
    const tocItems = [...document.querySelectorAll(".guide-toc a")]
      .filter((link) => sectionIds.has(decodeURIComponent(link.hash.slice(1))))
      .map((link) => link.closest("li"));
    languageSections.push({ language, heading, nodes, tocItems });
  }
}

function applyLanguage(language) {
  const english = language === "en";
  document.documentElement.lang = english ? "en" : "pt-PT";
  document.querySelector("[data-language-picker]").hidden = false;

  for (const { element, portuguese } of translatedText) {
    element.textContent = english ? element.dataset.en : portuguese;
  }
  for (const { element, attribute, translation, portuguese } of translatedAttributes) {
    element.setAttribute(attribute, english ? element.getAttribute(translation) : portuguese);
  }
  for (const control of controls) {
    control.setAttribute("aria-pressed", String(control.dataset.language === language));
  }
  const untranslatedNotice = document.querySelector("[data-english-guide-notice]");
  if (untranslatedNotice) untranslatedNotice.hidden = english || bilingualGuide;

  for (const { language: sectionLanguage, heading, nodes, tocItems } of languageSections) {
    const visible = sectionLanguage === language;
    heading.hidden = !visible;
    for (const node of nodes) node.hidden = !visible;
    for (const item of tocItems) item.hidden = !visible;
  }
}

function languageForAnchor() {
  const fragment = window.location.hash.slice(1);
  if (!fragment) return;
  let id;
  try {
    id = decodeURIComponent(fragment);
  } catch {
    return;
  }
  const target = document.getElementById(id);
  if (!target) return;
  return languageSections.find(({ heading, nodes }) =>
    heading === target || nodes.some((node) => node === target || node.contains(target)),
  )?.language;
}

applyLanguage(languageForAnchor() || readLanguage());
window.addEventListener("hashchange", () => {
  const language = languageForAnchor();
  if (language) {
    applyLanguage(language);
    document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView();
  }
});

for (const control of controls) {
  control.addEventListener("click", () => {
    const { language } = control.dataset;
    if (languageForAnchor() && languageForAnchor() !== language) {
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    try {
      localStorage.setItem(storedLanguageKey, language);
    } catch {
      // The selected language still applies to the current page.
    }
    applyLanguage(language);
  });
}
