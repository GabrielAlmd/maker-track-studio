"""Assemble the static site using the app's documented screenshots and assets."""

import argparse
from html import escape
from pathlib import Path
from shutil import copyfile
from string import Template
from urllib.parse import quote, unquote, urlsplit, urlunsplit
import unicodedata

from markdown_it import MarkdownIt

SITE = Path(__file__).resolve().parent
PROJECT = SITE.parent
SCREENSHOTS = PROJECT / "docs" / "screenshots"
FONTS = PROJECT / "apps" / "web" / "src" / "assets" / "fonts"

FILES = {
    "index.html": SITE / "index.html",
    "styles.css": SITE / "styles.css",
    "language.js": SITE / "language.js",
    "assets/maker-track.png": PROJECT / "apps/web/public/MakerTrackStudio-fav.png",
    "assets/dashboard-dark.png": SCREENSHOTS / "dashboard-dark.png",
    "assets/inventory-dark.png": SCREENSHOTS / "inventory-dark.png",
    "assets/print-jobs-dark.png": SCREENSHOTS / "print-jobs-dark.png",
    "assets/reports-dark.png": SCREENSHOTS / "reports-dark.png",
    "assets/sora-700.ttf": FONTS / "sora-700.ttf",
    "assets/inter-400.ttf": FONTS / "inter-400.ttf",
    "assets/inter-600.ttf": FONTS / "inter-600.ttf",
    "assets/OFL-Sora.txt": FONTS / "OFL-Sora.txt",
    "assets/OFL-Inter.txt": FONTS / "OFL-Inter.txt",
}


REPOSITORY = "https://github.com/GabrielAlmd/maker-track-studio"
GUIDES = {
    "instalacao-desktop": ("Instalação Desktop", "Desktop installation", "apps/desktop/README-DISTRIBUTION.md"),
    "primeira-impressao": ("Primeira impressão", "First print", "docs/FIRST_PRINT.md"),
    "self-hosted": ("Self-Hosted", "Self-Hosted", "docs/SELF_HOSTED.md"),
    "copias-de-seguranca": ("Cópias de segurança", "Backups", "docs/SUPPORT.md"),
    "inventario": ("Inventário e compras", "Inventory and purchases", "docs/INVENTORY_LEDGER.md"),
    "producao": ("Produção e custos", "Production and costs", "docs/PRODUCTION_LIFECYCLE.md"),
    "relatorios": ("Relatórios e exportação", "Reports and exports", "docs/REPORT_EXPORT.md"),
}
GUIDE_PATHS = {path: slug for slug, (_, _, path) in GUIDES.items()}


def heading_text(inline):
    return "".join(token.content for token in inline.children
                   if token.type in {"text", "code_inline", "image"})


def heading_id(text, used):
    base = "".join(
        char for char in text.lower().replace(" ", "-")
        if char in "-_" or unicodedata.category(char)[0] in "LMN"
    ) or "secao"
    anchor = base
    suffix = 1
    while anchor in used:
        anchor = f"{base}-{suffix}"
        suffix += 1
    used.add(anchor)
    return anchor


def guide_url(value, source, image=False):
    url = urlsplit(value)
    if url.scheme or url.netloc or not url.path:
        return value

    target = (source.parent / unquote(url.path)).resolve()
    if not target.is_relative_to(PROJECT):
        return value

    relative = target.relative_to(PROJECT).as_posix()
    if relative in GUIDE_PATHS and not image:
        path = f"../{GUIDE_PATHS[relative]}/"
    else:
        if image:
            root = "https://raw.githubusercontent.com/GabrielAlmd/maker-track-studio/main"
        else:
            section = "tree" if target.is_dir() else "blob"
            root = f"{REPOSITORY}/{section}/main"
        path = f"{root}/{quote(relative)}"
    return urlunsplit(("", "", path, url.query, url.fragment))


def render_guide(markdown, template, slug, label, label_en, relative):
    source = PROJECT / relative
    env = {}
    tokens = markdown.parse(source.read_text(encoding="utf-8"), env)
    used = set()
    sections = []
    article_tokens = []
    language = "en"
    in_language_section = False
    for index, token in enumerate(tokens):
        if token.type == "heading_open":
            text = heading_text(tokens[index + 1])
            anchor = heading_id(text, used)
            token.attrSet("id", anchor)
            if token.tag == "h2":
                in_language_section = text in {"Português", "English"}
                language = "pt-PT" if text == "Português" else "en"
            if token.tag == "h2" or (token.tag == "h3" and in_language_section):
                sections.append((anchor, text, language))
            token.attrSet("lang", language)
        if token.type == "inline":
            for child in token.children:
                if child.type in {"image", "link_open"}:
                    attribute = "src" if child.type == "image" else "href"
                    child.attrSet(attribute, guide_url(child.attrGet(attribute), source, child.type == "image"))
        if language != "en" and token.nesting == 1:
            token.attrSet("lang", language)
        article_tokens.append(token)

    # Keep the Markdown title as an anchor without creating a second page H1.
    if article_tokens and article_tokens[0].tag == "h1":
        article_tokens[0].attrSet("class", "guide-source-title")
        article_tokens[0].tag = "p"
        article_tokens[2].tag = "p"

    toc = "".join(
        f'<li><a lang="{language}" href="#{escape(anchor)}">{escape(text)}</a></li>'
        for anchor, text, language in sections
    )
    toc = f'<nav class="guide-toc" aria-label="Nesta página" data-label-en="On this page"><h2 data-en="On this page">Nesta página</h2><ul>{toc}</ul></nav>' if toc else ""
    links = []
    for other_slug, (other_label, other_en, _) in GUIDES.items():
        current = ' aria-current="page"' if slug == other_slug else ""
        links.append(
            f'<li><a href="../{other_slug}/"{current} data-en="{escape(other_en)}">'
            f'{escape(other_label)}</a></li>'
        )

    return template.substitute(
        title=escape(label),
        title_en=escape(label_en),
        source=f"{REPOSITORY}/blob/main/{quote(relative)}",
        guide_links="".join(links),
        table_of_contents=toc,
        language="en",
        content=markdown.renderer.render(article_tokens, markdown.options, env),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=SITE / "dist")
    output = parser.parse_args().output.resolve()

    sources = [*FILES.values(), SITE / "guide.html"]
    sources.extend(PROJECT / path for path in GUIDE_PATHS)
    for source in sources:
        if not source.is_file():
            parser.error(f"Missing source file: {source}")

    markdown = MarkdownIt("commonmark").enable(["table", "strikethrough"])
    template = Template((SITE / "guide.html").read_text(encoding="utf-8"))
    pages = {
        slug: render_guide(markdown, template, slug, label, label_en, relative)
        for slug, (label, label_en, relative) in GUIDES.items()
    }

    for destination_name, source in FILES.items():
        destination = output / destination_name
        destination.parent.mkdir(parents=True, exist_ok=True)
        copyfile(source, destination)

    for slug, page in pages.items():
        destination = output / "guias" / slug / "index.html"
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(page, encoding="utf-8")

    print(f"Site and {len(pages)} guides built at {output}")


if __name__ == "__main__":
    main()
