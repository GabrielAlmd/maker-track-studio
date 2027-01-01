"""Validate the generated site before publishing it on GitHub Pages."""

import argparse
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

from build import GUIDES, SITE

PAGES_URL = "https://gabrielalmd.github.io/maker-track-studio/"


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.ids = set()
        self.headings = {}
        self.duplicate_ids = set()
        self.language_buttons = set()
        self.feed(path.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        for key in ("href", "src"):
            if attributes.get(key):
                self.links.append(attributes[key])
        anchor = attributes.get("id")
        if anchor:
            if anchor in self.ids:
                self.duplicate_ids.add(anchor)
            self.ids.add(anchor)
            if tag == "h2":
                self.headings[anchor] = attributes.get("lang")
        if tag == "button" and attributes.get("data-language"):
            self.language_buttons.add(attributes["data-language"])


def validate(output):
    expected = [Path("index.html")]
    expected.extend(Path("guias") / slug / "index.html" for slug in GUIDES)
    missing = [path for path in expected if not (output / path).is_file()]
    if missing:
        return [f"Missing page: {path}" for path in missing]

    pages = {path: Page(output / path) for path in expected}
    errors = []
    project_url = urlsplit(PAGES_URL)
    for path, page in pages.items():
        errors.extend(f"{path}: duplicate id {anchor!r}" for anchor in sorted(page.duplicate_ids))
        if page.language_buttons != {"pt", "en"}:
            errors.append(f"{path}: missing PT or EN language button")
        if path.parts[0] == "guias":
            for anchor, locale in (("english", "en"), ("português", "pt-PT")):
                if page.headings.get(anchor) != locale:
                    errors.append(f"{path}: missing {locale} guide section")

        page_url = urljoin(PAGES_URL, path.as_posix())
        for link in page.links:
            original = urlsplit(link)
            if original.scheme or original.netloc:
                continue
            target = urlsplit(urljoin(page_url, link))
            if not target.path.startswith(project_url.path):
                errors.append(f"{path}: {link!r} leaves the project URL prefix")
                continue
            destination = Path(unquote(target.path.removeprefix(project_url.path)))
            if target.path.endswith("/"):
                destination /= "index.html"
            if not (output / destination).is_file():
                errors.append(f"{path}: {link!r} points to a missing file")
            elif target.fragment and destination.suffix == ".html":
                linked_page = pages.get(destination)
                if linked_page is None:
                    linked_page = Page(output / destination)
                if unquote(target.fragment) not in linked_page.ids:
                    errors.append(f"{path}: {link!r} points to a missing anchor")

    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=SITE / "dist")
    output = parser.parse_args().output.resolve()
    errors = validate(output)
    if errors:
        raise SystemExit("\n".join(errors))
    print(f"Validated the homepage and {len(GUIDES)} bilingual guides.")


if __name__ == "__main__":
    main()
