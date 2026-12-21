"""Bind native Self-Hosted qualification to one workflow attempt and its OCI images."""
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
import tarfile

ARCHES = {"amd64": "x86_64", "arm64": "aarch64"}
REPOSITORY = "GabrielAlmd/maker-track-studio"
IMAGE = "ghcr.io/" + REPOSITORY.lower()
V101_DIGEST = "sha256:6a9ed4b1e2915dd447059eb553cf1459c366eee96fa7f3f7874d924270335483"
V110_DIGEST = "sha256:9486d8a60237cfa9b869c412d97ee51f1561df76f889703d3852af1369a74e4e"
PINNED_BASELINES = {"1.1.0": ("1.0.1", V101_DIGEST), "1.2.0": ("1.1.0", V110_DIGEST)}
DIGEST = r"sha256:[0-9a-f]{64}"
VERSION = r"(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)"
REFERENCE = re.compile(rf"{re.escape(IMAGE)}:v(?P<version>{VERSION})@(?P<digest>{DIGEST})")
OCI_INDEX = "application/vnd.oci.image.index.v1+json"
OCI_MANIFEST = "application/vnd.oci.image.manifest.v1+json"
PHASES = {"upgrade", "candidate_restart", "relocated_restore", "rollback"}
IMAGE_IDENTITIES = ("manifest", "config", "image_id")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(value):
    require(isinstance(value, str) and re.fullmatch(DIGEST, value), "invalid image digest")
    return value


def sha256(data):
    return "sha256:" + hashlib.sha256(data).hexdigest()


def command(*args):
    return subprocess.check_output(args)


def output(name, value):
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as stream:
        print(f"{name}={value}", file=stream)


def baseline_ref(reference, candidate_version=None):
    if candidate_version:
        require(reference, "published baseline image is required")
    if not reference:
        return None
    match = REFERENCE.fullmatch(reference)
    require(match, "baseline must be a versioned digest reference in the official GHCR package")
    if candidate_version:
        require(tuple(map(int, match["version"].split("."))) < tuple(map(int, candidate_version.split("."))),
                "baseline must precede the candidate release")
        if candidate_version in PINNED_BASELINES:
            baseline_version, baseline_digest = PINNED_BASELINES[candidate_version]
            require(match["version"] == baseline_version and match["digest"] == baseline_digest,
                    f"v{candidate_version} requires the published v{baseline_version} image digest")
    return match


def resolve(required, requested, version):
    if not required:
        baseline_ref(requested)
        return requested
    if version in PINNED_BASELINES:
        baseline_version, baseline_digest = PINNED_BASELINES[version]
        reference = f"{IMAGE}:v{baseline_version}@{baseline_digest}"
    else:
        latest = json.loads(command("gh", "release", "view", "--repo", REPOSITORY,
                                    "--json", "tagName,isDraft,isPrerelease"))
        tag = latest["tagName"]
        require(re.fullmatch(rf"v{VERSION}", tag)
                and latest["isDraft"] is False and latest["isPrerelease"] is False,
                "latest release must be a published stable version")
        reference = command("gh", "release", "download", tag, "--repo", REPOSITORY,
                            "--pattern", "self-hosted-image.txt", "--output", "-").decode().strip()
        parsed = baseline_ref(reference, version)
        require(f"v{parsed['version']}" == tag, "baseline reference version differs from the published release tag")
    require(not requested or requested == reference, "requested baseline differs from the published baseline")
    return reference


def execution():
    checkout = command("git", "rev-parse", "HEAD").decode().strip()
    require(re.fullmatch(r"[a-f0-9]{40}", checkout) and checkout == os.environ["GITHUB_SHA"],
            "checkout differs from the workflow candidate")
    return {
        "checkout": checkout,
        "run_id": os.environ["GITHUB_RUN_ID"],
        "run_attempt": os.environ["GITHUB_RUN_ATTEMPT"],
    }


def platform_manifest(index, arch):
    require(index["mediaType"] == OCI_INDEX, "expected an OCI image index")
    matches = [
        item for item in index["manifests"]
        if item.get("platform", {}).get("os") == "linux"
        and item.get("platform", {}).get("architecture") == arch
    ]
    require(len(matches) == 1 and matches[0]["mediaType"] == OCI_MANIFEST,
            f"expected exactly one linux/{arch} image manifest")
    return digest(matches[0]["digest"])


def candidate_image(archive, arch, checkout):
    with archive.open("rb") as stream:
        archive_digest = "sha256:" + hashlib.file_digest(stream, "sha256").hexdigest()
    with tarfile.open(archive, "r:") as tar:
        def read(name):
            member = tar.getmember(name)
            require(member.isfile(), "expected an OCI archive file")
            return tar.extractfile(member).read()

        def blob(identity):
            data = read("blobs/sha256/" + digest(identity).removeprefix("sha256:"))
            require(sha256(data) == identity, "OCI blob content differs from its digest")
            return json.loads(data)

        layout = json.loads(read("index.json"))
        first, = layout["manifests"]
        manifest = digest(first["digest"])
        if first["mediaType"] == OCI_INDEX:
            manifest = platform_manifest(blob(manifest), arch)
        image = blob(manifest)
        require(image["mediaType"] == OCI_MANIFEST, "expected an OCI image manifest")
        config = digest(image["config"]["digest"])
        metadata = blob(config)
        require(metadata["os"] == "linux" and metadata["architecture"] == arch
                and metadata["config"]["Labels"]["org.opencontainers.image.revision"] == checkout,
                "candidate OCI image differs from the expected platform or checkout")
    return {"archive": archive_digest, "manifest": manifest, "config": config}


def check_image(reference, config_digest, arch):
    actual = command("docker", "image", "inspect", "--format", "{{.Os}}/{{.Architecture}} {{.Id}}", reference)
    target, image_id = actual.decode().split()
    require(target == f"linux/{arch}", "loaded image platform differs from the OCI manifest")
    digest(image_id)
    # The classic Docker store reports the config digest as the image ID.
    # The containerd store may report a manifest ID after transport conversion.
    if image_id != config_digest:
        config = command("skopeo", "inspect", "--raw", "--config", f"docker-daemon:{image_id}")
        require(sha256(config) == config_digest, "loaded image configuration differs from the OCI manifest")
    return image_id


def registry_manifest(reference):
    data = command("skopeo", "inspect", "--raw", "docker://" + reference)
    require(sha256(data) == reference.rsplit("@", 1)[1], "registry manifest differs from its pinned digest")
    return json.loads(data)


def baseline_image(reference, arch):
    match = baseline_ref(reference)
    if not match:
        return None
    index = registry_manifest(f"{IMAGE}@{match['digest']}")
    manifests = {architecture: platform_manifest(index, architecture) for architecture in ARCHES}
    manifest = manifests[arch]
    pinned = f"{IMAGE}@{manifest}"
    image = registry_manifest(pinned)
    require(image["mediaType"] == OCI_MANIFEST, "expected a baseline OCI image manifest")
    config = digest(image["config"]["digest"])
    subprocess.run(["docker", "pull", "--platform", f"linux/{arch}", pinned], check=True)
    image_id = check_image(pinned, config, arch)
    return {"reference": reference, "manifest": manifest, "config": config, "image_id": image_id}


def prepare(archive, arch, reference, required, version):
    baseline_ref(reference, version if required else None)
    identity = execution()
    require(platform.system() == "Linux" and platform.machine() == ARCHES[arch],
            f"qualification requires a native linux/{arch} runner")
    candidate = candidate_image(archive, arch, identity["checkout"])
    candidate["image_id"] = check_image("maker-track:ci", candidate["config"], arch)
    print(f"linux/{arch} checkout={identity['checkout']} candidate={candidate}", flush=True)
    try:
        baseline = baseline_image(reference, arch)
    except subprocess.CalledProcessError:
        print(f"linux/{arch} upgrade_rollback=BLOCKED baseline={reference} (could not inspect or pull)",
              flush=True)
        raise
    require(not baseline or all(baseline[key] != candidate[key] for key in IMAGE_IDENTITIES),
            "baseline and candidate must be distinct images")
    print(f"linux/{arch} baseline={baseline}", flush=True)
    return {**identity, "platform": f"linux/{arch}", "candidate": candidate, "baseline": baseline}


def record(identity, result_file):
    pairs = [line.split("=", 1) for line in result_file.read_text().splitlines()]
    result = dict(pairs)
    require(len(pairs) == len(result), "duplicated runtime result field")
    require(result["compose_smoke"] == "PASSED" and result["exit_status"] == "0",
            "Compose smoke did not pass")
    require(result["candidate"] == identity["candidate"]["image_id"] and result["platform"] == identity["platform"],
            "runtime candidate or platform does not match the inspected image")
    baseline = identity["baseline"]
    if baseline:
        require(result["baseline"] == baseline["image_id"] and result["last_phase"] == "rollback",
                "runtime baseline or rollback phase does not match qualification")
        require(all(result[phase] == "PASSED" for phase in PHASES | {"upgrade_rollback"}),
                "runtime upgrade and rollback did not pass")
    else:
        require(result["upgrade_rollback"] == "NOT_EXECUTED", "unexpected optional upgrade result")
    return {**identity, "results": result}


def read_json(path):
    def unique(pairs):
        result = dict(pairs)
        require(len(result) == len(pairs), "duplicated JSON key in qualification evidence")
        return result

    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique)


def verify(directory, reference, context, archives=None, *, artifact_prefix="self-hosted-qualification"):
    baseline_ref(reference, version())
    evidence = {}
    for arch in ARCHES:
        try:
            job = directory / f"{artifact_prefix}-{arch}"
            result = read_json(job / "qualification.json")
            require(isinstance(result, dict), "expected a qualification result object")
            require(all(result.get(key) == value for key, value in context.items()),
                    "stale or mismatched candidate checkout or workflow attempt")
            require(result["platform"] == f"linux/{arch}", "mismatched platform")
            candidate, baseline = result["candidate"], result["baseline"]
            require(baseline["reference"] == reference, "mismatched baseline reference")
            for key in IMAGE_IDENTITIES:
                require(digest(candidate[key]) != digest(baseline[key]), "identical candidate and baseline images")
            digest(candidate["archive"])
            require(record(result, job / "result.txt") == result, "runtime results differ from the recorded evidence")
            if archives:
                archive = archives / f"scanned-image-{arch}" / "image.tar"
                archived = candidate_image(archive, arch, context["checkout"])
                require(all(candidate[key] == value for key, value in archived.items()),
                        "publication archive differs from the tested candidate image")
            evidence[arch] = result
        except (OSError, ValueError, TypeError, KeyError) as error:
            raise ValueError(f"linux/{arch} qualification rejected: {error}") from error
    return evidence


def release_gate(results, checkout, tagged):
    jobs = ["quality", "browser-quality", "self-hosted", "package-desktop-linux", "package-desktop-windows"]
    if tagged:
        jobs.append("release-tag-validation")
    for job in jobs:
        require(results.get(job, {}).get("result") == "success", f"required release validation {job} did not succeed")
    require(results["self-hosted"].get("outputs", {}).get("qualified-sha") == checkout,
            "positive native qualification for this candidate is required")


def version():
    return read_json(Path("apps/desktop/wails.json"))["info"]["productVersion"]


def main():
    action, *args = sys.argv[1:]
    if action == "gate":
        release_gate(json.loads(os.environ["RESULTS"]), execution()["checkout"],
                     os.environ["GITHUB_EVENT_NAME"] == "push")
    elif action == "resolve":
        required, requested = args
        output("baseline", resolve(required == "true", requested, version()))
    elif action == "prepare":
        archive, arch, reference, required, destination = args
        identity = prepare(Path(archive), arch, reference, required == "true", version())
        Path(destination).write_text(json.dumps(identity), encoding="utf-8")
        output("candidate", identity["candidate"]["image_id"])
        output("baseline", identity["baseline"]["image_id"] if identity["baseline"] else "")
    elif action == "record":
        source, runtime, destination = map(Path, args)
        result = record(read_json(source), runtime / "result.txt")
        destination.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    elif action in {"verify", "published"}:
        directory, reference, *paths = args
        context = execution()
        archives = Path(paths[0]) if paths and action == "verify" else None
        evidence = verify(Path(directory), reference, context, archives)
        published = read_json(Path(paths[0])) if action == "published" else None
        for arch, proof in evidence.items():
            if published is not None:
                require(platform_manifest(published, arch) == proof["candidate"]["manifest"],
                        f"published linux/{arch} image differs from qualification")
            print(f"linux/{arch} upgrade_rollback=PASSED checkout={context['checkout']} "
                  f"candidate={proof['candidate']} baseline={proof['baseline']}")
        if action == "verify" and not archives:
            output("qualified-sha", context["checkout"])
    else:
        raise ValueError("unknown qualification action")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError, subprocess.CalledProcessError) as failure:
        sys.exit(f"Self-Hosted qualification failed: {failure}")
