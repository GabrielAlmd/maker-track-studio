"""Regression cases for native runtime evidence and the release gate."""
import copy
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import self_hosted_qualification as qualification

BASELINE = f"{qualification.IMAGE}:v1.0.1@{qualification.V101_DIGEST}"
BASELINE_V110 = f"{qualification.IMAGE}:v1.1.0@{qualification.V110_DIGEST}"
CHECKOUT = "b" * 40
CONTEXT = {"checkout": CHECKOUT, "run_id": "417", "run_attempt": "2"}
RESULTS = {
    job: {"result": "success"}
    for job in ("quality", "browser-quality", "self-hosted", "package-desktop-linux",
                "package-desktop-windows", "release-tag-validation")
}


def digest(char):
    return "sha256:" + char * 64


def descriptor(arch, identity):
    return {"mediaType": qualification.OCI_MANIFEST, "digest": identity,
            "platform": {"os": "linux", "architecture": arch}}


def archive_image(path, arch, checkout=CHECKOUT):
    files = {}

    def add_blob(content):
        data = json.dumps(content).encode()
        identity = qualification.sha256(data)
        files["blobs/sha256/" + identity.split(":")[1]] = data
        return identity

    config = add_blob({"os": "linux", "architecture": arch,
                       "config": {"Labels": {"org.opencontainers.image.revision": checkout}}})
    manifest = add_blob({"mediaType": qualification.OCI_MANIFEST, "config": {"digest": config}})
    index = add_blob({"mediaType": qualification.OCI_INDEX,
                      "manifests": [descriptor(arch, manifest)]})
    files["index.json"] = json.dumps({"manifests": [
        {"mediaType": qualification.OCI_INDEX, "digest": index},
    ]}).encode()
    with tarfile.open(path, "w") as archive:
        for name, data in files.items():
            entry = tarfile.TarInfo(name)
            entry.size = len(data)
            archive.addfile(entry, io.BytesIO(data))


class WorkflowSchedulingTest(unittest.TestCase):
    def test_archive_retention_requires_the_pinned_v110_baseline(self):
        workflow = (Path(__file__).resolve().parents[2] / ".github/workflows/self-hosted.yml").read_text(encoding="utf-8")
        self.assertIn(f"if: inputs.retain-candidate-oci && (!inputs.require-upgrade || inputs.baseline-image != '{BASELINE_V110}')\n        run: exit 1", workflow)

    def test_release_jobs_handle_intentionally_skipped_ancestors(self):
        workflows = Path(__file__).resolve().parents[2] / ".github" / "workflows"
        for filename, job, prerequisites in (
            ("self-hosted.yml", "verify", (
                "inputs.require-upgrade",
                "needs.baseline.result == 'success'",
                "needs.validate.result == 'success'",
            )),
            ("desktop-packaging.yml", "publish-self-hosted-image", (
                "needs.release-gate.result == 'success'",
                "needs.self-hosted.result == 'success'",
                "needs.release-tag-validation.result == 'success'",
                "needs.release-tag-validation.outputs.kind == 'stable'",
                "github.event_name == 'push'",
                "startsWith(github.ref, 'refs/tags/v')",
                "vars.PUBLIC_RELEASE_REPOSITORY != ''",
                "github.repository == vars.PUBLIC_RELEASE_REPOSITORY",
            )),
        ):
            with self.subTest(job=job):
                workflow = (workflows / filename).read_text(encoding="utf-8")
                definition = re.search(rf"(?ms)^  {job}:\n(.*?)(?=^  \S|\Z)", workflow)
                self.assertIsNotNone(definition)
                condition = re.search(r"(?m)^    if: >-\n((?: {6}[^\n]*\n)+)", definition[1])
                self.assertIsNotNone(condition, "expected a folded job condition")
                clauses = set(" ".join(condition[1].split()).split(" && "))
                self.assertEqual(clauses, {"always()", "!cancelled()", *prerequisites})


class QualificationTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.addCleanup(patch.stopall)
        patch.object(qualification, "version", return_value="1.1.0").start()
        self.results = {}
        for arch, char in (("amd64", "a"), ("arm64", "b")):
            job = self.directory / f"self-hosted-qualification-{arch}"
            job.mkdir()
            image = {"manifest": digest(char), "config": digest("c"), "image_id": digest("1"),
                     "archive": digest("d")}
            baseline = {"reference": BASELINE, "manifest": digest("e"), "config": digest("f"),
                        "image_id": digest("2")}
            self.results[arch] = {
                **CONTEXT,
                "platform": f"linux/{arch}",
                "candidate": image,
                "baseline": baseline,
                "results": {
                    **dict.fromkeys(qualification.PHASES | {"compose_smoke", "upgrade_rollback"}, "PASSED"),
                    "last_phase": "rollback",
                    "exit_status": "0",
                    "platform": f"linux/{arch}",
                    "baseline": baseline["image_id"],
                    "candidate": image["image_id"],
                },
            }
            self.write_result(arch, self.results[arch])

    def write_result(self, arch, result):
        job = self.directory / f"self-hosted-qualification-{arch}"
        (job / "qualification.json").write_text(json.dumps(result))
        (job / "result.txt").write_text("".join(f"{key}={value}\n" for key, value in result["results"].items()))
        return job

    def verify(self, archives=None):
        return qualification.verify(self.directory, BASELINE, CONTEXT, archives)

    def test_requires_both_native_results(self):
        self.assertEqual(self.verify(), self.results)
        for arch in self.results:
            with self.subTest(arch=arch):
                job = self.write_result(arch, self.results[arch])
                for name, invalid in (("qualification.json", "{"), ("result.txt", "upgrade_rollback")):
                    evidence = job / name
                    evidence.unlink()
                    with self.assertRaisesRegex(ValueError, arch):
                        self.verify()
                    evidence.write_text(invalid)
                    with self.assertRaisesRegex(ValueError, arch):
                        self.verify()
                    self.write_result(arch, self.results[arch])

    def test_failed_or_skipped_phase_on_either_architecture_blocks(self):
        for arch, original in self.results.items():
            for field, rejected in (("upgrade_rollback", "NOT_EXECUTED"), ("rollback", "FAILED"),
                                    ("candidate_restart", ""), ("relocated_restore", ""),
                                    ("compose_smoke", "FAILED"), ("exit_status", "1")):
                with self.subTest(arch=arch, field=field):
                    evidence = copy.deepcopy(original)
                    evidence["results"][field] = rejected
                    self.write_result(arch, evidence)
                    with self.assertRaisesRegex(ValueError, arch):
                        self.verify()
            self.write_result(arch, original)

    def test_stale_mismatched_and_identical_evidence_blocks(self):
        original = self.results["arm64"]
        for field, rejected in (("checkout", "0" * 40), ("run_id", "416"), ("run_attempt", "1"),
                                ("platform", "linux/amd64"), ("baseline", None),
                                ("candidate", {**original["candidate"], "config": digest("f")}),
                                ("candidate", {**original["candidate"], "image_id": digest("2")}),
                                ("baseline", {**original["baseline"], "reference": BASELINE[:-1] + "a"}),
                                ("candidate", {**original["candidate"], "manifest": digest("e")}),
                                ("candidate", {**original["candidate"], "image_id": digest("7")})):
            with self.subTest(field=field, value=rejected):
                self.write_result("arm64", {**original, field: rejected})
                with self.assertRaisesRegex(ValueError, "linux/arm64"):
                    self.verify()

    def test_publish_requires_exact_scanned_archives(self):
        for arch, evidence in self.results.items():
            folder = self.directory / f"scanned-image-{arch}"
            folder.mkdir()
            archive = folder / "image.tar"
            archive_image(archive, arch)
            evidence["candidate"] = qualification.candidate_image(archive, arch, CHECKOUT)
            evidence["candidate"]["image_id"] = evidence["candidate"]["config"]
            evidence["results"]["candidate"] = evidence["candidate"]["image_id"]
            self.write_result(arch, evidence)
        self.assertEqual(self.verify(self.directory), self.results)
        archive_image(archive, arch, checkout="d" * 40)
        with self.assertRaisesRegex(ValueError, "platform or checkout"):
            self.verify(self.directory)
        archive_image(archive, arch)
        with archive.open("ab") as stream:
            stream.write(b"changed")
        with self.assertRaisesRegex(ValueError, "publication archive differs"):
            self.verify(self.directory)

    def test_missing_baseline_blocks_required_result(self):
        with self.assertRaisesRegex(ValueError, "published baseline image is required"):
            qualification.verify(self.directory, "", CONTEXT)
        for reference in (f"{qualification.IMAGE}:v1.0.1", BASELINE[:-1], BASELINE + "\nextra",
                          BASELINE.replace("ghcr.io", "example.com"), BASELINE[:-1] + "a"):
            with self.subTest(reference=reference):
                with self.assertRaisesRegex(ValueError, "baseline|published"):
                    qualification.verify(self.directory, reference, CONTEXT)

    def test_runtime_rejects_missing_or_identical_baseline_before_smoke(self):
        path = self.directory / "image.tar"
        with self.assertRaisesRegex(ValueError, "published baseline image is required"):
            qualification.prepare(path, "amd64", "", True, "1.1.0")
        candidate = self.results["amd64"]["candidate"]
        baseline = {**self.results["amd64"]["baseline"], "image_id": candidate["image_id"]}
        with patch.object(qualification, "execution", return_value=CONTEXT), \
                patch.object(qualification.platform, "system", return_value="Linux"), \
                patch.object(qualification.platform, "machine", return_value="x86_64"), \
                patch.object(qualification, "candidate_image", return_value=candidate), \
                patch.object(qualification, "check_image", return_value=candidate["image_id"]), \
                patch.object(qualification, "baseline_image", return_value=baseline):
            with redirect_stdout(io.StringIO()), self.assertRaisesRegex(ValueError, "must be distinct"):
                qualification.prepare(path, "amd64", BASELINE, True, "1.1.0")

    def test_check_image_binds_classic_and_containerd_store_identities(self):
        config_bytes = b'{"os":"linux","architecture":"amd64"}'
        config = qualification.sha256(config_bytes)
        with patch.object(qualification, "command", return_value=f"linux/amd64 {config}\n".encode()) as command:
            self.assertEqual(qualification.check_image("maker-track:ci", config, "amd64"), config)
            self.assertEqual(command.call_count, 1)
        manifest_id = digest("a")
        for raw in (config_bytes, b"wrong config"):
            with patch.object(qualification, "command", side_effect=[f"linux/amd64 {manifest_id}\n".encode(), raw]):
                if raw == config_bytes:
                    self.assertEqual(qualification.check_image("maker-track:ci", config, "amd64"), manifest_id)
                else:
                    with self.assertRaisesRegex(ValueError, "configuration differs"):
                        qualification.check_image("maker-track:ci", config, "amd64")

    def test_inaccessible_manifest_or_pull_blocks(self):
        inaccessible = subprocess.CalledProcessError(1, ["registry"])
        with patch.object(qualification, "command", side_effect=inaccessible):
            with self.assertRaises(subprocess.CalledProcessError):
                qualification.baseline_image(BASELINE, "amd64")
        index = {"mediaType": qualification.OCI_INDEX,
                 "manifests": [descriptor("amd64", digest("a")), descriptor("arm64", digest("b"))]}
        image = {"mediaType": qualification.OCI_MANIFEST, "config": {"digest": digest("c")}}
        for arch in qualification.ARCHES:
            with self.subTest(arch=arch):
                with patch.object(qualification, "registry_manifest", side_effect=[index, image]):
                    with patch.object(qualification.subprocess, "run", side_effect=inaccessible) as pull:
                        with self.assertRaises(subprocess.CalledProcessError):
                            qualification.baseline_image(BASELINE, arch)
                        pull.assert_called_once_with(
                            ["docker", "pull", "--platform", f"linux/{arch}",
                             f"{qualification.IMAGE}@{qualification.platform_manifest(index, arch)}"], check=True
                        )
        index["manifests"].pop()
        with patch.object(qualification, "registry_manifest", return_value=index):
            with self.assertRaisesRegex(ValueError, "exactly one linux/arm64"):
                qualification.baseline_image(BASELINE, "amd64")

    def test_optional_smoke_and_preview_do_not_require_baseline(self):
        self.assertEqual(qualification.resolve(False, "", "1.1.0"), "")
        self.assertEqual(qualification.resolve(False, BASELINE, "1.1.0"), BASELINE)
        result = self.results["amd64"]
        result["baseline"] = None
        result["results"] = {
            "candidate": result["candidate"]["image_id"], "platform": result["platform"],
            "compose_smoke": "PASSED", "exit_status": "0", "upgrade_rollback": "NOT_EXECUTED",
        }
        job = self.write_result("amd64", result)
        self.assertEqual(qualification.record(result, job / "result.txt"), result)
        with self.assertRaisesRegex(ValueError, "linux/amd64"):
            self.verify()

    def test_resolution_uses_published_version_policy(self):
        self.assertEqual(qualification.resolve(True, "", "1.1.0"), BASELINE)
        self.assertEqual(qualification.resolve(True, "", "1.2.0"), BASELINE_V110)
        self.assertEqual(qualification.resolve(True, BASELINE_V110, "1.2.0"), BASELINE_V110)
        self.assertEqual(qualification.baseline_ref(BASELINE_V110, "1.2.0")["version"], "1.1.0")
        for wrong in (BASELINE, BASELINE_V110[:-1] + "f"):
            with self.subTest(wrong=wrong):
                with self.assertRaisesRegex(ValueError, "published v1.1.0"):
                    qualification.baseline_ref(wrong, "1.2.0")
                with self.assertRaisesRegex(ValueError, "requested baseline differs"):
                    qualification.resolve(True, wrong, "1.2.0")
        def released(tag):
            return json.dumps({"tagName": tag, "isDraft": False, "isPrerelease": False}).encode()

        with patch.object(qualification, "command", side_effect=[released("v1.0.1"), (BASELINE + "\n").encode()]) as release:
            self.assertEqual(qualification.resolve(True, "", "1.3.0"), BASELINE)
            self.assertEqual(release.call_args.args[1:4], ("release", "download", "v1.0.1"))
        with patch.object(qualification, "command", side_effect=[released("v1.1.0"), BASELINE.encode()]):
            with self.assertRaisesRegex(ValueError, "version differs from the published release tag"):
                qualification.resolve(True, "", "1.3.0")
        with patch.object(qualification, "command", side_effect=[
            released("v1.3.0"), BASELINE.replace("1.0.1", "1.3.0").encode(),
        ]):
            with self.assertRaisesRegex(ValueError, "must precede"):
                qualification.resolve(True, "", "1.3.0")
        with patch.object(qualification, "command", return_value=released("v1.3.0-rc.1")):
            with self.assertRaisesRegex(ValueError, "must be a published stable version"):
                qualification.resolve(True, "", "1.3.0")

    def test_v120_evidence_requires_the_exact_v110_baseline(self):
        with patch.object(qualification, "version", return_value="1.2.0"):
            with self.assertRaisesRegex(ValueError, "published v1.1.0"):
                self.verify()
            for arch, result in self.results.items():
                result["baseline"]["reference"] = BASELINE_V110
                self.write_result(arch, result)
            self.assertEqual(set(qualification.verify(self.directory, BASELINE_V110, CONTEXT)), set(qualification.ARCHES))

    def test_promotion_and_stable_gates_require_positive_exact_sha(self):
        for tagged in (False, True):
            with self.subTest(tagged=tagged):
                results = copy.deepcopy(RESULTS)
                results["self-hosted"]["outputs"] = {"qualified-sha": CHECKOUT}
                qualification.release_gate(results, CHECKOUT, tagged)
                results["release-tag-validation"]["result"] = "skipped"
                if tagged:
                    with self.assertRaisesRegex(ValueError, "release-tag-validation"):
                        qualification.release_gate(results, CHECKOUT, tagged)
                    results["release-tag-validation"]["result"] = "success"
                else:
                    qualification.release_gate(results, CHECKOUT, tagged)
                for proof in ({}, {"qualified-sha": "0" * 40}):
                    results["self-hosted"]["outputs"] = proof
                    with self.assertRaisesRegex(ValueError, "positive native qualification"):
                        qualification.release_gate(results, CHECKOUT, tagged)
                results["self-hosted"]["result"] = "failure"
                with self.assertRaisesRegex(ValueError, "self-hosted"):
                    qualification.release_gate(results, CHECKOUT, tagged)


if __name__ == "__main__":
    unittest.main()
