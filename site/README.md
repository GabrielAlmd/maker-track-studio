# Maker Track Studio project site

Build and preview from the repository root with Python 3.

```sh
python3 -m pip install -r site/requirements.txt
python3 site/build.py
python3 site/validate.py
python3 -m http.server 8765 --bind 127.0.0.1 --directory site/dist
```

Open [the local preview](http://127.0.0.1:8765/). Rebuild after editing a guide
or updating a screenshot to refresh the site.

The guide pages render selected Markdown files from the repository in their
original languages. Edit those source files to update the guide content.
Relative links between published guides stay on the site. Links to other
repository files go to GitHub. The build reuses screenshots from
`docs/screenshots/` and the logo and fonts from `apps/web/`.

The contents of `dist/` can be served at the root of a site or under a repository
subpath. The build only creates local files.

The navigation and homepage are available in Portuguese and English. The site
starts in the browser language (English for other languages) and remembers a
manual change. Bilingual guides use the matching part of the original Markdown.
English-only guides show a notice when the site is in Portuguese.

## GitHub Pages

In the repository settings, choose GitHub Actions under **Pages → Build and
deployment → Source**. The project-site workflow builds site changes in pull
requests to `develop` and checks generated pages, bilingual guide sections and
internal links before deployment. It publishes the build when the relevant files reach
`main` in the official repository. After enabling Pages, you can also run the
workflow manually from `main` in Actions. The deployment environment is
`github-pages`.
