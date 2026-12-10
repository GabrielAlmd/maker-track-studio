"""Exercise the tagged publisher with synthetic evidence and an offline GitHub CLI."""
from contextlib import chdir
import json
import os
from pathlib import Path
import subprocess
import tempfile
import textwrap
import unittest
from unittest.mock import patch

import release_body
import self_hosted_qualification as qualification

ROOT = Path(__file__).resolve().parents[2]
TAG = "v1.1.0"
NOTES = Path("docs/RELEASE_NOTES_1.1.0.md")
CONTEXT = {"checkout": "a" * 40, "run_id": "100", "run_attempt": "1"}
BASELINE = f"{qualification.IMAGE}:v1.0.1@{qualification.V101_DIGEST}"
GENERATED = {"name": TAG, "body": "## What's Changed\n\nSynthetic generated changelog"}


class ReleaseBodyTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.evidence = self.directory / "self-hosted-evidence"
        mock = patch.object(qualification, "version", return_value="1.1.0")
        mock.start()
        self.addCleanup(mock.stop)
        self.manifest = {"mediaType": qualification.OCI_INDEX, "manifests": []}
        for arch in qualification.ARCHES:
            candidate = {key: qualification.sha256(f"{arch}-{key}".encode())
                         for key in (*qualification.IMAGE_IDENTITIES, "archive")}
            baseline = {key: qualification.sha256(f"{arch}-baseline-{key}".encode())
                        for key in qualification.IMAGE_IDENTITIES}
            result = {
                **dict.fromkeys(sorted(qualification.PHASES | {"compose_smoke", "upgrade_rollback"}), "PASSED"),
                "last_phase": "rollback",
                "exit_status": "0",
                "platform": f"linux/{arch}",
                "candidate": candidate["image_id"],
                "baseline": baseline["image_id"],
            }
            report = {**CONTEXT, "platform": result["platform"], "candidate": candidate,
                      "baseline": {**baseline, "reference": BASELINE}, "results": result}
            job = self.evidence / "runtime-evidence" / f"self-hosted-runtime-{arch}"
            job.mkdir(parents=True)
            (job / "qualification.json").write_text(json.dumps(report), encoding="utf-8")
            (job / "result.txt").write_text("".join(f"{key}={value}\n" for key, value in result.items()),
                                            encoding="utf-8")
            self.manifest["manifests"].append(
                {"mediaType": qualification.OCI_MANIFEST, "digest": candidate["manifest"],
                 "platform": {"os": "linux", "architecture": arch}})
        self.write_manifest()

    def write_manifest(self):
        manifest = json.dumps(self.manifest).encode()
        self.reference = f"{qualification.IMAGE}:{TAG}@{qualification.sha256(manifest)}"
        (self.evidence / "manifest.json").write_bytes(manifest)
        (self.evidence / "image-reference.txt").write_text(self.reference + "\n", encoding="utf-8")

    def assemble(self, context=CONTEXT, baseline=BASELINE):
        return release_body.stable_body(TAG, context, self.evidence, baseline, GENERATED)

    def test_complete_bilingual_body(self):
        body = self.assemble()
        english, portuguese = body.split("\n## Português (Portugal)\n", 1)
        for fragment in ("## English", "Upgrade, backup and recovery", "pre-upgrade",
                         "independent publisher identity", "trusted LAN"):
            self.assertIn(fragment, english)
        for fragment in ("Atualização, cópia de segurança e recuperação", "ZIP anterior",
                         "identidade do editor", "LAN de confiança"):
            self.assertIn(fragment, portuguese)
        for value in (self.reference, BASELINE, "Linux AMD64", "Linux ARM64",
                      "self-hosted-execution-evidence.tar.gz", "self-hosted-image.txt", "SHA256SUMS"):
            self.assertIn(value, body)
        self.assertIn(f"/blob/{CONTEXT['checkout']}/docs/SQLITE_RECOVERY.md", body)
        self.assertTrue(body.endswith(GENERATED["body"] + "\n"))
        self.assertEqual(self.assemble(), body)

    def test_missing_empty_or_wrong_notes_fail_with_generated_notes_present(self):
        canonical = NOTES.read_text(encoding="utf-8")
        with chdir(self.directory):
            NOTES.parent.mkdir()
            with self.assertRaises(FileNotFoundError):
                self.assemble()
            for label, invalid in {
                "empty": "",
                "wrong version": canonical.replace(TAG, "v1.0.1", 1),
                "English missing": canonical.replace("## English", "## Français", 1),
                "English empty": canonical[:canonical.index("## English")] + "## English\n\n"
                + canonical[canonical.index("## Português (Portugal)"):],
                "Portuguese missing": canonical.split("## Português (Portugal)")[0],
                "Portuguese empty": canonical.split("## Português (Portugal)")[0]
                + "## Português (Portugal)\n\n",
                "empty recovery guidance": canonical.split("### Servidor em LAN")[0]
                + "### Servidor em LAN\n\n<!-- todo -->\n",
            }.items():
                with self.subTest(case=label), self.assertRaises(ValueError):
                    NOTES.write_text(invalid, encoding="utf-8")
                    self.assemble()
        with self.assertRaisesRegex(ValueError, "configured desktop version"):
            release_body.stable_notes("v1.0.1", CONTEXT["checkout"])

    def test_missing_or_mismatched_mandatory_oci_evidence(self):
        for path in (self.evidence / "manifest.json", self.evidence / "image-reference.txt"):
            with self.subTest(path=path):
                original = path.read_bytes()
                path.unlink()
                with self.assertRaises(FileNotFoundError):
                    self.assemble()
                path.write_bytes(original)
        reference = self.evidence / "image-reference.txt"
        for invalid in ("", self.reference.replace(TAG, "v1.0.1"), self.reference[:-1]):
            reference.write_text(invalid, encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "immutable Self-Hosted image reference"):
                self.assemble()
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, "baseline image is required"):
            self.assemble(baseline="")
        with self.assertRaisesRegex(ValueError, "stale or mismatched"):
            self.assemble({**CONTEXT, "run_attempt": "2"})
        self.manifest["manifests"][1]["digest"] = "sha256:" + "f" * 64
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, "published linux/arm64 image differs"):
            self.assemble()
        (self.evidence / "runtime-evidence/self-hosted-runtime-arm64/result.txt").unlink()
        with self.assertRaisesRegex(ValueError, "linux/arm64 qualification rejected"):
            self.assemble()

    def exercise_publisher(self, kind, altered=""):
        tag = TAG if kind == "stable" else TAG + "-rc.1"
        work = self.directory / f"{kind}-{altered}"
        work.mkdir()
        for platform, names in {
            "linux": (f"maker-track-studio-linux-amd64-{tag[1:]}.tar.gz",),
            "windows": (f"maker-track-studio-windows-amd64-{tag[1:]}.zip",
                        f"maker-track-studio-windows-amd64-{tag[1:]}-installer.exe", "README.md"),
        }.items():
            path = work / "release-artifacts" / f"desktop-{platform}"
            path.mkdir(parents=True)
            for name in names:
                (path / name).write_text(name, encoding="utf-8")
        (work / "apps/desktop").mkdir(parents=True)
        (work / "apps/desktop/wails.json").write_text(
            json.dumps({"info": {"productVersion": TAG[1:]}}), encoding="utf-8")
        (work / "scripts").mkdir()
        (work / "scripts/ci").symlink_to(ROOT / "scripts/ci")
        if kind == "stable":
            (work / "stable-release-body.md").write_text(self.assemble(), encoding="utf-8")
            (work / "generated-notes.json").write_text(json.dumps(GENERATED), encoding="utf-8")
            for name in ("execution-evidence.tar.gz", "image.txt"):
                (work / "release-artifacts" / f"self-hosted-{name}").write_text(self.reference, encoding="utf-8")
        gh = work / "gh"
        gh.write_text("#!/usr/bin/env python3\n" + textwrap.dedent("""\
            import hashlib, json, os, sys
            from pathlib import Path
            args = sys.argv[1:]
            with open("calls.jsonl", "a") as calls:
                print(json.dumps(args), file=calls)
            if args[:2] == ["release", "create"]:
                preview = "--prerelease" in args
                if preview:
                    body = args[args.index("--notes") + 1] + "\\n\\n## What's Changed"
                else:
                    body = Path(args[args.index("--notes-file") + 1]).read_text()
                draft = {"id": 131, "tag_name": args[2], "draft": "--draft" in args,
                         "prerelease": preview, "body": body, "assets": []}
                for path in map(Path, (arg for arg in args if arg.startswith("publish/"))):
                    draft["assets"].append({
                        "name": path.name, "size": path.stat().st_size, "state": "uploaded",
                        "digest": "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest(),
                    })
                Path("draft.json").write_text(json.dumps(draft))
            elif args[0] == "api" and "--method" not in args:
                draft = json.loads(Path("draft.json").read_text())
                if os.environ["ALTERED"] == "body":
                    draft["body"] = draft["body"].split("## Português (Portugal)")[0]
                elif os.environ["ALTERED"] == "asset":
                    draft["assets"][0]["digest"] = "sha256:" + "0" * 64
                elif os.environ["ALTERED"] == "id":
                    del draft["id"]
                print(json.dumps({"tag_name": "v1.0.0", "body": "Other\\u0085draft"}, ensure_ascii=False))
                print(json.dumps(draft))
                if os.environ["ALTERED"] == "replacement":
                    Path("draft.json").write_text(json.dumps({**draft, "id": 132}))
            elif args[0] == "api":
                draft = json.loads(Path("draft.json").read_text())
                if not args[1].endswith(f"/{draft['id']}"):
                    raise SystemExit("verified draft ID no longer exists")
            else:
                raise SystemExit("unexpected fake gh invocation")
            """), encoding="utf-8")
        gh.chmod(0o755)
        workflow = (ROOT / ".github/workflows/desktop-packaging.yml").read_text(encoding="utf-8")
        step = workflow.split("- name: Stage exact versioned assets and publish the complete draft", 1)[1]
        script = textwrap.dedent(step.split("run: |\n", 1)[1])
        proc = subprocess.run(["bash", "-e", "-o", "pipefail", "-c", script], cwd=work, text=True,
                              capture_output=True, env={**os.environ, "PATH": f"{work}:{os.environ['PATH']}",
                                                       "KIND": kind, "GITHUB_REF_NAME": tag,
                                                       "GITHUB_REPOSITORY": qualification.REPOSITORY,
                                                       "GITHUB_STEP_SUMMARY": "summary", "ALTERED": altered})
        calls = [json.loads(row) for row in (work / "calls.jsonl").read_text().splitlines()]
        return proc, calls, work

    def test_stable_and_preview_publication_controls(self):
        for kind in ("stable", "preview"):
            with self.subTest(kind=kind):
                proc, calls, work = self.exercise_publisher(kind)
                self.assertEqual(proc.returncode, 0, proc.stderr)
                create, readback, publish = calls
                self.assertIn("--draft", create)
                self.assertIn("--verify-tag", create)
                self.assertIn("--latest=false", create)
                self.assertEqual("--prerelease" in create, kind == "preview")
                self.assertEqual("--generate-notes" in create, kind == "preview")
                self.assertEqual("publish/self-hosted-image.txt" in create, kind == "stable")
                self.assertIn("publish/SHA256SUMS", create)
                self.assertEqual(readback[0], "api")
                self.assertEqual(publish[:4], ["api", f"repos/{qualification.REPOSITORY}/releases/131",
                                               "--method", "PATCH"])
                self.assertIn("draft=false", publish)
                self.assertIn("make_latest=" + ("true" if kind == "stable" else "false"), publish)
                self.assertIn("Verified draft body", (work / "summary").read_text())

    def test_uploaded_body_or_asset_mismatch_leaves_draft_unpublished(self):
        for altered in ("body", "asset", "id"):
            with self.subTest(altered=altered):
                proc, calls, _ = self.exercise_publisher("stable", altered)
                self.assertNotEqual(proc.returncode, 0)
                self.assertIn("draft", proc.stderr)
                self.assertEqual(len(calls), 2)

    def test_publisher_targets_only_the_verified_draft_id(self):
        proc, calls, work = self.exercise_publisher("stable", "replacement")
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("verified draft ID no longer exists", proc.stderr)
        self.assertEqual(len(calls), 3)
        self.assertEqual(calls[-1][1], f"repos/{qualification.REPOSITORY}/releases/131")
        replacement = json.loads((work / "draft.json").read_text())
        self.assertEqual(replacement["id"], 132)
        self.assertTrue(replacement["draft"])


if __name__ == "__main__":
    unittest.main()
