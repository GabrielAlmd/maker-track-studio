"""Validate the checked-out release commit before building with signing secrets."""
import json
import os
import re
import subprocess

NUMBER = r"(0|[1-9][0-9]*)"
VERSION = re.compile(rf"v{NUMBER}\.{NUMBER}\.{NUMBER}(?:-(rc|beta|alpha)\.{NUMBER})?")


def validate(tag, sha, protected, repository):
    match = VERSION.fullmatch(tag)
    if not match or any(int(n) > 65535 for n in match.groups()[:3]):
        raise ValueError("unsupported desktop release version")
    if repository != "GabrielAlmd/maker-track-studio" or protected != "true":
        raise ValueError("official repository and protected release tag required")
    with open("apps/desktop/wails.json", encoding="utf-8") as config:
        if json.load(config)["info"]["productVersion"] != ".".join(match.groups()[:3]):
            raise ValueError("release tag and configured desktop version differ")
    branch = "develop" if match[4] else "main"
    def commit(ref):
        return subprocess.check_output(["git", "rev-parse", "--verify", ref + "^{commit}"], text=True).strip()
    if subprocess.check_output(["git", "cat-file", "-t", "refs/tags/" + tag], text=True).strip() != "tag":
        raise ValueError("annotated release tag required")
    if not re.fullmatch("[a-f0-9]{40}", sha) or commit("refs/tags/" + tag) != commit(sha) or commit(sha) != commit("HEAD"):
        raise ValueError("tag, event and checkout differ")
    subprocess.run(["git", "merge-base", "--is-ancestor", "HEAD", "refs/remotes/origin/" + branch], check=True)
    return "preview" if match[4] else "stable"


if __name__ == "__main__":
    kind = validate(os.environ["GITHUB_REF_NAME"], os.environ["GITHUB_SHA"],
                    os.environ["TAG_PROTECTED"], os.environ["GITHUB_REPOSITORY"])
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
        print("kind=" + kind, file=output)
