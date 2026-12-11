"""Assemble the stable release body and verify the uploaded GitHub draft."""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from urllib.parse import quote

from release_tag import VERSION
import self_hosted_qualification as qualification
from self_hosted_qualification import require

REPO_URL = f"https://github.com/{qualification.REPOSITORY}"
PREVIEW_NOTE = "Desktop preview. Container images are published for stable releases."
GUIDANCE = {
    "English": ("Upgrade, backup and recovery", "Desktop updates and limitations", "Self-Hosted LAN"),
    "Português (Portugal)": ("Atualização, cópia de segurança e recuperação", "Atualizações Desktop", "Servidor em LAN"),
}
LOCAL_LINK = re.compile(r"(?<=\]\()([^\s)]+)(?=\))")


def release_kind(tag):
    match = VERSION.fullmatch(tag)
    require(match is not None, "invalid release tag")
    require(tag[1:].split("-", 1)[0] == qualification.version(),
            "release tag differs from configured desktop version")
    return "preview" if match[4] else "stable"


def stable_notes(tag, checkout):
    require(release_kind(tag) == "stable", "bilingual notes require a stable tag")
    require(re.fullmatch(r"[a-f0-9]{40}", checkout), "invalid release checkout")
    path = Path("docs") / f"RELEASE_NOTES_{tag[1:]}.md"
    notes = path.read_text(encoding="utf-8").strip()
    title = f"# Maker Track Studio {tag} release notes"
    heading, _, content = notes.partition("\n")
    require(heading == title, "release notes title differs from the release tag")
    preamble, *languages = re.split(r"^## ", content, flags=re.MULTILINE)
    require(not preamble.strip() and len(languages) == len(GUIDANCE),
            "release notes must contain English and Portuguese (Portugal)")
    for (language, required_sections), section in zip(GUIDANCE.items(), languages):
        label, _, content = section.partition("\n")
        require(label == language, f"missing {language} release notes")
        sections = {}
        for subsection in re.split(r"^### ", content, flags=re.MULTILINE)[1:]:
            label, _, body = subsection.partition("\n")
            require(label not in sections, f"duplicate section in {language} release notes")
            sections[label] = body
        for label in required_sections:
            body = re.sub(r"<!--.*?-->", "", sections.get(label, ""), flags=re.DOTALL)
            require(re.search(r"[^\W\d_]", body), f"{language} release notes require content for {label}")

    def pinned_link(match):
        link = match[1]
        if link.startswith(("https://", "#")):
            return link
        path_part, separator, fragment = link.partition("#")
        root = Path.cwd()
        destination = (root / path.parent / path_part).resolve()
        require(destination.is_relative_to(root) and destination.is_file(),
                f"invalid relative link in release notes: {link}")
        return f"{REPO_URL}/blob/{checkout}/{quote(destination.relative_to(root).as_posix())}{separator}{fragment}"

    return LOCAL_LINK.sub(pinned_link, notes)


def stable_body(tag, context, evidence_dir, baseline, generated):
    checkout = context["checkout"]
    notes = stable_notes(tag, checkout)
    manifest_path = evidence_dir / "manifest.json"
    digest = qualification.sha256(manifest_path.read_bytes())
    reference = (evidence_dir / "image-reference.txt").read_text(encoding="utf-8").strip()
    require(reference == f"{qualification.IMAGE}:{tag}@{digest}",
            "immutable Self-Hosted image reference differs from the release tag or OCI index")
    evidence = qualification.verify(evidence_dir / "runtime-evidence", baseline, context,
                                    artifact_prefix="self-hosted-runtime")
    index = qualification.read_json(manifest_path)
    for arch, proof in evidence.items():
        require(qualification.platform_manifest(index, arch) == proof["candidate"]["manifest"],
                f"published linux/{arch} image differs from qualification")
    generated_body = generated["body"]
    require(isinstance(generated_body, str), "invalid generated release notes")

    lines = [
        "## Self-Hosted release evidence / Evidência da versão para servidor em LAN",
        "",
        f"Immutable OCI image / Imagem OCI imutável: `{reference}`",
        "",
        f"Upgrade and rollback baseline / Versão de referência: `{baseline}`",
        "",
        f"Checkout: [`{checkout}`]({REPO_URL}/commit/{checkout})",
        f" · [GitHub Actions]({REPO_URL}/actions/runs/{context['run_id']}/attempts/{context['run_attempt']})",
        "",
    ]
    for arch, proof in evidence.items():
        lines.append(f"- Linux {arch.upper()} · `{proof['candidate']['manifest']}` · "
                     "Compose smoke, upgrade, restart, relocated restore and cold rollback: PASSED.")
    lines += ["", "Assets / Ficheiros: `self-hosted-execution-evidence.tar.gz`, "
               "`self-hosted-image.txt` and `SHA256SUMS`."]
    parts = [notes, "\n".join(lines)]
    if generated_body.strip():
        parts.append(generated_body.strip())
    return "\n\n".join(parts) + "\n"


def verify_draft(release, tag, kind, staged, expected_body=None):
    require(kind == release_kind(tag), "publisher classification differs from tag")
    require(release["tag_name"] == tag and release["draft"] is True
            and release["prerelease"] is (kind == "preview"), "unexpected draft release identity")
    release_id = release.get("id")
    require(type(release_id) is int and release_id > 0, "invalid draft release ID")
    body = release["body"]
    require(isinstance(body, str), "draft body is missing")
    if kind == "stable":
        require(expected_body and body.rstrip("\n") == expected_body.rstrip("\n"),
                "uploaded draft body differs from the verified bilingual release body")
    else:
        require(body == PREVIEW_NOTE or body.startswith(PREVIEW_NOTE + "\n"),
                "uploaded draft is missing its Desktop preview notice")
    expected = {}
    for path in staged.iterdir():
        with path.open("rb") as stream:
            expected[path.name] = (path.stat().st_size, "uploaded",
                                   "sha256:" + hashlib.file_digest(stream, "sha256").hexdigest())
    assets = release["assets"]
    actual = {asset["name"]: (asset["size"], asset["state"], asset["digest"]) for asset in assets}
    require(expected and len(actual) == len(assets) and expected == actual
            and all(size > 0 for size, _, _ in expected.values()),
            "uploaded draft assets differ from the qualified packages")
    return release_id


def main():
    action, *args = sys.argv[1:]
    tag = os.environ["GITHUB_REF_NAME"]
    if action == "notes":
        stable_notes(tag, qualification.execution()["checkout"])
    elif action == "assemble":
        evidence, generated, destination = map(Path, args)
        body = stable_body(tag, qualification.execution(), evidence, os.environ["BASELINE"],
                           qualification.read_json(generated))
        destination.write_text(body, encoding="utf-8")
    elif action == "verify-draft":
        drafts, staged, *expected = map(Path, args)
        kind = os.environ["KIND"]
        with drafts.open(encoding="utf-8") as stream:
            rows = [json.loads(row) for row in stream]
        matching = [row for row in rows if row["tag_name"] == tag]
        require(len(matching) == 1, "expected exactly one draft for the verified tag")
        body = expected[0].read_text(encoding="utf-8") if expected else None
        release_id = verify_draft(matching[0], tag, kind, staged, body)
        digest = qualification.sha256(matching[0]["body"].encode("utf-8"))
        with Path(os.environ["GITHUB_STEP_SUMMARY"]).open("a", encoding="utf-8") as summary:
            print(f"Verified draft body for {tag} (release {release_id}): {digest}", file=summary)
        print(release_id)
    else:
        raise ValueError("unknown release body action")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError) as failure:
        sys.exit(f"Release body validation failed: {failure}")
