import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from release_tag import validate


class ReleaseTests(unittest.TestCase):
    def test_ancestry_and_authority(self):
        with tempfile.TemporaryDirectory() as repo:
            previous = os.getcwd()
            self.addCleanup(os.chdir, previous)
            os.chdir(repo)
            def git(*args):
                return subprocess.check_output(["git", *args], text=True).strip()
            config = Path("apps/desktop/wails.json")
            config.parent.mkdir(parents=True)
            config.write_text('{"info":{"productVersion":"1.0.0"}}')
            git("init", "-q")
            git("add", ".")
            git("config", "user.name", "Test")
            git("config", "user.email", "test@example.invalid")
            git("commit", "-qm", "stable", "--allow-empty")
            stable = git("rev-parse", "HEAD")
            git("update-ref", "refs/remotes/origin/main", stable)
            git("tag", "-a", "v1.0.0", "-m", "stable")
            official = "GabrielAlmd/maker-track-studio"
            self.assertEqual(validate("v1.0.0", stable, "true", official), "stable")
            config.write_text('{"info":{"productVersion":"1.1.0"}}')
            git("add", ".")
            git("commit", "-qm", "develop", "--allow-empty")
            head = git("rev-parse", "HEAD")
            git("update-ref", "refs/remotes/origin/develop", head)
            git("tag", "-a", "v1.1.0", "-m", "release")
            with self.assertRaises(subprocess.CalledProcessError):
                validate("v1.1.0", head, "true", official)
            for level in ["alpha", "beta", "rc"]:
                tag = "v1.1.0-" + level + ".1"
                git("tag", "-a", tag, "-m", "release")
                self.assertEqual(validate(tag, head, "true", official), "preview")
            for tag, sha, rule, repo_name in [(tag, stable, "true", official), (tag, head, "false", official),
                    (tag, head, "true", "elsewhere/fork"), ("v1.0.0-rc.01", head, "true", official),
                    ("v1.0.0-nightly", head, "true", official)]:
                with self.assertRaises(ValueError):
                    validate(tag, sha, rule, repo_name)
            git("commit", "-qm", "feature", "--allow-empty")
            git("tag", "-a", "v1.1.0-beta.2", "-m", "release")
            with self.assertRaises(subprocess.CalledProcessError):
                validate("v1.1.0-beta.2", git("rev-parse", "HEAD"), "true", official)


if __name__ == "__main__":
    unittest.main()
